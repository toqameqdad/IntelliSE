using System.Reflection;
using IntelliSE.API.Controllers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class ArchitectureWorkflowTests
{
    [Fact]
    public void Architecture_routes_require_authentication_and_are_project_scoped()
    {
        var type = typeof(ArchitectureController);
        Assert.NotNull(type.GetCustomAttribute<AuthorizeAttribute>());
        Assert.Equal("api/projects/{projectId:int}/architecture", type.GetCustomAttribute<RouteAttribute>()?.Template);
        Assert.NotNull(type.GetMethod(nameof(ArchitectureController.Get))?.GetCustomAttribute<HttpGetAttribute>());
        Assert.Equal("generate", type.GetMethod(nameof(ArchitectureController.Generate))?.GetCustomAttribute<HttpPostAttribute>()?.Template);
        Assert.Equal("draft", type.GetMethod(nameof(ArchitectureController.Save))?.GetCustomAttribute<HttpPutAttribute>()?.Template);
        Assert.Equal("approve", type.GetMethod(nameof(ArchitectureController.Approve))?.GetCustomAttribute<HttpPostAttribute>()?.Template);
    }

    [Fact]
    public void Architecture_uses_persisted_srs_and_shared_requirements_snapshot_validation_across_later_states()
    {
        var source = ReadRepositorySource("backend/src/IntelliSE.API/Controllers/ArchitectureController.cs");
        Assert.Contains("ApprovedRequirementsSnapshot.IsCurrentForProject", source, StringComparison.Ordinal);
        Assert.DoesNotContain("IsCurrentSrsState", source, StringComparison.Ordinal);
    }

    [Fact]
    public void Requirements_approval_returns_the_verified_view_and_reuses_an_existing_valid_version()
    {
        var source = ReadRepositorySource("backend/src/IntelliSE.API/Controllers/RequirementsController.cs");
        Assert.Contains("return Ok(await BuildResult(project, ct));", source, StringComparison.Ordinal);
        Assert.Contains("ApprovedRequirementsSnapshot.IsCurrentForProject(project, latestVersion, latestVersion, rows)", source, StringComparison.Ordinal);
        Assert.Contains("latestApprovedVersionId = latestVersion?.Id", source, StringComparison.Ordinal);
        Assert.Contains("latestApprovedVersion = latestVersion?.VersionNumber", source, StringComparison.Ordinal);
    }

    private static string ReadRepositorySource(string relativePath)
    {
        var current = new DirectoryInfo(AppContext.BaseDirectory);
        while (current is not null && !File.Exists(Path.Combine(current.FullName, relativePath))) current = current.Parent;
        if (current is null) throw new DirectoryNotFoundException("Could not locate the repository source file.");
        return File.ReadAllText(Path.Combine(current.FullName, relativePath));
    }

    [Theory]
    [InlineData(2, 2, true)]
    [InlineData(2, 3, false)]
    [InlineData(null, 2, false)]
    [InlineData(2, null, false)]
    public void Persisted_approved_architecture_is_validated_against_srs_baseline_not_current_draft(int? approvedSrsVersion, int? currentSrsVersion, bool expected)
    {
        var method = typeof(ArchitectureController).GetMethod("IsApprovedForCurrentSrs", BindingFlags.Static | BindingFlags.NonPublic)!;
        Assert.Equal(expected, method.Invoke(null, new object?[] { approvedSrsVersion, currentSrsVersion }));
    }
}
