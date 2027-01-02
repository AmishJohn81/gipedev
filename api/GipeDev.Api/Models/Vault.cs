namespace GipeDev.Api.Models;

public class VaultRecipe
{
    public Guid Id { get; set; }
    public required string Author { get; set; }
    public required string Content { get; set; }
    public string? Photo { get; set; }
    public Guid Revision { get; set; }
}

public class VaultFavorite
{
    public required string Member { get; set; }
    public Guid RecipeId { get; set; }
}

public class BarItem
{
    public required string Name { get; set; }
    public string? DisplayName { get; set; }
    public string? Category { get; set; }
}
