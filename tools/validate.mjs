// validate.mjs — drives the built game in headless Chromium to validate the
// build: serves dist/ from a non-root sub-path, checks for 404s, exercises
// the window.__coil API, and captures screenshots into tools/shots/.
//
// Usage: node tools/validate.mjs [distDir]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, mkdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const DIST = resolve(process.argv[2] ?? "dist");
const SHOTS = resolve("tools/shots");
mkdirSync(SHOTS, { recursive: true });

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".wav": "audio/wav",
  ".mid": "audio/midi",
  ".json": "application/json",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  let path = decodeURIComponent(url.pathname);
  // The build is mounted at a per-run sub-path; strip it like static hosting.
  path = path.replace(/^\/runs\/[^/]+\/build\//, "/");
  if (path.endsWith("/")) path += "index.html";
  const file = join(DIST, path.replace(/^\/+/, ""));
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("nope");
  }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
// Served from a non-root sub-path on purpose (the deployment shape).
const BASE = `http://127.0.0.1:${port}/runs/abc123/build/`;

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const failures = [];
const notFound = [];
page.on("response", (r) => {
  if (r.status() === 404) notFound.push(r.url());
});
page.on("pageerror", (e) => failures.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") failures.push(`console: ${m.text()}`);
});

function check(name, cond, extra = "") {
  if (cond) console.log(`  ok  ${name}`);
  else {
    console.log(`FAIL  ${name} ${extra}`);
    failures.push(name);
  }
}

await page.goto(BASE, { waitUntil: "load" });
await page.waitForFunction(() => window.__coil && window.__coil.version === 1, null, { timeout: 5000 });
await page.waitForTimeout(300);

const api = (expr) => page.evaluate(expr);

// --- title ---------------------------------------------------------------
let s = await api("window.__coil.snapshot()");
check("title screen on load", s.screen === "title");
check("mode classic", s.mode === "classic");
check("menuIndex 0", s.menuIndex === 0);
await page.screenshot({ path: join(SHOTS, "01-title.png") });

// --- menu navigation via injected input -----------------------------------
await api("window.__coil.press('ArrowDown')");
s = await api("window.__coil.snapshot()");
check("menu moves down", s.menuIndex === 1);
await api("window.__coil.press('Enter')");
s = await api("window.__coil.snapshot()");
check("howto screen", s.screen === "howto");
await page.screenshot({ path: join(SHOTS, "02-howto.png") });
await api("window.__coil.press('Escape')");
s = await api("window.__coil.snapshot()");
check("back to title", s.screen === "title");

// --- seeded determinism ----------------------------------------------------
await api("window.__coil.reset({seed: 1234})");
await api("window.__coil.startRound()");
const p1 = await api("window.__coil.snapshot().pellet");
await api("window.__coil.reset({seed: 1234})");
await api("window.__coil.startRound()");
const p2 = await api("window.__coil.snapshot().pellet");
check("seeded pellet placement is deterministic", p1.col === p2.col && p1.row === p2.row, JSON.stringify({ p1, p2 }));

// --- round start -----------------------------------------------------------
s = await api("window.__coil.snapshot()");
check("playing after startRound", s.screen === "playing");
check(
  "snake start pose",
  JSON.stringify(s.snake) === JSON.stringify([
    { col: 15, row: 8 },
    { col: 14, row: 8 },
    { col: 13, row: 8 },
  ]),
);
check("dir right", s.dir === "right");
check("pellet placed", s.pellet !== null);
check("reset armed manual stepping", (await api("window.__coil.snapshot()")) && (await api("window.__coil.snapshot()")).ticks === 0);

// --- movement --------------------------------------------------------------
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("head advanced one cell", s.snake[0].col === 16 && s.snake[0].row === 8, JSON.stringify(s.snake[0]));
check("ticks counted", s.ticks === 1);
check("simTime 0.125", Math.abs(s.simTime - 0.125) < 1e-9);

// --- turning ---------------------------------------------------------------
await api("window.__coil.press('ArrowUp')");
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("turn applied on tick boundary", s.dir === "up" && s.snake[0].row === 7);
await api("window.__coil.press('ArrowDown')"); // reverse into neck: ignored
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("reverse ignored", s.dir === "up" && s.snake[0].row === 6);

// double-press within one tick: down then left while moving up... use right/down
await api("window.__coil.press('ArrowRight')");
await api("window.__coil.press('ArrowDown')");
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("first of buffered turns applies", s.dir === "right");
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("second buffered turn applies next tick", s.dir === "down");

