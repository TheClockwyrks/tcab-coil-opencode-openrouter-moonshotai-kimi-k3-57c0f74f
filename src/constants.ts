/**
 * Coil — shared constants: stage geometry, board geometry, timing, palette.
 * All positions are logical pixels on the fixed 1280x720 stage (origin
 * top-left, x right, y down). The simulation works in cell coordinates.
 */

export const STAGE_W = 1280;
export const STAGE_H = 720;

export const COLS = 30;
export const ROWS = 18;
export const CELL = 32;
export const BOARD_X = 160;
export const BOARD_Y = 120;

/** Interior playable cells: col in [1,28], row in [1,16]. */
export const INNER_MIN_COL = 1;
export const INNER_MAX_COL = COLS - 2;
export const INNER_MIN_ROW = 1;
export const INNER_MAX_ROW = ROWS - 2;

export const TICK_MS = 125;
export const TICK_S = TICK_MS / 1000;
export const COMBO_WINDOW_S = 3.5;
export const COMBO_MAX = 5;

export const MONO =
  'ui-monospace, "Cascadia Mono", "JetBrains Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';

export const COLORS = {
  bg: "#0b0e14",
  board: "#0f1420",
  grid: "#161c28",
  wall: "#2a3550",
  wallEdge: "#1c2436",
  head: "#5ef38c",
  body: "#2fd07a",
  pellet: "#ff5c8a",
  pelletCore: "#ff8fab",
  combo: "#ffd23f",
  text: "#e6edf3",
  textDim: "#8a94a6",
  textFaint: "#4a5567",
  panel: "#0f1420",
} as const;

export function cellToPixel(col: number, row: number): { x: number; y: number } {
  return { x: BOARD_X + col * CELL, y: BOARD_Y + row * CELL };
}
