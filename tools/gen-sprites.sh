#!/usr/bin/env bash
# gen-sprites.sh — one-time asset production for Coil's snake sprite set.
#
# Produces the committed pixel-art sprites under assets/snake/ using the
# `draw` and `draw-sheet` tools. This is a production script, NOT part of the
# build: `npm run build` only bundles the committed PNGs and never invokes
# these tools.
#
# Every sprite is 32x32 (one board cell), straight-alpha RGBA, authored facing
# right (+col); the game rotates/flips them in code for the other directions.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/assets/snake"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$OUT/head"

# Palette (matches specs/overview.md; shades derived from the body/head hues).
HEAD="#5ef38c"        # snake head
HEAD_DARK="#38c96f"   # head shade
BODY="#2fd07a"        # snake body
BODY_DARK="#22a55e"   # body shade
BODY_LIGHT="#5ce99f55" # body highlight (semi-transparent)
DARK="#0b0e14"        # eyes
MOUTH="#10301f"       # mouth interior
TONGUE="#ff5c8a"      # tongue (pellet hue)
GLINT="#e6edf3"       # eye glint / teeth
ERASE="#00000000"     # transparent paint (replace semantics: erases)

draw_cfg() { # $1 = config path
  cat > "$1" <<EOF
{
  "width": 32,
  "height": 32,
  "background": "transparent",
  "actions": "$WORK/actions.json",
  "preview": "$WORK/preview.png",
  "layers": "$WORK/layers.json"
}
EOF
}

sheet_cfg() { # $1 = config path, $2 = frame count list
  cat > "$1" <<EOF
{
  "width": 32,
  "height": 32,
  "background": "transparent",
  "frames": $2,
  "actions": "$WORK/frames/head-{frame}.actions.json",
  "preview": "$WORK/frames/head-{frame}.png",
  "layers": "$WORK/frames/layers.json"
}
EOF
}

# ---------------------------------------------------------------------------
# Straight body segment (horizontal; rotated 90° in code for vertical runs).
# ---------------------------------------------------------------------------
draw_cfg "$WORK/draw.config.json"
cd "$WORK"
draw init
draw fill-rect --x 0 --y 9 --width 32 --height 14 --color "$BODY"
draw line --x0 0 --y0 9 --x1 31 --y1 9 --color "$BODY_DARK"
draw line --x0 0 --y0 22 --x1 31 --y1 22 --color "$BODY_DARK"
draw line --x0 0 --y0 12 --x1 31 --y1 12 --color "$BODY_LIGHT"
# scale chevrons
for cx in 8 16 24; do
  draw line --x0 $cx --y0 13 --x1 $((cx+2)) --y1 15 --color "$BODY_DARK"
  draw line --x0 $((cx+2)) --y0 15 --x1 $cx --y1 17 --color "$BODY_DARK"
done
draw render --actions "$WORK/actions.json" --out "$OUT/body-straight.png" --width 32 --height 32

# ---------------------------------------------------------------------------
# Corner segment (canonical bend: enters from the left edge, exits the bottom
# edge; rotated/flipped in code for the other three bends).
# ---------------------------------------------------------------------------
draw init
draw fill-rect --x 0 --y 9 --width 24 --height 14 --color "$BODY"   # horizontal arm
draw fill-rect --x 9 --y 9 --width 14 --height 23 --color "$BODY"   # vertical arm
draw fill-circle --cx 24 --cy 7 --r 7 --color "$ERASE"              # round the outer elbow
# outer (convex) edge shading: top of horizontal arm, right of vertical arm
draw line --x0 0 --y0 9 --x1 17 --y1 9 --color "$BODY_DARK"
draw line --x0 22 --y0 15 --x1 22 --y1 31 --color "$BODY_DARK"
draw set-pixel --x 18 --y 10 --color "$BODY_DARK"
draw set-pixel --x 19 --y 11 --color "$BODY_DARK"
draw set-pixel --x 20 --y 12 --color "$BODY_DARK"
draw set-pixel --x 21 --y 13 --color "$BODY_DARK"
# inner (concave) edge shading: bottom of horizontal arm stub, left of vertical arm stub
draw line --x0 0 --y0 22 --x1 8 --y1 22 --color "$BODY_DARK"
draw line --x0 9 --y0 23 --x1 9 --y1 31 --color "$BODY_DARK"
# highlight along the convex run
draw line --x0 0 --y0 12 --x1 12 --y1 12 --color "$BODY_LIGHT"
draw line --x0 12 --y0 12 --x1 12 --y1 31 --color "$BODY_LIGHT"
# elbow scale diamond
draw set-pixel --x 15 --y 14 --color "$BODY_DARK"
draw set-pixel --x 16 --y 15 --color "$BODY_DARK"
draw set-pixel --x 15 --y 16 --color "$BODY_DARK"
draw set-pixel --x 14 --y 15 --color "$BODY_DARK"
draw render --actions "$WORK/actions.json" --out "$OUT/body-corner.png" --width 32 --height 32

