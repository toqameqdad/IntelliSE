namespace IntelliSE.Domain.Entities;

public class RequirementVersion
{
    public int Id { get; set; }
    public int ProjectId { get; set; }
    public int VersionNumber { get; set; }
    public string SnapshotJson { get; set; } = "[]";
    public int? ApprovedByUserId { get; set; }
    public DateTime ApprovedAtUtc { get; set; } = DateTime.UtcNow;
    public Project Project { get; set; } = null!;
}
