// hud.js — what the pilot reads at a glance: big ALT / SPD / HDG numerals that
// survive being shrunk, a heading tape, mission banner, objective marker with
// range, fuel / ash-damage / engine-heat bars, and the divert-or-push call.

import { clamp } from './renderer.js';
import { altitudeFt, headingDeg } from './flight-model.js';
import { fuelState } from './weather.js';
import { roundRect, wrapText } from './refits.js';

const INK = '#f7efdd';
const AMBER = '#ffb26b';
const MINT = '#8ff5d2';
const RED = '#ff6b5e';

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(8,12,22,${alpha})`;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,160,0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

// The three numbers criterion one asks for, large enough to read at 768x480.
export function drawAltitudeSpeedHeading(ctx, w, h, plane) {
  const boxW = w * 0.135;
  const boxH = h * 0.115;
  const y = h * 0.30;
  drawBigNumber(ctx, w * 0.022, y, boxW, boxH, 'ALT', altitudeFt(plane).toLocaleString('en-US'), 'FT');
  drawBigNumber(ctx, w - w * 0.022 - boxW, y, boxW, boxH, 'SPD', String(Math.round(plane.speedKt)), 'KT');
  // Vertical speed under the altimeter, throttle under the speed.
  ctx.font = `700 ${Math.round(h * 0.026)}px system-ui, sans-serif`;
  ctx.fillStyle = Math.abs(plane.verticalFpm) > 900 ? RED : MINT;
  const vs = `${plane.verticalFpm >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(plane.verticalFpm))} FPM`;
  ctx.fillText(vs, w * 0.032, y + boxH + h * 0.04);
  ctx.textAlign = 'right';
  ctx.fillStyle = AMBER;
  ctx.fillText(`THR ${Math.round(plane.throttle * 100)}%`, w - w * 0.032, y + boxH + h * 0.04);
  ctx.textAlign = 'left';
  drawHeadingTape(ctx, w, h, plane);
}

function drawBigNumber(ctx, x, y, w, h, label, value, unit) {
  panel(ctx, x, y, w, h, 0.66);
  ctx.fillStyle = AMBER;
  ctx.font = `800 ${Math.round(h * 0.24)}px system-ui, sans-serif`;
  ctx.fillText(label, x + w * 0.09, y + h * 0.30);
  ctx.fillStyle = INK;
  ctx.font = `800 ${Math.round(h * 0.46)}px ui-monospace, monospace`;
  ctx.fillText(value, x + w * 0.09, y + h * 0.80);
  ctx.fillStyle = MINT;
  ctx.font = `700 ${Math.round(h * 0.22)}px system-ui, sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(unit, x + w * 0.93, y + h * 0.80);
  ctx.textAlign = 'left';
}

export function drawHeadingTape(ctx, w, h, plane) {
  const tapeW = w * 0.30;
  const x = (w - tapeW) / 2;
  const y = h * 0.022;
  const tapeH = h * 0.062;
  panel(ctx, x, y, tapeW, tapeH, 0.66);
  const hdg = headingDeg(plane);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 4, y + 2, tapeW - 8, tapeH - 4);
  ctx.clip();
  ctx.textAlign = 'center';
  const base = Math.round(hdg / 10) * 10;
  for (let d = -60; d <= 60; d += 10) {
    const deg = ((base + d) % 360 + 360) % 360;
    const px = w / 2 + ((base + d - hdg) / 60) * (tapeW / 2);
    const cardinal = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg];
    ctx.fillStyle = cardinal ? '#ffd166' : 'rgba(247,239,221,0.8)';
    ctx.font = `800 ${Math.round(h * (cardinal ? 0.032 : 0.024))}px system-ui, sans-serif`;
    ctx.fillText(cardinal || String(deg / 10).padStart(2, '0'), px, y + tapeH * 0.62);
    ctx.fillRect(px - 1, y + tapeH * 0.72, 2, tapeH * 0.2);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + tapeH + 2);
  ctx.lineTo(w / 2 + 8, y + tapeH + 2);
  ctx.lineTo(w / 2, y + tapeH + 13);
  ctx.closePath();
  ctx.fill();
  ctx.font = `800 ${Math.round(h * 0.03)}px ui-monospace, monospace`;
  ctx.fillText(`HDG ${String(hdg).padStart(3, '0')}°`, w / 2, y + tapeH + h * 0.045);
  ctx.textAlign = 'left';
}

