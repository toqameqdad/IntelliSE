using IntelliSE.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace IntelliSE.Infrastructure.Persistence.Configurations;

public sealed class SrsVersionConfiguration : IEntityTypeConfiguration<SrsVersion>
{
    public void Configure(EntityTypeBuilder<SrsVersion> builder)
    {
        builder.ToTable("SrsVersions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Content).HasColumnType("nvarchar(max)").IsRequired();
        builder.HasIndex(x => new { x.SrsDocumentId, x.VersionNumber }).IsUnique();
        builder.HasOne(x => x.Document).WithMany(x => x.Versions).HasForeignKey(x => x.SrsDocumentId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<IntelliSE.Domain.Entities.User>().WithMany().HasForeignKey(x => x.ApprovedByUserId).OnDelete(DeleteBehavior.Restrict);
    }
}
