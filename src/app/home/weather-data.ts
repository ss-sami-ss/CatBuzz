export type Place = { name: string; latitude: number; longitude: number };
export const cities: Place[] = [
  { name: "تهران", latitude: 35.69, longitude: 51.39 }, { name: "مشهد", latitude: 36.3, longitude: 59.6 },
  { name: "اصفهان", latitude: 32.65, longitude: 51.67 }, { name: "شیراز", latitude: 29.59, longitude: 52.58 },
  { name: "تبریز", latitude: 38.08, longitude: 46.29 }, { name: "کرج", latitude: 35.84, longitude: 50.97 },
  { name: "رشت", latitude: 37.28, longitude: 49.58 }, { name: "اهواز", latitude: 31.32, longitude: 48.67 },
];
export type Weather = { place: string; temperature: number; icon: string; description: string; intensity: number };

export async function findPlaces(name: string): Promise<Place[]> {
  const endpoint = new URL("https://geocoding-api.open-meteo.com/v1/search");
  endpoint.search = new URLSearchParams({ name, count: "5", language: "fa" }).toString();
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Place search unavailable");
  const { results } = await response.json() as { results?: (Place & { admin1?: string; country?: string })[] };
  return (results ?? []).filter((row) => Number.isFinite(row.latitude) && Number.isFinite(row.longitude))
    .map((row) => ({ ...row, name: [...new Set([row.name, row.admin1, row.country].filter(Boolean))].join("، ") }));
}

export async function loadWeather(place: Place): Promise<Weather> {
  const endpoint = new URL("https://api.open-meteo.com/v1/forecast");
  endpoint.search = new URLSearchParams({ latitude: place.latitude.toFixed(2), longitude: place.longitude.toFixed(2),
    current: "temperature_2m,weather_code,is_day,precipitation" }).toString();
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Forecast unavailable");
  const { current } = await response.json();
  if (!Number.isFinite(current?.temperature_2m) || !Number.isInteger(current?.weather_code)) throw new Error("Invalid forecast");
  const code = current.weather_code as number;
  const [icon, description] = code >= 95 ? ["⛈️", "رعدوبرق"] : (code >= 71 && code <= 77) || [85, 86].includes(code) ? ["❄️", "برفی"]
    : code >= 51 ? ["🌧️", "بارانی"] : code >= 45 ? ["🌫️", "مه‌آلود"] : code >= 2 ? ["☁️", "ابری"]
      : !current.is_day ? ["🌙", "صاف"] : code === 1 ? ["🌤️", "عمدتاً صاف"] : ["☀️", "صاف"];
  const rate = current.interval > 0 && Number.isFinite(current.precipitation)
    ? current.precipitation * 3600 / current.interval : undefined;
  const intensity = rate === undefined ? .45 : Math.min(1, Math.sqrt(Math.max(0, rate) / 8));
  return { intensity, place: place.name, temperature: Math.round(current.temperature_2m), icon, description };
}
