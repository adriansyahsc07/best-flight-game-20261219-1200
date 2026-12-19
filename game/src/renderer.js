// renderer.js — a small software 3D renderer: painter-sorted flat-shaded polygons,
// sprites and lines projected through a pilot camera. No library, no network, one
// deterministic frame at a time, so the same seed always renders the same picture.

export const SUN_DIR = normalize3([-0.62, 0.34, -0.71]); // low ember sun, west-northwest
export const FOG_COLOR = [232, 150, 105]; // ash-lit dusk haze every distant face melts into

export function normalize3(v) {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}

export function seededRandom(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function hashNoise(a, b) {
  let h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

// A camera is a position plus heading/pitch/roll in radians. Heading 0 faces north
// (toward -z), pitch up is positive, roll banks right when positive.
export function makeCamera(pos, heading, pitch, roll) {
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const fwd = [sh * cp, sp, -ch * cp];
  let right = [ch, 0, sh];
  let up = cross3(right, fwd);
  if (roll) {
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const r2 = [
      right[0] * cr + up[0] * sr,
      right[1] * cr + up[1] * sr,
      right[2] * cr + up[2] * sr,
    ];
    const u2 = [
      up[0] * cr - right[0] * sr,
      up[1] * cr - right[1] * sr,
      up[2] * cr - right[2] * sr,
    ];
    right = r2; up = u2;
  }
  return { pos, fwd, right, up, heading, pitch, roll };
}

export function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }

// Scene collects one frame of draw items in world space, then projects and paints
// them far-to-near. Faces carry a base colour; the renderer shades and fogs them.
export class Scene {
  constructor() { this.items = []; }

  addPoly(points, color, opts = {}) {
    this.items.push({ kind: 'poly', points, color, alpha: opts.alpha ?? 1, glow: !!opts.glow, flat: !!opts.flat, line: opts.line || null, bias: opts.bias || 0 });
  }

  addQuad(a, b, c, d, color, opts = {}) { this.addPoly([a, b, c, d], color, opts); }

  // A billboarded disc: ash puffs, prop blur, lamp glow, ember sparks.
  addSprite(pos, radius, color, alpha = 1, glow = false, bias = 0) {
    this.items.push({ kind: 'sprite', pos, radius, color, alpha, glow, bias });
  }

  addLine(a, b, color, width = 2, alpha = 1) {
    this.items.push({ kind: 'line', a, b, color, width, alpha });
  }

  // An axis-aligned or yaw-rotated box with per-face shading baked from its normals.
  addBox(center, size, yaw, color, opts = {}) {
    const [cx, cy, cz] = center;
    const [sx, sy, sz] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const corner = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const p = [
      corner(-sx, -sy, -sz), corner(sx, -sy, -sz), corner(sx, -sy, sz), corner(-sx, -sy, sz),
      corner(-sx, sy, -sz), corner(sx, sy, -sz), corner(sx, sy, sz), corner(-sx, sy, sz),
    ];
    const faces = [
      [4, 5, 6, 7], [1, 0, 3, 2], [0, 4, 7, 3], [5, 1, 2, 6], [7, 6, 2, 3], [0, 1, 5, 4],
    ];
    const topColor = opts.topColor || color;
    faces.forEach((f, i) => {
      this.addPoly(f.map((i2) => p[i2]), i === 0 ? topColor : color, opts);
    });
  }

  render(ctx, camera, width, height) {
    const focal = height * 0.92;
    const cx = width / 2, cy = height / 2;
    const project = (p) => {
      const d = sub3(p, camera.pos);
      const z = d[0] * camera.fwd[0] + d[1] * camera.fwd[1] + d[2] * camera.fwd[2];
      const x = d[0] * camera.right[0] + d[1] * camera.right[1] + d[2] * camera.right[2];
      const y = d[0] * camera.up[0] + d[1] * camera.up[1] + d[2] * camera.up[2];
      return { x: cx + (x / z) * focal, y: cy - (y / z) * focal, z, behind: z < 1.2 };
    };
    const drawn = [];
    for (const item of this.items) {
      if (item.kind === 'poly') {
        const pts = item.points.map(project);
        if (pts.some((p) => p.behind)) continue;
        const depth = pts.reduce((sum, p) => sum + p.z, 0) / pts.length;
        if (depth > 16000) continue;
        drawn.push({ item, pts, depth: depth - (item.bias || 0) });
      } else if (item.kind === 'sprite') {
        const p = project(item.pos);
        if (p.behind || p.z > 16000) continue;
        drawn.push({ item, pts: [p], depth: p.z - (item.bias || 0), radiusPx: (item.radius / p.z) * focal });
      } else if (item.kind === 'line') {
        const a = project(item.a), b = project(item.b);
        if (a.behind || b.behind) continue;
        drawn.push({ item, pts: [a, b], depth: (a.z + b.z) / 2 });
      }
    }
    drawn.sort((a, b) => b.depth - a.depth);
    for (const d of drawn) {
      const { item } = d;
      if (item.kind === 'poly') {
        ctx.beginPath();
        d.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.globalAlpha = item.alpha;
        ctx.fillStyle = shadeFace(item, d.depth);
        ctx.fill();
        if (item.line) {
          ctx.strokeStyle = item.line;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      } else if (item.kind === 'sprite') {
        const p = d.pts[0];
        const r = Math.max(0.6, d.radiusPx);
        if (item.glow) {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          g.addColorStop(0, rgba(item.color, item.alpha));
          g.addColorStop(1, rgba(item.color, 0));
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = rgba(fogged(item.color, d.depth), item.alpha);
        }
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = item.alpha;
        ctx.strokeStyle = rgba(fogged(item.color, d.depth), 1);
        ctx.lineWidth = item.width;
        ctx.beginPath();
        ctx.moveTo(d.pts[0].x, d.pts[0].y);
        ctx.lineTo(d.pts[1].x, d.pts[1].y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    return project;
  }
}

export function rgba(color, alpha) {
  return `rgba(${color[0] | 0},${color[1] | 0},${color[2] | 0},${alpha})`;
}

export function fogged(color, depth) {
  const t = clamp((depth - 900) / 7500, 0, 0.82);
  return [
    lerp(color[0], FOG_COLOR[0], t),
    lerp(color[1], FOG_COLOR[1], t),
    lerp(color[2], FOG_COLOR[2], t),
  ];
}

// Flat shading from the face normal against the ember sun, plus dusk ambient and fog.
// Glow faces (lava, lamps, lit windows) skip shading so they burn through the haze.
export function shadeFace(item, depth) {
  const pts = item.points;
  let color = item.color;
  if (!item.glow && !item.flat && pts.length >= 3) {
    const n = normalize3(cross3(sub3(pts[1], pts[0]), sub3(pts[2], pts[0])));
    const lit = Math.abs(n[0] * SUN_DIR[0] + n[1] * SUN_DIR[1] + n[2] * SUN_DIR[2]);
    const f = 0.42 + 0.78 * lit;
    color = [clamp(color[0] * f, 0, 255), clamp(color[1] * f, 0, 255), clamp(color[2] * f, 0, 255)];
  }
  if (!item.glow) color = fogged(color, depth);
  return rgba(color, 1);
}

// The dusk sky: indigo zenith melting to ember at the horizon, a low sun disc with
// halo, ash-dark cloud bands, and the first stars overhead.
export function drawDuskSky(ctx, width, height, camera, time) {
  const horizon = height * (0.52 + camera.pitch * 0.85);
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  grad.addColorStop(0, '#1b2340');
  grad.addColorStop(0.42, '#4a3358');
  grad.addColorStop(0.74, '#a34a44');
  grad.addColorStop(1, '#f08a4b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, Math.max(horizon, 0));
  ctx.fillStyle = '#2c3e50';
  ctx.fillRect(0, Math.max(horizon, 0), width, height);

  // Sun position projected from its world direction.
  const sunDir = [-0.62, 0.10, -0.71];
  const z = sunDir[0] * camera.fwd[0] + sunDir[1] * camera.fwd[1] + sunDir[2] * camera.fwd[2];
  if (z > 0.05) {
    const x = sunDir[0] * camera.right[0] + sunDir[1] * camera.right[1] + sunDir[2] * camera.right[2];
    const y = sunDir[0] * camera.up[0] + sunDir[1] * camera.up[1] + sunDir[2] * camera.up[2];
    const focal = height * 0.92;
    const sx = width / 2 + (x / z) * focal;
    const sy = height / 2 - (y / z) * focal;
    const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, height * 0.55);
    halo.addColorStop(0, 'rgba(255,196,110,0.85)');
    halo.addColorStop(0.18, 'rgba(255,140,70,0.42)');
    halo.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath();
    ctx.arc(sx, sy, height * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stars in the upper sky, fixed to the world so they slide as the pilot turns.
  const rng = seededRandom(4242);
  ctx.fillStyle = 'rgba(255,244,220,0.8)';
  for (let i = 0; i < 130; i++) {
    const az = rng() * Math.PI * 2;
    const el = 0.25 + rng() * 1.1;
    const dir = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
    const zz = dir[0] * camera.fwd[0] + dir[1] * camera.fwd[1] + dir[2] * camera.fwd[2];
    if (zz < 0.2) continue;
    const xx = dir[0] * camera.right[0] + dir[1] * camera.right[1] + dir[2] * camera.right[2];
    const yy = dir[0] * camera.up[0] + dir[1] * camera.up[1] + dir[2] * camera.up[2];
    const focal = height * 0.92;
    const px = width / 2 + (xx / zz) * focal;
    const py = height / 2 - (yy / zz) * focal;
    if (px < 0 || px > width || py < 0 || py > horizon * 0.8) continue;
    ctx.globalAlpha = 0.25 + hashNoise(i, 7) * 0.6;
    ctx.fillRect(px, py, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;
}
