import { afterEach, expect, it, vi } from "vitest";
import { cities, loadWeather } from "@/app/home/weather-data";

const tehran = cities[0]!;
const forecast = () => Response.json({ current: { temperature_2m: 2, weather_code: 71, precipitation: 1, interval: 900 } });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("shares an in-flight forecast and one recovery attempt across Tehran views", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(forecast());
  vi.stubGlobal("fetch", fetch);
  const result = Promise.all([loadWeather(tehran), loadWeather({ ...tehran, name: "محله" })]);
  await vi.advanceTimersByTimeAsync(999);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(await result).toMatchObject([{ place: "تهران", description: "برفی" }, { place: "محله", temperature: 2 }]);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("limits retries and clears failed requests so a later refresh works", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  await expect(loadWeather(tehran)).rejects.toThrow("Forecast unavailable");
  expect(fetch).toHaveBeenCalledTimes(2);
  fetch.mockResolvedValueOnce(forecast());
  expect((await loadWeather(tehran)).temperature).toBe(2);
});

it("respects a longer Retry-After and keeps different locations independent", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, {status: 503, headers: {"Retry-After": "60"}}))
    .mockResolvedValueOnce(forecast());
  vi.stubGlobal("fetch", fetch);
  const results = await Promise.allSettled([loadWeather(tehran), loadWeather(cities[1]!)]);
  expect(results.map(r=>r.status)).toEqual(["rejected", "fulfilled"]);
  expect(fetch).toHaveBeenCalledTimes(2);
});
