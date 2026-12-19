// main.js — EMBERLINE: fly medevac through the eruption before the ash closes
// the strips. Eight sorties, six volcanic islands, twelve refits, and the
// divert-or-push calls in between. This file wires the season together: hangar,
// fuel planner, flight, debrief, and the deterministic screenshot presets.

import { Scene, clamp, drawDuskSky, lerp, makeCamera, seededRandom } from './renderer.js';
import { ISLANDS, buildVolcanicArchipelago, groundHeightAt, placeRunwaysAndRings, stripOf } from './terrain.js';
import { buildRescueTwinProp, cargoDoorPoint } from './aircraft.js';
import { altitudeFt, crosswindKt, newPlaneState, updateFlightModel } from './flight-model.js';
import { advanceAshFront, applyAshDamage, ashThicknessAt, burnFuel, planFuelBurn } from './weather.js';
import { SORTIES, currentObjective, decideDivertOrPush, gradeTouchdown, islandByShort, sortieDebrief, startSortie } from './missions.js';
import { REFITS, applyRefit, drawHangarScreen, modsFromSeason, newSeason, roundRect, wrapText } from './refits.js';
import { drawLitGaugePanel } from './cockpit.js';
import { drawAltitudeSpeedHeading, drawDecisionBars, drawDivertOrPushCard, drawFlightWarnings, drawMissionBanner, drawObjectiveMarker, drawToast, hudPanel } from './hud.js';
import { createInput, drawControlLegend } from './input.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudio();
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 1);

const game = {
  mode: 'hangar', // hangar | fuel | flight | debrief
  season: newSeason(),
  run: null,
  plane: null,
  cameraMode: 'chase',
  time: 0,
  toast: null,
  toastUntil: 0,
  divertPending: false,
  crates: [],
  loadingUntil: 0,
  plannedFuel: 110,
  debrief: null,
  hoverRefit: -1,
  hangarMessage: '',
  lastLandingGrade: null,
  finished: false,
};

function mods() { return modsFromSeason(game.season); }
function ashNow() { return advanceAshFront(game.season.sortieIndex); }

