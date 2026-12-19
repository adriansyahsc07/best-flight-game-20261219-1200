// terrain.js — the Emberline archipelago: six volcanic islands in a dusk sea, each
// with a cone, lava channels, an ash column, a short rescue strip and a village.
// buildVolcanicArchipelago fills a Scene; islandHeight is the same ground the
// flight model lands on, so what the pilot sees is what the wheels meet.

import { clamp, hashNoise, lerp, seededRandom } from './renderer.js';

// x east, z south, metres. Strip heading is the runway direction in radians.
export const ISLANDS = [
  { name: 'Ember Cay', short: 'EMBER', x: 0, z: 900, radius: 780, peak: 300, stripHeading: 0.35, home: true, village: 14 },
  { name: 'Kala', short: 'KALA', x: -1750, z: -1150, radius: 900, peak: 640, stripHeading: -0.7, village: 18 },
  { name: 'Voru', short: 'VORU', x: 1650, z: -1500, radius: 820, peak: 540, stripHeading: 0.9, village: 12 },
  { name: 'Senn', short: 'SENN', x: -2600, z: 650, radius: 700, peak: 430, stripHeading: 1.25, village: 10 },
  { name: 'Tova', short: 'TOVA', x: 2550, z: 500, radius: 760, peak: 480, stripHeading: -1.1, village: 16 },
  { name: 'Mount Asha', short: 'ASHA', x: 150, z: -3050, radius: 1150, peak: 920, stripHeading: 0.15, village: 20 },
];

export const SEA_LEVEL = 0;

// The strip sits on a flattened shelf on the island's shore facing the home cay.
export function stripOf(island) {
  const dx = ISLANDS[0].x - island.x;
  const dz = ISLANDS[0].z - island.z;
  const m = Math.hypot(dx, dz) || 1;
  const dist = island.radius * 0.72;
  return {
    x: island.x + (dx / m) * dist,
    z: island.z + (dz / m) * dist,
    heading: island.stripHeading,
    length: island.home ? 580 : 520,
    width: 48,
    elevation: 14,
  };
}

export function islandHeight(island, x, z) {
  const dx = x - island.x;
  const dz = z - island.z;
  const d = Math.hypot(dx, dz);
  const t = d / island.radius;
  if (t >= 1.25) return -6;
  let h = island.peak * Math.pow(Math.max(0, 1 - t), 1.55);
  // Crater bowl at the summit.
  const crater = island.radius * 0.13;
  if (d < crater) h -= island.peak * 0.16 * (1 - d / crater);
  // Rocky noise, calmer near the shore shelf where the strip is cut.
  const ang = Math.atan2(dz, dx);
  h += (hashNoise(Math.round(ang * 9), island.x) - 0.5) * island.peak * 0.10 * Math.sin(Math.min(1, t) * Math.PI);
  if (t > 0.86) h = lerp(h, -4, (t - 0.86) / 0.39);
  // Flatten the strip shelf so landings meet a level runway.
  const strip = stripOf(island);
  const sd = Math.hypot(x - strip.x, z - strip.z);
  if (sd < strip.length * 0.98) {
    // A hard flat shelf under the strip itself, blending out to the cone.
    const blend = clamp(1 - (sd - strip.length * 0.55) / (strip.length * 0.43), 0, 1);
    h = lerp(h, strip.elevation, blend);
  }
  return h;
}

export function groundHeightAt(x, z) {
  let h = -6;
  for (const island of ISLANDS) {
    if (Math.hypot(x - island.x, z - island.z) < island.radius * 1.3) {
      h = Math.max(h, islandHeight(island, x, z));
    }
  }
  return h;
}

// Face colour by altitude and slope: sand shore, scrub green, basalt, pale ash cap,
// and glowing lava where a channel runs down the cone.
function slopeColor(island, height, t, sector) {
  const jitter = (hashNoise(sector * 3.1, island.z) - 0.5) * 22;
  let base;
  if (height < 0.5) base = [34, 82, 100];            // submerged shelf
  else if (height < 2.2) base = [196, 164, 116];       // wet sand
  else if (height < island.peak * 0.30) base = [74, 116, 66];   // scrub
  else if (height < island.peak * 0.62) base = [96, 84, 74];    // basalt
  else if (height < island.peak * 0.86) base = [128, 116, 106]; // ash-grey
  else base = [72, 58, 56];                          // scorched summit
  return [base[0] + jitter, base[1] + jitter, base[2] + jitter];
}