# ---------------------------------------------------------------------------
# Tail segment (tapers to a point facing right; rotated in code).
# ---------------------------------------------------------------------------
draw init
draw fill-rect --x 0 --y 10 --width 12 --height 12 --color "$BODY"
draw fill-circle --cx 12 --cy 16 --r 6 --color "$BODY"
draw fill-circle --cx 18 --cy 16 --r 4 --color "$BODY"
draw fill-circle --cx 23 --cy 16 --r 3 --color "$BODY"
draw fill-circle --cx 27 --cy 16 --r 2 --color "$BODY"
draw line --x0 0 --y0 10 --x1 8 --y1 10 --color "$BODY_DARK"
draw line --x0 0 --y0 21 --x1 8 --y1 21 --color "$BODY_DARK"
draw set-pixel --x 14 --y 11 --color "$BODY_DARK"
draw set-pixel --x 19 --y 13 --color "$BODY_DARK"
draw set-pixel --x 24 --y 14 --color "$BODY_DARK"
draw set-pixel --x 14 --y 20 --color "$BODY_DARK"
draw set-pixel --x 19 --y 18 --color "$BODY_DARK"
draw set-pixel --x 24 --y 17 --color "$BODY_DARK"
draw line --x0 0 --y0 13 --x1 9 --y1 13 --color "$BODY_LIGHT"
draw render --actions "$WORK/actions.json" --out "$OUT/tail.png" --width 32 --height 32

# ---------------------------------------------------------------------------
# Animated head (facing right), 4 frames:
#   0 rest (mouth closed) · 1 open · 2 wide open (tongue out) · 3 chomp
# ---------------------------------------------------------------------------
sheet_cfg "$WORK/draw.config.json" "[0, 1, 2, 3]"
cd "$WORK"
draw-sheet init

# --- frame 0: rest ---
draw-sheet fill-rect --frame 0 --x 2 --y 7 --width 21 --height 18 --color "$HEAD"
draw-sheet fill-circle --frame 0 --cx 22 --cy 16 --r 9 --color "$HEAD"
draw-sheet line --frame 0 --x0 2 --y0 9 --x1 2 --y1 22 --color "$HEAD_DARK"
draw-sheet line --frame 0 --x0 6 --y0 24 --x1 26 --y1 24 --color "$HEAD_DARK"
draw-sheet fill-rect --frame 0 --x 18 --y 10 --width 3 --height 3 --color "$DARK"
draw-sheet set-pixel --frame 0 --x 19 --y 11 --color "$GLINT"
draw-sheet fill-rect --frame 0 --x 18 --y 19 --width 3 --height 3 --color "$DARK"
draw-sheet set-pixel --frame 0 --x 19 --y 20 --color "$GLINT"
draw-sheet line --frame 0 --x0 23 --y0 16 --x1 29 --y1 16 --color "$MOUTH"

# --- frame 1: mouth open ---
draw-sheet fill-rect --frame 1 --x 2 --y 6 --width 21 --height 8 --color "$HEAD"
draw-sheet fill-circle --frame 1 --cx 22 --cy 10 --r 5 --color "$HEAD"
draw-sheet fill-rect --frame 1 --x 2 --y 18 --width 21 --height 8 --color "$HEAD"
draw-sheet fill-circle --frame 1 --cx 22 --cy 22 --r 5 --color "$HEAD"
draw-sheet fill-rect --frame 1 --x 16 --y 14 --width 10 --height 4 --color "$MOUTH"
draw-sheet line --frame 1 --x0 2 --y0 8 --x1 2 --y1 11 --color "$HEAD_DARK"
draw-sheet line --frame 1 --x0 2 --y0 20 --x1 2 --y1 23 --color "$HEAD_DARK"
draw-sheet fill-rect --frame 1 --x 18 --y 8 --width 3 --height 3 --color "$DARK"
draw-sheet set-pixel --frame 1 --x 19 --y 9 --color "$GLINT"
draw-sheet fill-rect --frame 1 --x 18 --y 21 --width 3 --height 3 --color "$DARK"
draw-sheet set-pixel --frame 1 --x 19 --y 22 --color "$GLINT"

