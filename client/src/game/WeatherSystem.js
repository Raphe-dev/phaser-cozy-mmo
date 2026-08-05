/**
 * Visual weather — cozy profiles, world-space particles.
 *
 * Strict rules:
 *  sunny  → light shadows, sun shafts, dust  (no rain, no lightning, no wind streaks)
 *  cloudy → denser shadows, soft haze only  (no rain, no lightning, no sun)
 *  rain   → rain + haze + soft shadows       (no lightning, no sun)
 *  storm  → heavy rain + haze + rare soft flash
 */
import * as Phaser from 'phaser';
import { atmosphere } from './atmosphereState.js';
import { isWetWeather } from '@shared/constants/weather.js';

const WORLD_PX = 512;
const SHADOW_COUNT = 5;
const RAY_COUNT = 6;
const INTENSITY = 0.65;

const SHADOW_COVER = {
  sunny:  0.18,
  cloudy: 0.55,
  rain:   0.62,
  storm:  0.78,
};

/**
 * Streak long-axis follows velocity. Phaser sets rotate before velocity on emit,
 * so we lock angle after the parent update instead of using config.rotate.
 */
class RainAlignedParticle extends Phaser.GameObjects.Particles.Particle {
  update(delta, step, processors) {
    const dead = super.update(delta, step, processors);
    const vx = this.velocityX;
    const vy = this.velocityY;
    if (vx !== 0 || vy !== 0) {
      this.angle = Phaser.Math.RadToDeg(Math.atan2(vx, vy));
      this.rotation = Phaser.Math.DegToRad(this.angle);
    }
    return dead;
  }
}

function alignRainParticle(particle) {
  const vx = particle.velocityX;
  const vy = particle.velocityY;
  if (vx === 0 && vy === 0) return;
  particle.angle = Phaser.Math.RadToDeg(Math.atan2(vx, vy));
  particle.rotation = Phaser.Math.DegToRad(particle.angle);
}

/** Stop emission and clear live particles so weather switches cleanly. */
function hardStop(emitter) {
  if (!emitter) return;
  emitter.emitting = false;
  try { emitter.killAll(); } catch { /* ok */ }
}

