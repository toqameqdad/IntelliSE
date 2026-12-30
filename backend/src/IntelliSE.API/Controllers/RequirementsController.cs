using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Serialization;
using IntelliSE.Domain.Entities;
using IntelliSE.Domain.Enums;
using IntelliSE.API.Services;
using IntelliSE.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace IntelliSE.API.Controllers;

[ApiController]
[Route("api/projects/{projectId:int}/requirements")]
[Authorize]
public sealed class RequirementsController : ControllerBase
{
    private const int MaxClarificationRounds = 5;
    private readonly IntelliSEDbContext _db;
    private readonly IHttpClientFactory _clients;
    private readonly IConfiguration _configuration;
    private readonly ILogger<RequirementsController> _logger;
    private readonly IHostEnvironment _environment;

    public RequirementsController(IntelliSEDbContext db, IHttpClientFactory clients, IConfiguration configuration, ILogger<RequirementsController> logger, IHostEnvironment environment)
    { _db = db; _clients = clients; _configuration = configuration; _logger = logger; _environment = environment; }

    [HttpGet]
    public async Task<IActionResult> Get(int projectId, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        return Ok(await BuildResult(project, ct));
    }

    [HttpPost("analyze")]
    [RequestSizeLimit(32_768)]
    public async Task<IActionResult> Analyze(int projectId, CancellationToken ct)
    {
        _logger.LogInformation("Requirements analysis request received. ProjectId={ProjectId} TraceId={TraceId}", projectId, HttpContext.TraceIdentifier);
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        if (await _db.ClarificationRounds.AnyAsync(x => x.ProjectId == projectId && x.Status == "PendingAnswers", ct))
            return Ok(await BuildResult(project, ct));

        try
        {
            var savedRequirements = await _db.Requirements.AsNoTracking()
                .Where(x => x.ProjectId == projectId)
                .OrderBy(x => x.RequirementCode)
                .ToListAsync(ct);
            if (savedRequirements.Count > 0)
            {
                var savedAnswersForCoverage = await _db.ClarificationQuestions
                    .Where(q => q.Round.ProjectId == projectId && q.Answer != null)
                    .OrderBy(q => q.Round.RoundNumber).ThenBy(q => q.Id)
                    .Select(q => new { question = q.Question, answer = q.Answer })
                    .ToListAsync(ct);
                var savedFindings = JsonSerializer.Deserialize<AnalysisFindingsDto>(project.AnalysisFindingsJson);
                var previousFindings = new AnalysisFindingsDto(
                    savedFindings?.MissingInformation ?? [],
                    savedFindings?.AmbiguousInformation ?? [],
                    savedFindings?.ConflictingInformation ?? []);
                var baselineFindings = new AnalysisFindingListsDto(
                    savedFindings?.BaselineFindings?.MissingInformation ?? previousFindings.MissingInformation ?? [],
                    savedFindings?.BaselineFindings?.AmbiguousInformation ?? previousFindings.AmbiguousInformation ?? [],
                    savedFindings?.BaselineFindings?.ConflictingInformation ?? previousFindings.ConflictingInformation ?? []);
                var findings = await CallAi<AnalysisFindingsDto>("/api/ai/requirements/analyze-coverage", new
                {
                    projectName = project.Name,
                    projectDescription = project.Description,
                    requirements = savedRequirements.Select(x => new
                    {
                        requirementId = x.RequirementCode,
                        type = x.Type == RequirementType.Functional ? "functional" : "non_functional",
                        description = x.Description
                    }).ToList(),
                    previousFindings = new AnalysisFindingListsDto(
                        previousFindings.MissingInformation,
                        previousFindings.AmbiguousInformation,
                        previousFindings.ConflictingInformation),
                    baselineFindings,
                    answers = savedAnswersForCoverage
                }, ct);
                project.AnalysisFindingsJson = JsonSerializer.Serialize(new AnalysisFindingsDto(
                    findings.MissingInformation ?? [],
                    findings.AmbiguousInformation ?? [],
                    findings.ConflictingInformation ?? [],
                    baselineFindings));
                project.UpdatedAtUtc = DateTime.UtcNow;
                await _db.SaveChangesAsync(ct);
                _logger.LogInformation("Saved requirement coverage analysis completed. ProjectId={ProjectId} RequirementCount={RequirementCount} TraceId={TraceId}", projectId, savedRequirements.Count, HttpContext.TraceIdentifier);
                return Ok(await BuildResult(project, ct));
            }

            var savedAnswers = await _db.ClarificationQuestions.Where(q => q.Round.ProjectId == projectId && q.Answer != null)
                .OrderBy(q => q.Round.RoundNumber).ThenBy(q => q.Id)
                .Select(q => new { question = q.Question, answer = q.Answer }).ToListAsync(ct);
            var clarification = savedAnswers.Count > 0
                ? await CallAi<ClarificationResult>("/api/ai/requirements/clarify/answer", new { projectName = project.Name, projectDescription = project.Description, answers = savedAnswers }, ct)
                : await CallAi<ClarificationResult>("/api/ai/requirements/clarify", new { projectName = project.Name, projectDescription = project.Description }, ct);
            var analysisFindingsJson = JsonSerializer.Serialize(new AnalysisFindingsDto(
                clarification.MissingInformation,
                clarification.AmbiguousInformation,
                clarification.ConflictingInformation,
                new AnalysisFindingListsDto(clarification.MissingInformation, clarification.AmbiguousInformation, clarification.ConflictingInformation)));
            if (clarification.NeedsClarification && clarification.Questions.Count > 0)
            {
                await using var tx = await _db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
                project.AnalysisFindingsJson = analysisFindingsJson;
                var round = await SaveRound(projectId, clarification.Questions, ct);
                if (round is not null)
                {
                    await tx.CommitAsync(ct);
                    return Ok(await BuildResult(project, ct));
                }
                await tx.CommitAsync(ct);
            }
            var generated = await GenerateRequirements(project, ct);
            project.AnalysisFindingsJson = analysisFindingsJson;
            await PersistGeneratedRequirements(project, generated, ct);
            return Ok(await BuildResult(project, ct));
        }
        catch (AiUnavailableException ex)
        {
            _logger.LogWarning("Requirements analysis failed. ProjectId={ProjectId} HttpStatus={HttpStatus} ExceptionCategory={ExceptionCategory} TraceId={TraceId}", projectId, ex.StatusCode, ex.Category, HttpContext.TraceIdentifier);
            return Problem(statusCode: ex.StatusCode, title: ex.PublicMessage);
        }
    }

