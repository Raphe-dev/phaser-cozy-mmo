/**
 * Shared client atmosphere snapshot (clock + weather + wind).
 * Updated by DayNightSystem; readable by HUD, LocalPlayer, etc.
 */
import {
  DAY_MS,
  timeOfDayFromNow,
  dayFromNow,
  formatClockLabel,
  WEATHER_ICON,
  WEATHER_LABEL,
  WEATHER_MOVE_MOD,
  rollWeatherForDay,
  windForDay,
} from '@shared/constants/weather.js';

/** @type {{ timeOfDay: number, day: number, weather: string, wind: number, label: string }} */
export const atmosphere = {
  timeOfDay: timeOfDayFromNow(),
  day: dayFromNow(),
  weather: 'sunny',
  wind: 0,
  label: formatClockLabel(timeOfDayFromNow(), 'sunny'),
};

/**
 * Refresh clock fields from wall clock (keeps minutes ticking without server).
 * Weather/wind only change when server (or seeded day roll) says so.
 */
export function tickClockFromWall() {
  const now = Date.now();
  atmosphere.timeOfDay = timeOfDayFromNow(now);
  const day = dayFromNow(now);
  // If day rolled locally before server message, seed weather so HUD stays coherent.
  if (day !== atmosphere.day) {
    atmosphere.day = day;
    atmosphere.weather = rollWeatherForDay(day);
    atmosphere.wind = windForDay(day, atmosphere.weather);
  }
  atmosphere.label = formatClockLabel(atmosphere.timeOfDay, atmosphere.weather);
  return atmosphere;
}

/** Apply authoritative server payload (weather / wind / day). */
export function applyServerAtmosphere(payload = {}) {
  if (Number.isFinite(Number(payload.day))) {
    atmosphere.day = Math.floor(Number(payload.day));
  }
  if (payload.weather) atmosphere.weather = String(payload.weather);
  if (Number.isFinite(Number(payload.wind))) atmosphere.wind = Number(payload.wind);
  // Always prefer wall clock for smooth minutes.
  atmosphere.timeOfDay = timeOfDayFromNow();
  atmosphere.label = formatClockLabel(atmosphere.timeOfDay, atmosphere.weather);
  return atmosphere;
}

export function moveSpeedMultiplier() {
  return WEATHER_MOVE_MOD[atmosphere.weather] ?? 1;
}

export function weatherIcon() {
  return WEATHER_ICON[atmosphere.weather] ?? '☀️';
}

export function weatherLabel() {
  return WEATHER_LABEL[atmosphere.weather] ?? atmosphere.weather;
}

export { DAY_MS };
