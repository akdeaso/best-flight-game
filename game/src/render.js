// Deadstick Ledger renderer: a small honest 3D projection on canvas.
// World points (x east, z south, y up, metres) are rotated into camera
// space by heading/pitch/roll and perspective-divided. Islands are cone
// meshes, runways quads, gates true circles in their leg plane, thermals
// helices. The cockpit, lit instruments and HUD tapes are drawn over it.
import { mulberry32, TANK_LITRES } from './world.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function makeCamera(state, W, H) {
  const chase = state.camera === 'chase';
  const back = chase ? 30 : 0, up = chase ? 9 : 0;
  const px = state.x - Math.sin(state.heading) * back;
  const pz = state.z + Math.cos(state.heading) * back;
  const py = state.alt + up;
  const sh = Math.sin(state.heading), ch = Math.cos(state.heading);
  const f = H * 1.02, cx = W / 2, cy = H * 0.46;
  const cosR = Math.cos(-state.roll), sinR = Math.sin(-state.roll);
  function project(x, y, z) {
    const dx = x - px, dz = z - pz;
    const fwd = dx * sh - dz * ch;
    const right = dx * ch + dz * sh;
    const upv = (y - py) - fwd * Math.sin(state.pitch) * 0.9;
    if (fwd < 4) return null;
    let sx = cx + (right / fwd) * f;
    let sy = cy - (upv / fwd) * f;
    const ox = sx - cx, oy = sy - cy;
    sx = cx + ox * cosR - oy * sinR;
    sy = cy + ox * sinR + oy * cosR;
    return { x: sx, y: sy, fwd, scale: f / fwd };
  }
  return { project, px, py, pz, f, cx, cy };
}

function poly(ctx, pts, fill) {
  if (pts.length < 3 || pts.some((p) => !p)) return false;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  return true;
}

