/**
 * Coil — the deterministic simulation core and game state machine.
 *
 * This module is render-free: game state advances only through tick(), which
 * runs the exact 125 ms fixed-timestep update from specs/movement.md. It never
 * reads the canvas, requestAnimationFrame, or the wall clock, so a seeded run
 * replays identically (specs/instrumentation.md).
 */

import {
  COLS,
  INNER_MIN_COL,
  INNER_MAX_COL,
  INNER_MIN_ROW,
  INNER_MAX_ROW,
  TICK_S,
  COMBO_WINDOW_S,
  COMBO_MAX,
} from "./constants";
import { mulberry32, type Rng } from "./rng";

export type Dir = "up" | "down" | "left" | "right";
export interface Cell {
  col: number;
  row: number;
}
export type Screen = "title" | "howto" | "playing" | "paused" | "gameover" | "cleared";
export type EndReason = "dead" | "cleared" | null;

export interface TickEvents {
  ate: boolean;
  points: number;
  comboUp: boolean;
  died: boolean;
  cleared: boolean;
  pelletCell: Cell | null;
}

const DIRS: Record<Dir, Cell> = {
  up: { col: 0, row: -1 },
  down: { col: 0, row: 1 },
  left: { col: -1, row: 0 },
  right: { col: 1, row: 0 },
};

const BEST_KEY = "coil.best.v1";

export const TITLE_ITEMS = ["CLASSIC", "HOW TO PLAY"] as const;
export const PAUSE_ITEMS = ["RESUME", "RESTART", "QUIT TO MENU"] as const;
export const OVER_ITEMS = ["PLAY AGAIN", "MENU"] as const;

function isPerpendicular(a: Dir, b: Dir): boolean {
  const ax = a === "left" || a === "right";
  const bx = b === "left" || b === "right";
  return ax !== bx;
}

function sameCell(a: Cell, b: Cell): boolean {
  return a.col === b.col && a.row === b.row;
}

export class Game {
  screen: Screen = "title";
  readonly mode = "classic";
  snake: Cell[] = [];
  dir: Dir = "right";
  turnQueue: Dir[] = [];
  pellet: Cell | null = null;
  score = 0;
  best = 0;
  combo = 1;
  comboWindow = 0;
  ticks = 0;
  simTime = 0;
  ended = false;
  endReason: EndReason = null;
  menuIndex = 0;
  muted = false;
  overlayOn = false;
  autoStep = true;
  seed = 0;

  private rng: Rng = mulberry32(0);
  /** Presentation side-effects (audio, bite animation, popups) drain this. */
  pendingEvents: TickEvents[] = [];
  /** Runs on every key press, real or API-injected (used to unlock audio). */
  keyHook: ((code: string) => void) | null = null;

  constructor() {
    this.best = this.loadBest();
  }

