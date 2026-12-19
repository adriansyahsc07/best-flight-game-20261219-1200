// weather.js — the eruption as an opponent: ash fronts that close strips one by
// one, ash that chews engines and cooks them, and the fuel planner that turns
// every sortie into arithmetic before the wheels leave the gravel.

import { clamp } from './renderer.js';
import { ISLANDS, islandHeight } from './terrain.js';

// Wind over the archipelago, strengthening as the season wears on.
export function windForSortie(sortieIndex) {
  return { fromDeg: 238 + sortieIndex * 9, kt: 9 + sortieIndex * 2.2 };
}

// The ash front creeps across the map sortie by sortie. advanceAshFront returns
// how thick the ash is at a point (0 clear .. 1 inside the column pall) and
// which strips the front has already swallowed.
export function ashThicknessAt(x, y, z, ashLevel) {
  let thick = 0;
  for (const island of ISLANDS) {
    const summit = islandHeight(island, island.x, island.z);
    const strength = island.short === 'ASHA' ? 1 : island.short === 'KALA' ? 0.78 : 0.45;
    // Column core above the crater, leaning downwind (+x).
    const lean = clamp((y - summit) / 700, 0, 1) * 780;
    const dx = x - (island.x + lean);
    const dz = z - island.z;
    const dist = Math.hypot(dx, dz);
    const radius = (210 + ashLevel * 260) * strength;
    if (y > summit - 60 && dist < radius) {
      thick = Math.max(thick, (1 - dist / radius) * strength * (0.45 + ashLevel * 0.75));
    }
    // Downwind pall at altitude.
    const px = x - (island.x + 1150);
    const pz = z - (island.z + 260);
    const pd = Math.hypot(px, pz);
    if (y > summit + 180 && pd < 1250 * strength) {
      thick = Math.max(thick, (1 - pd / (1250 * strength)) * 0.55 * strength * ashLevel);
    }
  }
  return clamp(thick, 0, 1);
}

export function advanceAshFront(sortieIndex) {
  // Ash level 0..1 across the 8-sortie season; strips close in a fixed order.
  const ashLevel = 0.22 + sortieIndex * 0.105;
  const closingOrder = ['SENN', 'TOVA', 'VORU', 'KALA'];
  const closed = new Set();
  if (sortieIndex >= 4) closed.add(closingOrder[0]);
  if (sortieIndex >= 5) closed.add(closingOrder[1]);
  if (sortieIndex >= 6) closed.add(closingOrder[2]);
  if (sortieIndex >= 7) closed.add(closingOrder[3]);
  return { ashLevel, closedStrips: closed };
}

// Flying in ash: filters clog, power fades, temperature climbs. Clean air and a
// gentle throttle let the engines recover a little — the divert-or-push maths.
export function applyAshDamage(plane, ashThickness, dt, mods) {
  const filter = mods.ashFilter ? 0.38 : 1;
  if (ashThickness > 0.12) {
    plane.damage = Math.min(100, plane.damage + ashThickness * dt * 1.55 * filter);
    plane.heat = Math.min(1.18, plane.heat + ashThickness * dt * 0.055 * filter);
  }
  const throttleHeat = plane.throttle > 0.86 ? (plane.throttle - 0.86) * 0.16 : -0.028;
  plane.heat = clamp(plane.heat + throttleHeat * dt + (plane.speedKt > 90 ? -0.012 * dt : 0), 0.18, 1.18);
  if (plane.heat > 1) {
    plane.damage = Math.min(100, plane.damage + dt * 1.1); // cooked cylinders
  }
  if (ashThickness < 0.05 && plane.damage > 0) {
    plane.damage = Math.max(0, plane.damage - dt * 0.05); // filters shed a little
  }
  plane.inAsh = ashThickness;
  return plane;
}

// Fuel planner: litres per minute by throttle, what a leg costs, and the reserve
// the planner insists on. The hangar screen shows these numbers before takeoff.
export function planFuelBurn(distanceM, cruiseKt = 128) {
  const minutes = distanceM / (cruiseKt * 0.5144) / 60;
  const burnPerMin = 3.1; // both engines at cruise
  return {
    minutes: Math.round(minutes * 10) / 10,
    litres: Math.ceil(minutes * burnPerMin),
    reserve: 26,
  };
}

export function burnFuel(plane, dt, mods) {
  if (plane.fuel <= 0) return plane;
  const rate = (0.55 + plane.throttle * plane.throttle * 4.6) * (mods.leanMixture ? 0.82 : 1);
  plane.fuel = Math.max(0, plane.fuel - (rate / 60) * dt * 3.2);
  return plane;
}

export function fuelState(plane, tankLitres) {
  const frac = plane.fuel / tankLitres;
  if (plane.fuel <= 0) return { label: 'TANKS DRY', frac: 0, danger: true };
  if (frac < 0.14) return { label: 'FUEL CRITICAL', frac, danger: true };
  if (frac < 0.30) return { label: 'FUEL LOW', frac, danger: false };
  return { label: 'FUEL OK', frac, danger: false };
}
