using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace GipeDev.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class FamilyVault : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BarItem",
                columns: table => new
                {
                    Name = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BarItem", x => x.Name);
                });

            migrationBuilder.CreateTable(
                name: "VaultRecipe",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Author = table.Column<string>(type: "text", nullable: false),
                    Content = table.Column<string>(type: "text", nullable: false),
                    Photo = table.Column<string>(type: "text", nullable: true),
                    Revision = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VaultRecipe", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "VaultFavorite",
                columns: table => new
                {
                    Member = table.Column<string>(type: "text", nullable: false),
                    RecipeId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VaultFavorite", x => new { x.Member, x.RecipeId });
                    table.ForeignKey(
                        name: "FK_VaultFavorite_VaultRecipe_RecipeId",
                        column: x => x.RecipeId,
                        principalTable: "VaultRecipe",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_VaultFavorite_RecipeId",
                table: "VaultFavorite",
                column: "RecipeId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BarItem");

            migrationBuilder.DropTable(
                name: "VaultFavorite");

            migrationBuilder.DropTable(
                name: "VaultRecipe");
        }
    }
}