    [HttpPost("clarification-rounds/{roundId:int}/answers")]
    [RequestSizeLimit(32_768)]
    public async Task<IActionResult> Answer(int projectId, int roundId, AnswerRequest request, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct);
        if (project is null) return NotFound();
        var round = await _db.ClarificationRounds.Include(x => x.Questions)
            .FirstOrDefaultAsync(x => x.Id == roundId && x.ProjectId == projectId, ct);
        if (round is null) return NotFound();
        var canRetryCompletedRound = round.Status == "Completed" &&
            round.Questions.All(q => !string.IsNullOrWhiteSpace(q.Answer)) &&
            !await _db.ClarificationRounds.AnyAsync(x => x.ProjectId == projectId && x.RoundNumber > round.RoundNumber, ct) &&
            !await _db.Requirements.AnyAsync(x => x.ProjectId == projectId, ct);
        if (round.Status != "PendingAnswers" && !canRetryCompletedRound)
            return Conflict(new { message = "This clarification round is already complete." });
        if (request.Answers is null || request.Answers.Count != round.Questions.Count || request.Answers.Any(a => a.Answer.Trim().Length is < 1 or > 4000) ||
            request.Answers.Select(a => a.QuestionId).Distinct().Count() != round.Questions.Count ||
            request.Answers.Any(a => round.Questions.All(q => q.Id != a.QuestionId)))
            return BadRequest(new { errors = new Dictionary<string, string[]> { ["answers"] = ["Provide one non-empty answer for each question in this round (up to 4000 characters)."] } });

        foreach (var answer in request.Answers)
        {
            var question = round.Questions.Single(q => q.Id == answer.QuestionId);
            if (question.Answer is not null && !string.Equals(question.Answer, answer.Answer.Trim(), StringComparison.Ordinal))
                return Conflict(new { message = "Saved answers cannot be changed while retrying clarification processing." });
            question.Answer = answer.Answer.Trim(); question.AnsweredAtUtc = DateTime.UtcNow;
        }
        if (canRetryCompletedRound)
        {
            round.Status = "PendingAnswers";
            round.CompletedAtUtc = null;
        }
        // Persist answers before the AI call. Keep the round pending until the full
        // re-analysis succeeds so the same submission can be retried safely.
        await _db.SaveChangesAsync(ct);

