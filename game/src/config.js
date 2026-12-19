// Tuning constants and the three missions of THERMAL SLALOM.
// Units: metres for distance and altitude, knots on the HUD (converted),
// seconds for time. The valley runs north (+Z) from the home runway.

export const STEP = 1 / 60; // fixed simulation step, seconds

export const GLIDER = {
  startAltitude: 420, // metres above the valley floor at the tow release
  startSpeed: 26, // m/s, about 50 kt
  stallSpeed: 15, // m/s, about 29 kt: below this the nose drops
  bestGlideSpeed: 24, // m/s: flattest glide
  maxSpeed: 58, // m/s dive limit, about 113 kt
  sinkAtBestGlide: 1.1, // m/s of sink in still air at best glide
  boostAccel: 4.2, // m/s^2 while boosting
  boostDrain: 18, // boost charge per second while boosting
  boostRechargeInThermal: 22, // charge per second inside a thermal
  boostRechargeCruise: 5.5, // charge per second in still air
  maxRoll: 1.05, // radians of bank at full input
  rollRate: 2.6, // radians per second toward the target bank
  maxPitch: 0.42, // radians of pitch at full input
  pitchRate: 1.5, // radians per second toward the target pitch
  turnRate: 0.62, // heading radians per second at full bank, scaled by speed
};

export const COURSE = {
  ringCount: 12,
  ringRadius: 30, // metres: threading inside this scores
  ringClipMargin: 8, // metres beyond the radius that still clips the rim
  thermalCount: 8,
  thermalRadius: 70,
  thermalTop: 950, // metres: lift fades out near the top
  thermalMaxLift: 7.5, // m/s at the core
  courseLength: 5200, // metres from tow release to the finish gate
  valleyHalfWidth: 620, // metres of flyable valley each side of centre
  gustCount: 7,
};

export const MISSIONS = [
  {
    id: 'race',
    name: '1 · RING RACE',
    goal: 'Thread all 12 rings in order and reach the finish gate before the rival glider.',
    rings: 12,
    timeLimit: 420,
    climbTarget: 0,
    landAfter: false,
  },
  {
    id: 'hunt',
    name: '2 · THERMAL HUNT',
    goal: 'Gain 1,200 ft of climb inside thermals before the 3:00 clock runs out. Rings are bonus.',
    rings: 12,
    timeLimit: 180,
    climbTarget: 366, // metres of thermal climb, shown as feet on the HUD
    landAfter: false,
  },
  {
    id: 'return',
    name: '3 · RUNWAY RETURN',
    goal: 'Thread 6 rings, then land on the home runway: slow, aligned and gentle scores best.',
    rings: 6,
    timeLimit: 540,
    climbTarget: 0,
    landAfter: true,
  },
];

export const SCORE = {
  ringBase: 1000,
  ringCentreBonus: 500, // scaled by how close to the ring centre you pass
  thermalClimbPerMetre: 4,
  finishBonus: 2000,
  beatRivalBonus: 1500,
  landingSmooth: 1200,
  landingFirm: 600,
  landingHard: 200,
  hullPerPoint: 20, // end-of-flight bonus per hull point left
};

export const DAMAGE = {
  ringClip: 12,
  groundScrape: 25,
  hardLanding: 30,
};
