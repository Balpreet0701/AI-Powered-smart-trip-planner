using System.Text.Json;
using SmartTripPlanner.Api.Models;

namespace SmartTripPlanner.Api.Services;

public sealed class PlacesService(ExternalApiClient apiClient)
{
    private static readonly Dictionary<string, string[]> InterestSelectors = new(StringComparer.OrdinalIgnoreCase)
    {
        ["culture"] = ["node[\"tourism\"~\"museum|gallery|attraction\"]", "node[\"historic\"]"],
        ["history"] = ["node[\"historic\"]", "node[\"tourism\"=\"museum\"]"],
        ["nature"] = ["node[\"leisure\"=\"park\"]", "node[\"natural\"]", "node[\"tourism\"=\"viewpoint\"]"],
        ["food"] = ["node[\"amenity\"~\"restaurant|cafe|food_court\"]"],
        ["shopping"] = ["node[\"shop\"]", "node[\"amenity\"=\"marketplace\"]"],
        ["adventure"] = ["node[\"sport\"]", "node[\"tourism\"=\"theme_park\"]"],
        ["relaxation"] = ["node[\"leisure\"~\"park|garden\"]", "node[\"tourism\"=\"spa\"]"],
        ["nightlife"] = ["node[\"amenity\"~\"bar|pub|biergarten\"]"]
    };

    public async Task<List<Place>> GetNearbyPlacesAsync(
        double latitude,
        double longitude,
        List<string> interests,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var query = BuildOverpassQuery(latitude, longitude, interests);
            using var document = await apiClient.PostFormJsonAsync(
                "https://overpass-api.de/api/interpreter",
                new Dictionary<string, string> { ["data"] = query },
                cancellationToken);

            if (document.RootElement.TryGetProperty("elements", out var elements))
            {
                var places = NormalizeOverpassPlaces(elements, interests);
                if (places.Count >= 6)
                {
                    return places.Take(24).ToList();
                }
            }
        }
        catch
        {
            // Overpass public servers may throttle. Fallback keeps the project demo stable.
        }

