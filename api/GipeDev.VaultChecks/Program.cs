using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using GipeDev.Api.Controllers;
using GipeDev.Api.Data;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder();
builder.Logging.ClearProviders();
builder.Logging.AddConsole().SetMinimumLevel(LogLevel.Warning);
builder.Configuration["Vault:Emails"] = "a@example.com,b@example.com";
builder.Services.AddControllers().AddApplicationPart(typeof(VaultController).Assembly);
builder.Services.AddDataProtection().UseEphemeralDataProtectionProvider();
await using var connection = new SqliteConnection("Data Source=:memory:");
await connection.OpenAsync();
builder.Services.AddDbContext<SqliteGipeDevDbContext>(o => o.UseSqlite(connection));
builder.Services.AddScoped<GipeDevDbContext>(s => s.GetRequiredService<SqliteGipeDevDbContext>());
await using var app = builder.Build();
app.MapControllers();
using (var scope = app.Services.CreateScope())
    await scope.ServiceProvider.GetRequiredService<GipeDevDbContext>().Database.MigrateAsync();
app.Urls.Add("http://127.0.0.1:0");
await app.StartAsync();
using var client = new HttpClient { BaseAddress = new Uri(app.Urls.Single() + "/api/vault/") };
var sessions = app.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector("family-vault.v1").ToTimeLimitedDataProtector();
void Login(string email) => client.DefaultRequestHeaders.Authorization =
    new AuthenticationHeaderValue("Bearer", sessions.Protect(email, TimeSpan.FromMinutes(1)));
void Check(bool ok) { if (!ok) throw new Exception("Vault assertion failed"); }
foreach (var path in new[] { "", "backup", $"{Guid.NewGuid()}/photo" })
    Check((await client.GetAsync(path)).StatusCode == HttpStatusCode.Unauthorized);
Login("outsider@example.com");
Check((await client.GetAsync("")).StatusCode == HttpStatusCode.Unauthorized);
Login("a@example.com");
var card = new RecipeCard("Gin fizz","Cocktails","summer","gin",null,null,"Shake","", [new("gin","2 oz")],
    "Highball glass", "On the rocks");
var input = new RecipeInput(card,"data:image/jpeg;base64,/9j/2Q==",null);
foreach (var invalid in new int?[] { null, 0, -1 })
    Check((await client.PostAsJsonAsync("", input with { Card = card with { Category = "Soups", Yield = "4", TotalMinutes = invalid } })).StatusCode == HttpStatusCode.BadRequest);
var created = await client.PostAsJsonAsync("",input);
created.EnsureSuccessStatusCode();
var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
(await client.PutAsJsonAsync(id + "/favorite",true)).EnsureSuccessStatusCode();
(await client.PutAsJsonAsync("bar",new { name="Gin", enabled=true })).EnsureSuccessStatusCode();
var backup = await client.GetFromJsonAsync<JsonElement>("backup");
Check(backup.GetProperty("favorites")[0].GetString() == id);
var savedDrink = backup.GetProperty("recipes")[0].GetProperty("card");
Check(savedDrink.GetProperty("totalMinutes").ValueKind == JsonValueKind.Null);
Check(savedDrink.GetProperty("yield").GetString() == "");
Check(savedDrink.GetProperty("drinkware").GetString() == "Highball glass");
Check(savedDrink.GetProperty("servingStyle").GetString() == "On the rocks");
Check(backup.GetProperty("recipes")[0].GetProperty("photo").GetString() == input.Photo);
var library = await client.GetFromJsonAsync<JsonElement>("");
var revision = library.GetProperty("recipes")[0].GetProperty("revision").GetGuid();
(await client.PutAsJsonAsync(id,input with { Revision=revision, Photo=null,
    Card = card with { Drinkware = "Coupe", ServingStyle = "Up" } })).EnsureSuccessStatusCode();
Check((await client.PutAsJsonAsync(id,input with { Revision=revision })).StatusCode == HttpStatusCode.Conflict);
Login("b@example.com");
library = await client.GetFromJsonAsync<JsonElement>("");
Check(library.GetProperty("favorites").GetArrayLength() == 0);
Check(library.GetProperty("bar")[0].GetString() == "gin");
Check(library.GetProperty("inventory")[0].GetProperty("category").GetString() == "Gin");
var bottle = new { name="Tito's", enabled=true, category="Other" };
(await client.PutAsJsonAsync("bar", bottle)).EnsureSuccessStatusCode();
(await client.PutAsJsonAsync("bar", bottle with { category="Vodka" })).EnsureSuccessStatusCode();
var stock = (await client.GetFromJsonAsync<JsonElement>("backup")).GetProperty("inventory");
Check(stock.GetArrayLength() == 2 && stock[1].GetProperty("name").GetString() == "Tito's");
Check(stock[1].GetProperty("category").GetString() == "Vodka");
Check((await client.PutAsJsonAsync("bar", bottle with { category="Unknown" })).StatusCode == HttpStatusCode.BadRequest);
(await client.PutAsJsonAsync("bar", bottle with { enabled=false })).EnsureSuccessStatusCode();
Check((await client.GetFromJsonAsync<JsonElement>("")).GetProperty("inventory").GetArrayLength() == 1);
Check((await client.PutAsJsonAsync(id,input)).StatusCode == HttpStatusCode.NotFound);
var current = library.GetProperty("recipes")[0].GetProperty("revision").GetGuid();
var editedDrink = library.GetProperty("recipes")[0].GetProperty("card");
Check(editedDrink.GetProperty("drinkware").GetString() == "Coupe");
Check(editedDrink.GetProperty("servingStyle").GetString() == "Up");
var deleteUrl = $"{id}?revision={current}";
Check((await client.DeleteAsync(deleteUrl)).StatusCode == HttpStatusCode.NotFound);
Login("a@example.com");
Check((await client.DeleteAsync($"{id}?revision={revision}")).StatusCode == HttpStatusCode.Conflict);
Check((await client.DeleteAsync(deleteUrl)).StatusCode == HttpStatusCode.NoContent);
backup = await client.GetFromJsonAsync<JsonElement>("backup");
Check(backup.GetProperty("recipes").GetArrayLength() == 0);
Check(backup.GetProperty("favorites").GetArrayLength() == 0);
Console.WriteLine("Vault checks passed");
await app.StopAsync();
