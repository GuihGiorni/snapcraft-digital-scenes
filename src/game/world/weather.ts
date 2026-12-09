export const WEATHERS = ["limpo", "chuva", "neblina", "tempestade"] as const;
export type Weather = (typeof WEATHERS)[number];
export const WEATHER_LABELS: Record<Weather, string> = { limpo: "Tempo limpo", chuva: "Chuva", neblina: "Neblina", tempestade: "Tempestade" };

/** Picks the next weather from a 0..1 roll: clear 45%, rain 25%, fog 18%, storm 12%. */
export function rollWeather(r: number): Weather {
  if (r < 0.45) return "limpo";
  if (r < 0.7) return "chuva";
  if (r < 0.88) return "neblina";
  return "tempestade";
}

export interface WeatherLook { rainPerSecond: number; fogAlpha: number; extraDark: number; lightning: boolean }
export function weatherLook(w: Weather): WeatherLook {
  switch (w) {
    case "chuva": return { rainPerSecond: 70, fogAlpha: 0.08, extraDark: 0.12, lightning: false };
    case "neblina": return { rainPerSecond: 0, fogAlpha: 0.55, extraDark: 0.05, lightning: false };
    case "tempestade": return { rainPerSecond: 180, fogAlpha: 0.15, extraDark: 0.28, lightning: true };
    default: return { rainPerSecond: 0, fogAlpha: 0, extraDark: 0, lightning: false };
  }
}
