// Flight model: energy trading between altitude and speed, stall behaviour,
// thermal lift, gust push, ring threading, ground contact and landing
// judgement. Pure simulation: step(state, input, dt) mutates the state and
// returns the events that happened, so the autopilot and the player share it.
import { COURSE, DAMAGE, GLIDER, SCORE } from './config.js';
import { groundHeight, thermalLiftAt } from './course.js';
import { angleDelta, clamp } from './random.js';

export const EV = {
  RING: 1,
  RING_CLIP: 2,
  RING_MISSED: 4,
  THERMAL_ENTER: 8,
  STALL: 16,
  GUST: 32,
  GUST_WARN: 64,
  TOUCHDOWN: 128,
  CRASH: 256,
  FINISH: 512,
};

export function newFlight(course) {
  return {
    x: course.start.x,
    y: course.start.y,
    z: course.start.z,
    heading: course.start.heading, // radians, 0 = north (+Z)
    speed: GLIDER.startSpeed,
    roll: 0,
    pitch: 0,
    vy: 0,
    boost: 85,
    hull: 100,
    time: 0,
    nextRing: 0,
    score: 0,
    ringScore: 0,
    climbScore: 0,
    thermalClimb: 0, // metres gained inside thermals (Thermal Hunt target)
    inThermal: false,
    lift: 0,
    stalled: false,
    gustPush: 0,
    gustActive: false,
    landed: null, // { grade, sink, speed, offset } once on the runway
    crashed: false,
    finished: false,
    shake: 0,
    lastEvent: '',
    eventAt: -10,
  };
}

function sinkRate(speed) {
  // Parabolic polar: least sink at best glide, more when slow or fast.
  const d = (speed - GLIDER.bestGlideSpeed) / 18;
  return GLIDER.sinkAtBestGlide * (1 + d * d * 1.6);
}

