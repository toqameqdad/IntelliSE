using System.Text.Json;
using IntelliSE.Domain.Entities;
using IntelliSE.Domain.Enums;

namespace IntelliSE.API.Services;

/// <summary>
/// Validates an approved requirements baseline against the latest immutable
/// version and the current editable rows. Workflow stage is intentionally not
/// part of this check because a valid baseline remains approved downstream.
/// </summary>
public static class ApprovedRequirementsSnapshot
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true
    };

    public static bool IsCurrentForProject(Project project, string? selectedSnapshotJson, string? latestSnapshotJson, IReadOnlyCollection<Requirement> current)
    {
        ArgumentNullException.ThrowIfNull(project);
        // WorkflowState represents the furthest completed stage. It does not
        // revoke an immutable requirements version when later stages complete.
        if (string.IsNullOrWhiteSpace(selectedSnapshotJson) ||
            string.IsNullOrWhiteSpace(latestSnapshotJson) ||
            !string.Equals(selectedSnapshotJson, latestSnapshotJson, StringComparison.Ordinal) ||
            current.Count == 0)
            return false;

        try
        {
            var snapshot = JsonSerializer.Deserialize<List<SnapshotRequirement>>(selectedSnapshotJson, JsonOptions);
            if (snapshot is null || snapshot.Count == 0 || snapshot.Any(item => string.IsNullOrWhiteSpace(item.RequirementCode)))
                return false;

            var orderedSnapshot = snapshot.OrderBy(item => item.RequirementCode, StringComparer.Ordinal).ToArray();
            var orderedCurrent = current.OrderBy(item => item.RequirementCode, StringComparer.Ordinal).ToArray();
            if (orderedCurrent.Length != orderedSnapshot.Length) return false;

            for (var index = 0; index < orderedCurrent.Length; index++)
            {
                var row = orderedCurrent[index];
                var saved = orderedSnapshot[index];
                if (row.ProjectId != project.Id ||
                    !row.IsApproved ||
                    !string.Equals(row.Status, "Approved", StringComparison.Ordinal) ||
                    row.Id != saved.Id ||
                    !string.Equals(row.RequirementCode, saved.RequirementCode, StringComparison.Ordinal) ||
                    !string.Equals(row.Description, saved.Description, StringComparison.Ordinal) ||
                    !string.Equals(row.Type == RequirementType.Functional ? "Functional" : "Non-Functional", saved.Type, StringComparison.Ordinal) ||
                    !string.Equals(row.Priority == RequirementPriority.Must ? "Must" : "Should", saved.Priority, StringComparison.Ordinal) ||
                    !string.Equals(row.Source, saved.Source, StringComparison.Ordinal) ||
                    !string.Equals(row.Rationale, saved.Rationale, StringComparison.Ordinal) ||
                    !string.Equals(row.Feasibility, saved.Feasibility, StringComparison.Ordinal) ||
                    !string.Equals(row.FeasibilityReason, saved.FeasibilityReason, StringComparison.Ordinal))
                    return false;
            }

            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    public static bool IsCurrentForProject(Project project, RequirementVersion? selectedVersion, RequirementVersion? latestVersion, IReadOnlyCollection<Requirement> current)
    {
        ArgumentNullException.ThrowIfNull(project);
        return selectedVersion is not null &&
            latestVersion is not null &&
            selectedVersion.ProjectId == project.Id &&
            latestVersion.ProjectId == project.Id &&
            selectedVersion.Id == latestVersion.Id &&
            selectedVersion.VersionNumber == latestVersion.VersionNumber &&
            IsCurrentForProject(project, selectedVersion.SnapshotJson, latestVersion.SnapshotJson, current);
    }

    private sealed record SnapshotRequirement(
        int Id,
        string RequirementCode,
        string Description,
        string Type,
        string Priority,
        string Source,
        string Rationale,
        string Status,
        string Feasibility = "Not Assessed",
        string FeasibilityReason = "");
}
