/**
 * Weather client for the Story Weather sticker.
 *
 * Uses the OpenWeather Current Weather API:
 *   https://api.openweathermap.org/data/2.5/weather?q=Naples&units=metric&appid=KEY
 *
 * The key comes from EXPO_PUBLIC_OPENWEATHER_API_KEY and is never written in
 * code. Without the key every call rejects with `configured: false`, so the
 * screen can show "Weather is unavailable right now." and never invent data.
 * No fake or cached weather is returned.
 */
export type WeatherCondition = 'sunny' | 'cloudy' | 'rainy';

export type WeatherResult = {
  city: string;
  country: string;
  temp: number;
  condition: WeatherCondition;
  /** Raw OpenWeather "main" group, e.g. Clear / Clouds / Rain. */
  main: string;
};

const CLIENT_KEY = (process.env.EXPO_PUBLIC_OPENWEATHER_API_KEY ?? '').trim();
const BASE = 'https://api.openweathermap.org/data/2.5/weather';

export class WeatherError extends Error {
  configured: boolean;
  constructor(message: string, configured = true) {
    super(message);
    this.name = 'WeatherError';
    this.configured = configured;
  }
}

export function isWeatherConfigured(): boolean {
  return CLIENT_KEY.length > 0;
}

export function conditionFromMain(main: string): WeatherCondition {
  const value = main.toLowerCase();
  if (value.includes('rain') || value.includes('drizzle') || value.includes('thunder') || value.includes('storm')) {
    return 'rainy';
  }
  if (value.includes('cloud') || value.includes('mist') || value.includes('fog') || value.includes('haze') || value.includes('snow')) {
    return 'cloudy';
  }
  return 'sunny';
}

type OpenWeatherResponse = {
  name?: string;
  sys?: { country?: string };
  main?: { temp?: number };
  weather?: { main?: string }[];
};

/**
 * Fetch current weather for a city name (e.g. "Naples" or "Naples, IT").
 */
export async function fetchWeatherByCity(city: string): Promise<WeatherResult> {
  const query = city.trim();
  if (!query) throw new WeatherError('Enter a city name.');
  if (!CLIENT_KEY) {
    throw new WeatherError('Weather is unavailable right now.', false);
  }
  let response: Response;
  try {
    const params = new URLSearchParams({
      q: query,
      units: 'metric',
      appid: CLIENT_KEY,
    });
    response = await fetch(`${BASE}?${params.toString()}`);
  } catch {
    throw new WeatherError('Could not reach the weather service.');
  }
  if (response.status === 404) throw new WeatherError('City not found.');
  if (!response.ok) throw new WeatherError('Weather is unavailable right now.');
  const data = (await response.json()) as OpenWeatherResponse;
  const tempRaw = data.main?.temp;
  if (typeof tempRaw !== 'number' || !Number.isFinite(tempRaw)) {
    throw new WeatherError('Weather data is not valid.');
  }
  const main = data.weather?.[0]?.main ?? 'Clear';
  return {
    city: data.name?.trim() || query,
    country: data.sys?.country ?? '',
    temp: Math.round(tempRaw),
    condition: conditionFromMain(main),
    main,
  };
}
