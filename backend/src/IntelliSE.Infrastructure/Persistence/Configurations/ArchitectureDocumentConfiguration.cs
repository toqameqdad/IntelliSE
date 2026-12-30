using IntelliSE.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace IntelliSE.Infrastructure.Persistence.Configurations;

public sealed class ArchitectureDocumentConfiguration : IEntityTypeConfiguration<ArchitectureDocument>
{
    public void Configure(EntityTypeBuilder<ArchitectureDocument> builder)
    {
        builder.ToTable("ArchitectureDocuments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.DraftContent).HasColumnType("nvarchar(max)").IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.ProjectId).IsUnique();
        builder.HasOne(x => x.Project).WithOne().HasForeignKey<ArchitectureDocument>(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.Versions).WithOne(x => x.Document).HasForeignKey(x => x.ArchitectureDocumentId).OnDelete(DeleteBehavior.Cascade);
    }
}
