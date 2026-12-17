namespace IntelliSE.Domain.Entities;

public class ClarificationRound
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public int RoundNumber { get; set; }
    public string Status { get; set; } = "PendingAnswers";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAtUtc { get; set; }
    public Project Project { get; set; } = null!;
    public ICollection<ClarificationQuestion> Questions { get; set; } = new List<ClarificationQuestion>();
}
