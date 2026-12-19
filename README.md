# mf-flight-game-20261219

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/z1ef/mf-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/z1ef/mf-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**THERMAL SLALOM — ride rising air, thread 12 rings, outrun the rival glider.**

A glider has no engine: thermals are the only way up. Dive to buy speed, climb to spend it, ride the golden columns of rising air to refill altitude and boost, thread the rings in order, and beat the red rival glider flying the same line. 12 rings, 8 thermals, 7 seeded gust fronts, 3 missions: **Ring Race** (12 rings against the rival), **Thermal Hunt** (gain 1,200 ft inside thermals against a 3:00 clock), and **Runway Return** (6 rings, then land slow, aligned and gentle — airbrakes on final).

Controls: arrow keys / WASD bank and pitch, Space boosts (recharges inside thermals), hold B for airbrakes, hold the mouse to steer toward the pointer, P pauses. The flight model trades altitude against speed through a real glider polar, stalls below 29 kt, and judges landings by sink rate, speed and centreline offset. Every course is seeded, so a given seed always builds the same valley, the same gusts and the same rival.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — or hand the entry in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=3p1xdg1h&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
