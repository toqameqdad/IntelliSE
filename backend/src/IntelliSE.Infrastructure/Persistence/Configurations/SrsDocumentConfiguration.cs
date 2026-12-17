using IntelliSE.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace IntelliSE.Infrastructure.Persistence.Configurations;

public sealed class SrsDocumentConfiguration : IEntityTypeConfiguration<SrsDocument>
{
    public void Configure(EntityTypeBuilder<SrsDocument> builder)
    {
        builder.ToTable("SrsDocuments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.DraftContent).HasColumnType("nvarchar(max)").IsRequired();
        builder.Property(x => x.RowVersion).IsRowVersion();
        builder.HasIndex(x => x.ProjectId).IsUnique();
        builder.HasOne(x => x.Project).WithOne().HasForeignKey<SrsDocument>(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
    }
}
