/**
 * Coil — produced-asset loading.
 *
 * The snake sprites and audio WAVs are committed files under assets/, produced
 * once with the on-PATH generation tools (see tools/). Vite resolves their
 * URLs here at build time and emits them page-relative (base "./"), so the
 * game works served from any base path.
 */

const pngUrls = import.meta.glob("../assets/snake/**/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const wavUrls = import.meta.glob("../assets/audio/*.wav", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

function pick(urls: Record<string, string>, suffix: string): string {
  for (const [path, url] of Object.entries(urls)) {
    if (path.endsWith(suffix)) return url;
  }
  throw new Error(`asset not found: ${suffix}`);
}

export interface SpriteSet {
  /** Head frames, authored facing right: 0 rest, 1 open, 2 wide, 3 chomp. */
  head: HTMLImageElement[];
  bodyStraight: HTMLImageElement;
  bodyCorner: HTMLImageElement;
  tail: HTMLImageElement;
}

export interface AudioUrls {
  eat: string;
  comboUp: string;
  death: string;
  music: string;
}

export const audioUrls: AudioUrls = {
  eat: pick(wavUrls, "eat.wav"),
  comboUp: pick(wavUrls, "combo-up.wav"),
  death: pick(wavUrls, "death.wav"),
  music: pick(wavUrls, "music-loop.wav"),
};

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load image: ${url}`));
    img.src = url;
  });
}

export async function loadSprites(): Promise<SpriteSet> {
  const headFiles = ["head/head-0.png", "head/head-1.png", "head/head-2.png", "head/head-3.png"];
  const [head, bodyStraight, bodyCorner, tail] = await Promise.all([
    Promise.all(headFiles.map((f) => loadImage(pick(pngUrls, f)))),
    loadImage(pick(pngUrls, "body-straight.png")),
    loadImage(pick(pngUrls, "body-corner.png")),
    loadImage(pick(pngUrls, "tail.png")),
  ]);
  return { head, bodyStraight, bodyCorner, tail };
}