function skyAndSea(ctx, state, cam, W, H) {
  const horizonY = cam.cy + Math.sin(state.pitch) * H * 0.85;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#26355e'); g.addColorStop(0.34, '#5d5a8c');
  g.addColorStop(0.52, '#c96f7e'); g.addColorStop(0.62, '#ffb56b');
  g.addColorStop(0.66, '#f7c489'); g.addColorStop(1, '#173d4a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Sun low ahead-left, with a halo the sea can glitter under.
  const sun = cam.project(state.x + Math.sin(state.heading - 0.42) * 30000, 900,
    state.z - Math.cos(state.heading - 0.42) * 30000);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, H * 0.42);
    halo.addColorStop(0, 'rgba(255,214,150,0.95)');
    halo.addColorStop(0.12, 'rgba(255,170,100,0.55)');
    halo.addColorStop(1, 'rgba(255,150,90,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(sun.x, sun.y, H * 0.045, 0, TAU);
    ctx.fillStyle = '#ffe3ae'; ctx.fill();
  }
  // Sea below the (rolled) horizon.
  ctx.save();
  ctx.translate(cam.cx, horizonY); ctx.rotate(-state.roll);
  const sea = ctx.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, '#2e6b74'); sea.addColorStop(0.25, '#1d4f5e'); sea.addColorStop(1, '#102f3d');
  ctx.fillStyle = sea; ctx.fillRect(-W, 0, W * 2, H * 1.4);
  ctx.fillStyle = 'rgba(255,190,120,0.20)'; ctx.fillRect(-W, 0, W * 2, 3);
  ctx.restore();
  // Moving sea grid: lines every 400 m give speed over water.
  ctx.strokeStyle = 'rgba(190,230,225,0.13)'; ctx.lineWidth = 1;
  const gx = Math.floor(state.x / 400) * 400, gz = Math.floor(state.z / 400) * 400;
  for (let i = -8; i <= 8; i++) {
    for (const vertical of [true, false]) {
      ctx.beginPath(); let started = false;
      for (let s = -3200; s <= 3200; s += 400) {
        const p = vertical
          ? cam.project(gx + i * 400, 0, gz + s)
          : cam.project(gx + s, 0, gz + i * 400);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  }
  // Sun glitter path.
  const rnd = mulberry32(99);
  ctx.fillStyle = 'rgba(255,205,140,0.5)';
  for (let i = 0; i < 90; i++) {
    const d = 300 + rnd() * 4200, off = (rnd() - 0.5) * d * 0.22;
    const a = state.heading - 0.42;
    const p = cam.project(state.x + Math.sin(a) * d + Math.cos(a) * off, 0,
      state.z - Math.cos(a) * d + Math.sin(a) * off);
    if (p) ctx.fillRect(p.x, p.y, clamp(p.scale * 14, 1, 26), 1.6);
  }
}

function drawIsland(ctx, isl, cam, state) {
  const dist = Math.hypot(isl.x - state.x, isl.z - state.z);
  if (dist > 14000) return;
  const rnd = mulberry32(isl.seed);
  const seg = dist < 6000 ? 22 : 14;
  const rings = [1.3, 1.0, 0.72, 0.45, 0.2, 0.02];
  const heights = [0, isl.peak * 0.16, isl.peak * 0.42, isl.peak * 0.7, isl.peak * 0.92, isl.peak];
  const wobble = Array.from({ length: seg }, () => 0.82 + rnd() * 0.36);
  const ringPts = rings.map((rf, ri) => Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * TAU;
    const r = isl.radius * rf * wobble[i];
    return cam.project(isl.x + Math.cos(a) * r, heights[ri], isl.z + Math.sin(a) * r);
  }));
  const sand = '#d9b380', low = '#3f7d5a', mid = '#2f6b4c', high = '#567a52', rock = '#7a6a5e';
  const fills = [sand, low, mid, high, rock];
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      const shade = 0.72 + 0.28 * Math.cos((i / seg) * TAU - 2.2);
      ctx.globalAlpha = clamp(1.15 - dist / 14000, 0.35, 1);
      poly(ctx, [ringPts[ri][i], ringPts[ri][j], ringPts[ri + 1][j], ringPts[ri + 1][i]],
        shadeColor(fills[ri], shade));
    }
  }
  ctx.globalAlpha = 1;
  // Lighthouse on the point, beam sweeping: a landmark you steer by.
  const lx = isl.x + isl.radius * 0.95, lz = isl.z + isl.radius * 0.3;
  const base = cam.project(lx, 6, lz), top = cam.project(lx, 64, lz);
  if (base && top && dist < 9000) {
    ctx.strokeStyle = '#f3ead8'; ctx.lineWidth = clamp(base.scale * 7, 1.5, 7);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    ctx.strokeStyle = '#c94f4f'; ctx.lineWidth = clamp(base.scale * 7, 1.5, 7);
    ctx.beginPath();
    ctx.moveTo(lerp(base.x, top.x, 0.45), lerp(base.y, top.y, 0.45));
    ctx.lineTo(lerp(base.x, top.x, 0.65), lerp(base.y, top.y, 0.65)); ctx.stroke();
    const beamA = state.time * 0.7 + isl.index;
    ctx.fillStyle = 'rgba(255,240,190,0.16)';
    ctx.beginPath(); ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + Math.cos(beamA) * 190, top.y + Math.sin(beamA) * 26 - 8);
    ctx.lineTo(top.x + Math.cos(beamA) * 190, top.y + Math.sin(beamA) * 26 + 14);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(top.x, top.y, clamp(top.scale * 5, 1.5, 5), 0, TAU);
    ctx.fillStyle = '#fff3c4'; ctx.fill();
  }
}

function shadeColor(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function drawRunway(ctx, isl, cam, state, isTarget) {
  const rw = isl.runway;
  const dist = Math.hypot(rw.x - state.x, rw.z - state.z);
  if (dist > 9000) return;
  const s = Math.sin(rw.heading), c = Math.cos(rw.heading);
  const corner = (along, across, y = rw.alt) =>
    cam.project(rw.x + s * along + c * across, y, rw.z - c * along + s * across);
  const L = rw.len / 2, Wd = 23;
  poly(ctx, [corner(-L, -Wd), corner(-L, Wd), corner(L, Wd), corner(L, -Wd)], '#2c3038');
  poly(ctx, [corner(-L, -Wd), corner(-L, -Wd + 2), corner(L, -Wd + 2), corner(L, -Wd)], '#e8e2d0');
  poly(ctx, [corner(-L, Wd - 2), corner(-L, Wd), corner(L, Wd), corner(L, Wd - 2)], '#e8e2d0');
  // Threshold piano keys + centreline dashes.
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    poly(ctx, [corner(-L + 8, i * 5 - 1.4), corner(-L + 8, i * 5 + 1.4),
      corner(-L + 46, i * 5 + 1.4), corner(-L + 46, i * 5 - 1.4)], '#f2ecd9');
  }
  for (let d = -L + 80; d < L - 40; d += 64) {
    poly(ctx, [corner(d, -1.1), corner(d, 1.1), corner(d + 34, 1.1), corner(d + 34, -1.1)], '#f2ecd9');
  }
  // Edge lights, green threshold, red far end, PAPI pair.
  for (let d = -L; d <= L; d += 60) {
    for (const side of [-Wd - 3, Wd + 3]) {
      const p = corner(d, side, rw.alt + 1);
      if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.6, 1, 3.4), 0, TAU); ctx.fillStyle = '#ffd98a'; ctx.fill(); }
    }
  }
  for (let i = -3; i <= 3; i++) {
    const p = corner(-L - 4, i * 6, rw.alt + 1);
    if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.8, 1.2, 4), 0, TAU); ctx.fillStyle = '#57e389'; ctx.fill(); }
  }
  if (isTarget) {
    const p = corner(-L, 0, rw.alt + 90);
    if (p) label(ctx, p.x, p.y, `${isl.name} runway`, '#ffe9b8');
  }
}