function isLavaChannel(island, sector, sectors, height) {
  const channels = [0.16, 0.47, 0.79].map((f) => Math.floor(f * sectors) + (island.x % 5));
  return channels.includes(sector % sectors) && height > island.peak * 0.34;
}

export function buildVolcanicArchipelago(scene, time, ashLevel, closedStrips) {
  buildDuskSea(scene, time);
  for (const island of ISLANDS) {
    buildIslandCone(scene, island, time);
    buildAshColumn(scene, island, time, ashLevel);
    placeRunwayAndVillage(scene, island, time, closedStrips.has(island.short));
  }
}

function buildDuskSea(scene, time) {
  // Coarse sea grid out to the horizon; fog melts the far cells into the sky.
  const size = 15000;
  const cells = 14;
  const step = (size * 2) / cells;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const x0 = -size + i * step;
      const z0 = -size + j * step;
      const wave = hashNoise(i * 7, j * 13) * 12;
      const distC = Math.hypot(x0 + step / 2, z0 + step / 2);
      const fogT = Math.min(0.85, Math.max(0, (distC - 1600) / 9000));
      const base = [30 + wave, 80 + wave, 100 + wave];
      const color = base.map((c, k) => c + ([232, 150, 105][k] - c) * fogT);
      scene.addQuad(
        [x0, 0, z0], [x0 + step, 0, z0], [x0 + step, 0, z0 + step], [x0, 0, z0 + step],
        color, { flat: true },
      );
    }
  }
  // Sun glitter: short bright dashes scattered on the water toward the sunset.
  const rng = seededRandom(991);
  for (let i = 0; i < 220; i++) {
    const x = -4200 + rng() * 5200;
    const z = -4200 + rng() * 7000;
    if (groundHeightAt(x, z) > 2) continue;
    const len = 26 + rng() * 70;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.7 + i * 2.3));
    scene.addLine([x, 0.6, z], [x + len, 0.6, z + len * 0.22], [255, 176, 96], 2, twinkle * 0.55);
  }
}

function buildIslandCone(scene, island, time) {
  const sectors = 40;
  const rings = 13;
  const pointAt = (ring, sector) => {
    const t = ring / rings;
    const ang = (sector / sectors) * Math.PI * 2;
    const r = t * island.radius * 1.18;
    const x = island.x + Math.cos(ang) * r;
    const z = island.z + Math.sin(ang) * r;
    return [x, Math.max(islandHeight(island, x, z), -3), z];
  };
  for (let ring = 0; ring < rings; ring++) {
    for (let sector = 0; sector < sectors; sector++) {
      const a = pointAt(ring, sector);
      const b = pointAt(ring, sector + 1);
      const c = pointAt(ring + 1, sector + 1);
      const d = pointAt(ring + 1, sector);
      const h = (a[1] + b[1] + c[1] + d[1]) / 4;
      if (isLavaChannel(island, sector, sectors, h)) {
        const pulse = 0.82 + 0.18 * Math.sin(time * 2.4 + sector);
        scene.addQuad(a, b, c, d, [255 * pulse, 96 * pulse, 26], { glow: true });
      } else {
        scene.addQuad(a, b, c, d, slopeColor(island, h, ring / rings, sector));
      }
    }
  }
  // Crater lake of lava, pulsing at the summit.
  const summitY = islandHeight(island, island.x, island.z);
  const pulse = 0.85 + 0.15 * Math.sin(time * 3.1 + island.x);
  scene.addSprite([island.x, summitY + 6, island.z], island.radius * 0.16, [255, 120, 40], 0.55 * pulse, true);
  scene.addSprite([island.x, summitY + 2, island.z], island.radius * 0.085, [255, 196, 92], 0.9, true);
  // Ember sparks drifting off the crater rim.
  const rng = seededRandom(island.x + 77);
  for (let i = 0; i < 26; i++) {
    const ph = (time * (0.05 + rng() * 0.08) + rng()) % 1;
    const ang = rng() * Math.PI * 2;
    const drift = ph * island.radius * 0.5;
    scene.addSprite(
      [island.x + Math.cos(ang) * drift + ph * 220, summitY + 10 + ph * 260, island.z + Math.sin(ang) * drift],
      2.6 - ph * 1.4, [255, 150, 60], (1 - ph) * 0.9, true,
    );
  }
}

