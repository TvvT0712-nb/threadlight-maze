// Solver-verification tests: every act, many seeds, must be solvable with
// reachable gems and warden routes. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTS, generate, bfs } from '../game/src/maze.js';

test('all five acts generate solvable mazes with honest par', () => {
  for (let i = 0; i < ACTS.length; i++) {
    const z = generate(ACTS[i], 7000 + i * 131);
    assert.ok(z.solution.length > 20, ACTS[i].name + ' solution too short');
    assert.equal(z.gems.length, ACTS[i].gems);
    assert.equal(z.wardens.length, ACTS[i].wardens);
    assert.ok(z.par > 8 && z.par < 60);
    const dist = bfs(z.wall, z.w, z.h, z.start);
    for (const g of z.gems) assert.ok(dist[g.y * z.w + g.x] > 0, 'gem unreachable');
    for (const w of z.wardens) assert.ok(w.route.length >= 6, 'patrol too short');
  }
});

test('fifty seeds across acts all verify', () => {
  for (let s = 0; s < 50; s++) {
    const z = generate(ACTS[s % 5], s * 37 + 1);
    assert.ok(z.solution.length > 5);
  }
});