export function stepFlight(state, course, input, dt) {
  let events = 0;
  if (state.crashed || state.finished || state.landed) return events;
  state.time += dt;

  // --- controls: roll and pitch chase their targets, heading follows bank
  const targetRoll = clamp(input.roll, -1, 1) * GLIDER.maxRoll;
  state.roll += clamp(targetRoll - state.roll, -GLIDER.rollRate * dt, GLIDER.rollRate * dt);
  const targetPitch = clamp(input.pitch, -1, 1) * GLIDER.maxPitch;
  state.pitch += clamp(targetPitch - state.pitch, -GLIDER.pitchRate * dt, GLIDER.pitchRate * dt);
  const turn = Math.sin(state.roll) * GLIDER.turnRate * clamp(26 / state.speed, 0.55, 1.5);
  state.heading += turn * dt;

  // --- energy: pitch is the flight-path angle. Gravity along the path
  // trades speed for height; drag (from the sink polar, g*sink/v) takes
  // speed away; boost adds it back. At the glide angle the two balance and
  // the glider descends at exactly its polar sink rate.
  const boosting = input.boost && state.boost > 0;
  if (boosting) state.boost = Math.max(0, state.boost - GLIDER.boostDrain * dt);
  const gravityAlongPath = -9.81 * Math.sin(state.pitch);
  // Airbrakes (input.brake) multiply drag: the glider's way to descend
  // steeply without gaining speed, essential on final approach.
  const drag = ((9.81 * sinkRate(state.speed)) / Math.max(8, state.speed)) * (input.brake ? 3.4 : 1);
  state.speed += (gravityAlongPath - drag + (boosting ? GLIDER.boostAccel : 0)) * dt;
  state.speed = clamp(state.speed, 6, GLIDER.maxSpeed);

  // --- stall: too slow and the nose drops, the wing shakes
  const wasStalled = state.stalled;
  state.stalled = state.speed < GLIDER.stallSpeed;
  if (state.stalled) {
    state.pitch = Math.max(state.pitch - 1.4 * dt, -0.3);
    state.shake = Math.min(1, state.shake + 3 * dt);
    if (!wasStalled) events |= EV.STALL;
  } else {
    state.shake = Math.max(0, state.shake - 2.5 * dt);
  }

  // --- vertical: climb from pitch and thermals, sink from the polar
  const { lift, thermal } = thermalLiftAt(course, state.x, state.y, state.z);
  const wasInThermal = state.inThermal;
  state.inThermal = thermal !== null;
  state.lift = lift;
  if (state.inThermal && !wasInThermal) events |= EV.THERMAL_ENTER;
  state.vy = state.speed * Math.sin(state.pitch) + lift;
  if (state.stalled) state.vy -= 3.2;
  if (state.inThermal && state.vy > 0) {
    state.thermalClimb += state.vy * dt;
    const gained = SCORE.thermalClimbPerMetre * state.vy * dt;
    state.score += gained;
    state.climbScore += gained;
    state.boost = Math.min(100, state.boost + GLIDER.boostRechargeInThermal * dt);
  } else {
    state.boost = Math.min(100, state.boost + GLIDER.boostRechargeCruise * dt);
  }

  // --- gusts: warned 3 s ahead, then a sideways shove with turbulence
  state.gustPush = 0;
  state.gustActive = false;
  for (const g of course.gusts) {
    if (!g.warned && state.time >= g.at - 3 && state.time < g.at) {
      g.warned = true;
      events |= EV.GUST_WARN;
      state.lastEvent = g.push > 0 ? 'GUST INBOUND — wind from the west' : 'GUST INBOUND — wind from the east';
      state.eventAt = state.time;
    }
    if (state.time >= g.at && state.time <= g.at + g.duration) {
      state.gustPush = g.push;
      state.gustActive = true;
      state.shake = Math.min(1, state.shake + 1.6 * dt);
      if (!g.fired) {
        g.fired = true;
        events |= EV.GUST;
        state.lastEvent = 'GUST — hold your line!';
        state.eventAt = state.time;
      }
    }
  }

  // --- integrate position (heading 0 = +Z north, +X east)
  const prevZ = state.z;
  const prevX = state.x;
  const prevY = state.y;
  const vx = Math.sin(state.heading) * state.speed + state.gustPush;
  const vz = Math.cos(state.heading) * state.speed;
  state.x += vx * dt;
  state.z += vz * dt;
  state.y += state.vy * dt;
  state.x = clamp(state.x, -COURSE.valleyHalfWidth - 160, COURSE.valleyHalfWidth + 160);

  // --- ring threading: crossing the ring's plane inside its radius scores
  const ring = course.rings[state.nextRing];
  if (ring && prevZ < ring.z && state.z >= ring.z) {
    const t = (ring.z - prevZ) / Math.max(0.0001, state.z - prevZ);
    const cx = prevX + (state.x - prevX) * t;
    const cy = prevY + (state.y - prevY) * t;
    const dist = Math.hypot(cx - ring.x, cy - ring.y);
    if (dist <= ring.r) {
      ring.passed = true;
      ring.centreQuality = 1 - dist / ring.r;
      const gained = SCORE.ringBase + Math.round(SCORE.ringCentreBonus * ring.centreQuality);
      state.score += gained;
      state.ringScore += gained;
      state.nextRing += 1;
      events |= EV.RING;
      state.lastEvent = `RING ${state.nextRing}/${course.rings.length} +${gained}${ring.centreQuality > 0.8 ? ' — DEAD CENTRE!' : ''}`;
      state.eventAt = state.time;
    } else if (dist <= ring.r + COURSE.ringClipMargin) {
      state.hull = Math.max(0, state.hull - DAMAGE.ringClip);
      ring.passed = true; // clipped through: counts, but it costs hull
      state.nextRing += 1;
      events |= EV.RING_CLIP;
      state.lastEvent = `CLIPPED THE RIM — hull ${state.hull}%`;
      state.eventAt = state.time;
      state.shake = 1;
    } else {
      events |= EV.RING_MISSED;
      state.lastEvent = 'MISSED THE RING — turn back!';
      state.eventAt = state.time;
    }
  }
  // Flying well past a missed ring re-arms it only by turning back across.
  if (ring && !ring.passed && prevZ > ring.z && state.z <= ring.z) {
    // crossing southbound: let the northbound check run again next pass
  }

  // --- finish gate
  if (state.nextRing >= course.rings.length && !course.mission.landAfter) {
    state.finished = true;
    events |= EV.FINISH;
  }

  // --- ground contact: runway landing, scrape, or crash
  const ground = groundHeight(course, state.x, state.z);
  if (state.y <= ground + 1.2) {
    const rw = course.runway;
    const onRunway =
      Math.abs(state.x - rw.x) < rw.width / 2 + 6 &&
      state.z > rw.z - rw.length / 2 &&
      state.z < rw.z + rw.length / 2;
    const aligned = Math.abs(angleDelta(state.heading, 0)) < 0.35 || Math.abs(angleDelta(state.heading, Math.PI)) < 0.35;
    if (onRunway && aligned && state.vy > -4.2 && state.speed < 34) {
      const sink = -state.vy;
      const offset = Math.abs(state.x - rw.x);
      let grade = 'HARD';
      let bonus = SCORE.landingHard;
      if (sink < 1.2 && offset < 6) {
        grade = 'SMOOTH';
        bonus = SCORE.landingSmooth;
      } else if (sink < 2.4) {
        grade = 'FIRM';
        bonus = SCORE.landingFirm;
      }
      if (grade === 'HARD') state.hull = Math.max(0, state.hull - DAMAGE.hardLanding);
      state.landed = { grade, sink, speed: state.speed, offset, bonus };
      state.score += bonus;
      state.y = ground + 1.2;
      events |= EV.TOUCHDOWN;
      state.lastEvent = `TOUCHDOWN — ${grade} +${bonus}`;
      state.eventAt = state.time;
    } else if (state.vy > -2.2 && state.speed < 30 && !onRunway) {
      // A gentle field scrape: bounce back into the air at a hull cost.
      state.hull = Math.max(0, state.hull - DAMAGE.groundScrape);
      state.y = ground + 6;
      state.vy = 2.5;
      state.speed = Math.max(state.speed, 19);
      state.shake = 1;
      state.lastEvent = `GROUND SCRAPE — hull ${state.hull}%`;
      state.eventAt = state.time;
      if (state.hull <= 0) {
        state.crashed = true;
        events |= EV.CRASH;
      }
    } else {
      state.crashed = true;
      state.y = ground + 1.2;
      events |= EV.CRASH;
      state.lastEvent = onRunway ? 'CRASHED ON THE RUNWAY' : 'CRASHED INTO THE VALLEY FLOOR';
      state.eventAt = state.time;
    }
  }

  if (state.hull <= 0 && !state.crashed) {
    state.crashed = true;
    events |= EV.CRASH;
  }
  return events;
}

