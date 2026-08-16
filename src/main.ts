/**
 * Coil — bootstrap: wires the simulation, renderer, audio, keyboard, and the
 * window.__coil API together, and runs the frame loop.
 *
 * The loop only renders and feeds wall-clock time to the fixed-step update
 * (when autoStep is on); the simulation itself lives in sim.ts and advances
 * in exact 125 ms ticks, decoupled from rendering.
 */

import { Game } from "./sim";
import { Renderer } from "./renderer";
import { AudioManager } from "./audio";
import { loadSprites } from "./assets";
import { installApi } from "./api";
import { TICK_MS } from "./constants";

async function boot(): Promise<void> {
  const canvas = document.getElementById("game") as HTMLCanvasElement | null;
  if (!canvas) throw new Error("missing #game canvas");

  const sprites = await loadSprites();
  const game = new Game();
  const renderer = new Renderer(canvas, sprites);
  const audio = new AudioManager();
  installApi(game);
  game.keyHook = () => audio.unlock(); // first interaction unlocks audio

  // Real keyboard feeds the same handler the debug API injects into.
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    game.pressKey(e.code);
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
  });
  window.addEventListener("pointerdown", () => audio.unlock());
  window.addEventListener("resize", () => renderer.fit());

  // Presentation side-effects of simulation events.
  const drainEvents = (now: number) => {
    for (const ev of game.pendingEvents) {
      if (ev.ate) {
        renderer.triggerBite(now);
        if (ev.pelletCell) renderer.addPopup(ev.pelletCell, `+${ev.points}`, now);
        audio.play("eat");
        if (ev.comboUp) audio.play("comboUp", 0.06);
      }
      if (ev.died) {
        renderer.triggerDeath(now);
        audio.play("death");
      }
    }
    game.pendingEvents.length = 0;
  };

  let last = performance.now();
  let acc = 0;
  let lastMuted = game.muted;
  const frame = (now: number) => {
    const dt = Math.min(500, now - last);
    last = now;
    if (game.autoStep && game.screen === "playing" && !game.ended) {
      acc += dt;
      let steps = 0;
      while (acc >= TICK_MS && steps < 40) {
        game.tick();
        acc -= TICK_MS;
        steps++;
      }
      if (steps === 40) acc = 0; // dropped time after a long stall
    }
    drainEvents(now);
    if (game.muted !== lastMuted) {
      lastMuted = game.muted;
      audio.setMuted(game.muted);
    }
    renderer.render(game, now);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void boot();
