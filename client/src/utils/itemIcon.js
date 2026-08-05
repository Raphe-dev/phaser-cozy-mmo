/**
 * Shared item icon styles for Vue HUD / modals.
 * Falls back to a letter-tile SVG when sprite sheet/frame is missing.
 */
import { toolTierTooltipLines } from '@shared/constants/actions.js';

/** Sprite sheet metadata for CSS background cropping. */
export const ITEM_SHEETS = {
  items:      { url: '/assets/assets/ui/items.png',            cols: 10, fw: 16, fh: 16, scale: 2 },
  seeds:      { url: '/assets/assets/farming/seeds.png',       cols:  7, fw: 16, fh: 16, scale: 2 },
  tools:      { url: '/assets/assets/farming/tools.png',       cols: 18, fw: 32, fh: 32, scale: 1 },
  farm_tools: { url: '/assets/assets/farming/farm_tools.png', cols:  5, fw: 32, fh: 32, scale: 1 },
};

const TYPE_PLACEHOLDER_COLOR = {
  crop: '#4ade80', seed: '#a3e635', resource: '#fbbf24',
  tool: '#60a5fa', weapon: '#f87171', animal_product: '#facc15',
  misc: '#9ca3af', consumable: '#86efac', animal: '#f9a8d4',
};

/**
 * Data-URI SVG used when no spritesheet frame is available.
 * @param {string} letter
 * @param {string} fill
 */
function placeholderUri(letter, fill = '#6b7280') {
  const ch = (letter || '?').toString().slice(0, 1).toUpperCase();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">` +
    `<rect width="32" height="32" rx="4" fill="#1f2937" stroke="${fill}" stroke-width="2"/>` +
    `<text x="16" y="22" text-anchor="middle" fill="${fill}" ` +
    `font-size="16" font-family="system-ui,sans-serif" font-weight="700">${ch}</text>` +
    `</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/**
 * CSS style object for an item icon box (use on a plain <div>).
 * @param {{ spriteKey?: string, spriteFrame?: number, name?: string, type?: string, tier?: number }|null|undefined} def
 * @param {number} [scale=1]  multiplies sheet scale
 * @returns {Record<string, string|number>}
 */
export function iconStyle(def, scale = 1) {
  const baseBox = (w, h, extra = {}) => ({
    width:  `${w}px`,
    height: `${h}px`,
    flexShrink: 0,
    imageRendering: 'pixelated',
    backgroundRepeat: 'no-repeat',
    ...extra,
  });

  if (!def) {
    return baseBox(32 * scale, 32 * scale, {
      backgroundImage: placeholderUri('?'),
      backgroundSize: '100% 100%',
    });
  }

  const s = ITEM_SHEETS[def.spriteKey];
  if (!s || def.spriteFrame == null || def.spriteFrame < 0) {
    const fill = TYPE_PLACEHOLDER_COLOR[def.type] || '#9ca3af';
    const letter = def.name?.[0] || def.id?.[0] || '?';
    return baseBox(32 * scale, 32 * scale, {
      backgroundImage: placeholderUri(letter, fill),
      backgroundSize: '100% 100%',
    });
  }

  const col = def.spriteFrame % s.cols;
  const row = Math.floor(def.spriteFrame / s.cols);
  const sc  = s.scale * scale;
  return baseBox(s.fw * sc, s.fh * sc, {
    backgroundImage:    `url(${s.url})`,
    backgroundSize:     `${s.fw * s.cols * sc}px auto`,
    backgroundPosition: `-${col * s.fw * sc}px -${row * s.fh * sc}px`,
  });
}

/**
 * Extra tooltip lines (heal, desc, tool tier bonuses).
 * @param {object|null|undefined} def
 * @returns {string[]}
 */
export function tooltipLines(def) {
  if (!def) return [];
  const lines = [];
  if (def.healHp)     lines.push(`❤️ +${def.healHp} HP`);
  if (def.healEnergy) lines.push(`⚡ +${def.healEnergy} Energy`);
  lines.push(...toolTierTooltipLines(def));
  if (def.desc)       lines.push(def.desc);
  return lines;
}

/**
 * Optional tier badge label for hotbar / inventory corners.
 * @param {{ tier?: number, toolFamily?: string }|null|undefined} def
 * @returns {string|null}
 */
export function tierBadge(def) {
  if (!def?.toolFamily) return null;
  const t = Number(def.tier) || 0;
  if (t <= 1) return null;
  return `T${t}`;
}
