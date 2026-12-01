# Chroma Snake Arena (`naagin-1`)

A multiplayer TypeScript + HTML5 Canvas Snake arena built with Vite and ready for **one-click import & deployment on Vercel**.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/dwagcode-prog/naagin-1)

## Features

- **Multiplayer & AI Bots**: Play **2P Local** (`WASD` vs `Arrow` keys), **1P + Bots**, or **2P + Bots**.
- **Distinct Dynamic Snake Colors**: Every snake starts with a distinct color slot (`90°` hue separation), shifts color on every score increment (`+37°`), and rotates palettes across every new game.
- **Body Collision & Food Drops**: Snakes die if they collide with another snake's body (or head-on), and every segment of the dead snake's body drops collectible tinted food onto the board.
- **Trees & Directional Humans**:
  - **Trees**: Static obstacles that kill any colliding snake (dropping body food).
  - **Humans**: Neutral walkers with a visible forward vision cone. If a human is **facing** the approaching snake, the snake dies; if the human is **not facing** the snake (approaching from behind or the side), the snake **bites the human** for `+2` bonus points and grows!
- **Configurable Goals & Pause Decay**: Choose `10`, `20`, `30` points, or `Endless`, `Relaxed`/`Classic`/`Fast` speeds, and `Solid`/`Wrap` walls. Pausing deducts `1` point per full minute paused (clamped at `0`).

## Controls

- **Player 1**: `W`, `A`, `S`, `D` (or `Arrow` keys in `1P + Bots` mode)
- **Player 2**: `Arrow` keys (`2P Local` / `2P + Bots`)
- **Pause / Resume**: `Space` or `P`
- **New Game**: `R`

## One-Click Vercel Deployment

[vercel.json](vercel.json) is preconfigured for Vite (`npm run build` → `dist/`). Import `https://github.com/dwagcode-prog/naagin-1` in Vercel and click **Deploy** with zero extra environment variables or build overrides.

## Local Development & Scripts

```powershell
npm install
npm run dev
```

- `npm run dev` — Start the Vite development server
- `npm run typecheck` — Run strict TypeScript type-checking (`tsc --noEmit`)
- `npm test` — Run unit tests (`node --test tests/game.test.ts`)
- `npm run build` — Type-check and build production assets into `dist/`
- `npm run preview` — Preview the production build locally

## License

Licensed under the [MIT License](LICENSE).
