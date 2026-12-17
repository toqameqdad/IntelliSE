using IntelliSE.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace IntelliSE.Infrastructure.Persistence.Configurations;

public class RequirementVersionConfiguration : IEntityTypeConfiguration<RequirementVersion>
{
    public void Configure(EntityTypeBuilder<RequirementVersion> builder)
    {
        builder.ToTable("RequirementVersions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.SnapshotJson).HasColumnType("nvarchar(max)").IsRequired();
        builder.HasIndex(x => new { x.ProjectId, x.VersionNumber }).IsUnique();
        builder.HasOne(x => x.Project).WithMany(x => x.RequirementVersions).HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<IntelliSE.Domain.Entities.User>().WithMany().HasForeignKey(x => x.ApprovedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
