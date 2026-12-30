using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using IntelliSE.API.Services;
using IntelliSE.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace IntelliSE.API.Controllers;

[ApiController]
[Route("api/projects/{projectId:int}/diagrams")]
[Authorize]
public sealed class DiagramsController : ControllerBase
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { PropertyNameCaseInsensitive = true };
    private static readonly IReadOnlyDictionary<string, string> AiRoutes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["context"] = "/api/ai/diagrams/context/generate",
        ["useCase"] = "/api/ai/diagrams/use-case/generate",
        ["activity"] = "/api/ai/diagrams/activity/generate",
        ["object"] = "/api/ai/diagrams/object/generate"
    };

    private readonly IntelliSEDbContext _db;
    private readonly IHttpClientFactory _clients;
    private readonly IConfiguration _configuration;
    private readonly ILogger<DiagramsController> _logger;

    public DiagramsController(IntelliSEDbContext db, IHttpClientFactory clients, IConfiguration configuration, ILogger<DiagramsController> logger)
    {
        _db = db;
        _clients = clients;
        _configuration = configuration;
        _logger = logger;
    }

    [HttpPost("{diagramType}/generate")]
    [RequestSizeLimit(32_768)]
    public async Task<IActionResult> Generate(int projectId, string diagramType, CancellationToken ct)
    {
        if (!AiRoutes.TryGetValue(diagramType, out var route)) return NotFound();
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return NotFound();

        var project = await _db.Projects.AsNoTracking().FirstOrDefaultAsync(x => x.Id == projectId && x.UserId == userId, ct);
        if (project is null) return NotFound();
        if (project.WorkflowState is not ("SrsApproved" or "ArchitectureApproved" or "DiagramsApproved" or "MethodologyApproved" or "SdlcApproved")) return Conflict(new { message = "Approve the current SRS before generating diagrams." });

        var document = await _db.SrsDocuments.AsNoTracking().FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        var approvedSrs = document is null
            ? null
            : await _db.SrsVersions.AsNoTracking().Where(x => x.SrsDocumentId == document.Id)
                .OrderByDescending(x => x.VersionNumber)
                .Select(x => new { x.VersionNumber, x.RequirementsVersionNumber, x.Content })
                .FirstOrDefaultAsync(ct);
        if (document is null || approvedSrs is null || !string.Equals(document.DraftContent, approvedSrs.Content, StringComparison.Ordinal))
            return Conflict(new { message = "The current SRS must be approved before generating diagrams." });

        var requirementVersion = await _db.RequirementVersions.AsNoTracking()
            .FirstOrDefaultAsync(x => x.ProjectId == projectId && x.VersionNumber == approvedSrs.RequirementsVersionNumber, ct);
        if (requirementVersion is null) return Conflict(new { message = "The approved SRS requirements snapshot is unavailable." });

        var latestRequirementVersion = await _db.RequirementVersions.AsNoTracking()
            .Where(x => x.ProjectId == projectId).OrderByDescending(x => x.VersionNumber).FirstOrDefaultAsync(ct);
        var currentRequirements = await _db.Requirements.AsNoTracking().Where(x => x.ProjectId == projectId).ToListAsync(ct);
        if (latestRequirementVersion is null ||
            !ApprovedRequirementsSnapshot.IsCurrentForProject(project, requirementVersion, latestRequirementVersion, currentRequirements))
            return Conflict(new { message = "The approved requirements no longer match this SRS version." });

        JsonElement requirements;
        try
        {
            requirements = JsonSerializer.Deserialize<JsonElement>(requirementVersion.SnapshotJson);
            if (requirements.ValueKind != JsonValueKind.Array || requirements.GetArrayLength() == 0) throw new JsonException();
        }
        catch (JsonException)
        {
            _logger.LogError("Approved requirement snapshot is invalid. ProjectId={ProjectId} RequirementsVersion={RequirementsVersion}", projectId, approvedSrs.RequirementsVersionNumber);
            return Conflict(new { message = "The approved requirements snapshot is incomplete." });
        }

        var aiBaseUrl = _configuration["Ai:BaseUrl"];
        var serviceKey = _configuration["Ai:InternalApiKey"];
        if (!Uri.TryCreate(aiBaseUrl, UriKind.Absolute, out var baseUri) || baseUri.Scheme is not ("http" or "https") ||
            (baseUri.Scheme == "http" && !baseUri.IsLoopback) || string.IsNullOrWhiteSpace(serviceKey))
        {
            _logger.LogError("Diagram AI configuration is incomplete. BaseUrlConfigured={BaseUrlConfigured} InternalKeyConfigured={InternalKeyConfigured}", !string.IsNullOrWhiteSpace(aiBaseUrl), !string.IsNullOrWhiteSpace(serviceKey));
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "The AI service is temporarily unavailable." });
        }

        var client = _clients.CreateClient("IntelliSE.AI");
        client.BaseAddress = baseUri;
        client.Timeout = TimeSpan.FromSeconds(270);
        var architectureDocument = await _db.ArchitectureDocuments.AsNoTracking().FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        var architectureVersion = architectureDocument is null ? null : await _db.ArchitectureVersions.AsNoTracking().Where(x => x.ArchitectureDocumentId == architectureDocument.Id).OrderByDescending(x => x.VersionNumber).FirstOrDefaultAsync(ct);
        var architectureContext = architectureDocument is not null && architectureVersion is not null && architectureVersion.SrsVersionNumber == approvedSrs.VersionNumber ? architectureVersion.Content : null;
        if (project.ArchitectureRequired && architectureContext is null) return Conflict(new { message = "Approve the current architecture before generating diagrams." });
        if (architectureDocument is not null && architectureContext is null) return Conflict(new { message = "Approve the current architecture before generating diagrams." });
        using var request = new HttpRequestMessage(HttpMethod.Post, route)
        {
            Content = JsonContent.Create(new
            {
                projectName = project.Name,
                projectDescription = project.Description,
                srsVersionNumber = approvedSrs.VersionNumber,
                requirementsVersionNumber = approvedSrs.RequirementsVersionNumber,
                srsContent = approvedSrs.Content,
                approvedRequirements = requirements
                , approvedArchitecture = architectureContext
            })
        };
        request.Headers.Add("X-IntelliSE-Service-Key", serviceKey);

        try
        {
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            if (response.StatusCode == HttpStatusCode.TooManyRequests) return StatusCode(429, new { message = "The AI service is temporarily busy. Please try again." });
            if (response.StatusCode == HttpStatusCode.GatewayTimeout) return StatusCode(504, new { message = "AI processing timed out. Please try again." });
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("AI diagram generation failed. ProjectId={ProjectId} DiagramType={DiagramType} StatusCode={StatusCode}", projectId, diagramType, (int)response.StatusCode);
                return StatusCode(StatusCodes.Status502BadGateway, new { message = "The AI service could not generate this diagram." });
            }

            var result = await response.Content.ReadFromJsonAsync<JsonElement>(JsonOptions, ct);
            if (result.ValueKind != JsonValueKind.Object) return StatusCode(502, new { message = "The AI service returned an invalid diagram." });
            if (string.Equals(diagramType, "context", StringComparison.OrdinalIgnoreCase) && !DiagramSourceValidator.ContextEntitiesAreGrounded(result, approvedSrs.Content, requirementVersion.SnapshotJson))
            {
                _logger.LogWarning("Context diagram contained an external entity unsupported by the approved project source. ProjectId={ProjectId}", projectId);
                return StatusCode(502, new { message = "The generated context diagram included an entity unsupported by the approved requirements. Please regenerate." });
            }

            return Ok(new { srsVersionNumber = approvedSrs.VersionNumber, requirementsVersionNumber = approvedSrs.RequirementsVersionNumber, result });
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "The AI service is temporarily unavailable." });
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status504GatewayTimeout, new { message = "AI processing timed out. Please try again." });
        }
    }

}
