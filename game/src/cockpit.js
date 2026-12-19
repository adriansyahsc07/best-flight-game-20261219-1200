// cockpit.js — the lit instrument panel: six round gauges (attitude, airspeed,
// altimeter, heading, fuel, engine temperature) under a glareshield, windshield
// pillars, and warning lamps. Instruments that look flown, not drawn: worn faces,
// amber backlight, needles with shadows.

import { clamp } from './renderer.js';
import { altitudeFt, headingDeg } from './flight-model.js';
import { roundRect } from './refits.js';

// Full cockpit overlay. The world shows through the windshield above the panel;
// call after rendering the scene without the aircraft model.
export function drawLitGaugePanel(ctx, w, h, plane, tankLitres, time) {
  const panelTop = h * 0.615;
  // Windshield pillars and roof.
  ctx.fillStyle = '#171a20';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w * 0.055, 0); ctx.lineTo(w * 0.16, panelTop); ctx.lineTo(0, panelTop);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0); ctx.lineTo(w * 0.945, 0); ctx.lineTo(w * 0.84, panelTop); ctx.lineTo(w, panelTop);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.045);
  ctx.fillRect(w * 0.497, 0, w * 0.006, panelTop * 0.30); // centre post

  // Glareshield and panel body with a worn-metal gradient.
  const grad = ctx.createLinearGradient(0, panelTop, 0, h);
  grad.addColorStop(0, '#2b2f38');
  grad.addColorStop(0.16, '#1d2027');
  grad.addColorStop(1, '#101216');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.10, panelTop);
  ctx.lineTo(w * 0.90, panelTop);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a3f4a';
  ctx.fillRect(w * 0.10, panelTop, w * 0.80, 5);

  // Six gauges in two rows of three, centred like a real twin panel.
  const r = h * 0.078;
  const cols = [w * 0.335, w * 0.5, w * 0.665];
  const rows = [h * 0.748, h * 0.918];
  renderArtificialHorizon(ctx, cols[0], rows[0], r, plane);
  drawGauge(ctx, cols[1], rows[0], r, {
    label: 'AIRSPEED', unit: 'KT', value: plane.speedKt, min: 0, max: 240,
    ticks: [0, 40, 80, 120, 160, 200, 240], redFrom: 208, greenFrom: 62, greenTo: 180,
  });
  drawGauge(ctx, cols[2], rows[0], r, {
    label: 'ALTIMETER', unit: 'FT x100', value: altitudeFt(plane) / 100, min: 0, max: 40,
    ticks: [0, 5, 10, 15, 20, 25, 30, 35, 40],
  });
  drawGauge(ctx, cols[0], rows[1], r, {
    label: 'HEADING', unit: 'DEG', value: headingDeg(plane), min: 0, max: 360,
    ticks: [0, 90, 180, 270, 360], tickLabels: ['N', 'E', 'S', 'W', 'N'],
  });
  drawGauge(ctx, cols[1], rows[1], r, {
    label: 'FUEL', unit: 'LITRES', value: plane.fuel, min: 0, max: tankLitres,
    ticks: [0, tankLitres / 2, tankLitres], redTo: tankLitres * 0.16,
  });
  drawGauge(ctx, cols[2], rows[1], r, {
    label: 'ENG TEMP', unit: 'CHT', value: plane.heat * 100, min: 0, max: 120,
    ticks: [0, 40, 80, 100, 120], redFrom: 100, greenFrom: 30, greenTo: 92,
  });

  // Warning lamps along the glareshield: STALL, ASH, HEAT, FUEL.
  const lamps = [
    { text: 'STALL', on: plane.stalling, color: '#ff5148' },
    { text: 'ASH', on: plane.inAsh > 0.18, color: '#ffb26b' },
    { text: 'HEAT', on: plane.heat > 0.97, color: '#ff5148' },
    { text: 'FUEL', on: plane.fuel < tankLitres * 0.16, color: '#ffd166' },
  ];
  lamps.forEach((lamp, i) => {
    const x = w * 0.5 + (i - 1.5) * w * 0.085;
    const y = panelTop + h * 0.027;
    const lit = lamp.on && Math.sin(time * 7) > -0.4;
    ctx.fillStyle = lit ? lamp.color : 'rgba(70,74,84,0.9)';
    roundRect(ctx, x - w * 0.036, y - h * 0.016, w * 0.072, h * 0.032, 5);
    ctx.fill();
    ctx.fillStyle = lit ? '#1a1206' : 'rgba(220,224,232,0.55)';
    ctx.font = `800 ${Math.round(h * 0.021)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(lamp.text, x, y + h * 0.008);
  });
  ctx.textAlign = 'left';

  // Yoke hint at the bottom centre, turning with roll.
  ctx.save();
  ctx.translate(w * 0.5, h * 1.07);
  ctx.rotate(plane.roll * 0.55);
  ctx.strokeStyle = '#0c0e12';
  ctx.lineWidth = h * 0.022;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.062, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();
}

// Attitude indicator: sky/ground ball that rolls and pitches with the aircraft.
export function renderArtificialHorizon(ctx, cx, cy, r, plane) {
  gaugeBezel(ctx, cx, cy, r);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.15;
  const sky = ctx.createLinearGradient(0, -r, 0, pitchPx);
  sky.addColorStop(0, '#3d6ea8');
  sky.addColorStop(1, '#9fc4e0');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 1.4 + pitchPx);
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(-r * 1.4, pitchPx, r * 2.8, r * 1.4);
  ctx.fillStyle = '#f5f2e8';
  ctx.fillRect(-r * 1.4, pitchPx - 1.5, r * 2.8, 3);
  ctx.strokeStyle = 'rgba(245,242,232,0.85)';
  ctx.lineWidth = 2;
  for (const dy of [-0.45, -0.22, 0.22, 0.45]) {
    const len = Math.abs(dy) > 0.3 ? r * 0.34 : r * 0.5;
    ctx.beginPath();
    ctx.moveTo(-len, pitchPx + dy * r);
    ctx.lineTo(len, pitchPx + dy * r);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy);
  ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy);
  ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  gaugeLabel(ctx, cx, cy + r * 0.30, r, 'ATTITUDE', '');
}

function gaugeBezel(ctx, cx, cy, r) {
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.2, cx, cy, r);
  grad.addColorStop(0, '#4a505e');
  grad.addColorStop(0.85, '#23262e');
  grad.addColorStop(1, '#0e1013');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  const face = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 0.88);
  face.addColorStop(0, '#22262f');
  face.addColorStop(1, '#12141a');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
  ctx.fill();
  // Amber backlight wash.
  ctx.fillStyle = 'rgba(255,176,92,0.10)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
  ctx.fill();
}

function gaugeLabel(ctx, cx, cy, r, label, unit) {
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb26b';
  ctx.font = `700 ${Math.max(8, Math.round(r * 0.15))}px system-ui, sans-serif`;
  ctx.fillText(label, cx, cy + r * 0.36);
  if (unit) {
    ctx.fillStyle = 'rgba(243,231,211,0.75)';
    ctx.font = `600 ${Math.max(8, Math.round(r * 0.17))}px system-ui, sans-serif`;
    ctx.fillText(unit, cx, cy + r * 0.56);
  }
  ctx.textAlign = 'left';
}

// A round dial with tick ring, coloured arcs, needle and hub.
export function drawGauge(ctx, cx, cy, r, spec) {
  gaugeBezel(ctx, cx, cy, r);
  const start = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  const angleOf = (v) => start + clamp((v - spec.min) / (spec.max - spec.min), 0, 1) * sweep;
  const arc = (from, to, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.74, angleOf(from), angleOf(to));
    ctx.stroke();
  };
  if (spec.greenFrom !== undefined) arc(spec.greenFrom, spec.greenTo, 'rgba(63,217,164,0.85)', r * 0.09);
  if (spec.redFrom !== undefined) arc(spec.redFrom, spec.max, 'rgba(255,81,72,0.9)', r * 0.09);
  if (spec.redTo !== undefined) arc(spec.min, spec.redTo, 'rgba(255,81,72,0.9)', r * 0.09);
  ctx.textAlign = 'center';
  spec.ticks.forEach((tick, i) => {
    const a = angleOf(tick);
    const x0 = cx + Math.cos(a) * r * 0.66;
    const y0 = cy + Math.sin(a) * r * 0.66;
    const x1 = cx + Math.cos(a) * r * 0.80;
    const y1 = cy + Math.sin(a) * r * 0.80;
    ctx.strokeStyle = '#f3e7d3';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    const label = spec.tickLabels ? spec.tickLabels[i] : String(Math.round(tick));
    ctx.fillStyle = '#f3e7d3';
    ctx.font = `700 ${Math.max(9, Math.round(r * 0.20))}px system-ui, sans-serif`;
    ctx.fillText(label, cx + Math.cos(a) * r * 0.57, cy + Math.sin(a) * r * 0.57 + r * 0.07);
  });
  ctx.textAlign = 'left';
  // Needle with a soft shadow, then the hub.
  const a = angleOf(spec.value);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.moveTo(cx + 2, cy + 3);
  ctx.lineTo(cx + Math.cos(a) * r * 0.72 + 2, cy + Math.sin(a) * r * 0.72 + 3);
  ctx.stroke();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = r * 0.055;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * r * 0.16, cy - Math.sin(a) * r * 0.16);
  ctx.lineTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
  ctx.stroke();
  ctx.fillStyle = '#e8e2d4';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.10, 0, Math.PI * 2);
  ctx.fill();
  gaugeLabel(ctx, cx, cy, r, spec.label, spec.unit);
}