// The ash column: stacked translucent puffs leaning downwind, denser as the
// eruption builds. Flying through it is what damages the engines.
function buildAshColumn(scene, island, time, ashLevel) {
  const summitY = islandHeight(island, island.x, island.z);
  const strength = island.short === 'ASHA' ? 1 : island.short === 'KALA' ? 0.75 : 0.42;
  const puffs = Math.round(22 * strength * (0.55 + ashLevel));
  const rng = seededRandom(island.z + 31);
  for (let i = 0; i < puffs; i++) {
    const f = i / Math.max(1, puffs - 1);
    const sway = Math.sin(time * 0.35 + i * 1.7 + island.x) * 26 * f;
    const x = island.x + f * f * 780 + sway + (rng() - 0.5) * 60;
    const y = summitY + 40 + f * (520 + island.peak * 0.55);
    const z = island.z + f * 190 + (rng() - 0.5) * 60;
    const radius = (46 + f * 190) * strength;
    const shade = 88 + f * 46 + rng() * 18;
    scene.addSprite([x, y, z], radius * 1.25, [shade * 0.82, shade * 0.78, shade * 0.76], 0.52 - f * 0.20);
  }
  // A dark ash pall spreading downwind at altitude — the wall the pilot must judge.
  for (let i = 0; i < 7; i++) {
    const f = i / 6;
    scene.addSprite(
      [island.x + 500 + f * 1500, summitY + 430 + Math.sin(time * 0.2 + i) * 18, island.z + 160 + f * 420],
      300 + f * 260, [96, 88, 88], 0.16 * strength * (0.5 + ashLevel),
    );
  }
}

export function placeRunwaysAndRings(scene, rings, time) {
  for (const ring of rings) {
    if (ring.done) continue;
    const pulse = 0.75 + 0.25 * Math.sin(time * 3.4);
    const segments = 22;
    const right = [Math.cos(ring.heading), 0, Math.sin(ring.heading)];
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const p = (ang, r) => [
        ring.x + right[0] * Math.cos(ang) * r,
        ring.y + Math.sin(ang) * r,
        ring.z + right[2] * Math.cos(ang) * r,
      ];
      const color = i % 2 ? [255, 196, 84] : [120, 255, 214];
      scene.addQuad(p(a0, ring.radius), p(a1, ring.radius), p(a1, ring.radius - 7), p(a0, ring.radius - 7),
        [color[0] * pulse, color[1] * pulse, color[2] * pulse], { glow: true });
    }
    scene.addSprite([ring.x, ring.y, ring.z], ring.radius * 1.25, [140, 255, 220], 0.10 * pulse, true);
  }
}