// Mission banner top-left: sortie, goal, and the next thing to do.
export function drawMissionBanner(ctx, w, h, run, objective) {
  const bw = w * 0.325;
  panel(ctx, w * 0.022, h * 0.022, bw, h * 0.135, 0.68);
  ctx.fillStyle = AMBER;
  ctx.font = `800 ${Math.round(h * 0.026)}px system-ui, sans-serif`;
  ctx.fillText(`SORTIE ${run.sortie.n}/8 — ${run.sortie.title.toUpperCase()}`, w * 0.038, h * 0.062);
  ctx.fillStyle = INK;
  ctx.font = `700 ${Math.round(h * 0.027)}px system-ui, sans-serif`;
  ctx.fillText(objective ? objective.label : 'SORTIE COMPLETE', w * 0.038, h * 0.100);
  ctx.fillStyle = MINT;
  ctx.font = `600 ${Math.round(h * 0.023)}px system-ui, sans-serif`;
  const kind = { medevac: 'MEDEVAC PICKUP', drop: 'SUPPLY DROP', survey: 'RING SURVEY' }[run.sortie.type];
  ctx.fillText(`${kind} · ${run.sortie.reward} PTS · WIND ${run.wind.fromDeg}°/${run.wind.kt.toFixed(0)}KT`, w * 0.038, h * 0.136);
}

// Fuel, ash damage and engine heat as three labelled bars bottom-left; the
// decision trio the whole game turns on.
export function drawDecisionBars(ctx, w, h, plane, tankLitres) {
  const bw = w * 0.235;
  const x = w * 0.022;
  const y = h * 0.795;
  panel(ctx, x, y, bw, h * 0.175, 0.68);
  const fuel = fuelState(plane, tankLitres);
  bar(ctx, x + 14, y + h * 0.030, bw - 28, h * 0.026,
    `FUEL ${Math.round(plane.fuel)}L`, fuel.frac, fuel.danger ? RED : '#ffd166');
  bar(ctx, x + 14, y + h * 0.082, bw - 28, h * 0.026,
    `ASH DAMAGE ${Math.round(plane.damage)}%`, plane.damage / 100,
    plane.damage > 55 ? RED : plane.damage > 28 ? AMBER : MINT);
  bar(ctx, x + 14, y + h * 0.134, bw - 28, h * 0.026,
    `ENGINE HEAT ${Math.round(plane.heat * 100)}%`, clamp(plane.heat / 1.15, 0, 1),
    plane.heat > 0.97 ? RED : plane.heat > 0.8 ? AMBER : MINT);
  if (plane.inAsh > 0.18) {
    ctx.fillStyle = RED;
    ctx.font = `800 ${Math.round(h * 0.026)}px system-ui, sans-serif`;
    ctx.fillText('⚠ IN ASH — ENGINES EATING GRIT', x + 4, y - h * 0.018);
  }
}

function bar(ctx, x, y, w, h, label, frac, color) {
  ctx.fillStyle = INK;
  ctx.font = `700 ${Math.round(h * 0.92)}px system-ui, sans-serif`;
  ctx.fillText(label, x, y + h * 0.15);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, x, y + h * 0.38, w, h * 0.52, 4);
  ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, x, y + h * 0.38, Math.max(4, w * clamp(frac, 0, 1)), h * 0.52, 4);
  ctx.fill();
}

// Diamond marker over the current objective with range in kilometres.
export function drawObjectiveMarker(ctx, w, h, project, objective, plane, beacon) {
  if (!objective) return;
  const target = [objective.x, objective.y ?? 60, objective.z];
  const p = project(target);
  const dist = Math.hypot(objective.x - plane.pos[0], objective.z - plane.pos[2]);
  const label = beacon || dist < 2600 ? `${(dist / 1000).toFixed(1)} KM` : '';
  if (p.behind) {
    // Edge arrow pointing the way around.
    ctx.fillStyle = '#ffd166';
    ctx.font = `800 ${Math.round(h * 0.034)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('◆ TURN TO OBJECTIVE ◆', w / 2, h * 0.20);
    ctx.textAlign = 'left';
    return;
  }
  const x = clamp(p.x, 40, w - 40);
  const y = clamp(p.y, 60, h - 90);
  const pulse = 13 + Math.sin(performance.now() / 240) * 2.5;
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y - pulse);
  ctx.lineTo(x + pulse, y);
  ctx.lineTo(x, y + pulse);
  ctx.lineTo(x - pulse, y);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(x, y, 3.4, 0, Math.PI * 2);
  ctx.fill();
  if (label) {
    ctx.font = `800 ${Math.round(h * 0.027)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,12,22,0.7)';
    const tw = ctx.measureText(label).width + 18;
    roundRect(ctx, x - tw / 2, y + pulse + 6, tw, h * 0.042, 7);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.fillText(label, x, y + pulse + 6 + h * 0.031);
    ctx.textAlign = 'left';
  }
}

