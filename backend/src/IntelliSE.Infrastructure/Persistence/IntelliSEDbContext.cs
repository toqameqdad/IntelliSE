
using IntelliSE.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace IntelliSE.Infrastructure.Persistence;

public class IntelliSEDbContext : DbContext
{
    public IntelliSEDbContext(DbContextOptions<IntelliSEDbContext> options):base(options)
    {
    }
    public DbSet<User> Users => Set<User>();
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<Requirement> Requirements => Set<Requirement>();
    public DbSet<ClarificationRound> ClarificationRounds => Set<ClarificationRound>();
    public DbSet<ClarificationQuestion> ClarificationQuestions => Set<ClarificationQuestion>();
    public DbSet<RequirementVersion> RequirementVersions => Set<RequirementVersion>();
    public DbSet<SrsDocument> SrsDocuments => Set<SrsDocument>();
    public DbSet<SrsVersion> SrsVersions => Set<SrsVersion>();
    public DbSet<ArchitectureDocument> ArchitectureDocuments => Set<ArchitectureDocument>();
    public DbSet<ArchitectureVersion> ArchitectureVersions => Set<ArchitectureVersion>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.ApplyConfigurationsFromAssembly(
            typeof(IntelliSEDbContext).Assembly);
    }
}
