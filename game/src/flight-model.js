// flight-model.js — how the twin-prop flies: throttle and turn discipline rewarded,
// stall and overspeed punished, ground effect on the flare, and a touchdown the
// landing grade can read. Speeds are knots on the gauge, metres in the world.

import { clamp, lerp } from './renderer.js';
import { groundHeightAt } from './terrain.js';

export const STALL_KT = 54;
export const CRUISE_KT = 128;
export const OVERSPEED_KT = 208;
const KT_TO_MS = 0.5144;

export function newPlaneState(pos, heading) {
  return {
    pos: [...pos],
    heading,
    pitch: 0,
    roll: 0,
    speedKt: 0,
    throttle: 0,
    verticalFpm: 0,
    onGround: true,
    propAngle: 0,
    damage: 0,       // ash damage percent; steals power as it climbs
    heat: 0.35,      // engine temperature 0..1.15, redline at 1
    fuel: 100,       // litres aboard, set by the fuel planner
    lampOn: true,
    roughTyres: false,
    shake: 0,
    crashed: null,
  };
}

// One physics step. controls: { pitchIn, rollIn, throttleIn, brake } each -1..1.
// mods carries refit effects: stolFlaps lowers the stall, ashFilter cuts damage.
export function updateFlightModel(plane, controls, dt, mods) {
  const stallKt = STALL_KT - (mods.stolFlaps ? 9 : 0);
  plane.throttle = clamp(plane.throttle + controls.throttleIn * dt * 0.55, 0, 1);
  const power = plane.fuel > 0 ? plane.throttle * (1 - plane.damage / 160) : 0;

  // Pitch and roll answer at every speed, but sluggishly when slow.
  const authority = clamp(plane.speedKt / 95, 0.25, 1.15);
  if (!plane.onGround) {
    plane.pitch = clamp(plane.pitch + controls.pitchIn * dt * 0.55 * authority, -0.62, 0.58);
    plane.roll = clamp(plane.roll + controls.rollIn * dt * 1.5 * authority, -1.05, 1.05);
    if (!controls.rollIn) plane.roll = lerp(plane.roll, 0, dt * 1.6);
    if (!controls.pitchIn) plane.pitch = lerp(plane.pitch, 0, dt * 0.35);
  } else {
    plane.roll = lerp(plane.roll, 0, dt * 4);
    plane.pitch = lerp(plane.pitch, plane.speedKt > stallKt ? 0.10 : 0, dt * 2.2);
    plane.heading += controls.rollIn * dt * clamp(plane.speedKt / 42, 0, 1) * 0.5;
  }

  // Coordinated turn from bank; the nose drops in a steep bank unless held up.
  if (!plane.onGround) {
    plane.heading += Math.sin(plane.roll) * dt * (0.55 + 60 / Math.max(plane.speedKt, 40)) * 0.62;
  }

  applyStallAndOverspeed(plane, dt, stallKt);

  // Energy: thrust pushes toward a throttle-set speed, drag and climb bleed it.
  const targetKt = power * 196 - Math.sin(plane.pitch) * 118 - Math.abs(plane.roll) * 16;
  const accel = plane.onGround ? 0.16 : 0.30;
  plane.speedKt = clamp(plane.speedKt + (targetKt - plane.speedKt) * accel * dt, 0, 248);
  if (plane.onGround && controls.brake) {
    plane.speedKt = Math.max(0, plane.speedKt - dt * (plane.roughTyres ? 26 : 19));
  }
  if (plane.onGround && plane.speedKt < 2 && power < 0.05) plane.speedKt = 0;

  // Move through the world along the nose; lift holds altitude with speed.
  const speedMs = plane.speedKt * KT_TO_MS;
  const lift = clamp((plane.speedKt - stallKt * 0.72) / 46, 0, 1);
  const climbMs = plane.onGround ? 0 : Math.sin(plane.pitch) * speedMs * lift - (1 - lift) * 9;
  const groundHere = groundHeightAt(plane.pos[0], plane.pos[2]);
  const agl = plane.pos[1] - groundHere;
  const groundEffect = agl < 16 && !plane.onGround ? (1 - agl / 16) * 1.6 : 0;
  plane.verticalFpm = (climbMs + groundEffect) * 196.85;
  plane.pos[0] += Math.sin(plane.heading) * Math.cos(plane.pitch) * speedMs * dt;
  plane.pos[2] += -Math.cos(plane.heading) * Math.cos(plane.pitch) * speedMs * dt;
  if (!plane.onGround) plane.pos[1] += (climbMs + groundEffect) * dt;
  plane.propAngle += dt * (4 + power * 46);

  // Ground contact: the gear sits 3.4 m below the fuselage datum.
  const gearY = groundHeightAt(plane.pos[0], plane.pos[2]) + 3.4;
  if (plane.pos[1] <= gearY + 0.05) {
    if (!plane.onGround) {
      plane.touchdown = {
        sinkFpm: -plane.verticalFpm,
        speedKt: plane.speedKt,
        rollDeg: Math.abs(plane.roll) * 57.3,
        heading: plane.heading,
        x: plane.pos[0],
        z: plane.pos[2],
      };
    }
    plane.pos[1] = Math.max(gearY, 3.4);
    plane.onGround = true;
    if (plane.speedKt > stallKt + 14 && controls.pitchIn > 0.4 && gearY > 4) {
      plane.onGround = false; // rotated off the strip
      plane.pos[1] += 0.4;
    }
  } else if (plane.pos[1] > gearY + 1.2) {
    plane.onGround = false;
  }

  // Water or a mountainside at speed ends the sortie, and says why.
  if (plane.pos[1] <= 3.6 && groundHere < 1 && plane.speedKt > 34 && !plane.crashed) {
    plane.crashed = 'DITCHED IN THE SEA — the swell took the gear and the nose went under.';
  }
  if (!plane.onGround && agl < 2.2 && plane.speedKt > 92 && Math.abs(plane.roll) > 0.5 && !plane.crashed) {
    plane.crashed = 'WINGTIP STRUCK THE SLOPE — banked too steep, too low, over rising ground.';
  }
  return plane;
}

