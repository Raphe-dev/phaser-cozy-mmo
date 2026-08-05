/**
 * Global weather defs — shared by server rolls and client presentation.
 * Weather is stable for one in-game day (1 real hour).
 */

/** @typedef {'sunny' | 'cloudy' | 'rain' | 'storm'} WeatherId */

export const WEATHER_IDS = /** @type {const} */ (['sunny', 'cloudy', 'rain', 'storm']);

/**
 * Weighted daily roll table. Snow deferred until seasons (Phase 20).
 * @type {{ id: WeatherId, weight: number }[]}
 */
export const WEATHER_TABLE = [
  { id: 'sunny',  weight: 42 },
  { id: 'cloudy', weight: 28 },
  { id: 'rain',   weight: 20 },
  { id: 'storm',  weight: 10 },
];

/** HUD / toast icons. */
export const WEATHER_ICON = {
  sunny:  '☀️',
  cloudy: '⛅',
  rain:   '🌧️',
  storm:  '⛈️',
};

/** Short labels for tooltips. */
export const WEATHER_LABEL = {
  sunny:  'Sunny',
  cloudy: 'Cloudy',
  rain:   'Rain',
  storm:  'Storm',
};

/**
 * Crop growth rate multiplier (applied in FarmManager.tick).
 * >1 faster, <1 slower.
 */
export const WEATHER_GROWTH_MOD = {
  sunny:  1.2,
  cloudy: 1.0,
  rain:   1.0,
  storm:  0.55,
};

/** Client movement multiplier while weather is active. */
export const WEATHER_MOVE_MOD = {
  sunny:  1.0,
  cloudy: 1.0,
  rain:   0.92,
  storm:  0.85,
};

/**
 * Base wind magnitude 0–1 (direction is signed on the server each day).
 * Rain/storm drift rain particles; clouds always drift with wind.
 */
export const WEATHER_WIND = {
  sunny:  0.15,
  cloudy: 0.35,
  rain:   0.55,
  storm:  0.95,
};

export const DAY_MS = 3_600_000;

/** Whether rain/storm should auto-water farm tiles. */
export function isWetWeather(weather) {
  return weather === 'rain' || weather === 'storm';
}

/**
 * Deterministic pick for a calendar day (restarts re-sync).
 * @param {number} day
 * @returns {WeatherId}
 */
export function rollWeatherForDay(day) {
  const d = Math.floor(Number(day) || 0);
  // Simple deterministic 0–1 from day index
  let x = Math.sin(d * 12.9898 + 78.233) * 43758.5453;
  x = x - Math.floor(x);

  const total = WEATHER_TABLE.reduce((s, e) => s + e.weight, 0);
  let r = x * total;
  for (const entry of WEATHER_TABLE) {
    r -= entry.weight;
    if (r <= 0) return entry.id;
  }
  return 'sunny';
}

/**
 * Signed wind for a day in [-1, 1] (negative = leftward).
 * Magnitude scales with weather wind base.
 * @param {number} day
 * @param {WeatherId} weather
 */
export function windForDay(day, weather) {
  const d = Math.floor(Number(day) || 0);
  let x = Math.sin(d * 91.17 + 4.2) * 10000;
  x = x - Math.floor(x); // 0–1
  const dir = x < 0.5 ? -1 : 1;
  const mag = WEATHER_WIND[weather] ?? 0.2;
  // Slight day-to-day variance ±15%
  let v = Math.sin(d * 3.7) * 0.15;
  v = Math.abs(v);
  return dir * mag * (0.85 + v);
}

/**
 * Format in-game clock label from timeOfDay 0–1.
 * @param {number} timeOfDay
 * @param {WeatherId} [weather]
 */
export function formatClockLabel(timeOfDay, weather) {
  const tod = ((Number(timeOfDay) % 1) + 1) % 1;
  const totalMins = Math.floor(tod * 24 * 60);
  const hours = Math.floor(totalMins / 60) % 24;
  const mins = totalMins % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const night = tod >= 0.85 || tod < 0.15;
  const icon = weather ? (WEATHER_ICON[weather] ?? (night ? '🌙' : '☀️')) : (night ? '🌙' : '☀️');
  // At night keep moon unless wet weather
  const showIcon = (night && !isWetWeather(weather)) ? '🌙' : icon;
  return `${showIcon} ${hh}:${mm}`;
}

export function timeOfDayFromNow(now = Date.now()) {
  return (now % DAY_MS) / DAY_MS;
}

export function dayFromNow(now = Date.now()) {
  return Math.floor(now / DAY_MS);
}

/** Ms remaining until the next in-game day rolls. */
export function msUntilNextDay(now = Date.now()) {
  return DAY_MS - (now % DAY_MS);
}

/**
 * Build a multi-day forecast from the deterministic day rolls.
 * @param {number} fromDay  Inclusive start day (usually current day).
 * @param {number} [count=7]
 * @returns {{ day: number, weather: WeatherId, icon: string, label: string, wind: number, windDir: string, growthMod: number, wet: boolean, isToday: boolean }[]}
 */
export function buildForecast(fromDay, count = 7) {
  const start = Math.floor(Number(fromDay) || 0);
  const n = Math.max(1, Math.min(14, Math.floor(Number(count) || 7)));
  const out = [];
  for (let i = 0; i < n; i++) {
    const day = start + i;
    const weather = rollWeatherForDay(day);
    const wind = windForDay(day, weather);
    out.push({
      day,
      weather,
      icon: WEATHER_ICON[weather] ?? '☀️',
      label: WEATHER_LABEL[weather] ?? weather,
      wind,
      windDir: wind < -0.05 ? '←' : wind > 0.05 ? '→' : '·',
      windLabel: Math.abs(wind) < 0.2 ? 'Calm' : Math.abs(wind) < 0.5 ? 'Breeze' : Math.abs(wind) < 0.8 ? 'Windy' : 'Gale',
      growthMod: WEATHER_GROWTH_MOD[weather] ?? 1,
      wet: isWetWeather(weather),
      isToday: i === 0,
    });
  }
  return out;
}
