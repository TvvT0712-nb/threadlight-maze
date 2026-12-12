// Threadlight — five lantern mazes. You carry the only light; your thread
// remembers where you have been, the map fills as you run, and the wardens
// walk routes you can learn. Reach the beacon, beat par, keep the gems.
//
// Controls: WASD / arrows move · Shift sprint (stamina) · Space flare
// (blinds wardens, 3 per act) · C chalk mark · M mute · 1-5 pick act ·
// R restart act · Enter start / next. Mouse: click a corridor to pathfind
// there; click act cards on the title screen.
//
// Screenshots: ?shot=start|play|end&seed=N stages a real frame of the game
// (explored map, thread, wardens mid-patrol) for screenshots/.

import { ACTS, generate, lineOfSight, pathTo } from './maze.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const W = 1280, H = 720;
let scale = 1, ox = 0, oy = 0;
function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  scale = Math.min(canvas.width / W, canvas.height / H);
  ox = (canvas.width - W * scale) / 2;
  oy = (canvas.height - H * scale) / 2;
}
addEventListener('resize', resize);
resize();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const baseSeed = parseInt(params.get('seed') || '7', 10) || 7;

const S = {
  mode: 'title', actIndex: 0, maze: null, px: 1.5, py: 1.5, angle: 0,
  explored: null, thread: [], marks: [], time: 0, steps: 0, caught: 0,
  gemsGot: 0, stamina: 1, flares: 3, flareT: 0, msg: '', msgT: 0,
  keys: new Set(), clickPath: [], best: {}, medals: {}, muted: false,
  shake: 0, flash: 0, finished: null, campaignTime: 0, campaignGems: 0,
};
try { S.best = JSON.parse(localStorage.getItem('threadlight-best') || '{}'); } catch { S.best = {}; }

function startAct(i, seedOverride) {
  S.actIndex = i;
  S.maze = generate(ACTS[i], (seedOverride ?? baseSeed) * 1000 + i * 131);
  S.px = S.maze.start.x + 0.5; S.py = S.maze.start.y + 0.5;
  S.explored = new Uint8Array(S.maze.w * S.maze.h);
  S.thread = [{ x: S.px, y: S.py }];
  S.marks = []; S.time = 0; S.steps = 0; S.gemsGot = 0;
  S.stamina = 1; S.flares = 3; S.flareT = 0; S.clickPath = [];
  S.mode = 'play'; S.finished = null;
  reveal();
  say(ACTS[i].name + ' — reach the beacon. Par ' + fmt(S.maze.par) + '.');
  status.textContent = ACTS[i].name + ' started. Par ' + fmt(S.maze.par) + '.';
}
function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + s.toFixed(1).padStart(4, '0'); }
function say(m) { S.msg = m; S.msgT = 3.2; }

function reveal() {
  const m = S.maze;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const d = Math.hypot(x + 0.5 - S.px, y + 0.5 - S.py);
    if (d < 4.6 && lineOfSight(m.wall, m.w, m.h, S.px, S.py, x + 0.5, y + 0.5)) S.explored[y * m.w + x] = 1;
  }
}

// ---------- audio: tiny synth, no assets ----------
let AC = null;
function beep(freq, dur, type = 'sine', gain = 0.05) {
  if (S.muted || shot) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
  } catch { /* silent */ }
}

