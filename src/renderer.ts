/**
 * Coil — Canvas 2D renderer.
 *
 * Draws the fixed 1280x720 logical stage; the stage is uniformly scaled to
 * fit the window (letterboxed with the background color). The simulation is
 * never advanced here — rendering only reads game state. Snake segments are
 * drawn from the produced sprite set (nearest-neighbor, rotated/flipped per
 * cell); the board, walls, pellet, HUD, and menus are drawn in code.
 */

import {
  STAGE_W,
  STAGE_H,
  COLS,
  ROWS,
  CELL,
  BOARD_X,
  BOARD_Y,
  COLORS,
  MONO,
  COMBO_WINDOW_S,
  cellToPixel,
} from "./constants";
import { Game, TITLE_ITEMS, PAUSE_ITEMS, OVER_ITEMS, type Cell, type Dir } from "./sim";
import type { SpriteSet } from "./assets";

const BITE_FRAMES = [1, 2, 3]; // open -> wide -> chomp, then back to rest
const BITE_FRAME_MS = 70;

interface Popup {
  x: number;
  y: number;
  text: string;
  start: number;
}

/** Decorative coiled snake behind the title menu (head first). */
const TITLE_SNAKE: Cell[] = [
  { col: 16, row: 5 },
  { col: 15, row: 5 },
  { col: 14, row: 5 },
  { col: 14, row: 6 },
  { col: 14, row: 7 },
  { col: 15, row: 7 },
  { col: 16, row: 7 },
  { col: 16, row: 6 },
];
const TITLE_PELLET: Cell = { col: 22, row: 5 };

