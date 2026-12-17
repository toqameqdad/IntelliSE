using System.Reflection;
using IntelliSE.API.Controllers;
using IntelliSE.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class SrsSecurityAndValidationTests
{
    [Fact]
    public void Srs_controller_is_authenticated_and_scoped_under_project_route()
    {
        var type = typeof(SrsController);
        Assert.NotNull(type.GetCustomAttribute<AuthorizeAttribute>());
        Assert.Equal("api/projects/{projectId:int}/srs", type.GetCustomAttribute<RouteAttribute>()?.Template);
        Assert.NotNull(type.GetMethod(nameof(SrsController.Get))?.GetCustomAttribute<HttpGetAttribute>());
        Assert.NotNull(type.GetMethod(nameof(SrsController.SaveDraft))?.GetCustomAttribute<HttpPutAttribute>());
    }

    [Fact]
    public void Approval_validation_requires_all_sections_and_all_approved_ids_in_their_section()
    {
        var snapshotType = typeof(SrsController).GetNestedType("RequirementSnapshot", BindingFlags.NonPublic)!;
        var snapshotConstructor = snapshotType.GetConstructors(BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public).Single(x => x.GetParameters().Length == 8);
        var rows = Array.CreateInstance(snapshotType, 2);
        rows.SetValue(snapshotConstructor.Invoke(new object[] { 1, "FR-001", "A function", "Functional", "Must", "Explicit", "Rationale", "Approved" }), 0);
        rows.SetValue(snapshotConstructor.Invoke(new object[] { 2, "NFR-002", "A quality constraint", "Non-Functional", "Must", "Explicit", "Rationale", "Approved" }), 1);
        var valid = string.Join("\n", new[] {
            "# Software Requirements Specification", "## 1. Document Control", "## 2. Table of Contents",
            "- 3. Introduction", "- 4. Overall Description", "- 5. System Workflow and State Rules",
            "- 6. Functional Requirements", "- 7. Non-Functional Requirements", "- 8. Data Requirements",
            "- 9. Business Rules", "- 10. External Interface Requirements", "- 11. Acceptance Criteria",
            "- 12. Items Reserved for Implementation Decisions", "## 3. Introduction", "intro",
            "## 4. Overall Description", "overall", "## 5. System Workflow and State Rules", "workflow",
            "## 6. Functional Requirements", "- **FR-001:** A function",
            "## 7. Non-Functional Requirements", "- **NFR-002:** A quality constraint",
            "## 8. Data Requirements", "data", "## 9. Business Rules", "rules",
            "## 10. External Interface Requirements", "interfaces", "## 11. Acceptance Criteria", "criteria",
            "## 12. Items Reserved for Implementation Decisions", "decisions"
        });
        var validator = typeof(SrsController).GetMethod("ValidateDocument", BindingFlags.NonPublic | BindingFlags.Static)!;

        validator.Invoke(null, new object[] { valid, rows });

        var missing = Assert.Throws<TargetInvocationException>(() => validator.Invoke(null, new object[] { valid.Replace("NFR-002", "NFR-999"), rows }));
        Assert.IsType<InvalidDataException>(missing.InnerException);
        Assert.Equal(2, rows.Length);
    }

    [Fact]
    public void Srs_endpoints_have_no_application_rate_limiting()
    {
        var source = ReadRepositorySource("backend/src/IntelliSE.API/Controllers/SrsController.cs");
        Assert.DoesNotContain("EnableRateLimiting", source);
        Assert.DoesNotContain("RequireRateLimiting", source);
        var program = ReadRepositorySource("backend/src/IntelliSE.API/Program.cs");
        Assert.DoesNotContain("AddRateLimiter", program);
        Assert.DoesNotContain("UseRateLimiter", program);
    }

    private static string ReadRepositorySource(string relativePath)
    {
        var root = typeof(SrsSecurityAndValidationTests).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(x => x.Key == "RepositoryRoot")?.Value;
        if (!string.IsNullOrWhiteSpace(root) && File.Exists(Path.Combine(root, relativePath)))
            return File.ReadAllText(Path.Combine(root, relativePath));
        var current = new DirectoryInfo(AppContext.BaseDirectory);
        while (current is not null && !File.Exists(Path.Combine(current.FullName, relativePath))) current = current.Parent;
        var working = new DirectoryInfo(Directory.GetCurrentDirectory());
        while (current is null && working is not null && !File.Exists(Path.Combine(working.FullName, relativePath))) working = working.Parent;
        if (current is null && working is not null) return File.ReadAllText(Path.Combine(working.FullName, relativePath));
        if (current is null) throw new DirectoryNotFoundException("Could not locate the repository source file.");
        return File.ReadAllText(Path.Combine(current.FullName, relativePath));
    }
}