export class WeatherSystem {
  /**
   * @param {Phaser.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this._weather = 'sunny';
    this._wind = 0;
    this._tod = 0.5;

    this._rainFar = null;
    this._rainNear = null;
    this._clouds = null;
    this._windPuffs = null;
    this._dim = null;
    this._sunDust = null;
    this._lightningTimer = null;
    this._flashTimers = [];
    this._active = true;
    this._sunPhase = 0;
    this._dustConfigured = false;

    // Weather crossfade (seconds) — soft handoff between profiles.
    this._xfade = 1;          // 0 → 1 after a weather change
    this._xfadeDur = 2.6;
    this._prevWeather = 'sunny';
    this._dimTarget = 0;
    this._dimColor = 0x2a3040;

    this._shadows = [];
    this._shadowTargetAlpha = 0.2;
    this._rays = [];
    this._sunAngle = Phaser.Math.DegToRad(28);

    this._ensureTextures();
    this._setupEmitters();
    this._setupCloudShadows();
    this._setupSunshine();
    this.apply(atmosphere.weather, atmosphere.wind);
  }

  _ensureTextures() {
    const scene = this.scene;
    const bake = (key, w, h, draw) => {
      if (scene.textures.exists(key)) scene.textures.remove(key);
      const g = scene.make.graphics({ x: 0, y: 0, add: false });
      draw(g, w, h);
      g.generateTexture(key, w, h);
      g.destroy();
    };

    bake('rain_streak', 5, 18, (g, w, h) => {
      for (let step = 5; step >= 1; step--) {
        const t = step / 5;
        g.fillStyle(0xc8e4ff, 0.12 * t);
        g.fillEllipse(w / 2, h / 2, Math.max(1, w * t * 0.7), h * (0.75 + t * 0.2));
      }
      g.fillStyle(0xeef6ff, 0.5);
      g.fillRect(w / 2 - 0.5, 2, 1, h - 5);
    });

    bake('rain_soft', 7, 14, (g, w, h) => {
      for (let step = 4; step >= 1; step--) {
        const t = step / 4;
        g.fillStyle(0xa8c8e8, 0.09 * t);
        g.fillEllipse(w / 2, h / 2, w * t, h * t);
      }
    });

    // Soft grey-blue haze (not pure white — white + alpha pop looked like flashes).
    bake('cloud_px', 40, 24, (g) => {
      const lobes = [
        { cx: 20, cy: 12, rx: 16, ry: 10 },
        { cx: 10, cy: 13, rx: 11, ry: 8 },
        { cx: 30, cy: 12, rx: 12, ry: 8 },
        { cx: 22, cy: 8,  rx: 9,  ry: 6 },
      ];
      for (let step = 6; step >= 1; step--) {
        const t = step / 6;
        g.fillStyle(0xb0c0d0, 0.05 * t);
        for (const L of lobes) g.fillEllipse(L.cx, L.cy, L.rx * 2 * t, L.ry * 2 * t);
      }
    });

    bake('wind_wisp', 20, 8, (g, w, h) => {
      for (let step = 5; step >= 1; step--) {
        const t = step / 5;
        g.fillStyle(0xffffff, 0.07 * t);
        g.fillEllipse(w / 2, h / 2, w * t, h * t * 0.55);
      }
    });

    bake('cloud_shadow', 128, 72, (g) => {
      const lobes = [
        { cx: 64, cy: 36, w: 100, h: 54 },
        { cx: 36, cy: 40, w: 70,  h: 40 },
        { cx: 94, cy: 38, w: 72,  h: 42 },
        { cx: 70, cy: 26, w: 58,  h: 34 },
      ];
      for (let step = 7; step >= 1; step--) {
        const t = step / 7;
        g.fillStyle(0x0a1020, 0.04 * t);
        for (const L of lobes) g.fillEllipse(L.cx, L.cy, L.w * t, L.h * t);
      }
    });

    bake('sun_ray', 12, 220, (g, w, h) => {
      for (let step = 6; step >= 1; step--) {
        const t = step / 6;
        g.fillStyle(0xfff0c0, 0.045 * t);
        g.fillEllipse(w / 2, h / 2, Math.max(2, w * t), h * (0.9 + t * 0.08));
      }
    });

    bake('sun_mote', 8, 8, (g, w) => {
      for (let step = 4; step >= 1; step--) {
        const t = step / 4;
        g.fillStyle(0xfff0b0, 0.1 * t);
        g.fillCircle(w / 2, w / 2, 3.5 * t);
      }
      g.fillStyle(0xffffff, 0.5);
      g.fillCircle(w / 2, w / 2, 1.2);
    });
  }

  _setupEmitters() {
    const scene = this.scene;
    const w = scene.scale.width;
    const h = scene.scale.height;

    this._dim = scene.add.rectangle(0, 0, w * 2, h * 2, 0x1a2233, 0)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(9994)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);

    // Rain — no advance (would pre-spawn drops before weather is known).
    this._rainFar = scene.add.particles(0, 0, 'rain_soft', {
      particleClass: RainAlignedParticle,
      x: { min: -16, max: WORLD_PX + 16 },
      y: { min: -20, max: WORLD_PX },
      speedY: { min: 160, max: 260 },
      speedX: { min: -16, max: -4 },
      lifespan: { min: 900, max: 1500 },
      scale: { min: 0.7, max: 1.2 },
      alpha: { start: 0.12, end: 0 },
      quantity: 2,
      frequency: 34,
      blendMode: 'NORMAL',
      emitting: false,
      tint: [0x9eb8d0, 0xb0c8e0],
    });
    this._rainFar.setScrollFactor(1).setDepth(8995);
    this._rainFar.radial = false;
    this._rainFar.onParticleEmit(alignRainParticle);

    this._rainNear = scene.add.particles(0, 0, 'rain_streak', {
      particleClass: RainAlignedParticle,
      x: { min: -16, max: WORLD_PX + 16 },
      y: { min: -20, max: WORLD_PX },
      speedY: { min: 300, max: 440 },
      speedX: { min: -32, max: -10 },
      lifespan: { min: 650, max: 1100 },
      scaleX: { min: 0.55, max: 0.9 },
      scaleY: { min: 0.9, max: 1.4 },
      alpha: { start: 0.32, end: 0.02 },
      quantity: 1,
      frequency: 55,
      blendMode: 'ADD',
      emitting: false,
      tint: [0xd8ecff, 0xffffff, 0xc0dcff],
    });
    this._rainNear.setScrollFactor(1).setDepth(9005);
    this._rainNear.radial = false;
    this._rainNear.onParticleEmit(alignRainParticle);

    // Cloud haze — must set onEmit alpha to 0 (default emit alpha is 1 = white flash!).
    this._clouds = scene.add.particles(0, 0, 'cloud_px', {
      x: { min: -40, max: WORLD_PX + 40 },
      y: { min: 0, max: WORLD_PX * 0.45 },
      speedX: { min: 2, max: 7 },
      speedY: { min: -0.4, max: 0.4 },
      lifespan: { min: 12000, max: 18000 },
      scale: { min: 1.4, max: 2.2 },
      alpha: {
        onEmit: () => 0,
        onUpdate: (_p, _k, t) => {
          const env = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
          // ~10% more visible than the post-flash-fix pass.
          return env * 0.0605 * INTENSITY;
        },
      },
      quantity: 1,
      frequency: 2200,
      tint: [0xc8d4e0, 0xb8c8d8, 0xd0dce8],
      blendMode: 'NORMAL',
      emitting: false,
    });
    this._clouds.setScrollFactor(1).setDepth(8988);

    // Wind wisps — only for wet weather (not cloudy; looks like glitchy rain).
    this._windPuffs = scene.add.particles(0, 0, 'wind_wisp', {
      x: { min: 0, max: WORLD_PX },
      y: { min: 0, max: WORLD_PX },
      speedX: { min: 35, max: 80 },
      speedY: { min: -4, max: 4 },
      lifespan: { min: 700, max: 1300 },
      scaleX: { start: 0.55, end: 1.5 },
      scaleY: { start: 0.45, end: 0.22 },
      alpha: { start: 0.1, end: 0 },
      quantity: 1,
      frequency: 900,
      rotate: 0,
      tint: [0xffffff, 0xe8f0f8],
      blendMode: 'ADD',
      emitting: false,
    });
    this._windPuffs.setScrollFactor(1).setDepth(8980);
  }

  _setupCloudShadows() {
    const scene = this.scene;
    this._shadows = [];
    for (let i = 0; i < SHADOW_COUNT; i++) {
      const img = scene.add.image(
        Phaser.Math.Between(0, WORLD_PX),
        Phaser.Math.Between(0, WORLD_PX),
        'cloud_shadow',
      )
        .setDepth(1)
        .setBlendMode(Phaser.BlendModes.MULTIPLY)
        .setAlpha(0)
        .setScrollFactor(1);

      const scale = Phaser.Math.FloatBetween(0.95, 1.7);
      img.setScale(scale, scale * Phaser.Math.FloatBetween(0.78, 1.02));
      img.setRotation(Phaser.Math.FloatBetween(-0.08, 0.08));

      this._shadows.push({
        img,
        vx: 0,
        vy: 0,
        baseAlpha: Phaser.Math.FloatBetween(0.55, 1),
        phase: Phaser.Math.FloatBetween(0, Math.PI * 2),
        bobAmp: Phaser.Math.FloatBetween(1.2, 3.5),
      });
    }
  }

  _setupSunshine() {
    const scene = this.scene;
    this._rays = [];
    this._sunAngle = this._sunAngleFromTod(this._tod);

    for (let i = 0; i < RAY_COUNT; i++) {
      const x = ((i + 0.5) / RAY_COUNT) * WORLD_PX + Phaser.Math.FloatBetween(-16, 16);
      const y = Phaser.Math.FloatBetween(48, WORLD_PX - 48);
      const widthScale = Phaser.Math.FloatBetween(0.5, 0.85);
      const lengthScale = Phaser.Math.FloatBetween(1.1, 1.55);

      const img = scene.add.image(x, y, 'sun_ray')
        .setScrollFactor(1)
        .setDepth(2)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setOrigin(0.5, 0.5)
        .setRotation(this._sunAngle)
        .setAlpha(0)
        .setScale(widthScale, lengthScale);

      this._rays.push({
        img, x, y,
        baseAlpha: Phaser.Math.FloatBetween(0.5, 0.9),
        phase: Phaser.Math.FloatBetween(0, Math.PI * 2),
        widthScale,
        lengthScale,
      });
    }

    this._sunDust = scene.add.particles(0, 0, 'sun_mote', {
      x: { min: 0, max: WORLD_PX },
      y: { min: 0, max: WORLD_PX },
      speedX: { min: -3, max: 5 },
      speedY: { min: -9, max: -2 },
      lifespan: { min: 3600, max: 6200 },
      scale: { start: 0.4, end: 0.75 },
      alpha: {
        onEmit: () => 0,
        onUpdate: (_p, _k, t) => Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) * 0.2 * INTENSITY,
      },
      quantity: 1,
      frequency: 520,
      rotate: { min: 0, max: 360 },
      tint: [0xfff6d0, 0xffe8a0, 0xfff8e8],
      blendMode: 'ADD',
      emitting: false,
    });
    this._sunDust.setScrollFactor(1).setDepth(3);
  }

  _sunAngleFromTod(tod) {
    const t = ((tod % 1) + 1) % 1;
    const deg = 40 - (t - 0.2) * 110;
    return Phaser.Math.DegToRad(Phaser.Math.Clamp(deg, -40, 45));
  }

  /**
   * @param {string} weather
   * @param {number} wind
   */
  apply(weather, wind = 0) {
    if (!this._active) return;
    const next = weather || 'sunny';
    const windN = Number(wind) || 0;
    const weatherChanged = next !== this._weather;
    const changed = weatherChanged || windN !== this._wind;
    if (weatherChanged) {
      this._prevWeather = this._weather;
      this._xfade = 0; // blend into new profile over _xfadeDur seconds
    }
    this._weather = next;
    this._wind = windN;
    this._syncEmitters(changed);
    this._syncShadowMotion();
    this._syncSunAngle();
  }

