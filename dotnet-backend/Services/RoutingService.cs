using SmartTripPlanner.Api.Models;

namespace SmartTripPlanner.Api.Services;

public sealed class RoutingService(ExternalApiClient apiClient)
{
    public async Task<Dictionary<string, RouteInfo>> GetRouteMatrixAsync(
        List<Place> stops,
        CancellationToken cancellationToken = default)
    {
        var matrix = new Dictionary<string, RouteInfo>();
        if (stops.Count < 2)
        {
            return matrix;
        }

        for (var index = 0; index < stops.Count - 1; index++)
        {
            var from = stops[index];
            var to = stops[index + 1];
            var key = $"{from.Id}->{to.Id}";

            try
            {
                var url = $"https://router.project-osrm.org/route/v1/driving/{from.Longitude},{from.Latitude};{to.Longitude},{to.Latitude}?overview=false";
                using var document = await apiClient.GetJsonAsync(url, cancellationToken);
                var route = document.RootElement.GetProperty("routes")[0];
                var duration = (int)Math.Round(route.GetProperty("duration").GetDouble() / 60);
                var distance = Math.Round(route.GetProperty("distance").GetDouble() / 1000, 1);
                matrix[key] = new RouteInfo(duration, distance);
            }
            catch
            {
                matrix[key] = new RouteInfo(EstimateMinutes(from, to), Math.Round(DistanceKm(from, to), 1));
            }
        }

        return matrix;
    }

    private static int EstimateMinutes(Place from, Place to)
    {
        return Math.Max(8, (int)Math.Round(DistanceKm(from, to) * 4.5 + 8));
    }

    private static double DistanceKm(Place from, Place to)
    {
        const double earthRadius = 6371;
        var dLat = ToRadians(to.Latitude - from.Latitude);
        var dLon = ToRadians(to.Longitude - from.Longitude);
        var lat1 = ToRadians(from.Latitude);
        var lat2 = ToRadians(to.Latitude);
        var a = Math.Pow(Math.Sin(dLat / 2), 2)
            + Math.Pow(Math.Sin(dLon / 2), 2) * Math.Cos(lat1) * Math.Cos(lat2);
        return earthRadius * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
    }

    private static double ToRadians(double value) => value * Math.PI / 180;
}