export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sprites: SpriteSet;
  private snakeLayer: HTMLCanvasElement;
  private biteStart = -1;
  private popups: Popup[] = [];
  private deathStart = -1;
  private lastScreen = "";

  constructor(canvas: HTMLCanvasElement, sprites: SpriteSet) {
    this.canvas = canvas;
    this.sprites = sprites;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is unavailable");
    this.ctx = ctx;
    this.snakeLayer = document.createElement("canvas");
    this.snakeLayer.width = STAGE_W;
    this.snakeLayer.height = STAGE_H;
    this.fit();
  }

  /** Uniform 16:9 fit, letterboxed, centered by the flex container. */
  fit(): void {
    const scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
    const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
    this.canvas.width = STAGE_W * dpr;
    this.canvas.height = STAGE_H * dpr;
    this.canvas.style.width = `${Math.floor(STAGE_W * scale)}px`;
    this.canvas.style.height = `${Math.floor(STAGE_H * scale)}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  triggerBite(now: number): void {
    this.biteStart = now;
  }

  triggerDeath(now: number): void {
    this.deathStart = now;
  }

  addPopup(cell: Cell, text: string, now: number): void {
    const { x, y } = cellToPixel(cell.col, cell.row);
    this.popups.push({ x: x + CELL / 2, y, text, start: now });
    if (this.popups.length > 8) this.popups.shift();
  }

  private biteFrame(now: number): number {
    if (this.biteStart < 0) return 0;
    const idx = Math.floor((now - this.biteStart) / BITE_FRAME_MS);
    if (idx >= BITE_FRAMES.length) {
      this.biteStart = -1;
      return 0;
    }
    return BITE_FRAMES[idx];
  }

  render(game: Game, now: number): void {
    const ctx = this.ctx;
    if (game.screen !== this.lastScreen) {
      this.lastScreen = game.screen;
      this.popups = [];
      if (game.screen === "playing") this.biteStart = -1;
    }
    ctx.save();
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    if (game.screen === "title" || game.screen === "howto") {
      this.drawTitleFurniture(now);
      if (game.screen === "title") this.drawTitle(game);
      else this.drawHowto();
    } else {
      this.drawBoardScene(game, now, game.snake, game.dir, this.biteFrame(now), 1);
      this.drawHud(game);
      if (game.screen === "paused") {
        this.dimStage(0.62);
        this.drawPausePanel(game);
      } else if (game.screen === "gameover" || game.screen === "cleared") {
        this.dimStage(0.62);
        this.drawGameOverPanel(game, now);
      }
    }

    if (game.overlayOn) this.drawDebugOverlay(game);
    ctx.restore();
  }

  // ---------------------------------------------------------------------
  // Board scene
  // ---------------------------------------------------------------------

  private drawBoard(now: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.board;
    ctx.fillRect(BOARD_X, BOARD_Y, COLS * CELL, ROWS * CELL);
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= COLS; c++) {
      const x = BOARD_X + c * CELL + 0.5;
      ctx.moveTo(x, BOARD_Y);
      ctx.lineTo(x, BOARD_Y + ROWS * CELL);
    }
    for (let r = 0; r <= ROWS; r++) {
      const y = BOARD_Y + r * CELL + 0.5;
      ctx.moveTo(BOARD_X, y);
      ctx.lineTo(BOARD_X + COLS * CELL, y);
    }
    ctx.stroke();

    // Walls: the one-cell perimeter border.
    ctx.fillStyle = COLORS.wall;
    for (let c = 0; c < COLS; c++) {
      const { x, y } = cellToPixel(c, 0);
      ctx.fillRect(x, y, CELL, CELL);
      const { x: x2, y: y2 } = cellToPixel(c, ROWS - 1);
      ctx.fillRect(x2, y2, CELL, CELL);
    }
    for (let r = 1; r < ROWS - 1; r++) {
      const { x, y } = cellToPixel(0, r);
      ctx.fillRect(x, y, CELL, CELL);
      const { x: x2, y: y2 } = cellToPixel(COLS - 1, r);
      ctx.fillRect(x2, y2, CELL, CELL);
    }
    // Inner edge highlight for depth.
    ctx.strokeStyle = "#3a4a6b";
    ctx.lineWidth = 1;
    ctx.strokeRect(BOARD_X + CELL + 0.5, BOARD_Y + CELL + 0.5, (COLS - 2) * CELL - 1, (ROWS - 2) * CELL - 1);
    ctx.strokeStyle = COLORS.wallEdge;
    ctx.strokeRect(BOARD_X + 0.5, BOARD_Y + 0.5, COLS * CELL - 1, ROWS * CELL - 1);
    void now;
  }

  private drawPellet(cell: Cell, now: number, alpha: number): void {
    const ctx = this.ctx;
    const { x, y } = cellToPixel(cell.col, cell.row);
    const cx = x + CELL / 2;
    const cy = y + CELL / 2;
    const pulse = 1 + 0.12 * Math.sin(now / 280);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = COLORS.pellet;
    ctx.shadowBlur = 16;
    ctx.fillStyle = COLORS.pellet;
    ctx.beginPath();
    ctx.arc(cx, cy, 9 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.pelletCore;
    ctx.beginPath();
    ctx.arc(cx - 2, cy - 2, 3.5 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Draw the snake from the produced sprites onto the snake layer. */
  private drawSnakeToLayer(cells: Cell[], dir: Dir, biteFrame: number): void {
    const ctx = this.snakeLayer.getContext("2d")!;
    ctx.clearRect(0, 0, STAGE_W, STAGE_H);
    ctx.imageSmoothingEnabled = false;
    const s = this.sprites;
    for (let i = cells.length - 1; i >= 0; i--) {
      const cell = cells[i];
      const { x, y } = cellToPixel(cell.col, cell.row);
      let img: HTMLImageElement;
      let deg: number;
      if (i === 0) {
        img = s.head[biteFrame] ?? s.head[0];
        deg = { right: 0, down: 90, left: 180, up: 270 }[dir];
      } else if (i === cells.length - 1) {
        img = s.tail;
        deg = tailRotation(edgeBetween(cell, cells[i - 1]));
      } else {
        const ePrev = edgeBetween(cell, cells[i - 1]);
        const eNext = edgeBetween(cell, cells[i + 1]);
        if (ePrev === opposite(eNext)) {
          img = s.bodyStraight;
          deg = ePrev === "E" || ePrev === "W" ? 0 : 90;
        } else {
          img = s.bodyCorner;
          deg = cornerRotation(ePrev, eNext);
        }
      }
      ctx.save();
      ctx.translate(x + CELL / 2, y + CELL / 2);
      ctx.rotate((deg * Math.PI) / 180);
      ctx.drawImage(img, -CELL / 2, -CELL / 2, CELL, CELL);
      ctx.restore();
    }
  }

  private drawBoardScene(
    game: Game,
    now: number,
    cells: Cell[],
    dir: Dir,
    biteFrame: number,
    alpha: number,
  ): void {
    const ctx = this.ctx;
    this.drawBoard(now);
    if (game.pellet) this.drawPellet(game.pellet, now, alpha);
    if (cells.length > 0) {
      this.drawSnakeToLayer(cells, dir, biteFrame);
      ctx.save();
      ctx.globalAlpha = alpha;
      // neon glow pass, then the crisp pass
      ctx.filter = "blur(6px)";
      ctx.globalAlpha = 0.5 * alpha;
      ctx.drawImage(this.snakeLayer, 0, 0);
      ctx.filter = "none";
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.snakeLayer, 0, 0);
      ctx.restore();
    }
    this.drawPopups(now);
  }

  private drawPopups(now: number): void {
    const ctx = this.ctx;
    this.popups = this.popups.filter((p) => now - p.start < 800);
    for (const p of this.popups) {
      const t = (now - p.start) / 800;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.font = `bold 16px ${MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.combo;
      ctx.shadowColor = COLORS.combo;
      ctx.shadowBlur = 8;
      ctx.fillText(p.text, p.x, p.y - 8 - t * 26);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------
  // HUD
  // ---------------------------------------------------------------------

  private drawHud(game: Game): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textBaseline = "alphabetic";

    // Mode label, top-left, dim.
    ctx.font = `15px ${MONO}`;
    ctx.fillStyle = COLORS.textFaint;
    ctx.textAlign = "left";
    ctx.letterSpacing = "4px";
    ctx.fillText("CLASSIC", 42, 64);

    // Score, left.
    ctx.font = `16px ${MONO}`;
    ctx.fillStyle = COLORS.textDim;
    ctx.fillText("SCORE", 200, 44);
    ctx.font = `bold 42px ${MONO}`;
    ctx.fillStyle = COLORS.text;
    ctx.shadowColor = COLORS.text;
    ctx.shadowBlur = 6;
    ctx.fillText(pad4(game.score), 200, 90);
    ctx.shadowBlur = 0;

    // Best, right.
    ctx.textAlign = "right";
    ctx.font = `16px ${MONO}`;
    ctx.fillStyle = COLORS.textDim;
    ctx.fillText("BEST", 1080, 44);
    ctx.font = `bold 42px ${MONO}`;
    ctx.fillStyle = COLORS.text;
    ctx.shadowColor = COLORS.text;
    ctx.shadowBlur = 6;
    ctx.fillText(pad4(game.best), 1080, 90);
    ctx.shadowBlur = 0;

    // Combo, centered: multiplier + draining window bar (only at M >= 2).
    if (game.combo >= 2) {
      ctx.textAlign = "center";
      ctx.font = `bold 30px ${MONO}`;
      ctx.fillStyle = COLORS.combo;
      ctx.shadowColor = COLORS.combo;
      ctx.shadowBlur = 12;
      ctx.fillText(`x${game.combo}`, 640, 64);
      ctx.shadowBlur = 0;
      const frac = Math.max(0, Math.min(1, game.comboWindow / COMBO_WINDOW_S));
      const barW = 150;
      ctx.fillStyle = "#ffd23f2e";
      ctx.fillRect(640 - barW / 2, 78, barW, 4);
      ctx.fillStyle = COLORS.combo;
      ctx.fillRect(640 - barW / 2, 78, barW * frac, 4);
    }

    // Mute indicator, right of the band: names both states unambiguously.
    ctx.textAlign = "right";
    ctx.font = `14px ${MONO}`;
    ctx.fillStyle = game.muted ? COLORS.textDim : COLORS.textFaint;
    ctx.fillText(game.muted ? "MUTED [M]" : "SOUND [M]", 1238, 100);

    ctx.restore();
  }

  // ---------------------------------------------------------------------
  // Title / how-to-play
  // ---------------------------------------------------------------------

  private drawTitleFurniture(now: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.36;
    this.drawBoard(now);
    ctx.restore();
    this.drawPellet(TITLE_PELLET, now, 0.5);
    this.drawSnakeToLayer(TITLE_SNAKE, "left", 0);
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.filter = "blur(6px)";
    ctx.drawImage(this.snakeLayer, 0, 0);
    ctx.filter = "none";
    ctx.globalAlpha = 0.3;
    ctx.drawImage(this.snakeLayer, 0, 0);
    ctx.restore();
  }

  private drawTitle(game: Game): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";

    ctx.font = `bold 124px ${MONO}`;
    ctx.fillStyle = COLORS.head;
    ctx.shadowColor = COLORS.head;
    ctx.shadowBlur = 42;
    ctx.fillText("COIL", 640, 262);
    ctx.shadowBlur = 0;

    ctx.font = `22px ${MONO}`;
    ctx.fillStyle = COLORS.textDim;
    ctx.letterSpacing = "12px";
    ctx.fillText("GRID SERPENT", 640, 352);

    ctx.font = `17px ${MONO}`;
    ctx.fillStyle = COLORS.textFaint;
    ctx.letterSpacing = "5px";
    ctx.fillText(`BEST ${pad4(game.best)}`, 640, 398);
    ctx.letterSpacing = "0px";

    this.drawMenu(TITLE_ITEMS, game.menuIndex, 478, 52);

    // Footer hints.
    ctx.font = `14px ${MONO}`;
    ctx.fillStyle = COLORS.textFaint;
    ctx.letterSpacing = "3px";
    this.triangle(528, 676, "up", COLORS.textFaint);
    this.triangle(544, 676, "down", COLORS.textFaint);
    ctx.textAlign = "left";
    ctx.fillText("MOVE", 560, 682);
    ctx.textAlign = "center";
    ctx.fillText("ENTER SELECT", 716, 682);
    ctx.restore();
  }

  private drawHowto(): void {
    const ctx = this.ctx;
    this.panel(300, 148, 680, 448);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";

    ctx.font = `bold 40px ${MONO}`;
    ctx.fillStyle = COLORS.head;
    ctx.shadowColor = COLORS.head;
    ctx.shadowBlur = 22;
    ctx.fillText("HOW TO PLAY", 640, 222);
    ctx.shadowBlur = 0;

    const lines: [string, string][] = [
      ["STEER", "ARROW KEYS OR WASD"],
      ["GROW", "EAT PELLETS — 10 x COMBO EACH"],
      ["COMBO", "EAT AGAIN WITHIN 3.5S TO RAISE IT (MAX x5)"],
      ["COMBO", "IT DRAINS FAST — PLAN THE SHORTEST ROUTE"],
      ["DANGER", "WALLS AND YOUR OWN BODY ARE FATAL"],
      ["KEYS", "ESC / P PAUSE · M MUTE · ` DEBUG OVERLAY"],
    ];
    let y = 292;
    for (const [label, text] of lines) {
      ctx.textAlign = "right";
      ctx.font = `bold 17px ${MONO}`;
      ctx.fillStyle = COLORS.combo;
      ctx.fillText(label, 560, y);
      ctx.textAlign = "left";
      ctx.font = `17px ${MONO}`;
      ctx.fillStyle = COLORS.textDim;
      ctx.fillText(text, 592, y);
      y += 42;
    }

    ctx.textAlign = "center";
    ctx.font = `15px ${MONO}`;
    ctx.fillStyle = COLORS.textFaint;
    ctx.letterSpacing = "3px";
    ctx.fillText("ENTER / ESC — BACK", 640, 556);
    ctx.restore();
  }

  // ---------------------------------------------------------------------
  // Pause / game over
  // ---------------------------------------------------------------------

  private drawPausePanel(game: Game): void {
    const ctx = this.ctx;
    this.panel(440, 186, 400, 348);
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = `bold 42px ${MONO}`;
    ctx.fillStyle = COLORS.text;
    ctx.shadowColor = COLORS.text;
    ctx.shadowBlur = 14;
    ctx.fillText("PAUSED", 640, 268);
    ctx.shadowBlur = 0;
    ctx.restore();
    this.drawMenu(PAUSE_ITEMS, game.menuIndex, 342, 48);
  }

  private drawGameOverPanel(game: Game, now: number): void {
    const ctx = this.ctx;
    const cleared = game.screen === "cleared";
    // brief fade-in so the panel does not pop harshly on the death frame
    const fade = this.deathStart < 0 ? 1 : Math.min(1, (now - this.deathStart) / 250);
    ctx.save();
    ctx.globalAlpha = fade;
    this.panel(360, 150, 560, 420);
    ctx.textAlign = "center";

    ctx.font = `16px ${MONO}`;
    ctx.fillStyle = COLORS.textDim;
    ctx.letterSpacing = "6px";
    ctx.fillText(cleared ? "ROUND COMPLETE" : "ROUND ENDED", 640, 208);

    ctx.font = `bold ${cleared ? 46 : 56}px ${MONO}`;
    ctx.fillStyle = COLORS.head;
    ctx.shadowColor = COLORS.head;
    ctx.shadowBlur = 26;
    ctx.fillText(cleared ? "BOARD CLEARED" : "GAME OVER", 640, 266);
    ctx.shadowBlur = 0;

    ctx.font = `bold 26px ${MONO}`;
    ctx.fillStyle = COLORS.text;
    ctx.letterSpacing = "3px";
    ctx.fillText(`SCORE ${pad4(game.score)}`, 640, 326);

    ctx.font = `20px ${MONO}`;
    ctx.fillStyle = COLORS.textDim;
    ctx.fillText(`BEST ${pad4(game.best)}`, 640, 366);
    ctx.letterSpacing = "0px";
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = fade;
    this.drawMenu(OVER_ITEMS, game.menuIndex, 442, 52);
    ctx.restore();
  }

  // ---------------------------------------------------------------------
  // Shared widgets
  // ---------------------------------------------------------------------

  private drawMenu(items: readonly string[], selected: number, y0: number, spacing: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    items.forEach((item, i) => {
      const y = y0 + i * spacing;
      const on = i === selected;
      ctx.font = `${on ? "bold " : ""}26px ${MONO}`;
      ctx.letterSpacing = "4px";
      if (on) {
        ctx.fillStyle = COLORS.text;
        ctx.shadowColor = COLORS.head;
        ctx.shadowBlur = 14;
        ctx.fillText(item, 640, y);
        ctx.shadowBlur = 0;
        const w = ctx.measureText(item).width;
        this.triangle(640 - w / 2 - 44, y - 9, "right", COLORS.head);
        this.triangle(640 + w / 2 + 44, y - 9, "left", COLORS.head);
      } else {
        ctx.fillStyle = COLORS.textDim;
        ctx.fillText(item, 640, y);
      }
    });
    ctx.restore();
  }

  private triangle(cx: number, cy: number, dir: "up" | "down" | "left" | "right", color: string): void {
    const ctx = this.ctx;
    const s = 7;
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    if (dir === "right") {
      ctx.moveTo(cx - s / 2, cy - s);
      ctx.lineTo(cx - s / 2, cy + s);
      ctx.lineTo(cx + s / 2, cy);
    } else if (dir === "left") {
      ctx.moveTo(cx + s / 2, cy - s);
      ctx.lineTo(cx + s / 2, cy + s);
      ctx.lineTo(cx - s / 2, cy);
    } else if (dir === "up") {
      ctx.moveTo(cx - s, cy + s / 2);
      ctx.lineTo(cx + s, cy + s / 2);
      ctx.lineTo(cx, cy - s / 2);
    } else {
      ctx.moveTo(cx - s, cy - s / 2);
      ctx.lineTo(cx + s, cy - s / 2);
      ctx.lineTo(cx, cy + s / 2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private panel(x: number, y: number, w: number, h: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = "rgba(15, 20, 32, 0.95)";
    ctx.strokeStyle = COLORS.wall;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private dimStage(alpha: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = `rgba(11, 14, 20, ${alpha})`;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.restore();
  }

  // ---------------------------------------------------------------------
  // Debug overlay (read-only; toggled with the backtick key)
  // ---------------------------------------------------------------------

  private drawDebugOverlay(game: Game): void {
    const ctx = this.ctx;
    const snap = game.snapshot();
    const head = snap.snake[0] ?? { col: -1, row: -1 };
    const lines = [
      `screen ${snap.screen}  mode ${snap.mode}`,
      `score ${snap.score}  best ${snap.best}`,
      `combo x${snap.combo}  window ${snap.comboWindow.toFixed(2)}s`,
      `dir ${snap.dir}  len ${snap.length}  head (${head.col},${head.row})`,
      `pellet ${snap.pellet ? `(${snap.pellet.col},${snap.pellet.row})` : "none"}`,
      `ticks ${snap.ticks}  sim ${snap.simTime.toFixed(2)}s`,
      `autoStep ${game.autoStep ? "auto" : "manual"}  seed ${game.seed}`,
      `muted ${snap.muted}  ended ${snap.ended} ${snap.endReason ?? ""}`,
    ];
    ctx.save();
    ctx.font = `13px ${MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const w = 322;
    const h = lines.length * 19 + 30;
    ctx.fillStyle = "rgba(11, 14, 20, 0.88)";
    ctx.strokeStyle = COLORS.wall;
    ctx.lineWidth = 1;
    ctx.fillRect(BOARD_X + 8, BOARD_Y + 8, w, h);
    ctx.strokeRect(BOARD_X + 8.5, BOARD_Y + 8.5, w - 1, h - 1);
    ctx.fillStyle = COLORS.textFaint;
    ctx.fillText("DEBUG [`]", BOARD_X + 20, BOARD_Y + 18);
    ctx.fillStyle = COLORS.textDim;
    lines.forEach((line, i) => {
      ctx.fillText(line, BOARD_X + 20, BOARD_Y + 40 + i * 19);
    });
    ctx.restore();
  }
}

// -------------------------------------------------------------------------
// Segment orientation helpers
// -------------------------------------------------------------------------

type Edge = "E" | "W" | "S" | "N";

function edgeBetween(from: Cell, to: Cell): Edge {
  if (to.col > from.col) return "E";
  if (to.col < from.col) return "W";
  if (to.row > from.row) return "S";
  return "N";
}

function opposite(e: Edge): Edge {
  return { E: "W", W: "E", S: "N", N: "S" }[e] as Edge;
}

/** Canonical corner connects W+S; rotate it to the actual bend. */
function cornerRotation(a: Edge, b: Edge): number {
  const key = [a, b].sort().join("");
  const map: Record<string, number> = { SW: 0, NW: 90, EN: 180, ES: 270 };
  return map[key] ?? 0;
}

/** Canonical tail connects at W (tip at E); rotate so W maps to `e`. */
function tailRotation(e: Edge): number {
  return { W: 0, N: 90, E: 180, S: 270 }[e];
}

function pad4(n: number): string {
  return String(Math.max(0, Math.trunc(n))).padStart(4, "0");
}
