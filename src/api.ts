/**
 * Coil — the window.__coil debugging and automation API
 * (specs/instrumentation.md). Installed once when the game boots; inert
 * during normal play.
 */

import { Game, type Cell, type Dir } from "./sim";

export interface CoilApi {
  version: 1;
  reset(options?: { seed?: number }): void;
  step(ticks: number): void;
  snapshot(): ReturnType<Game["snapshot"]>;
  setAutoStep(enabled: boolean): void;
  startRound(): void;
  setSnake(cells: Cell[], dir: Dir): void;
  setPellet(cell: Cell): void;
  setCombo(multiplier: number, windowSeconds: number): void;
  setScore(points: number): void;
  keyDown(code: string): void;
  keyUp(code: string): void;
  press(code: string): void;
}

export function installApi(game: Game): CoilApi {
  const pressed = new Set<string>();

  const api: CoilApi = {
    version: 1,

    reset(options?: { seed?: number }) {
      game.reset(options?.seed);
    },

    step(ticks: number) {
      if (typeof ticks !== "number" || !Number.isInteger(ticks) || ticks < 0) {
        throw new Error(
          `step(ticks): ticks must be a non-negative whole number, got ${JSON.stringify(ticks)}`,
        );
      }
      game.autoStep = false; // step() switches to manual stepping
      for (let i = 0; i < ticks; i++) {
        if (game.screen !== "playing" || game.ended) break;
        game.tick();
      }
    },

    snapshot() {
      return game.snapshot();
    },

    setAutoStep(enabled: boolean) {
      game.autoStep = !!enabled;
    },

    startRound() {
      game.startRound();
    },

    setSnake(cells: Cell[], dir: Dir) {
      game.setSnake(cells, dir);
    },

    setPellet(cell: Cell) {
      game.setPellet(cell);
    },

    setCombo(multiplier: number, windowSeconds: number) {
      game.setCombo(multiplier, windowSeconds);
    },

    setScore(points: number) {
      game.setScore(points);
    },

    keyDown(code: string) {
      if (typeof code !== "string" || code.length === 0) {
        throw new Error("keyDown(code): code must be a KeyboardEvent.code string");
      }
      pressed.add(code);
      game.pressKey(code);
    },

    keyUp(code: string) {
      pressed.delete(code);
    },

    press(code: string) {
      api.keyDown(code);
      api.keyUp(code);
    },
  };

  (window as unknown as { __coil: CoilApi }).__coil = api;
  return api;
}
