import { fetchJson } from "../utils/http.js";

export async function getRouteMatrix(stops) {
  if (!Array.isArray(stops) || stops.length < 2) {
    return {};
  }

  const matrix = {};

  for (let index = 0; index < stops.length - 1; index += 1) {
    const from = stops[index];
    const to = stops[index + 1];
    const key = `${from.id}->${to.id}`;

    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=false`;
      const data = await fetchJson(url, { timeout: 6000 });
      const route = data.routes?.[0];
      matrix[key] = {
        durationMinutes: Math.round((route?.duration || estimateMinutes(from, to) * 60) / 60),
        distanceKm: Number(((route?.distance || 0) / 1000).toFixed(1))
      };
    } catch (_error) {
      matrix[key] = {
        durationMinutes: estimateMinutes(from, to),
        distanceKm: Number(distanceKm(from, to).toFixed(1))
      };
    }
  }

  return matrix;
}

function estimateMinutes(from, to) {
  return Math.max(8, Math.round(distanceKm(from, to) * 4.5 + 8));
}

function distanceKm(from, to) {
  const earthRadius = 6371;
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}
