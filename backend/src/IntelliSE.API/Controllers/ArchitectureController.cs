using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using IntelliSE.API.Services;
using IntelliSE.Domain.Entities;
using IntelliSE.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace IntelliSE.API.Controllers;

[ApiController]
[Route("api/projects/{projectId:int}/architecture")]
[Authorize]
public sealed class ArchitectureController(IntelliSEDbContext db, IHttpClientFactory clients, IConfiguration configuration, ILogger<ArchitectureController> logger) : ControllerBase
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { PropertyNameCaseInsensitive = true };
    private static readonly string[] Headings = ["Architecture Overview", "Architecture Style and Justification", "System Components and Responsibilities", "Technology Stack and Justification", "Component Interactions and Communication", "Data Architecture", "Deployment Architecture", "Security and Scalability Considerations", "Key Architecture Decisions and Trade-offs"];

    [HttpGet]
    public async Task<IActionResult> Get(int projectId, CancellationToken ct)
    {
        var project = await Owned(projectId, ct); if (project is null) return NotFound();
        var source = await ApprovedSrs(project, ct);
        var doc = await db.ArchitectureDocuments.AsNoTracking().FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        var latest = doc is null ? null : await db.ArchitectureVersions.AsNoTracking().Where(x => x.ArchitectureDocumentId == doc.Id).OrderByDescending(x => x.VersionNumber).FirstOrDefaultAsync(ct);
        var approvedForCurrentSrs = IsApprovedForCurrentSrs(latest?.SrsVersionNumber, source?.VersionNumber);
        var draftMatchesApproved = approvedForCurrentSrs && doc is not null && latest is not null && doc.DraftContent == latest.Content && doc.SrsVersionNumber == latest.SrsVersionNumber;
        return Ok(new { project = new { project.Id, project.Name, project.Description }, architectureRequired = project.ArchitectureRequired, srsApproved = source is not null,
            srsVersionNumber = source?.VersionNumber,
            draft = doc is null ? null : new { content = doc.DraftContent, srsVersionNumber = doc.SrsVersionNumber, rowVersion = Convert.ToBase64String(doc.RowVersion), updatedAtUtc = doc.UpdatedAtUtc },
            latestApprovedVersion = latest?.VersionNumber, approvedArchitecture = latest is null ? null : new { versionNumber = latest.VersionNumber, srsVersionNumber = latest.SrsVersionNumber, content = latest.Content, latest.ApprovedAtUtc },
            hasApprovedVersion = latest is not null, isApproved = approvedForCurrentSrs, draftIsApproved = draftMatchesApproved });
    }

    [HttpPost("generate")]
    [RequestSizeLimit(32768)]
    public async Task<IActionResult> Generate(int projectId, CancellationToken ct)
    {
        var project = await Owned(projectId, ct); if (project is null) return NotFound();
        var source = await ApprovedSrs(project, ct); if (source is null) return Conflict(new { message = "Approve the current SRS before generating architecture." });
        var baseUrl = configuration["Ai:BaseUrl"]; var key = configuration["Ai:InternalApiKey"];
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https") || (uri.Scheme == "http" && !uri.IsLoopback) || string.IsNullOrWhiteSpace(key)) return StatusCode(503, new { message = "The AI service is temporarily unavailable." });
        var client = clients.CreateClient("IntelliSE.AI"); client.BaseAddress = uri; client.Timeout = TimeSpan.FromSeconds(270);
        using var req = new HttpRequestMessage(HttpMethod.Post, "/api/ai/architecture/generate") { Content = JsonContent.Create(new { projectName = project.Name, projectDescription = project.Description, srsContent = source.Value.Content, approvedRequirements = source.Value.Requirements }) };
        req.Headers.Add("X-IntelliSE-Service-Key", key);
        try
        {
            using var response = await client.SendAsync(req, ct);
            if (response.StatusCode == HttpStatusCode.TooManyRequests) return StatusCode(429);
            if (response.StatusCode == HttpStatusCode.GatewayTimeout) return StatusCode(504);
            if (!response.IsSuccessStatusCode) return StatusCode(502, new { message = "Architecture generation failed." });
            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
            var content = Format(project.Name, source.Value.VersionNumber, json.RootElement);
            var doc = await GetDocument(projectId, ct);
            if (doc is null) { doc = new ArchitectureDocument { ProjectId = projectId, DraftContent = content, SrsVersionNumber = source.Value.VersionNumber }; db.ArchitectureDocuments.Add(doc); }
            else { doc.DraftContent = content; doc.SrsVersionNumber = source.Value.VersionNumber; doc.UpdatedAtUtc = DateTime.UtcNow; }
            if (project.WorkflowState == "ArchitectureApproved") project.WorkflowState = "SrsApproved";
            await db.SaveChangesAsync(ct);
            return Ok(new { content, rowVersion = Convert.ToBase64String(doc.RowVersion), updatedAtUtc = doc.UpdatedAtUtc, srsVersionNumber = source.Value.VersionNumber });
        }
        catch (HttpRequestException) { return StatusCode(503); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { return StatusCode(504); }
        catch (JsonException ex) { logger.LogWarning(ex, "Architecture AI returned malformed output for project {ProjectId}", projectId); return StatusCode(502); }
    }

    [HttpPut("draft")]
    public async Task<IActionResult> Save(int projectId, SaveRequest request, CancellationToken ct)
    {
        var project = await Owned(projectId, ct); if (project is null) return NotFound();
        var source = await ApprovedSrs(project, ct); var doc = await GetDocument(projectId, ct);
        if (source is null || doc is null || doc.SrsVersionNumber != source.Value.VersionNumber) return Conflict(new { message = "Approved SRS changed. Regenerate architecture." });
        if (string.IsNullOrWhiteSpace(request.Content) || request.Content.Length > 1000000) return BadRequest();
        if (!HasRowVersion(doc, request.RowVersion)) return Conflict(new { message = "Architecture draft changed in another session." });
        doc.DraftContent = request.Content; doc.UpdatedAtUtc = DateTime.UtcNow;
        if (project.WorkflowState == "ArchitectureApproved") project.WorkflowState = "SrsApproved";
        try { await db.SaveChangesAsync(ct); } catch (DbUpdateConcurrencyException) { return Conflict(); }
        return Ok(new { content = doc.DraftContent, rowVersion = Convert.ToBase64String(doc.RowVersion), updatedAtUtc = doc.UpdatedAtUtc });
    }

    [HttpPost("approve")]
    public async Task<IActionResult> Approve(int projectId, SaveRequest request, CancellationToken ct)
    {
        var project = await Owned(projectId, ct); if (project is null) return NotFound();
        var source = await ApprovedSrs(project, ct); var doc = await GetDocument(projectId, ct);
        if (source is null) return Conflict(new { message = "Approve the current SRS before approving architecture." });
        if (doc is null) return Conflict(new { message = "Generate architecture from the current approved SRS before approval." });
        if (doc.SrsVersionNumber != source.Value.VersionNumber) return Conflict(new { message = $"This architecture draft is based on SRS Version {doc.SrsVersionNumber}. Generate a draft from current SRS Version {source.Value.VersionNumber} before approval." });
        if (!HasRowVersion(doc, request.RowVersion)) return Conflict();
        var content = request.Content ?? doc.DraftContent;
        if (Headings.Any(x => !content.Contains(x, StringComparison.OrdinalIgnoreCase))) return BadRequest(new { message = "Architecture must contain all nine sections." });
        var version = (await db.ArchitectureVersions.Where(x => x.ArchitectureDocumentId == doc.Id).Select(x => (int?)x.VersionNumber).MaxAsync(ct) ?? 0) + 1;
        var now = DateTime.UtcNow; var uid = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        doc.DraftContent = content; doc.UpdatedAtUtc = now;
        db.ArchitectureVersions.Add(new ArchitectureVersion { ArchitectureDocumentId = doc.Id, VersionNumber = version, SrsVersionNumber = source.Value.VersionNumber, Content = content, ApprovedByUserId = uid, ApprovedAtUtc = now });
        project.WorkflowState = "ArchitectureApproved"; project.UpdatedAtUtc = now;
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        try { await db.SaveChangesAsync(ct); await tx.CommitAsync(ct); } catch (DbUpdateConcurrencyException) { return Conflict(new { message = "Architecture changed in another session. Reload and retry." }); }
        return Ok(new { versionNumber = version, content, approvedAtUtc = now, rowVersion = Convert.ToBase64String(doc.RowVersion) });
    }

    [HttpGet("versions")]
    public async Task<IActionResult> Versions(int projectId, CancellationToken ct) { if (await Owned(projectId, ct) is null) return NotFound(); return Ok(await db.ArchitectureVersions.AsNoTracking().Where(x => x.Document.ProjectId == projectId).OrderByDescending(x => x.VersionNumber).Select(x => new { x.VersionNumber, x.SrsVersionNumber, x.ApprovedAtUtc, x.ApprovedByUserId }).ToListAsync(ct)); }
    [HttpGet("versions/{version:int}")]
    public async Task<IActionResult> Version(int projectId, int version, CancellationToken ct) { if (await Owned(projectId, ct) is null) return NotFound(); var row = await db.ArchitectureVersions.AsNoTracking().FirstOrDefaultAsync(x => x.Document.ProjectId == projectId && x.VersionNumber == version, ct); return row is null ? NotFound() : Ok(new { row.VersionNumber, row.SrsVersionNumber, row.ApprovedAtUtc, row.Content }); }

    private async Task<Project?> Owned(int id, CancellationToken ct) { if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var uid)) return null; return await db.Projects.FirstOrDefaultAsync(x => x.Id == id && x.UserId == uid, ct); }
    private Task<ArchitectureDocument?> GetDocument(int id, CancellationToken ct) => db.ArchitectureDocuments.FirstOrDefaultAsync(x => x.ProjectId == id, ct);
    private async Task<(int VersionNumber, string Content, JsonElement Requirements)?> ApprovedSrs(Project project, CancellationToken ct)
    {
        var doc = await db.SrsDocuments.AsNoTracking().FirstOrDefaultAsync(x => x.ProjectId == project.Id, ct); if (doc is null) return null;
        var v = await db.SrsVersions.AsNoTracking().Where(x => x.SrsDocumentId == doc.Id).OrderByDescending(x => x.VersionNumber).FirstOrDefaultAsync(ct);
        if (v is null || doc.DraftContent != v.Content) return null;
        var requirements = db.RequirementVersions.AsNoTracking().Where(x => x.ProjectId == project.Id);
        var latestRequirements = await requirements.OrderByDescending(x => x.VersionNumber).FirstOrDefaultAsync(ct);
        var selectedRequirements = await requirements.FirstOrDefaultAsync(x => x.VersionNumber == v.RequirementsVersionNumber, ct);
        if (latestRequirements is null || selectedRequirements is null) return null;
        try
        {
            var current = await db.Requirements.AsNoTracking().Where(x => x.ProjectId == project.Id).ToListAsync(ct);
            if (!ApprovedRequirementsSnapshot.IsCurrentForProject(project, selectedRequirements, latestRequirements, current)) return null;
            return (v.VersionNumber, v.Content, JsonDocument.Parse(latestRequirements.SnapshotJson).RootElement.Clone());
        }
        catch (JsonException) { return null; }
    }
    private static bool IsApprovedForCurrentSrs(int? approvedSrsVersion, int? currentSrsVersion) => approvedSrsVersion.HasValue && currentSrsVersion.HasValue && approvedSrsVersion.Value == currentSrsVersion.Value;
    private static string Format(string name, int srsVersion, JsonElement root)
    {
        var props = new (string Heading, string Key)[] { ("Architecture Overview","architectureOverview"),("Architecture Style and Justification","architectureStyleAndJustification"),("System Components and Responsibilities","systemComponentsAndResponsibilities"),("Technology Stack and Justification","technologyStackAndJustification"),("Component Interactions and Communication","componentInteractionsAndCommunication"),("Data Architecture","dataArchitecture"),("Deployment Architecture","deploymentArchitecture"),("Security and Scalability Considerations","securityAndScalabilityConsiderations"),("Key Architecture Decisions and Trade-offs","keyArchitectureDecisionsAndTradeOffs") };
        var lines = new List<string> { "# Architecture Design", "", $"Project: {name}", $"Approved SRS: Version {srsVersion}", "", "Document status: Draft" };
        foreach (var (heading,key) in props) { if (!root.TryGetProperty(key, out var value) || value.ValueKind != JsonValueKind.String || string.IsNullOrWhiteSpace(value.GetString())) throw new JsonException($"Missing architecture section {heading}"); lines.Add(""); lines.Add($"## {heading}"); lines.Add(""); lines.Add(value.GetString()!); }
        return string.Join("\n", lines) + "\n";
    }
    private static bool HasRowVersion(ArchitectureDocument doc, string? token) { try { return !string.IsNullOrWhiteSpace(token) && Convert.FromBase64String(token).SequenceEqual(doc.RowVersion); } catch (FormatException) { return false; } }
    public sealed record SaveRequest(string? Content, string? RowVersion);
}
