// Chase-view renderer: a perspective projection of the valley from behind
// the glider. Sky, layered mountains, a shaded terrain grid with a river,
// the runway, thermal columns with rising motes and circling birds, the
// rings, the rival, and the player's own glider large in frame.
import { COURSE } from './config.js';
import { groundHeight } from './course.js';
import { clamp } from './random.js';

function makeCamera(flight, w, h) {
  const sinH = Math.sin(flight.heading);
  const cosH = Math.cos(flight.heading);
  const cam = {
    x: flight.x - sinH * 17,
    y: flight.y + 4.6,
    z: flight.z - cosH * 17,
    sinH,
    cosH,
    cx: w / 2,
    horizon: h * 0.5 + flight.pitch * h * 0.34 + clamp(flight.vy, -8, 8) * h * 0.006,
    focal: h * 0.92,
    roll: -flight.roll * 0.32,
  };
  return cam;
}

function project(cam, x, y, z) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const dz = z - cam.z;
  const right = dx * cam.cosH - dz * cam.sinH;
  const fwd = dx * cam.sinH + dz * cam.cosH;
  if (fwd < 2) return null;
  let sx = cam.cx + (right / fwd) * cam.focal;
  let sy = cam.horizon - (dy / fwd) * cam.focal;
  if (cam.roll !== 0) {
    const rx = sx - cam.cx;
    const ry = sy - cam.horizon;
    const c = Math.cos(cam.roll);
    const s = Math.sin(cam.roll);
    sx = cam.cx + rx * c - ry * s;
    sy = cam.horizon + rx * s + ry * c;
  }
  return { x: sx, y: sy, depth: fwd, scale: cam.focal / fwd };
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx, w, h, cam, flight) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2a6db4');
  g.addColorStop(0.42, '#6db3e8');
  g.addColorStop(0.62, '#bfe3f5');
  g.addColorStop(0.78, '#ffe9c4');
  g.addColorStop(1, '#ffd9a0');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Sun, fixed in the north-east sky: it slides with heading like a real one.
  const sun = project(cam, flight.x + 2600, 1900, flight.z + 5200);
  if (sun) {
    const r = 46;
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, r * 3.4);
    glow.addColorStop(0, 'rgba(255,244,190,0.95)');
    glow.addColorStop(0.35, 'rgba(255,230,160,0.45)');
    glow.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sun.x - r * 3.4, sun.y - r * 3.4, r * 6.8, r * 6.8);
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, r * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = '#fff6d8';
    ctx.fill();
  }
}

