
using IntelliSE.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace IntelliSE.Infrastructure.Persistence.Configurations;

public class RequirementConfiguration : IEntityTypeConfiguration<Requirement>
{
    public void Configure(EntityTypeBuilder<Requirement> builder)
    {
        builder.ToTable("Requirements");

        builder.HasKey(r => r.Id);
        builder.Property(r => r.RequirementCode).HasMaxLength(32).IsRequired();
        builder.Property(r => r.Source).HasMaxLength(1000).IsRequired().HasDefaultValue("User");
        builder.Property(r => r.Status).HasMaxLength(32).IsRequired().HasDefaultValue("Draft");

        builder.Property(r => r.ProjectId)
            .IsRequired();

        builder.Property(r => r.Type)
            .IsRequired()
            .HasConversion<int>();

        builder.Property(r => r.Description)
            .IsRequired()
            .HasColumnType("nvarchar(max)");

        builder.Property(r => r.Priority)
            .IsRequired()
            .HasConversion<int>();

        builder.Property(r => r.Rationale)
            .IsRequired()
            .HasColumnType("nvarchar(max)");

        builder.Property(r => r.Feasibility).HasMaxLength(32).IsRequired().HasDefaultValue("Not Assessed");
        builder.Property(r => r.FeasibilityReason).HasMaxLength(1000).IsRequired().HasDefaultValue("");

        builder.Property(r => r.IsApproved)
            .IsRequired()
            .HasDefaultValue(false);

        builder.Property(r => r.CreatedAtUtc)
            .IsRequired();

        builder.Property(r => r.UpdatedAtUtc)
            .IsRequired(false);

        builder.HasOne(r => r.Project)
            .WithMany(p => p.Requirements)
            .HasForeignKey(r => r.ProjectId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(r => new { r.ProjectId, r.RequirementCode }).IsUnique();
    }
}