  /** 0 at start of weather change → 1 fully on new weather. */
  _fade() {
    return Phaser.Math.Clamp(this._xfade, 0, 1);
  }

  setTimeOfDay(tod) {
    this._tod = ((Number(tod) % 1) + 1) % 1;
    this._syncSunAngle();
  }

  _syncSunAngle() {
    this._sunAngle = this._sunAngleFromTod(this._tod);
    for (const r of this._rays) r.img.setRotation(this._sunAngle);
  }

  _daylightFactor() {
    const t = this._tod;
    const fromNoon = Math.abs(t - 0.5) * 2;
    if (fromNoon > 0.85) return 0.06;
    if (fromNoon > 0.55) return 0.32;
    return 1 - fromNoon * 0.4;
  }

  _sunshineStrength() {
    // Sun effects only on clear sunny days (not cloudy — was a faint glitchy wash).
    if (this._weather !== 'sunny') return 0;
    const day = this._daylightFactor();
    if (day < 0.18) return 0;
    const t = this._tod;
    const golden =
      (t > 0.2 && t < 0.3) || (t > 0.7 && t < 0.8) ? 1.06 : 1;
    return Phaser.Math.Clamp(day * golden, 0, 1);
  }

  _syncShadowMotion() {
    const wind = this._wind;
    const dir = wind >= 0 ? 1 : -1;
    const mag = Math.abs(wind);
    const speed = 2.2 + mag * 8;
    const driftY = (mag > 0.3 ? 0.9 : 0.3) * (dir > 0 ? 0.28 : -0.2);

    for (let i = 0; i < this._shadows.length; i++) {
      const s = this._shadows[i];
      const mul = 0.65 + (i % 5) * 0.12;
      s.vx = dir * speed * mul;
      s.vy = driftY * mul + Math.sin(s.phase) * 0.3;
    }
    // Crossfade shadow density when weather changes.
    const fade = this._fade();
    const prevCover = SHADOW_COVER[this._prevWeather] ?? 0.2;
    const nextCover = SHADOW_COVER[this._weather] ?? 0.2;
    this._shadowTargetAlpha = Phaser.Math.Linear(prevCover, nextCover, fade);
  }

