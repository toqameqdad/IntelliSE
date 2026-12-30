namespace IntelliSE.Domain.Entities;

public sealed class ArchitectureDocument
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public string DraftContent { get; set; } = string.Empty;
    public int SrsVersionNumber { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public byte[] RowVersion { get; set; } = [];
    public Project Project { get; set; } = null!;
    public ICollection<ArchitectureVersion> Versions { get; set; } = new List<ArchitectureVersion>();
}
