import { fetchJson, toQuery } from "../utils/http.js";

export async function getWeatherForecast(latitude, longitude, startDate, duration) {
  const forecastDays = Math.min(Math.max(Number(duration) || 1, 1), 14);
  const query = toQuery({
    latitude,
    longitude,
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    hourly: "temperature_2m,precipitation_probability",
    forecast_days: forecastDays,
    timezone: "auto"
  });

  const data = await fetchJson(`https://api.open-meteo.com/v1/forecast?${query}`, {
    timeout: 8000
  });

  const daily = data.daily || {};
  const rows = (daily.time || []).slice(0, forecastDays).map((date, index) => ({
    date,
    condition: weatherCodeToText(daily.weather_code?.[index]),
    maxTemp: Math.round(daily.temperature_2m_max?.[index] || 0),
    minTemp: Math.round(daily.temperature_2m_min?.[index] || 0),
    rainChance: Math.round(daily.precipitation_probability_max?.[index] || 0)
  }));

  return alignWeatherToTrip(rows, startDate, forecastDays);
}

function alignWeatherToTrip(forecast, startDate, duration) {
  if (!forecast.length) {
    return Array.from({ length: duration }, (_, index) => ({
      date: addDays(startDate, index),
      condition: "Pleasant",
      maxTemp: 28,
      minTemp: 20,
      rainChance: 20
    }));
  }

  return Array.from({ length: duration }, (_, index) => ({
    ...forecast[Math.min(index, forecast.length - 1)],
    date: addDays(startDate, index)
  }));
}

function addDays(startDate, offset) {
  const base = startDate ? new Date(`${startDate}T12:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) {
    base.setTime(Date.now());
  }
  base.setDate(base.getDate() + offset);
  return base.toISOString().slice(0, 10);
}

function weatherCodeToText(code) {
  if ([0].includes(code)) return "Clear sky";
  if ([1, 2, 3].includes(code)) return "Partly cloudy";
  if ([45, 48].includes(code)) return "Foggy";
  if ([51, 53, 55, 56, 57].includes(code)) return "Light drizzle";
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "Rain likely";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "Snowy";
  if ([95, 96, 99].includes(code)) return "Thunderstorms";
  return "Pleasant";
}
