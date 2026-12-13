# Chrono Labyrinth

[![Make the best maze game](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![Rank](https://make.fun/badge/best-maze-game-20261212-1200/kontentok413-pixel/maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200#leaderboard)
[![Reward](https://make.fun/badge/best-maze-game-20261212-1200/kontentok413-pixel/maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200#leaderboard)

**Chrono Labyrinth** is an original offline-first 2D tactical maze explorer built with pure HTML5 Canvas, ES modules, and procedural WebAudio synthesis — zero external assets, zero build step, and zero network requests.

Compete in the [Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200) bounty on [make.fun](https://make.fun/bounty/best-maze-game-20261212-1200) (referral code: `x941ctam`).

## How to Play

Navigate escalating procedural vaults before the floor countdown runs out:

1. **Explore & Map**: Your lantern illuminates corridors via line-of-sight and fills the live **Sector Minimap** cell by cell.
2. **Collect Key Seals**: Gather every cyan Key Seal on the floor to unlock the emerald **Exit Portal** (your compass ring points toward the next objective).
3. **Use Tools Tactically**:
   - **Phase Dash (`Space` / `Shift`)**: Leap 2 tiles forward or phase straight through a 1-tile stone wall to bypass patrolling Sentinels or open shortcuts.
   - **Sonar Pulse (`Q`)**: Reveal distant unseen corridors, keys, and patrolling Sentinels for 4 seconds.
   - **Breadcrumb Beacon (`E`)**: Mark explored intersections so you never backtrack blindly into dead ends.
4. **Adapt to Escalating Hazards**: Later floors introduce patrolling **Sentinels** (lose 1 heart & 5 seconds on contact), **Laser Gates & Switches**, **Crumbling Floor Tiles**, and **Linked Warp Pads**.
5. **Beat Par & Maximize Score**: Collect Amber Shards to build score combos, grab Chrono Hourglasses (`+8s`), explore thoroughly, and reach the Exit Portal under Par time.

## Controls

| Action | Keyboard | Mouse |
| :--- | :--- | :--- |
| **Move / Navigate** | `W` `A` `S` `D` or `Arrow Keys` | Click any tile on the maze to auto-path |
| **Phase Dash** | `Space` or `Shift` | Click `[SPACE] PHASE DASH` in HUD |
| **Sonar Pulse** | `Q` | Click `[Q] SONAR PULSE` in HUD |
| **Drop Beacon** | `E` | Click `[E] DROP BEACON` in HUD |
| **Pause / Resume** | `P` or `Esc` | Click `[P] PAUSE` in HUD |
| **Restart Run** | `R` | Click `[R] RESET` in HUD |
| **Mute / Unmute Audio** | `M` | Click `[M] SFX` in HUD |
| **Start / Next Floor** | `Enter` | Click overlay button |

## Run Locally

Requires **Node.js 22.18+** and a desktop browser such as Chrome:

```bash
node serve.ts
```

Then open [http://localhost:8080](http://localhost:8080) to play.

To build the submission output tree and `dossier.json` locally:

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

*(Note: remove `out/` before committing or rely on a clean working tree if packaging.)*

## License

MIT — see [LICENSE](./LICENSE).
