// Threadlight maze core: seeded generation with a connectivity proof,
// shortest-path solver for par times, warden patrol routes, line of sight.
//
// Every act is generated, then verified: a BFS from the start must reach
// the exit, every gem and every warden waypoint, or the seed is rejected
// and the next seed is tried. The par time comes from the solver's true
// shortest path, so medals are honest.

export function rng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ACTS = [
  { name: 'I · Ember Court', w: 21, h: 15, wardens: 2, gems: 6, braid: 0.10,
    wall: '#7a3b2e', wallTop: '#c46a48', floor: '#171013', floorAlt: '#1e1518',
    glow: '#ffb35c', accent: '#ffd98a', fog: 'rgba(16,8,10,0.42)' },
  { name: 'II · Drowned Archive', w: 25, h: 17, wardens: 3, gems: 8, braid: 0.12,
    wall: '#274b5c', wallTop: '#4d8aa6', floor: '#0a161d', floorAlt: '#0f1e27',
    glow: '#7fe3ff', accent: '#b8f2ff', fog: 'rgba(4,12,18,0.42)' },
  { name: 'III · Moss Observatory', w: 27, h: 19, wardens: 4, gems: 9, braid: 0.14,
    wall: '#33512f', wallTop: '#639655', floor: '#0d1710', floorAlt: '#122016',
    glow: '#b6ff8a', accent: '#e2ffb8', fog: 'rgba(6,14,8,0.42)' },
  { name: 'IV · Violet Foundry', w: 31, h: 21, wardens: 5, gems: 11, braid: 0.15,
    wall: '#4a2c63', wallTop: '#8758b3', floor: '#130d1c', floorAlt: '#191126',
    glow: '#d9a5ff', accent: '#f0d2ff', fog: 'rgba(12,6,20,0.42)' },
  { name: 'V · The Sunken Crown', w: 35, h: 23, wardens: 6, gems: 13, braid: 0.16,
    wall: '#6b5a26', wallTop: '#bfa34d', floor: '#17140b', floorAlt: '#1f1a0f',
    glow: '#ffe27a', accent: '#fff3b0', fog: 'rgba(16,13,4,0.42)' },
];

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function generate(act, seed) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const rand = rng(seed + attempt * 7919);
    const { w, h } = act;
    const wall = new Uint8Array(w * h).fill(1);
    const idx = (x, y) => y * w + x;
    // Recursive-backtracker carve on odd cells.
    const stack = [[1, 1]];
    wall[idx(1, 1)] = 0;
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const opts = [];
      for (const [dx, dy] of DIRS) {
        const nx = x + dx * 2, ny = y + dy * 2;
        if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && wall[idx(nx, ny)]) opts.push([nx, ny, dx, dy]);
      }
      if (!opts.length) { stack.pop(); continue; }
      const [nx, ny, dx, dy] = opts[(rand() * opts.length) | 0];
      wall[idx(x + dx, y + dy)] = 0;
      wall[idx(nx, ny)] = 0;
      stack.push([nx, ny]);
    }
    // Braid: knock extra walls so routes have choices, not one corridor.
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (!wall[idx(x, y)]) continue;
      const horiz = !wall[idx(x - 1, y)] && !wall[idx(x + 1, y)] && wall[idx(x, y - 1)] && wall[idx(x, y + 1)];
      const vert = !wall[idx(x, y - 1)] && !wall[idx(x, y + 1)] && wall[idx(x - 1, y)] && wall[idx(x + 1, y)];
      if ((horiz || vert) && rand() < act.braid) wall[idx(x, y)] = 0;
    }
    const start = { x: 1, y: 1 };
    const exit = { x: w - 2, y: h - 2 };
    wall[idx(exit.x, exit.y)] = 0;
    const dist = bfs(wall, w, h, start);
    if (dist[idx(exit.x, exit.y)] < 0) continue;
    // Gems on far dead-ends and side branches: worth detouring for.
    const cells = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (wall[idx(x, y)] || dist[idx(x, y)] < 8) continue;
      let open = 0;
      for (const [dx, dy] of DIRS) if (!wall[idx(x + dx, y + dy)]) open++;
      cells.push({ x, y, d: dist[idx(x, y)], dead: open === 1 });
    }
    cells.sort((a, b) => (b.dead - a.dead) || (b.d - a.d));
    const gems = [];
    for (const c of cells) {
      if (gems.length >= act.gems) break;
      if (gems.some(g => Math.abs(g.x - c.x) + Math.abs(g.y - c.y) < 5)) continue;
      gems.push({ x: c.x, y: c.y, taken: false });
    }
    if (gems.length < act.gems) continue;
    // Warden patrols: two far-apart waypoints each, route = BFS path,
    // ping-ponged forever. Routes are learnable because they never change.
    const wardens = [];
    const far = cells.filter(c => c.d > dist[idx(exit.x, exit.y)] * 0.35);
    for (let i = 0; i < act.wardens && far.length > 4; i++) {
      const a = far[(rand() * far.length) | 0];
      let b = far[(rand() * far.length) | 0];
      for (let k = 0; k < 20 && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 10; k++) b = far[(rand() * far.length) | 0];
      const route = pathTo(wall, w, h, a, b);
      if (route.length < 6) continue;
      wardens.push({ route, t: rand() * route.length, speed: 1.55 + i * 0.14, dir: 1, x: a.x, y: a.y, angle: 0, alert: 0 });
    }
    if (wardens.length < act.wardens) continue;
    const solution = pathTo(wall, w, h, start, exit);
    return { act, seed: seed + attempt * 7919, w, h, wall, start, exit, gems, wardens,
             solution, par: solution.length / 2.55, dist };
  }
  throw new Error('no solvable maze found');
}

export function bfs(wall, w, h, from) {
  const dist = new Int32Array(w * h).fill(-1);
  const q = [from.y * w + from.x];
  dist[q[0]] = 0;
  for (let head = 0; head < q.length; head++) {
    const cur = q[head], x = cur % w, y = (cur / w) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (wall[ni] || dist[ni] >= 0) continue;
      dist[ni] = dist[cur] + 1;
      q.push(ni);
    }
  }
  return dist;
}

export function pathTo(wall, w, h, from, to) {
  const prev = new Int32Array(w * h).fill(-2);
  const q = [from.y * w + from.x];
  prev[q[0]] = -1;
  const goal = to.y * w + to.x;
  for (let head = 0; head < q.length && prev[goal] === -2; head++) {
    const cur = q[head], x = cur % w, y = (cur / w) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (wall[ni] || prev[ni] !== -2) continue;
      prev[ni] = cur;
      q.push(ni);
    }
  }
  if (prev[goal] === -2) return [];
  const path = [];
  for (let cur = goal; cur !== -1; cur = prev[cur]) path.push({ x: cur % w, y: (cur / w) | 0 });
  return path.reverse();
}

// Grid line of sight: sample along the segment, walls block.
export function lineOfSight(wall, w, h, x0, y0, x1, y1) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.floor(x0 + (x1 - x0) * t), y = Math.floor(y0 + (y1 - y0) * t);
    if (x < 0 || y < 0 || x >= w || y >= h || wall[y * w + x]) return false;
  }
  return true;
}