  private loadBest(): number {
    try {
      const v = window.localStorage.getItem(BEST_KEY);
      const n = v === null ? 0 : parseInt(v, 10);
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch {
      return 0;
    }
  }

  private persistBest(): void {
    try {
      window.localStorage.setItem(BEST_KEY, String(this.best));
    } catch {
      /* storage unavailable: high score simply does not persist */
    }
  }

  /** Back to the title screen; optionally reseed pellet randomness. */
  reset(seed?: number): void {
    this.seed = seed === undefined ? (Math.random() * 0xffffffff) >>> 0 : seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.autoStep = false; // reset() re-arms manual stepping (specs/instrumentation.md)
    this.screen = "title";
    this.menuIndex = 0;
    this.snake = [];
    this.pellet = null;
    this.score = 0;
    this.combo = 1;
    this.comboWindow = 0;
    this.ticks = 0;
    this.simTime = 0;
    this.ended = false;
    this.endReason = null;
    this.turnQueue = [];
    this.pendingEvents = [];
  }

  /** Begin a round, exactly as choosing CLASSIC from the title menu. */
  startRound(): void {
    this.snake = [
      { col: 15, row: 8 },
      { col: 14, row: 8 },
      { col: 13, row: 8 },
    ];
    this.dir = "right";
    this.turnQueue = [];
    this.score = 0;
    this.combo = 1;
    this.comboWindow = 0;
    this.ticks = 0;
    this.simTime = 0;
    this.ended = false;
    this.endReason = null;
    this.pellet = null;
    this.spawnPellet();
    this.screen = "playing";
    this.menuIndex = 0;
  }

  /** Uniformly random valid interior cell; null when the board is full. */
  private spawnPellet(): void {
    const taken = new Set<number>();
    for (const s of this.snake) taken.add(s.row * COLS + s.col);
    if (this.pellet) taken.add(this.pellet.row * COLS + this.pellet.col);
    const valid: Cell[] = [];
    for (let row = INNER_MIN_ROW; row <= INNER_MAX_ROW; row++) {
      for (let col = INNER_MIN_COL; col <= INNER_MAX_COL; col++) {
        if (!taken.has(row * COLS + col)) valid.push({ col, row });
      }
    }
    if (valid.length === 0) {
      this.pellet = null;
      return;
    }
    this.pellet = valid[Math.floor(this.rng() * valid.length)];
  }

  /** Buffer a turn request (max two), filtering no-ops against the latest dir. */
  queueTurn(dir: Dir): void {
    const ref = this.turnQueue.length > 0 ? this.turnQueue[this.turnQueue.length - 1] : this.dir;
    if (!isPerpendicular(ref, dir)) return; // straight = no-op, reverse = ignored
    if (this.turnQueue.length < 2) this.turnQueue.push(dir);
  }

  /**
   * One fixed 125 ms tick, in the exact order of specs/movement.md.
   * Caller checks the screen is "playing" first.
   */
  tick(): TickEvents {
    const ev: TickEvents = {
      ate: false,
      points: 0,
      comboUp: false,
      died: false,
      cleared: false,
      pelletCell: null,
    };

    // 1. Apply input: the oldest buffered turn, only if perpendicular now.
    const req = this.turnQueue.shift();
    if (req !== undefined && isPerpendicular(this.dir, req)) this.dir = req;

    // 2. Advance the head.
    const head = this.snake[0];
    const d = DIRS[this.dir];
    const newHead: Cell = { col: head.col + d.col, row: head.row + d.row };

    // 3. Resolve collision (tail rule: the tail vacates on a normal tick).
    const eating = this.pellet !== null && sameCell(newHead, this.pellet);
    const hitWall =
      newHead.col < INNER_MIN_COL ||
      newHead.col > INNER_MAX_COL ||
      newHead.row < INNER_MIN_ROW ||
      newHead.row > INNER_MAX_ROW;
    const solid = eating ? this.snake : this.snake.slice(0, -1);
    const hitSelf = solid.some((s) => sameCell(s, newHead));
    if (hitWall || hitSelf) {
      this.ended = true;
      this.endReason = "dead";
      this.screen = "gameover";
      ev.died = true;
      this.pendingEvents.push(ev);
      return ev;
    }

    // 4. Eat or move.
    this.snake.unshift(newHead);
    if (!eating) this.snake.pop();

    // 5. Resolve food.
    if (eating) {
      ev.ate = true;
      ev.pelletCell = this.pellet;
      if (this.comboWindow > 0) {
        if (this.combo < COMBO_MAX) {
          this.combo += 1;
          ev.comboUp = true;
        }
      } else {
        this.combo = 1;
      }
      const points = 10 * this.combo;
      this.score += points;
      ev.points = points;
      if (this.score > this.best) {
        this.best = this.score;
        this.persistBest();
      }
      this.comboWindow = COMBO_WINDOW_S;
      this.pellet = null;
      this.spawnPellet();
      if (this.pellet === null) {
        // No valid cell remains: the board is cleared.
        this.ended = true;
        this.endReason = "cleared";
        this.screen = "cleared";
        ev.cleared = true;
      }
    }

    // 6. Advance timers.
    this.ticks += 1;
    this.simTime += TICK_S;
    if (this.comboWindow > 0) {
      this.comboWindow = Math.max(0, this.comboWindow - TICK_S);
      if (this.comboWindow === 0) this.combo = 1;
    }

    this.pendingEvents.push(ev);
    return ev;
  }

  // ---------------------------------------------------------------------
  // Input handling — one path for the real keyboard and the debug API.
  // ---------------------------------------------------------------------

  pressKey(code: string): void {
    this.keyHook?.(code);
    if (code === "KeyM") {
      this.muted = !this.muted;
      return;
    }
    if (code === "Backquote") {
      this.overlayOn = !this.overlayOn;
      return;
    }
    switch (this.screen) {
      case "title":
        this.menuKey(code, TITLE_ITEMS.length, (i) => {
          if (i === 0) this.startRound();
          else {
            this.screen = "howto";
            this.menuIndex = 0;
          }
        });
        break;
      case "howto":
        if (code === "Escape" || code === "Enter" || code === "Space") {
          this.screen = "title";
          this.menuIndex = 0;
        }
        break;
      case "playing":
        if (code === "Escape" || code === "KeyP") {
          this.screen = "paused";
          this.menuIndex = 0;
        } else {
          const dir = keyToDir(code);
          if (dir) this.queueTurn(dir);
        }
        break;
      case "paused":
        if (code === "Escape" || code === "KeyP") {
          this.screen = "playing";
          break;
        }
        this.menuKey(code, PAUSE_ITEMS.length, (i) => {
          if (i === 0) this.screen = "playing";
          else if (i === 1) this.startRound();
          else {
            this.screen = "title";
            this.menuIndex = 0;
          }
        });
        break;
      case "gameover":
      case "cleared":
        if (code === "Escape") {
          this.screen = "title";
          this.menuIndex = 0;
          break;
        }
        this.menuKey(code, OVER_ITEMS.length, (i) => {
          if (i === 0) this.startRound();
          else {
            this.screen = "title";
            this.menuIndex = 0;
          }
        });
        break;
    }
  }

  private menuKey(code: string, count: number, confirm: (index: number) => void): void {
    if (code === "ArrowUp" || code === "KeyW") {
      this.menuIndex = (this.menuIndex + count - 1) % count;
    } else if (code === "ArrowDown" || code === "KeyS") {
      this.menuIndex = (this.menuIndex + 1) % count;
    } else if (code === "Enter" || code === "Space") {
      confirm(this.menuIndex);
    } else if (code === "Escape") {
      this.screen = "title";
      this.menuIndex = 0;
    }
  }

  // ---------------------------------------------------------------------
  // Debug / automation control operations (specs/instrumentation.md).
  // ---------------------------------------------------------------------

  setSnake(cells: Cell[], dir: Dir): void {
    if (!Array.isArray(cells) || cells.length === 0) {
      throw new Error("setSnake: cells must be a non-empty array of {col, row}");
    }
    if (!(dir in DIRS)) throw new Error(`setSnake: invalid dir "${dir}"`);
    this.snake = cells.map((c) => {
      const col = Math.trunc(c?.col);
      const row = Math.trunc(c?.row);
      if (!Number.isFinite(col) || !Number.isFinite(row)) {
        throw new Error("setSnake: every cell needs integer col/row");
      }
      return { col, row };
    });
    this.dir = dir;
    this.turnQueue = [];
  }

  setPellet(cell: Cell): void {
    const col = Math.trunc(cell?.col);
    const row = Math.trunc(cell?.row);
    if (!Number.isFinite(col) || !Number.isFinite(row)) {
      throw new Error("setPellet: cell needs integer col/row");
    }
    this.pellet = { col, row };
  }

  setCombo(multiplier: number, windowSeconds: number): void {
    if (!Number.isFinite(multiplier) || !Number.isFinite(windowSeconds)) {
      throw new Error("setCombo: multiplier and windowSeconds must be numbers");
    }
    this.combo = Math.min(COMBO_MAX, Math.max(1, Math.trunc(multiplier)));
    this.comboWindow = Math.max(0, windowSeconds);
  }

  setScore(points: number): void {
    if (!Number.isFinite(points)) throw new Error("setScore: points must be a number");
    this.score = Math.max(0, Math.trunc(points));
  }

  // ---------------------------------------------------------------------

  snapshot() {
    return {
      version: 1,
      screen: this.screen,
      mode: this.mode,
      score: this.score,
      best: this.best,
      combo: this.combo,
      comboWindow: this.comboWindow,
      comboFraction: Math.max(0, Math.min(1, this.comboWindow / COMBO_WINDOW_S)),
      muted: this.muted,
      ticks: this.ticks,
      simTime: this.simTime,
      dir: this.dir,
      snake: this.snake.map((s) => ({ col: s.col, row: s.row })),
      length: this.snake.length,
      pellet: this.pellet ? { col: this.pellet.col, row: this.pellet.row } : null,
      obstacles: [] as Cell[],
      menuIndex: this.menuIndex,
      ended: this.ended,
      endReason: this.endReason,
    };
  }
}

function keyToDir(code: string): Dir | null {
  switch (code) {
    case "ArrowUp":
    case "KeyW":
      return "up";
    case "ArrowDown":
    case "KeyS":
      return "down";
    case "ArrowLeft":
    case "KeyA":
      return "left";
    case "ArrowRight":
    case "KeyD":
      return "right";
    default:
      return null;
  }
}
