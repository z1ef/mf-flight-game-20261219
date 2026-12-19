// Seeded course generation: the valley, its 12 rings, 8 thermals, the gust
// schedule, the home runway and the rival's pace plan. The same seed always
// builds the same course, so screenshots and replays are reproducible.
import { COURSE, MISSIONS } from './config.js';
import { makeRng, rngRange, clamp } from './random.js';

// Rolling valley floor: gentle undulation, rising walls at the edges, a flat
// pad around the home runway. Pure function of (x, z) and the seed's phases.
export function groundHeight(course, x, z) {
  const p = course.phases;
  let h =
    14 * Math.sin(z * 0.0016 + p[0]) +
    9 * Math.sin(x * 0.004 + z * 0.0009 + p[1]) +
    5 * Math.sin((x + z) * 0.011 + p[2]);
  const wall = Math.max(0, Math.abs(x) - 480) / 260;
  h += wall * wall * 170; // valley walls climb away on both sides
  // A graded pad under the whole runway (z from -560 to 40, x within 40 m),
  // blending back to the rolling floor over 180 m, so the physics ground
  // and the drawn strip agree everywhere a landing can happen.
  const dx = Math.max(Math.abs(x) - 40, 0);
  const dz = Math.max(Math.abs(z + 260) - 300, 0);
  const runwayFlat = clamp(1 - Math.hypot(dx, dz) / 180, 0, 1);
  return h * (1 - runwayFlat) + 2 * runwayFlat;
}

export function buildCourse(seed, missionIndex) {
  const rng = makeRng(seed * 7919 + missionIndex * 104729 + 13);
  const mission = MISSIONS[missionIndex];
  const phases = [rng() * 6.28, rng() * 6.28, rng() * 6.28, rng() * 6.28];

  // Rings march north, wandering laterally and in altitude so the pilot must
  // manage energy: low rings reward a dive, high rings demand a thermal.
  const rings = [];
  let x = 0;
  let y = 420;
  for (let i = 0; i < mission.rings; i++) {
    const z = 520 + i * ((COURSE.courseLength - 900) / Math.max(1, mission.rings - 1));
    x = clamp(x + rngRange(rng, -240, 240), -350, 350);
    // Altitude steps respect glider physics: a leg is ~15 s of flight, so a
    // climb step stays within what one thermal (or a boost zoom) can repay,
    // while descents are free. The first ring stays near release altitude.
    y = i === 0 ? clamp(y + rngRange(rng, -30, 25), 380, 450) : clamp(y + rngRange(rng, -110, 50), 200, 640);
    rings.push({ x, y, z, r: COURSE.ringRadius, passed: false, centreQuality: 0 });
  }

  // Thermals: one is seeded on every leg that climbs (midway, offset from
  // the ring line so detouring is a decision), the rest fill the valley.
  const thermals = [];
  const climbingLegs = [];
  for (let i = 1; i < rings.length; i++) {
    if (rings[i].y > rings[i - 1].y + 8) climbingLegs.push(i);
  }
  for (const i of climbingLegs) {
    if (thermals.length >= COURSE.thermalCount) break;
    thermals.push({
      x: clamp((rings[i - 1].x + rings[i].x) / 2 + rngRange(rng, -130, 130), -430, 430),
      z: (rings[i - 1].z + rings[i].z) / 2 + rngRange(rng, -80, 80),
      r: COURSE.thermalRadius * rngRange(rng, 0.9, 1.2),
      strength: rngRange(rng, 0.9, 1.15),
      phase: rng() * 6.28,
    });
  }
  while (thermals.length < COURSE.thermalCount) {
    const anchor = rings[Math.floor(rng() * rings.length)];
    thermals.push({
      x: clamp(anchor.x + rngRange(rng, -220, 220), -430, 430),
      z: anchor.z + rngRange(rng, -300, 300),
      r: COURSE.thermalRadius * rngRange(rng, 0.85, 1.2),
      strength: rngRange(rng, 0.75, 1.15),
      phase: rng() * 6.28,
    });
  }

  // Gusts: timed crosswind events with a warning, seeded so a replay gusts
  // at the same moments.
  const gusts = [];
  for (let i = 0; i < COURSE.gustCount; i++) {
    gusts.push({
      at: 18 + i * rngRange(rng, 26, 44),
      duration: rngRange(rng, 4, 7),
      push: rngRange(rng, 3.5, 7) * (rng() < 0.5 ? -1 : 1), // m/s sideways
      warned: false,
      fired: false,
    });
  }
  gusts.sort((a, b) => a.at - b.at);

  // Decorative but seeded: clouds, trees and the river bend.
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    clouds.push({
      x: rngRange(rng, -900, 900),
      y: rngRange(rng, 880, 1280),
      z: rngRange(rng, -400, COURSE.courseLength + 600),
      scale: rngRange(rng, 55, 140),
    });
  }
  const trees = [];
  for (let i = 0; i < 90; i++) {
    trees.push({ x: rngRange(rng, -560, 560), z: rngRange(rng, -200, COURSE.courseLength), s: rngRange(rng, 7, 15) });
  }

  return {
    seed,
    missionIndex,
    mission,
    phases,
    rings,
    thermals,
    gusts,
    clouds,
    trees,
    finishZ: COURSE.courseLength,
    runway: { x: 0, z: -260, heading: 0, length: 560, width: 34 },
    start: { x: 0, y: 420, z: 0, heading: 0 },
    // The rival flies a pace plan: target speed per ring leg, seeded.
    rivalLegSpeeds: rings.map(() => rngRange(rng, 23.5, 28.5)),
  };
}

// Lift (m/s) a thermal gives at a point: strongest at the core, fading with
// altitude toward the thermal top.
export function thermalLiftAt(course, x, y, z) {
  let lift = 0;
  let inside = null;
  for (const t of course.thermals) {
    const dx = x - t.x;
    const dz = z - t.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > t.r * t.r || y > COURSE.thermalTop) continue;
    const core = 1 - Math.sqrt(d2) / t.r;
    const altFade = clamp(1 - Math.max(0, y - 620) / (COURSE.thermalTop - 620), 0.15, 1);
    const here = COURSE.thermalMaxLift * t.strength * (0.35 + 0.65 * core) * altFade;
    if (here > lift) {
      lift = here;
      inside = t;
    }
  }
  return { lift, thermal: inside };
}
