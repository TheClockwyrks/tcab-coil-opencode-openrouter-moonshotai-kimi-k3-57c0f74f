// proof.mjs — captures the proof-of-implementation artifacts into proof/:
//   proof/title.png, proof/gameplay.png, proof/game-over.png, proof/combo.webm
// Captured from the production build with the project-local Playwright.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const DIST = resolve("dist");
const PROOF = resolve("proof");
mkdirSync(PROOF, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".wav": "audio/wav" };
const server = createServer(async (req, res) => {
  let p = new URL(req.url, "http://x").pathname.replace(/^\/runs\/[^/]+\/build\//, "/");
  if (p.endsWith("/")) p += "index.html";
  try {
    const data = await readFile(join(DIST, p.replace(/^\/+/, "")));
    res.writeHead(200, { "content-type": MIME[extname(p)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const URL_ = `http://127.0.0.1:${port}/runs/proof/build/`;

const browser = await chromium.launch({ args: ["--no-sandbox"] });

// ---------------------------------------------------------------------------
// Stills: title, gameplay, game-over (one context, localStorage BEST = 640)
// ---------------------------------------------------------------------------
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("pageerror:", e.message));
await page.goto(URL_, { waitUntil: "load" });
await page.waitForFunction(() => window.__coil && window.__coil.version === 1);
await page.waitForTimeout(250);

// Build a real BEST of 640 through the real scoring path, then die.
await page.evaluate(() => {
  window.__coil.reset({ seed: 2026 });
  window.__coil.startRound();
  window.__coil.setScore(630);
  window.__coil.setSnake(
    [
      { col: 5, row: 5 },
      { col: 4, row: 5 },
      { col: 3, row: 5 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 6, row: 5 });
  window.__coil.step(1); // real eat: BEST resolves to 640
});

// --- game over: a finished round with final score 180 ----------------------
await page.evaluate(() => {
  window.__coil.startRound();
  window.__coil.setScore(180);
  window.__coil.setSnake(
    [
      { col: 8, row: 8 },
      { col: 9, row: 8 },
      { col: 10, row: 8 },
      { col: 10, row: 9 },
      { col: 9, row: 9 },
      { col: 8, row: 9 },
    ],
    "right", // head moves into the body segment at (9,8): fatal
  );
  window.__coil.step(1); // head into own body: fatal
});
await page.waitForTimeout(500); // let the panel fade in fully
await page.screenshot({ path: join(PROOF, "game-over.png") });
console.log("proof/game-over.png");

// --- title: back to the menu, BEST visible ----------------------------------
await page.evaluate(() => window.__coil.press("Escape"));
await page.waitForTimeout(250);
await page.screenshot({ path: join(PROOF, "title.png") });
console.log("proof/title.png");

// --- gameplay: a live round mid-play ----------------------------------------
await page.evaluate(() => {
  window.__coil.startRound();
  window.__coil.setSnake(
    [
      { col: 22, row: 5 },
      { col: 21, row: 5 },
      { col: 20, row: 5 },
      { col: 20, row: 6 },
      { col: 20, row: 7 },
      { col: 19, row: 7 },
      { col: 18, row: 7 },
      { col: 18, row: 8 },
      { col: 18, row: 9 },
      { col: 19, row: 9 },
      { col: 20, row: 9 },
      { col: 21, row: 9 },
      { col: 21, row: 10 },
      { col: 21, row: 11 },
      { col: 20, row: 11 },
      { col: 19, row: 11 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 25, row: 5 });
  window.__coil.setCombo(5, 2.9);
  window.__coil.setScore(180);
});
await page.waitForTimeout(200);
await page.screenshot({ path: join(PROOF, "gameplay.png") });
console.log("proof/gameplay.png");

// sanity: the produced WAVs decode in the browser
const decode = await page.evaluate(async () => {
  const names = performance.getEntriesByType("resource").map((e) => e.name);
  const wavs = names.filter((n) => n.endsWith(".wav"));
  const ac = new AudioContext();
  const out = [];
  for (const w of wavs) {
    const buf = await (await fetch(w)).arrayBuffer();
    const dec = await ac.decodeAudioData(buf.slice(0));
    out.push(`${w.split("/").pop()}: ${dec.duration.toFixed(2)}s`);
  }
  return out;
});
console.log("decoded audio:", decode.join(" | "));
await ctx.close();

// ---------------------------------------------------------------------------
// Clip: combo rises past x2 while the window bar drains.
// Recorded from the game canvas itself (captureStream + MediaRecorder ->
// video/webm), because headless screencast does not pick up canvas frames.
// ---------------------------------------------------------------------------
const vctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const vpage = await vctx.newPage();
await vpage.goto(URL_, { waitUntil: "load" });
await vpage.waitForFunction(() => window.__coil && window.__coil.version === 1);
await vpage.waitForTimeout(300);

// Start recording the canvas.
await vpage.evaluate(() => {
  const canvas = document.getElementById("game");
  const stream = canvas.captureStream(60);
  const rec = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp9", videoBitsPerSecond: 8_000_000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  window.__rec = { rec, chunks };
  rec.start(250);
});

// Start a round through the real menu path and play it live.
await vpage.keyboard.press("Enter");
await vpage.waitForTimeout(200);

// Greedy auto-player: steers toward the pellet each tick, avoiding death.
// Places pellets so the combo climbs x2 -> x3 -> x4 with visible bar drain.
await vpage.evaluate(() => {
  window.__coil.setPellet({ col: 20, row: 8 });
});
const steer = async () => {
  return await vpage.evaluate(() => {
    const s = window.__coil.snapshot();
    if (s.screen !== "playing") return s;
    const head = s.snake[0];
    const body = new Set(s.snake.slice(0, -1).map((c) => `${c.col},${c.row}`));
    const DIRS = {
      right: { col: 1, row: 0 },
      left: { col: -1, row: 0 },
      up: { col: 0, row: -1 },
      down: { col: 0, row: 1 },
    };
    const opp = { right: "left", left: "right", up: "down", down: "up" };
    const safe = (d) => {
      const n = { col: head.col + DIRS[d].col, row: head.row + DIRS[d].row };
      return (
        d !== opp[s.dir] &&
        n.col >= 1 && n.col <= 28 && n.row >= 1 && n.row <= 16 &&
        !body.has(`${n.col},${n.row}`)
      );
    };
    const p = s.pellet;
    const prefs = [];
    if (p) {
      if (p.col > head.col) prefs.push("right");
      if (p.col < head.col) prefs.push("left");
      if (p.row > head.row) prefs.push("down");
      if (p.row < head.row) prefs.push("up");
    }
    prefs.push(s.dir, "up", "down", "left", "right");
    for (const d of prefs) {
      if (safe(d)) {
        if (d !== s.dir) window.__coil.press(`Arrow${d[0].toUpperCase()}${d.slice(1)}`);
        return s;
      }
    }
    return s;
  });
};

// Phase 1: chase pellets; whenever the combo stalls at 1, drop the next
// pellet close so the chain climbs past x2 quickly.
let comboMax = 1;
for (let i = 0; i < 90; i++) {
  const s = await steer();
  comboMax = Math.max(comboMax, s.combo ?? 1);
  if (s.screen !== "playing") break;
  if ((s.combo ?? 1) >= 4) break;
  // keep pellets within a short run so the multiplier climbs fast
  if (s.pellet) {
    const d = Math.abs(s.pellet.col - s.snake[0].col) + Math.abs(s.pellet.row - s.snake[0].row);
    if (d > 7) {
      await vpage.evaluate(() => {
        const s2 = window.__coil.snapshot();
        const h = s2.snake[0];
        const DIRS = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] };
        const [dc, dr] = DIRS[s2.dir];
        const body = new Set(s2.snake.map((c) => `${c.col},${c.row}`));
        for (let ahead = 4; ahead >= 2; ahead--) {
          const c = { col: h.col + dc * ahead, row: h.row + dr * ahead };
          if (c.col >= 1 && c.col <= 28 && c.row >= 1 && c.row <= 16 && !body.has(`${c.col},${c.row}`)) {
            window.__coil.setPellet(c);
            return;
          }
        }
      });
    }
  }
  await vpage.waitForTimeout(128);
}
console.log("combo reached:", comboMax);

// Phase 2: one longer run so the window bar visibly drains, then a final eat.
await vpage.evaluate(() => {
  const s = window.__coil.snapshot();
  const h = s.snake[0];
  const far = h.row <= 8 ? { col: 25, row: 14 } : { col: 4, row: 3 };
  window.__coil.setPellet(far);
});
for (let i = 0; i < 60; i++) {
  const s = await steer();
  if (s.screen !== "playing") break;
  await vpage.waitForTimeout(128);
}
await vpage.waitForTimeout(600);

// Stop recording and save proof/combo.webm.
const b64 = await vpage.evaluate(async () => {
  const { rec, chunks } = window.__rec;
  await new Promise((r) => {
    rec.onstop = r;
    rec.stop();
  });
  const blob = new Blob(chunks, { type: "video/webm" });
  const buf = await blob.arrayBuffer();
  let bin = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
});
const { writeFile } = await import("node:fs/promises");
await writeFile(join(PROOF, "combo.webm"), Buffer.from(b64, "base64"));
console.log("proof/combo.webm");

await vpage.close();
await vctx.close();

await browser.close();
server.close();
console.log("proof complete");
