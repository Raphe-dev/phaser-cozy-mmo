import type { Client, Presence, Room } from "colyseus";
import {
  DAY_MS,
  rollWeatherForDay,
  windForDay,
  WEATHER_GROWTH_MOD,
  isWetWeather,
} from "../../../shared/constants/weather.js";

const TICK_MS = 5_000;
const TOPIC = "day-night";

export type WeatherId = "sunny" | "cloudy" | "rain" | "storm";

export interface DayNightPayload {
  timeOfDay: number;
  day: number;
  weather: WeatherId;
  /** Signed wind −1…1 (direction + strength). */
  wind: number;
}

/**
 * Process-wide wall-clock day/night + daily weather.
 * One publisher interval + presence topic; rooms re-broadcast to clients.
 */
export class DayNightManager {
  private static _started = false;
  private static _weather: WeatherId = "sunny";
  private static _wind = 0;
  private static _weatherDay = -1;

  static getTimeOfDay(): number {
    return (Date.now() % DAY_MS) / DAY_MS;
  }

  static getDay(): number {
    return Math.floor(Date.now() / DAY_MS);
  }

  static getWeather(): WeatherId {
    this._syncWeatherForDay();
    return this._weather;
  }

  static getWind(): number {
    this._syncWeatherForDay();
    return this._wind;
  }

  /** Crop growth multiplier for the current weather day. */
  static getGrowthModifier(): number {
    const w = this.getWeather();
    return WEATHER_GROWTH_MOD[w] ?? 1;
  }

  static isWet(): boolean {
    return isWetWeather(this.getWeather());
  }

  /** Roll (or re-sync) weather when the in-game day changes. */
  private static _syncWeatherForDay(): void {
    const day = this.getDay();
    if (day === this._weatherDay) return;
    this._weatherDay = day;
    this._weather = rollWeatherForDay(day) as WeatherId;
    this._wind = windForDay(day, this._weather);
    console.log(`🌤️  Day ${day} weather → ${this._weather} (wind ${this._wind.toFixed(2)})`);
  }

  static snapshot(): DayNightPayload {
    this._syncWeatherForDay();
    return {
      timeOfDay: this.getTimeOfDay(),
      day: this.getDay(),
      weather: this._weather,
      wind: this._wind,
    };
  }

  static ensureStarted(presence: Presence): void {
    if (this._started) return;
    this._started = true;
    this._syncWeatherForDay();

    const publish = () => {
      try {
        presence.publish(TOPIC, this.snapshot());
      } catch (err) {
        console.error("🌅 day-night publish failed:", err);
      }
    };

    publish();
    setInterval(publish, TICK_MS);
    console.log("🌅 DayNightManager started (1 real hour = 1 game day + weather)");
  }

  static attachRoom(room: Room): void {
    this.ensureStarted(room.presence);

    const onTick = (payload: DayNightPayload) => {
      room.broadcast("day-night", payload);
    };

    void room.presence.subscribe(TOPIC, onTick);

    // Per-room backup broadcast so clients always get ticks even if presence
    // fan-out is flaky in single-process LocalPresence edge cases.
    room.clock.setInterval(() => {
      room.broadcast("day-night", this.snapshot());
    }, TICK_MS);

    room.broadcast("day-night", this.snapshot());
  }

  static sendTo(client: Client): void {
    client.send("day-night", this.snapshot());
  }
}