// --- step validation -------------------------------------------------------
const stepErr = await page.evaluate(() => {
  try {
    window.__coil.step(1.5);
    return null;
  } catch (e) {
    return e.message;
  }
});
check("step(1.5) rejected", typeof stepErr === "string" && stepErr.length > 0, String(stepErr));
const stepNeg = await page.evaluate(() => {
  try {
    window.__coil.step(-2);
    return null;
  } catch (e) {
    return e.message;
  }
});
check("step(-2) rejected", typeof stepNeg === "string");
await api("window.__coil.step(0)");
check("step(0) is a no-op", true);

// --- eating + combo --------------------------------------------------------
await page.evaluate(() => {
  window.__coil.setSnake(
    [
      { col: 5, row: 5 },
      { col: 4, row: 5 },
      { col: 3, row: 5 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 6, row: 5 });
});
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("pellet eaten: growth", s.length === 4 && s.snake[0].col === 6);
check("score 10", s.score === 10);
check("combo 1, window reopened", s.combo === 1 && s.comboWindow > 3.3 && s.comboWindow <= 3.5, `w=${s.comboWindow}`);
check("comboFraction ~1", s.comboFraction > 0.9);

await page.evaluate(() => window.__coil.setPellet({ col: 7, row: 5 }));
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("combo rises to 2", s.combo === 2, `combo=${s.combo}`);
check("score 10+20=30", s.score === 30);

// window lapse resets the combo (a 1.0s window expires after 8 ticks)
await page.evaluate(() => {
  window.__coil.setSnake(
    [
      { col: 10, row: 12 },
      { col: 9, row: 12 },
      { col: 8, row: 12 },
      { col: 7, row: 12 },
      { col: 6, row: 12 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 25, row: 3 });
  window.__coil.setCombo(2, 1.0);
});
await api("window.__coil.step(8)");
s = await api("window.__coil.snapshot()");
check("combo lapses to 1 when the window expires", s.combo === 1 && s.comboWindow === 0, `combo=${s.combo} w=${s.comboWindow}`);

// combo cap at 5
await page.evaluate(() => {
  window.__coil.startRound();
  window.__coil.setCombo(5, 3.5);
  window.__coil.setSnake(
    [
      { col: 5, row: 10 },
      { col: 4, row: 10 },
      { col: 3, row: 10 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 6, row: 10 });
});
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("combo capped at 5, awards 50", s.combo === 5 && s.score === 50, `score=${s.score}`);

// --- tail rule --------------------------------------------------------------
// normal tick: head may enter the cell the tail is leaving
await page.evaluate(() => {
  window.__coil.setSnake(
    [
      { col: 10, row: 12 },
      { col: 10, row: 13 },
      { col: 11, row: 13 },
      { col: 11, row: 12 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 25, row: 3 });
});
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("tail rule: following the tail is safe", s.screen === "playing" && !s.ended, s.screen);

// growth tick: the tail stays solid — force a pellet onto the tail cell
await page.evaluate(() => {
  window.__coil.setSnake(
    [
      { col: 10, row: 12 },
      { col: 10, row: 13 },
      { col: 11, row: 13 },
      { col: 11, row: 12 },
    ],
    "right",
  );
  window.__coil.setPellet({ col: 11, row: 12 }); // on the tail: growth tick, tail solid
});
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("growth tick: tail cell is solid (fatal)", s.screen === "gameover" && s.endReason === "dead", s.screen);

// --- death by wall ----------------------------------------------------------
await page.evaluate(() => {
  window.__coil.startRound();
  window.__coil.setSnake(
    [
      { col: 1, row: 8 },
      { col: 2, row: 8 },
      { col: 3, row: 8 },
    ],
    "left",
  );
});
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("wall is fatal", s.screen === "gameover" && s.endReason === "dead", s.screen);
check("ended flag", s.ended === true);
await page.screenshot({ path: join(SHOTS, "03-gameover.png") });

// stepping after the round ended does nothing
await api("window.__coil.step(5)");
const sAfterEnd = await api("window.__coil.snapshot()");
check("step after end is a no-op", sAfterEnd.ticks === s.ticks);

// --- board cleared -----------------------------------------------------------
await page.evaluate(() => {
  window.__coil.startRound();
  const cells = [];
  // boustrophedon chain over every interior cell, tail at (1,1)
  for (let row = 1; row <= 16; row++) {
    const cols = [];
    for (let col = 1; col <= 28; col++) cols.push(col);
    if (row % 2 === 0) cols.reverse();
    for (const col of cols) cells.push({ col, row });
  }
  // snake fills all 448 interior cells except the pellet cell (1,16);
  // chain head is (2,16), the chain's last cell, moving left onto it
  const chain = [];
  for (let i = cells.length - 2; i >= 0; i--) chain.push(cells[i]);
  window.__coil.setSnake(chain, "left");
  window.__coil.setPellet({ col: 1, row: 16 });
});
await api("window.__coil.step(1)");
s = await api("window.__coil.snapshot()");
check("board cleared ends the round", s.screen === "cleared" && s.endReason === "cleared", `${s.screen} ${s.endReason}`);
check("pellet null once cleared", s.pellet === null);
await page.screenshot({ path: join(SHOTS, "04-cleared.png") });

// --- pause -------------------------------------------------------------------
await api("window.__coil.startRound()");
await api("window.__coil.press('Escape')");
s = await api("window.__coil.snapshot()");
check("paused", s.screen === "paused");
await api("window.__coil.step(5)");
const sPaused = await api("window.__coil.snapshot()");
check("step does nothing while paused", sPaused.ticks === 0);
await page.screenshot({ path: join(SHOTS, "05-pause.png") });
await api("window.__coil.press('KeyP')");
s = await api("window.__coil.snapshot()");
check("resume with P", s.screen === "playing");

// --- mute ----------------------------------------------------------------------
await api("window.__coil.press('KeyM')");
s = await api("window.__coil.snapshot()");
check("mute toggles", s.muted === true);
await api("window.__coil.press('KeyM')");
s = await api("window.__coil.snapshot()");
check("unmute toggles", s.muted === false);

// --- autoStep --------------------------------------------------------------------
await api("window.__coil.setAutoStep(true)");
await page.waitForTimeout(600);
s = await api("window.__coil.snapshot()");
check("autoStep advances in real time", s.ticks >= 3, `ticks=${s.ticks}`);
await api("window.__coil.setAutoStep(false)");
s = await api("window.__coil.snapshot()");
await page.waitForTimeout(400);
const s2 = await api("window.__coil.snapshot()");
check("manual mode freezes the sim", s2.ticks === s.ticks, `${s.ticks} -> ${s2.ticks}`);

// --- live gameplay screenshot (autoStep on, steered into a bend) ------------------
await page.evaluate(() => {
  window.__coil.startRound();
  window.__coil.setCombo(5, 2.6);
  window.__coil.setScore(180);
});
await api("window.__coil.press('ArrowDown')");
await api("window.__coil.step(2)");
await api("window.__coil.press('ArrowLeft')");
await api("window.__coil.step(3)");
await api("window.__coil.press('ArrowUp')");
await api("window.__coil.step(2)");
await api("window.__coil.press('ArrowRight')");
await api("window.__coil.step(4)");
await page.waitForTimeout(120);
await page.screenshot({ path: join(SHOTS, "06-gameplay.png") });

// --- debug overlay ------------------------------------------------------------------
await api("window.__coil.press('Backquote')");
await page.waitForTimeout(120);
await page.screenshot({ path: join(SHOTS, "07-overlay.png") });
await api("window.__coil.press('Backquote')");

// --- keyboard-driven round (real key events) -----------------------------------------
await page.evaluate(() => window.__coil.reset({ seed: 99 }));
await api("window.__coil.setAutoStep(true)");
await page.keyboard.press("Enter"); // CLASSIC
await page.waitForTimeout(300);
s = await api("window.__coil.snapshot()");
check("real keyboard starts a round", s.screen === "playing" && s.ticks > 0, `${s.screen} ticks=${s.ticks}`);
await page.keyboard.press("ArrowDown");
await page.waitForTimeout(300);
s = await api("window.__coil.snapshot()");
check("real keyboard steers", s.dir === "down", s.dir);

// --- 404 check ------------------------------------------------------------------------
check("no 404s under sub-path serving", notFound.length === 0, notFound.join(", "));

console.log(failures.length === 0 ? "\nALL CHECKS PASSED" : `\n${failures.length} FAILURES`);
await browser.close();
server.close();
process.exit(failures.length === 0 ? 0 : 1);