  _dimProfile(weather) {
    if (weather === 'storm') return { color: 0x121820, alpha: 0.18 * INTENSITY };
    if (isWetWeather(weather)) return { color: 0x1a2233, alpha: 0.11 * INTENSITY };
    if (weather === 'cloudy') return { color: 0x2a3040, alpha: 0.055 * INTENSITY };
    return { color: 0x2a3040, alpha: 0 };
  }

  /**
   * @param {boolean} weatherChanged  when true, hard-stop leftover particles
   */
  _syncEmitters(weatherChanged = false) {
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;
    const weather = this._weather;
    const wind = this._wind;
    const wet = isWetWeather(weather);
    const storm = weather === 'storm';
    const overcast = weather === 'cloudy' || wet;
    const fade = this._fade();
    // During fade-out of wet weather, keep light rain until mid-crossfade.
    const wasWet = isWetWeather(this._prevWeather);
    const rainOn = wet || (wasWet && fade < 0.55);
    const rainIntensity = wet ? Math.max(0.35, fade) : Math.max(0, 1 - fade * 1.6);

    // ── Rain: rain / storm (+ brief fade-out) ────────────────────────
    if (this._rainFar) {
      if (rainOn && rainIntensity > 0.05) {
        const wx = wind * 38;
        const baseFreq = storm ? 22 : 36;
        this._rainFar.radial = false;
        this._rainFar.updateConfig({
          x: { min: -16, max: WORLD_PX + 16 },
          y: { min: -20, max: WORLD_PX },
          speedY: storm ? { min: 200, max: 300 } : { min: 150, max: 240 },
          speedX: { min: wx - 14, max: wx - 3 },
          quantity: storm ? 3 : 2,
          frequency: Math.round(baseFreq / rainIntensity),
          alpha: { start: (storm ? 0.16 : 0.11) * INTENSITY * rainIntensity, end: 0 },
        });
        this._rainFar.emitting = true;
      } else {
        hardStop(this._rainFar);
      }
    }
    if (this._rainNear) {
      if (rainOn && rainIntensity > 0.08) {
        const wx = wind * 50;
        const baseFreq = storm ? 32 : 58;
        this._rainNear.radial = false;
        this._rainNear.updateConfig({
          x: { min: -16, max: WORLD_PX + 16 },
          y: { min: -20, max: WORLD_PX },
          speedY: storm ? { min: 360, max: 520 } : { min: 290, max: 420 },
          speedX: { min: wx - 24, max: wx - 6 },
          quantity: storm ? 2 : 1,
          frequency: Math.round(baseFreq / rainIntensity),
          alpha: { start: (storm ? 0.36 : 0.28) * INTENSITY * rainIntensity, end: 0.02 },
        });
        this._rainNear.emitting = true;
      } else {
        hardStop(this._rainNear);
      }
    }

    // ── Cloud haze: cloudy / rain / storm (not sunny) ────────────────
    if (this._clouds) {
      const wasOver = this._prevWeather === 'cloudy' || isWetWeather(this._prevWeather);
      const hazeOn = overcast || (wasOver && fade < 0.7);
      if (hazeOn) {
        const speed = Math.max(2.5, Math.abs(wind) * 22);
        const dir = wind >= 0 ? 1 : -1;
        const peakMul = overcast ? Math.max(0.4, fade) : Math.max(0, 1 - fade);
        this._clouds.updateConfig({
          x: { min: -40, max: WORLD_PX + 40 },
          y: { min: 0, max: WORLD_PX * 0.45 },
          speedX: { min: dir * speed * 0.4, max: dir * speed },
          frequency: weather === 'cloudy' ? 2400 : storm ? 1600 : 2000,
          tint: wet || wasWet ? [0x7a8a9a, 0x8a98a8] : [0xb0c0d0, 0xa8b8c8, 0xb8c8d4],
          alpha: {
            onEmit: () => 0,
            onUpdate: (_p, _k, t) => {
              const env = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
              const peak = (weather === 'cloudy' ? 0.055 : 0.066) * peakMul;
              return env * peak * INTENSITY;
            },
          },
        });
        this._clouds.emitting = true;
      } else {
        hardStop(this._clouds);
      }
    }

    // ── Wind wisps: only wet weather with real wind (not cloudy) ─────
    if (this._windPuffs) {
      const mag = Math.abs(wind);
      if (wet && mag > 0.4) {
        const dir = wind >= 0 ? 1 : -1;
        this._windPuffs.updateConfig({
          x: { min: 0, max: WORLD_PX },
          y: { min: 0, max: WORLD_PX },
          speedX: { min: dir * (26 + mag * 40), max: dir * (44 + mag * 70) },
          frequency: mag > 0.6 ? 650 : 950,
          alpha: { start: (0.06 + mag * 0.08) * INTENSITY * fade, end: 0 },
          rotate: dir > 0 ? 0 : 180,
        });
        this._windPuffs.emitting = true;
      } else {
        hardStop(this._windPuffs);
      }
    }

    // ── Screen dim veil (lerped in update via _dimTarget) ─────────────
    if (this._dim) {
      this._dim.setSize(w * 2, h * 2);
      const d = this._dimProfile(weather);
      this._dimColor = d.color;
      this._dimTarget = d.alpha;
      // Snap only when not crossfading
      if (this._xfade >= 1) {
        this._dim.setFillStyle(this._dimColor, 1).setAlpha(this._dimTarget);
      }
    }

    // ── Sun dust: sunny only ─────────────────────────────────────────
    if (this._sunDust) {
      if (weather === 'sunny') {
        // Configure once; only flip emitting (no per-frame updateConfig).
        if (!this._dustConfigured) {
          this._sunDust.updateConfig({
            frequency: 480,
            speedX: { min: -3 + wind * 4, max: 5 + wind * 6 },
          });
          this._dustConfigured = true;
        }
        // emitting toggled in _updateSunshine from daylight
      } else {
        hardStop(this._sunDust);
        this._dustConfigured = false;
      }
    }

    // Lightning strictly storm-only; always clear when leaving storm.
    this._syncLightning(storm, weatherChanged);
  }

