// Cockpit HUD: altitude, speed and heading readouts, a compass strip, an
// artificial horizon, vario, boost and hull bars, the race delta against
// the rival, a target arrow, gust warnings and landing guidance.
import { GLIDER } from './config.js';
import { currentTarget } from './flight.js';
import { groundHeight } from './course.js';
import { raceProgress } from './rival.js';
import { angleDelta, clamp } from './random.js';

const MS_TO_KT = 1.94384;
const M_TO_FT = 3.28084;

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,20,36,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function readout(ctx, x, y, label, value, unit, accent) {
  ctx.textAlign = 'left';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = '#9fc6e8';
  ctx.fillText(label, x, y);
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillStyle = accent || '#ffffff';
  ctx.fillText(value, x, y + 27);
  const vw = ctx.measureText(value).width;
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = '#9fc6e8';
  ctx.fillText(unit, x + vw + 5, y + 27);
}

function bar(ctx, x, y, w, frac, colour, label) {
  ctx.textAlign = 'left';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillStyle = '#9fc6e8';
  ctx.fillText(label, x, y - 3);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 9, 4);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(4, w * clamp(frac, 0, 1)), 9, 4);
  ctx.fill();
}

function drawCompass(ctx, w, flight) {
  const cw = Math.min(430, w * 0.4);
  const x0 = w / 2 - cw / 2;
  const y0 = 14;
  panel(ctx, x0, y0, cw, 34);
  const hdgDeg = ((flight.heading * 180) / Math.PI % 360 + 360) % 360;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 4, y0 + 2, cw - 8, 30);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const deg = Math.round((hdgDeg + d) / 15) * 15;
    const sx = w / 2 + (deg - hdgDeg) * (cw / 130);
    const norm = ((deg % 360) + 360) % 360;
    const label = norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : norm % 30 === 0 ? String(norm / 10) : '';
    ctx.fillStyle = norm % 90 === 0 ? '#ffd34d' : '#cfe6f7';
    ctx.font = norm % 90 === 0 ? '800 15px system-ui, sans-serif' : '600 11px system-ui, sans-serif';
    if (label) ctx.fillText(label, sx, y0 + 22);
    ctx.fillRect(sx - 0.75, y0 + 26, 1.5, 5);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 6, y0 + 1);
  ctx.lineTo(w / 2 + 6, y0 + 1);
  ctx.lineTo(w / 2, y0 + 9);
  ctx.closePath();
  ctx.fill();
}

function drawHorizon(ctx, x, y, r, flight) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-flight.roll * 0.85);
  const pitchOff = flight.pitch * r * 1.1;
  ctx.fillStyle = '#4a90d9';
  ctx.fillRect(-r * 1.4, -r * 1.4 + pitchOff, r * 2.8, r * 1.4);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r * 1.4, pitchOff, r * 2.8, r * 1.4);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.4, pitchOff);
  ctx.lineTo(r * 1.4, pitchOff);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(140,200,255,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.55, y);
  ctx.lineTo(x - r * 0.16, y);
  ctx.lineTo(x - r * 0.16, y + r * 0.14);
  ctx.moveTo(x + r * 0.55, y);
  ctx.lineTo(x + r * 0.16, y);
  ctx.lineTo(x + r * 0.16, y + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fill();
}

