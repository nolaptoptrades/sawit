import { TILE_H, TILE_W } from '../core/types';
import { PALETTE } from './terrainRenderer';

/**
 * Offscreen sprite-cache for static 64x32 isometric pixel-art tiles.
 * Eliminates ~80,000 per-frame fillRect calls for locked 60fps on mobile & desktop.
 */
export class TerrainTileCache {
  private cache = new Map<string, HTMLCanvasElement>();

  private bake(key: string, drawFn: (ctx: CanvasRenderingContext2D, ox: number, oy: number) => void): HTMLCanvasElement {
    const existing = this.cache.get(key);
    if (existing) return existing;

    const c = document.createElement('canvas');
    c.width = TILE_W;
    c.height = TILE_H + 10; // room for 8px extruded skirt
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    drawFn(ctx, TILE_W / 2, TILE_H / 2);
    this.cache.set(key, c);
    return c;
  }

  private drawDiamond(ctx: CanvasRenderingContext2D, ox: number, oy: number, top: string, left: string, right: string, stroke: string): void {
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;
    const sk = 8;

    ctx.fillStyle = left;
    ctx.beginPath();
    ctx.moveTo(ox - hw, oy);
    ctx.lineTo(ox, oy + hh);
    ctx.lineTo(ox, oy + hh + sk);
    ctx.lineTo(ox - hw, oy + sk);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = right;
    ctx.beginPath();
    ctx.moveTo(ox, oy + hh);
    ctx.lineTo(ox + hw, oy);
    ctx.lineTo(ox + hw, oy + sk);
    ctx.lineTo(ox, oy + hh + sk);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = top;
    ctx.beginPath();
    ctx.moveTo(ox, oy - hh);
    ctx.lineTo(ox + hw, oy);
    ctx.lineTo(ox, oy + hh);
    ctx.lineTo(ox - hw, oy);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private speckle(ctx: CanvasRenderingContext2D, ox: number, oy: number, seed: number, color: string, count: number): void {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const s1 = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
      const s2 = Math.sin(seed * 41.123 + i * 19.711) * 29311.1234;
      const u = (s1 - Math.floor(s1)) * 2 - 1;
      const v = (s2 - Math.floor(s2)) * 2 - 1;
      if (Math.abs(u) + Math.abs(v) > 0.85) continue;
      ctx.fillRect(Math.round(ox + u * 26), Math.round(oy + v * 12), 2, 2);
    }
  }

  getTile(key: string): HTMLCanvasElement {
    return this.bake(key, (ctx, ox, oy) => {
      switch (key) {
        case 'unowned_legal':
          this.drawDiamond(ctx, ox, oy, '#1c2b22', '#131d17', '#0f1712', '#26382c');
          break;
        case 'unowned_forest':
          this.drawDiamond(ctx, ox, oy, '#162820', '#0f1b16', '#0a1410', '#233b30');
          break;
        case 'soil_lat_hi':
          this.drawDiamond(ctx, ox, oy, PALETTE.latMid, PALETTE.latLow, PALETTE.latDeep, PALETTE.outline);
          this.speckle(ctx, ox, oy, 1, PALETTE.leafShadow, 10);
          this.speckle(ctx, ox, oy, 2, PALETTE.latHi, 8);
          break;
        case 'soil_lat_lo':
          this.drawDiamond(ctx, ox, oy, PALETTE.latHi, PALETTE.latLow, PALETTE.latDeep, PALETTE.outline);
          this.speckle(ctx, ox, oy, 3, PALETTE.latLow, 10);
          break;
        case 'soil_peat_wet':
          this.drawDiamond(ctx, ox, oy, PALETTE.peatMid, PALETTE.peatWet, PALETTE.peatDeep, PALETTE.outline);
          this.speckle(ctx, ox, oy, 4, PALETTE.peatWet, 12);
          break;
        case 'soil_peat_dry':
          this.drawDiamond(ctx, ox, oy, PALETTE.peatDry, PALETTE.peatWet, PALETTE.peatDeep, PALETTE.outline);
          this.speckle(ctx, ox, oy, 5, PALETTE.ink, 8);
          break;
        case 'road_good':
          this.drawDiamond(ctx, ox, oy, PALETTE.latMid, PALETTE.latLow, PALETTE.latDeep, PALETTE.outline);
          this.speckle(ctx, ox, oy, 6, PALETTE.gravel, 10);
          ctx.fillStyle = PALETTE.peatDeep;
          for (let i = -12; i <= 12; i += 4) {
            ctx.fillRect(Math.round(ox + i), Math.round(oy - 4 + i * 0.5), 3, 2);
            ctx.fillRect(Math.round(ox + i - 2), Math.round(oy + 3 + i * 0.5), 3, 2);
          }
          break;
        case 'road_mud':
          this.drawDiamond(ctx, ox, oy, PALETTE.peatWet, PALETTE.peatDeep, PALETTE.ink, PALETTE.outline);
          ctx.fillStyle = PALETTE.ink;
          for (let i = -12; i <= 12; i += 3) {
            ctx.fillRect(Math.round(ox + i), Math.round(oy - 4 + i * 0.5), 3, 3);
            ctx.fillRect(Math.round(ox + i - 2), Math.round(oy + 3 + i * 0.5), 3, 3);
          }
          ctx.fillStyle = PALETTE.waterMid;
          ctx.fillRect(Math.round(ox - 6), Math.round(oy - 5), 6, 2);
          ctx.fillRect(Math.round(ox + 2), Math.round(oy + 4), 6, 2);
          break;
        case 'parit_base':
          this.drawDiamond(ctx, ox, oy, PALETTE.peatDeep, PALETTE.peatWet, PALETTE.peatDeep, PALETTE.outline);
          ctx.fillStyle = PALETTE.waterMid;
          ctx.beginPath();
          ctx.moveTo(ox, oy - 10);
          ctx.lineTo(ox + 20, oy);
          ctx.lineTo(ox, oy + 10);
          ctx.lineTo(ox - 20, oy);
          ctx.closePath();
          ctx.fill();
          break;
        default:
          this.drawDiamond(ctx, ox, oy, PALETTE.latMid, PALETTE.latLow, PALETTE.latDeep, PALETTE.outline);
          break;
      }
    });
  }
}
