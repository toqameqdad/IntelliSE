namespace IntelliSE.Domain.Entities;

public sealed class SrsDocument
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public string DraftContent { get; set; } = string.Empty;
    public int RequirementsVersionNumber { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public byte[] RowVersion { get; set; } = [];
    public Project Project { get; set; } = null!;
    public ICollection<SrsVersion> Versions { get; set; } = new List<SrsVersion>();
}
