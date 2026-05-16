using SmartTripPlanner.Api.Models;
using SmartTripPlanner.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddCors(options =>
{
    options.AddPolicy("LocalFrontend", policy =>
    {
        var origins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
            ?? ["http://localhost:5173", "http://127.0.0.1:5173"];

        policy.WithOrigins(origins)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

builder.Services.AddHttpClient<ExternalApiClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("AI-Smart-Trip-Planner-DotNet/1.0");
    client.DefaultRequestHeaders.Accept.ParseAdd("application/json");
});

builder.Services.AddScoped<GeocodingService>();
builder.Services.AddScoped<WeatherService>();
builder.Services.AddScoped<PlacesService>();
builder.Services.AddScoped<RoutingService>();
builder.Services.AddScoped<PlannerService>();

var app = builder.Build();

app.UseCors("LocalFrontend");

app.MapGet("/", () => Results.Ok(new
{
    message = "AI Powered Smart Trip Planner .NET API is running",
    endpoints = new
    {
        health = "/api/health",
        plan = "/api/plan"
    }
}));

app.MapGet("/api/health", () => Results.Ok(new
{
    status = "ok",
    service = "AI Powered Smart Trip Planner .NET API",
    timestamp = DateTimeOffset.UtcNow
}));

app.MapPost("/api/plan", async (TripRequest request, PlannerService planner) =>
{
    var result = await planner.GenerateTripPlanAsync(request);
    return Results.Ok(result);
});

app.Run();