// Energy-managed pitch for an autopilot: convert a desired climb rate into
// a pitch input whose flight-path angle respects the speed budget. The cap
// is the glide angle that holds the wanted speed, steepened when slow (dive
// to buy speed back) and relaxed when fast or boosting (spend speed to
// climb). In a thermal the same attitude lets the rising air do the work.
export function energyPitch(flight, desiredVy, wantSpeed, boosting) {
  const v = Math.max(12, flight.speed);
  let gamma = Math.asin(clamp(desiredVy / v, -0.35, 0.35));
  let cap = -0.043 + (flight.speed - wantSpeed) * 0.02;
  if (boosting) cap += 0.3;
  if (flight.inThermal) cap = Math.max(cap, -0.05);
  gamma = Math.min(gamma, cap);
  // Overspeed in a descent: level off and zoom a little to bleed speed back
  // toward the wanted value instead of arriving at the ring too hot to turn.
  // A strongly negative desiredVy is an intentional steep descent (final
  // approach on airbrakes), so the floor stands aside for it.
  if (flight.speed > wantSpeed + 9 && gamma < 0.04 && desiredVy > -3) gamma = 0.04;
  let pitch = clamp(gamma / 0.42, -1, 1);
  if (flight.speed < 17) pitch = -0.5; // unstall first
  return pitch;
}

// The target the HUD arrow points at: next ring, the finish, or the runway.
export function currentTarget(state, course) {
  if (state.nextRing < course.rings.length) {
    const r = course.rings[state.nextRing];
    return { x: r.x, y: r.y, z: r.z, label: `RING ${state.nextRing + 1}` };
  }
  if (course.mission.landAfter) {
    return { x: course.runway.x, y: 30, z: course.runway.z, label: 'RUNWAY' };
  }
  return { x: 0, y: 300, z: course.finishZ, label: 'FINISH' };
}
