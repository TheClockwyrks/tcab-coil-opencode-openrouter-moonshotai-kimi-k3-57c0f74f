# Coil

A neon, grid-locked serpent game for the browser. Thread a snake across a
walled 30x18 grid, eat pellets to grow, and chain quick eats to build a
decaying combo multiplier (up to x5) — the score is shaped by route planning,
not just survival.

Everything runs client-side: no backend, no accounts, no network calls. The
snake's pixel-art sprites (animated biting head, straight body, corner, and
tail) and the audio (eat / combo-up / death cues and a looping music bed) are
produced as committed files under `assets/` and bundled into the build.

## Install

```sh
npm ci
```

## Run in development

```sh
npm run dev
```

Vite prints the local URL (default <http://localhost:5173>).

## Production build

```sh
npm run build
```

Emits the static site to `dist/` with an `index.html` at its root. All asset
and module URLs are page-relative (`base: "./"`), so the directory can be
served as-is from any base path, e.g.:

```sh
npx serve dist        # or any static file server
```

## Controls

- **Steer** — Arrow keys or WASD (one buffered turn per tick, two deep).
- **Menus** — Up/Down (or W/S) to move, Enter or Space to confirm, Esc back.
- **Pause** — Esc or P during play.
- **Mute** — M from anywhere (the HUD shows `SOUND [M]` / `MUTED [M]`).
- **Debug overlay** — backtick (`` ` ``) toggles a read-only live-state panel.

## Scoring

Each pellet is worth `10 x M`. Eating within the 3.5 s combo window raises
`M` by one (max x5); letting the window drain resets `M` to 1. The best score
persists in `localStorage`.

## Debug / automation API

The game exposes `window.__coil` (see `specs/instrumentation.md`): a
deterministic, steppable core with `reset({seed})`, `step(ticks)`,
`snapshot()`, `setAutoStep()`, control ops (`startRound`, `setSnake`,
`setPellet`, `setCombo`, `setScore`), and input injection (`keyDown`, `keyUp`,
`press`).

## Asset production

The committed assets were generated once with the environment's on-PATH tools
(scripts kept for provenance — they are **not** part of the build):

- `tools/gen-sprites.sh` — `draw` / `draw-sheet` → `assets/snake/`
- `tools/gen-audio.sh` — `sfx-synth` / `sfx-sample` / `music` → `assets/audio/`

`npm run build` only bundles the committed files and never invokes those
tools.

## Verification tooling

- `node tools/validate.mjs` — serves `dist/` from a sub-path and drives the
  game in headless Chromium: API surface, movement/turning/collision rules,
  combo scoring, tail rule, board-cleared, menus, pause, mute, determinism.
- `node tools/proof.mjs` — captures the `proof/` artifacts (screenshots and
  the combo clip) from the production build.