// Centre warnings: stall, overspeed, gear, flare cue with live sink rate.
export function drawFlightWarnings(ctx, w, h, plane, flareCue) {
  ctx.textAlign = 'center';
  if (plane.stalling && !plane.onGround) {
    banner(ctx, w, h * 0.185, 'STALL — NOSE DOWN, ADD POWER', RED, h);
  } else if (plane.overspeed) {
    banner(ctx, w, h * 0.185, 'OVERSPEED — THROTTLE BACK', RED, h);
  } else if (plane.fuel <= 0 && !plane.onGround) {
    banner(ctx, w, h * 0.185, 'ENGINES STARVED — GLIDE FOR A STRIP', RED, h);
  }
  if (flareCue) {
    banner(ctx, w, h * 0.205, flareCue, MINT, h);
  }
  ctx.textAlign = 'left';
}

function banner(ctx, w, y, text, color, h) {
  ctx.font = `800 ${Math.round(h * 0.034)}px system-ui, sans-serif`;
  const tw = ctx.measureText(text).width + 44;
  ctx.fillStyle = 'rgba(8,12,22,0.72)';
  roundRect(ctx, (w - tw) / 2, y - h * 0.038, tw, h * 0.058, 9);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, y + h * 0.004);
}

// The divert-or-push decision card: both choices priced in the open.
export function drawDivertOrPushCard(ctx, w, h, run, plane) {
  const cw = w * 0.56;
  const ch = h * 0.30;
  const x = (w - cw) / 2;
  const y = h * 0.24;
  ctx.fillStyle = 'rgba(10,10,18,0.88)';
  roundRect(ctx, x, y, cw, ch, 14);
  ctx.fill();
  ctx.strokeStyle = '#ffb26b';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb26b';
  ctx.font = `800 ${Math.round(h * 0.038)}px system-ui, sans-serif`;
  ctx.fillText('⚠ ASH HAS CLOSED THE STRIP AHEAD', w / 2, y + h * 0.058);
  ctx.fillStyle = INK;
  ctx.font = `600 ${Math.round(h * 0.026)}px system-ui, sans-serif`;
  ctx.fillText(
    `Fuel ${Math.round(plane.fuel)} L · ash damage ${Math.round(plane.damage)}% · heat ${Math.round(plane.heat * 100)}%`,
    w / 2, y + h * 0.098,
  );
  const bw = cw * 0.44;
  const by = y + h * 0.125;
  const bh = h * 0.145;
  choiceBox(ctx, x + cw * 0.04, by, bw, bh, '[1] DIVERT', 'Safe air, home strip.', '45% credit, whole aircraft.', MINT, h);
  choiceBox(ctx, x + cw * 0.52, by, bw, bh, '[2] PUSH THROUGH', 'Thread the ash pall.', 'Full credit, engines pay.', RED, h);
  ctx.textAlign = 'left';
}

function choiceBox(ctx, x, y, w, h, title, line1, line2, color, screenH) {
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = `800 ${Math.round(screenH * 0.034)}px system-ui, sans-serif`;
  ctx.fillText(title, x + w / 2, y + h * 0.36);
  ctx.fillStyle = INK;
  ctx.font = `600 ${Math.round(screenH * 0.024)}px system-ui, sans-serif`;
  ctx.fillText(line1, x + w / 2, y + h * 0.64);
  ctx.fillText(line2, x + w / 2, y + h * 0.88);
}

// Transient centre message (ring cleared, crate away, patients aboard...).
export function drawToast(ctx, w, h, text, sub) {
  ctx.textAlign = 'center';
  ctx.font = `800 ${Math.round(h * 0.042)}px system-ui, sans-serif`;
  const tw = Math.max(ctx.measureText(text).width, sub ? ctx.measureText(sub).width * 0.8 : 0) + 56;
  const y = h * 0.60;
  ctx.fillStyle = 'rgba(8,12,22,0.78)';
  roundRect(ctx, (w - tw) / 2, y - h * 0.05, tw, sub ? h * 0.125 : h * 0.085, 12);
  ctx.fill();
  ctx.strokeStyle = MINT;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = MINT;
  ctx.fillText(text, w / 2, y);
  if (sub) {
    ctx.fillStyle = INK;
    ctx.font = `600 ${Math.round(h * 0.026)}px system-ui, sans-serif`;
    ctx.fillText(sub, w / 2, y + h * 0.045);
  }
  ctx.textAlign = 'left';
}

export { panel as hudPanel, wrapText, INK, AMBER, MINT, RED };
