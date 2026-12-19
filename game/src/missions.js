// missions.js — the evacuation season: 8 sorties over 6 islands in 3 mission
// types (medevac pickup, supply drop, ring survey), the divert-or-push call when
// ash closes a strip mid-flight, and touchdown grading that reads what happened.

import { ISLANDS, stripOf } from './terrain.js';
import { crosswindKt } from './flight-model.js';
import { windForSortie } from './weather.js';

// type: 'medevac' land-pickup-return · 'drop' crate drop then home ·
//       'survey' thread every ring to map the ash-safe corridor
export const SORTIES = [
  { n: 1, type: 'medevac', to: 'KALA', title: 'First stretcher', reward: 120, patients: 2,
    brief: 'Two stretcher cases wait at Kala aid tent. Land, load, bring them home to Ember Cay.' },
  { n: 2, type: 'drop', to: 'VORU', title: 'Water for Voru', reward: 130, crates: 3,
    brief: 'Voru cisterns are ash-fouled. Drop 3 water crates on the village marker, low and slow.' },
  { n: 3, type: 'survey', to: 'ASHA', title: 'Map the corridor', reward: 170, rings: 5,
    brief: 'Thread 5 survey rings toward Mount Asha so the relief column knows the ash-safe line.' },
  { n: 4, type: 'medevac', to: 'SENN', title: 'Senn clinic run', reward: 190, patients: 3, divert: true,
    brief: 'Three patients at Senn clinic. The ash front is moving — expect the divert call.' },
  { n: 5, type: 'drop', to: 'TOVA', title: 'Tova roof drop', reward: 210, crates: 4, divert: true,
    brief: 'Four crates for Tova village roofs. Ash may close the Tova strip under you.' },
  { n: 6, type: 'medevac', to: 'VORU', title: 'Voru night lift', reward: 260, patients: 4,
    brief: 'Four patients, strip lights only, crosswind building. Grade your landing well.' },
  { n: 7, type: 'survey', to: 'KALA', title: 'Last corridor', reward: 300, rings: 6, divert: true,
    brief: 'Six rings through the ash pall to Kala. The filters will earn their keep.' },
  { n: 8, type: 'medevac', to: 'ASHA', title: 'Asha evacuation', reward: 420, patients: 6, divert: true,
    brief: 'Final lift off Mount Asha itself before the strip buries. Everyone comes home.' },
];

export function islandByShort(short) {
  return ISLANDS.find((i) => i.short === short);
}

export function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

// Build the live objective list for a sortie: where to go, in what order, and
// what counts as done. Rings arc from home toward the target island.
export function startSortie(sortie, mods) {
  const home = ISLANDS[0];
  const target = islandByShort(sortie.to);
  const strip = stripOf(target);
  const objectives = [];
  if (sortie.type === 'survey') {
    const count = sortie.rings;
    for (let i = 0; i < count; i++) {
      const f = (i + 1) / (count + 0.4);
      const bend = Math.sin(f * Math.PI) * 420 * (sortie.n % 2 ? 1 : -1);
      const dx = target.x - home.x;
      const dz = target.z - home.z;
      const m = Math.hypot(dx, dz);
      objectives.push({
        kind: 'ring',
        label: `SURVEY RING ${i + 1}/${count}`,
        x: home.x + dx * f + (-dz / m) * bend,
        z: home.z + dz * f + (dx / m) * bend,
        y: 300 + Math.sin(f * Math.PI * 1.6) * 190 + i * 26,
        radius: 64,
        heading: Math.atan2(dx, -dz),
        done: false,
      });
    }
    objectives.push({ kind: 'land-home', label: 'LAND AT EMBER CAY', x: stripOf(home).x, z: stripOf(home).z, done: false });
  } else if (sortie.type === 'drop') {
    objectives.push({
      kind: 'drop', label: `DROP ${sortie.crates} CRATES ON ${target.name.toUpperCase()}`,
      x: strip.x + 120, z: strip.z + 90, cratesLeft: sortie.crates, done: false,
    });
    objectives.push({ kind: 'land-home', label: 'LAND AT EMBER CAY', x: stripOf(home).x, z: stripOf(home).z, done: false });
  } else {
    objectives.push({
      kind: 'land-pickup', label: `LAND AT ${target.name.toUpperCase()} — ${sortie.patients} PATIENTS`,
      x: strip.x, z: strip.z, island: target, done: false,
    });
    objectives.push({ kind: 'land-home', label: 'BRING THEM HOME TO EMBER CAY', x: stripOf(home).x, z: stripOf(home).z, done: false });
  }
  return {
    sortie,
    target,
    objectives,
    phase: 0,
    divertOffered: false,
    diverted: false,
    pushed: false,
    score: 0,
    notes: [],
    wind: windForSortie(sortie.n - 1),
    beacon: !!mods.radioBeacon,
  };
}

