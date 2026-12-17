/** Small display helpers. Times are shown in IST, as on the website. */
import type { LiveForecastPoint } from "@aura/types/live";

export function timeAgo(iso: string | null, now: Date): string {
  if (!iso) return "never";
  const min = (now.getTime() - Date.parse(iso)) / 60_000;
  if (min < 1) return "just now";
  if (min < 60) return `${Math.round(min)} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return `${Math.round(min / 1440)} d ago`;
}

const IST = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" });
const IST_HOUR = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" });

export function istTime(iso: string): string {
  return IST.format(new Date(iso));
}

/** The next 24 hourly forecast values (from the current hour), labelled by IST hour. */
export function forecastBars(forecast: readonly LiveForecastPoint[], now: Date): { hour: string; aqi: number }[] {
  const from = now.getTime() - 30 * 60_000;
  return forecast
    .filter((p) => Date.parse(p.time) >= from)
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(0, 24)
    .map((p) => ({ hour: IST_HOUR.format(new Date(p.time)), aqi: Math.round(p.aqi) }));
}
