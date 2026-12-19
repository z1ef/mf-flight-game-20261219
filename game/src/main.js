// THERMAL SLALOM — ride rising air, thread 12 rings, outrun the rival glider.
// A glider has no engine: thermals are the only way up. Dive to buy speed,
// climb to spend it, ride the rising air to refill both altitude and boost,
// thread the rings in order, and beat the rival glider flying the same line.
// Three missions: Ring Race (12 rings vs the rival), Thermal Hunt (gain
// 2,500 ft inside thermals against the clock), Runway Return (6 rings, then
// land it slow, aligned and gentle). Fixed-step simulation, seeded courses.
import { MISSIONS, SCORE, STEP } from './config.js';
import { buildCourse } from './course.js';
import { EV, newFlight, stepFlight } from './flight.js';
import { newRival, stepRival } from './rival.js';
import { createInput } from './input.js';
import { drawScene } from './render.js';
import { drawHud } from './hud.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(location.search);
const seed = Number.parseInt(params.get('seed') || '7', 10) || 7;
const shotName = params.get('shot');

const game = {
  screen: 'title', // title | play | pause | results
  missionIndex: 0,
  course: null,
  flight: null,
  rival: null,
  time: 0,
  result: null,
  best: loadBest(),
  boosting: false,
};

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem('thermal-slalom-best') || '{}');
  } catch {
    return {};
  }
}

function saveBest() {
  try {
    localStorage.setItem('thermal-slalom-best', JSON.stringify(game.best));
  } catch {
    // storage unavailable: best scores simply do not persist
  }
}

function resetGame(missionIndex) {
  game.missionIndex = missionIndex;
  game.course = buildCourse(seed, missionIndex);
  game.flight = newFlight(game.course);
  game.rival = newRival(game.course);
  game.time = 0;
  game.result = null;
  game.boosting = false;
}

function finishFlight(outcome, headline, detail) {
  const f = game.flight;
  const mission = game.course.mission;
  let bonus = 0;
  const lines = [];
  lines.push([`Rings ${f.nextRing}/${game.course.rings.length}`, Math.round(f.ringScore)]);
  lines.push(['Thermal climb', Math.round(f.climbScore)]);
  if (f.finished) {
    bonus += SCORE.finishBonus;
    lines.push(['Finish gate', SCORE.finishBonus]);
  }
  if (mission.id === 'race' && outcome === 'win') {
    bonus += SCORE.beatRivalBonus;
    lines.push(['Beat the rival', SCORE.beatRivalBonus]);
  }
  if (f.landed) lines.push([`Landing — ${f.landed.grade}`, f.landed.bonus]);
  const hullBonus = Math.round(f.hull * SCORE.hullPerPoint);
  bonus += hullBonus;
  lines.push([`Hull left ${Math.round(f.hull)}%`, hullBonus]);
  const total = Math.round(f.score) + (f.finished ? 0 : 0) + hullBonus + (f.finished ? SCORE.finishBonus : 0) + (mission.id === 'race' && outcome === 'win' ? SCORE.beatRivalBonus : 0);
  game.result = { outcome, headline, detail, lines, total, time: f.time };
  const key = mission.id;
  if (!game.best[key] || total > game.best[key]) {
    game.best[key] = total;
    saveBest();
  }
  game.screen = 'results';
  if (outcome === 'win') audio.win();
  statusEl.textContent = `${headline}. ${detail} Score ${total}.`;
}

function checkEnd() {
  const f = game.flight;
  const mission = game.course.mission;
  if (game.screen !== 'play') return;
  if (f.crashed) {
    audio.crash();
    finishFlight('lose', 'CRASHED', 'The glider is down in the valley. Hull gone — ride a thermal higher next time.');
    return;
  }
  if (f.landed) {
    audio.touchdown(f.landed.grade === 'SMOOTH');
    if (mission.landAfter && f.nextRing >= game.course.rings.length) {
      finishFlight('win', `LANDED — ${f.landed.grade}`, `Touchdown at ${Math.round(f.landed.speed * 1.94)} kt, sink ${f.landed.sink.toFixed(1)} m/s, ${f.landed.offset.toFixed(0)} m off centreline.`);
    } else {
      finishFlight('lose', 'LANDED EARLY', 'Down safe, but the course was not finished. The rings come first.');
    }
    return;
  }
  if (mission.id === 'hunt' && f.thermalClimb >= mission.climbTarget) {
    finishFlight('win', 'THERMAL HUNT COMPLETE', `You gained ${Math.round(f.thermalClimb * 3.28)} ft of climb inside thermals.`);
    return;
  }
  if (f.finished) {
    if (mission.id === 'race') {
      const rivalDone = game.rival.finishedAt !== null && game.rival.finishedAt !== Infinity;
      if (!rivalDone || f.time <= game.rival.finishedAt) {
        finishFlight('win', 'YOU WIN THE RING RACE', `All ${game.course.rings.length} rings threaded in ${formatTime(f.time)} — the rival is still behind you.`);
      } else {
        finishFlight('lose', 'RIVAL TAKES IT', `The rival crossed ${formatTime(game.rival.finishedAt - f.time)} ahead of you.`);
      }
    } else {
      finishFlight('win', 'COURSE COMPLETE', `Every ring threaded in ${formatTime(f.time)}.`);
    }
    return;
  }
  if (mission.id === 'race' && game.rival.finishedAt !== null && game.rival.finishedAt !== Infinity) {
    finishFlight('lose', 'RIVAL FINISHED FIRST', 'The red glider crossed the finish gate while you were still on course.');
    return;
  }
  if (f.time > mission.timeLimit) {
    finishFlight('lose', 'OUT OF TIME', mission.id === 'hunt' ? 'The clock beat you — stay in the strongest cores.' : 'The sortie window closed before the course was done.');
  }
}

