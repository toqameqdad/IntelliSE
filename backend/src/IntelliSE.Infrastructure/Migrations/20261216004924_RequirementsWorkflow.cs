using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace IntelliSE.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class RequirementsWorkflow : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(name: "WorkflowState", table: "Projects", type: "nvarchar(40)", maxLength: 40, nullable: false, defaultValue: "RequirementsDraft");
            migrationBuilder.AddColumn<string>(name: "AnalysisFindingsJson", table: "Projects", type: "nvarchar(max)", nullable: false, defaultValue: "{}");
            migrationBuilder.AddColumn<string>(name: "RequirementCode", table: "Requirements", type: "nvarchar(32)", maxLength: 32, nullable: false, defaultValue: "");
            migrationBuilder.AddColumn<string>(name: "Source", table: "Requirements", type: "nvarchar(1000)", maxLength: 1000, nullable: false, defaultValue: "User");
            migrationBuilder.AddColumn<string>(name: "Status", table: "Requirements", type: "nvarchar(32)", maxLength: 32, nullable: false, defaultValue: "Draft");

            migrationBuilder.Sql(@"WITH Ranked AS (SELECT Id, ProjectId, Type, ROW_NUMBER() OVER (PARTITION BY ProjectId, Type ORDER BY Id) AS RowNumber FROM Requirements) UPDATE r SET RequirementCode = CASE WHEN r.Type = 1 THEN 'FR-' ELSE 'NFR-' END + CASE WHEN Ranked.RowNumber < 1000 THEN RIGHT('000' + CAST(Ranked.RowNumber AS varchar(10)), 3) ELSE CAST(Ranked.RowNumber AS varchar(10)) END FROM Requirements r INNER JOIN Ranked ON Ranked.Id = r.Id;");
            migrationBuilder.DropIndex(name: "IX_Requirements_ProjectId", table: "Requirements");
            migrationBuilder.CreateIndex(name: "IX_Requirements_ProjectId_RequirementCode", table: "Requirements", columns: new[] { "ProjectId", "RequirementCode" }, unique: true);

            migrationBuilder.CreateTable(name: "ClarificationRounds", columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
                ProjectId = table.Column<int>(type: "int", nullable: false),
                RoundNumber = table.Column<int>(type: "int", nullable: false),
                Status = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                CompletedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
            }, constraints: table =>
            {
                table.PrimaryKey("PK_ClarificationRounds", x => x.Id);
                table.ForeignKey("FK_ClarificationRounds_Projects_ProjectId", x => x.ProjectId, "Projects", "Id", onDelete: ReferentialAction.Cascade);
            });
            migrationBuilder.CreateIndex(name: "IX_ClarificationRounds_ProjectId_RoundNumber", table: "ClarificationRounds", columns: new[] { "ProjectId", "RoundNumber" }, unique: true);

            migrationBuilder.CreateTable(name: "RequirementVersions", columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
                ProjectId = table.Column<int>(type: "int", nullable: false),
                VersionNumber = table.Column<int>(type: "int", nullable: false),
                SnapshotJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                ApprovedByUserId = table.Column<int>(type: "int", nullable: false),
                ApprovedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
            }, constraints: table =>
            {
                table.PrimaryKey("PK_RequirementVersions", x => x.Id);
                table.ForeignKey("FK_RequirementVersions_Projects_ProjectId", x => x.ProjectId, "Projects", "Id", onDelete: ReferentialAction.Cascade);
                table.ForeignKey("FK_RequirementVersions_Users_ApprovedByUserId", x => x.ApprovedByUserId, "Users", "Id", onDelete: ReferentialAction.Restrict);
            });
            migrationBuilder.CreateIndex(name: "IX_RequirementVersions_ProjectId_VersionNumber", table: "RequirementVersions", columns: new[] { "ProjectId", "VersionNumber" }, unique: true);
            migrationBuilder.CreateIndex(name: "IX_RequirementVersions_ApprovedByUserId", table: "RequirementVersions", column: "ApprovedByUserId");

            migrationBuilder.CreateTable(name: "ClarificationQuestions", columns: table => new
            {
                Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
                ClarificationRoundId = table.Column<int>(type: "int", nullable: false),
                Question = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                Reason = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                RelatedArea = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                Answer = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                AnsweredAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
            }, constraints: table =>
            {
                table.PrimaryKey("PK_ClarificationQuestions", x => x.Id);
                table.ForeignKey("FK_ClarificationQuestions_ClarificationRounds_ClarificationRoundId", x => x.ClarificationRoundId, "ClarificationRounds", "Id", onDelete: ReferentialAction.Cascade);
            });
            migrationBuilder.CreateIndex(name: "IX_ClarificationQuestions_ClarificationRoundId", table: "ClarificationQuestions", column: "ClarificationRoundId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "ClarificationQuestions");
            migrationBuilder.DropTable(name: "RequirementVersions");
            migrationBuilder.DropTable(name: "ClarificationRounds");
            migrationBuilder.DropIndex(name: "IX_Requirements_ProjectId_RequirementCode", table: "Requirements");
            migrationBuilder.CreateIndex(name: "IX_Requirements_ProjectId", table: "Requirements", column: "ProjectId");
            migrationBuilder.DropColumn(name: "WorkflowState", table: "Projects");
            migrationBuilder.DropColumn(name: "AnalysisFindingsJson", table: "Projects");
            migrationBuilder.DropColumn(name: "RequirementCode", table: "Requirements");
            migrationBuilder.DropColumn(name: "Source", table: "Requirements");
            migrationBuilder.DropColumn(name: "Status", table: "Requirements");
        }
    }
}