function label(ctx, x, y, text, color = '#fff', size = 13) {
  ctx.font = `600 ${size}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,16,28,0.55)';
  const w = ctx.measureText(text).width + 14;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - size - 6, w, size + 12, 6); ctx.fill();
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}

function drawGate(ctx, gate, cam, state, isNext) {
  const dist = Math.hypot(gate.x - state.x, gate.z - state.z);
  if (dist > 6500) return;
  const s = Math.sin(gate.heading), c = Math.cos(gate.heading);
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * TAU;
    const across = Math.cos(a) * gate.radius, up = Math.sin(a) * gate.radius;
    const p = cam.project(gate.x + c * across, gate.alt + up, gate.z + s * across);
    if (!p) return;
    pts.push(p);
  }
  const done = gate.stamped !== null;
  const pulse = isNext ? 0.75 + 0.25 * Math.sin(state.time * 5) : 1;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.strokeStyle = done ? 'rgba(87,227,137,0.5)'
    : isNext ? `rgba(255,205,92,${pulse})` : 'rgba(232,196,124,0.55)';
  ctx.lineWidth = clamp(pts[0].scale * (isNext ? 3.4 : 2.2), 1.2, isNext ? 9 : 5);
  ctx.shadowColor = isNext ? 'rgba(255,190,80,0.9)' : 'transparent';
  ctx.shadowBlur = isNext ? 18 : 0;
  ctx.stroke(); ctx.shadowBlur = 0;
  // Inner chevrons point the way through the next ring.
  if (isNext) {
    const centre = cam.project(gate.x, gate.alt, gate.z);
    if (centre) {
      const r = gate.radius * centre.scale;
      ctx.strokeStyle = 'rgba(255,230,170,0.9)'; ctx.lineWidth = clamp(r * 0.05, 1.5, 5);
      for (const k of [-0.45, 0, 0.45]) {
        ctx.beginPath();
        ctx.moveTo(centre.x - r * 0.28, centre.y + r * k - r * 0.16);
        ctx.lineTo(centre.x, centre.y + r * k);
        ctx.lineTo(centre.x + r * 0.28, centre.y + r * k - r * 0.16);
        ctx.stroke();
      }
      label(ctx, centre.x, centre.y - r - 14,
        `GATE ${gate.n}/144 · ${gate.alt} m · stamp the fuel`, '#ffe9b8', 14);
    }
  }
}

function drawThermal(ctx, th, cam, state) {
  const dist = Math.hypot(th.x - state.x, th.z - state.z);
  if (dist > 3800 || dist < 350) return;
  // Faint stacked lift rings rising, plus birds: the free climb, marked.
  for (let i = 0; i < 7; i++) {
    const t = ((i / 7) + (state.time * 0.03) % (1 / 7)) % 1;
    const c = cam.project(th.x, 60 + t * 720, th.z);
    if (!c) continue;
    const rx = th.radius * (0.3 + t * 0.4) * c.scale;
    ctx.strokeStyle = `rgba(255,244,205,${0.20 * (1 - t)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, rx * 0.22, 0, 0, TAU); ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const a = state.time * 0.55 + i * 1.26;
    const p = cam.project(th.x + Math.cos(a) * th.radius * 0.6,
      430 + i * 42 + Math.sin(state.time + i) * 12, th.z + Math.sin(a) * th.radius * 0.6);
    if (!p) continue;
    const w = clamp(p.scale * 7, 3, 13), flap = Math.sin(state.time * 7 + i * 2) * w * 0.4;
    ctx.strokeStyle = 'rgba(24,30,44,0.85)'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y - flap); ctx.quadraticCurveTo(p.x, p.y + 2, p.x, p.y);
    ctx.quadraticCurveTo(p.x, p.y + 2, p.x + w, p.y - flap); ctx.stroke();
  }
}