function formatTime(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function stepGame(dt) {
  const inputNow = input.flightInput(canvas.clientWidth, canvas.clientHeight);
  game.boosting = inputNow.boost && game.flight.boost > 0;
  const events = stepFlight(game.flight, game.course, inputNow, dt);
  stepRival(game.rival, game.course, dt);
  game.time = game.flight.time;
  if (events & EV.RING) audio.ring(game.course.rings[game.flight.nextRing - 1]?.centreQuality || 0);
  if (events & EV.RING_CLIP) audio.clip();
  if (events & EV.GUST) audio.gust();
  if (events & EV.STALL) audio.stall();
  audio.update(game.flight, dt);
  checkEnd();
}

// ---------- screens ----------

function drawTitle(w, h) {
  drawScene(ctx, w, h, { course: game.course, flight: game.flight, rival: null, time: game.time, boosting: false });
  ctx.fillStyle = 'rgba(8,18,34,0.34)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd34d';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText('A GLIDER HAS NO ENGINE — THERMALS ARE THE ONLY WAY UP', w / 2, h * 0.13);
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('THERMAL SLALOM', w / 2, h * 0.13 + 62);
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('Ride rising air · thread 12 rings · outrun the rival glider', w / 2, h * 0.13 + 96);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = '#d9ecfa';
  ctx.fillText('8 thermals · 7 gust fronts · 3 missions · one red rival on your line', w / 2, h * 0.13 + 122);

  // Mission cards.
  const cardW = Math.min(340, w * 0.29);
  const cardH = 148;
  const y0 = h * 0.44;
  game.missionCards = [];
  MISSIONS.forEach((m, i) => {
    const x = w / 2 + (i - 1) * (cardW + 18) - cardW / 2;
    game.missionCards.push({ x, y: y0, w: cardW, h: cardH, index: i });
    ctx.fillStyle = 'rgba(10,22,40,0.88)';
    ctx.beginPath();
    ctx.roundRect(x, y0, cardW, cardH, 14);
    ctx.fill();
    ctx.strokeStyle = i === 0 ? '#ffd34d' : 'rgba(140,200,255,0.4)';
    ctx.lineWidth = i === 0 ? 2.5 : 1.2;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(m.name, x + 16, y0 + 32);
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.fillStyle = '#cfe6f7';
    wrapText(m.goal, x + 16, y0 + 56, cardW - 32, 17);
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText(game.best[m.id] ? `BEST ${game.best[m.id].toLocaleString('en-US')}` : 'NOT FLOWN YET', x + 16, y0 + cardH - 16);
  });

  ctx.textAlign = 'center';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Click a mission or press 1 · 2 · 3', w / 2, y0 + cardH + 36);
  ctx.font = '500 13.5px system-ui, sans-serif';
  ctx.fillStyle = '#d9ecfa';
  ctx.fillText('← → / A D bank · ↑ ↓ / W S pitch — climbing spends speed, diving buys it · Space boost (recharges in thermals)', w / 2, y0 + cardH + 62);
  ctx.fillText('Hold the mouse to steer toward the pointer · P pause · Ride the golden columns: that rising air is your engine', w / 2, y0 + cardH + 84);
}

function wrapText(text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      yy += lineHeight;
      line = word;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

function drawResults(w, h) {
  drawScene(ctx, w, h, { course: game.course, flight: game.flight, rival: game.rival, time: game.time, boosting: false });
  ctx.fillStyle = 'rgba(8,18,34,0.55)';
  ctx.fillRect(0, 0, w, h);
  const r = game.result;
  const pw = Math.min(560, w * 0.6);
  const ph = 380;
  const x = w / 2 - pw / 2;
  const y = h / 2 - ph / 2;
  ctx.fillStyle = 'rgba(10,22,40,0.94)';
  ctx.beginPath();
  ctx.roundRect(x, y, pw, ph, 16);
  ctx.fill();
  ctx.strokeStyle = r.outcome === 'win' ? '#7be495' : '#ff6b5e';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.fillStyle = r.outcome === 'win' ? '#7be495' : '#ff9d97';
  ctx.fillText(r.headline, w / 2, y + 54);
  ctx.font = '500 14px system-ui, sans-serif';
  ctx.fillStyle = '#d9ecfa';
  wrapTextCentred(r.detail, w / 2, y + 82, pw - 60, 19);
  ctx.textAlign = 'left';
  let yy = y + 140;
  ctx.font = '600 15px system-ui, sans-serif';
  for (const [label, value] of r.lines) {
    ctx.fillStyle = '#cfe6f7';
    ctx.fillText(label, x + 36, yy);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value.toLocaleString('en-US'), x + pw - 36, yy);
    ctx.textAlign = 'left';
    yy += 24;
  }
  ctx.strokeStyle = 'rgba(140,200,255,0.4)';
  ctx.beginPath();
  ctx.moveTo(x + 36, yy - 8);
  ctx.lineTo(x + pw - 36, yy - 8);
  ctx.stroke();
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillStyle = '#ffd34d';
  ctx.fillText('TOTAL', x + 36, yy + 22);
  ctx.textAlign = 'right';
  ctx.fillText(r.total.toLocaleString('en-US'), x + pw - 36, yy + 22);
  ctx.textAlign = 'center';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`Flight time ${formatTime(r.time)} · R fly again · M mission select`, w / 2, y + ph - 22);
}