export function currentObjective(run) {
  return run.objectives[run.phase] || null;
}

// The call: ash has just closed the destination strip. Divert keeps the crew
// safe for partial credit; push threads the pall for full reward and damage.
export function decideDivertOrPush(run, choice) {
  if (choice === 'divert') {
    run.diverted = true;
    run.notes.push('Diverted clear of the ash — partial credit, whole aircraft.');
    const home = stripOf(ISLANDS[0]);
    const obj = currentObjective(run);
    if (obj && obj.kind !== 'land-home') {
      obj.kind = 'land-home';
      obj.label = 'DIVERT: LAND AT EMBER CAY';
      obj.x = home.x;
      obj.z = home.z;
      run.objectives.length = run.phase + 1;
    }
    return { rewardScale: 0.45, message: 'DIVERTING — ash wins this strip, not the crew.' };
  }
  run.pushed = true;
  run.notes.push('Pushed through the ash pall — filters screaming, full credit on the table.');
  return { rewardScale: 1, message: 'PUSHING THROUGH — watch heat and damage.' };
}

// Touchdown grading from sink rate, speed, bank and crosswind: the words the
// debrief and the screenshot show, with points that feed the refit hangar.
export function gradeTouchdown(touchdown, strip, wind) {
  const sink = touchdown.sinkFpm;
  const xwind = Math.abs(crosswindKt(wind.fromDeg, wind.kt, strip.heading));
  const along = Math.abs(Math.sin(touchdown.heading - strip.heading));
  let grade;
  let points;
  if (sink < 210 && touchdown.speedKt < 86 && touchdown.rollDeg < 5 && along < 0.24) {
    grade = 'PERFECT'; points = 60;
  } else if (sink < 390 && touchdown.speedKt < 102 && touchdown.rollDeg < 10) {
    grade = 'FIRM'; points = 38;
  } else if (sink < 640 && touchdown.speedKt < 122) {
    grade = 'HARD'; points = 16;
  } else {
    grade = 'GEAR DAMAGE'; points = 0;
  }
  const detail = `sink ${Math.round(sink)} fpm · ${Math.round(touchdown.speedKt)} kt · crosswind ${xwind.toFixed(0)} kt`;
  return { grade, points, detail, gearDamage: grade === 'GEAR DAMAGE' ? 14 : grade === 'HARD' ? 5 : 0 };
}

export function sortieDebrief(run, landingGrade, plane) {
  const scale = run.diverted ? 0.45 : 1;
  const base = Math.round(run.sortie.reward * scale);
  const landing = landingGrade ? landingGrade.points : 0;
  const careBonus = plane.damage < 18 ? 30 : plane.damage < 42 ? 12 : 0;
  const fuelBonus = plane.fuel > 22 ? 18 : 0;
  return {
    base,
    landing,
    careBonus,
    fuelBonus,
    total: base + landing + careBonus + fuelBonus,
    lines: [
      `Sortie ${run.sortie.n} — ${run.sortie.title}: ${base} pts`,
      landingGrade ? `Landing ${landingGrade.grade} (${landingGrade.detail}): +${landing}` : 'No graded landing.',
      `Aircraft care (ash damage ${Math.round(plane.damage)}%): +${careBonus}`,
      `Fuel reserve kept (${Math.round(plane.fuel)} L): +${fuelBonus}`,
      ...run.notes,
    ],
  };
}
