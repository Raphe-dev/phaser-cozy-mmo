/**
 * Global day/night atmosphere driven by wall-clock time + server weather.
 * - Camera ColorMatrix tint (sunrise → noon → sunset → night)
 * - Night darken overlay + star twinkles
 * - Hosts WeatherSystem (rain / clouds / wind)
 * - Emits EventBus `day-night-tick` every second for the HUD
 */
import * as Phaser from 'phaser';
import { EventBus } from './EventBus.js';
import { WeatherSystem } from './WeatherSystem.js';
import { AmbientLife } from './AmbientLife.js';
import { setAmbientState, unlockAmbientAudio } from './AmbientAudio.js';
import {
  atmosphere,
  tickClockFromWall,
  applyServerAtmosphere,
} from './atmosphereState.js';

/**
 * Keyframes: timeOfDay (0–1) → RGB tint (0–255) + darken strength (0–1).
 * Dark values are ~50% lighter than the original pass so night stays readable
 * while dawn → noon → dusk still eases through the same curve.
 */
const KEYFRAMES = [
  { t: 0.00, r: 95,  g: 105, b: 155, dark: 0.28 }, // midnight (was 0.55)
  { t: 0.18, r: 180, g: 150, b: 140, dark: 0.14 }, // pre-dawn
  { t: 0.25, r: 255, g: 190, b: 130, dark: 0.06 }, // dawn
  { t: 0.35, r: 255, g: 248, b: 235, dark: 0.01 }, // morning
  { t: 0.50, r: 255, g: 255, b: 255, dark: 0.00 }, // noon
  { t: 0.68, r: 255, g: 220, b: 175, dark: 0.03 }, // late afternoon
  { t: 0.78, r: 255, g: 160, b: 105, dark: 0.09 }, // dusk
  { t: 0.88, r: 130, g: 115, b: 150, dark: 0.18 }, // nightfall
  { t: 1.00, r: 95,  g: 105, b: 155, dark: 0.28 }, // midnight
];

function isNight(tod) {
  return tod >= 0.85 || tod < 0.15;
}

function wrap01(v) {
  return ((v % 1) + 1) % 1;
}

function sampleAtmosphere(tod) {
  const t = wrap01(tod);
  let a = KEYFRAMES[0];
  let b = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (t >= KEYFRAMES[i].t && t <= KEYFRAMES[i + 1].t) {
      a = KEYFRAMES[i];
      b = KEYFRAMES[i + 1];
      break;
    }
  }
  const span = b.t - a.t || 1;
  const u = Phaser.Math.Clamp((t - a.t) / span, 0, 1);
  return {
    r: Phaser.Math.Linear(a.r, b.r, u),
    g: Phaser.Math.Linear(a.g, b.g, u),
    b: Phaser.Math.Linear(a.b, b.b, u),
    dark: Phaser.Math.Linear(a.dark, b.dark, u),
  };
}

