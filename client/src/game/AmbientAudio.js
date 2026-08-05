/**
 * Soft ambient beds via Web Audio (no asset files required).
 * Levels react to weather + day/night. Gracefully no-ops if AudioContext blocked.
 */
import { isWetWeather } from '@shared/constants/weather.js';

let _ctx = null;
let _master = null;
let _rain = null;
let _wind = null;
let _birds = null;
let _night = null;
let _started = false;
let _lastKey = '';

function ensureCtx() {
  if (_ctx) return _ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    _ctx = new AC();
    _master = _ctx.createGain();
    _master.gain.value = 0.22;
    _master.connect(_ctx.destination);
  } catch {
    return null;
  }
  return _ctx;
}

/** Soft filtered noise buffer (rain / wind base). */
function makeNoiseBuffer(ctx, seconds = 2) {
  const len = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function startNoiseLayer(filterType, filterFreq, gainValue) {
  const ctx = ensureCtx();
  if (!ctx || !_master) return null;
  const src = ctx.createBufferSource();
  src.buffer = makeNoiseBuffer(ctx, 2.5);
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(_master);
  src.start();
  return { src, filter, gain, target: gainValue };
}

function startToneLayer(freq, type, gainValue) {
  const ctx = ensureCtx();
  if (!ctx || !_master) return null;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = freq * 3;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(_master);
  osc.start();
  return { osc, filter, gain, target: gainValue };
}

function ramp(layer, to, seconds = 1.2) {
  if (!layer?.gain || !_ctx) return;
  const g = layer.gain.gain;
  const now = _ctx.currentTime;
  g.cancelScheduledValues(now);
  g.setValueAtTime(g.value, now);
  g.linearRampToValueAtTime(Math.max(0, to), now + seconds);
}

function ensureLayers() {
  if (_started) return;
  if (!ensureCtx()) return;
  _rain  = startNoiseLayer('lowpass', 900, 0.14);
  _wind  = startNoiseLayer('highpass', 400, 0.08);
  _birds = startToneLayer(520, 'sine', 0.012);
  _night = startToneLayer(180, 'sine', 0.018);
  // Second bird partial
  if (_birds) {
    const ctx = _ctx;
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 780;
    const g2 = ctx.createGain();
    g2.gain.value = 0.4;
    osc2.connect(g2);
    g2.connect(_birds.gain);
    osc2.start();
    _birds.osc2 = osc2;
  }
  _started = true;
}

/**
 * Update ambient mix. Safe to call every second or on weather change.
 * @param {{ weather: string, timeOfDay: number }} state
 */
export function setAmbientState(state = {}) {
  const weather = state.weather || 'sunny';
  const tod = Number(state.timeOfDay) || 0.5;
  const night = tod >= 0.82 || tod < 0.18;
  const wet = isWetWeather(weather);
  const storm = weather === 'storm';
  const key = `${weather}|${night ? 'n' : 'd'}`;
  if (key === _lastKey && _started) return;
  _lastKey = key;

  ensureLayers();
  if (!_started) return;

  // Resume context on first user-gesture path (may still be suspended).
  if (_ctx?.state === 'suspended') {
    _ctx.resume().catch(() => {});
  }

  // Rain bed
  ramp(_rain, wet ? (storm ? 0.16 : 0.1) : 0, 1.4);
  // Wind bed (storm / rain / windy cloudy)
  const windGain =
    storm ? 0.1 : wet ? 0.05 : weather === 'cloudy' ? 0.03 : 0.012;
  ramp(_wind, windGain, 1.6);
  // Day birds (soft) — only clear days
  ramp(_birds, (!night && weather === 'sunny') ? 0.014 : 0, 2);
  // Night pad
  ramp(_night, night && !storm ? 0.02 : 0, 2);
}

/** Unlock / resume audio after a click (call once from first pointerdown). */
export function unlockAmbientAudio() {
  const ctx = ensureCtx();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  ensureLayers();
}

export function stopAmbientAudio() {
  try {
    _rain?.src?.stop();
    _wind?.src?.stop();
    _birds?.osc?.stop();
    _birds?.osc2?.stop();
    _night?.osc?.stop();
  } catch { /* ok */ }
  _rain = _wind = _birds = _night = null;
  _started = false;
  _lastKey = '';
  if (_ctx) {
    try { _ctx.close(); } catch { /* ok */ }
    _ctx = null;
    _master = null;
  }
}
