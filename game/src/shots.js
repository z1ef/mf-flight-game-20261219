// Screenshot scenes behind ?shot=thermal|gust|title|landing. Each scene
// plays the real flight model forward with the autopilot below — the same
// steering a careful player uses — until the moment worth photographing,
// so every screenshot is a frame of a real flight, reproducible per seed.
import { STEP } from './config.js';
import { stepFlight, currentTarget, energyPitch } from './flight.js';
import { stepRival } from './rival.js';
import { makeCamera, project } from './render.js';
import { angleDelta, clamp } from './random.js';

// Low-altitude climb mode with hysteresis: enter below 290 m, leave above
// 380 m, and only when the course ahead actually needs the altitude.
function lowClimbActive(f, nextRing) {
  if (f.y < 290) f._lowClimb = true;
  if (f.y > 380) f._lowClimb = false;
  return Boolean(f._lowClimb) && (!nextRing || nextRing.y > 320);
}

// The autopilot: steer for the next ring, detour into a thermal when low,
// manage speed with pitch, and fly a proper circuit to land on the runway.
export function autopilotInput(flight, course) {
  const f = flight;
  let target = currentTarget(f, course);
  let wantSpeed = 29;

  // Thermal Hunt: the rings are scenery — hunt lift. Fly to the nearest
  // thermal, circle its core to the top, then glide to the next one.
  if (course.mission.id === 'hunt') {
    // Pick the thermal with the best strength-per-metre-of-glide, circle its
    // core while the lift is strong, and leave once it fades with altitude.
    let best = null;
    let bestScore = -Infinity;
    for (const t of course.thermals) {
      const d = Math.hypot(t.x - f.x, t.z - f.z);
      const score = t.strength * 900 - d;
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    if (f.inThermal && f.y < 740) {
      const t = course.thermals.reduce((a, b) => (Math.hypot(b.x - f.x, b.z - f.z) < Math.hypot(a.x - f.x, a.z - f.z) ? b : a));
      const ang = Math.atan2(f.z - t.z, f.x - t.x) + 1.25;
      target = { x: t.x + Math.cos(ang) * t.r * 0.38, y: 760, z: t.z + Math.sin(ang) * t.r * 0.38 };
      wantSpeed = 20;
    } else if (best) {
      target = { x: best.x, y: 760, z: best.z };
      wantSpeed = 32; // fast glide between thermals
    }
    const desiredHeadingH = Math.atan2(target.x - f.x, target.z - f.z);
    const turnH = angleDelta(f.heading, desiredHeadingH);
    const rollH = clamp(turnH * 2.1 - Math.sin(f.roll) * 0.35, -1, 1);
    const distH = Math.hypot(target.x - f.x, target.z - f.z);
    const desiredVyH = f.inThermal ? 5 : clamp((target.y - f.y) / Math.max(1.5, distH / Math.max(12, f.speed)), -7, 6);
    const boostingH = !f.inThermal && Math.abs(turnH) < 0.3 && f.boost > 25;
    return { roll: rollH, pitch: energyPitch(f, desiredVyH, wantSpeed, boostingH), boost: boostingH };
  }

  // Missed-ring recovery (stateful, on the flight object): once past the
  // ring plane unthreaded, commit to a rejoin point south of the ring —
  // pure pursuit of the ring itself would orbit it forever — then attack.
  const nextRing = course.rings[f.nextRing];
  if (nextRing && f.z > nextRing.z + 40) f._rejoin = true;
  if (nextRing && f._rejoin) {
    target = { x: nextRing.x, y: nextRing.y, z: nextRing.z - 430 };
    if (Math.hypot(target.x - f.x, target.z - f.z) < 120) {
      f._rejoin = false;
      target = { x: nextRing.x, y: nextRing.y, z: nextRing.z };
    }
  } else if (nextRing && nextRing.y - f.y > 25) {
    // The next ring is well above us: climb in the nearest thermal first.
    let best = null;
    let bestD = Infinity;
    for (const t of course.thermals) {
      if (t.z < f.z - 350 || t.z > nextRing.z + 200) continue;
      const d = Math.hypot(t.x - f.x, t.z - f.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (best && bestD < 1200 && !f.inThermal) {
      target = { x: best.x, y: nextRing.y + 40, z: best.z };
    } else if (!best && !f.inThermal) {
      // No thermal on this leg: climb on boost at a slower, steeper speed.
      wantSpeed = 24;
    } else if (f.inThermal && f.y < nextRing.y + 30) {
      const t = course.thermals.reduce((a, b) => (Math.hypot(b.x - f.x, b.z - f.z) < Math.hypot(a.x - f.x, a.z - f.z) ? b : a));
      const ang = Math.atan2(f.z - t.z, f.x - t.x) + 1.25;
      target = { x: t.x + Math.cos(ang) * t.r * 0.45, y: nextRing.y + 40, z: t.z + Math.sin(ang) * t.r * 0.45 };
      wantSpeed = 21;
    }
  }

  if (course.mission.landAfter && f.nextRing >= course.rings.length) {
    // Landing circuit, two phases: join a southbound final over the strip,
    // then fly the glide slope to the touchdown zone, flaring at the end.
    // The aim point always sits ahead on the centreline, so the glider can
    // never orbit a point it has already reached.
    const rw = course.runway;
    const aimZ = rw.z + 220; // touchdown zone, just past the southbound threshold
    if (f._landPhase === undefined) f._landPhase = 0;
    if (f._landPhase === 0) {
      target = { x: rw.x, y: 150, z: rw.z + 950 };
      wantSpeed = 26;
      const nearGate = Math.hypot(target.x - f.x, target.z - f.z) < 170;
      const linedUp = f.z < rw.z + 1050 && Math.abs(angleDelta(f.heading, Math.PI)) < 0.55 && Math.abs(f.x - rw.x) < 140;
      if (nearGate || linedUp) f._landPhase = 1;
    }
    if (f._landPhase === 1) {
      if (f.z < rw.z - 260) {
        f._landPhase = 0; // overshot the strip: go around and rejoin
        target = { x: rw.x, y: 200, z: rw.z + 950 };
        wantSpeed = 26;
      } else {
        const slopeY = clamp((f.z - aimZ) * 0.19, 4, 220);
        target = { x: rw.x, y: slopeY, z: f.z - 300 };
        wantSpeed = 21;
        f._landingVy = f.y < 16 ? -0.85 : clamp((slopeY - f.y) / 3.5, -8, 4);
      }
    }
  } else if (lowClimbActive(f, nextRing)) {
    // Low (with hysteresis, so the 300 m line cannot pin the glider in a
    // climb/descend limit cycle): find the nearest thermal ahead and climb.
    let best = null;
    let bestD = Infinity;
    for (const t of course.thermals) {
      if (t.z < f.z - 80) continue;
      const d = Math.hypot(t.x - f.x, t.z - f.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (best && bestD < 1100 && !f.inThermal) {
      target = { x: best.x, y: 540, z: best.z };
    } else if (f.inThermal && f.y < 520) {
      // Circle the core: aim at a point rotating around the thermal centre.
      const t = course.thermals.reduce((a, b) => (Math.hypot(b.x - f.x, b.z - f.z) < Math.hypot(a.x - f.x, a.z - f.z) ? b : a));
      const ang = Math.atan2(f.z - t.z, f.x - t.x) + 1.25;
      target = { x: t.x + Math.cos(ang) * t.r * 0.45, y: 560, z: t.z + Math.sin(ang) * t.r * 0.45 };
      wantSpeed = 21;
    }
  }

  const desiredHeading = Math.atan2(target.x - f.x, target.z - f.z);
  const turn = angleDelta(f.heading, desiredHeading);
  // Damped steering: lead the turn so the glider settles on the ring line
  // instead of weaving across it.
  const roll = clamp(turn * 2.1 - Math.sin(f.roll) * 0.35, -1, 1);

  const dist = Math.hypot(target.x - f.x, target.z - f.z);
  // Slow down for the final approach to a ring: precision beats pace there.
  if (nextRing && dist < 380 && !f._rejoin) wantSpeed = Math.min(wantSpeed, 25);
  const timeToTarget = Math.max(1.5, dist / Math.max(12, f.speed));
  let desiredVy = clamp((target.y - f.y) / timeToTarget, -7, 6);
  // On final, the glide slope sets the descent rate directly (a 5 s error
  // time-constant), not the time-to-target of a point 300 m ahead.
  if (course.mission.landAfter && f._landPhase === 1 && f._landingVy !== undefined) {
    desiredVy = f._landingVy;
  }
  // Orbit breaker: the ring is close but behind us — commit to the rejoin
  // circuit instead of circling the ring point forever.
  if (nextRing && !f._rejoin && dist < 170 && Math.abs(turn) > 2.3) f._rejoin = true;
  const climbEmergency = nextRing && nextRing.y - f.y > 18 && dist < 320;
  const boosting =
    (Math.abs(turn) < 0.3 && f.speed < wantSpeed + 2 && f.boost > 25 && dist > 300) ||
    (desiredVy > 1.0 && f.speed < wantSpeed + 6 && f.boost > 18) ||
    (climbEmergency && f.boost > 12);
  let pitch = energyPitch(f, desiredVy, wantSpeed, boosting);
  // Flare: below 10 m over the strip, ease the nose up to a gentle sink.
  if (course.mission.landAfter && f._landPhase === 1 && f.y < 10) {
    pitch = energyPitch(f, -0.7, 19, false);
  }
  // Airbrakes on final: descend the glide slope without gaining speed.
  const brake = course.mission.landAfter && f._landPhase === 1 && f.speed > 22;
  return { roll, pitch, boost: boosting, brake };
}

function runSteps(game, maxSeconds, stopWhen) {
  const steps = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < steps; i++) {
    const input = autopilotInput(game.flight, game.course);
    stepFlight(game.flight, game.course, input, STEP);
    if (game.rival) stepRival(game.rival, game.course, STEP);
    game.time = game.flight.time;
    if (stopWhen && stopWhen(game)) break;
    if (game.flight.crashed || game.flight.finished || game.flight.landed) break;
  }
}

// Stage a named scene on a freshly reset game. Returns the screen to show.
export function stageShot(name, game) {
  const f = game.flight;
  if (name === 'title') {
    // On final approach to the home strip at dawn: runway ahead, valley and
    // the first rings beyond it, title card over the top.
    f.x = 0;
    f.y = 150;
    f.z = -760;
    f.heading = 0;
    f.speed = 24;
    f.pitch = -0.05;
    game.time = 3.2;
    return 'title';
  }
  if (name === 'gust') {
    runSteps(game, 240, (g) => g.flight.gustActive && g.flight.nextRing >= 4 && g.flight.time > 30);
    if (!f.gustActive) {
      // Fall back to the next gust wherever it finds us.
      runSteps(game, 240, (g) => g.flight.gustActive);
    }
    return 'play';
  }
  if (name === 'landing') {
    runSteps(game, 600, (g) => g.flight.landed !== null);
    return 'play';
  }
  // Default 'thermal': the cover shot — climbing inside a thermal with the
  // next ring ahead and the rival in frame. The race autopilot rarely needs
  // a thermal, so after ring 1 a dedicated thermal pilot takes over: fly to
  // the nearest thermal ahead and circle its core until the frame is right.
  runSteps(game, 120, (g) => g.flight.nextRing >= 1);
  const thermalPilot = (g) => {
    const fl = g.flight;
    let best = null;
    let bestD = Infinity;
    for (const t of g.course.thermals) {
      if (t.z < fl.z - 150) continue;
      const d = Math.hypot(t.x - fl.x, t.z - fl.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    let target = best ? { x: best.x, y: 560, z: best.z } : { x: 0, y: 500, z: fl.z + 600 };
    let wantSpeed = 26;
    if (fl.inThermal && best) {
      const ang = Math.atan2(fl.z - best.z, fl.x - best.x) + 1.25;
      target = { x: best.x + Math.cos(ang) * best.r * 0.38, y: 560, z: best.z + Math.sin(ang) * best.r * 0.38 };
      wantSpeed = 20;
    }
    const turn = angleDelta(fl.heading, Math.atan2(target.x - fl.x, target.z - fl.z));
    const roll = clamp(turn * 2.1 - Math.sin(fl.roll) * 0.35, -1, 1);
    const dist = Math.hypot(target.x - fl.x, target.z - fl.z);
    const desiredVy = fl.inThermal ? 5 : clamp((target.y - fl.y) / Math.max(1.5, dist / Math.max(12, fl.speed)), -7, 6);
    return { roll, pitch: energyPitch(fl, desiredVy, wantSpeed, false), boost: false };
  };
  const steps = Math.floor(300 / STEP);
  for (let i = 0; i < steps; i++) {
    stepFlight(f, game.course, thermalPilot(game), STEP);
    if (game.rival) stepRival(game.rival, game.course, STEP);
    game.time = f.time;
    const r = game.course.rings[f.nextRing];
    const ringNear = r && Math.hypot(r.x - f.x, r.z - f.z) < 850;
    // The rival must be inside the frame, not clipped at its edge: check
    // its projected position on the 1280x800 capture canvas.
    let rivalInFrame = false;
    if (game.rival) {
      const cam = makeCamera(f, 1280, 800);
      const rp = project(cam, game.rival.flight.x, game.rival.flight.y, game.rival.flight.z);
      rivalInFrame = rp && rp.x > 150 && rp.x < 1130 && rp.y > 60 && rp.y < 620;
    }
    if (f.inThermal && f.vy > 1.8 && ringNear && rivalInFrame) break;
    if (f.crashed || f.finished) break;
  }
  if (!f.inThermal) {
    runSteps(game, 300, (g) => g.flight.inThermal && g.flight.vy > 1.2);
  }
  return 'play';
}
