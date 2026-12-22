using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace IntelliSE.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class RotateSystemAdminPasswordHash : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.UpdateData(
                table: "Users",
                keyColumn: "Id",
                keyValue: 10,
                column: "PasswordHash",
                value: "AQAAAAIAAYagAAAAEJR+fXyl3PR5f8+3szCHnUaskN3dDhmXujUXaBk+3Ur4IH8nN8/M8hc6MrXuoXhxhQ==");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.UpdateData(
                table: "Users",
                keyColumn: "Id",
                keyValue: 10,
                column: "PasswordHash",
                value: "AQAAAAIAAYagAAAAEOOxzoTpN4QWwSI/7o4Oq2ha1JQw1mynpSpifxU/WBuetrOEkMrP2x2QoCW6bvWpyA==");
        }
    }
}
