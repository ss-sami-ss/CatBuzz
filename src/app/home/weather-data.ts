export type Place = { name: string; latitude: number; longitude: number };
export const cities: (Place & { aliases: string[] })[] = [
  { name: "تهران", aliases: ["tehran", "teheran"], latitude: 35.69, longitude: 51.39 },
  { name: "مشهد", aliases: ["mashhad", "mashad"], latitude: 36.3, longitude: 59.6 },
  { name: "اصفهان", aliases: ["isfahan", "esfahan"], latitude: 32.65, longitude: 51.67 },
  { name: "شیراز", aliases: ["shiraz"], latitude: 29.59, longitude: 52.58 },
  { name: "تبریز", aliases: ["tabriz"], latitude: 38.08, longitude: 46.29 },
  { name: "کرج", aliases: ["karaj"], latitude: 35.84, longitude: 50.97 },
  { name: "رشت", aliases: ["rasht"], latitude: 37.28, longitude: 49.58 },
  { name: "اهواز", aliases: ["ahvaz", "ahwaz"], latitude: 31.32, longitude: 48.67 },
];

export function normalizeCity(value: string) {
  return value.trim().toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک");
}
export type Weather = { place: string; temperature: number; icon: string; description: string; intensity: number };

export async function findPlaces(name: string): Promise<Place[]> {
  const endpoint = new URL("https://geocoding-api.open-meteo.com/v1/search");
  endpoint.search = new URLSearchParams({ name, count: "5", language: "fa" }).toString();
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Place search unavailable");
  const { results } = await response.json() as { results?: Place[] };
  return (results ?? []).filter(({ name, latitude, longitude }) =>
    /\p{Script=Arabic}/u.test(name) && Number.isFinite(latitude) && Number.isFinite(longitude));
}

// Multiple mounted views may ask for the same forecast. Only share pending
// requests, so a later manual refresh always gets a fresh observation.
const pending = new Map<string, Promise<Omit<Weather, "place">>>();

export async function loadWeather(place: Place): Promise<Weather> {
  const endpoint = new URL("https://api.open-meteo.com/v1/forecast");
  endpoint.search = new URLSearchParams({ latitude: place.latitude.toFixed(2), longitude: place.longitude.toFixed(2),
    current: "temperature_2m,weather_code,is_day,precipitation" }).toString();
  const key = endpoint.href;
  let request = pending.get(key);
  if (!request) {
    request = fetchForecast(endpoint).finally(() => pending.delete(key));
    pending.set(key, request);
  }
  return { ...await request, place: place.name };
}

async function fetchForecast(endpoint: URL): Promise<Omit<Weather, "place">> {
  const signal = AbortSignal.timeout(8000);
  let response = await fetch(endpoint, { signal });
  if (response.status === 503) {
    const retry = response.headers.get("Retry-After");
    const delay = retry === null ? 1000 : /^\d+$/.test(retry)
      ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
    if (delay <= 3000) {
      await new Promise(resolve => setTimeout(resolve, Math.max(500, delay)));
      response = await fetch(endpoint, { signal });
    }
  }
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
  return { intensity, temperature: Math.round(current.temperature_2m), icon, description };
}
