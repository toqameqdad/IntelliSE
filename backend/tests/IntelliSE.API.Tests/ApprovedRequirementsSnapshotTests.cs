using System.Text.Json;
using IntelliSE.API.Services;
using IntelliSE.Domain.Entities;
using IntelliSE.Domain.Enums;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class ApprovedRequirementsSnapshotTests
{
    private static readonly string[] LaterWorkflowStates =
    [
        "RequirementsApproved",
        "SrsApproved",
        "ArchitectureApproved",
        "DiagramsApproved",
        "MethodologyApproved",
        "SdlcApproved"
    ];

    [Theory]
    [MemberData(nameof(LaterStates))]
    public void Existing_approved_baseline_remains_valid_in_later_workflow_states(string workflowState)
    {
        var (project, requirements, snapshot) = ApprovedFixture(workflowState);

        Assert.True(ApprovedRequirementsSnapshot.IsCurrentForProject(project, snapshot, snapshot, requirements));
    }

    [Fact]
    public void Missing_approved_version_does_not_create_an_approved_baseline()
    {
        var (project, requirements, _) = ApprovedFixture("ArchitectureApproved");

        Assert.False(ApprovedRequirementsSnapshot.IsCurrentForProject(project, (string?)null, (string?)null, requirements));
    }

    [Fact]
    public void Srs_association_to_a_non_latest_requirements_snapshot_is_rejected()
    {
        var (project, requirements, latestSnapshot) = ApprovedFixture("ArchitectureApproved");
        var olderSnapshot = latestSnapshot.Replace("Baseline requirement", "Earlier requirement", StringComparison.Ordinal);

        Assert.False(ApprovedRequirementsSnapshot.IsCurrentForProject(project, olderSnapshot, latestSnapshot, requirements));
    }

    [Fact]
    public void Existing_approved_snapshot_is_preserved_but_newer_draft_rows_are_not_approved()
    {
        var (project, requirements, snapshot) = ApprovedFixture("ArchitectureApproved");
        requirements[0].Description = "Changed after approval";
        requirements[0].Status = "Draft";
        requirements[0].IsApproved = false;

        Assert.False(ApprovedRequirementsSnapshot.IsCurrentForProject(project, snapshot, snapshot, requirements));
        Assert.Contains("Baseline requirement", snapshot, StringComparison.Ordinal);
    }

    [Fact]
    public void Snapshot_comparison_checks_all_requirement_fields_and_ids()
    {
        var (project, requirements, snapshot) = ApprovedFixture("SrsApproved");
        requirements[0].Rationale = "Changed rationale";

        Assert.False(ApprovedRequirementsSnapshot.IsCurrentForProject(project, snapshot, snapshot, requirements));
    }

    [Fact]
    public void Version_validation_requires_the_selected_and_latest_records_to_belong_to_the_project()
    {
        var (project, requirements, snapshot) = ApprovedFixture("ArchitectureApproved");
        var version = new RequirementVersion { Id = 31, ProjectId = project.Id, VersionNumber = 4, SnapshotJson = snapshot };
        var sameBaseline = new RequirementVersion { Id = 31, ProjectId = project.Id, VersionNumber = 4, SnapshotJson = snapshot };
        var wrongProject = new RequirementVersion { Id = 32, ProjectId = 99, VersionNumber = 4, SnapshotJson = snapshot };
        var wrongVersion = new RequirementVersion { Id = 33, ProjectId = project.Id, VersionNumber = 5, SnapshotJson = snapshot };

        Assert.True(ApprovedRequirementsSnapshot.IsCurrentForProject(project, version, sameBaseline, requirements));
        Assert.False(ApprovedRequirementsSnapshot.IsCurrentForProject(project, wrongProject, wrongProject, requirements));
        Assert.False(ApprovedRequirementsSnapshot.IsCurrentForProject(project, version, wrongVersion, requirements));
        requirements[0].ProjectId = 99;
        Assert.False(ApprovedRequirementsSnapshot.IsCurrentForProject(project, version, sameBaseline, requirements));
    }

    [Fact]
    public void A_twelve_requirement_approved_snapshot_validates_with_expected_functional_counts()
    {
        var project = new Project { Id = 11, WorkflowState = "ArchitectureApproved" };
        var rows = Enumerable.Range(0, 12).Select(index => new Requirement
        {
            Id = 118 + index,
            ProjectId = project.Id,
            RequirementCode = index < 8 ? $"FR-{index + 1:000}" : $"NFR-{index - 7:000}",
            Description = $"Approved requirement {index + 1}",
            Type = index < 8 ? RequirementType.Functional : RequirementType.NonFunctional,
            Priority = RequirementPriority.Must,
            Source = "explicit",
            Rationale = "Regression fixture.",
            Status = "Approved",
            IsApproved = true
        }).ToList();
        var snapshot = JsonSerializer.Serialize(rows.Select(row => new
        {
            row.Id,
            row.RequirementCode,
            row.Description,
            Type = row.Type == RequirementType.Functional ? "Functional" : "Non-Functional",
            Priority = "Must",
            row.Source,
            row.Rationale,
            row.Status,
            row.Feasibility,
            row.FeasibilityReason
        }));
        var version = new RequirementVersion { Id = 1020, ProjectId = project.Id, VersionNumber = 4, SnapshotJson = snapshot };

        Assert.True(ApprovedRequirementsSnapshot.IsCurrentForProject(project, version, version, rows));
        Assert.Equal(12, rows.Count);
        Assert.Equal(8, rows.Count(row => row.Type == RequirementType.Functional));
        Assert.Equal(4, rows.Count(row => row.Type == RequirementType.NonFunctional));
    }

    public static IEnumerable<object[]> LaterStates() => LaterWorkflowStates.Select(state => new object[] { state });

    private static (Project Project, List<Requirement> Requirements, string Snapshot) ApprovedFixture(string workflowState)
    {
        var requirement = new Requirement
        {
            Id = 21,
            ProjectId = 12,
            RequirementCode = "FR-001",
            Description = "Baseline requirement",
            Type = RequirementType.Functional,
            Priority = RequirementPriority.Must,
            Source = "explicit",
            Rationale = "Required for regression coverage.",
            Status = "Approved",
            IsApproved = true,
            Feasibility = "Feasible",
            FeasibilityReason = "Supported by standard implementation practices."
        };
        var snapshot = JsonSerializer.Serialize(new[]
        {
            new
            {
                requirement.Id,
                requirement.RequirementCode,
                requirement.Description,
                Type = "Functional",
                Priority = "Must",
                requirement.Source,
                requirement.Rationale,
                requirement.Status,
                requirement.Feasibility,
                requirement.FeasibilityReason
            }
        });
        return (new Project { Id = 12, WorkflowState = workflowState }, [requirement], snapshot);
    }
}