function fitCanvas() {
  if (shotName) {
    canvas.width = 1280;
    canvas.height = 720;
    return;
  }
  const scale = Math.min(1, 1600 / window.innerWidth, 900 / window.innerHeight);
  canvas.width = Math.round(window.innerWidth * Math.max(scale, 0.6));
  canvas.height = Math.round(window.innerHeight * Math.max(scale, 0.6));
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ---- season flow ---------------------------------------------------------

function openFuelPlanner() {
  const sortie = SORTIES[game.season.sortieIndex];
  if (!sortie) return;
  const home = ISLANDS[0];
  const target = islandByShort(sortie.to);
  const legM = Math.hypot(target.x - home.x, target.z - home.z);
  const plan = planFuelBurn(legM * (sortie.type === 'survey' ? 1.15 : 2));
  game.fuelPlan = { legM, ...plan };
  game.plannedFuel = clamp(plan.litres + plan.reserve + 18, 40, mods().tankLitres);
  game.mode = 'fuel';
}

function launchSortie() {
  const sortie = SORTIES[game.season.sortieIndex];
  const home = ISLANDS[0];
  const strip = stripOf(home);
  const dir = [Math.sin(strip.heading), -Math.cos(strip.heading)];
  game.run = startSortie(sortie, mods());
  game.plane = newPlaneState(
    [strip.x - dir[0] * (strip.length / 2 - 60), strip.elevation + 3.4, strip.z - dir[1] * (strip.length / 2 - 60)],
    strip.heading,
  );
  game.plane.fuel = game.plannedFuel;
  game.plane.roughTyres = game.season.owned.has('roughTyres');
  game.plane.lampOn = true;
  game.crates = [];
  game.divertPending = false;
  game.lastLandingGrade = null;
  game.finished = false;
  game.mode = 'flight';
  showToast(`SORTIE ${sortie.n} — ${sortie.title.toUpperCase()}`, 'Throttle up with SHIFT. Rotate at 70 kt.');
  statusLine.textContent = `Sortie ${sortie.n}: ${sortie.brief}`;
}

function showToast(text, sub = '') {
  game.toast = { text, sub };
  game.toastUntil = game.time + 4.2;
}

function finishSortie(failed) {
  const run = game.run;
  const plane = game.plane;
  let debrief;
  if (failed) {
    debrief = {
      total: 0,
      lines: [plane.crashed || 'The sortie was abandoned.', 'The crew is pulled from the water by boat.', 'No points — refit, refuel, fly it again.'],
    };
    game.season.log.push(`Sortie ${run.sortie.n} lost: aircraft down, crew recovered.`);
  } else {
    debrief = sortieDebrief(run, game.lastLandingGrade, plane);
    if (game.season.owned.has('rescuePaint')) debrief.total += 10;
    game.season.points += debrief.total;
    if (run.sortie.type === 'medevac' && !run.diverted) game.season.rescued += run.sortie.patients;
    game.season.log.push(
      `Sortie ${run.sortie.n} ${run.sortie.title}: +${debrief.total} pts` +
      (game.lastLandingGrade ? `, landing ${game.lastLandingGrade.grade}.` : '.'),
    );
    game.season.sortieIndex += 1;
  }
  game.debrief = debrief;
  game.mode = 'debrief';
  audio.updateEngineSound(plane, false);
}

// ---- flight update -------------------------------------------------------

function updateFlight(dt) {
  const plane = game.plane;
  const run = game.run;
  if (game.divertPending) {
    if (input.wasPressed('Digit1')) answerDivert('divert');
    if (input.wasPressed('Digit2')) answerDivert('push');
    return; // time holds its breath while the pilot decides
  }
  if (input.wasPressed('KeyC')) {
    game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
  }
  input.brakeArmed = plane.onGround;
  const controls = input.controls();
  if (plane.onGround && plane.speedKt < 3 && controls.throttleIn < 0) controls.throttleIn = 0;
  updateFlightModel(plane, controls, dt, mods());
  const ash = ashThicknessAt(plane.pos[0], plane.pos[1], plane.pos[2], ashNow().ashLevel);
  applyAshDamage(plane, ash, dt, mods());
  burnFuel(plane, dt, mods());
  audio.updateEngineSound(plane, true);
  if ((plane.stalling || plane.heat > 1) && Math.random() < dt * 1.4) audio.warningBeep();

  handleTouchdown();
  updateCrates(dt);
  updateObjectives(dt);
  maybeOfferDivert();
  if (plane.crashed && !game.finished) {
    game.finished = true;
    setTimeout(() => finishSortie(true), 1400);
  }
}

function answerDivert(choice) {
  const result = decideDivertOrPush(game.run, choice);
  game.divertPending = false;
  showToast(result.message, choice === 'divert' ? 'Partial credit. Whole aircraft.' : 'Full credit on the table.');
}

function maybeOfferDivert() {
  const run = game.run;
  const plane = game.plane;
  if (!run.sortie.divert || run.divertOffered || plane.onGround) return;
  const target = run.target;
  const dist = Math.hypot(plane.pos[0] - target.x, plane.pos[2] - target.z);
  if (dist < 1650 && run.phase === 0) {
    run.divertOffered = true;
    game.divertPending = true;
    audio.divertAlarm();
  }
}

function handleTouchdown() {
  const plane = game.plane;
  if (!plane.touchdown) return;
  const td = plane.touchdown;
  plane.touchdown = null;
  if (td.sinkFpm < 60) return; // a skip, not a landing
  let best = null;
  for (const island of ISLANDS) {
    const strip = stripOf(island);
    const dist = Math.hypot(td.x - strip.x, td.z - strip.z);
    if (dist < strip.length * 0.75 && (!best || dist < best.dist)) best = { island, strip, dist };
  }
  if (best) {
    const grade = gradeTouchdown(td, best.strip, game.run.wind);
    game.lastLandingGrade = grade;
    plane.damage = Math.min(100, plane.damage + grade.gearDamage * (plane.roughTyres ? 0.5 : 1));
    showToast(`TOUCHDOWN — ${grade.grade}`, grade.detail);
    audio.touchdownThud(grade.grade);
  } else if (td.speedKt > 30) {
    showToast('ROUGH FIELD LANDING', 'No strip here — the gear takes the argument.');
    plane.damage = Math.min(100, plane.damage + 9);
    audio.touchdownThud('HARD');
  }
}

function updateCrates(dt) {
  for (const crate of game.crates) {
    if (crate.landed) continue;
    crate.vy = Math.max(crate.vy - 9.8 * dt, -7.5); // parachute descent
    crate.pos[0] += crate.vx * dt;
    crate.pos[1] += crate.vy * dt;
    crate.pos[2] += crate.vz * dt;
    crate.vx *= 1 - dt * 0.55;
    crate.vz *= 1 - dt * 0.55;
    const ground = Math.max(groundHeightAt(crate.pos[0], crate.pos[2]), 0);
    if (crate.pos[1] <= ground + 1) {
      crate.pos[1] = ground + 1;
      crate.landed = true;
      const obj = currentObjective(game.run);
      if (obj && obj.kind === 'drop') {
        const dist = Math.hypot(crate.pos[0] - obj.x, crate.pos[2] - obj.z);
        const window_ = mods().cargoRack ? 240 : 165;
        if (dist < window_) {
          game.season.cratesDropped += 1;
          showToast('CRATE ON THE MARKER', `${Math.round(dist)} m from the village cross.`);
          audio.ringChime();
        } else {
          showToast('CRATE IN THE SCRUB', `${Math.round(dist)} m off — the village will walk for it.`);
        }
      }
    }
  }
}

function updateObjectives(dt) {
  const run = game.run;
  const plane = game.plane;
  const obj = currentObjective(run);
  if (!obj || game.finished) return;

  if (obj.kind === 'ring') {
    const dist = Math.hypot(plane.pos[0] - obj.x, plane.pos[1] - obj.y, plane.pos[2] - obj.z);
    if (dist < obj.radius) {
      obj.done = true;
      game.season.ringsFlown += 1;
      run.phase += 1;
      audio.ringChime();
      const next = currentObjective(run);
      showToast('SURVEY RING CLEARED', next ? next.label : 'Corridor mapped.');
    }
  } else if (obj.kind === 'drop') {
    if (input.wasPressed('Space') && obj.cratesLeft > 0 && !plane.onGround) {
      obj.cratesLeft -= 1;
      const door = cargoDoorPoint(plane);
      game.crates.push({
        pos: [...door],
        vx: Math.sin(plane.heading) * plane.speedKt * 0.5144,
        vy: -2,
        vz: -Math.cos(plane.heading) * plane.speedKt * 0.5144,
        landed: false,
      });
      audio.crateAway();
      showToast('CRATE AWAY', obj.cratesLeft ? `${obj.cratesLeft} still aboard.` : 'Last crate away — head home.');
      if (obj.cratesLeft === 0) {
        setTimeout(() => { if (currentObjective(run) === obj) run.phase += 1; }, 2600);
      }
    }
  } else if (obj.kind === 'land-pickup') {
    if (plane.onGround && plane.speedKt < 4 && Math.hypot(plane.pos[0] - obj.x, plane.pos[2] - obj.z) < 330) {
      if (!game.loadingUntil) {
        game.loadingUntil = game.time + (mods().stretcherBay ? 2 : 4);
        showToast('LOADING STRETCHERS', `${run.sortie.patients} patients coming aboard…`);
      } else if (game.time >= game.loadingUntil) {
        game.loadingUntil = 0;
        run.phase += 1;
        showToast('PATIENTS ABOARD', 'Bring them home to Ember Cay.');
        audio.ringChime();
      }
    }
  } else if (obj.kind === 'land-home') {
    const strip = stripOf(ISLANDS[0]);
    if (plane.onGround && plane.speedKt < 4 && Math.hypot(plane.pos[0] - strip.x, plane.pos[2] - strip.z) < 380 && run.phase > 0) {
      game.finished = true;
      setTimeout(() => finishSortie(false), 900);
    }
  }
}

// ---- rendering -----------------------------------------------------------

function flightCamera() {
  const plane = game.plane;
  const shake = plane.shake || 0;
  const jx = Math.sin(game.time * 47) * shake * 0.35;
  const jy = Math.cos(game.time * 53) * shake * 0.3;
  if (game.cameraMode === 'cockpit') {
    return makeCamera(
      [plane.pos[0] + jx * 0.2, plane.pos[1] + 1.55 + jy * 0.2, plane.pos[2]],
      plane.heading + input.lookYaw,
      plane.pitch + input.lookPitch - 0.11,
      plane.roll * 0.92,
    );
  }
  const back = 23;
  const heading = plane.heading + input.lookYaw;
  const camPos = [
    plane.pos[0] - Math.sin(heading) * back + jx,
    plane.pos[1] + 7.5 + jy,
    plane.pos[2] + Math.cos(heading) * back,
  ];
  const minY = groundHeightAt(camPos[0], camPos[2]) + 4;
  camPos[1] = Math.max(camPos[1], minY);
  return makeCamera(camPos, heading, plane.pitch * 0.55 - 0.10 + input.lookPitch, plane.roll * 0.55);
}

function renderFlight() {
  const w = canvas.width;
  const h = canvas.height;
  const plane = game.plane;
  const run = game.run;
  const camera = flightCamera();
  drawDuskSky(ctx, w, h, camera, game.time);
  const scene = new Scene();
  const { ashLevel, closedStrips } = ashNow();
  buildVolcanicArchipelago(scene, game.time, ashLevel, closedStrips);
  const obj = currentObjective(run);
  const rings = run.objectives.filter((o) => o.kind === 'ring');
  placeRunwaysAndRings(scene, rings, game.time);
  if (obj && obj.kind === 'drop') drawDropMarker(scene, obj);
  for (const crate of game.crates) drawCrate(scene, crate);
  if (game.cameraMode === 'chase') buildRescueTwinProp(scene, plane, game.time);
  const project = scene.render(ctx, camera, w, h);

  if (plane.inAsh > 0.1) drawAshSpecks(w, h, plane.inAsh);
  if (game.cameraMode === 'cockpit') {
    drawLitGaugePanel(ctx, w, h, plane, mods().tankLitres, game.time);
  }
  drawMissionBanner(ctx, w, h, run, obj);
  drawAltitudeSpeedHeading(ctx, w, h, plane);
  drawDecisionBars(ctx, w, h, plane, mods().tankLitres);
  drawObjectiveMarker(ctx, w, h, project, obj, plane, mods().radioBeacon);
  drawFlightWarnings(ctx, w, h, plane, flareCueText());
  if (game.divertPending) drawDivertOrPushCard(ctx, w, h, run, plane);
  if (game.toast && game.time < game.toastUntil && !game.divertPending) {
    drawToast(ctx, w, h, game.toast.text, game.toast.sub);
  }
  drawControlLegend(ctx, w, h, 'flight');
}

function drawDropMarker(scene, obj) {
  const pulse = 0.7 + 0.3 * Math.sin(game.time * 3.2);
  for (let i = 0; i < 16; i++) {
    const a0 = (i / 16) * Math.PI * 2;
    const a1 = ((i + 1) / 16) * Math.PI * 2;
    const gy = Math.max(groundHeightAt(obj.x, obj.z), 0) + 1.2;
    scene.addQuad(
      [obj.x + Math.cos(a0) * 95, gy, obj.z + Math.sin(a0) * 95],
      [obj.x + Math.cos(a1) * 95, gy, obj.z + Math.sin(a1) * 95],
      [obj.x + Math.cos(a1) * 78, gy, obj.z + Math.sin(a1) * 78],
      [obj.x + Math.cos(a0) * 78, gy, obj.z + Math.sin(a0) * 78],
      [255 * pulse, 209 * pulse, 102], { glow: true },
    );
  }
  scene.addSprite([obj.x, groundHeightAt(obj.x, obj.z) + 26, obj.z], 9, [255, 209, 102], 0.8, true);
}

function drawCrate(scene, crate) {
  scene.addBox(crate.pos, [2.6, 2.6, 2.6], 0.4, [176, 132, 74], { topColor: [206, 52, 44] });
  if (!crate.landed) {
    scene.addSprite([crate.pos[0], crate.pos[1] + 6.5, crate.pos[2]], 5.2, [240, 238, 230], 0.92);
    scene.addLine(crate.pos, [crate.pos[0], crate.pos[1] + 5.5, crate.pos[2]], [220, 220, 220], 1.5);
  }
}

function drawAshSpecks(w, h, thickness) {
  const rng = seededRandom(Math.floor(game.time * 12) + seed);
  ctx.fillStyle = 'rgba(120,112,108,0.5)';
  const count = Math.round(thickness * 130);
  for (let i = 0; i < count; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 1 + rng() * 3.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = `rgba(105,98,96,${thickness * 0.20})`;
  ctx.fillRect(0, 0, w, h);
}

// Flare cue when low on final: live sink rate against the grade bands.
function flareCueText() {
  const plane = game.plane;
  if (!plane || plane.onGround) return game.flareOverride || null;
  const aglFt = altitudeFt(plane) - Math.max(0, groundHeightAt(plane.pos[0], plane.pos[2])) * 3.28;
  let nearStrip = null;
  for (const island of ISLANDS) {
    const strip = stripOf(island);
    const dist = Math.hypot(plane.pos[0] - strip.x, plane.pos[2] - strip.z);
    if (dist < 950) nearStrip = { island, strip, dist };
  }
  if (nearStrip && aglFt < 260 && plane.speedKt < 125) {
    const xwind = Math.abs(crosswindKt(game.run.wind.fromDeg, game.run.wind.kt, nearStrip.strip.heading));
    const sink = Math.round(-plane.verticalFpm);
    return `FLARE — SINK ${sink} FPM · CROSSWIND ${xwind.toFixed(0)} KT · ${nearStrip.island.name.toUpperCase()}`;
  }
  return game.flareOverride || null;
}

// ---- fuel planner & debrief screens --------------------------------------

function renderFuelPlanner() {
  const w = canvas.width;
  const h = canvas.height;
  const sortie = SORTIES[game.season.sortieIndex];
  const plan = game.fuelPlan;
  const tank = mods().tankLitres;
  drawHangarScreen(ctx, w, h, game.season, ashNow().closedStrips, -1, '');
  ctx.fillStyle = 'rgba(6,8,16,0.72)';
  ctx.fillRect(0, 0, w, h);
  const cw = w * 0.52;
  const ch = h * 0.52;
  const x = (w - cw) / 2;
  const y = h * 0.22;
  hudPanel(ctx, x, y, cw, ch, 0.94);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb26b';
  ctx.font = `800 ${Math.round(h * 0.04)}px system-ui, sans-serif`;
  ctx.fillText('FUEL PLANNER', w / 2, y + h * 0.07);
  ctx.fillStyle = '#f7efdd';
  ctx.font = `600 ${Math.round(h * 0.027)}px system-ui, sans-serif`;
  ctx.fillText(
    `Sortie ${sortie.n} to ${islandByShort(sortie.to).name}: ${(plan.legM / 1000).toFixed(1)} km leg · ` +
    `${plan.minutes} min at cruise`,
    w / 2, y + h * 0.125,
  );
  ctx.fillText(
    `Planned burn ${plan.litres} L + reserve ${plan.reserve} L = ${plan.litres + plan.reserve} L`,
    w / 2, y + h * 0.17,
  );
  // Tank gauge with planned/reserve marks.
  const gx = x + cw * 0.12;
  const gw = cw * 0.76;
  const gy = y + h * 0.24;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, gx, gy, gw, h * 0.055, 8);
  ctx.fill();
  const frac = game.plannedFuel / tank;
  ctx.fillStyle = game.plannedFuel < plan.litres + plan.reserve ? '#ff6b5e' : '#ffd166';
  roundRect(ctx, gx, gy, gw * frac, h * 0.055, 8);
  ctx.fill();
  const markX = gx + gw * clamp((plan.litres + plan.reserve) / tank, 0, 1);
  ctx.fillStyle = '#8ff5d2';
  ctx.fillRect(markX - 2, gy - 8, 4, h * 0.055 + 16);
  ctx.font = `700 ${Math.round(h * 0.024)}px system-ui, sans-serif`;
  ctx.fillText('planned + reserve', markX, gy - 14);
  ctx.fillStyle = '#f7efdd';
  ctx.font = `800 ${Math.round(h * 0.045)}px ui-monospace, monospace`;
  ctx.fillText(`${Math.round(game.plannedFuel)} L / ${tank} L`, w / 2, y + h * 0.385);
  ctx.font = `600 ${Math.round(h * 0.026)}px system-ui, sans-serif`;
  ctx.fillStyle = game.plannedFuel < plan.litres + plan.reserve ? '#ff6b5e' : '#8ff5d2';
  ctx.fillText(
    game.plannedFuel < plan.litres
      ? 'Below planned burn — you will glide home or not at all.'
      : game.plannedFuel < plan.litres + plan.reserve
        ? 'Inside the reserve. One divert and the tanks run dry.'
        : 'Comfortable. Extra fuel is weight, but ash does not negotiate.',
    w / 2, y + h * 0.435,
  );
  ctx.fillStyle = '#f7efdd';
  ctx.fillText('← → adjust fuel · ENTER take off · ESC hangar', w / 2, y + h * 0.485);
  ctx.textAlign = 'left';
}

function renderDebrief() {
  const w = canvas.width;
  const h = canvas.height;
  drawHangarScreen(ctx, w, h, game.season, ashNow().closedStrips, -1, '');
  ctx.fillStyle = 'rgba(6,8,16,0.68)';
  ctx.fillRect(0, 0, w, h);
  const cw = w * 0.56;
  const x = (w - cw) / 2;
  const y = h * 0.20;
  hudPanel(ctx, x, y, cw, h * 0.56, 0.95);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb26b';
  ctx.font = `800 ${Math.round(h * 0.042)}px system-ui, sans-serif`;
  ctx.fillText('SORTIE DEBRIEF', w / 2, y + h * 0.075);
  ctx.textAlign = 'left';
  ctx.font = `600 ${Math.round(h * 0.028)}px system-ui, sans-serif`;
  game.debrief.lines.forEach((line, i) => {
    ctx.fillStyle = '#f7efdd';
    wrapText(ctx, line, x + cw * 0.08, y + h * (0.15 + i * 0.055), cw * 0.84, h * 0.04);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8ff5d2';
  ctx.font = `800 ${Math.round(h * 0.04)}px system-ui, sans-serif`;
  const done = game.season.sortieIndex >= SORTIES.length;
  ctx.fillText(
    done ? `SEASON COMPLETE — ${game.season.points} PTS · ${game.season.rescued} RESCUED` : `+${game.debrief.total} PTS · SEASON ${game.season.points} PTS`,
    w / 2, y + h * 0.47,
  );
  ctx.fillStyle = '#f7efdd';
  ctx.font = `600 ${Math.round(h * 0.026)}px system-ui, sans-serif`;
  ctx.fillText(done ? 'ENTER flies a new season' : 'ENTER back to the hangar — spend points on refits', w / 2, y + h * 0.525);
  ctx.textAlign = 'left';
}

// ---- hangar interaction ----------------------------------------------------

function refitCardAt(mx, my) {
  const w = canvas.width;
  const h = canvas.height;
  const cardW = w * 0.295;
  const cardH = h * 0.096;
  for (let i = 0; i < REFITS.length; i++) {
    const x = w * 0.035 + (i % 2) * (cardW + w * 0.012);
    const y = h * 0.252 + Math.floor(i / 2) * (cardH + h * 0.012);
    if (mx >= x && mx <= x + cardW && my >= y && my <= y + cardH) return i;
  }
  return -1;
}

function updateHangar() {
  game.hoverRefit = refitCardAt(input.mouse.x, input.mouse.y);
  const quickKeys = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'];
  quickKeys.forEach((code, i) => {
    if (input.wasPressed(code)) buyRefit(i);
  });
  if (input.mouse.clicked && game.hoverRefit >= 0) buyRefit(game.hoverRefit);
  if (input.wasPressed('Enter') || input.wasPressed('KeyF')) {
    if (game.season.sortieIndex >= SORTIES.length) {
      game.season = newSeason();
    } else {
      openFuelPlanner();
    }
  }
}

function buyRefit(index) {
  const refit = REFITS[index];
  const result = applyRefit(game.season, refit.id);
  game.hangarMessage = result.ok
    ? `${refit.name} fitted. ${game.season.points} pts left.`
    : `${refit.name}: ${result.why} (${refit.cost} pts, you have ${game.season.points}).`;
  if (result.ok) audio.refitClunk();
}

// ---- deterministic screenshot presets -------------------------------------
// ?shot=cover|cockpit|decision|hangar&seed=1 freezes one composed frame of the
// real game: same code paths, fixed state, fixed clock.

function setupShot(name) {
  game.time = 12.4;
  if (name === 'hangar') {
    game.mode = 'hangar';
    game.season.sortieIndex = 4;
    game.season.points = 640;
    game.season.rescued = 9;
    game.season.cratesDropped = 3;
    game.season.ringsFlown = 5;
    ['ashFilter', 'stolFlaps', 'radioBeacon', 'roughTyres'].forEach((id) => game.season.owned.add(id));
    game.season.log = [
      'Sortie 1 First stretcher: +208 pts, landing PERFECT.',
      'Sortie 2 Water for Voru: +186 pts, landing FIRM.',
      'Refit fitted: Ash intake filters (−140 pts).',
      'Sortie 3 Map the corridor: +264 pts, PERFECT.',
      'Sortie 4 Senn clinic: +141 pts, diverted.',
      'Senn strip buried overnight. Ash front still moving.',
    ];
    game.hangarMessage = 'Click a refit to fit it · ENTER flies Sortie 5 · F plans fuel';
    return;
  }
  if (name === 'cover') {
    game.season.sortieIndex = 2;
    game.season.owned.add('radioBeacon');
    game.run = startSortie(SORTIES[2], mods());
    game.run.phase = 2;
    const asha = islandByShort('ASHA');
    game.plane = newPlaneState([-520, 470, -1180], 0.30);
    game.plane.speedKt = 126;
    game.plane.throttle = 0.68;
    game.plane.pitch = 0.045;
    game.plane.roll = -0.16;
    game.plane.onGround = false;
    game.plane.fuel = 96;
    game.plane.damage = 14;
    game.plane.heat = 0.62;
    game.plane.inAsh = 0.06;
    game.plane.propAngle = 1.1;
    const ring = game.run.objectives[2];
    ring.x = -393;
    ring.y = 512;
    ring.z = -1591;
    ring.radius = 74;
    ring.heading = 0.30;
    game.run.objectives[0].done = true;
    game.run.objectives[1].done = true;
    game.cameraMode = 'chase';
    game.mode = 'flight';
    return;
  }
  if (name === 'cockpit') {
    game.season.sortieIndex = 0;
    game.run = startSortie(SORTIES[0], mods());
    game.run.wind = { fromDeg: 262, kt: 15 };
    const kala = islandByShort('KALA');
    const strip = stripOf(kala);
    const dir = [Math.sin(strip.heading), -Math.cos(strip.heading)];
    game.plane = newPlaneState(
      [strip.x - dir[0] * 760, strip.elevation + 128, strip.z - dir[1] * 760],
      strip.heading,
    );
    game.plane.speedKt = 79;
    game.plane.throttle = 0.34;
    game.plane.pitch = -0.055;
    game.plane.roll = 0.05;
    game.plane.onGround = false;
    game.plane.fuel = 84;
    game.plane.damage = 9;
    game.plane.heat = 0.58;
    game.plane.verticalFpm = -320;
    game.plane.inAsh = 0.04;
    game.plane.propAngle = 2.2;
    game.cameraMode = 'cockpit';
    game.mode = 'flight';
    game.flareOverride = 'FLARE — SINK 320 FPM · CROSSWIND 14 KT · KALA STRIP';
    return;
  }
  if (name === 'decision') {
    game.season.sortieIndex = 4;
    game.season.owned.add('ashFilter');
    game.season.owned.add('radioBeacon');
    game.run = startSortie(SORTIES[4], mods());
    const tova = islandByShort('TOVA');
    game.plane = newPlaneState([tova.x - 1150, 430, tova.z + 780], 1.02);
    game.plane.speedKt = 118;
    game.plane.throttle = 0.62;
    game.plane.pitch = 0.02;
    game.plane.roll = 0.22;
    game.plane.onGround = false;
    game.plane.fuel = 41;
    game.plane.damage = 34;
    game.plane.heat = 0.88;
    game.plane.inAsh = 0.34;
    game.plane.propAngle = 0.7;
    game.cameraMode = 'chase';
    game.mode = 'flight';
    game.divertPending = true;
    game.crates = [{
      pos: [tova.x - 1400, 335, tova.z + 480], vx: 0, vy: -7, vz: 0, landed: false,
    }];
    return;
  }
}

// ---- main loop -------------------------------------------------------------

let lastStamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastStamp) / 1000);
  lastStamp = now;
  if (input.anyGesture) audio.ensureStarted();
  if (!shotName) {
    game.time += dt;
    if (game.mode === 'hangar') updateHangar();
    else if (game.mode === 'fuel') updateFuelPlanner();
    else if (game.mode === 'flight') updateFlight(dt);
    else if (game.mode === 'debrief' && input.wasPressed('Enter')) {
      game.mode = 'hangar';
      game.hangarMessage = '';
    }
  }
  if (game.mode === 'hangar') {
    drawHangarScreen(ctx, canvas.width, canvas.height, game.season, ashNow().closedStrips, game.hoverRefit, game.hangarMessage);
  } else if (game.mode === 'fuel') {
    renderFuelPlanner();
  } else if (game.mode === 'flight') {
    renderFlight();
  } else if (game.mode === 'debrief') {
    renderDebrief();
  }
  input.endFrame();
  requestAnimationFrame(frame);
}

function updateFuelPlanner() {
  const tank = mods().tankLitres;
  if (input.keys.has('ArrowLeft')) game.plannedFuel = clamp(game.plannedFuel - 1.4, 20, tank);
  if (input.keys.has('ArrowRight')) game.plannedFuel = clamp(game.plannedFuel + 1.4, 20, tank);
  if (input.wasPressed('Escape')) game.mode = 'hangar';
  if (input.wasPressed('Enter')) launchSortie();
}

if (shotName) setupShot(shotName);
statusLine.textContent = 'EMBERLINE hangar. Press Enter to plan fuel and fly sortie 1.';
requestAnimationFrame(frame);

// Keep lerp referenced for camera smoothing experiments in the outline.
export { lerp as _cameraLerp };
