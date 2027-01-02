using System.Security.Cryptography;
using System.Text.Json;
using GipeDev.Api.Data;
using GipeDev.Api.Models;
using Google.Apis.Auth;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;

namespace GipeDev.Api.Controllers;

public record Ingredient(string Name, string Amount);
public record RecipeCard(string Name, string Category, string Tags, string Spirits, int? TotalMinutes,
    string? Yield, string Directions, string Notes, Ingredient[] Ingredients,
    string? Drinkware = null, string? ServingStyle = null)
{
    // Preserve legacy text in backups without treating it as the full cooking time.
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Prep { get; init; }
}
public record RecipeInput(RecipeCard Card, string? Photo, Guid? Revision);

[ApiController, Route("api/vault"), ResponseCache(NoStore = true)]
public class VaultController(GipeDevDbContext db, IConfiguration config, IDataProtectionProvider keys) : Controller
{
    private readonly ITimeLimitedDataProtector sessions = keys.CreateProtector("family-vault.v1").ToTimeLimitedDataProtector();
    private readonly string[] emails = (config["Vault:Emails"] ?? "").Split(',',
        StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
    private string Member { get; set; } = "";

    public override void OnActionExecuting(ActionExecutingContext context)
    {
        var header = Request.Headers.Authorization.ToString();
        if (header.StartsWith("Bearer ") && header.Length < 4096)
        {
            try { Member = sessions.Unprotect(header[7..]); }
            catch (CryptographicException) { }
        }
        if (!emails.Contains(Member, StringComparer.OrdinalIgnoreCase))
            context.Result = Unauthorized();
    }

    private static readonly string[] BarCategories =
        ["Vodka", "Rum", "Gin", "Whiskey", "Tequila", "Liqueurs", "Mixers", "Other"];

    private record StockItem(string Name, string Category);
    private async Task<StockItem[]> Inventory()
    {
        var items = await db.Set<BarItem>().AsNoTracking().OrderBy(i => i.Name).ToListAsync();
        return items.Select(i => new StockItem(i.DisplayName ?? i.Name,
            i.Category ?? BarCategories.FirstOrDefault(c => c.Equals(i.Name, StringComparison.OrdinalIgnoreCase))
            ?? (i.Name == "whisky" ? "Whiskey" : "Other"))).ToArray();
    }

    [HttpGet]
    public async Task<IActionResult> Library()
    {
        var inventory = await Inventory();
        var rows = await db.Set<VaultRecipe>().Select(r => new {
            r.Id, r.Content, r.Revision, hasPhoto = r.Photo != null, mine = r.Author == Member
        }).ToListAsync();
        return Ok(new {
            member = Member,
            recipes = rows.Select(r => new { r.Id, r.Revision, r.hasPhoto, r.mine,
                card = JsonSerializer.Deserialize<RecipeCard>(r.Content) }),
            favorites = await db.Set<VaultFavorite>().Where(f => f.Member == Member).Select(f => f.RecipeId).ToListAsync(),
            inventory, bar = inventory.Select(i => i.Name.ToLowerInvariant())
        });
    }

    [HttpGet("{id:guid}/photo")]
    public async Task<IActionResult> Photo(Guid id) =>
        Ok(new { photo = await db.Set<VaultRecipe>().Where(r => r.Id == id).Select(r => r.Photo).SingleOrDefaultAsync() });

    [HttpGet("backup")]
    public async Task<IActionResult> Backup() => Ok(new {
        version = 1, exportedUtc = DateTime.UtcNow,
        recipes = (await db.Set<VaultRecipe>().AsNoTracking().ToListAsync()).Select(r =>
            new { r.Id, r.Photo, card = JsonSerializer.Deserialize<RecipeCard>(r.Content) }),
        inventory = await Inventory(),
        bar = await db.Set<BarItem>().Select(i => i.Name).ToListAsync(),
        favorites = await db.Set<VaultFavorite>().Where(f => f.Member == Member).Select(f => f.RecipeId).ToListAsync()
    });

    [HttpPost, HttpPut("{id:guid}"), RequestSizeLimit(3_000_000)]
    public async Task<IActionResult> Save(RecipeInput input, [FromRoute] Guid? id = null)
    {
        var c = input.Card;
        if (c.Category == "Cocktails")
            c = c with { TotalMinutes = null, Yield = "", Prep = null };
        else if (c.TotalMinutes is null or <= 0 || c.Yield == null)
            return BadRequest();
        else
            c = c with { Drinkware = null, ServingStyle = null };
        if (string.IsNullOrWhiteSpace(c.Name) || string.IsNullOrWhiteSpace(c.Category)
            || string.IsNullOrWhiteSpace(c.Directions) || c.Ingredients.Length is 0 or > 150
            || c.Ingredients.Any(i => i == null || string.IsNullOrWhiteSpace(i.Name) || i.Name.Length > 120)
            || (c.Category == "Cocktails" && string.IsNullOrWhiteSpace(c.Spirits)))
            return BadRequest();
        var content = JsonSerializer.Serialize(c);
        if (content.Length > 100000) return BadRequest();
        if (input.Photo is { Length: > 0 } photo &&
            (photo.Length > 2000000 || !photo.StartsWith("data:image/jpeg;base64,/9j/") ||
             !Convert.TryFromBase64String(photo[23..], new byte[photo.Length], out _)))
            return BadRequest();

        VaultRecipe recipe;
        if (id is Guid key)
        {
            var existing = await db.Set<VaultRecipe>().FindAsync(key);
            if (existing == null || existing.Author != Member) return NotFound();
            if (existing.Revision != input.Revision) return Conflict();
            recipe = existing;
        }
        else
        {
            recipe = new VaultRecipe { Author = Member, Content = content };
            db.Add(recipe);
        }
        recipe.Content = content;
        recipe.Revision = Guid.NewGuid();
        if (input.Photo != null) recipe.Photo = input.Photo == "" ? null : input.Photo;
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateConcurrencyException) { return Conflict(); }
        return Ok(new { recipe.Id });
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] Guid revision)
    {
        var recipe = await db.Set<VaultRecipe>().SingleOrDefaultAsync(r => r.Id == id && r.Author == Member);
        if (recipe == null) return NotFound();
        if (recipe.Revision != revision) return Conflict();
        db.Remove(recipe);
        return await Commit();
    }

    [HttpPut("{id:guid}/favorite")]
    public async Task<IActionResult> Favorite(Guid id, [FromBody] bool enabled)
    {
        if (!await db.Set<VaultRecipe>().AnyAsync(r => r.Id == id)) return NotFound();
        var item = await db.Set<VaultFavorite>().FindAsync(Member, id);
        if (enabled && item == null) db.Add(new VaultFavorite { Member = Member, RecipeId = id });
        if (!enabled && item != null) db.Remove(item);
        return await Commit();
    }

    [HttpPut("bar")]
    public async Task<IActionResult> Stock(StockChange change)
    {
        var name = change.Name.Trim().ToLowerInvariant();
        if (name.Length is 0 or > 120) return BadRequest();
        var item = await db.Set<BarItem>().FindAsync(name);
        if (change.Category != null && !BarCategories.Contains(change.Category)) return BadRequest();
        if (change.Enabled)
        {
            if (item == null)
            {
                item = new BarItem { Name = name };
                db.Add(item);
            }
            item.DisplayName = change.Name.Trim();
            if (change.Category != null) item.Category = change.Category;
        }
        if (!change.Enabled && item != null) db.Remove(item);
        return await Commit();
    }

    private async Task<IActionResult> Commit()
    {
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateException) { return Conflict(); }
        return NoContent();
    }
    public record StockChange(string Name, bool Enabled, string? Category = null);
}