function drawMountains(ctx, w, h, cam, course, layer) {
  const baseY = cam.horizon + h * (layer === 0 ? 0.015 : 0.05);
  const amp = h * (layer === 0 ? 0.16 : 0.1);
  const drift = cam.sinH * 0 + Math.atan2(cam.sinH, cam.cosH) * (layer === 0 ? 90 : 170);
  ctx.beginPath();
  ctx.moveTo(-20, baseY + h * 0.13);
  for (let sx = -20; sx <= w + 20; sx += 14) {
    const n =
      Math.sin((sx + drift) * 0.008 + course.phases[layer]) * 0.55 +
      Math.sin((sx + drift) * 0.021 + course.phases[layer + 2]) * 0.3 +
      Math.sin((sx + drift) * 0.052) * 0.15;
    ctx.lineTo(sx, baseY - amp * (0.45 + 0.55 * Math.abs(n)));
  }
  ctx.lineTo(w + 20, baseY + h * 0.13);
  ctx.closePath();
  ctx.fillStyle = layer === 0 ? 'rgba(90,120,165,0.75)' : 'rgba(70,105,120,0.9)';
  ctx.fill();
  if (layer === 0) {
    // Snow caps on the far layer.
    ctx.fillStyle = 'rgba(240,248,255,0.8)';
    for (let sx = 30; sx < w; sx += 170) {
      const n = Math.sin((sx + drift) * 0.008 + course.phases[0]) * 0.55 + Math.sin((sx + drift) * 0.021 + course.phases[2]) * 0.3;
      const top = baseY - amp * (0.45 + 0.55 * Math.abs(n));
      ctx.beginPath();
      ctx.moveTo(sx - 16, top + 13);
      ctx.lineTo(sx, top);
      ctx.lineTo(sx + 16, top + 13);
      ctx.lineTo(sx + 5, top + 9);
      ctx.lineTo(sx, top + 14);
      ctx.lineTo(sx - 6, top + 9);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function fieldColour(course, x, z, height, depth) {
  const checker = (Math.floor(x / 150) + Math.floor(z / 150)) % 2 === 0;
  let rgb;
  if (height > 150) rgb = checker ? [122, 124, 104] : [110, 114, 94];
  else if (height > 70) rgb = checker ? [116, 146, 86] : [104, 134, 78];
  else if (Math.abs(x) > 430) rgb = checker ? [106, 144, 80] : [96, 132, 72];
  else rgb = checker ? [134, 179, 100] : [121, 168, 90];
  // Aerial perspective: distant terrain fades toward the sky haze.
  const fog = clamp((depth - 700) / 2200, 0, 0.62);
  const haze = [191, 227, 245];
  const mix = rgb.map((c, i) => Math.round(c + (haze[i] - c) * fog));
  return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
}

function drawGround(ctx, w, h, cam, course, flight) {
  const rowStep = 130;
  const colStep = 150;
  // The grid spans both directions from the glider: on the return leg the
  // camera looks south, and terrain behind the camera is culled by the
  // projection, not by the grid range.
  const zStart = Math.floor((flight.z - 1700) / rowStep) * rowStep;
  // Coarse rows far away, fine rows near the glider so the foreground
  // terrain never leaves a hole where a quad straddles the camera plane.
  const zList = new Set();
  for (let z = zStart; z < flight.z + 4300; z += rowStep) zList.add(z);
  for (const off of [-260, -190, -130, -80, -40, -12, 12, 40, 80, 130, 190, 260]) zList.add(Math.round(flight.z + off));
  const rows = [];
  for (const z of [...zList].sort((a, b) => a - b)) {
    const row = [];
    for (let x = -1050; x <= 1050; x += colStep) {
      row.push({ x, z, y: groundHeight(course, x, z), p: project(cam, x, groundHeight(course, x, z), z) });
    }
    rows.push(row);
  }
  // Far rows first so nearer terrain overpaints cleanly.
  for (let r = rows.length - 2; r >= 0; r--) {
    for (let c = 0; c < rows[r].length - 1; c++) {
      const a = rows[r][c];
      const b = rows[r][c + 1];
      const d = rows[r + 1][c + 1];
      const e = rows[r + 1][c];
      if (!a.p || !b.p || !d.p || !e.p) continue;
      const midH = (a.y + b.y + d.y + e.y) / 4;
      const depth = (a.p.depth + d.p.depth) / 2;
      poly(ctx, [a.p, b.p, d.p, e.p], fieldColour(course, a.x, a.z, midH, depth));
    }
  }
  // The river: a bright ribbon winding down the valley floor.
  ctx.beginPath();
  let started = false;
  for (let z = flight.z - 1600; z < flight.z + 2800; z += 90) {
    const x = Math.sin(z * 0.0011 + course.phases[3]) * 240 - 90;
    const p = project(cam, x, groundHeight(course, x, z) + 1.5, z);
    if (!p) continue;
    if (!started) {
      ctx.moveTo(p.x, p.y);
      started = true;
    } else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = 'rgba(70,150,210,0.85)';
  ctx.lineWidth = Math.max(2, h * 0.008);
  ctx.stroke();
  // Trees as dark cones on the floor.
  ctx.fillStyle = '#2f5d33';
  for (const t of course.trees) {
    if (Math.abs(t.z - flight.z) > 2200) continue;
    const gy = groundHeight(course, t.x, t.z);
    const base = project(cam, t.x, gy, t.z);
    const top = project(cam, t.x, gy + t.s, t.z);
    if (!base || !top) continue;
    const half = Math.max(1.5, (top.y - base.y) * -0.28);
    ctx.beginPath();
    ctx.moveTo(base.x - half, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(base.x + half, base.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRunway(ctx, cam, course) {
  const rw = course.runway;
  // Drawn in strips along its length, so the part of the strip behind the
  // camera (the glider is on it, rolling south) never hides the whole runway.
  const strip = 40;
  for (let z = rw.z - rw.length / 2; z < rw.z + rw.length / 2; z += strip) {
    const corners = [
      project(cam, rw.x - rw.width / 2, 2.4, z),
      project(cam, rw.x + rw.width / 2, 2.4, z),
      project(cam, rw.x + rw.width / 2, 2.4, z + strip),
      project(cam, rw.x - rw.width / 2, 2.4, z + strip),
    ];
    if (corners.some((p) => !p)) continue;
    poly(ctx, corners, '#3c4148');
  }
  // Centreline dashes, drawn segment by segment for the same reason.
  ctx.strokeStyle = '#f5f7fa';
  ctx.lineWidth = 2.5;
  for (let z = rw.z - rw.length / 2 + 14; z < rw.z + rw.length / 2 - 20; z += 26) {
    const c0 = project(cam, rw.x, 2.6, z);
    const c1 = project(cam, rw.x, 2.6, z + 14);
    if (!c0 || !c1) continue;
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.stroke();
  }
  // Threshold bars at both ends.
  ctx.fillStyle = '#f5f7fa';
  for (const endZ of [rw.z - rw.length / 2 + 10, rw.z + rw.length / 2 - 10]) {
    for (let i = -2; i <= 2; i++) {
      const p0 = project(cam, rw.x + i * 6, 2.6, endZ - 8);
      const p1 = project(cam, rw.x + i * 6, 2.6, endZ + 8);
      if (!p0 || !p1) continue;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineWidth = Math.max(2, p0.scale * 2.2);
      ctx.strokeStyle = '#f5f7fa';
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#ffd34d';
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 6; i++) {
      const p = project(cam, rw.x + side * (rw.width / 2 + 2), 3, rw.z - rw.length / 2 + i * (rw.length / 6));
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.6, p.scale * 0.9), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawThermal(ctx, cam, course, thermal, time, flight) {
  const ground = groundHeight(course, thermal.x, thermal.z);
  const base = project(cam, thermal.x, ground, thermal.z);
  const top = project(cam, thermal.x, COURSE.thermalTop, thermal.z);
  if (!base || !top) return;
  if (base.depth > 2600) return;
  const near = clamp(1 - base.depth / 2600, 0.25, 1);
  // Translucent column.
  const leftB = project(cam, thermal.x - thermal.r, ground, thermal.z);
  const rightB = project(cam, thermal.x + thermal.r, ground, thermal.z);
  const leftT = project(cam, thermal.x - thermal.r * 0.7, COURSE.thermalTop, thermal.z);
  const rightT = project(cam, thermal.x + thermal.r * 0.7, COURSE.thermalTop, thermal.z);
  if (leftB && rightB && leftT && rightT) {
    poly(ctx, [leftB, rightB, rightT, leftT], `rgba(255,214,120,${0.17 * near})`);
    // Shimmer lines up the column so the lift reads at a glance.
    ctx.strokeStyle = `rgba(255,240,190,${0.35 * near})`;
    ctx.lineWidth = Math.max(1.2, base.scale * 0.8);
    for (let sLine = -1; sLine <= 1; sLine++) {
      const bx = project(cam, thermal.x + sLine * thermal.r * 0.45, ground, thermal.z);
      const tx = project(cam, thermal.x + sLine * thermal.r * 0.3, COURSE.thermalTop, thermal.z);
      if (!bx || !tx) continue;
      ctx.beginPath();
      ctx.moveTo(bx.x, bx.y);
      ctx.lineTo(tx.x, tx.y);
      ctx.stroke();
    }
  }
  // Rising spiral motes: positions are a pure function of time, so any
  // screenshot frame is reproducible.
  for (let i = 0; i < 22; i++) {
    const phase = (time * 0.14 + i / 22 + thermal.phase) % 1;
    const ang = phase * 10 + thermal.phase * 3;
    const rr = thermal.r * 0.62 * (1 - phase * 0.35);
    const p = project(
      cam,
      thermal.x + Math.cos(ang) * rr,
      ground + phase * (COURSE.thermalTop - ground),
      thermal.z + Math.sin(ang) * rr,
    );
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.6, p.scale * 2.1) * (1 - phase * 0.4), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,236,170,${0.9 * near * (1 - phase * 0.5)})`;
    ctx.fill();
  }
  // Birds circling the lift: the oldest thermal marker there is.
  ctx.strokeStyle = `rgba(40,50,70,${0.8 * near})`;
  ctx.lineWidth = Math.max(1.2, base.scale * 0.5);
  for (let b = 0; b < 3; b++) {
    const ang = time * 0.7 + b * 2.1 + thermal.phase;
    const bx = thermal.x + Math.cos(ang) * thermal.r * 0.5;
    const bz = thermal.z + Math.sin(ang) * thermal.r * 0.5;
    const by = 480 + b * 55 + Math.sin(time * 0.9 + b) * 8;
    const p = project(cam, bx, by, bz);
    if (!p) continue;
    const s = Math.max(3, p.scale * 3.2);
    const flap = Math.sin(time * 6 + b * 2) * s * 0.35;
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y - flap);
    ctx.quadraticCurveTo(p.x - s * 0.3, p.y + s * 0.2, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.3, p.y + s * 0.2, p.x + s, p.y - flap);
    ctx.stroke();
  }
  // Dust ring at the base.
  if (leftB && rightB) {
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, Math.abs(rightB.x - leftB.x) / 2, Math.max(2, base.scale * 4), 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,220,150,${0.5 * near})`;
    ctx.lineWidth = Math.max(1.5, base.scale * 1.2);
    ctx.stroke();
  }
}

function drawRing(ctx, cam, ring, state, time, index) {
  const points = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const p = project(cam, ring.x + Math.cos(a) * ring.r, ring.y + Math.sin(a) * ring.r, ring.z);
    if (!p) return;
    points.push(p);
  }
  const centre = project(cam, ring.x, ring.y, ring.z);
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points) ctx.lineTo(p.x, p.y);
  if (state === 'next') {
    const pulse = 0.75 + 0.25 * Math.sin(time * 4);
    ctx.strokeStyle = `rgba(255,190,40,${pulse})`;
    ctx.lineWidth = Math.max(3, centre.scale * 2.6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,190,0.9)';
    ctx.lineWidth = Math.max(1.4, centre.scale * 1.1);
    ctx.stroke();
    // Guide chevrons pointing into the ring.
    ctx.fillStyle = '#ffd34d';
    const s = Math.max(6, centre.scale * 5);
    ctx.beginPath();
    ctx.moveTo(centre.x - s, centre.y - s * 1.6);
    ctx.lineTo(centre.x + s, centre.y - s * 1.6);
    ctx.lineTo(centre.x, centre.y - s * 0.5);
    ctx.closePath();
    ctx.fill();
    // Ring number above the hoop.
    ctx.font = `900 ${Math.max(13, centre.scale * 7)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText(String(index + 1), centre.x, centre.y - Math.max(16, centre.scale * 12));
  } else if (state === 'done') {
    ctx.strokeStyle = 'rgba(90,220,130,0.75)';
    ctx.lineWidth = Math.max(2, centre.scale * 1.6);
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(120,220,255,0.55)';
    ctx.lineWidth = Math.max(1.6, centre.scale * 1.3);
    ctx.stroke();
  }
}

// A glider seen from behind and slightly above: long wings, slim fuselage,
// tinted canopy, T-tail. `scheme` recolours it for the rival.
export function drawGlider(ctx, x, y, size, roll, scheme) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(roll);
  const wing = size;
  const body = scheme === 'rival' ? '#e8eef4' : '#ffffff';
  const accent = scheme === 'rival' ? '#d64541' : '#ff8c2e';
  const shade = scheme === 'rival' ? '#b9c4cf' : '#d7dee8';
  // Wings with dihedral and coloured tips.
  ctx.beginPath();
  ctx.moveTo(-wing, -size * 0.16);
  ctx.lineTo(-wing * 0.12, size * 0.05);
  ctx.lineTo(wing * 0.12, size * 0.05);
  ctx.lineTo(wing, -size * 0.16);
  ctx.lineTo(wing * 0.94, -size * 0.02);
  ctx.lineTo(0, size * 0.16);
  ctx.lineTo(-wing * 0.94, -size * 0.02);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillRect(-wing, -size * 0.16, wing * 0.13, size * 0.13);
  ctx.fillRect(wing * 0.87, -size * 0.16, wing * 0.13, size * 0.13);
  // Fuselage.
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.34);
  ctx.quadraticCurveTo(size * 0.09, -size * 0.05, size * 0.055, size * 0.3);
  ctx.lineTo(-size * 0.055, size * 0.3);
  ctx.quadraticCurveTo(-size * 0.09, -size * 0.05, 0, -size * 0.34);
  ctx.fillStyle = body;
  ctx.fill();
  // Canopy.
  ctx.beginPath();
  ctx.ellipse(0, -size * 0.13, size * 0.045, size * 0.13, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#274b73';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-size * 0.014, -size * 0.17, size * 0.016, size * 0.06, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(190,225,255,0.85)';
  ctx.fill();
  // Tailplane and fin.
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.moveTo(-size * 0.2, size * 0.3);
  ctx.lineTo(size * 0.2, size * 0.3);
  ctx.lineTo(size * 0.15, size * 0.38);
  ctx.lineTo(-size * 0.15, size * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.2);
  ctx.lineTo(size * 0.035, size * 0.38);
  ctx.lineTo(-size * 0.035, size * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRival(ctx, cam, rival, w) {
  const f = rival.flight;
  const p = project(cam, f.x, f.y, f.z);
  if (!p || p.depth > 2400) return;
  const size = clamp(p.scale * 9, 5, w * 0.09);
  drawGlider(ctx, p.x, p.y, size, f.roll * 0.8, 'rival');
  ctx.font = `700 ${Math.max(10, size * 0.34)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(20,26,38,0.75)';
  const label = 'RIVAL';
  const tw = ctx.measureText(label).width;
  ctx.fillRect(p.x - tw / 2 - 5, p.y - size * 0.62 - 14, tw + 10, 15);
  ctx.fillStyle = '#ff9d97';
  ctx.fillText(label, p.x, p.y - size * 0.62 - 3);
}

function drawClouds(ctx, cam, course) {
  for (const c of course.clouds) {
    const p = project(cam, c.x, c.y, c.z);
    if (!p || p.depth > 4200) continue;
    const s = p.scale * c.scale * 0.42;
    // Puffy cumulus: overlapping lobes with a shaded base, not flat discs.
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    const lobes = [
      [0, 0, 1],
      [-0.55, 0.12, 0.62],
      [0.55, 0.1, 0.68],
      [-0.22, -0.22, 0.55],
      [0.28, -0.26, 0.6],
    ];
    for (const [ox, oy, os] of lobes) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * s, p.y + oy * s, s * os, s * os * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(198,219,238,0.55)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + s * 0.3, s * 0.85, s * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawScene(ctx, w, h, view) {
  const { course, flight, rival, time } = view;
  const cam = makeCamera(flight, w, h);
  // Turbulence shake: deterministic wiggle from sim time.
  if (flight.shake > 0.02) {
    cam.cx += Math.sin(time * 47) * flight.shake * 5;
    cam.horizon += Math.cos(time * 39) * flight.shake * 4;
  }
  drawSky(ctx, w, h, cam, flight);
  drawMountains(ctx, w, h, cam, course, 0);
  drawMountains(ctx, w, h, cam, course, 1);
  drawGround(ctx, w, h, cam, course, flight);
  drawRunway(ctx, cam, course);
  drawClouds(ctx, cam, course);
  for (const t of course.thermals) drawThermal(ctx, cam, course, t, time, flight);
  // Rings far to near.
  const order = course.rings
    .map((ring, i) => ({ ring, i, depth: Math.hypot(ring.x - flight.x, ring.z - flight.z) }))
    .sort((a, b) => b.depth - a.depth);
  for (const { ring, i } of order) {
    const state = ring.passed ? 'done' : i === flight.nextRing ? 'next' : 'todo';
    drawRing(ctx, cam, ring, state, time, i);
  }
  // Finish gate banner posts.
  if (!course.mission.landAfter) {
    for (const side of [-1, 1]) {
      const p = project(cam, side * 60, 300, course.finishZ);
      if (!p) continue;
      ctx.fillStyle = '#ffd34d';
      ctx.fillRect(p.x - 3, p.y - p.scale * 26, 6, p.scale * 26);
    }
  }
  if (rival) drawRival(ctx, cam, rival, w);
  // Ground shadow: the pilot's height cue (capped, and gone once landed).
  const gy = groundHeight(course, flight.x, flight.z);
  const shadow = project(cam, flight.x, gy + 0.6, flight.z);
  if (shadow && flight.y - gy > 4 && flight.y - gy < 500) {
    ctx.beginPath();
    ctx.ellipse(
      shadow.x,
      shadow.y,
      clamp(shadow.scale * 9, 8, w * 0.085),
      clamp(shadow.scale * 2.2, 2.5, h * 0.03),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = `rgba(20,30,20,${clamp(0.3 - (flight.y - gy) / 1600, 0.05, 0.3)})`;
    ctx.fill();
  }
  // The player's glider, large in frame.
  const bobY = Math.sin(time * 1.7) * h * 0.004;
  drawGlider(ctx, w / 2, h * 0.7 + bobY - flight.pitch * h * 0.05, w * 0.21, flight.roll * 0.82, 'player');
  // Speed streaks when fast or boosting.
  if (flight.speed > 40 || view.boosting) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + time * 0.7;
      const r0 = Math.min(w, h) * 0.36;
      const r1 = r0 + 26 + ((i * 37) % 30);
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0 * 0.7);
      ctx.lineTo(w / 2 + Math.cos(a) * r1, h / 2 + Math.sin(a) * r1 * 0.7);
      ctx.stroke();
    }
  }
  // Soft vignette.
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
  vg.addColorStop(0, 'rgba(8,16,30,0)');
  vg.addColorStop(1, 'rgba(8,16,30,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
  return cam;
}

export { project, makeCamera };
