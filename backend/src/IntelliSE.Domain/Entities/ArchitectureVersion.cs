namespace IntelliSE.Domain.Entities;

public sealed class ArchitectureVersion
{
    public int Id { get; set; }
    public int ArchitectureDocumentId { get; set; }
    public int VersionNumber { get; set; }
    public int SrsVersionNumber { get; set; }
    public string Content { get; set; } = string.Empty;
    public int? ApprovedByUserId { get; set; }
    public DateTime ApprovedAtUtc { get; set; } = DateTime.UtcNow;
    public ArchitectureDocument Document { get; set; } = null!;
}
