using System.Globalization;
using SmartTripPlanner.Api.Models;

namespace SmartTripPlanner.Api.Services;

public sealed class GeocodingService(ExternalApiClient apiClient)
{
    private static readonly Dictionary<string, (double Latitude, double Longitude, string Country)> KnownCities = new(StringComparer.OrdinalIgnoreCase)
    {
        ["jaipur"] = (26.9124, 75.7873, "India"),
        ["goa"] = (15.2993, 74.1240, "India"),
        ["delhi"] = (28.6139, 77.2090, "India"),
        ["mumbai"] = (19.0760, 72.8777, "India"),
        ["bangalore"] = (12.9716, 77.5946, "India"),
        ["hyderabad"] = (17.3850, 78.4867, "India"),
        ["paris"] = (48.8566, 2.3522, "France"),
        ["london"] = (51.5072, -0.1276, "United Kingdom"),
        ["tokyo"] = (35.6762, 139.6503, "Japan"),
        ["singapore"] = (1.3521, 103.8198, "Singapore"),
        ["dubai"] = (25.2048, 55.2708, "United Arab Emirates"),
        ["new york"] = (40.7128, -74.0060, "United States")
    };

    public async Task<DestinationInfo> GeocodeAsync(string destination, CancellationToken cancellationToken = default)
    {
        try
        {
            var query = ExternalApiClient.QueryString(new Dictionary<string, string>
            {
                ["q"] = destination,
                ["format"] = "json",
                ["limit"] = "1",
                ["addressdetails"] = "1"
            });

            using var document = await apiClient.GetJsonAsync($"https://nominatim.openstreetmap.org/search?{query}", cancellationToken);
            var results = document.RootElement;

            if (results.ValueKind == System.Text.Json.JsonValueKind.Array && results.GetArrayLength() > 0)
            {
                var item = results[0];
                var displayName = ExternalApiClient.ReadString(item, "display_name", destination);
                var lat = ExternalApiClient.ReadDouble(item, "lat");
                var lon = ExternalApiClient.ReadDouble(item, "lon");
                var country = "";
                var state = "";

                if (item.TryGetProperty("address", out var address))
                {
                    country = ExternalApiClient.ReadString(address, "country");
                    state = ExternalApiClient.ReadString(address, "state",
                        ExternalApiClient.ReadString(address, "region"));
                }

                return new DestinationInfo(
                    string.Join(", ", displayName.Split(",").Take(3).Select(part => part.Trim())),
                    lat,
                    lon,
                    country,
                    state,
                    "nominatim");
            }
        }
        catch
        {
            // Public APIs can fail on local networks. Fallback keeps the demo usable.
        }

        return FallbackDestination(destination);
    }

    private static DestinationInfo FallbackDestination(string destination)
    {
        var key = destination.Trim().ToLowerInvariant();
        var value = KnownCities.TryGetValue(key, out var known)
            ? known
            : (20.5937, 78.9629, "");

        return new DestinationInfo(
            CultureInfo.CurrentCulture.TextInfo.ToTitleCase(destination.Trim().ToLowerInvariant()),
            value.Item1,
            value.Item2,
            value.Item3,
            "",
            "fallback");
    }
}