export class DayNightSystem {
  /**
   * @param {Phaser.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this._room = null;
    this._onMsg = null;
    this._lastLabel = '';
    this._emitAccum = 0;
    this._lastWeather = '';

    this._cmFilter = null;
    this._overlay = null;
    this._stars = null;
    this._weatherSys = null;
    this._life = null;
    this._ambientTick = 0;

    this._setupVisuals();
    this._weatherSys = new WeatherSystem(scene);
    this._life = new AmbientLife(scene);

    // Unlock audio on first pointer (browser autoplay policy).
    if (!scene.game._ambientUnlockBound) {
      scene.game._ambientUnlockBound = true;
      scene.input?.once?.('pointerdown', () => unlockAmbientAudio());
      window.addEventListener('keydown', () => unlockAmbientAudio(), { once: true });
    }

    // Seed from wall clock immediately
    tickClockFromWall();
    this._applyDayTint(atmosphere.timeOfDay);
    this._weatherSys.apply(atmosphere.weather, atmosphere.wind);
    setAmbientState({ weather: atmosphere.weather, timeOfDay: atmosphere.timeOfDay });
    this._emitTick(true);
  }

  _setupVisuals() {
    const scene = this.scene;
    const cam = scene.cameras.main;
    const w = scene.scale.width;
    const h = scene.scale.height;

    try {
      this._cmFilter = cam.filters.internal.addColorMatrix();
    } catch (err) {
      console.warn('[DayNight] ColorMatrix unavailable:', err?.message ?? err);
      this._cmFilter = null;
    }

    // Night color grade stays screen-space (global filter, not a particle).
    this._overlay = scene.add.rectangle(0, 0, w * 2, h * 2, 0x0a0a2e, 0)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(9998)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);

    // Soft glowing stars that twinkle (peak mid-life) in world space.
    const WORLD_PX = 512;
    this._ensureStarTexture();
    this._stars = scene.add.particles(0, 0, 'star_glow', {
      x: { min: 0, max: WORLD_PX },
      y: { min: 0, max: WORLD_PX },
      speedX: 0,
      speedY: 0,
      lifespan: { min: 2400, max: 5600 },
      // onEmit MUST be 0 — Phaser default emit alpha is 1 (white pop).
      alpha: {
        onEmit: () => 0,
        onUpdate: (_p, _k, t) => {
          const env = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
          return env * 0.5;
        },
      },
      scale: {
        onEmit: () => 0.4,
        onUpdate: (_p, _k, t) => {
          const env = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
          return 0.35 + env * 0.5;
        },
      },
      quantity: 1,
      frequency: 560,
      tint: [0xffffff, 0xe8f0ff, 0xfff4d0, 0xd0e4ff],
      blendMode: 'ADD',
      emitting: false,
    });
    this._stars.setScrollFactor(1).setDepth(8995);
  }

  _ensureStarTexture() {
    const scene = this.scene;
    if (scene.textures.exists('star_glow')) scene.textures.remove('star_glow');
    const s = 10;
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    // Soft halo + bright core (reads as a real star, not a hard pixel).
    for (let step = 5; step >= 1; step--) {
      const t = step / 5;
      g.fillStyle(0xffffff, 0.1 * t);
      g.fillCircle(s / 2, s / 2, 4 * t);
    }
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(s / 2, s / 2, 1.2);
    // Tiny cross sparkle (classic pixel-star silhouette).
    g.fillStyle(0xffffff, 0.35);
    g.fillRect(s / 2 - 0.5, 1, 1, s - 2);
    g.fillRect(1, s / 2 - 0.5, s - 2, 1);
    g.generateTexture('star_glow', s, s);
    g.destroy();
  }

  /**
   * @param {*} room
   */
  bindRoom(room) {
    this._room = room;
    if (!room) return;

    this._onMsg = (payload = {}) => {
      applyServerAtmosphere(payload);
      this._weatherSys?.apply(atmosphere.weather, atmosphere.wind);
      setAmbientState({ weather: atmosphere.weather, timeOfDay: atmosphere.timeOfDay });
      if (atmosphere.weather !== this._lastWeather) {
        this._lastWeather = atmosphere.weather;
        this._emitTick(true);
      }
    };
    room.onMessage('day-night', this._onMsg);
  }

  /**
   * @param {number} _time
   * @param {number} delta
   */
  update(_time, delta) {
    // Always advance from wall clock so minutes tick without server messages.
    tickClockFromWall();
    this._applyDayTint(atmosphere.timeOfDay);
    this._weatherSys?.setTimeOfDay(atmosphere.timeOfDay);
    // Keep weather visuals in sync if atmosphere day-rolled locally.
    if (atmosphere.weather && atmosphere.weather !== this._lastWeather) {
      this._lastWeather = atmosphere.weather;
      this._weatherSys?.apply(atmosphere.weather, atmosphere.wind);
      setAmbientState({ weather: atmosphere.weather, timeOfDay: atmosphere.timeOfDay });
      this._emitTick(true);
    }
    this._weatherSys?.update(delta);
    this._life?.update(atmosphere.timeOfDay);

    // Emit HUD tick ~1 Hz (or when label changes).
    this._emitAccum += delta;
    this._ambientTick += delta;
    if (this._emitAccum >= 1000) {
      this._emitAccum = 0;
      this._emitTick(false);
    }
    // Ambient audio refresh ~every 2s (also on weather change above).
    if (this._ambientTick >= 2000) {
      this._ambientTick = 0;
      setAmbientState({ weather: atmosphere.weather, timeOfDay: atmosphere.timeOfDay });
    }
  }

