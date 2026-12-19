// The rival glider: an AI pilot flying the same ring course with its own
// pace plan. It steers through the same flight model the player uses, with
// seeded wobble, so the race is honest: beat its line, not a timer.
import { GLIDER } from './config.js';
import { newFlight, stepFlight, energyPitch } from './flight.js';
import { angleDelta, clamp, makeRng } from './random.js';

export function newRival(course) {
  const flight = newFlight(course);
  flight.x = -14; // starts a wingspan to the left of the player
  flight.z = -30;
  return {
    flight,
    rng: makeRng(course.seed * 31 + 7),
    finishedAt: null,
    wobblePhase: 0,
  };
}

// Steer the rival toward its next ring (or the finish), hunting a thermal
// when low. Returns the input fed to stepFlight.
export function rivalInput(rival, course, dt) {
  const f = rival.flight;
  rival.wobblePhase += dt;
  let target;
  if (f.nextRing < course.rings.length) {
    const r = course.rings[f.nextRing];
    target = { x: r.x, y: r.y, z: r.z };
    // Missed the ring plane: commit to a rejoin point south of the ring,
    // then attack it again (pure pursuit would orbit the ring forever).
    if (f.z > r.z + 40) f._rejoin = true;
    if (f._rejoin) {
      target = { x: r.x, y: r.y, z: r.z - 430 };
      if (Math.hypot(target.x - f.x, target.z - f.z) < 120) {
        f._rejoin = false;
        target = { x: r.x, y: r.y, z: r.z };
      }
    }
  } else {
    target = { x: 0, y: 320, z: course.finishZ };
  }
  // The next ring is above us (or we are simply low): detour to the nearest
  // thermal on the leg and climb in it, like a real pilot.
  const nextRing = course.rings[f.nextRing];
  if (nextRing && !f._rejoin && (nextRing.y - f.y > 25 || f.y < 260)) {
    let best = null;
    let bestD = Infinity;
    for (const t of course.thermals) {
      if (t.z < f.z - 350 || t.z > nextRing.z + 150) continue;
      const d = Math.hypot(t.x - f.x, t.z - f.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (best && bestD < 1100 && !f.inThermal) {
      target = { x: best.x, y: nextRing.y + 40, z: best.z };
    } else if (f.inThermal && f.y < nextRing.y + 25) {
      const t = course.thermals.reduce((a, b) => (Math.hypot(b.x - f.x, b.z - f.z) < Math.hypot(a.x - f.x, a.z - f.z) ? b : a));
      const ang = Math.atan2(f.z - t.z, f.x - t.x) + 1.25;
      target = { x: t.x + Math.cos(ang) * t.r * 0.45, y: nextRing.y + 40, z: t.z + Math.sin(ang) * t.r * 0.45 };
    }
  }

  const desiredHeading = Math.atan2(target.x - f.x, target.z - f.z);
  const turn = angleDelta(f.heading, desiredHeading);
  const roll = clamp(turn * 2.0 - Math.sin(f.roll) * 0.3 + Math.sin(rival.wobblePhase * 0.9) * 0.05, -1, 1);

  // Pitch for the target altitude, keeping speed near this leg's pace.
  // Pitch input sets the flight-path angle, so aim vy at the ring's height,
  // capped when slow so the rival buys speed back with a shallow dive.
  const legSpeed = course.rivalLegSpeeds[Math.min(f.nextRing, course.rivalLegSpeeds.length - 1)] || 26;
  const dist = Math.hypot(target.x - f.x, target.z - f.z);
  const desiredVy = clamp((target.y - f.y) / Math.max(1.5, dist / Math.max(12, f.speed)), -7, 6);
  if (nextRing && !f._rejoin && dist < 170 && Math.abs(turn) > 2.3) f._rejoin = true;
  const boost =
    (Math.abs(turn) < 0.3 && f.speed < legSpeed + 2 && f.boost > 25 && dist > 300) ||
    (desiredVy > 1.0 && f.speed < legSpeed + 6 && f.boost > 18);
  const pitch = energyPitch(f, desiredVy, legSpeed, boost);
  return { roll, pitch, boost };
}

export function stepRival(rival, course, dt) {
  if (rival.finishedAt !== null) return;
  const input = rivalInput(rival, course, dt);
  stepFlight(rival.flight, course, input, dt);
  if (rival.flight.finished || rival.flight.nextRing >= course.rings.length) {
    rival.finishedAt = rival.flight.time;
  }
  if (rival.flight.crashed) {
    // The rival puts it in a field and is out of the race.
    rival.finishedAt = Infinity;
  }
}

// Race progress as a single comparable number: rings first, then closeness.
export function raceProgress(flight, course) {
  const ring = course.rings[flight.nextRing];
  if (!ring) return course.rings.length + 1;
  const dist = Math.hypot(ring.x - flight.x, ring.z - flight.z);
  return flight.nextRing + clamp(1 - dist / 1400, 0, 0.95);
}
