export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
  layer: string;
}

export interface SpriteAtlasData {
  meta: {
    image: string;
    size: { w: number; h: number };
    paletteSize: number;
    palette: string[];
    spriteCount: number;
  };
  frames: Record<string, AtlasFrame>;
}

/**
 * Runtime loader for build-sprites.py output (./assets/atlas.json + spritesheet.png).
 * Gracefully degrades to procedural Canvas 2D drawing if the atlas hasn't been built yet.
 */
export class SpriteAtlas {
  private image: HTMLImageElement | null = null;
  private frames: Record<string, AtlasFrame> = {};
  public ready = false;

  async load(basePath = './assets'): Promise<boolean> {
    try {
      const res = await fetch(`${basePath}/atlas.json`, { cache: 'no-cache' });
      if (!res.ok) return false;
      const data = (await res.json()) as SpriteAtlasData;
      const img = new Image();
      img.decoding = 'async';

      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('spritesheet load failed'));
        img.src = `${basePath}/${data.meta.image}`;
      });

      this.image = img;
      this.frames = data.frames ?? {};
      this.ready = true;
      return true;
    } catch {
      this.ready = false;
      return false;
    }
  }

  has(key: string): boolean {
    return this.ready && this.image !== null && Boolean(this.frames[key]);
  }

  /**
   * Draws a sprite anchored at world screen coordinate (sx, sy) with nearest-neighbor crispness.
   * Returns true if the sprite existed and was drawn.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    key: string,
    sx: number,
    sy: number,
    zoom: number
  ): boolean {
    if (!this.image || !this.ready) return false;
    const f = this.frames[key];
    if (!f) return false;

    const prevSmoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;

    const dw = f.w * zoom;
    const dh = f.h * zoom;
    const dx = Math.round(sx - f.anchorX * zoom);
    const dy = Math.round(sy - f.anchorY * zoom);

    ctx.drawImage(this.image, f.x, f.y, f.w, f.h, dx, dy, dw, dh);
    ctx.imageSmoothingEnabled = prevSmoothing;
    return true;
  }
}