// ---------- update ----------
function solid(x, y) {
  const m = S.maze, cx = Math.floor(x), cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= m.w || cy >= m.h) return true;
  return !!m.wall[cy * m.w + cx];
}
function movePlayer(dt) {
  let dx = 0, dy = 0;
  if (S.keys.has('a') || S.keys.has('arrowleft')) dx -= 1;
  if (S.keys.has('d') || S.keys.has('arrowright')) dx += 1;
  if (S.keys.has('w') || S.keys.has('arrowup')) dy -= 1;
  if (S.keys.has('s') || S.keys.has('arrowdown')) dy += 1;
  if (!dx && !dy && S.clickPath.length) {
    const t = S.clickPath[0];
    const vx = t.x + 0.5 - S.px, vy = t.y + 0.5 - S.py;
    if (Math.hypot(vx, vy) < 0.12) S.clickPath.shift();
    else { dx = vx; dy = vy; }
  }
  if (!dx && !dy) { S.stamina = Math.min(1, S.stamina + dt * 0.35); return; }
  const len = Math.hypot(dx, dy); dx /= len; dy /= len;
  S.angle = Math.atan2(dy, dx);
  const sprint = (S.keys.has('shift')) && S.stamina > 0.02;
  if (sprint) S.stamina = Math.max(0, S.stamina - dt * 0.45);
  else S.stamina = Math.min(1, S.stamina + dt * 0.18);
  const speed = sprint ? 5.6 : 3.6;
  const r = 0.30;
  const nx = S.px + dx * speed * dt, ny = S.py + dy * speed * dt;
  if (!solid(nx + Math.sign(dx) * r, S.py - r * 0.7) && !solid(nx + Math.sign(dx) * r, S.py + r * 0.7)) S.px = nx;
  if (!solid(S.px - r * 0.7, ny + Math.sign(dy) * r) && !solid(S.px + r * 0.7, ny + Math.sign(dy) * r)) S.py = ny;
  S.steps += speed * dt;
  const last = S.thread[S.thread.length - 1];
  if (Math.hypot(S.px - last.x, S.py - last.y) > 0.35) S.thread.push({ x: S.px, y: S.py });
  reveal();
}
function updateWardens(dt) {
  const m = S.maze;
  for (const wd of m.wardens) {
    if (S.flareT > 0) { wd.alert = Math.max(0, wd.alert - dt * 2); continue; }
    wd.t += wd.dir * wd.speed * dt;
    if (wd.t >= wd.route.length - 1) { wd.t = wd.route.length - 1; wd.dir = -1; }
    if (wd.t <= 0) { wd.t = 0; wd.dir = 1; }
    const i = Math.floor(wd.t), f = wd.t - i;
    const a = wd.route[i], b = wd.route[Math.min(i + 1, wd.route.length - 1)];
    const nx = a.x + (b.x - a.x) * f + 0.5, ny = a.y + (b.y - a.y) * f + 0.5;
    if (Math.hypot(nx - wd.x, ny - wd.y) > 0.001) wd.angle = Math.atan2(ny - wd.y, nx - wd.x);
    wd.x = nx; wd.y = ny;
    // Vision cone: range 4.2, half-angle 0.62 rad, walls block.
    const d = Math.hypot(S.px - wd.x, S.py - wd.y);
    let seen = false;
    if (d < 4.2) {
      let da = Math.atan2(S.py - wd.y, S.px - wd.x) - wd.angle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      seen = Math.abs(da) < 0.62 && lineOfSight(m.wall, m.w, m.h, wd.x, wd.y, S.px, S.py);
    }
    wd.alert = Math.max(0, Math.min(1, wd.alert + (seen ? dt * 1.6 : -dt * 0.8)));
    if (wd.alert >= 1 || d < 0.45) caught();
  }
}
function caught() {
  S.caught++; S.shake = 0.35; S.flash = 0.5;
  beep(140, 0.35, 'sawtooth', 0.07);
  S.px = S.maze.start.x + 0.5; S.py = S.maze.start.y + 0.5;
  S.thread.push({ x: S.px, y: S.py });
  for (const wd of S.maze.wardens) wd.alert = 0;
  say('Caught! Back to the gate. The thread remembers the way.');
  status.textContent = 'Caught by a warden. Back to the start.';
}
function update(dt) {
  if (S.mode !== 'play') return;
  S.time += dt;
  S.msgT = Math.max(0, S.msgT - dt);
  S.flareT = Math.max(0, S.flareT - dt);
  S.shake = Math.max(0, S.shake - dt);
  S.flash = Math.max(0, S.flash - dt);
  movePlayer(dt);
  updateWardens(dt);
  const m = S.maze;
  for (const g of m.gems) {
    if (!g.taken && Math.hypot(S.px - g.x - 0.5, S.py - g.y - 0.5) < 0.55) {
      g.taken = true; S.gemsGot++;
      beep(880 + S.gemsGot * 60, 0.18, 'triangle', 0.06);
      say('Gem ' + S.gemsGot + ' / ' + m.gems.length + ' — the thread hums.');
    }
  }
  if (Math.hypot(S.px - m.exit.x - 0.5, S.py - m.exit.y - 0.5) < 0.6) finishAct();
}
function finishAct() {
  const m = S.maze;
  const ratio = S.time / m.par;
  const medal = ratio <= 1 ? 'GOLD' : ratio <= 1.45 ? 'SILVER' : ratio <= 2.1 ? 'BRONZE' : 'CLEAR';
  S.medals[S.actIndex] = medal;
  const key = 'act' + S.actIndex;
  if (!S.best[key] || S.time < S.best[key]) {
    S.best[key] = S.time;
    try { localStorage.setItem('threadlight-best', JSON.stringify(S.best)); } catch { /* private mode */ }
  }
  S.campaignTime += S.time; S.campaignGems += S.gemsGot;
  S.finished = { medal, time: S.time, par: m.par, gems: S.gemsGot, total: m.gems.length, caught: S.caught, steps: Math.round(S.steps) };
  S.mode = 'end';
  beep(660, 0.25, 'triangle', 0.07); setTimeout(() => beep(990, 0.4, 'triangle', 0.07), 160);
  status.textContent = 'Act clear. ' + medal + ' medal, time ' + fmt(S.time) + '.';
}