  _applyDayTint(tod) {
    const atmo = sampleAtmosphere(tod);
    // Weather nudges darkness gently; caps keep night readable.
    let dark = atmo.dark;
    if (atmosphere.weather === 'storm') dark = Math.min(0.38, dark + 0.05);
    else if (atmosphere.weather === 'rain') dark = Math.min(0.34, dark + 0.03);
    else if (atmosphere.weather === 'cloudy') dark = Math.min(0.32, dark + 0.02);

    // ColorMatrix + multiply overlay both use half the old darkness scale.
    const brightness = 1 - dark * 0.24;

    if (this._cmFilter?.colorMatrix) {
      const cm = this._cmFilter.colorMatrix;
      let tr = (atmo.r / 255) * brightness;
      let tg = (atmo.g / 255) * brightness;
      let tb = (atmo.b / 255) * brightness;
      if (atmosphere.weather === 'rain' || atmosphere.weather === 'storm') {
        tr *= 0.94;
        tg *= 0.96;
        tb *= 1.02;
      } else if (atmosphere.weather === 'cloudy') {
        tr *= 0.97;
        tg *= 0.98;
        tb *= 1.01;
      } else if (atmosphere.weather === 'sunny' && !isNight(tod)) {
        // Subtle warm grade — readable tiles first, mood second.
        const lift = 1 + (1 - atmo.dark) * 0.03;
        tr *= 1.03 * lift;
        tg *= 1.015 * lift;
        tb *= 0.985 * lift;
      }
      // Floor so night never crushes to near-black on bright tiles.
      tr = Math.max(0.42, tr);
      tg = Math.max(0.42, tg);
      tb = Math.max(0.48, tb);
      cm.reset();
      cm.multiply([
        tr, 0,  0,  0, 0,
        0,  tg, 0,  0, 0,
        0,  0,  tb, 0, 0,
        0,  0,  0,  1, 0,
      ]);
    }

    if (this._overlay) {
      // Cool night wash — lighter blue, lower alpha (~50% of previous).
      this._overlay.setFillStyle(0x1a2240, 1);
      this._overlay.setAlpha(dark * 0.24);
      const w = this.scene.scale.width;
      const h = this.scene.scale.height;
      this._overlay.setSize(w * 2, h * 2);
    }

    // Stars only on clear nights — hard-stop otherwise so none linger.
    if (this._stars) {
      const clearNight = isNight(tod) && atmosphere.weather === 'sunny';
      if (clearNight) {
        this._stars.emitting = true;
      } else {
        this._stars.emitting = false;
        try { this._stars.killAll(); } catch { /* ok */ }
      }
    }
  }

  _emitTick(force) {
    const label = atmosphere.label;
    if (!force && label === this._lastLabel) return;
    this._lastLabel = label;
    const payload = {
      timeOfDay: atmosphere.timeOfDay,
      day: atmosphere.day,
      weather: atmosphere.weather,
      wind: atmosphere.wind,
      label,
    };
    EventBus.lastDayNight = payload;
    EventBus.emit('day-night-tick', payload);
  }

  destroy() {
    this._room = null;
    this._onMsg = null;
    this._weatherSys?.destroy();
    this._weatherSys = null;
    this._life?.destroy();
    this._life = null;
    this._stars?.destroy();
    this._stars = null;
    this._overlay?.destroy();
    this._overlay = null;
    this._cmFilter = null;
  }
}
