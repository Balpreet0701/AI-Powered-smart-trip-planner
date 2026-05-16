using SmartTripPlanner.Api.Models;

namespace SmartTripPlanner.Api.Services;

public sealed class PlannerService(
    GeocodingService geocodingService,
    WeatherService weatherService,
    PlacesService placesService,
    RoutingService routingService)
{
    private static readonly Dictionary<string, PaceConfig> PaceConfigs = new(StringComparer.OrdinalIgnoreCase)
    {
        ["relaxed"] = new(3, 6, "Relaxed"),
        ["balanced"] = new(4, 8, "Balanced"),
        ["packed"] = new(5, 10, "Packed")
    };

    public async Task<TripResponse> GenerateTripPlanAsync(TripRequest request, CancellationToken cancellationToken = default)
    {
        var preferences = NormalizeInput(request);
        var destination = await geocodingService.GeocodeAsync(preferences.Destination, cancellationToken);

        var weather = await weatherService.GetWeatherAsync(
            destination.Latitude,
            destination.Longitude,
            preferences.StartDate,
            preferences.Duration,
            cancellationToken);

        var places = await placesService.GetNearbyPlacesAsync(
            destination.Latitude,
            destination.Longitude,
            preferences.Interests,
            cancellationToken);

        var rankedPlaces = RankPlaces(places, preferences, weather);
        var itinerary = await BuildItineraryAsync(destination, preferences, weather, rankedPlaces, cancellationToken);
        var estimatedTotal = itinerary.Sum(day => day.Stops.Sum(stop => stop.EstimatedCost));

        var warnings = new List<string>();
        if (destination.Source == "fallback")
        {
            warnings.Add("Destination coordinates are using local fallback data because geocoding was unavailable.");
        }

        if (places.Any(place => place.Source == "fallback"))
        {
            warnings.Add("Places are using fallback demo data because the public places API was unavailable or returned limited results.");
        }

        if (weather.All(day => day.Condition == "Pleasant" && day.RainChance == 25))
        {
            warnings.Add("Weather may be using fallback estimates if the weather API was unavailable.");
        }

        if (estimatedTotal > preferences.Budget)
        {
            warnings.Add("The optimized plan is slightly above budget. Try reducing pace or increasing budget.");
        }

        return new TripResponse
        {
            Destination = destination,
            Preferences = preferences,
            Summary = new TripSummary(
                Math.Round(preferences.Budget / preferences.Duration),
                estimatedTotal,
                Math.Round(preferences.Budget - estimatedTotal),
                warnings.Count > 0 ? "medium" : "high",
                PaceConfigs[preferences.Pace].Label,
                itinerary.Sum(day => day.Stops.Count)),
            Itinerary = itinerary,
            Recommendations = BuildRecommendations(preferences, weather, estimatedTotal),
            ApiSources = ["OpenStreetMap Nominatim", "OpenStreetMap Overpass", "Open-Meteo", "OSRM"],
            Warnings = warnings
        };
    }

    private static NormalizedPreferences NormalizeInput(TripRequest input)
    {
        if (string.IsNullOrWhiteSpace(input.Destination))
        {
            throw new BadHttpRequestException("Destination is required.", StatusCodes.Status400BadRequest);
        }

        if (input.Budget < 1000)
        {
            throw new BadHttpRequestException("Budget should be at least 1000.", StatusCodes.Status400BadRequest);
        }

        if (input.Duration is < 1 or > 10)
        {
            throw new BadHttpRequestException("Duration should be between 1 and 10 days.", StatusCodes.Status400BadRequest);
        }

        var pace = PaceConfigs.ContainsKey(input.Pace) ? input.Pace.ToLowerInvariant() : "balanced";
        var interests = input.Interests.Count > 0 ? input.Interests : ["culture", "food", "nature"];

        return new NormalizedPreferences(
            input.Destination.Trim(),
            input.Budget,
            input.Duration,
            input.Travelers > 0 ? input.Travelers : 1,
            pace,
            interests.Select(interest => interest.Trim().ToLowerInvariant()).Where(interest => interest.Length > 0).Distinct().ToList(),
            input.StartDate ?? DateOnly.FromDateTime(DateTime.Today));
    }

    private static List<Place> RankPlaces(List<Place> places, NormalizedPreferences preferences, List<WeatherDay> weather)
    {
        var dailyBudget = preferences.Budget / preferences.Duration;

        return places
            .Select(place =>
            {
                var interestScore = place.Tags.Sum(tag => preferences.Interests.Contains(tag, StringComparer.OrdinalIgnoreCase) ? 8 : 1);
                var costFitScore = Math.Max(0, 8 - Math.Abs((double)(place.EstimatedCost - dailyBudget * 0.22m)) / 500);
                var weatherScore = WeatherSuitability(place, weather);
                var score = Math.Round(interestScore + costFitScore + weatherScore, 2);

                return place with
                {
                    Score = score,
                    WhyRecommended = CreateReason(place, preferences, weatherScore)
                };
            })
            .OrderByDescending(place => place.Score)
            .ToList();
    }

    private async Task<List<DayPlan>> BuildItineraryAsync(
        DestinationInfo destination,
        NormalizedPreferences preferences,
        List<WeatherDay> weather,
        List<Place> places,
        CancellationToken cancellationToken)
    {
        var pace = PaceConfigs[preferences.Pace];
        var used = new HashSet<string>();
        var itinerary = new List<DayPlan>();

        for (var dayIndex = 0; dayIndex < preferences.Duration; dayIndex++)
        {
            var dayBudget = preferences.Budget / preferences.Duration;
            var dayWeather = weather[Math.Min(dayIndex, weather.Count - 1)];
            var candidates = places
                .Where(place => !used.Contains(place.Id))
                .Where(place => place.EstimatedCost <= dayBudget * 0.55m || dayBudget > 6000)
                .Take(14)
                .ToList();

            var selected = SelectEfficientStops(destination, candidates, pace, dayWeather);
            foreach (var place in selected)
            {
                used.Add(place.Id);
            }

            var stopsWithTiming = await AddTimingAndRouteAsync(selected, dayWeather, dayIndex, cancellationToken);

            itinerary.Add(new DayPlan
            {
                Day = dayIndex + 1,
                Date = dayWeather.Date,
                Theme = BuildDayTheme(stopsWithTiming, preferences.Interests),
                Weather = $"{dayWeather.Condition}, {dayWeather.MinTemp}-{dayWeather.MaxTemp}C, {dayWeather.RainChance}% rain chance",
                BudgetTarget = Math.Round(dayBudget),
                EstimatedSpend = stopsWithTiming.Sum(stop => stop.EstimatedCost),
                Stops = stopsWithTiming
            });
        }

        return itinerary;
    }

    private static List<Place> SelectEfficientStops(
        DestinationInfo destination,
        List<Place> candidates,
        PaceConfig pace,
        WeatherDay weather)
    {
        var selected = new List<Place>();
        var currentLatitude = destination.Latitude;
        var currentLongitude = destination.Longitude;
        var hours = 0.0;

        while (selected.Count < pace.StopsPerDay && candidates.Count > 0)
        {
            var next = candidates
                .OrderByDescending(place => place.Score + StopWeatherBonus(place, weather) - ApproximateDistance(currentLatitude, currentLongitude, place) * 0.8)
                .FirstOrDefault(place => hours + place.DurationHours <= pace.DailyHours);

            if (next is null)
            {
                break;
            }

            selected.Add(next);
            candidates.Remove(next);
            currentLatitude = next.Latitude;
            currentLongitude = next.Longitude;
            hours += next.DurationHours + 0.6;
        }

        return selected;
    }

    private async Task<List<StopResult>> AddTimingAndRouteAsync(
        List<Place> stops,
        WeatherDay weather,
        int dayIndex,
        CancellationToken cancellationToken)
    {
        var matrix = await routingService.GetRouteMatrixAsync(stops, cancellationToken);
        var minutes = dayIndex == 0 ? 10 * 60 : 9 * 60 + 30;
        var results = new List<StopResult>();

        for (var index = 0; index < stops.Count; index++)
        {
            var stop = stops[index];
            RouteInfo route = index == 0
                ? new RouteInfo(15, 0)
                : matrix.GetValueOrDefault($"{stops[index - 1].Id}->{stop.Id}", new RouteInfo(15, 1));

            if (index > 0)
            {
                minutes += route.DurationMinutes;
            }

            var start = FormatTime(minutes);
            minutes += (int)Math.Round(stop.DurationHours * 60);
            var end = FormatTime(minutes);

            results.Add(new StopResult
            {
                Id = stop.Id,
                Name = stop.Name,
                Category = stop.Category,
                Tags = stop.Tags,
                EstimatedCost = stop.EstimatedCost,
                DurationHours = stop.DurationHours,
                Latitude = stop.Latitude,
                Longitude = stop.Longitude,
                Indoor = stop.Indoor,
                Source = stop.Source,
                Score = stop.Score,
                WhyRecommended = stop.WhyRecommended,
                StartTime = start,
                EndTime = end,
                TravelFromPrevious = index == 0 ? "Start from stay location" : $"{route.DurationMinutes} min, {route.DistanceKm} km",
                WeatherTip = weather.RainChance > 55 && !stop.Indoor
                    ? "Carry rain protection or swap with an indoor stop."
                    : "Good fit for the forecast."
            });
        }

        return results;
    }

    private static double WeatherSuitability(Place place, List<WeatherDay> weather)
    {
        var rainyDays = weather.Count(day => day.RainChance > 55);
        if (rainyDays == 0)
        {
            return 4;
        }

        return place.Indoor ? 6 : -2;
    }

    private static double StopWeatherBonus(Place place, WeatherDay weather)
    {
        if (weather.RainChance > 55 && place.Indoor) return 4;
        if (weather.RainChance > 55 && !place.Indoor) return -5;
        if (weather.MaxTemp > 34 && place.Indoor) return 3;
        return 1;
    }

    private static string CreateReason(Place place, NormalizedPreferences preferences, double weatherScore)
    {
        var matching = place.Tags.Where(tag => preferences.Interests.Contains(tag, StringComparer.OrdinalIgnoreCase)).Take(2).ToList();
        var interestText = matching.Count > 0 ? $"matches {string.Join(" and ", matching)}" : "adds variety to the route";
        var weatherText = weatherScore > 4 ? " and works well for the forecast" : "";
        return $"Recommended because it {interestText}{weatherText}.";
    }

    private static string BuildDayTheme(List<StopResult> stops, List<string> interests)
    {
        var categories = stops.Select(stop => stop.Category).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (categories.Contains("food") && categories.Contains("culture")) return "Culture, food and local experiences";
        if (categories.Contains("nature")) return "Scenic and relaxed exploration";
        if (categories.Contains("shopping")) return "Markets, food and city highlights";
        if (interests.Contains("adventure")) return "Active exploration";
        return "Top city highlights";
    }

    private static List<string> BuildRecommendations(NormalizedPreferences preferences, List<WeatherDay> weather, decimal estimatedTotal)
    {
        var notes = new List<string>();
        if (weather.Any(day => day.RainChance > 55)) notes.Add("Keep indoor attractions flexible because rain is likely during the trip.");
        if (weather.Any(day => day.MaxTemp > 34)) notes.Add("Plan outdoor sightseeing early morning and keep afternoons for museums, food, or markets.");
        if (estimatedTotal < preferences.Budget * 0.8m) notes.Add("You have buffer budget for premium dining, guided tours, or local transport upgrades.");
        if (preferences.Pace == "packed") notes.Add("Packed pace gives more coverage, but keep buffer time for traffic and queues.");
        if (preferences.Pace == "relaxed") notes.Add("Relaxed pace leaves space for cafes, photos, and spontaneous local discoveries.");
        return notes;
    }

    private static double ApproximateDistance(double latitude, double longitude, Place to)
    {
        var dLat = to.Latitude - latitude;
        var dLon = to.Longitude - longitude;
        return Math.Sqrt(dLat * dLat + dLon * dLon) * 111;
    }

    private static string FormatTime(int minutes)
    {
        var time = TimeOnly.FromTimeSpan(TimeSpan.FromMinutes(minutes));
        return time.ToString("h:mm tt", System.Globalization.CultureInfo.InvariantCulture);
    }

    private sealed record PaceConfig(int StopsPerDay, int DailyHours, string Label);
}
