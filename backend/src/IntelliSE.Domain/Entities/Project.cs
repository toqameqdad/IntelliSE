using System;
using System.Collections.Generic;
using System.Text;

namespace IntelliSE.Domain.Entities
{
    public class Project
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public int UserId { get; set; }
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAtUtc { get; set; }
        public string WorkflowState { get; set; } = "RequirementsDraft";
        public bool ArchitectureRequired { get; set; }
        public string AnalysisFindingsJson { get; set; } = "{}";
        public User User { get; set; } = null!;
        public ICollection<Requirement> Requirements { get; set; } = new List<Requirement>();
        public ICollection<ClarificationRound> ClarificationRounds { get; set; } = new List<ClarificationRound>();
        public ICollection<RequirementVersion> RequirementVersions { get; set; } = new List<RequirementVersion>();
    }
}
