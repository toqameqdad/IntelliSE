using IntelliSE.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace IntelliSE.Infrastructure.Persistence.Configurations;

public sealed class ArchitectureVersionConfiguration : IEntityTypeConfiguration<ArchitectureVersion>
{
    public void Configure(EntityTypeBuilder<ArchitectureVersion> builder)
    {
        builder.ToTable("ArchitectureVersions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Content).HasColumnType("nvarchar(max)").IsRequired();
        builder.HasIndex(x => new { x.ArchitectureDocumentId, x.VersionNumber }).IsUnique();
    }
}