  _clearLightningTimers() {
    if (this._lightningTimer) {
      this._lightningTimer.remove(false);
      this._lightningTimer = null;
    }
    for (const t of this._flashTimers) {
      try { t.remove(false); } catch { /* ok */ }
    }
    this._flashTimers = [];
  }

  _syncLightning(_storm, _weatherChanged) {
    // Camera flash removed — even a soft flash reads as a glitchy white pop
    // on a cozy pixel scene. Storm mood is carried by rain + dim only.
    this._clearLightningTimers();
  }

  _scheduleLightning() {
    // no-op (kept so older call sites don't break)
  }

  /**
   * @param {number} [delta=16]
   */
  update(delta = 16) {
    if (!this._active) return;

    // Stay in sync if atmosphere rolled a new day without a room message yet.
    if (atmosphere.weather && atmosphere.weather !== this._weather) {
      this.apply(atmosphere.weather, atmosphere.wind);
    }

    const dt = Math.min(0.05, (delta || 16) / 1000);

    // Weather profile crossfade
    if (this._xfade < 1) {
      this._xfade = Math.min(1, this._xfade + dt / this._xfadeDur);
      // Refresh densities mid-fade a few times
      if (Math.random() < dt * 2) this._syncEmitters(false);
      this._syncShadowMotion();
    }

    // Dim veil smooth toward target
    if (this._dim) {
      this._dim.setFillStyle(this._dimColor, 1);
      const a = this._dim.alpha;
      this._dim.setAlpha(a + (this._dimTarget - a) * Math.min(1, dt * 1.2));
    }

    const pad = 90;
    const day = this._daylightFactor();
    const peak = 0.13 * INTENSITY * this._shadowTargetAlpha * day;

    for (const s of this._shadows) {
      s.phase += dt * 0.28;
      s.img.x += s.vx * dt;
      s.img.y += s.vy * dt + Math.sin(s.phase) * s.bobAmp * dt;

      if (s.img.x > WORLD_PX + pad) s.img.x = -pad;
      if (s.img.x < -pad) s.img.x = WORLD_PX + pad;
      if (s.img.y > WORLD_PX + pad) s.img.y = -pad;
      if (s.img.y < -pad) s.img.y = WORLD_PX + pad;

      const want = peak * s.baseAlpha;
      s.img.setAlpha(s.img.alpha + (want - s.img.alpha) * Math.min(1, dt * 1.5));
    }

    this._updateSunshine(dt);
  }