function drawStorm(ctx, st, cam, state) {
  const dist = Math.hypot(st.x - state.x, st.z - state.z);
  if (dist > 8000) return;
  const c = cam.project(st.x, st.alt, st.z);
  if (!c) return;
  const rnd = mulberry32(Math.floor(st.x) & 0xffff);
  for (let i = 0; i < 14; i++) {
    const ox = (rnd() - 0.5) * st.radius * 1.7 * c.scale;
    const oy = (rnd() - 0.5) * 90 * c.scale;
    const r = clamp(st.radius * (0.22 + rnd() * 0.2) * c.scale, 4, 190);
    const g = ctx.createRadialGradient(c.x + ox, c.y + oy - r * 0.3, r * 0.1, c.x + ox, c.y + oy, r);
    g.addColorStop(0, 'rgba(74,80,104,0.92)'); g.addColorStop(1, 'rgba(52,58,82,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c.x + ox, c.y + oy, r, 0, TAU); ctx.fill();
  }
  // Rain shaft + occasional lightning.
  ctx.strokeStyle = 'rgba(170,200,230,0.28)'; ctx.lineWidth = 1;
  for (let i = 0; i < 26; i++) {
    const ox = (rnd() - 0.5) * st.radius * 1.3 * c.scale;
    const top = c.y + 30 * c.scale, len = clamp(st.alt * c.scale * 0.8, 8, 300);
    ctx.beginPath(); ctx.moveTo(c.x + ox, top); ctx.lineTo(c.x + ox - len * 0.12, top + len); ctx.stroke();
  }
  if (Math.sin(state.time * 0.9 + st.x) > 0.985) {
    ctx.strokeStyle = 'rgba(255,250,210,0.95)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); let lx = c.x, ly = c.y + 20;
    ctx.moveTo(lx, ly);
    for (let i = 0; i < 6; i++) { lx += (rnd() - 0.5) * 36; ly += 34; ctx.lineTo(lx, ly); }
    ctx.stroke();
  }
}

function drawCloud(ctx, cl, cam, state) {
  const dist = Math.hypot(cl.x - state.x, cl.z - state.z);
  if (dist > 10000 || dist < 900) return;
  const c = cam.project(cl.x, cl.alt, cl.z);
  if (!c) return;
  const rnd = mulberry32(cl.seed);
  for (let i = 0; i < cl.puffs; i++) {
    const ox = (rnd() - 0.5) * cl.scale * 1.5 * c.scale;
    const oy = (rnd() - 0.5) * 46 * c.scale;
    const r = clamp(cl.scale * (0.13 + rnd() * 0.13) * c.scale, 3, 92);
    const g = ctx.createRadialGradient(c.x + ox, c.y + oy - r * 0.35, r * 0.1, c.x + ox, c.y + oy, r);
    g.addColorStop(0, 'rgba(255,226,205,0.62)');
    g.addColorStop(0.6, 'rgba(240,190,190,0.34)');
    g.addColorStop(1, 'rgba(230,180,190,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c.x + ox, c.y + oy, r, 0, TAU); ctx.fill();
  }
}

function drawTown(ctx, town, cam, state) {
  for (const h of town.houses) {
    const dist = Math.hypot(h.x - state.x, h.z - state.z);
    if (dist > 4200) continue;
    const base = cam.project(h.x, 14, h.z), top = cam.project(h.x, 14 + h.h, h.z);
    if (!base || !top) continue;
    const w = clamp(base.scale * 13, 1.5, 22);
    ctx.fillStyle = '#e6d7bd';
    ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
    ctx.fillStyle = '#a8543f';
    ctx.beginPath();
    ctx.moveTo(base.x - w * 0.62, top.y); ctx.lineTo(base.x, top.y - w * 0.42);
    ctx.lineTo(base.x + w * 0.62, top.y); ctx.closePath(); ctx.fill();
    if (h.lit && w > 4) {
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(base.x - w * 0.22, top.y + (base.y - top.y) * 0.4, w * 0.16, w * 0.2);
      ctx.fillRect(base.x + w * 0.1, top.y + (base.y - top.y) * 0.55, w * 0.16, w * 0.2);
    }
  }
}

// ---------- cockpit, instruments, HUD ----------

function dial(ctx, x, y, r, title, valueText, frac, redFrom = null) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = '#141a26'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = '#3d465c'; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r - 4, 0, TAU);
  ctx.strokeStyle = 'rgba(255,220,160,0.25)'; ctx.lineWidth = 1; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = i % 5 === 0 ? r * 0.72 : r * 0.82;
    ctx.strokeStyle = redFrom !== null && i / 10 >= redFrom ? '#e4574f' : '#cfd8e6';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffb56b'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fillStyle = '#e8e2d0'; ctx.fill();
  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.max(9, r * 0.24)}px ui-monospace, monospace`;
  ctx.fillStyle = '#9fb4cc'; ctx.fillText(title, x, y + r * 0.52);
  ctx.font = `700 ${Math.max(11, r * 0.34)}px ui-monospace, monospace`;
  ctx.fillStyle = '#ffe9b8'; ctx.fillText(valueText, x, y + r * 0.82);
}

function compass(ctx, x, y, r, headingDeg) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = '#141a26'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = '#3d465c'; ctx.stroke();
  ctx.save(); ctx.translate(x, y); ctx.rotate(-headingDeg * Math.PI / 180);
  ctx.font = `700 ${r * 0.34}px ui-monospace, monospace`; ctx.textAlign = 'center';
  const pts = [['N', 0, '#e4574f'], ['E', 90, '#cfd8e6'], ['S', 180, '#cfd8e6'], ['W', 270, '#cfd8e6']];
  for (const [t, deg, col] of pts) {
    const a = deg * Math.PI / 180;
    ctx.fillStyle = col;
    ctx.fillText(t, Math.sin(a) * r * 0.62, -Math.cos(a) * r * 0.62 + r * 0.12);
  }
  for (let d = 0; d < 360; d += 30) {
    const a = d * Math.PI / 180;
    ctx.strokeStyle = '#8fa3bd'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * r * 0.8, -Math.cos(a) * r * 0.8);
    ctx.lineTo(Math.sin(a) * r * 0.9, -Math.cos(a) * r * 0.9); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#ffb56b';
  ctx.beginPath(); ctx.moveTo(x - 6, y - r - 2); ctx.lineTo(x + 6, y - r - 2); ctx.lineTo(x, y - r + 9);
  ctx.closePath(); ctx.fill();
  ctx.font = `700 ${r * 0.3}px ui-monospace, monospace`; ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b8';
  ctx.fillText(String(Math.round(headingDeg)).padStart(3, '0') + '°', x, y + r * 0.82);
}

function attitude(ctx, x, y, r, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  ctx.translate(x, y); ctx.rotate(-roll);
  const off = pitch * r * 1.6;
  ctx.fillStyle = '#4a7db5'; ctx.fillRect(-r * 1.6, -r * 1.6 + off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5a3d'; ctx.fillRect(-r * 1.6, off, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r, off); ctx.lineTo(r, off); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.lineWidth = 3; ctx.strokeStyle = '#3d465c'; ctx.stroke();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + r * 0.14);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + r * 0.14);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 3.4, 0, TAU); ctx.fillStyle = '#ffd98a'; ctx.fill();
}

function cockpit(ctx, state, W, H) {
  const dashY = H * 0.735;
  // Frame pillars + glareshield.
  ctx.fillStyle = '#1b2231';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(W * 0.055, 0); ctx.lineTo(W * 0.115, dashY); ctx.lineTo(0, H);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0); ctx.lineTo(W * 0.945, 0); ctx.lineTo(W * 0.885, dashY); ctx.lineTo(W, H);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, H * 0.035);
  // Nose + spinning propeller arc.
  ctx.fillStyle = '#8c3b34';
  ctx.beginPath();
  ctx.moveTo(W * 0.42, dashY + 6);
  ctx.quadraticCurveTo(W * 0.5, dashY - H * 0.075, W * 0.58, dashY + 6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,180,0.5)';
  ctx.fillRect(W * 0.497, dashY - H * 0.062, W * 0.006, H * 0.05);
  if (state.throttle > 0.02 && state.mode === 'fly') {
    ctx.save();
    ctx.translate(W / 2, dashY - H * 0.055);
    ctx.rotate(state.time * (6 + state.throttle * 42));
    ctx.fillStyle = 'rgba(30,34,46,0.34)';
    ctx.beginPath(); ctx.ellipse(0, 0, W * 0.085, H * 0.012, 0, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(240,230,210,0.14)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(W / 2, dashY - H * 0.055, W * 0.085, 0, TAU); ctx.stroke();
  }
  // Dashboard panel.
  const grad = ctx.createLinearGradient(0, dashY, 0, H);
  grad.addColorStop(0, '#232c3f'); grad.addColorStop(1, '#121826');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, dashY + H * 0.05);
  ctx.quadraticCurveTo(W / 2, dashY - H * 0.035, W, dashY + H * 0.05);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, dashY + H * 0.05);
  ctx.quadraticCurveTo(W / 2, dashY - H * 0.035, W, dashY + H * 0.05); ctx.stroke();

  const r = H * 0.072, gy = dashY + H * 0.135;
  const knots = state.speed * 1.944, feet = state.alt * 3.281;
  const hdg = ((state.heading * 180 / Math.PI) % 360 + 360) % 360;
  dial(ctx, W * 0.185, gy, r, 'KNOTS', String(Math.round(knots)), knots / 180, 0.86);
  attitude(ctx, W * 0.315, gy, r, state.pitch, state.roll);
  dial(ctx, W * 0.445, gy, r, 'ALT FT', String(Math.round(feet)), (feet % 1000) / 1000);
  compass(ctx, W * 0.575, gy, r, hdg);
  dial(ctx, W * 0.705, gy, r, 'FUEL L', String(Math.round(state.fuel)),
    state.fuel / TANK_LITRES, null);
  // Fuel red arc is at the low end: repaint low ticks red.
  ctx.strokeStyle = '#e4574f'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(W * 0.705, gy, r * 0.86, Math.PI * 0.75, Math.PI * 0.75 + 0.16 * Math.PI * 1.5);
  ctx.stroke();
  dial(ctx, W * 0.835, gy, r, 'RPM x100', String(Math.round(6 + state.throttle * 19)),
    state.throttle, 0.92);
  // Warning lamps + throttle quadrant.
  const lamps = [
    ['STALL', state.stalled, '#e4574f'],
    ['LOW FUEL', state.fuel < 70, '#ffb56b'],
    ['THERMAL', state.inThermal, '#57e389'],
    ['STORM', state.inStorm, '#b48ce8'],
  ];
  lamps.forEach(([t, on, col], i) => {
    const x = W * (0.415 + i * 0.057), y = dashY + H * 0.028;
    ctx.beginPath(); ctx.roundRect(x - 30, y - 10, 60, 20, 5);
    ctx.fillStyle = on ? col : 'rgba(255,255,255,0.07)'; ctx.fill();
    ctx.font = '700 9px ui-monospace, monospace'; ctx.textAlign = 'center';
    ctx.fillStyle = on ? '#141a26' : '#7286a0'; ctx.fillText(t, x, y + 3);
  });
  // Fuel burn readout: the dilemma, in litres per minute.
  ctx.font = '700 13px ui-monospace, monospace'; ctx.textAlign = 'center';
  ctx.fillStyle = state.burn > 26 ? '#ff9a8a' : '#9fd8b4';
  ctx.fillText(`BURN ${state.burn.toFixed(1)} L/min`, W * 0.705, gy + r + 22);
  ctx.fillStyle = '#9fb4cc';
  ctx.fillText(state.fuel > 0 ? `≈ ${Math.floor(state.fuel / Math.max(1, state.burn))} min of engine left`
    : 'ENGINE DEAD — glide her home', W * 0.705, gy + r + 40);
}

function hudTapes(ctx, state, world, W, H) {
  const knots = Math.round(state.speed * 1.944);
  const feet = Math.round(state.alt * 3.281);
  const hdg = ((state.heading * 180 / Math.PI) % 360 + 360) % 360;
  ctx.font = '700 15px ui-monospace, monospace'; ctx.textAlign = 'center';
  // Heading tape across the top.
  const tapeW = W * 0.34, tx = W / 2 - tapeW / 2, ty = H * 0.045;
  ctx.fillStyle = 'rgba(10,16,28,0.55)';
  ctx.beginPath(); ctx.roundRect(tx, ty, tapeW, 34, 8); ctx.fill();
  for (let d = -60; d <= 60; d += 10) {
    const deg = Math.round((hdg + d) / 10) * 10;
    const x = W / 2 + (deg - hdg) * (tapeW / 130);
    if (x < tx + 8 || x > tx + tapeW - 8) continue;
    const norm = ((deg % 360) + 360) % 360;
    ctx.fillStyle = norm % 90 === 0 ? '#ffd98a' : '#cfe0f2';
    ctx.fillText(norm % 90 === 0 ? 'NESW'[norm / 90] : String(norm / 10).padStart(2, '0'), x, ty + 22);
  }
  ctx.fillStyle = '#ffb56b';
  ctx.beginPath(); ctx.moveTo(W / 2 - 7, ty + 34); ctx.lineTo(W / 2 + 7, ty + 34);
  ctx.lineTo(W / 2, ty + 44); ctx.closePath(); ctx.fill();
  // Speed + altitude tapes.
  const tape = (x, title, value, unit) => {
    ctx.fillStyle = 'rgba(10,16,28,0.55)';
    ctx.beginPath(); ctx.roundRect(x - 52, H * 0.3, 104, 74, 10); ctx.fill();
    ctx.fillStyle = '#9fb4cc'; ctx.font = '700 11px ui-monospace, monospace';
    ctx.fillText(title, x, H * 0.3 + 22);
    ctx.fillStyle = '#ffe9b8'; ctx.font = '700 26px ui-monospace, monospace';
    ctx.fillText(String(value), x, H * 0.3 + 52);
    ctx.fillStyle = '#9fb4cc'; ctx.font = '700 10px ui-monospace, monospace';
    ctx.fillText(unit, x, H * 0.3 + 68);
  };
  tape(W * 0.085, 'SPEED', knots, 'KNOTS');
  tape(W * 0.915, 'ALTITUDE', feet, 'FEET');
  // Mission card: the counted route and the spent-fuel dilemma.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(10,16,28,0.62)';
  ctx.beginPath(); ctx.roundRect(18, H * 0.045, 348, 96, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = '#ffd98a'; ctx.font = '700 19px Georgia, serif';
  ctx.fillText('DEADSTICK LEDGER', 34, H * 0.045 + 30);
  ctx.fillStyle = '#e8eef7'; ctx.font = '600 12.5px ui-monospace, monospace';
  ctx.fillText(`GATE ${Math.min(state.gateIndex + 1, 144)}/144 · ${world.counts.runways} island runways`, 34, H * 0.045 + 54);
  ctx.fillStyle = '#ffb9a0';
  ctx.fillText('One tank, never refilled mid-route:', 34, H * 0.045 + 74);
  ctx.fillText('burn to climb, or glide and arrive.', 34, H * 0.045 + 91);
  // Fuel bar, top right.
  const fx = W - 300, fy = H * 0.045;
  ctx.fillStyle = 'rgba(10,16,28,0.62)';
  ctx.beginPath(); ctx.roundRect(fx, fy, 282, 62, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.5)'; ctx.stroke();
  ctx.fillStyle = '#e8eef7'; ctx.font = '700 13px ui-monospace, monospace';
  ctx.fillText(`FUEL ${Math.round(state.fuel)} / ${TANK_LITRES} L`, fx + 16, fy + 24);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(fx + 16, fy + 34, 250, 14, 7); ctx.fill();
  const frac = clamp(state.fuel / TANK_LITRES, 0, 1);
  ctx.fillStyle = frac < 0.16 ? '#e4574f' : frac < 0.38 ? '#ffb56b' : '#57c98a';
  ctx.beginPath(); ctx.roundRect(fx + 16, fy + 34, 250 * frac, 14, 7); ctx.fill();
  // Next-gate arrow when it is off-screen.
  const gate = world.gates[state.gateIndex];
  if (gate && state.mode === 'fly') {
    const bearing = Math.atan2(gate.x - state.x, -(gate.z - state.z));
    let rel = bearing - state.heading;
    while (rel > Math.PI) rel -= TAU;
    while (rel < -Math.PI) rel += TAU;
    const dist = Math.hypot(gate.x - state.x, gate.z - state.z);
    ctx.save();
    ctx.translate(W / 2, H * 0.16); ctx.rotate(rel);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(9, 8); ctx.lineTo(-9, 8);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9b8';
    ctx.font = '700 13px ui-monospace, monospace';
    ctx.fillText(`gate ${gate.n} · ${(dist / 1000).toFixed(1)} km · ${gate.alt} m`, W / 2, H * 0.16 + 34);
  }
  if (state.message && state.time < state.messageUntil) {
    ctx.textAlign = 'center';
    ctx.font = '700 21px Georgia, serif';
    ctx.fillStyle = 'rgba(10,16,28,0.6)';
    const w = ctx.measureText(state.message).width + 36;
    ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, H * 0.6, w, 40, 10); ctx.fill();
    ctx.fillStyle = '#ffe9b8'; ctx.fillText(state.message, W / 2, H * 0.6 + 27);
  }
}

function chasePlane(ctx, state, W, H) {
  const x = W / 2, y = H * 0.62, s = H / 800;
  ctx.save(); ctx.translate(x, y); ctx.rotate(state.roll * 0.85);
  // Wings, fuselage, tail: a little brass-and-crimson tourer.
  ctx.fillStyle = '#a83e36';
  ctx.beginPath();
  ctx.moveTo(-190 * s, 6 * s); ctx.lineTo(-46 * s, -8 * s); ctx.lineTo(46 * s, -8 * s);
  ctx.lineTo(190 * s, 6 * s); ctx.lineTo(182 * s, 20 * s); ctx.lineTo(-182 * s, 20 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8dcc0';
  ctx.fillRect(-190 * s, 12 * s, 380 * s, 4 * s);
  const body = ctx.createLinearGradient(0, -34 * s, 0, 34 * s);
  body.addColorStop(0, '#c94f43'); body.addColorStop(1, '#7e2f2a');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, 30 * s, 46 * s, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#22314a';
  ctx.beginPath(); ctx.ellipse(0, -14 * s, 17 * s, 24 * s, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(190,225,245,0.75)';
  ctx.beginPath(); ctx.ellipse(-5 * s, -20 * s, 7 * s, 13 * s, -0.3, 0, TAU); ctx.fill();
  ctx.fillStyle = '#a83e36';
  ctx.beginPath();
  ctx.moveTo(-64 * s, 40 * s); ctx.lineTo(64 * s, 40 * s); ctx.lineTo(56 * s, 52 * s);
  ctx.lineTo(-56 * s, 52 * s); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-4 * s, 30 * s); ctx.lineTo(0, 6 * s); ctx.lineTo(4 * s, 30 * s);
  ctx.closePath(); ctx.fillStyle = '#e8dcc0'; ctx.fill();
  ctx.restore();
}

function panel(ctx, W, H, title, lines, accent = '#ffd98a') {
  const w = Math.min(760, W * 0.86), h = 118 + lines.length * 27;
  const x = W / 2 - w / 2, y = H / 2 - h / 2;
  ctx.fillStyle = 'rgba(12,18,30,0.88)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = accent; ctx.font = '700 34px Georgia, serif';
  ctx.fillText(title, W / 2, y + 54);
  ctx.font = '600 16px ui-monospace, monospace'; ctx.fillStyle = '#e8eef7';
  lines.forEach((line, i) => ctx.fillText(line, W / 2, y + 96 + i * 27));
}

export function render(ctx, state, world, W, H) {
  const cam = makeCamera(state, W, H);
  skyAndSea(ctx, state, cam, W, H);
  const byDist = [...world.islands].sort((a, b) =>
    Math.hypot(b.x - state.x, b.z - state.z) - Math.hypot(a.x - state.x, a.z - state.z));
  for (const isl of byDist) drawIsland(ctx, isl, cam, state);
  for (const town of world.towns) drawTown(ctx, town, cam, state);
  const targetIsland = world.islands[Math.min(11, Math.floor(state.gateIndex / 12))];
  for (const isl of byDist) drawRunway(ctx, isl, cam, state, isl === targetIsland);
  for (const cl of world.clouds) drawCloud(ctx, cl, cam, state);
  for (const th of world.thermals) drawThermal(ctx, th, cam, state);
  for (const st of world.storms) drawStorm(ctx, st, cam, state);
  // Gates far to near so the next ring sits on top.
  const gates = world.gates
    .map((g, i) => ({ g, i, d: Math.hypot(g.x - state.x, g.z - state.z) }))
    .filter((e) => e.d < 6500 && e.i >= state.gateIndex - 1 && e.i <= state.gateIndex + 5)
    .sort((a, b) => b.d - a.d);
  for (const e of gates) drawGate(ctx, e.g, cam, state, e.i === state.gateIndex);

  if (state.camera === 'chase') chasePlane(ctx, state, W, H);
  else cockpit(ctx, state, W, H);
  hudTapes(ctx, state, world, W, H);

  if (state.mode === 'brief') {
    panel(ctx, W, H, 'DEADSTICK LEDGER', [
      'Every litre you burn to climb is a litre',
      'you cannot spend landing.',
      '',
      `${world.counts.gates} fuel-stamped gates · ${world.counts.runways} island runways · 1 tank of ${TANK_LITRES} L`,
      `${world.counts.thermals} thermals of free lift · ${world.counts.storms} storm cells · ${world.counts.houses} harbour lights`,
      'The tank never refills mid-route. Land anywhere',
      'to close the ledger — or glide all 144 home.',
      '',
      'Arrows / mouse steer · Shift/Ctrl throttle · C camera',
      'T time x4 · P pause · M mute · Enter to fly',
    ]);
  } else if (state.mode === 'landed' || state.mode === 'crashed') {
    const s = state.score;
    panel(ctx, W, H, state.mode === 'landed' ? 'LEDGER CLOSED' : 'THE SEA KEEPS THE LEDGER', [
      state.endLine,
      '',
      `Gates stamped      ${s.gates} / 144`,
      `Fuel remaining     ${Math.round(state.fuel)} L of ${TANK_LITRES} L`,
      `Fuel burned        ${Math.round(TANK_LITRES - state.fuel)} L`,
      `Landing            ${s.landing}`,
      `Score              ${s.total}`,
      '',
      'Press R to fly a new seed, Enter to retry this route',
    ], state.mode === 'landed' ? '#57e389' : '#e4574f');
  } else if (state.paused) {
    panel(ctx, W, H, 'PAUSED', ['P to resume · R new route', 'Arrows steer · Shift/Ctrl throttle · C camera']);
  }
  // Vignette.
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(6,10,20,0.42)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}
