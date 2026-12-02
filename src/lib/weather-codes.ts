/** WMO weather codes as used by Open-Meteo, in words a realtor would use. */
export function describeCode(code: number | null): { text: string; icon: string } {
  if (code === null) return { text: "No data", icon: "·" };
  if (code === 0) return { text: "Clear", icon: "☀️" };
  if (code === 1) return { text: "Mostly clear", icon: "🌤️" };
  if (code === 2) return { text: "Partly cloudy", icon: "⛅" };
  if (code === 3) return { text: "Cloudy", icon: "☁️" };
  if (code === 45 || code === 48) return { text: "Fog", icon: "🌫️" };
  if (code >= 51 && code <= 55) return { text: "Drizzle", icon: "🌦️" };
  if (code === 56 || code === 57 || code === 66 || code === 67) return { text: "Freezing rain", icon: "🧊" };
  if (code >= 61 && code <= 65) return { text: "Rain", icon: "🌧️" };
  if (code >= 71 && code <= 77) return { text: "Snow", icon: "🌨️" };
  if (code >= 80 && code <= 82) return { text: "Showers", icon: "🌦️" };
  if (code === 85 || code === 86) return { text: "Snow showers", icon: "🌨️" };
  if (code >= 95) return { text: "Thunderstorms", icon: "⛈️" };
  return { text: "Mixed", icon: "☁️" };
}

export const isThunder = (c: number) => c >= 95;
export const isFreezing = (c: number) => c === 56 || c === 57 || c === 66 || c === 67;
export const isSnowy = (c: number) => (c >= 71 && c <= 77) || c === 85 || c === 86;
export const isFog = (c: number) => c === 45 || c === 48;
