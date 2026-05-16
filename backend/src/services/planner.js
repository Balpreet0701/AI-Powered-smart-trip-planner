import { geocodeDestination } from "./geocoding.js";
import { getNearbyPlaces } from "./places.js";
import { getRouteMatrix } from "./routing.js";
import { getWeatherForecast } from "./weather.js";

const PACE_CONFIG = {
  relaxed: { stopsPerDay: 3, dailyHours: 6, label: "Relaxed" },
  balanced: { stopsPerDay: 4, dailyHours: 8, label: "Balanced" },
  packed: { stopsPerDay: 5, dailyHours: 10, label: "Packed" }
};

export async function generateTripPlan(input) {
  const preferences = normalizeInput(input);
  const destination = await geocodeDestination(preferences.destination);

  const [weather, places] = await Promise.allSettled([
    getWeatherForecast(destination.latitude, destination.longitude, preferences.startDate, preferences.duration),
    getNearbyPlaces({
      latitude: destination.latitude,
      longitude: destination.longitude,
      interests: preferences.interests
    })
  ]);

  const weatherRows = weather.status === "fulfilled" ? weather.value : fallbackWeather(preferences);
  const placeRows = places.status === "fulfilled" ? places.value : [];

  const rankedPlaces = rankPlaces(placeRows, preferences, weatherRows);
  const itinerary = await buildItinerary({
    destination,
    preferences,
    weather: weatherRows,
    places: rankedPlaces
  });

  const estimatedTotal = itinerary.reduce((sum, day) => {
    return sum + day.stops.reduce((stopSum, stop) => stopSum + stop.estimatedCost, 0);
  }, 0);

  const warnings = [];
  if (destination.source === "fallback") {
    warnings.push("Destination coordinates are using local fallback data because geocoding was unavailable.");
  }
  if (placeRows.some((place) => place.source === "fallback")) {
    warnings.push("Places are using fallback demo data because the public places API was unavailable or returned limited results.");
  }
  if (weather.status !== "fulfilled") {
    warnings.push("Weather is using fallback estimates because the weather API was unavailable.");
  }
  if (estimatedTotal > preferences.budget) {
    warnings.push("The optimized plan is slightly above budget. Try reducing pace or increasing budget.");
  }

  return {
    destination,
    preferences,
    summary: {
      dailyBudget: Math.round(preferences.budget / preferences.duration),
      estimatedTotal,
      remainingBudget: Math.round(preferences.budget - estimatedTotal),
      confidence: warnings.length ? "medium" : "high",
      pace: PACE_CONFIG[preferences.pace].label,
      totalStops: itinerary.reduce((count, day) => count + day.stops.length, 0)
    },
    itinerary,
    recommendations: buildRecommendations(preferences, weatherRows, estimatedTotal),
    apiSources: [
      "OpenStreetMap Nominatim",
      "OpenStreetMap Overpass",
      "Open-Meteo",
      "OSRM"
    ],
    warnings
  };
}

function normalizeInput(input = {}) {
  const destination = String(input.destination || "").trim();
  const budget = Number(input.budget);
  const duration = Number(input.duration);
  const travelers = Number(input.travelers || 1);
  const pace = PACE_CONFIG[input.pace] ? input.pace : "balanced";
  const interests = Array.isArray(input.interests) ? input.interests.filter(Boolean) : [];

  if (!destination) {
    const error = new Error("Destination is required.");
    error.statusCode = 400;
    throw error;
  }

  if (!Number.isFinite(budget) || budget < 1000) {
    const error = new Error("Budget should be at least 1000.");
    error.statusCode = 400;
    throw error;
  }

  if (!Number.isInteger(duration) || duration < 1 || duration > 10) {
    const error = new Error("Duration should be between 1 and 10 days.");
    error.statusCode = 400;
    throw error;
  }

  return {
    destination,
    budget,
    duration,
    travelers: Number.isFinite(travelers) && travelers > 0 ? travelers : 1,
    pace,
    interests: interests.length ? interests : ["culture", "food", "nature"],
    startDate: input.startDate || new Date().toISOString().slice(0, 10)
  };
}

function rankPlaces(places, preferences, weather) {
  const dailyBudget = preferences.budget / preferences.duration;

  return places
    .map((place) => {
      const interestScore = place.tags.reduce((score, tag) => {
        return score + (preferences.interests.includes(tag) ? 8 : 1);
      }, 0);
      const costFitScore = Math.max(0, 8 - Math.abs(place.estimatedCost - dailyBudget * 0.22) / 500);
      const weatherScore = weatherSuitability(place, weather);
      const score = interestScore + costFitScore + weatherScore;

      return {
        ...place,
        score: Number(score.toFixed(2)),
        whyRecommended: createReason(place, preferences, weatherScore)
      };
    })
    .sort((a, b) => b.score - a.score);
}

async function buildItinerary({ destination, preferences, weather, places }) {
  const pace = PACE_CONFIG[preferences.pace];
  const used = new Set();
  const itinerary = [];

  for (let dayIndex = 0; dayIndex < preferences.duration; dayIndex += 1) {
    const dayBudget = preferences.budget / preferences.duration;
    const dayWeather = weather[dayIndex] || weather[weather.length - 1];
    const candidates = places
      .filter((place) => !used.has(place.id))
      .filter((place) => place.estimatedCost <= dayBudget * 0.55 || dayBudget > 6000)
      .slice(0, 14);

    const selected = selectEfficientStops(destination, candidates, {
      maxStops: pace.stopsPerDay,
      maxHours: pace.dailyHours,
      weather: dayWeather
    });

    selected.forEach((place) => used.add(place.id));

    const stopsWithTiming = await addTimingAndRoute(selected, dayWeather, dayIndex);

    itinerary.push({
      day: dayIndex + 1,
      date: dayWeather.date,
      theme: buildDayTheme(stopsWithTiming, preferences.interests),
      weather: `${dayWeather.condition}, ${dayWeather.minTemp}-${dayWeather.maxTemp}C, ${dayWeather.rainChance}% rain chance`,
      budgetTarget: Math.round(dayBudget),
      estimatedSpend: stopsWithTiming.reduce((sum, stop) => sum + stop.estimatedCost, 0),
      stops: stopsWithTiming
    });
  }

  return itinerary;
}