        return BuildFallbackPlaces(latitude, longitude, interests);
    }

    private static string BuildOverpassQuery(double latitude, double longitude, List<string> interests)
    {
        var selected = interests.Count > 0 ? interests : ["culture", "food", "nature", "shopping"];
        var selectors = selected
            .SelectMany(interest => InterestSelectors.TryGetValue(interest, out var value) ? value : [])
            .Take(10)
            .Select(selector => $"{selector}(around:6500,{latitude},{longitude});");

        return $"""
            [out:json][timeout:10];
            (
              {string.Join(Environment.NewLine, selectors)}
            );
            out center 40;
            """;
    }

    private static List<Place> NormalizeOverpassPlaces(JsonElement elements, List<string> interests)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var places = new List<Place>();

        foreach (var element in elements.EnumerateArray())
        {
            if (!element.TryGetProperty("tags", out var tags))
            {
                continue;
            }

            var name = ExternalApiClient.ReadString(tags, "name",
                ExternalApiClient.ReadString(tags, "name:en"));
            var latitude = ExternalApiClient.ReadDouble(element, "lat");
            var longitude = ExternalApiClient.ReadDouble(element, "lon");

            if (latitude == 0 && element.TryGetProperty("center", out var center))
            {
                latitude = ExternalApiClient.ReadDouble(center, "lat");
                longitude = ExternalApiClient.ReadDouble(center, "lon");
            }

            if (string.IsNullOrWhiteSpace(name) || latitude == 0 || longitude == 0 || !seen.Add(name))
            {
                continue;
            }

            var category = InferCategory(tags);
            var tagsList = CategoryInterests(category).Concat(interests).Distinct(StringComparer.OrdinalIgnoreCase).ToList();

            places.Add(new Place
            {
                Id = ExternalApiClient.ReadDouble(element, "id").ToString("0"),
                Name = name,
                Category = category,
                Tags = tagsList,
                EstimatedCost = EstimateCost(category),
                DurationHours = EstimateDuration(category),
                Latitude = latitude,
                Longitude = longitude,
                Indoor = IsIndoor(category),
                Source = "overpass"
            });
        }

        return places.OrderByDescending(place => InterestScore(place, interests)).ToList();
    }

    private static List<Place> BuildFallbackPlaces(double latitude, double longitude, List<string> interests)
    {
        var fallback = new[]
        {
            new { Name = "City Heritage Walk", Category = "culture", Tags = new[] { "culture", "history", "architecture" }, Cost = 900m, Hours = 2.5, Lat = 0.010, Lon = 0.010, Indoor = false },
            new { Name = "Local Food Street", Category = "food", Tags = new[] { "food", "culture" }, Cost = 1200m, Hours = 2.0, Lat = -0.010, Lon = 0.012, Indoor = false },
            new { Name = "Museum and Art Quarter", Category = "museum", Tags = new[] { "culture", "history", "art" }, Cost = 800m, Hours = 2.5, Lat = 0.014, Lon = -0.008, Indoor = true },
            new { Name = "Central Market", Category = "shopping", Tags = new[] { "shopping", "food", "culture" }, Cost = 1600m, Hours = 2.0, Lat = -0.014, Lon = -0.006, Indoor = false },
            new { Name = "Botanical Garden", Category = "nature", Tags = new[] { "nature", "relaxation" }, Cost = 700m, Hours = 2.0, Lat = 0.022, Lon = 0.004, Indoor = false },
            new { Name = "Lake View Point", Category = "nature", Tags = new[] { "nature", "photography", "relaxation" }, Cost = 600m, Hours = 1.5, Lat = -0.025, Lon = 0.018, Indoor = false },
            new { Name = "Adventure Activity Hub", Category = "adventure", Tags = new[] { "adventure", "outdoors" }, Cost = 2600m, Hours = 3.0, Lat = 0.028, Lon = -0.020, Indoor = false },
            new { Name = "Rooftop Dinner Spot", Category = "food", Tags = new[] { "food", "nightlife" }, Cost = 1800m, Hours = 2.0, Lat = -0.006, Lon = -0.022, Indoor = true }
        };

        return fallback.Select((place, index) => new Place
        {
            Id = $"fallback-{index}",
            Name = place.Name,
            Category = place.Category,
            Tags = place.Tags.ToList(),
            EstimatedCost = place.Cost,
            DurationHours = place.Hours,
            Latitude = latitude + place.Lat,
            Longitude = longitude + place.Lon,
            Indoor = place.Indoor,
            Source = "fallback"
        }).OrderByDescending(place => InterestScore(place, interests)).ToList();
    }

    private static string InferCategory(JsonElement tags)
    {
        var amenity = ExternalApiClient.ReadString(tags, "amenity");
        var tourism = ExternalApiClient.ReadString(tags, "tourism");
        var leisure = ExternalApiClient.ReadString(tags, "leisure");

        if (amenity is "restaurant" or "cafe" or "food_court") return "food";
        if (tags.TryGetProperty("shop", out _) || amenity == "marketplace") return "shopping";
        if (leisure is "park" or "garden" || tags.TryGetProperty("natural", out _) || tourism == "viewpoint") return "nature";
        if (tags.TryGetProperty("historic", out _)) return "history";
        if (tourism is "museum" or "gallery") return "culture";
        if (amenity is "bar" or "pub") return "nightlife";
        if (tags.TryGetProperty("sport", out _) || tourism == "theme_park") return "adventure";
        return "attraction";
    }

    private static IEnumerable<string> CategoryInterests(string category)
    {
        return category switch
        {
            "food" => ["food"],
            "shopping" => ["shopping"],
            "nature" => ["nature", "relaxation"],
            "history" => ["history", "culture"],
            "culture" => ["culture", "history"],
            "nightlife" => ["nightlife", "food"],
            "adventure" => ["adventure"],
            _ => ["culture"]
        };
    }

    private static decimal EstimateCost(string category) => category switch
    {
        "food" => 1400,
        "shopping" => 1800,
        "nature" => 700,
        "history" => 900,
        "culture" => 1000,
        "nightlife" => 1800,
        "adventure" => 2600,
        _ => 1100
    };

    private static double EstimateDuration(string category) => category switch
    {
        "food" => 1.75,
        "shopping" => 2,
        "nature" => 2,
        "history" => 2.25,
        "culture" => 2.25,
        "nightlife" => 2,
        "adventure" => 3,
        _ => 2
    };

    private static bool IsIndoor(string category) => category is "food" or "shopping" or "culture" or "nightlife";

    private static int InterestScore(Place place, List<string> interests)
    {
        return place.Tags.Sum(tag => interests.Contains(tag, StringComparer.OrdinalIgnoreCase) ? 4 : 1);
    }
}