        var allAnswers = await _db.ClarificationQuestions.Where(q => q.Round.ProjectId == projectId && q.Answer != null)
            .OrderBy(q => q.Round.RoundNumber).ThenBy(q => q.Id)
            .Select(q => new { question = q.Question, answer = q.Answer }).ToListAsync(ct);
        try
        {
            var result = await CallAi<ClarificationResult>("/api/ai/requirements/clarify/answer", new { projectName = project.Name, projectDescription = project.Description, answers = allAnswers }, ct);
            var analysisFindingsJson = JsonSerializer.Serialize(new AnalysisFindingsDto(
                result.MissingInformation,
                result.AmbiguousInformation,
                result.ConflictingInformation,
                new AnalysisFindingListsDto(result.MissingInformation, result.AmbiguousInformation, result.ConflictingInformation)));
            if (result.NeedsClarification && result.Questions.Count > 0 && round.RoundNumber < MaxClarificationRounds)
            {
                await using var tx = await _db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
                await _db.Entry(round).ReloadAsync(ct);
                if (round.Status != "PendingAnswers")
                {
                    await tx.CommitAsync(ct);
                    return Ok(await BuildResult(project, ct));
                }
                project.AnalysisFindingsJson = analysisFindingsJson;
                await SaveRound(projectId, result.Questions, ct);
                round.Status = "Completed"; round.CompletedAtUtc = DateTime.UtcNow;
                await _db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return Ok(await BuildResult(project, ct));
            }
            // AI's sufficient-information decision ends the loop. The five-round guard caps provider loops.
            if (result.NeedsClarification && round.RoundNumber >= MaxClarificationRounds)
                project.WorkflowState = "RequirementsDraft";
            var generated = await GenerateRequirements(project, ct, allAnswers);
            await using (var tx = await _db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct))
            {
                await _db.Entry(round).ReloadAsync(ct);
                if (round.Status != "PendingAnswers")
                {
                    await tx.CommitAsync(ct);
                    return Ok(await BuildResult(project, ct));
                }
                project.AnalysisFindingsJson = analysisFindingsJson;
                await PersistGeneratedRequirements(project, generated, ct);
                round.Status = "Completed"; round.CompletedAtUtc = DateTime.UtcNow;
                await _db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
            }
            return Ok(await BuildResult(project, ct));
        }
        catch (AiUnavailableException ex)
        {
            _logger.LogWarning("Clarification processing failed. ProjectId={ProjectId} HttpStatus={HttpStatus} ExceptionCategory={ExceptionCategory} TraceId={TraceId}", projectId, ex.StatusCode, ex.Category, HttpContext.TraceIdentifier);
            return Problem(statusCode: ex.StatusCode, title: ex.PublicMessage);
        }
    }

    [HttpPost]
    public async Task<IActionResult> Add(int projectId, RequirementEditRequest request, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct); if (project is null) return NotFound();
        if (!Valid(request)) return InvalidRequirement();
        await ReturnToDraft(project, ct);
        var code = await NextCode(projectId, request.Type, ct);
        var item = Map(request, projectId, code); _db.Requirements.Add(item);
        await _db.SaveChangesAsync(ct); return Ok(ToDto(item));
    }

    [HttpPut("{requirementId:int}")]
    public async Task<IActionResult> Update(int projectId, int requirementId, RequirementEditRequest request, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct); if (project is null) return NotFound();
        if (!Valid(request)) return InvalidRequirement();
        var item = await _db.Requirements.FirstOrDefaultAsync(x => x.Id == requirementId && x.ProjectId == projectId, ct);
        if (item is null) return NotFound();
        await ReturnToDraft(project, ct);
        var updatedType = ParseType(request.Type);
        if (item.Type != updatedType) item.RequirementCode = await NextCode(projectId, request.Type, ct);
        item.Description = request.Description.Trim(); item.Type = updatedType; item.Priority = ParsePriority(request.Priority);
        item.Source = request.Source.Trim(); item.Rationale = request.Rationale.Trim(); item.UpdatedAtUtc = DateTime.UtcNow;
        if (request.Feasibility is not null) { item.Feasibility = request.Feasibility; item.FeasibilityReason = request.FeasibilityReason?.Trim() ?? ""; }
        await _db.SaveChangesAsync(ct); return Ok(ToDto(item));
    }

    [HttpDelete("{requirementId:int}")]
    public async Task<IActionResult> Delete(int projectId, int requirementId, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct); if (project is null) return NotFound();
        var item = await _db.Requirements.FirstOrDefaultAsync(x => x.Id == requirementId && x.ProjectId == projectId, ct);
        if (item is null) return NotFound();
        await ReturnToDraft(project, ct); _db.Requirements.Remove(item); await _db.SaveChangesAsync(ct); return NoContent();
    }

    [HttpPost("save")]
    public async Task<IActionResult> Save(int projectId, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct); if (project is null) return NotFound();
        await ReturnToDraft(project, ct); await _db.SaveChangesAsync(ct); return Ok(await BuildResult(project, ct));
    }

    [HttpPost("approve")]
    public async Task<IActionResult> Approve(int projectId, CancellationToken ct)
    {
        var project = await OwnedProject(projectId, ct); if (project is null) return NotFound();
        await using var tx = await _db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var rows = await _db.Requirements.Where(x => x.ProjectId == projectId).OrderBy(x => x.RequirementCode).ToListAsync(ct);
        var pending = await _db.ClarificationRounds.AnyAsync(x => x.ProjectId == projectId && x.Status == "PendingAnswers", ct);
        if (rows.Count == 0 || pending || rows.Any(x => string.IsNullOrWhiteSpace(x.Description) || string.IsNullOrWhiteSpace(x.Source) || string.IsNullOrWhiteSpace(x.Rationale)))
            return Conflict(new { message = "Requirements need valid content and all clarification questions must be answered before approval." });
        var latestVersion = await _db.RequirementVersions.AsNoTracking()
            .Where(x => x.ProjectId == projectId)
            .OrderByDescending(x => x.VersionNumber)
            .FirstOrDefaultAsync(ct);
        if (latestVersion is not null &&
            ApprovedRequirementsSnapshot.IsCurrentForProject(project, latestVersion, latestVersion, rows))
        {
            // Approval is idempotent for an unchanged approved baseline. A
            // retry returns the persisted version instead of creating a second
            // immutable record for the same requirements.
            await tx.CommitAsync(ct);
            return Ok(await BuildResult(project, ct));
        }
        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var nextVersion = (await _db.RequirementVersions.Where(x => x.ProjectId == projectId).Select(x => (int?)x.VersionNumber).MaxAsync(ct) ?? 0) + 1;
        var snapshot = rows.Select(x => ToDto(x) with { Status = "Approved" }).ToList();
        _db.RequirementVersions.Add(new RequirementVersion { ProjectId = projectId, VersionNumber = nextVersion, SnapshotJson = JsonSerializer.Serialize(snapshot), ApprovedByUserId = userId, ApprovedAtUtc = DateTime.UtcNow });
        foreach (var item in rows) { item.IsApproved = true; item.Status = "Approved"; }
        project.WorkflowState = "RequirementsApproved"; project.UpdatedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct); await tx.CommitAsync(ct);
        // Return the same authoritative view model used by GET. The immutable
        // version record is the write result, while BuildResult also verifies
        // its association with the current requirement rows and exposes the
        // persisted version ID used by SRS generation.
        return Ok(await BuildResult(project, ct));
    }

    [HttpGet("versions")]
    public async Task<IActionResult> Versions(int projectId, CancellationToken ct)
    {
        if (await OwnedProject(projectId, ct) is null) return NotFound();
        return Ok(await _db.RequirementVersions.AsNoTracking().Where(x => x.ProjectId == projectId)
            .OrderByDescending(x => x.VersionNumber).Select(x => new { x.Id, x.VersionNumber, x.ApprovedByUserId, x.ApprovedAtUtc }).ToListAsync(ct));
    }

    [HttpGet("versions/{version:int}")]
    public async Task<IActionResult> Version(int projectId, int version, CancellationToken ct)
    {
        if (await OwnedProject(projectId, ct) is null) return NotFound();
        var result = await GetVersion(projectId, version, ct); return result is null ? NotFound() : Ok(result);
    }

    private async Task<Project?> OwnedProject(int id, CancellationToken ct)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return null;
        return await _db.Projects.FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);
    }

    private async Task<object> BuildResult(Project project, CancellationToken ct)
    {
        var rows = await _db.Requirements.AsNoTracking().Where(x => x.ProjectId == project.Id).OrderBy(x => x.RequirementCode).ToListAsync(ct);
        var requirements = rows.Select(ToDto).ToList();
        var rounds = await _db.ClarificationRounds.AsNoTracking().Where(x => x.ProjectId == project.Id).OrderBy(x => x.RoundNumber)
            .Select(x => new { x.Id, x.RoundNumber, x.Status, questions = x.Questions.OrderBy(q => q.Id).Select(q => new { q.Id, q.Question, q.Reason, q.RelatedArea, q.Answer }) }).ToListAsync(ct);
        var latestVersion = await _db.RequirementVersions.AsNoTracking().Where(x => x.ProjectId == project.Id).OrderByDescending(x => x.VersionNumber).FirstOrDefaultAsync(ct);
        var hasPendingAnswers = rounds.Any(round => round.Status == "PendingAnswers");
        var requirementsApproved = latestVersion is not null && !hasPendingAnswers &&
            ApprovedRequirementsSnapshot.IsCurrentForProject(project, latestVersion, latestVersion, rows);
        var workflowState = project.WorkflowState == "SrsApproved" ? "RequirementsApproved" : project.WorkflowState;
        return new { projectId = project.Id, projectName = project.Name, projectDescription = project.Description, workflowState, requirementsApproved, analysisFindings = JsonSerializer.Deserialize<JsonElement>(project.AnalysisFindingsJson), requirements, clarificationRounds = rounds, latestApprovedVersion = latestVersion?.VersionNumber, latestApprovedVersionId = latestVersion?.Id };
    }

    private async Task<object?> GetVersion(int projectId, int version, CancellationToken ct)
    {
        var row = await _db.RequirementVersions.AsNoTracking().FirstOrDefaultAsync(x => x.ProjectId == projectId && x.VersionNumber == version, ct);
        return row is null ? null : new { row.VersionNumber, row.ApprovedByUserId, row.ApprovedAtUtc, requirements = JsonSerializer.Deserialize<List<RequirementDto>>(row.SnapshotJson) ?? [] };
    }

    private async Task<ClarificationRound?> SaveRound(int projectId, IReadOnlyList<ClarificationQuestion> questions, CancellationToken ct)
    {
        var next = (await _db.ClarificationRounds.Where(x => x.ProjectId == projectId).Select(x => (int?)x.RoundNumber).MaxAsync(ct) ?? 0) + 1;
        if (next > MaxClarificationRounds) return null;
        var round = new ClarificationRound { ProjectId = projectId, RoundNumber = next, Questions = questions.Select(q => new Domain.Entities.ClarificationQuestion { Question = q.Question, Reason = q.Reason, RelatedArea = q.RelatedArea }).ToList() };
        _db.ClarificationRounds.Add(round); await _db.SaveChangesAsync(ct); return round;
    }

    private async Task<GeneratedRequirements> GenerateRequirements(Project project, CancellationToken ct, IReadOnlyList<object>? answers = null)
    {
        answers ??= await _db.ClarificationQuestions.Where(q => q.Round.ProjectId == project.Id && q.Answer != null)
            .OrderBy(q => q.Round.RoundNumber).ThenBy(q => q.Id).Select(q => (object)new { question = q.Question, answer = q.Answer }).ToListAsync(ct);
        return await CallAi<GeneratedRequirements>("/api/ai/requirements/generate", new { projectName = project.Name, projectDescription = project.Description, answers }, ct);
    }

    private async Task PersistGeneratedRequirements(Project project, GeneratedRequirements result, CancellationToken ct)
    {
        var rows = new List<Requirement>();
        rows.AddRange(result.FunctionalRequirements.Select((r, i) => new Requirement { ProjectId = project.Id, RequirementCode = $"FR-{i + 1:000}", Type = RequirementType.Functional, Description = r.Description, Priority = ParsePriority(r.Priority), Source = r.Source, Rationale = r.Rationale, Feasibility = r.Feasibility, FeasibilityReason = r.FeasibilityReason }));
        rows.AddRange(result.NonFunctionalRequirements.Select((r, i) => new Requirement { ProjectId = project.Id, RequirementCode = $"NFR-{i + 1:000}", Type = RequirementType.NonFunctional, Description = r.Description, Priority = ParsePriority(r.Priority), Source = r.Source, Rationale = r.Rationale, Feasibility = r.Feasibility, FeasibilityReason = r.FeasibilityReason }));
        if (rows.Count == 0)
            throw new AiUnavailableException(502, "The AI service returned no requirements.", "InvalidResponse");

        var ownsTransaction = _db.Database.CurrentTransaction is null;
        await using var transaction = ownsTransaction
            ? await _db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct)
            : null;
        if (await _db.Requirements.AnyAsync(r => r.ProjectId == project.Id, ct))
        {
            _logger.LogInformation("Skipping duplicate generated requirements. ProjectId={ProjectId} Reason={Reason}", project.Id, "RequirementsAlreadyPersisted");
            await _db.Entry(project).ReloadAsync(ct);
            if (ownsTransaction)
                await transaction!.CommitAsync(ct);
            return;
        }

        await ReturnToDraft(project, ct);
        _db.Requirements.AddRange(rows);
        project.WorkflowState = "RequirementsPendingReview";
        await _db.SaveChangesAsync(ct);
        if (ownsTransaction)
            await transaction!.CommitAsync(ct);
    }

    private async Task ReturnToDraft(Project project, CancellationToken ct)
    {
        var rows = await _db.Requirements.Where(x => x.ProjectId == project.Id && x.IsApproved).ToListAsync(ct);
        foreach (var item in rows) { item.IsApproved = false; item.Status = "Draft"; }
        project.WorkflowState = "RequirementsDraft";
        await Task.CompletedTask;
    }

    private async Task<T> CallAi<T>(string path, object body, CancellationToken ct)
    {
        var baseUrl = _configuration["Ai:BaseUrl"]; var key = _configuration["Ai:InternalApiKey"];
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var baseUri) || baseUri.Scheme is not ("http" or "https") || (baseUri.Scheme == "http" && !baseUri.IsLoopback))
        {
            _logger.LogError("AI service base URL is missing or invalid. Configured={Configured} TraceId={TraceId}", !string.IsNullOrWhiteSpace(baseUrl), HttpContext.TraceIdentifier);
            throw new AiUnavailableException();
        }
        if (string.IsNullOrWhiteSpace(key))
        {
            _logger.LogError("AI service internal authentication is not configured. TraceId={TraceId}", HttpContext.TraceIdentifier);
            throw new AiUnavailableException();
        }
        var client = _clients.CreateClient("IntelliSE.AI"); client.BaseAddress = baseUri; client.Timeout = TimeSpan.FromSeconds(270);
        using var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = JsonContent.Create(body) }; request.Headers.Add("X-IntelliSE-Service-Key", key);
        _logger.LogInformation("AI service request started. Method={Method} Endpoint={Endpoint} BaseAddress={BaseAddress} TraceId={TraceId}", request.Method, path, baseUri.GetLeftPart(UriPartial.Authority), HttpContext.TraceIdentifier);
        try
        {
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            _logger.LogInformation("AI service response received. Endpoint={Endpoint} StatusCode={StatusCode} TraceId={TraceId}", path, (int)response.StatusCode, HttpContext.TraceIdentifier);
            if (!response.IsSuccessStatusCode)
            {
                var responseBody = await response.Content.ReadAsStringAsync(ct);
                var serviceCode = ReadAiErrorCode(responseBody);
                if (response.StatusCode == System.Net.HttpStatusCode.BadRequest && _environment.IsDevelopment())
                    LogAiValidationDiagnostics(path, responseBody);

                var (statusCode, category, publicMessage) = MapAiFailure(response.StatusCode, serviceCode);
                _logger.LogWarning("AI service request failed. Endpoint={Endpoint} UpstreamStatus={UpstreamStatus} ServiceCode={ServiceCode} FailureCategory={FailureCategory} TraceId={TraceId}", path, (int)response.StatusCode, serviceCode, category, HttpContext.TraceIdentifier);
                throw new AiUnavailableException(statusCode, publicMessage, category);
            }
            return await response.Content.ReadFromJsonAsync<T>(cancellationToken: ct)
                ?? throw new AiUnavailableException(502, "The AI service returned an invalid response.", "InvalidResponse");
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "AI service connection failed. Endpoint={Endpoint} ExceptionCategory={ExceptionCategory} TraceId={TraceId}", path, "ConnectionFailure", HttpContext.TraceIdentifier);
            throw new AiUnavailableException(502, "The AI service could not be reached.", "ConnectionFailure");
        }
        catch (TaskCanceledException ex) when (!ct.IsCancellationRequested)
        {
            _logger.LogError(ex, "AI service request timed out. Endpoint={Endpoint} ExceptionCategory={ExceptionCategory} TraceId={TraceId}", path, "Timeout", HttpContext.TraceIdentifier);
            throw new AiUnavailableException(504, "The AI service request timed out.", "Timeout");
        }
        catch (JsonException ex)
        {
            _logger.LogError(ex, "AI service response could not be parsed. Endpoint={Endpoint} ExceptionCategory={ExceptionCategory} TraceId={TraceId}", path, "InvalidResponse", HttpContext.TraceIdentifier);
            throw new AiUnavailableException(502, "The AI service returned an invalid response.", "InvalidResponse");
        }
    }

    private static string? ReadAiErrorCode(string body)
    {
        try
        {
            using var document = JsonDocument.Parse(body);
            return document.RootElement.TryGetProperty("code", out var code)
                ? code.GetString()
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static (int StatusCode, string Category, string PublicMessage) MapAiFailure(System.Net.HttpStatusCode status, string? serviceCode)
    {
        if (serviceCode == "AI_RATE_LIMITED" || status == System.Net.HttpStatusCode.TooManyRequests)
            return (429, "ProviderRateLimited", "The AI provider is rate-limited. Please retry shortly.");
        if (serviceCode == "AI_TIMEOUT" || status == System.Net.HttpStatusCode.GatewayTimeout)
            return (504, "ProviderTimeout", "The AI provider request timed out.");
        if (serviceCode == "AI_UNAVAILABLE" || status == System.Net.HttpStatusCode.ServiceUnavailable)
            return (503, "ProviderUnavailable", "The AI provider is temporarily unavailable.");
        if (serviceCode == "AI_AUTHENTICATION_FAILED" || status is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden)
            return (502, "ProviderAuthentication", "The AI provider rejected its configured credentials.");
        if (serviceCode == "AI_MODEL_UNAVAILABLE")
            return (502, "ModelUnavailable", "The configured AI model is unavailable.");
        if (serviceCode == "AI_INVALID_RESPONSE" || status is System.Net.HttpStatusCode.BadRequest or System.Net.HttpStatusCode.UnprocessableEntity)
            return (502, "InvalidResponse", "The AI provider returned an invalid request or response.");
        return (502, "ProviderFailure", "The AI provider request failed. Check runtime logs for details.");
    }

    private void LogAiValidationDiagnostics(string path, string body)
    {
        try
        {
            using var document = JsonDocument.Parse(body);
            if ((!document.RootElement.TryGetProperty("details", out var detail)
                    && !document.RootElement.TryGetProperty("detail", out detail))
                || detail.ValueKind != JsonValueKind.Array)
            {
                _logger.LogWarning("AI service returned HTTP 400. Endpoint={Endpoint} ErrorBodyCategory={ErrorBodyCategory} TraceId={TraceId}", path, "NonValidation", HttpContext.TraceIdentifier);
                return;
            }

            var errors = detail.EnumerateArray().Select(item => new
            {
                Location = item.TryGetProperty("loc", out var location) && location.ValueKind == JsonValueKind.Array
                    ? string.Join(".", location.EnumerateArray().Select(part => part.ToString()))
                    : "unknown",
                Type = item.TryGetProperty("type", out var type) ? type.GetString() : null,
                Message = item.TryGetProperty("msg", out var message) ? message.GetString() : null
            }).ToArray();

            _logger.LogWarning("AI request validation failed. Endpoint={Endpoint} ValidationErrors={@ValidationErrors} TraceId={TraceId}", path, errors, HttpContext.TraceIdentifier);
        }
        catch (JsonException)
        {
            _logger.LogWarning("AI service returned HTTP 400. Endpoint={Endpoint} ErrorBodyCategory={ErrorBodyCategory} TraceId={TraceId}", path, "Unparseable", HttpContext.TraceIdentifier);
        }
    }

    private static bool Valid(RequirementEditRequest r) =>
        r.Description?.Trim().Length is > 0 and <= 4000 &&
        r.Source?.Trim().Length is > 0 and <= 1000 &&
        r.Rationale?.Trim().Length is > 0 and <= 4000 &&
        (r.Type is "Functional" or "Non-Functional") &&
        (r.Priority is "Must" or "Should") && ValidFeasibility(r);
    private static bool ValidFeasibility(RequirementEditRequest r) => r.Feasibility is null ||
        ((r.Feasibility is "Feasible" or "Conditionally Feasible" or "Not Feasible" or "Not Assessed") &&
         (r.Feasibility == "Not Assessed"
             ? (r.FeasibilityReason?.Trim().Length ?? 0) <= 1000
             : r.FeasibilityReason?.Trim().Length is > 0 and <= 1000));
    private IActionResult InvalidRequirement() => BadRequest(new { errors = new Dictionary<string, string[]> { ["requirement"] = ["Requirement fields must be valid. Assessed feasibility values require a justification."] } });
    private static Requirement Map(RequirementEditRequest r, int projectId, string code) => new() { ProjectId = projectId, RequirementCode = code, Description = r.Description.Trim(), Type = ParseType(r.Type), Priority = ParsePriority(r.Priority), Source = r.Source.Trim(), Rationale = r.Rationale.Trim(), Feasibility = r.Feasibility ?? "Not Assessed", FeasibilityReason = r.FeasibilityReason?.Trim() ?? "" };
    private static RequirementType ParseType(string type) => type == "Functional" ? RequirementType.Functional : RequirementType.NonFunctional;
    private static RequirementPriority ParsePriority(string priority) => priority.Equals("Must", StringComparison.OrdinalIgnoreCase) ? RequirementPriority.Must : RequirementPriority.Should;
    private static RequirementDto ToDto(Requirement x) => new(x.Id, x.RequirementCode, x.Description, x.Type == RequirementType.Functional ? "Functional" : "Non-Functional", x.Priority == RequirementPriority.Must ? "Must" : "Should", x.Source, x.Rationale, x.Status, x.Feasibility, x.FeasibilityReason);
    private async Task<string> NextCode(int projectId, string type, CancellationToken ct)
    {
        var prefix = type == "Functional" ? "FR" : "NFR"; var codes = await _db.Requirements.Where(x => x.ProjectId == projectId && x.RequirementCode.StartsWith(prefix + "-")).Select(x => x.RequirementCode).ToListAsync(ct);
        var max = codes.Select(x => int.TryParse(x[(prefix.Length + 1)..], out var n) ? n : 0).DefaultIfEmpty().Max(); return $"{prefix}-{max + 1:000}";
    }

    public sealed record RequirementDto(int Id, string RequirementCode, string Description, string Type, string Priority, string Source, string Rationale, string Status, string Feasibility = "Not Assessed", string FeasibilityReason = "");
    public sealed record RequirementEditRequest(string Description, string Type, string Priority, string Source, string Rationale, string? Feasibility = null, string? FeasibilityReason = null);
    public sealed record AnswerRequest(List<AnswerItem>? Answers);
    public sealed record AnswerItem(int QuestionId, string Answer);
    private sealed record AnalysisFindingsDto(
        [property: JsonPropertyName("missingInformation")] List<string>? MissingInformation,
        [property: JsonPropertyName("ambiguousInformation")] List<string>? AmbiguousInformation,
        [property: JsonPropertyName("conflictingInformation")] List<string>? ConflictingInformation,
        [property: JsonPropertyName("baselineFindings")] AnalysisFindingListsDto? BaselineFindings = null);
    private sealed record AnalysisFindingListsDto(
        [property: JsonPropertyName("missingInformation")] List<string>? MissingInformation,
        [property: JsonPropertyName("ambiguousInformation")] List<string>? AmbiguousInformation,
        [property: JsonPropertyName("conflictingInformation")] List<string>? ConflictingInformation);
    private sealed record GeneratedRequirements(List<GeneratedRequirement> FunctionalRequirements, List<GeneratedRequirement> NonFunctionalRequirements);
    private sealed record GeneratedRequirement(string Type, string Description, string Priority, string Rationale, string Source, string Feasibility, string FeasibilityReason);
    private sealed record ClarificationResult(bool NeedsClarification, List<ClarificationQuestion> Questions, List<string> MissingInformation, List<string> AmbiguousInformation, List<string> ConflictingInformation);
    private sealed record ClarificationQuestion(string Question, string Reason, string RelatedArea);
    private sealed class AiUnavailableException : Exception
    {
        public AiUnavailableException(
            int statusCode = 503,
            string publicMessage = "The AI service is temporarily unavailable.",
            string category = "ProviderUnavailable") : base(category)
        {
            StatusCode = statusCode;
            PublicMessage = publicMessage;
            Category = category;
        }

        public int StatusCode { get; }
        public string PublicMessage { get; }
        public string Category { get; }
    }
}
