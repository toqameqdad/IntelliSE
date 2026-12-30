using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace IntelliSE.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRequirementFeasibility : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Feasibility",
                table: "Requirements",
                type: "nvarchar(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "Not Assessed");

            migrationBuilder.AddColumn<string>(
                name: "FeasibilityReason",
                table: "Requirements",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Feasibility",
                table: "Requirements");

            migrationBuilder.DropColumn(
                name: "FeasibilityReason",
                table: "Requirements");
        }
    }
}
