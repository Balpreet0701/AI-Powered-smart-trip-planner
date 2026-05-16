using System.Text.Json;
using SmartTripPlanner.Api.Models;

namespace SmartTripPlanner.Api.Services;

public sealed class WeatherService(ExternalApiClient apiClient)
{
    public async Task<List<WeatherDay>> GetWeatherAsync(
        double latitude,
        double longitude,
        DateOnly startDate,
        int duration,
        CancellationToken cancellationToken = default)
    {
        var days = Math.Clamp(duration, 1, 14);

        try
        {
            var query = ExternalApiClient.QueryString(new Dictionary<string, string>
            {
                ["latitude"] = latitude.ToString(System.Globalization.CultureInfo.InvariantCulture),
                ["longitude"] = longitude.ToString(System.Globalization.CultureInfo.InvariantCulture),
                ["daily"] = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
                ["forecast_days"] = days.ToString(),
                ["timezone"] = "auto"
            });

            using var document = await apiClient.GetJsonAsync($"https://api.open-meteo.com/v1/forecast?{query}", cancellationToken);
            if (!document.RootElement.TryGetProperty("daily", out var daily))
            {
                return FallbackWeather(startDate, duration);
            }

            var rows = new List<WeatherDay>();
            var time = daily.GetProperty("time");
            var codes = daily.GetProperty("weather_code");
            var max = daily.GetProperty("temperature_2m_max");
            var min = daily.GetProperty("temperature_2m_min");
            var rain = daily.GetProperty("precipitation_probability_max");

            for (var index = 0; index < Math.Min(days, time.GetArrayLength()); index++)
            {
                rows.Add(new WeatherDay(
                    startDate.AddDays(index),
                    WeatherCodeToText(codes[index].GetInt32()),
                    (int)Math.Round(max[index].GetDouble()),
                    (int)Math.Round(min[index].GetDouble()),
                    rain[index].ValueKind == JsonValueKind.Null ? 20 : rain[index].GetInt32()));
            }

            return rows.Count > 0 ? rows : FallbackWeather(startDate, duration);
        }
        catch
        {
            return FallbackWeather(startDate, duration);
        }
    }

    public static List<WeatherDay> FallbackWeather(DateOnly startDate, int duration)
    {
        return Enumerable.Range(0, duration)
            .Select(index => new WeatherDay(startDate.AddDays(index), "Pleasant", 29, 20, 25))
            .ToList();
    }

    private static string WeatherCodeToText(int code)
    {
        return code switch
        {
            0 => "Clear sky",
            >= 1 and <= 3 => "Partly cloudy",
            45 or 48 => "Foggy",
            >= 51 and <= 57 => "Light drizzle",
            >= 61 and <= 67 => "Rain likely",
            >= 71 and <= 77 => "Snowy",
            >= 80 and <= 82 => "Rain likely",
            >= 85 and <= 86 => "Snowy",
            >= 95 and <= 99 => "Thunderstorms",
            _ => "Pleasant"
        };
    }
}