  _updateSunshine(dt) {
    const strength = this._sunshineStrength();
    this._sunPhase += dt * 0.18;

    const dir = this._wind >= 0 ? 1 : -1;
    const crawl = (1.0 + Math.abs(this._wind) * 2.8) * dir;
    const pad = 100;

    for (const r of this._rays) {
      if (strength > 0.02) {
        r.phase += dt * 0.22;
        r.x += crawl * dt;
        r.y += Math.sin(r.phase) * 1.5 * dt;
        if (r.x > WORLD_PX + pad) r.x = -pad;
        if (r.x < -pad) r.x = WORLD_PX + pad;
        if (r.y > WORLD_PX + pad) r.y = -pad;
        if (r.y < -pad) r.y = WORLD_PX + pad;
        r.img.setPosition(r.x, r.y);
        r.img.setRotation(this._sunAngle);
      }
      const breathe = 0.9 + 0.1 * Math.sin(r.phase * 0.5 + r.baseAlpha);
      const want = strength * 0.06 * INTENSITY * r.baseAlpha * breathe;
      r.img.setAlpha(r.img.alpha + (want - r.img.alpha) * Math.min(1, dt * 1.3));
    }

    if (this._sunDust) {
      // Sunny + daylight only — never emit dust under clouds.
      this._sunDust.emitting = strength > 0.45 && this._weather === 'sunny';
    }
  }

  destroy() {
    this._active = false;
    this._clearLightningTimers();
    hardStop(this._rainFar);
    hardStop(this._rainNear);
    hardStop(this._clouds);
    hardStop(this._windPuffs);
    hardStop(this._sunDust);
    this._rainFar?.destroy();
    this._rainNear?.destroy();
    this._clouds?.destroy();
    this._windPuffs?.destroy();
    this._dim?.destroy();
    this._sunDust?.destroy();
    for (const s of this._shadows) s.img?.destroy();
    for (const r of this._rays) r.img?.destroy();
    this._shadows = [];
    this._rays = [];
    this._rainFar = this._rainNear = this._clouds = this._windPuffs = this._dim = null;
    this._sunDust = null;
  }
}
