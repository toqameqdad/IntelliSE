namespace IntelliSE.Domain.Entities;

public class ClarificationQuestion
{
    public int Id { get; set; }
    public int ClarificationRoundId { get; set; }
    public string Question { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public string RelatedArea { get; set; } = string.Empty;
    public string? Answer { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? AnsweredAtUtc { get; set; }
    public ClarificationRound Round { get; set; } = null!;
}
