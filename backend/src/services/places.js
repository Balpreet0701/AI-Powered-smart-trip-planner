import { fallbackPlaces } from "../data/fallbackPlaces.js";
import { fetchJson } from "../utils/http.js";

const INTEREST_TO_OSM = {
  culture: ['node["tourism"~"museum|gallery|attraction"]', 'node["historic"]'],
  history: ['node["historic"]', 'node["tourism"="museum"]'],
  nature: ['node["leisure"="park"]', 'node["natural"]', 'node["tourism"="viewpoint"]'],
  food: ['node["amenity"~"restaurant|cafe|food_court"]'],
  shopping: ['node["shop"]', 'node["amenity"="marketplace"]'],
  adventure: ['node["sport"]', 'node["tourism"="theme_park"]'],
  relaxation: ['node["leisure"~"park|garden"]', 'node["tourism"="spa"]'],
  nightlife: ['node["amenity"~"bar|pub|biergarten"]']
};

export async function getNearbyPlaces({ latitude, longitude, interests }) {
  try {
    const query = buildOverpassQuery(latitude, longitude, interests);
    const data = await fetchJson("https://overpass-api.de/api/interpreter", {
      method: "POST",
      timeout: 12000,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8"
      },
      body: `data=${encodeURIComponent(query)}`
    });

    const places = normalizeOverpassPlaces(data.elements || [], interests);
    if (places.length >= 6) {
      return places.slice(0, 24);
    }
  } catch (_error) {
    // Public Overpass servers can be busy. The planner falls back gracefully.
  }

  return buildFallbackPlaces(latitude, longitude, interests);
}

function buildOverpassQuery(latitude, longitude, interests = []) {
  const selected = interests.length ? interests : ["culture", "food", "nature", "shopping"];
  const clauses = selected
    .flatMap((interest) => INTEREST_TO_OSM[interest] || [])
    .slice(0, 10)
    .map((selector) => `${selector}(around:6500,${latitude},${longitude});`)
    .join("\n");

  return `
    [out:json][timeout:10];
    (
      ${clauses}
    );
    out center 40;
  `;
}

function normalizeOverpassPlaces(elements, interests) {
  const seen = new Set();

  return elements
    .map((element) => {
      const tags = element.tags || {};
      const name = tags.name || tags["name:en"];
      const latitude = element.lat || element.center?.lat;
      const longitude = element.lon || element.center?.lon;

      if (!name || !latitude || !longitude || seen.has(name.toLowerCase())) {
        return null;
      }

      seen.add(name.toLowerCase());
      const category = inferCategory(tags);
      const placeTags = Array.from(new Set([category, ...interestsForCategory(category), ...interests]));

      return {
        id: String(element.id),
        name,
        category,
        tags: placeTags,
        estimatedCost: estimateCost(category),
        durationHours: estimateDuration(category),
        latitude: Number(latitude),
        longitude: Number(longitude),
        indoor: isIndoor(category),
        source: "overpass"
      };
    })
    .filter(Boolean)
    .sort((a, b) => interestScore(b, interests) - interestScore(a, interests));
}

function buildFallbackPlaces(latitude, longitude, interests) {
  return fallbackPlaces.map((place, index) => ({
    id: `fallback-${index}`,
    ...place,
    latitude: Number(latitude) + place.latitudeOffset,
    longitude: Number(longitude) + place.longitudeOffset,
    source: "fallback"
  })).sort((a, b) => interestScore(b, interests) - interestScore(a, interests));
}

function inferCategory(tags) {
  if (tags.amenity === "restaurant" || tags.amenity === "cafe" || tags.amenity === "food_court") return "food";
  if (tags.shop || tags.amenity === "marketplace") return "shopping";
  if (tags.leisure === "park" || tags.leisure === "garden" || tags.natural || tags.tourism === "viewpoint") return "nature";
  if (tags.historic) return "history";
  if (tags.tourism === "museum" || tags.tourism === "gallery") return "culture";
  if (tags.amenity === "bar" || tags.amenity === "pub") return "nightlife";
  if (tags.sport || tags.tourism === "theme_park") return "adventure";
  return "attraction";
}

function interestsForCategory(category) {
  const map = {
    food: ["food"],
    shopping: ["shopping"],
    nature: ["nature", "relaxation"],
    history: ["history", "culture"],
    culture: ["culture", "history"],
    nightlife: ["nightlife", "food"],
    adventure: ["adventure"],
    attraction: ["culture"]
  };
  return map[category] || ["culture"];
}

function estimateCost(category) {
  const costs = {
    food: 1400,
    shopping: 1800,
    nature: 700,
    history: 900,
    culture: 1000,
    nightlife: 1800,
    adventure: 2600,
    attraction: 1100
  };
  return costs[category] || 1000;
}

function estimateDuration(category) {
  const durations = {
    food: 1.75,
    shopping: 2,
    nature: 2,
    history: 2.25,
    culture: 2.25,
    nightlife: 2,
    adventure: 3,
    attraction: 2
  };
  return durations[category] || 2;
}

function isIndoor(category) {
  return ["food", "shopping", "culture", "nightlife"].includes(category);
}

function interestScore(place, interests = []) {
  const selected = new Set(interests);
  return place.tags.reduce((score, tag) => score + (selected.has(tag) ? 4 : 1), 0);
}