export function drawHud(ctx, w, h, view) {
  const { course, flight, rival } = view;
  const altFt = Math.round(flight.y * M_TO_FT);
  const aglFt = Math.round((flight.y - groundHeight(course, flight.x, flight.z)) * M_TO_FT);
  const spdKt = Math.round(flight.speed * MS_TO_KT);
  const hdgDeg = Math.round(((flight.heading * 180) / Math.PI % 360 + 360) % 360);

  drawCompass(ctx, w, flight);

  // Left instrument stack: ALT / SPD / HDG / VARIO.
  panel(ctx, 14, 14, 196, 196);
  readout(ctx, 28, 40, 'ALTITUDE', String(altFt), 'ft');
  readout(ctx, 28, 92, 'SPEED', String(spdKt), 'kt', flight.stalled ? '#ff6b5e' : '#ffffff');
  readout(ctx, 28, 144, 'HEADING', String(hdgDeg).padStart(3, '0') + '°', '');
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillStyle = '#9fc6e8';
  ctx.textAlign = 'left';
  ctx.fillText(`AGL ${aglFt} ft`, 128, 171);
  // Vario: vertical speed arrow and number.
  const vario = flight.vy;
  ctx.fillStyle = vario > 0.4 ? '#7be495' : vario < -2.5 ? '#ff9d97' : '#cfe6f7';
  ctx.font = '800 15px system-ui, sans-serif';
  const arrow = vario > 0.4 ? '▲' : vario < -0.4 ? '▼' : '●';
  ctx.fillText(`${arrow} ${vario >= 0 ? '+' : ''}${vario.toFixed(1)} m/s`, 28, 196);

  drawHorizon(ctx, 112, 262, 44, flight);

  // Right stack: mission, rings, timer, race delta.
  panel(ctx, w - 250, 14, 236, 210);
  ctx.textAlign = 'left';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillStyle = '#ffd34d';
  ctx.fillText(course.mission.name, w - 236, 40);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = '#cfe6f7';
  const mins = Math.floor(flight.time / 60);
  const secs = Math.floor(flight.time % 60);
  ctx.fillText(`TIME ${mins}:${String(secs).padStart(2, '0')}`, w - 236, 64);
  ctx.fillText(`SCORE ${Math.round(flight.score).toLocaleString('en-US')}`, w - 236, 84);
  if (course.mission.climbTarget > 0) {
    const gainedFt = Math.round(flight.thermalClimb * M_TO_FT);
    const targetFt = Math.round(course.mission.climbTarget * M_TO_FT);
    ctx.fillText(`THERMAL CLIMB ${gainedFt} / ${targetFt} ft`, w - 236, 104);
    bar(ctx, w - 236, 112, 208, flight.thermalClimb / course.mission.climbTarget, '#ffd34d', '');
  } else {
    ctx.fillText(`RINGS ${flight.nextRing} / ${course.rings.length}`, w - 236, 104);
    bar(ctx, w - 236, 112, 208, flight.nextRing / course.rings.length, '#ffd34d', '');
  }
  // Race delta: who is ahead, by how much course.
  if (rival && course.mission.id === 'race') {
    const mine = raceProgress(flight, course);
    const theirs = raceProgress(rival.flight, course);
    const delta = mine - theirs;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillStyle = delta >= 0 ? '#7be495' : '#ff9d97';
    ctx.fillText(delta >= 0 ? `▲ AHEAD OF RIVAL by ${Math.abs(delta).toFixed(1)} rings` : `▼ RIVAL AHEAD by ${Math.abs(delta).toFixed(1)} rings`, w - 236, 142);
    // Twin progress bars.
    bar(ctx, w - 236, 160, 208, mine / (course.rings.length + 1), '#7be495', 'YOU');
    bar(ctx, w - 236, 186, 208, theirs / (course.rings.length + 1), '#ff6b5e', 'RIVAL');
  } else {
    bar(ctx, w - 236, 152, 208, flight.boost / 100, '#6db3e8', 'BOOST');
    bar(ctx, w - 236, 178, 208, flight.hull / 100, flight.hull > 45 ? '#7be495' : '#ff6b5e', 'HULL');
  }
  if (rival && course.mission.id === 'race') {
    bar(ctx, 14, h - 64, 196, flight.boost / 100, '#6db3e8', 'BOOST  (Space)');
    bar(ctx, 14, h - 34, 196, flight.hull / 100, flight.hull > 45 ? '#7be495' : '#ff6b5e', 'HULL');
  }

  // Target arrow: bearing and distance to the next objective (hidden once
  // the flight is over: landed, crashed or finished).
  const flightOver = flight.landed || flight.crashed || flight.finished;
  const target = currentTarget(flight, course);
  const dist = Math.hypot(target.x - flight.x, target.z - flight.z);
  const bearing = Math.atan2(target.x - flight.x, target.z - flight.z);
  const rel = angleDelta(flight.heading, bearing);
  const ax = w / 2;
  const ay = 92;
  if (!flightOver) {
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(rel);
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(8, 7);
  ctx.lineTo(0, 2);
  ctx.lineTo(-8, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${target.label} · ${Math.round(dist)} m`, ax, ay + 26);
  const altDiff = Math.round((target.y - flight.y) * M_TO_FT);
  ctx.fillStyle = altDiff > 60 ? '#7be495' : altDiff < -60 ? '#ff9d97' : '#cfe6f7';
  ctx.fillText(altDiff > 60 ? `climb ${altDiff} ft` : altDiff < -60 ? `descend ${-altDiff} ft` : 'level with target', ax, ay + 42);
  }

  // Thermal state: the twist, made legible.
  if (flightOver) {
    // No thermal hints once the flight is over.
  } else if (flight.inThermal) {
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(`◉ IN THERMAL  +${flight.lift.toFixed(1)} m/s  ·  boost recharging`, w / 2, h - 96);
  } else {
    // Nearest thermal hint.
    let best = null;
    let bestD = Infinity;
    for (const t of course.thermals) {
      const d = Math.hypot(t.x - flight.x, t.z - flight.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (best && bestD < 1400) {
      const tb = angleDelta(flight.heading, Math.atan2(best.x - flight.x, best.z - flight.z));
      const side = Math.abs(tb) < 0.2 ? 'ahead' : tb > 0 ? 'right' : 'left';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,233,168,0.9)';
      ctx.fillText(`thermal ${Math.round(bestD)} m ${side} — ride it to climb`, w / 2, h - 96);
    }
  }

  // Stall and gust warnings.
  if (flight.stalled) {
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillStyle = '#ff6b5e';
    ctx.fillText('⚠ STALL — nose down!', w / 2, 150);
  }
  if (flight.gustActive) {
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffb35e';
    ctx.fillText(flight.gustPush > 0 ? 'WIND GUST → pushing east' : '← WIND GUST pushing west', w / 2, 176);
  }

  // Event banner (rings, clips, touchdown...).
  if (flight.time - flight.eventAt < 3.2 && flight.lastEvent) {
    ctx.font = '800 19px system-ui, sans-serif';
    const tw = ctx.measureText(flight.lastEvent).width;
    ctx.fillStyle = 'rgba(10,20,36,0.72)';
    ctx.beginPath();
    ctx.roundRect(w / 2 - tw / 2 - 14, h * 0.3 - 26, tw + 28, 38, 10);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(flight.lastEvent, w / 2, h * 0.3);
  }

  // Landing guidance on the return mission once the rings are done.
  if (course.mission.landAfter && flight.nextRing >= course.rings.length && !flight.landed) {
    const rw = course.runway;
    const distRw = Math.hypot(rw.x - flight.x, rw.z - flight.z);
    const idealAlt = clamp(distRw * 0.14, 8, 420);
    const onPath = Math.abs(flight.y - idealAlt) < 28;
    const aligned = Math.abs(angleDelta(flight.heading, 0)) < 0.3 || Math.abs(angleDelta(flight.heading, Math.PI)) < 0.3;
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = onPath && aligned ? '#7be495' : '#ffd34d';
    ctx.fillText(
      `LANDING: ${Math.round(distRw)} m out · ${onPath ? 'on glide path' : flight.y > idealAlt ? 'too high — bleed speed' : 'too low — stretch the glide'} · ${aligned ? 'aligned' : 'line up with the strip'}`,
      w / 2,
      h - 120,
    );
    ctx.fillStyle = '#cfe6f7';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(`hold B for airbrakes · touch down under ${Math.round(30 * MS_TO_KT)} kt, sink under 4 ft/s, on the centreline for SMOOTH`, w / 2, h - 100);
  }

  // Controls reminder, bottom centre.
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(230,242,255,0.75)';
  ctx.fillText('←→ bank · ↑↓ pitch (↑ climbs, trades speed) · Space boost · hold mouse to steer · P pause', w / 2, h - 16);
}
