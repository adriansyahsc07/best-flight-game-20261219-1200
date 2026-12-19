// refits.js — the hangar between sorties: 12 refits bought with sortie points,
// the archipelago map with strip status, and the season log. This screen is the
// progression the title promises, so it shows all twelve, owned or not.

import { ISLANDS } from './terrain.js';
import { SORTIES } from './missions.js';

export const REFITS = [
  { id: 'ashFilter', name: 'Ash intake filters', cost: 140, desc: 'Ash damage and heat cut by 62%.' },
  { id: 'bigTank', name: 'Long-range tank', cost: 160, desc: 'Tank 180 L instead of 130 L.' },
  { id: 'stolFlaps', name: 'STOL flap kit', cost: 150, desc: 'Stall speed down 9 kt for short strips.' },
  { id: 'stripLights', name: 'Strip light kit', cost: 90, desc: 'Brighter approach lights, earlier flare cue.' },
  { id: 'roughTyres', name: 'Rough-field tyres', cost: 110, desc: 'Stronger brakes, softer hard landings.' },
  { id: 'radioBeacon', name: 'Radio beacon', cost: 100, desc: 'Objective marker shows range and bearing.' },
  { id: 'leanMixture', name: 'Lean-mixture rig', cost: 130, desc: 'Fuel burn down 18% at every throttle.' },
  { id: 'cargoRack', name: 'Cargo rack & chute', cost: 120, desc: 'Crates fall straighter, bigger drop window.' },
  { id: 'stretcherBay', name: 'Stretcher bay', cost: 170, desc: 'Medevac loading twice as fast, +care bonus.' },
  { id: 'heatShield', name: 'Engine heat shields', cost: 150, desc: 'Redline heat cooks the engines half as fast.' },
  { id: 'gpsPlotter', name: 'GPS plotter', cost: 190, desc: 'Ash pall edge drawn on the HUD compass.' },
  { id: 'rescuePaint', name: 'Rescue hi-vis paint', cost: 80, desc: 'Villages spot you sooner; morale +10/sortie.' },
];

export function newSeason() {
  return {
    sortieIndex: 0,
    points: 150,
    owned: new Set(),
    log: [],
    rescued: 0,
    cratesDropped: 0,
    ringsFlown: 0,
    bestLanding: null,
  };
}

export function applyRefit(season, refitId) {
  const refit = REFITS.find((r) => r.id === refitId);
  if (!refit || season.owned.has(refitId)) return { ok: false, why: 'already fitted' };
  if (season.points < refit.cost) return { ok: false, why: 'not enough points' };
  season.points -= refit.cost;
  season.owned.add(refitId);
  season.log.push(`Refit fitted: ${refit.name} (−${refit.cost} pts).`);
  return { ok: true, refit };
}

export function modsFromSeason(season) {
  const has = (id) => season.owned.has(id);
  return {
    ashFilter: has('ashFilter'),
    stolFlaps: has('stolFlaps'),
    leanMixture: has('leanMixture'),
    radioBeacon: has('radioBeacon'),
    cargoRack: has('cargoRack'),
    stretcherBay: has('stretcherBay'),
    heatShield: has('heatShield'),
    gpsPlotter: has('gpsPlotter'),
    stripLights: has('stripLights'),
    tankLitres: has('bigTank') ? 180 : 130,
  };
}

export function seasonLog(season) {
  return season.log.slice(-6);
}