function placeRunwayAndVillage(scene, island, time, closed) {
  const strip = stripOf(island);
  const dir = [Math.sin(strip.heading), 0, -Math.cos(strip.heading)];
  const side = [Math.cos(strip.heading), 0, Math.sin(strip.heading)];
  const at = (along, across, up = 0) => [
    strip.x + dir[0] * along + side[0] * across,
    strip.elevation + up,
    strip.z + dir[2] * along + side[2] * across,
  ];
  const half = strip.length / 2;
  const hw = strip.width / 2;
  // Gravel apron, dark strip, white threshold bars and centreline dashes.
  scene.addQuad(at(-half - 26, -hw - 20, 0.9), at(half + 26, -hw - 20, 0.9), at(half + 26, hw + 20, 0.9), at(-half - 26, hw + 20, 0.9), [122, 106, 88], { flat: true, bias: 300 });
  scene.addQuad(at(-half, -hw, 1.5), at(half, -hw, 1.5), at(half, hw, 1.5), at(-half, hw, 1.5), closed ? [88, 78, 74] : [44, 46, 54], { flat: true, bias: 300 });
  for (let i = -3; i <= 3; i++) {
    scene.addQuad(at(-half + 8, i * 4.4 - 1.4, 1.9), at(-half + 34, i * 4.4 - 1.4, 1.9), at(-half + 34, i * 4.4 + 1.4, 1.9), at(-half + 8, i * 4.4 + 1.4, 1.9), [238, 238, 230], { flat: true, bias: 300 });
    scene.addQuad(at(half - 34, i * 4.4 - 1.4, 1.9), at(half - 8, i * 4.4 - 1.4, 1.9), at(half - 8, i * 4.4 + 1.4, 1.9), at(half - 34, i * 4.4 + 1.4, 1.9), [238, 238, 230], { flat: true, bias: 300 });
  }
  for (let along = -half + 60; along < half - 40; along += 56) {
    scene.addQuad(at(along, -1.6, 1.9), at(along + 30, -1.6, 1.9), at(along + 30, 1.6, 1.9), at(along, 1.6, 1.9), [240, 220, 150], { flat: true, bias: 300 });
  }
  // Strip edge lights — amber when open, dark and ash-buried when closed.
  for (let along = -half; along <= half; along += 64) {
    for (const across of [-hw - 5, hw + 5]) {
      const p = at(along, across, 1.6);
      if (closed) scene.addSprite(p, 2.2, [70, 64, 60], 0.9);
      else scene.addSprite(p, 4.8, [255, 190, 90], 0.95, true, 300);
    }
  }
  // Approach light bar flashing in sequence toward the threshold.
  if (!closed) {
    for (let i = 1; i <= 5; i++) {
      const flash = Math.sin(time * 4 - i * 0.9) > 0.55 ? 1 : 0.25;
      scene.addSprite(at(-half - i * 46, 0, 2.5), 5.6, [255, 240, 200], flash, true, 300);
    }
  }
  // Windsock showing the crosswind the landing grade will judge.
  const sockBase = at(-half + 40, hw + 26, 0);
  scene.addLine(sockBase, [sockBase[0], sockBase[1] + 13, sockBase[2]], [220, 220, 220], 2);
  const sockTip = [sockBase[0] + 11, sockBase[1] + 11.5, sockBase[2] + 4];
  scene.addLine([sockBase[0], sockBase[1] + 13, sockBase[2]], sockTip, [255, 122, 40], 5);

  // Village: little houses with lit windows, a red-cross aid tent, a fuel drum stack.
  const rng = seededRandom(island.x * 3 + island.z);
  for (let i = 0; i < island.village; i++) {
    const along = -half + rng() * strip.length;
    const across = (hw + 86 + rng() * 150) * (rng() > 0.22 ? 1 : -1);
    const p = at(along, across, 0);
    const gy = Math.max(islandHeight(island, p[0], p[2]), strip.elevation - 2);
    const w = 13 + rng() * 12;
    const hgt = 8 + rng() * 7;
    const wall = [[214, 196, 170], [196, 168, 140], [178, 150, 128]][i % 3];
    scene.addBox([p[0], gy + hgt / 2, p[2]], [w, hgt, w * 0.85], strip.heading + (rng() - 0.5) * 0.6, wall, { topColor: [146, 74, 52] });
    scene.addSprite([p[0], gy + hgt * 0.55, p[2]], 2.4, [255, 206, 120], 0.95, true);
  }
  const tent = at(half - 70, hw + 40, 0);
  scene.addBox([tent[0], strip.elevation + 5, tent[2]], [26, 10, 18], strip.heading, [238, 238, 232], { topColor: [210, 60, 52] });
  scene.addSprite([tent[0], strip.elevation + 12, tent[2]], 5, [255, 90, 80], 0.5 + 0.5 * Math.sin(time * 2.6), true);
  for (let i = 0; i < 5; i++) {
    const drum = at(-half + 24 + i * 7, -hw - 30, 0);
    scene.addBox([drum[0], strip.elevation + 2.6, drum[2]], [4.6, 5.2, 4.6], 0.3, [176, 84, 40]);
  }
}