function selectEfficientStops(destination, candidates, options) {
  const selected = [];
  let current = {
    id: "hotel",
    latitude: destination.latitude,
    longitude: destination.longitude
  };
  let hours = 0;

  while (selected.length < options.maxStops && candidates.length > 0) {
    candidates.sort((a, b) => {
      const aDistance = approximateDistance(current, a);
      const bDistance = approximateDistance(current, b);
      const aWeather = stopWeatherBonus(a, options.weather);
      const bWeather = stopWeatherBonus(b, options.weather);
      return b.score + bWeather - bDistance * 0.8 - (a.score + aWeather - aDistance * 0.8);
    });

    const nextIndex = candidates.findIndex((place) => hours + place.durationHours <= options.maxHours);
    if (nextIndex === -1) break;

    const [next] = candidates.splice(nextIndex, 1);
    selected.push(next);
    current = next;
    hours += next.durationHours + 0.6;
  }

  return selected;
}

async function addTimingAndRoute(stops, weather, dayIndex) {
  const matrix = await getRouteMatrix(stops);
  let minutes = dayIndex === 0 ? 10 * 60 : 9 * 60 + 30;

  return stops.map((stop, index) => {
    const previous = stops[index - 1];
    const route = previous ? matrix[`${previous.id}->${stop.id}`] : { durationMinutes: 15, distanceKm: 0 };
    if (previous) minutes += route.durationMinutes;

    const start = formatTime(minutes);
    minutes += Math.round(stop.durationHours * 60);
    const end = formatTime(minutes);

    return {
      ...stop,
      startTime: start,
      endTime: end,
      travelFromPrevious: index === 0 ? "Start from stay location" : `${route.durationMinutes} min, ${route.distanceKm} km`,
      weatherTip: weather.rainChance > 55 && !stop.indoor ? "Carry rain protection or swap with an indoor stop." : "Good fit for the forecast."
    };
  });
}

function fallbackWeather(preferences) {
  return Array.from({ length: preferences.duration }, (_, index) => ({
    date: addDays(preferences.startDate, index),
    condition: "Pleasant",
    maxTemp: 29,
    minTemp: 20,
    rainChance: 25
  }));
}

function addDays(startDate, offset) {
  const date = new Date(`${startDate}T12:00:00`);
  date.setDate(date.getDate() + offset);
  return date.toISOString().slice(0, 10);
}

function weatherSuitability(place, weather) {
  const rainyDays = weather.filter((day) => day.rainChance > 55).length;
  if (rainyDays === 0) return 4;
  return place.indoor ? 6 : -2;
}

function stopWeatherBonus(place, weather) {
  if (!weather) return 0;
  if (weather.rainChance > 55 && place.indoor) return 4;
  if (weather.rainChance > 55 && !place.indoor) return -5;
  if (weather.maxTemp > 34 && place.indoor) return 3;
  return 1;
}

function createReason(place, preferences, weatherScore) {
  const matching = place.tags.filter((tag) => preferences.interests.includes(tag));
  const interestText = matching.length ? `matches ${matching.slice(0, 2).join(" and ")}` : "adds variety to the route";
  const weatherText = weatherScore > 4 ? " and works well for the forecast" : "";
  return `Recommended because it ${interestText}${weatherText}.`;
}

function buildDayTheme(stops, interests) {
  const categories = stops.map((stop) => stop.category);
  if (categories.includes("food") && categories.includes("culture")) return "Culture, food and local experiences";
  if (categories.includes("nature")) return "Scenic and relaxed exploration";
  if (categories.includes("shopping")) return "Markets, food and city highlights";
  if (interests.includes("adventure")) return "Active exploration";
  return "Top city highlights";
}

function buildRecommendations(preferences, weather, estimatedTotal) {
  const notes = [];
  const rainy = weather.some((day) => day.rainChance > 55);
  const hot = weather.some((day) => day.maxTemp > 34);

  if (rainy) notes.push("Keep indoor attractions flexible because rain is likely during the trip.");
  if (hot) notes.push("Plan outdoor sightseeing early morning and keep afternoons for museums, food, or markets.");
  if (estimatedTotal < preferences.budget * 0.8) notes.push("You have buffer budget for premium dining, guided tours, or local transport upgrades.");
  if (preferences.pace === "packed") notes.push("Packed pace gives more coverage, but keep buffer time for traffic and queues.");
  if (preferences.pace === "relaxed") notes.push("Relaxed pace leaves space for cafes, photos, and spontaneous local discoveries.");

  return notes;
}

function approximateDistance(from, to) {
  const dLat = to.latitude - from.latitude;
  const dLon = to.longitude - from.longitude;
  return Math.sqrt(dLat * dLat + dLon * dLon) * 111;
}

function formatTime(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 || 12;
  return `${hour12}:${String(mins).padStart(2, "0")} ${suffix}`;
}