// ---------- drawing ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color, align = 'left', weight = 700) {
  ctx.font = weight + ' ' + size + 'px Georgia, "Times New Roman", serif';
  ctx.textAlign = align; ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
const VIEW = { x: 24, y: 86, w: 880, h: 610 };
function tileSize() { return Math.min(VIEW.w / S.maze.w, VIEW.h / S.maze.h); }
function toPx(x, y) {
  const t = tileSize(), m = S.maze;
  const gx = VIEW.x + (VIEW.w - t * m.w) / 2, gy = VIEW.y + (VIEW.h - t * m.h) / 2;
  return [gx + x * t, gy + y * t, t];
}
function drawMaze() {
  const m = S.maze, act = m.act, t = tileSize();
  const [gx, gy] = toPx(0, 0);
  // Floor with checker + explored tint.
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (m.wall[y * m.w + x]) continue;
    ctx.fillStyle = (x + y) % 2 ? act.floor : act.floorAlt;
    ctx.fillRect(gx + x * t, gy + y * t, t + 1, t + 1);
  }
  // Thread trail: the golden line of everywhere you have run.
  if (S.thread.length > 1) {
    ctx.strokeStyle = 'rgba(255,205,92,0.55)'; ctx.lineWidth = Math.max(2, t * 0.12);
    ctx.lineJoin = 'round'; ctx.beginPath();
    S.thread.forEach((p, i) => { const [px, py] = toPx(p.x, p.y); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.stroke();
  }
  for (const mk of S.marks) {
    const [px, py] = toPx(mk.x, mk.y);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px - 5, py - 5); ctx.lineTo(px + 5, py + 5);
    ctx.moveTo(px + 5, py - 5); ctx.lineTo(px - 5, py + 5); ctx.stroke();
  }
  // Exit beacon: light pillar + ring, visible across the maze.
  const [ex, ey] = toPx(m.exit.x + 0.5, m.exit.y + 0.5);
  const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 280);
  const grad = ctx.createRadialGradient(ex, ey, 2, ex, ey, t * 2.6 * pulse);
  grad.addColorStop(0, 'rgba(255,240,170,0.95)'); grad.addColorStop(0.35, 'rgba(255,205,92,0.45)');
  grad.addColorStop(1, 'rgba(255,205,92,0)');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(ex, ey, t * 2.6 * pulse, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff7d6'; ctx.beginPath(); ctx.arc(ex, ey, t * 0.30, 0, 7); ctx.fill();
  ctx.strokeStyle = act.accent; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(ex, ey, t * 0.48 * pulse, 0, 7); ctx.stroke();
  text('EXIT', ex, ey - t * 0.75, Math.max(11, t * 0.5), '#fff3b0', 'center');
  // Gems.
  for (const g of m.gems) {
    if (g.taken) continue;
    const [px, py] = toPx(g.x + 0.5, g.y + 0.5), r = t * 0.26;
    ctx.fillStyle = act.glow;
    ctx.beginPath(); ctx.moveTo(px, py - r); ctx.lineTo(px + r * 0.7, py); ctx.lineTo(px, py + r); ctx.lineTo(px - r * 0.7, py);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(px - r * 0.2, py - r * 0.25, r * 0.22, 0, 7); ctx.fill();
  }
  // Warden vision cones under the walls, then wardens.
  for (const wd of m.wardens) {
    const [px, py] = toPx(wd.x, wd.y);
    ctx.fillStyle = wd.alert > 0.05 ? 'rgba(255,70,50,' + (0.16 + wd.alert * 0.3) + ')' : 'rgba(255,190,80,0.15)';
    ctx.beginPath(); ctx.moveTo(px, py);
    ctx.arc(px, py, t * 4.2, wd.angle - 0.62, wd.angle + 0.62); ctx.closePath(); ctx.fill();
  }
  // Walls as extruded blocks: side shade, then lit top face.
  const lift = t * 0.34;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (!m.wall[y * m.w + x]) continue;
    const px = gx + x * t, py = gy + y * t;
    ctx.fillStyle = act.wall;
    ctx.fillRect(px, py - lift, t + 1, t + lift);
    ctx.fillStyle = act.wallTop;
    ctx.fillRect(px, py - lift, t + 1, t * 0.82);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(px, py - lift, t + 1, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(px, py + t - 3, t + 1, 3);
  }
  // Wardens: hooded figures with a lantern eye.
  for (const wd of m.wardens) {
    const [px, py] = toPx(wd.x, wd.y), r = t * 0.42;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(px, py + r * 0.75, r * 0.9, r * 0.35, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#1b1f2e';
    ctx.beginPath(); ctx.moveTo(px - r, py + r); ctx.quadraticCurveTo(px - r, py - r * 1.25, px, py - r * 1.35);
    ctx.quadraticCurveTo(px + r, py - r * 1.25, px + r, py + r); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = wd.alert > 0.05 ? '#ff5040' : act.glow; ctx.lineWidth = 2; ctx.stroke();
    const exx = px + Math.cos(wd.angle) * r * 0.45, eyy = py - r * 0.55 + Math.sin(wd.angle) * r * 0.3;
    ctx.fillStyle = wd.alert > 0.05 ? '#ff5040' : '#ffd98a';
    ctx.beginPath(); ctx.arc(exx, eyy, r * 0.24, 0, 7); ctx.fill();
    if (wd.alert > 0.03) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(px - r, py - r * 1.9, r * 2, 5);
      ctx.fillStyle = '#ff5040'; ctx.fillRect(px - r, py - r * 1.9, r * 2 * wd.alert, 5);
      text('!', px, py - r * 2.0, 16, '#ff5040', 'center');
    }
  }
  // Player: lantern keeper with glow, scarf trailing the thread.
  const [px, py] = toPx(S.px, S.py), r = t * 0.40;
  const lg = ctx.createRadialGradient(px, py, 2, px, py, t * 3.4);
  lg.addColorStop(0, 'rgba(255,220,140,0.5)'); lg.addColorStop(1, 'rgba(255,220,140,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(px, py, t * 3.4, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(px, py + r * 0.8, r * 0.9, r * 0.35, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath(); ctx.moveTo(px - r, py + r); ctx.quadraticCurveTo(px - r * 0.9, py - r * 1.2, px, py - r * 1.3);
  ctx.quadraticCurveTo(px + r * 0.9, py - r * 1.2, px + r, py + r); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe9b8';
  ctx.beginPath(); ctx.arc(px + Math.cos(S.angle) * r * 0.25, py - r * 0.62, r * 0.52, 0, 7); ctx.fill();
  ctx.fillStyle = '#20304a';
  ctx.beginPath(); ctx.arc(px + Math.cos(S.angle) * r * 0.45, py - r * 0.62, r * 0.13, 0, 7); ctx.fill();
  const lx = px + Math.cos(S.angle) * r * 1.25, ly = py + Math.sin(S.angle) * r * 0.8;
  ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(lx, ly, r * 0.34, 0, 7); ctx.fill();
  ctx.strokeStyle = '#8a6a20'; ctx.lineWidth = 2; ctx.stroke();
  // Fog of war over unexplored cells (explored stays readable).
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (S.explored[y * m.w + x]) continue;
    const d = Math.hypot(x + 0.5 - S.px, y + 0.5 - S.py);
    if (d < 2.2) continue;
    ctx.fillStyle = act.fog;
    ctx.fillRect(gx + x * t, gy + y * t - lift, t + 1, t + lift + 1);
  }
  if (S.flareT > 0) {
    ctx.fillStyle = 'rgba(255,250,220,' + Math.min(0.55, S.flareT) + ')';
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
  }
}
function drawPanel() {
  const m = S.maze, act = m.act;
  const x = 928, y = 86, w = 328, h = 610;
  ctx.fillStyle = 'rgba(13,17,30,0.92)'; rr(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = act.glow; ctx.lineWidth = 1.5; rr(x, y, w, h, 14); ctx.stroke();
  text('MAP — fills as you run', x + 18, y + 34, 17, act.accent);
  // Minimap: only explored cells, thread, gems seen, exit, you.
  const mw = w - 36, mh = 300, t = Math.min(mw / m.w, mh / m.h);
  const mx = x + 18 + (mw - t * m.w) / 2, my = y + 48;
  ctx.fillStyle = '#0a0e1a'; ctx.fillRect(mx - 4, my - 4, t * m.w + 8, t * m.h + 8);
  let exploredCount = 0;
  for (let cy = 0; cy < m.h; cy++) for (let cx = 0; cx < m.w; cx++) {
    if (!S.explored[cy * m.w + cx]) continue;
    exploredCount++;
    ctx.fillStyle = m.wall[cy * m.w + cx] ? act.wallTop : '#3d4a63';
    ctx.fillRect(mx + cx * t, my + cy * t, t + 0.5, t + 0.5);
  }
  ctx.strokeStyle = 'rgba(255,205,92,0.9)'; ctx.lineWidth = 2; ctx.beginPath();
  S.thread.forEach((p, i) => { const px = mx + p.x * t, py = my + p.y * t; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
  ctx.stroke();
  for (const g of m.gems) if (!g.taken && S.explored[g.y * m.w + g.x]) {
    ctx.fillStyle = act.glow; ctx.beginPath(); ctx.arc(mx + (g.x + 0.5) * t, my + (g.y + 0.5) * t, 3.5, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(mx + (m.exit.x + 0.5) * t, my + (m.exit.y + 0.5) * t, 5, 0, 7); ctx.fill();
  text('EXIT', mx + (m.exit.x + 0.5) * t, my + (m.exit.y + 0.5) * t - 9, 11, '#fff3b0', 'center');
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath(); ctx.arc(mx + S.px * t, my + S.py * t, 5, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  const pct = Math.round(100 * exploredCount / (m.w * m.h));
  let ly = my + t * m.h + 34;
  text('Explored ' + pct + '%   ·   seed ' + m.seed, x + 18, ly, 16, '#c9d4ea'); ly += 34;
  text('Time  ' + fmt(S.time) + '    Par  ' + fmt(m.par), x + 18, ly, 21, '#fff'); ly += 32;
  const pace = S.time <= m.par ? 'on gold pace' : S.time <= m.par * 1.45 ? 'on silver pace' : 'bronze pace — sprint the straights';
  text(pace, x + 18, ly, 15, act.accent); ly += 36;
  text('Gems  ' + S.gemsGot + ' / ' + m.gems.length + '      Caught  ' + S.caught, x + 18, ly, 18, '#e8eefc'); ly += 30;
  text('Steps  ' + Math.round(S.steps) + '      Flares  ' + '✦'.repeat(S.flares) + '·'.repeat(3 - S.flares), x + 18, ly, 18, '#e8eefc'); ly += 34;
  text('Stamina', x + 18, ly, 15, '#c9d4ea');
  ctx.fillStyle = '#26314a'; rr(x + 104, ly - 13, 190, 13, 6); ctx.fill();
  ctx.fillStyle = S.stamina > 0.25 ? '#8fe388' : '#ff9a5c';
  if (S.stamina > 0.01) { rr(x + 104, ly - 13, 190 * S.stamina, 13, 6); ctx.fill(); }
  ly += 40;
  text('WASD move · Shift sprint', x + 18, ly, 15, '#93a4c4'); ly += 24;
  text('Space flare · C chalk · click = path', x + 18, ly, 15, '#93a4c4'); ly += 24;
  text('Wardens walk fixed routes — learn them.', x + 18, ly, 15, '#93a4c4');
}
function drawHUD() {
  const act = ACTS[S.actIndex];
  ctx.fillStyle = 'rgba(10,14,26,0.94)'; ctx.fillRect(0, 0, W, 72);
  text('THREADLIGHT', 24, 34, 27, '#ffd98a');
  text(act.name + '  ·  ' + S.maze.wardens.length + ' wardens  ·  ' + S.maze.gems.length + ' gems', 24, 60, 16, '#c9d4ea');
  text(fmt(S.time), 640, 42, 34, '#fff', 'center');
  text('par ' + fmt(S.maze.par), 640, 64, 15, act.accent, 'center');
  text('◆ ' + S.gemsGot + '/' + S.maze.gems.length, 1248, 42, 24, act.glow, 'right');
  if (S.msgT > 0) {
    ctx.fillStyle = 'rgba(10,14,26,0.85)';
    ctx.font = '700 19px Georgia, "Times New Roman", serif';
    const wdt = ctx.measureText(S.msg).width;
    rr(640 - wdt / 2 - 90, 648, wdt + 180, 40, 20); ctx.fill();
    text(S.msg, 640, 675, 19, '#ffe9b8', 'center');
  }
}
function drawTitle() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0d1226'); g.addColorStop(0.6, '#131a33'); g.addColorStop(1, '#0a0e1a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Decorative maze skyline behind the title.
  if (!S.maze) { S.maze = generate(ACTS[0], baseSeed * 1000); S.explored = new Uint8Array(S.maze.w * S.maze.h).fill(1); S.thread = S.maze.solution.map(p => ({ x: p.x + 0.5, y: p.y + 0.5 })); S.px = 10.5; S.py = 7.5; }
  ctx.save(); ctx.globalAlpha = 0.5; drawMaze(); ctx.restore();
  ctx.fillStyle = 'rgba(8,11,22,0.55)'; ctx.fillRect(0, 0, W, H);
  text('THREADLIGHT', 640, 128, 84, '#ffd98a', 'center');
  text('five lantern mazes · wardens you can learn · a map that fills as you run', 640, 168, 21, '#e8eefc', 'center', 400);
  text('Carry the light. Leave a thread. Beat par. Keep the gems.', 640, 200, 18, '#93a4c4', 'center', 400);
  ACTS.forEach((act, i) => {
    const x = 90 + i * 228, y = 250, w = 204, h = 210;
    ctx.fillStyle = 'rgba(16,21,38,0.94)'; rr(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = act.glow; ctx.lineWidth = i === S.actIndex ? 3 : 1.2; rr(x, y, w, h, 14); ctx.stroke();
    ctx.fillStyle = act.wallTop; rr(x + 14, y + 14, w - 28, 74, 8); ctx.fill();
    // Mini maze glyph per act.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3; ctx.beginPath();
    let px = x + 26, py = y + 74;
    ctx.moveTo(px, py);
    const turns = [[34, 0], [0, -30], [40, 0], [0, 22], [44, 0], [0, -38], [36, 0]];
    for (const [dx, dy] of turns) { px += dx * (0.8 + i * 0.12); py += dy; ctx.lineTo(px, py); }
    ctx.stroke();
    ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(px, py, 6, 0, 7); ctx.fill();
    text(act.name, x + w / 2, y + 122, 17, '#fff', 'center');
    text(act.w + '×' + act.h + ' · ' + act.wardens + ' wardens', x + w / 2, y + 148, 15, '#c9d4ea', 'center', 400);
    text(act.gems + ' gems · par from solver', x + w / 2, y + 172, 15, '#c9d4ea', 'center', 400);
    const best = S.best['act' + i];
    text(S.medals[i] ? S.medals[i] + (best ? ' · ' + fmt(best) : '') : (best ? 'best ' + fmt(best) : 'press ' + (i + 1)), x + w / 2, y + 196, 15, act.accent, 'center');
  });
  text('Enter — begin Act I      1–5 — choose act      WASD move · Shift sprint · Space flare', 640, 530, 20, '#ffe9b8', 'center');
  text('Wardens walk fixed patrols with vision cones. Flares blind them. Caught = back to the gate, thread intact.', 640, 566, 16, '#93a4c4', 'center', 400);
  text('Endless seed mode after Act V · every maze solver-verified solvable · par from the true shortest path', 640, 596, 16, '#93a4c4', 'center', 400);
}
function drawEnd() {
  drawMaze(); drawPanel(); drawHUD();
  ctx.fillStyle = 'rgba(8,11,22,0.72)'; ctx.fillRect(0, 0, W, H);
  const f = S.finished, act = ACTS[S.actIndex];
  ctx.fillStyle = 'rgba(16,21,38,0.97)'; rr(340, 120, 600, 470, 18); ctx.fill();
  ctx.strokeStyle = act.glow; ctx.lineWidth = 2; rr(340, 120, 600, 470, 18); ctx.stroke();
  text(act.name + ' — CLEAR', 640, 185, 34, '#fff', 'center');
  const medalColor = f.medal === 'GOLD' ? '#ffd94d' : f.medal === 'SILVER' ? '#dfe6f2' : f.medal === 'BRONZE' ? '#e09a5c' : '#8fe388';
  ctx.fillStyle = medalColor; ctx.beginPath(); ctx.arc(640, 262, 44, 0, 7); ctx.fill();
  ctx.fillStyle = '#1a2033'; ctx.beginPath(); ctx.arc(640, 262, 35, 0, 7); ctx.fill();
  text('◆', 640, 276, 40, medalColor, 'center');
  text(f.medal + ' MEDAL', 640, 345, 30, medalColor, 'center');
  const rows = [
    ['Time', fmt(f.time) + '   (par ' + fmt(f.par) + ')'],
    ['Gems', f.gems + ' / ' + f.total],
    ['Steps', String(f.steps)],
    ['Caught', String(f.caught) + '×'],
    ['Campaign', fmt(S.campaignTime) + ' · ' + S.campaignGems + ' gems'],
  ];
  rows.forEach(([k, v], i) => {
    text(k, 470, 395 + i * 36, 19, '#93a4c4');
    text(v, 810, 395 + i * 36, 19, '#fff', 'right');
  });
  text(S.actIndex < 4 ? 'Enter — next act      R — replay for gold' : 'Enter — endless seed run      R — replay Act V', 640, 565, 18, '#ffe9b8', 'center');
}
function draw() {
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
  ctx.fillStyle = '#0a0e1a'; ctx.fillRect(-ox / scale, -oy / scale, canvas.width / scale, canvas.height / scale);
  if (S.shake > 0) ctx.translate((Math.random() - 0.5) * 14 * S.shake, (Math.random() - 0.5) * 14 * S.shake);
  if (S.mode === 'title') drawTitle();
  else if (S.mode === 'end') drawEnd();
  else { drawMaze(); drawPanel(); drawHUD(); }
  if (S.flash > 0) { ctx.fillStyle = 'rgba(255,60,40,' + S.flash * 0.5 + ')'; ctx.fillRect(0, 0, W, H); }
}

// ---------- input ----------
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  S.keys.add(k);
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k >= '1' && k <= '5' && S.mode === 'title') { S.actIndex = +k - 1; startAct(S.actIndex); }
  else if (k === 'enter') {
    if (S.mode === 'title') startAct(S.actIndex);
    else if (S.mode === 'end') startAct(S.actIndex < 4 ? S.actIndex + 1 : 4, S.actIndex >= 4 ? baseSeed + 100 + ((Math.random() * 900) | 0) : undefined);
  } else if (k === 'r' && S.mode !== 'title') startAct(S.actIndex);
  else if (k === 'm') { S.muted = !S.muted; say(S.muted ? 'Muted.' : 'Sound on.'); }
  else if (k === 'c' && S.mode === 'play') { S.marks.push({ x: S.px, y: S.py }); beep(520, 0.08, 'triangle', 0.04); }
  else if (k === ' ' && S.mode === 'play' && S.flares > 0) {
    S.flares--; S.flareT = 2.2;
    for (const wd of S.maze.wardens) wd.alert = 0;
    beep(1240, 0.3, 'triangle', 0.07);
    say('Flare! Wardens blinded — run.');
  }
});
addEventListener('keyup', e => S.keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', e => {
  const x = (e.clientX * devicePixelRatio - ox) / scale;
  const y = (e.clientY * devicePixelRatio - oy) / scale;
  if (S.mode === 'title') {
    ACTS.forEach((act, i) => {
      const cx = 90 + i * 228;
      if (x >= cx && x <= cx + 204 && y >= 250 && y <= 460) { S.actIndex = i; startAct(i); }
    });
    return;
  }
  if (S.mode !== 'play') return;
  const t = tileSize(), [gx, gy] = toPx(0, 0);
  const cx = Math.floor((x - gx) / t), cy = Math.floor((y - gy) / t);
  const m = S.maze;
  if (cx >= 0 && cy >= 0 && cx < m.w && cy < m.h && !m.wall[cy * m.w + cx]) {
    S.clickPath = pathTo(m.wall, m.w, m.h, { x: Math.floor(S.px), y: Math.floor(S.py) }, { x: cx, y: cy }).slice(1);
  }
});

// ---------- staged screenshots (real frames, deterministic) ----------
function stageShot() {
  if (shot === 'start') { S.mode = 'title'; return; }
  startAct(shot === 'end' ? 2 : 1, baseSeed);
  const m = S.maze;
  // Walk the true solution partway: explored map, thread and gems are real.
  const upto = shot === 'end' ? m.solution.length - 1 : Math.floor(m.solution.length * 0.62);
  for (let i = 0; i <= upto; i++) {
    S.px = m.solution[i].x + 0.5; S.py = m.solution[i].y + 0.5;
    S.thread.push({ x: S.px, y: S.py });
    reveal();
  }
  S.time = m.par * (shot === 'end' ? 0.94 : 0.58);
  S.steps = upto * 1.15;
  for (const g of m.gems) if (Math.hypot(g.x - S.px, g.y - S.py) < 7 && S.gemsGot < 4) { g.taken = true; S.gemsGot++; }
  m.wardens.forEach((wd, i) => {
    wd.t = (i + 1) * 3.7 % (wd.route.length - 1);
    const a = wd.route[Math.floor(wd.t)], b = wd.route[Math.floor(wd.t) + 1] || a;
    wd.x = a.x + 0.5; wd.y = a.y + 0.5;
    wd.angle = Math.atan2(b.y - a.y, b.x - a.x);
    if (i === 0) wd.alert = 0.45;
  });
  S.marks = [{ x: m.solution[4].x + 0.5, y: m.solution[4].y + 0.5 }];
  if (shot === 'end') { S.caught = 1; finishAct(); }
  else say('Warden ahead — its route never changes. Time your crossing.');
}
if (shot) stageShot();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
