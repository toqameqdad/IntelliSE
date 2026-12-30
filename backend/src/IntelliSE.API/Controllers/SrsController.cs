using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using IntelliSE.Domain.Entities;
using IntelliSE.Infrastructure.Persistence;
using IntelliSE.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace IntelliSE.API.Controllers;

[ApiController]
[Route("api/projects/{projectId:int}/srs")]
[Authorize]
public sealed class SrsController : ControllerBase
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { PropertyNameCaseInsensitive = true };
    private static readonly string[] RequiredHeadings = [
        "1. Document Control", "2. Table of Contents", "3. Introduction", "4. Overall Description",
        "5. System Workflow and State Rules", "6. Functional Requirements", "7. Non-Functional Requirements",
        "8. Data Requirements", "9. Business Rules", "10. External Interface Requirements",
        "11. Acceptance Criteria", "12. Items Reserved for Implementation Decisions"
    ];

    private readonly IntelliSEDbContext _db;
    private readonly IHttpClientFactory _clients;
    private readonly IConfiguration _configuration;
    private readonly ILogger<SrsController> _logger;

    public SrsController(IntelliSEDbContext db, IHttpClientFactory clients, IConfiguration configuration, ILogger<SrsController> logger)
    { _db = db; _clients = clients; _configuration = configuration; _logger = logger; }

    [HttpGet]
    public async Task<IActionResult> Get(int projectId, [FromQuery] int? requirementsVersionId, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        var document = await _db.SrsDocuments.AsNoTracking().FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        var source = requirementsVersionId.HasValue
            ? await GetApprovedRequirements(project, ct, requirementsVersionId: requirementsVersionId)
            : document is null
                ? await GetApprovedRequirements(project, ct)
                : await GetApprovedRequirements(project, ct, requirementsVersionNumber: document.RequirementsVersionNumber)
                    ?? await GetApprovedRequirements(project, ct);
        if (requirementsVersionId.HasValue && source is null)
            return Conflict(new { message = "The requested approved requirements version could not be validated for this project." });
        var approved = document is null ? null : await _db.SrsVersions.AsNoTracking().Where(x => x.SrsDocumentId == document.Id)
            .OrderByDescending(x => x.VersionNumber).Select(x => new { x.VersionNumber, x.RequirementsVersionNumber, x.Content }).FirstOrDefaultAsync(ct);
        var documentMatchesRequirements = document is not null && source is not null && document.RequirementsVersionNumber == source.VersionNumber;
        return Ok(new {
            project = new { project.Id, project.Name, project.Description },
            requirementsApproved = source is not null,
            requirementsVersionNumber = source?.VersionNumber,
            requirementsVersionId = source?.Id,
            requirements = source?.Requirements,
            draft = documentMatchesRequirements ? new { content = document!.DraftContent, rowVersion = Convert.ToBase64String(document.RowVersion), updatedAtUtc = document.UpdatedAtUtc } : null,
            latestApprovedVersion = documentMatchesRequirements ? approved?.VersionNumber : null,
            isApproved = documentMatchesRequirements && approved is not null && approved.RequirementsVersionNumber == source!.VersionNumber && approved.Content == document!.DraftContent
        });
    }

    [HttpGet("export/docx")]
    public async Task<IActionResult> ExportDocx(int projectId, [FromQuery] int? versionNumber, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        var document = await _db.SrsDocuments.AsNoTracking().FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        if (document is null || string.IsNullOrWhiteSpace(document.DraftContent)) return NotFound();

        var approvedVersion = versionNumber.HasValue
            ? await _db.SrsVersions.AsNoTracking().Where(x => x.SrsDocumentId == document.Id && x.VersionNumber == versionNumber.Value)
                .Select(x => new { x.VersionNumber, x.Content }).FirstOrDefaultAsync(ct)
            : null;
        if (versionNumber.HasValue && approvedVersion is null) return NotFound();
        var isApproved = approvedVersion is not null;
        var content = approvedVersion?.Content ?? document.DraftContent;
        var versionLabel = isApproved ? $"Version {approvedVersion!.VersionNumber}" : "Draft";
        var bytes = SrsDocxExporter.Create(project.Name, versionLabel, content);
        var safeProjectName = string.Join("-", project.Name.Split(Path.GetInvalidFileNameChars(), StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
        if (string.IsNullOrWhiteSpace(safeProjectName)) safeProjectName = "Project";
        Response.Headers.Append("Access-Control-Expose-Headers", "Content-Disposition");
        return File(bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", $"{safeProjectName}-SRS-{(isApproved ? $"v{approvedVersion!.VersionNumber}" : "Draft")}.docx");
    }

    [HttpGet("export/pdf")]
    public async Task<IActionResult> ExportPdf(int projectId, [FromQuery] int? versionNumber, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        var document = await _db.SrsDocuments.AsNoTracking().FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        if (document is null || string.IsNullOrWhiteSpace(document.DraftContent)) return NotFound();

        var approvedVersion = versionNumber.HasValue
            ? await _db.SrsVersions.AsNoTracking().Where(x => x.SrsDocumentId == document.Id && x.VersionNumber == versionNumber.Value)
                .Select(x => new { x.VersionNumber, x.Content }).FirstOrDefaultAsync(ct)
            : null;
        if (versionNumber.HasValue && approvedVersion is null) return NotFound();

        var isApproved = approvedVersion is not null;
        var versionLabel = isApproved ? $"Version {approvedVersion!.VersionNumber}" : "Draft";
        var content = SrsPdfExporter.WithDocumentStatus(approvedVersion?.Content ?? document.DraftContent, isApproved);
        var bytes = SrsPdfExporter.Create(project.Name, versionLabel, content);
        var safeProjectName = string.Join("-", project.Name.Split(Path.GetInvalidFileNameChars(), StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
        if (string.IsNullOrWhiteSpace(safeProjectName)) safeProjectName = "Project";
        Response.Headers.Append("Access-Control-Expose-Headers", "Content-Disposition");
        return File(bytes, "application/pdf", $"{safeProjectName}-SRS-{(isApproved ? $"v{approvedVersion!.VersionNumber}" : "Draft")}.pdf");
    }

    [HttpPost("generate")]
    [RequestSizeLimit(32_768)]
    public async Task<IActionResult> Generate(int projectId, [FromQuery] int? requirementsVersionId, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        var source = await GetApprovedRequirements(project, ct, requirementsVersionId: requirementsVersionId);
        if (source is null) return Conflict(new { message = requirementsVersionId is null
            ? "An approved requirements version is required before SRS generation."
            : "The requested approved requirements version no longer matches the latest approved snapshot." });
        if (source.Requirements.Count == 0 || source.Requirements.Any(r => string.IsNullOrWhiteSpace(r.Description)))
            return Conflict(new { message = "The approved requirements snapshot is incomplete." });

        try
        {
            var functional = source.Requirements.Where(r => IsFunctional(r.Type)).Select(MapAiRequirement).ToList();
            var nonFunctional = source.Requirements.Where(r => !IsFunctional(r.Type)).Select(MapAiRequirement).ToList();
            using var response = await CallAi(new {
                projectName = project.Name,
                projectDescription = project.Description,
                functionalRequirements = functional,
                nonFunctionalRequirements = nonFunctional
            }, ct);
            var aiJson = await response.Content.ReadAsStringAsync(ct);
            using var parsed = JsonDocument.Parse(aiJson);
            var content = FormatDocument(project.Name, source.VersionNumber, parsed.RootElement, source.Requirements);
            ValidateDocument(content, source.Requirements);

            var document = await _db.SrsDocuments.FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
            if (document is null)
            {
                document = new SrsDocument { ProjectId = projectId, DraftContent = content, RequirementsVersionNumber = source.VersionNumber };
                _db.SrsDocuments.Add(document);
            }
            else
            {
                document.DraftContent = content;
                document.RequirementsVersionNumber = source.VersionNumber;
                document.UpdatedAtUtc = DateTime.UtcNow;
            }
            if (project.WorkflowState == "SrsApproved") project.WorkflowState = "RequirementsApproved";
            project.UpdatedAtUtc = DateTime.UtcNow;
            await _db.SaveChangesAsync(ct);
            return Ok(new { content = document.DraftContent, rowVersion = Convert.ToBase64String(document.RowVersion), updatedAtUtc = document.UpdatedAtUtc, requirementsVersionNumber = source.VersionNumber, requirementsVersionId = source.Id });
        }
        catch (AiUnavailableException)
        {
            return Problem(statusCode: 503, title: "SRS generation is temporarily unavailable.");
        }
        catch (AiProviderException ex) when (ex.StatusCode == 429)
        {
            return Problem(statusCode: 429, title: "The AI provider is busy. Please try again later.");
        }
        catch (AiProviderException ex) when (ex.StatusCode == 504)
        {
            return Problem(statusCode: 504, title: "The AI provider timed out. Please try again.");
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(ex, "SRS provider returned malformed output. ProjectId={ProjectId}", projectId);
            return Problem(statusCode: 502, title: "The AI service returned an invalid SRS. Please retry generation.");
        }
        catch (InvalidDataException ex)
        {
            _logger.LogWarning(ex, "SRS provider output failed validation. ProjectId={ProjectId}", projectId);
            return Problem(statusCode: 502, title: "The AI service returned an incomplete SRS. Please retry generation.");
        }
    }

    [HttpPut("draft")]
    [RequestSizeLimit(1_100_000)]
    public async Task<IActionResult> SaveDraft(int projectId, SaveDraftRequest request, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        if (string.IsNullOrWhiteSpace(request.Content) || request.Content.Length > 1_000_000)
            return BadRequest(new { message = "SRS content must be between 1 and 1,000,000 characters." });
        var document = await _db.SrsDocuments.FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        if (document is null) return Conflict(new { message = "Generate the SRS before saving a draft." });
        var source = await GetApprovedRequirements(project, ct, requirementsVersionNumber: document.RequirementsVersionNumber);
        if (source is null) return Conflict(new { message = "Approved requirements changed. Regenerate the SRS before saving a draft." });
        if (document.RequirementsVersionNumber != source.VersionNumber)
            return Conflict(new { message = "The approved requirements version changed. Regenerate the SRS." });
        if (!HasCurrentRowVersion(document, request.RowVersion)) return Conflict(new { message = "This SRS draft changed in another session. Reload the latest draft before saving." });
        document.DraftContent = request.Content;
        document.UpdatedAtUtc = DateTime.UtcNow;
        if (project.WorkflowState == "SrsApproved") project.WorkflowState = "RequirementsApproved";
        project.UpdatedAtUtc = DateTime.UtcNow;
        try { await _db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Conflict(new { message = "This SRS draft changed in another session. Reload the latest draft before saving." }); }
        return Ok(new { content = document.DraftContent, rowVersion = Convert.ToBase64String(document.RowVersion), updatedAtUtc = document.UpdatedAtUtc, requirementsVersionNumber = source.VersionNumber, requirementsVersionId = source.Id });
    }

    [HttpPost("approve")]
    public async Task<IActionResult> Approve(int projectId, SaveDraftRequest request, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        var document = await _db.SrsDocuments.FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        if (document is null) return Conflict(new { message = "Generate and save an SRS draft before approval." });
        var source = await GetApprovedRequirements(project, ct, requirementsVersionNumber: document.RequirementsVersionNumber);
        if (source is null) return Conflict(new { message = "Approved requirements changed. Regenerate the SRS before approval." });
        if (document.RequirementsVersionNumber != source.VersionNumber) return Conflict(new { message = "The approved requirements version changed. Regenerate the SRS." });
        if (!HasCurrentRowVersion(document, request.RowVersion)) return Conflict(new { message = "This SRS draft changed in another session. Reload before approval." });
        document.DraftContent = request.Content ?? document.DraftContent;
        try { ValidateDocument(document.DraftContent, source.Requirements); }
        catch (InvalidDataException ex) { return BadRequest(new { message = ex.Message }); }
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        await using var tx = await _db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var version = (await _db.SrsVersions.Where(x => x.SrsDocumentId == document.Id).Select(x => (int?)x.VersionNumber).MaxAsync(ct) ?? 0) + 1;
        _db.SrsVersions.Add(new SrsVersion { SrsDocumentId = document.Id, VersionNumber = version, RequirementsVersionNumber = source.VersionNumber, Content = document.DraftContent, ApprovedByUserId = userId, ApprovedAtUtc = DateTime.UtcNow });
        document.UpdatedAtUtc = DateTime.UtcNow;
        project.WorkflowState = "SrsApproved";
        project.ArchitectureRequired = true;
        project.UpdatedAtUtc = DateTime.UtcNow;
        try { await _db.SaveChangesAsync(ct); await tx.CommitAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Conflict(new { message = "This SRS draft changed in another session. Reload before approval." }); }
        return Ok(new { versionNumber = version, content = document.DraftContent, approvedAtUtc = DateTime.UtcNow, requirementsVersionNumber = source.VersionNumber, requirementsVersionId = source.Id, rowVersion = Convert.ToBase64String(document.RowVersion) });
    }

    [HttpGet("versions")]
    public async Task<IActionResult> Versions(int projectId, CancellationToken ct)
    {
        if (await OwnedProject(projectId, ct) is null) return NotFound();
        return Ok(await _db.SrsVersions.AsNoTracking().Where(x => x.Document.ProjectId == projectId).OrderByDescending(x => x.VersionNumber)
            .Select(x => new { x.VersionNumber, x.RequirementsVersionNumber, x.ApprovedAtUtc, x.ApprovedByUserId }).ToListAsync(ct));
    }

    [HttpGet("versions/{version:int}")]
    public async Task<IActionResult> Version(int projectId, int version, CancellationToken ct)
    {
        if (await OwnedProject(projectId, ct) is null) return NotFound();
        var row = await _db.SrsVersions.AsNoTracking().FirstOrDefaultAsync(x => x.Document.ProjectId == projectId && x.VersionNumber == version, ct);
        return row is null ? NotFound() : Ok(new { row.VersionNumber, row.RequirementsVersionNumber, row.ApprovedAtUtc, row.Content });
    }

    [HttpPost("versions/{version:int}/restore")]
    public async Task<IActionResult> Restore(int projectId, int version, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        var document = await _db.SrsDocuments.FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        if (document is null) return NotFound();
        var historical = await _db.SrsVersions.AsNoTracking().FirstOrDefaultAsync(x => x.SrsDocumentId == document.Id && x.VersionNumber == version, ct);
        if (historical is null) return NotFound();
        var source = await GetApprovedRequirements(project, ct, requirementsVersionNumber: historical.RequirementsVersionNumber);
        if (source is null) return Conflict(new { message = "Approved requirements changed. This SRS version can no longer be restored." });
        if (historical.RequirementsVersionNumber != source.VersionNumber) return Conflict(new { message = "This version references a different approved requirements version and cannot be restored." });
        try { ValidateDocument(historical.Content, source.Requirements); }
        catch (InvalidDataException ex) { return Conflict(new { message = ex.Message }); }
        await using var tx = await _db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var next = (await _db.SrsVersions.Where(x => x.SrsDocumentId == document.Id).Select(x => (int?)x.VersionNumber).MaxAsync(ct) ?? 0) + 1;
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var now = DateTime.UtcNow;
        document.DraftContent = historical.Content;
        document.UpdatedAtUtc = now;
        _db.SrsVersions.Add(new SrsVersion { SrsDocumentId = document.Id, VersionNumber = next, RequirementsVersionNumber = source.VersionNumber, Content = historical.Content, ApprovedByUserId = userId, ApprovedAtUtc = now });
        project.WorkflowState = "SrsApproved";
        project.UpdatedAtUtc = now;
        try { await _db.SaveChangesAsync(ct); await tx.CommitAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Conflict(new { message = "The SRS changed in another session. Reload version history and retry." }); }
        return Ok(new { versionNumber = next, content = document.DraftContent, approvedAtUtc = now, requirementsVersionNumber = source.VersionNumber, requirementsVersionId = source.Id, rowVersion = Convert.ToBase64String(document.RowVersion) });
    }

    private async Task<Project?> OwnedProject(int projectId, CancellationToken ct)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return null;
        return await _db.Projects.FirstOrDefaultAsync(p => p.Id == projectId && p.UserId == userId, ct);
    }

    private async Task<ApprovedSource?> GetApprovedRequirements(Project project, CancellationToken ct, int? requirementsVersionNumber = null, int? requirementsVersionId = null)
    {
        var versions = _db.RequirementVersions.AsNoTracking().Where(x => x.ProjectId == project.Id);
        var latest = await versions.OrderByDescending(x => x.VersionNumber).FirstOrDefaultAsync(ct);
        var version = requirementsVersionId.HasValue
            ? await versions.FirstOrDefaultAsync(x => x.Id == requirementsVersionId.Value, ct)
            : requirementsVersionNumber.HasValue
                ? await versions.FirstOrDefaultAsync(x => x.VersionNumber == requirementsVersionNumber.Value, ct)
                : latest;
        if (version is null || latest is null) return null;
        var current = await _db.Requirements.AsNoTracking().Where(x => x.ProjectId == project.Id).ToListAsync(ct);
        if (!ApprovedRequirementsSnapshot.IsCurrentForProject(project, version, latest, current)) return null;

        var requirements = JsonSerializer.Deserialize<List<RequirementSnapshot>>(version.SnapshotJson, JsonOptions);
        return requirements is null ? null : new ApprovedSource(version.Id, version.VersionNumber, requirements);
    }

    private async Task<HttpResponseMessage> CallAi(object body, CancellationToken ct)
    {
        var baseUrl = _configuration["Ai:BaseUrl"];
        var key = _configuration["Ai:InternalApiKey"];
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var baseUri) || baseUri.Scheme is not ("http" or "https") || (baseUri.Scheme == "http" && !baseUri.IsLoopback) || string.IsNullOrWhiteSpace(key))
        {
            _logger.LogError("SRS AI service configuration is incomplete. BaseUrlConfigured={BaseUrlConfigured} InternalKeyConfigured={InternalKeyConfigured}", !string.IsNullOrWhiteSpace(baseUrl), !string.IsNullOrWhiteSpace(key));
            throw new AiUnavailableException();
        }
        var client = _clients.CreateClient("IntelliSE.AI"); client.BaseAddress = baseUri; client.Timeout = TimeSpan.FromSeconds(120);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/ai/srs/generate") { Content = JsonContent.Create(body) };
        request.Headers.Add("X-IntelliSE-Service-Key", key);
        try
        {
            var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!response.IsSuccessStatusCode)
            {
                var status = (int)response.StatusCode;
                response.Dispose();
                if (status is 429 or 504) throw new AiProviderException(status);
                throw new AiUnavailableException();
            }
            return response;
        }
        catch (HttpRequestException) { throw new AiUnavailableException(); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new AiUnavailableException(); }
    }

    private static object MapAiRequirement(RequirementSnapshot row) => new {
        id = row.RequirementCode,
        type = IsFunctional(row.Type) ? "functional" : "non_functional",
        description = row.Description,
        priority = row.Priority.Equals("Must", StringComparison.OrdinalIgnoreCase) ? "must" : "should",
        rationale = row.Rationale,
        source = row.Source.Equals("Explicit", StringComparison.OrdinalIgnoreCase) ? "explicit" : "inferred",
        feasibility = string.IsNullOrWhiteSpace(row.Feasibility) ? "Not Assessed" : row.Feasibility,
        feasibilityReason = row.FeasibilityReason
    };
    private static bool IsFunctional(string type) => type.Equals("Functional", StringComparison.OrdinalIgnoreCase);

    private static string FormatDocument(string projectName, int requirementsVersion, JsonElement root, IReadOnlyList<RequirementSnapshot> requirements)
    {
        var sections = new (string Title, string Property)[] {
            ("3. Introduction", "introduction"), ("4. Overall Description", "overallDescription"),
            ("5. System Workflow and State Rules", "systemWorkflowAndStateRules"), ("6. Functional Requirements", "functionalRequirements"),
            ("7. Non-Functional Requirements", "nonFunctionalRequirements"), ("8. Data Requirements", "dataRequirements"),
            ("9. Business Rules", "businessRules"), ("10. External Interface Requirements", "externalInterfaceRequirements"),
            ("11. Acceptance Criteria", "acceptanceCriteria"), ("12. Items Reserved for Implementation Decisions", "implementationDecisions")
        };
        var lines = new List<string> { "# Software Requirements Specification", "", "## 1. Document Control", "", $"- **Project:** {projectName}", $"- **Requirements source:** Approved Requirements Version {requirementsVersion}", $"- **Document status:** Draft", $"- **Generated:** {DateTime.UtcNow:yyyy-MM-dd HH:mm} UTC", "", "## 2. Table of Contents", "" };
        lines.AddRange(sections.Select(x => $"- {x.Title}"));
        foreach (var (title, property) in sections)
        {
            lines.Add(""); lines.Add($"## {title}"); lines.Add("");
            if (!root.TryGetProperty(property, out var value)) throw new InvalidDataException($"SRS section '{title}' is missing.");
            AppendValue(lines, value, requirements);
        }
        return string.Join("\n", lines).Trim() + "\n";
    }

    private static void AppendValue(List<string> lines, JsonElement value, IReadOnlyList<RequirementSnapshot> requirements)
    {
        if (value.ValueKind == JsonValueKind.Object)
        {
            foreach (var property in value.EnumerateObject())
            {
                lines.Add($"### {Humanize(property.Name)}");
                AppendValue(lines, property.Value, requirements);
            }
        }
        else if (value.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in value.EnumerateArray())
            {
                if (item.ValueKind == JsonValueKind.Object)
                {
                    var fields = item.EnumerateObject().ToDictionary(x => x.Name, x => x.Value, StringComparer.OrdinalIgnoreCase);
                    var id = fields.TryGetValue("id", out var idValue) ? idValue.ToString() : "";
                    var desc = fields.TryGetValue("description", out var descValue) ? descValue.ToString() : "";
                    var category = fields.TryGetValue("category", out var catValue) ? $" ({catValue})" : "";
                    lines.Add($"- **{id}{category}:** {desc}");
                    var requirement = requirements.FirstOrDefault(x => x.RequirementCode.Equals(id, StringComparison.OrdinalIgnoreCase));
                    if (requirement is not null)
                    {
                        var feasibility = string.IsNullOrWhiteSpace(requirement.Feasibility) ? "Not Assessed" : requirement.Feasibility;
                        lines.Add($"  - **Technical feasibility:** {feasibility}{(string.IsNullOrWhiteSpace(requirement.FeasibilityReason) ? "" : $" — {requirement.FeasibilityReason}")}");
                    }
                }
                else lines.Add($"- {item.ToString()}");
            }
        }
        else if (value.ValueKind == JsonValueKind.String) lines.Add(value.GetString() ?? "");
        else lines.Add(value.ToString());
        lines.Add("");
    }

    private static string Humanize(string value) => string.Concat(value.Select((c, i) => i > 0 && char.IsUpper(c) ? " " + c : c.ToString())).Trim();

    private static void ValidateDocument(string content, IReadOnlyList<RequirementSnapshot> requirements)
    {
        if (string.IsNullOrWhiteSpace(content) || RequiredHeadings.Any(h => !content.Contains(h, StringComparison.OrdinalIgnoreCase)))
            throw new InvalidDataException("The SRS must contain all 12 required sections.");
        var functional = SectionContent(content, RequiredHeadings[5]);
        var nonFunctional = SectionContent(content, RequiredHeadings[6]);
        foreach (var requirement in requirements)
        {
            var section = IsFunctional(requirement.Type) ? functional : nonFunctional;
            if (!section.Contains(requirement.RequirementCode, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException($"The SRS is missing approved requirement {requirement.RequirementCode} in its requirements section.");
        }
    }

    private static string SectionContent(string content, string heading)
    {
        var marker = $"## {heading}";
        var start = content.IndexOf(marker, StringComparison.OrdinalIgnoreCase);
        if (start < 0) return string.Empty;
        start += marker.Length;
        var end = content.Length;
        foreach (var next in RequiredHeadings)
        {
            var index = content.IndexOf($"\n## {next}", start, StringComparison.OrdinalIgnoreCase);
            if (index >= 0 && index < end) end = index;
        }
        return content[start..end];
    }

    private static bool HasCurrentRowVersion(SrsDocument document, string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return false;
        try { return Convert.FromBase64String(value).SequenceEqual(document.RowVersion); }
        catch (FormatException) { return false; }
    }

    public sealed record SaveDraftRequest(string Content, string? RowVersion);
    private sealed record RequirementSnapshot(int Id, string RequirementCode, string Description, string Type, string Priority, string Source, string Rationale, string Status, string Feasibility = "Not Assessed", string FeasibilityReason = "");
    private sealed record ApprovedSource(int Id, int VersionNumber, List<RequirementSnapshot> Requirements);
    private sealed class AiUnavailableException : Exception;
    private sealed class AiProviderException(int statusCode) : Exception { public int StatusCode { get; } = statusCode; }
}
