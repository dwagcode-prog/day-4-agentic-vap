# Chroma Snake (`naagin-1`)

A TypeScript + HTML5 Canvas Snake web app built with Vite. The snake starts with a fresh color palette every game and shifts colors on every score increment.

## Features

- **Dynamic Snake Colors**: Rotates base hues across each new game (`Game #1`, `Game #2`, ...) and shifts hue (`+37°`) with every point scored, synced with the HUD badge and goal progress bar.
- **Configurable Goals**: Target `10`, `20`, `30` points, or `Endless` mode (with the option to continue in Endless mode after reaching a goal).
- **Pause Score Decay**: Pausing deducts `1` point for each full minute paused (clamped at `0`), with a live timer and countdown in the Pause overlay.
- **Difficulty & Wall Modes**: `Relaxed`, `Classic`, and `Fast` speeds (with progressive speed-up) and `Solid` or `Wrap` wall modes.
- **Controls**:
  - `Arrow` keys or `WASD` — Move (with a 2-step turn buffer blocking 180° self-reversals)
  - `Space` or `P` — Pause / Resume
  - `R` — Start a new game (with a new snake color)
  - On-screen D-pad on narrow/touch screens

## Project Structure

```text
snake_game/
├── index.html
├── package.json
├── tsconfig.json
├── src/
│   ├── types.ts      # Shared TypeScript interfaces and types
│   ├── game.ts       # Pure game engine (state, movement, goals, pause decay)
│   ├── colors.ts     # Per-game and per-score dynamic snake palettes
│   ├── renderer.ts   # High-DPI HTML5 Canvas 2D renderer
│   ├── main.ts       # Game loop, controls, HUD sync, localStorage persistence
│   └── styles.css    # Dark-mode layout and styling
└── tests/
    └── game.test.ts  # Unit tests using Node's built-in test runner
```

## Getting Started

```powershell
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start the Vite development server
- `npm run typecheck` — Run strict TypeScript type-checking (`tsc --noEmit`)
- `npm test` — Run unit tests (`node --test tests/game.test.ts`)
- `npm run build` — Type-check and build production assets into `dist/`
- `npm run preview` — Preview the production build locally

## License

Licensed under the [MIT License](LICENSE).