// Stall: buffet, nose drop, mushy controls. Overspeed: airframe shake and a
// damage tick if the pilot insists. Both read clearly on screen and in sound.
export function applyStallAndOverspeed(plane, dt, stallKt) {
  plane.stalling = false;
  plane.overspeed = false;
  if (plane.onGround) { plane.shake = lerp(plane.shake, 0, dt * 5); return; }
  if (plane.speedKt < stallKt + 6) {
    plane.stalling = true;
    plane.shake = clamp(1.15 - plane.speedKt / stallKt, 0.25, 1);
    if (plane.speedKt < stallKt) {
      plane.pitch = lerp(plane.pitch, -0.30, dt * 1.8); // nose drops on its own
      plane.roll += Math.sin(plane.propAngle * 0.7) * dt * 0.35;
    }
  } else if (plane.speedKt > OVERSPEED_KT) {
    plane.overspeed = true;
    plane.shake = clamp((plane.speedKt - OVERSPEED_KT) / 40, 0.3, 1);
    plane.damage = Math.min(100, plane.damage + dt * 0.7);
  } else {
    plane.shake = lerp(plane.shake, 0, dt * 4);
  }
}

// Crosswind component across a runway heading, knots, signed from the left.
export function crosswindKt(windFromDeg, windKt, runwayHeadingRad) {
  const runwayDeg = ((runwayHeadingRad * 57.2958) % 360 + 360) % 360;
  const rel = ((windFromDeg - runwayDeg) * Math.PI) / 180;
  return Math.sin(rel) * windKt;
}

export function headingDeg(plane) {
  return Math.round(((plane.heading * 57.2958) % 360 + 360) % 360);
}

export function altitudeFt(plane) {
  return Math.max(0, Math.round((plane.pos[1] - 3.4) * 3.28084));
}
