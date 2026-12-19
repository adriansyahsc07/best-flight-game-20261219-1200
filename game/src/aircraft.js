// aircraft.js — the rescue twin-prop, built from shaded boxes and prisms: white
// fuselage with a red rescue stripe and cross, high wing, two spinning props,
// tail feathers, fixed gear and blinking nav lights. It should look built, not
// drawn: panel shading comes from the same sun that lights the islands.

import { cross3, normalize3 } from './renderer.js';

// Local axes: x right wing, y up, z toward the tail (nose is -z), metres.
function planeBasis(plane) {
  const ch = Math.cos(plane.heading), sh = Math.sin(plane.heading);
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  const fwd = [sh * cp, sp, -ch * cp];
  let right = [ch, 0, sh];
  let up = cross3(right, fwd);
  const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
  const r2 = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr];
  const u2 = [up[0] * cr - right[0] * sr, up[1] * cr - right[1] * sr, up[2] * cr - right[2] * sr];
  right = r2; up = u2;
  const back = [-fwd[0], -fwd[1], -fwd[2]];
  return { right, up, back, fwd };
}

export function buildRescueTwinProp(scene, plane, time) {
  const { right, up, back } = planeBasis(plane);
  const at = (x, y, z) => [
    plane.pos[0] + right[0] * x + up[0] * y + back[0] * z,
    plane.pos[1] + right[1] * x + up[1] * y + back[1] * z,
    plane.pos[2] + right[2] * x + up[2] * y + back[2] * z,
  ];
  const quad = (a, b, c, d, color, opts) => scene.addQuad(at(...a), at(...b), at(...c), at(...d), color, opts);
  const box = (cx, cy, cz, sx, sy, sz, color, opts = {}) => {
    const x0 = cx - sx / 2, x1 = cx + sx / 2;
    const y0 = cy - sy / 2, y1 = cy + sy / 2;
    const z0 = cz - sz / 2, z1 = cz + sz / 2;
    quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], opts.top || color, opts);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], color, opts);
    quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], color, opts);
    quad([x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], color, opts);
    quad([x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1], color, opts);
    quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], color, opts);
  };

  const WHITE = [240, 238, 230];
  const RED = [206, 52, 44];
  const DARK = [38, 44, 54];
  const GLASS = [70, 130, 160];

  // Fuselage in three tapered sections: nose, cabin, upswept tail cone.
  box(0, 0, -4.6, 1.7, 1.9, 3.4, WHITE, { top: [248, 246, 240] });
  box(0, 0.15, -0.6, 2.3, 2.5, 5.2, WHITE, { top: [248, 246, 240] });
  box(0, 0.55, 4.4, 1.5, 1.7, 5.4, WHITE);
  box(0, 0.9, 8.0, 0.8, 1.1, 2.2, WHITE);
  // Rescue stripe and window band down both flanks.
  for (const s of [-1, 1]) {
    quad([s * 1.16, -0.25, -3.1], [s * 1.16, -0.25, 2.0], [s * 1.16, -0.85, 2.0], [s * 1.16, -0.85, -3.1], RED);
    quad([s * 1.16, 0.95, -2.9], [s * 1.16, 0.95, 1.6], [s * 1.16, 0.42, 1.6], [s * 1.16, 0.42, -2.9], GLASS, { glow: true });
    // Red cross on the rear fuselage.
    quad([s * 0.78, 0.95, 4.0], [s * 0.78, 0.95, 5.3], [s * 0.78, 0.62, 5.3], [s * 0.78, 0.62, 4.0], RED);
    quad([s * 0.78, 1.28, 4.48], [s * 0.78, 1.28, 4.82], [s * 0.78, 0.30, 4.82], [s * 0.78, 0.30, 4.48], RED);
  }
  // Cockpit glass wrapping the nose.
  quad([-0.86, 1.02, -3.2], [0.86, 1.02, -3.2], [0.98, 0.35, -4.4], [-0.98, 0.35, -4.4], GLASS, { glow: true });
  box(0, -0.55, -6.1, 1.15, 0.8, 0.7, DARK); // nose intake

  // High wing with red tips, slight dihedral, aileron shading.
  for (const s of [-1, 1]) {
    const lift = 0.55;
    quad([s * 0.9, 1.55, -2.5], [s * 8.6, 1.55 + lift, -1.9], [s * 8.6, 1.55 + lift, 0.4], [s * 0.9, 1.55, 0.9], WHITE, { top: [250, 248, 242] });
    quad([s * 0.9, 1.38, -2.5], [s * 0.9, 1.38, 0.9], [s * 8.6, 1.38 + lift, 0.4], [s * 8.6, 1.38 + lift, -1.9], [198, 196, 188]);
    quad([s * 7.4, 1.58 + lift * 0.85, -2.0], [s * 8.6, 1.58 + lift, -1.9], [s * 8.6, 1.58 + lift, 0.4], [s * 7.4, 1.58 + lift * 0.85, 0.35], RED);
    // Wing strut down to the fuselage.
    scene.addLine(at(s * 3.4, 1.7, -0.6), at(s * 1.0, -0.9, -0.4), [210, 208, 200], 3);
  }

  // Twin engine nacelles with spinning three-blade props and blur discs.
  for (const s of [-1, 1]) {
    box(s * 3.3, 1.15, -1.7, 1.15, 1.25, 4.6, WHITE);
    box(s * 3.3, 1.05, -4.15, 0.95, 1.0, 0.5, DARK);
    const hub = at(s * 3.3, 1.15, -4.55);
    scene.addSprite(hub, 2.05, [30, 30, 34], 0.12);
    for (let b = 0; b < 3; b++) {
      const ang = plane.propAngle + (b * Math.PI * 2) / 3 + (s > 0 ? 0.6 : 0);
      const tip = at(s * 3.3 + Math.cos(ang) * 1.95, 1.15 + Math.sin(ang) * 1.95, -4.55);
      scene.addLine(hub, tip, [26, 26, 30], 5, 0.92);
      const tipBand = at(s * 3.3 + Math.cos(ang) * 1.72, 1.15 + Math.sin(ang) * 1.72, -4.56);
      scene.addLine(tipBand, tip, [246, 214, 92], 5, 0.95);
    }
    scene.addSprite(hub, 0.34, [206, 52, 44], 1, true);
    // Exhaust stain and ash-grey scorch behind each nacelle grows with damage.
    if (plane.damage > 12) {
      scene.addSprite(at(s * 3.3, 1.3, 1.2), 0.9 + plane.damage / 40, [52, 48, 48], 0.30);
    }
  }

  // Tail: tall fin with red cross, horizontal stabiliser with red tips.
  quad([-0.09, 1.2, 6.4], [-0.09, 4.3, 7.6], [-0.09, 4.3, 9.1], [-0.09, 1.3, 9.1], WHITE);
  quad([0.09, 1.2, 6.4], [0.09, 1.3, 9.1], [0.09, 4.3, 9.1], [0.09, 4.3, 7.6], WHITE);
  for (const s of [-1, 1]) {
    quad([s * 0.11, 3.05, 7.55], [s * 0.11, 3.05, 8.75], [s * 0.11, 2.68, 8.75], [s * 0.11, 2.68, 7.55], RED);
    quad([s * 0.11, 3.42, 7.98], [s * 0.11, 3.42, 8.32], [s * 0.11, 2.32, 8.32], [s * 0.11, 2.32, 7.98], RED);
  }
  for (const s of [-1, 1]) {
    quad([s * 0.3, 1.35, 7.3], [s * 3.6, 1.55, 7.7], [s * 3.6, 1.55, 9.0], [s * 0.3, 1.35, 9.1], WHITE);
    quad([s * 2.9, 1.57, 7.62], [s * 3.6, 1.57, 7.7], [s * 3.6, 1.57, 9.0], [s * 2.9, 1.57, 8.95], RED);
  }

  // Fixed gear: legs, spats and wheels; rough-field tyres when the refit is fitted.
  const tyre = plane.roughTyres ? 0.62 : 0.46;
  for (const s of [-1, 1]) {
    scene.addLine(at(s * 1.0, -1.0, -0.6), at(s * 1.55, -2.5, -0.4), [180, 180, 176], 4);
    box(s * 1.55, -2.45, -0.4, 0.42, 1.15, 1.5, WHITE);
    scene.addSprite(at(s * 1.55, -2.95, -0.4), tyre, [24, 24, 28], 1);
  }
  scene.addLine(at(0, -1.0, -4.7), at(0, -2.35, -4.9), [180, 180, 176], 4);
  scene.addSprite(at(0, -2.72, -4.9), tyre * 0.8, [24, 24, 28], 1);

  // Nav lights: red left, green right, white tail strobe; landing lamp in the nose.
  const strobe = Math.sin(time * 5.2) > 0.82 ? 1 : 0.12;
  scene.addSprite(at(-8.65, 2.15, -0.7), 0.42, [255, 60, 50], 0.95, true);
  scene.addSprite(at(8.65, 2.15, -0.7), 0.42, [70, 255, 140], 0.95, true);
  scene.addSprite(at(0, 4.35, 8.4), 0.5, [255, 255, 255], strobe, true);
  scene.addSprite(at(0, -0.2, -6.5), 0.55, [255, 240, 200], plane.lampOn ? 0.95 : 0.25, true);
  if (plane.lampOn) {
    scene.addSprite(at(0, -0.6, -14), 4.5, [255, 236, 190], 0.16, true);
  }
}

// Where the supply crate leaves the aircraft, and where the stretcher door is.
export function cargoDoorPoint(plane) {
  const { up, back } = planeBasis(plane);
  return [
    plane.pos[0] - up[0] * 1.4 + back[0] * 2.2,
    plane.pos[1] - up[1] * 1.4 + back[1] * 2.2,
    plane.pos[2] - up[2] * 1.4 + back[2] * 2.2,
  ];
}

export function aircraftForward(plane) {
  return planeBasis(plane).fwd;
}

export { normalize3 };
