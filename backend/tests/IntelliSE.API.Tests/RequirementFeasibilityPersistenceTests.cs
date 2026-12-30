using IntelliSE.Domain.Entities;
using IntelliSE.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class RequirementFeasibilityPersistenceTests
{
    [Fact]
    public void Requirement_model_persists_feasibility_and_defaults_legacy_rows_to_unassessed()
    {
        var options = new DbContextOptionsBuilder<IntelliSEDbContext>()
            .UseSqlServer("Server=(local);Database=ModelOnly;Trusted_Connection=True;TrustServerCertificate=True")
            .Options;
        using var db = new IntelliSEDbContext(options);
        var entity = db.Model.FindEntityType(typeof(Requirement))!;

        Assert.Equal(32, entity.FindProperty(nameof(Requirement.Feasibility))!.GetMaxLength());
        Assert.Equal("Not Assessed", entity.FindProperty(nameof(Requirement.Feasibility))!.GetDefaultValue());
        Assert.Equal(1000, entity.FindProperty(nameof(Requirement.FeasibilityReason))!.GetMaxLength());
        Assert.Equal(string.Empty, entity.FindProperty(nameof(Requirement.FeasibilityReason))!.GetDefaultValue());
    }
}
