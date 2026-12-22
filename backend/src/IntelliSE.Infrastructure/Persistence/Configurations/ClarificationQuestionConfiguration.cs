using IntelliSE.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace IntelliSE.Infrastructure.Persistence.Configurations;

public class ClarificationQuestionConfiguration : IEntityTypeConfiguration<ClarificationQuestion>
{
    public void Configure(EntityTypeBuilder<ClarificationQuestion> builder)
    {
        builder.ToTable("ClarificationQuestions");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Question).HasMaxLength(2000).IsRequired();
        builder.Property(x => x.Reason).HasMaxLength(2000).IsRequired();
        builder.Property(x => x.RelatedArea).HasMaxLength(64).IsRequired();
        builder.Property(x => x.Answer).HasMaxLength(4000);
        builder.HasOne(x => x.Round).WithMany(x => x.Questions).HasForeignKey(x => x.ClarificationRoundId).OnDelete(DeleteBehavior.Cascade);
    }
}
