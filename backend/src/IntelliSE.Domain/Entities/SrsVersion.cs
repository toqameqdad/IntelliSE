namespace IntelliSE.Domain.Entities;

public sealed class SrsVersion
{
    public int Id { get; set; }
    public int SrsDocumentId { get; set; }
    public int VersionNumber { get; set; }
    public int RequirementsVersionNumber { get; set; }
    public string Content { get; set; } = string.Empty;
    public int? ApprovedByUserId { get; set; }
    public DateTime ApprovedAtUtc { get; set; } = DateTime.UtcNow;
    public SrsDocument Document { get; set; } = null!;
}
