using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Infrastructure;
using IntelliSE.Infrastructure.Persistence;

#nullable disable

namespace IntelliSE.Infrastructure.Migrations;

[DbContext(typeof(IntelliSEDbContext))]
[Migration("20261229120000_AddArchitectureWorkflow")]
public partial class AddArchitectureWorkflow : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(name: "ArchitectureRequired", table: "Projects", type: "bit", nullable: false, defaultValue: false);
        migrationBuilder.CreateTable("ArchitectureDocuments", table => new
        {
            Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
            ProjectId = table.Column<int>(type: "int", nullable: false),
            DraftContent = table.Column<string>(type: "nvarchar(max)", nullable: false),
            SrsVersionNumber = table.Column<int>(type: "int", nullable: false),
            CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
            UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
            RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
        }, constraints: table =>
        {
            table.PrimaryKey("PK_ArchitectureDocuments", x => x.Id);
            table.ForeignKey("FK_ArchitectureDocuments_Projects_ProjectId", x => x.ProjectId, "Projects", "Id", onDelete: ReferentialAction.Cascade);
        });
        migrationBuilder.CreateTable("ArchitectureVersions", table => new
        {
            Id = table.Column<int>(type: "int", nullable: false).Annotation("SqlServer:Identity", "1, 1"),
            ArchitectureDocumentId = table.Column<int>(type: "int", nullable: false),
            VersionNumber = table.Column<int>(type: "int", nullable: false),
            SrsVersionNumber = table.Column<int>(type: "int", nullable: false),
            Content = table.Column<string>(type: "nvarchar(max)", nullable: false),
            ApprovedByUserId = table.Column<int>(type: "int", nullable: true),
            ApprovedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
        }, constraints: table =>
        {
            table.PrimaryKey("PK_ArchitectureVersions", x => x.Id);
            table.ForeignKey("FK_ArchitectureVersions_ArchitectureDocuments_ArchitectureDocumentId", x => x.ArchitectureDocumentId, "ArchitectureDocuments", "Id", onDelete: ReferentialAction.Cascade);
        });
        migrationBuilder.CreateIndex("IX_ArchitectureDocuments_ProjectId", "ArchitectureDocuments", "ProjectId", unique: true);
        migrationBuilder.CreateIndex("IX_ArchitectureVersions_ArchitectureDocumentId_VersionNumber", "ArchitectureVersions", new[] { "ArchitectureDocumentId", "VersionNumber" }, unique: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable("ArchitectureVersions");
        migrationBuilder.DropTable("ArchitectureDocuments");
        migrationBuilder.DropColumn(name: "ArchitectureRequired", table: "Projects");
    }
}