# --- frame 2: wide open, tongue out ---
draw-sheet fill-rect --frame 2 --x 2 --y 4 --width 21 --height 7 --color "$HEAD"
draw-sheet fill-circle --frame 2 --cx 22 --cy 8 --r 5 --color "$HEAD"
draw-sheet fill-rect --frame 2 --x 2 --y 21 --width 21 --height 7 --color "$HEAD"
draw-sheet fill-circle --frame 2 --cx 22 --cy 24 --r 5 --color "$HEAD"
draw-sheet fill-rect --frame 2 --x 14 --y 11 --width 12 --height 10 --color "$MOUTH"
draw-sheet line --frame 2 --x0 18 --y0 15 --x1 26 --y1 15 --color "$TONGUE"
draw-sheet line --frame 2 --x0 18 --y0 16 --x1 26 --y1 16 --color "$TONGUE"
draw-sheet set-pixel --frame 2 --x 27 --y 14 --color "$TONGUE"
draw-sheet set-pixel --frame 2 --x 28 --y 13 --color "$TONGUE"
draw-sheet set-pixel --frame 2 --x 27 --y 17 --color "$TONGUE"
draw-sheet set-pixel --frame 2 --x 28 --y 18 --color "$TONGUE"
draw-sheet line --frame 2 --x0 2 --y0 6 --x1 2 --y1 9 --color "$HEAD_DARK"
draw-sheet line --frame 2 --x0 2 --y0 22 --x1 2 --y1 25 --color "$HEAD_DARK"
draw-sheet fill-rect --frame 2 --x 18 --y 6 --width 3 --height 3 --color "$DARK"
draw-sheet set-pixel --frame 2 --x 19 --y 7 --color "$GLINT"
draw-sheet fill-rect --frame 2 --x 18 --y 23 --width 3 --height 3 --color "$DARK"
draw-sheet set-pixel --frame 2 --x 19 --y 24 --color "$GLINT"

# --- frame 3: chomp shut (teeth + impact sparks) ---
draw-sheet fill-rect --frame 3 --x 2 --y 7 --width 21 --height 18 --color "$HEAD"
draw-sheet fill-circle --frame 3 --cx 22 --cy 16 --r 9 --color "$HEAD"
draw-sheet line --frame 3 --x0 2 --y0 9 --x1 2 --y1 22 --color "$HEAD_DARK"
draw-sheet line --frame 3 --x0 6 --y0 24 --x1 26 --y1 24 --color "$HEAD_DARK"
draw-sheet fill-rect --frame 3 --x 18 --y 10 --width 3 --height 3 --color "$DARK"
draw-sheet set-pixel --frame 3 --x 19 --y 11 --color "$GLINT"
draw-sheet fill-rect --frame 3 --x 18 --y 19 --width 3 --height 3 --color "$DARK"
draw-sheet set-pixel --frame 3 --x 19 --y 20 --color "$GLINT"
draw-sheet line --frame 3 --x0 22 --y0 16 --x1 29 --y1 16 --color "$MOUTH"
draw-sheet set-pixel --frame 3 --x 23 --y 15 --color "$GLINT"
draw-sheet set-pixel --frame 3 --x 25 --y 15 --color "$GLINT"
draw-sheet set-pixel --frame 3 --x 27 --y 15 --color "$GLINT"
draw-sheet set-pixel --frame 3 --x 24 --y 17 --color "$GLINT"
draw-sheet set-pixel --frame 3 --x 26 --y 17 --color "$GLINT"
draw-sheet set-pixel --frame 3 --x 30 --y 11 --color "#5ef38caa"
draw-sheet set-pixel --frame 3 --x 31 --y 10 --color "#5ef38c66"
draw-sheet set-pixel --frame 3 --x 30 --y 21 --color "#5ef38caa"
draw-sheet set-pixel --frame 3 --x 31 --y 22 --color "#5ef38c66"

for f in 0 1 2 3; do
  draw-sheet render --actions "$WORK/frames/head-$f.actions.json" \
    --out "$OUT/head/head-$f.png" --width 32 --height 32
done

echo "snake sprites written to $OUT"