[ApiController, Route("api/vault/session"), ResponseCache(NoStore = true)]
public class VaultSessionController(IConfiguration config, IDataProtectionProvider keys) : ControllerBase
{
    private string? ClientId => config["Vault:ClientId"];
    private string[] Emails => (config["Vault:Emails"] ?? "").Split(',',
        StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);

    [HttpGet]
    public IActionResult Settings() => Ok(new { clientId = Emails.Length > 0 ? ClientId : null });

    [HttpPost, RequestSizeLimit(16000)]
    public async Task<IActionResult> Login([FromBody] string credential)
    {
        if (string.IsNullOrWhiteSpace(ClientId) || Emails.Length == 0) return Unauthorized();
        GoogleJsonWebSignature.Payload user;
        try
        {
            user = await GoogleJsonWebSignature.ValidateAsync(credential,
                new GoogleJsonWebSignature.ValidationSettings { Audience = new[] { ClientId } });
        }
        catch (InvalidJwtException) { return Unauthorized(); }
        if (!user.EmailVerified || string.IsNullOrEmpty(user.Email) ||
            !Emails.Contains(user.Email, StringComparer.OrdinalIgnoreCase)) return StatusCode(403);
        var sessions = keys.CreateProtector("family-vault.v1").ToTimeLimitedDataProtector();
        return Ok(new { token = sessions.Protect(user.Email.ToLowerInvariant(), TimeSpan.FromDays(7)) });
    }
}
