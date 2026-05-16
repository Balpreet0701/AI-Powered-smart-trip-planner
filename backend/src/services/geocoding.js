import { fetchJson, toQuery } from "../utils/http.js";

export async function geocodeDestination(destination) {
  try {
    const query = toQuery({
      q: destination,
      format: "json",
      limit: 1,
      addressdetails: 1
    });

    const results = await fetchJson(`https://nominatim.openstreetmap.org/search?${query}`, {
      timeout: 8000
    });

    if (!Array.isArray(results) || results.length === 0) {
      return fallbackDestination(destination);
    }

    const item = results[0];
    return {
      name: item.display_name?.split(",").slice(0, 3).join(", ") || destination,
      latitude: Number(item.lat),
      longitude: Number(item.lon),
      country: item.address?.country || "",
      state: item.address?.state || item.address?.region || "",
      source: "nominatim"
    };
  } catch (_error) {
    return fallbackDestination(destination);
  }
}

function fallbackDestination(destination) {
  const normalized = destination.toLowerCase().trim();
  const known = {
    jaipur: [26.9124, 75.7873, "India"],
    goa: [15.2993, 74.124, "India"],
    delhi: [28.6139, 77.209, "India"],
    mumbai: [19.076, 72.8777, "India"],
    bangalore: [12.9716, 77.5946, "India"],
    hyderabad: [17.385, 78.4867, "India"],
    paris: [48.8566, 2.3522, "France"],
    london: [51.5072, -0.1276, "United Kingdom"],
    tokyo: [35.6762, 139.6503, "Japan"],
    singapore: [1.3521, 103.8198, "Singapore"],
    dubai: [25.2048, 55.2708, "United Arab Emirates"],
    "new york": [40.7128, -74.006, "United States"]
  };
  const [latitude, longitude, country] = known[normalized] || [20.5937, 78.9629, ""];

  return {
    name: titleCase(destination),
    latitude,
    longitude,
    country,
    state: "",
    source: "fallback"
  };
}

function titleCase(value) {
  return value
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}
