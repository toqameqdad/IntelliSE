using IntelliSE.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace IntelliSE.Infrastructure.Persistence.Configurations;

public class ClarificationRoundConfiguration : IEntityTypeConfiguration<ClarificationRound>
{
    public void Configure(EntityTypeBuilder<ClarificationRound> builder)
    {
        builder.ToTable("ClarificationRounds");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Status).HasMaxLength(32).IsRequired();
        builder.HasIndex(x => new { x.ProjectId, x.RoundNumber }).IsUnique();
        builder.HasOne(x => x.Project).WithMany(x => x.ClarificationRounds).HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
    }
}