// ---- hangar screen -------------------------------------------------------
// Drawn over a dimmed dusk backdrop: title, points, the 12 refit cards in two
// columns, the island map with open/closed strips, and the season log.
export function drawHangarScreen(ctx, w, h, season, closedStrips, hoverIndex, message) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#141c33');
  grad.addColorStop(0.6, '#33233c');
  grad.addColorStop(1, '#5c2e2c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Ember glow low on the horizon, ash specks drifting.
  const glow = ctx.createRadialGradient(w * 0.82, h * 1.02, 10, w * 0.82, h * 1.02, w * 0.55);
  glow.addColorStop(0, 'rgba(255,140,64,0.5)');
  glow.addColorStop(1, 'rgba(255,140,64,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd9a0';
  ctx.font = `800 ${Math.round(h * 0.052)}px system-ui, sans-serif`;
  ctx.fillText('EMBERLINE', w * 0.035, h * 0.085);
  ctx.fillStyle = '#f3e7d3';
  ctx.font = `600 ${Math.round(h * 0.026)}px system-ui, sans-serif`;
  const next = SORTIES[season.sortieIndex];
  ctx.fillText(
    next ? `Hangar — before Sortie ${next.n}/8: ${next.title}` : 'Season complete — every strip that could be saved, was.',
    w * 0.035, h * 0.125,
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8ff5d2';
  ctx.font = `800 ${Math.round(h * 0.04)}px system-ui, sans-serif`;
  ctx.fillText(`${season.points} PTS`, w * 0.965, h * 0.085);
  ctx.fillStyle = '#f3e7d3';
  ctx.font = `600 ${Math.round(h * 0.024)}px system-ui, sans-serif`;
  ctx.fillText(`${season.rescued} rescued · ${season.cratesDropped} crates · ${season.ringsFlown} rings`, w * 0.965, h * 0.125);
  ctx.textAlign = 'left';

  if (next) {
    ctx.fillStyle = 'rgba(10,14,26,0.72)';
    roundRect(ctx, w * 0.035, h * 0.145, w * 0.60, h * 0.085, 10);
    ctx.fill();
    ctx.fillStyle = '#ffb26b';
    ctx.font = `700 ${Math.round(h * 0.025)}px system-ui, sans-serif`;
    ctx.fillText(`NEXT SORTIE ${next.n} — ${next.type.toUpperCase()} TO ${next.to} · ${next.reward} PTS`, w * 0.05, h * 0.178);
    ctx.fillStyle = '#f3e7d3';
    ctx.font = `500 ${Math.round(h * 0.023)}px system-ui, sans-serif`;
    wrapText(ctx, next.brief, w * 0.05, h * 0.208, w * 0.57, h * 0.03);
  }

  // Twelve refit cards, two columns of six.
  const cardW = w * 0.295;
  const cardH = h * 0.096;
  const x0 = w * 0.035;
  const y0 = h * 0.252;
  REFITS.forEach((refit, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = x0 + col * (cardW + w * 0.012);
    const y = y0 + row * (cardH + h * 0.012);
    const owned = season.owned.has(refit.id);
    const afford = season.points >= refit.cost;
    ctx.fillStyle = owned ? 'rgba(24,64,52,0.88)' : i === hoverIndex ? 'rgba(66,52,44,0.95)' : 'rgba(14,18,32,0.85)';
    roundRect(ctx, x, y, cardW, cardH, 9);
    ctx.fill();
    ctx.strokeStyle = owned ? '#3fd9a4' : afford ? 'rgba(255,178,107,0.65)' : 'rgba(160,160,170,0.35)';
    ctx.lineWidth = i === hoverIndex ? 2.5 : 1.2;
    ctx.stroke();
    ctx.fillStyle = owned ? '#8ff5d2' : '#ffd9a0';
    ctx.font = `700 ${Math.round(h * 0.024)}px system-ui, sans-serif`;
    ctx.fillText(`${i + 1}. ${refit.name}`, x + 12, y + h * 0.034);
    ctx.textAlign = 'right';
    ctx.fillStyle = owned ? '#3fd9a4' : afford ? '#ffb26b' : '#9aa3b2';
    ctx.fillText(owned ? 'FITTED' : `${refit.cost}`, x + cardW - 12, y + h * 0.034);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(243,231,211,0.88)';
    ctx.font = `500 ${Math.round(h * 0.021)}px system-ui, sans-serif`;
    ctx.fillText(refit.desc, x + 12, y + h * 0.068);
  });

  drawArchipelagoMap(ctx, w * 0.665, h * 0.145, w * 0.30, h * 0.47, closedStrips, next);
  drawSeasonLog(ctx, w * 0.665, h * 0.635, w * 0.30, h * 0.24, season);

  ctx.fillStyle = '#f3e7d3';
  ctx.font = `600 ${Math.round(h * 0.024)}px system-ui, sans-serif`;
  ctx.fillText(message || 'Click a refit to fit it · ENTER flies the sortie · F plans fuel', w * 0.035, h * 0.965);
}

function drawArchipelagoMap(ctx, x, y, w, h, closedStrips, nextSortie) {
  ctx.fillStyle = 'rgba(10,20,34,0.88)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(143,245,210,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  const px = (wx) => x + w * (0.5 + wx / 8600);
  const py = (wz) => y + h * (0.57 + wz / 8600);
  // Sea shading and the ash pall creeping from Mount Asha.
  const pall = ctx.createRadialGradient(px(150), py(-3050), 6, px(150), py(-3050), w * 0.52);
  pall.addColorStop(0, 'rgba(150,140,140,0.45)');
  pall.addColorStop(1, 'rgba(150,140,140,0)');
  ctx.fillStyle = pall;
  ctx.fillRect(x, y, w, h);
  const labels = [];
  for (const island of ISLANDS) {
    const cx = px(island.x);
    const cy = py(island.z);
    const r = Math.max(11, island.radius / 9200 * w);
    const cone = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    cone.addColorStop(0, '#e8905a');
    cone.addColorStop(0.16, '#9a6248');
    cone.addColorStop(0.48, '#5f5a4c');
    cone.addColorStop(0.80, '#4d6b4a');
    cone.addColorStop(1, 'rgba(77,107,74,0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    const closed = closedStrips.has(island.short);
    const labelX = Math.max(x + w * 0.20, Math.min(x + w * 0.80, cx));
    labels.push({ island, closed, labelX, labelY: cy + r + h * 0.02 });
    if (nextSortie && nextSortie.to === island.short) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  for (const { island, closed, labelX, labelY } of labels) {
    ctx.fillStyle = 'rgba(8,14,24,0.78)';
    roundRect(ctx, labelX - w * 0.17, labelY - h * 0.012, w * 0.34, h * 0.105, 6);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = closed ? '#ff7a6b' : '#f3e7d3';
    ctx.font = `700 ${Math.round(h * 0.045)}px system-ui, sans-serif`;
    ctx.fillText(island.name, labelX, labelY + h * 0.042);
    ctx.font = `600 ${Math.round(h * 0.034)}px system-ui, sans-serif`;
    ctx.fillStyle = closed ? '#ff7a6b' : '#8ff5d2';
    ctx.fillText(island.home ? 'HOME STRIP' : closed ? 'STRIP CLOSED — ASH' : 'STRIP OPEN', labelX, labelY + h * 0.085);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = 'rgba(8,14,24,0.82)';
  roundRect(ctx, x + 8, y + 8, w * 0.62, h * 0.085, 7);
  ctx.fill();
  ctx.fillStyle = '#8ff5d2';
  ctx.font = `700 ${Math.round(h * 0.052)}px system-ui, sans-serif`;
  ctx.fillText('6 VOLCANIC ISLANDS', x + 16, y + h * 0.068);
}

function drawSeasonLog(ctx, x, y, w, h, season) {
  ctx.fillStyle = 'rgba(10,14,26,0.85)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.fillStyle = '#ffd9a0';
  ctx.font = `700 ${Math.round(h * 0.085)}px system-ui, sans-serif`;
  ctx.fillText('SEASON LOG — 8 SORTIES', x + 14, y + h * 0.14);
  ctx.font = `500 ${Math.round(h * 0.072)}px system-ui, sans-serif`;
  const lines = seasonLog(season);
  if (!lines.length) lines.push('No sorties flown yet. The ash is already moving.');
  lines.forEach((line, i) => {
    ctx.fillStyle = 'rgba(243,231,211,0.92)';
    ctx.fillText(line.length > 52 ? line.slice(0, 51) + '…' : line, x + 14, y + h * (0.27 + i * 0.115));
  });
  // Sortie pips: flown, current, to come.
  SORTIES.forEach((s, i) => {
    const cx = x + 18 + i * (w - 36) / 7;
    const cy = y + h * 0.90;
    ctx.fillStyle = i < season.sortieIndex ? '#3fd9a4' : i === season.sortieIndex ? '#ffd166' : 'rgba(200,200,210,0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}
