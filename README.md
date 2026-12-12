# threadlight-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/TvvT0712-nb/threadlight-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/TvvT0712-nb/threadlight-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Threadlight** — five lantern mazes (Ember Court, Drowned Archive, Moss
Observatory, Violet Foundry, The Sunken Crown), 21×15 up to 35×23, with
2–6 wardens walking fixed patrol routes behind vision cones you can learn,
6–13 gems on dead-end detours, a golden thread that remembers everywhere
you have run, and a map that fills in as you explore. Every run is timed
and counted (time, par, steps, gems, caught), par comes from the solver's
true shortest path, and every generated maze is BFS-verified solvable —
exit, gems and patrol routes all reachable — before it is served.

## Play

Open `game/index.html` in desktop Chrome (static files, no network), or:

```sh
node serve.ts   # then http://localhost:8080
```

WASD / arrows move · Shift sprint (stamina) · Space flare (blinds wardens,
3 per act) · C chalk mark · click a corridor to pathfind there · 1–5 pick
act · R restart · M mute. Caught by a warden sends you back to the gate
with the thread and map intact. Medals: gold at par, silver at 1.45×par,
bronze at 2.1×par. After Act V, endless seeded runs.

## Layout

- `game/src/maze.js` — seeded generation, connectivity proof, solver,
  patrol routes, line of sight.
- `game/src/main.js` — game loop, rendering, HUD, minimap, input, synth audio.
- `tests/maze.test.mjs` — solver verification across acts and seeds
  (`node --test tests/maze.test.mjs`).
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json`.

Built for the make.fun bounty:
https://make.fun/bounty/best-maze-game-20261212-1200
