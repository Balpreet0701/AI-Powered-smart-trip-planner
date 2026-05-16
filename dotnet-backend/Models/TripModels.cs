namespace SmartTripPlanner.Api.Models;

public sealed record TripRequest
{
    public string Destination { get; init; } = "";
    public decimal Budget { get; init; }
    public int Duration { get; init; }
    public DateOnly? StartDate { get; init; }
    public int Travelers { get; init; } = 1;
    public string Pace { get; init; } = "balanced";
    public List<string> Interests { get; init; } = [];
}

public sealed record DestinationInfo(
    string Name,
    double Latitude,
    double Longitude,
    string Country,
    string State,
    string Source
);

public sealed record WeatherDay(
    DateOnly Date,
    string Condition,
    int MaxTemp,
    int MinTemp,
    int RainChance
);

public sealed record Place
{
    public string Id { get; init; } = "";
    public string Name { get; init; } = "";
    public string Category { get; init; } = "attraction";
    public List<string> Tags { get; init; } = [];
    public decimal EstimatedCost { get; init; }
    public double DurationHours { get; init; }
    public double Latitude { get; init; }
    public double Longitude { get; init; }
    public bool Indoor { get; init; }
    public string Source { get; init; } = "api";
    public double Score { get; init; }
    public string WhyRecommended { get; init; } = "";
}

public sealed record RouteInfo(int DurationMinutes, double DistanceKm);

public sealed record StopResult
{
    public string Id { get; init; } = "";
    public string Name { get; init; } = "";
    public string Category { get; init; } = "";
    public List<string> Tags { get; init; } = [];
    public decimal EstimatedCost { get; init; }
    public double DurationHours { get; init; }
    public double Latitude { get; init; }
    public double Longitude { get; init; }
    public bool Indoor { get; init; }
    public string Source { get; init; } = "";
    public double Score { get; init; }
    public string WhyRecommended { get; init; } = "";
    public string StartTime { get; init; } = "";
    public string EndTime { get; init; } = "";
    public string TravelFromPrevious { get; init; } = "";
    public string WeatherTip { get; init; } = "";
}

public sealed record DayPlan
{
    public int Day { get; init; }
    public DateOnly Date { get; init; }
    public string Theme { get; init; } = "";
    public string Weather { get; init; } = "";
    public decimal BudgetTarget { get; init; }
    public decimal EstimatedSpend { get; init; }
    public List<StopResult> Stops { get; init; } = [];
}

public sealed record TripSummary(
    decimal DailyBudget,
    decimal EstimatedTotal,
    decimal RemainingBudget,
    string Confidence,
    string Pace,
    int TotalStops
);

public sealed record NormalizedPreferences(
    string Destination,
    decimal Budget,
    int Duration,
    int Travelers,
    string Pace,
    List<string> Interests,
    DateOnly StartDate
);

public sealed record TripResponse
{
    public DestinationInfo Destination { get; init; } = new("", 0, 0, "", "", "");
    public NormalizedPreferences Preferences { get; init; } = new("", 0, 1, 1, "balanced", [], DateOnly.FromDateTime(DateTime.Today));
    public TripSummary Summary { get; init; } = new(0, 0, 0, "medium", "Balanced", 0);
    public List<DayPlan> Itinerary { get; init; } = [];
    public List<string> Recommendations { get; init; } = [];
    public List<string> ApiSources { get; init; } = [];
    public List<string> Warnings { get; init; } = [];
}