function wrapTextCentred(text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, cx, yy);
      yy += lineHeight;
      line = word;
    } else line = test;
  }
  if (line) ctx.fillText(line, cx, yy);
}

function drawPause(w, h) {
  drawScene(ctx, w, h, { course: game.course, flight: game.flight, rival: game.rival, time: game.time, boosting: false });
  drawHud(ctx, w, h, { course: game.course, flight: game.flight, rival: game.rival });
  ctx.fillStyle = 'rgba(8,18,34,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PAUSED', w / 2, h / 2 - 10);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('P resume · R restart · M mission select', w / 2, h / 2 + 26);
}

// ---------- main loop ----------

function resize() {
  canvas.width = canvas.clientWidth;
  canvas.height = canvas.clientHeight;
}
window.addEventListener('resize', resize);
resize();

resetGame(shotName === 'landing' ? 2 : 0);
if (shotName) {
  game.screen = stageShot(shotName, game);
  if (shotName === 'landing' && game.flight.landed) {
    // Show the touchdown moment with its banner, not the results panel.
    game.screen = 'play';
  }
}

canvas.addEventListener('pointerdown', () => audio.unlock());
window.addEventListener('keydown', () => audio.unlock());

let last = performance.now();
let accumulator = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const w = canvas.width;
  const h = canvas.height;
  const pressed = input.takePressed();

  if (game.screen === 'title') {
    if (pressed.has('1')) startMission(0);
    else if (pressed.has('2')) startMission(1);
    else if (pressed.has('3')) startMission(2);
    else if (pressed.has('mouse') && game.missionCards) {
      const { x, y } = input.mouse;
      const card = game.missionCards.find((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
      if (card) startMission(card.index);
    }
    drawTitle(w, h);
    return;
  }
  if (game.screen === 'results') {
    if (pressed.has('r')) startMission(game.missionIndex);
    else if (pressed.has('m')) {
      resetGame(game.missionIndex);
      game.screen = 'title';
      stageTitleBackdrop();
    }
    drawResults(w, h);
    return;
  }
  if (game.screen === 'pause') {
    if (pressed.has('p') || pressed.has('escape')) game.screen = 'play';
    else if (pressed.has('r')) startMission(game.missionIndex);
    else if (pressed.has('m')) {
      resetGame(game.missionIndex);
      game.screen = 'title';
      stageTitleBackdrop();
    }
    drawPause(w, h);
    last = now;
    return;
  }

  // play
  if (pressed.has('p') || pressed.has('escape')) {
    game.screen = 'pause';
    drawPause(w, h);
    return;
  }
  if (!shotName) {
    accumulator += Math.min(0.12, (now - last) / 1000);
    while (accumulator >= STEP) {
      stepGame(STEP);
      accumulator -= STEP;
      if (game.screen !== 'play') break;
    }
  }
  last = now;
  drawScene(ctx, w, h, { course: game.course, flight: game.flight, rival: game.rival, time: game.time, boosting: game.boosting });
  drawHud(ctx, w, h, { course: game.course, flight: game.flight, rival: game.rival });
}

function stageTitleBackdrop() {
  const f = game.flight;
  f.x = 0;
  f.y = 150;
  f.z = -760;
  f.heading = 0;
  f.speed = 24;
  game.time = 3.2;
}

function startMission(index) {
  resetGame(index);
  game.screen = 'play';
  statusEl.textContent = `${game.course.mission.name}. ${game.course.mission.goal}`;
}

if (!shotName) stageTitleBackdrop();

// Test hook for the screenshot capture script: state snapshot, no game logic.
window.__game = {
  state() {
    const f = game.flight;
    return {
      screen: game.screen,
      mission: game.course?.mission.id,
      time: Math.round(f.time * 10) / 10,
      rings: f.nextRing,
      score: Math.round(f.score),
      altitude: Math.round(f.y),
      speed: Math.round(f.speed),
      inThermal: f.inThermal,
      gustActive: f.gustActive,
      landed: f.landed ? f.landed.grade : null,
      crashed: f.crashed,
      rivalRings: game.rival?.flight.nextRing,
    };
  },
};

requestAnimationFrame(frame);
