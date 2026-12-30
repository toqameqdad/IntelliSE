using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using IntelliSE.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace IntelliSE.API.Controllers;

[ApiController]
[Route("api/projects/{projectId:int}/methodology")]
[Authorize]
public sealed class MethodologyController(IntelliSEDbContext db, IHttpClientFactory clients, IConfiguration configuration, ILogger<MethodologyController> logger) : ControllerBase
{
    [HttpPost("hybrid/generate")]
    [RequestSizeLimit(1_100_000)]
    public async Task<IActionResult> GenerateHybrid(int projectId, CancellationToken ct)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return NotFound();
        var project = await db.Projects.AsNoTracking().FirstOrDefaultAsync(x => x.Id == projectId && x.UserId == userId, ct);
        if (project is null) return NotFound();
        var document = await db.SrsDocuments.AsNoTracking().FirstOrDefaultAsync(x => x.ProjectId == projectId, ct);
        var approved = document is null ? null : await db.SrsVersions.AsNoTracking().Where(x => x.SrsDocumentId == document.Id).OrderByDescending(x => x.VersionNumber).FirstOrDefaultAsync(ct);
        if (document is null || approved is null || document.DraftContent != approved.Content) return Conflict(new { message = "Approve the current SRS before generating a Hybrid methodology." });
        var baseUrl = configuration["Ai:BaseUrl"]; var key = configuration["Ai:InternalApiKey"];
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https") || (uri.Scheme == "http" && !uri.IsLoopback) || string.IsNullOrWhiteSpace(key)) return StatusCode(503, new { message = "The AI service is temporarily unavailable." });
        var client = clients.CreateClient("IntelliSE.AI"); client.BaseAddress = uri; client.Timeout = TimeSpan.FromSeconds(270);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/ai/methodology/hybrid/generate") { Content = JsonContent.Create(new { projectName = project.Name, projectDescription = project.Description, approvedSrs = approved.Content }) };
        request.Headers.Add("X-IntelliSE-Service-Key", key);
        try
        {
            using var response = await client.SendAsync(request, ct);
            if (response.StatusCode == HttpStatusCode.TooManyRequests) return StatusCode(429, new { message = "The AI service is busy. Please try again." });
            if (response.StatusCode == HttpStatusCode.GatewayTimeout) return StatusCode(504, new { message = "Hybrid methodology generation timed out." });
            if (!response.IsSuccessStatusCode) { logger.LogWarning("Hybrid plan AI request failed for project {ProjectId} with status {StatusCode}", projectId, (int)response.StatusCode); return StatusCode(502, new { message = "Could not generate the Hybrid methodology." }); }
            return Content(await response.Content.ReadAsStringAsync(ct), "application/json");
        }
        catch (HttpRequestException) { return StatusCode(503, new { message = "The AI service is temporarily unavailable." }); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { return StatusCode(504, new { message = "Hybrid methodology generation timed out." }); }
    }
}
