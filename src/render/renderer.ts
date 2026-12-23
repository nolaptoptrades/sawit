import { CameraState, GRID_SIZE, GameState, PARCEL_SIZE, TILE_H, TILE_W, Tile } from '../core/types';
import { gridToScreen } from '../core/iso';
import { SpriteAtlas } from './atlas';
import { getTerrainColors } from './colors';
import { TerrainTileCache } from './tileCache';

export interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

/**
 * High-performance 2:1 isometric renderer backed by an offscreen TerrainTileCache.
 * Blits pre-baked 64x42 diamond tiles via drawImage() for locked 60fps on mobile & desktop.
 */
export class IsometricRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private atlas: SpriteAtlas;
  private tileCache = new TerrainTileCache();
  private popups: FloatingPopup[] = [];

  constructor(canvas: HTMLCanvasElement, atlas: SpriteAtlas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.atlas = atlas;
    this.resize(canvas);
  }

  resize(canvas: HTMLCanvasElement): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    canvas.width = Math.round(this.width * dpr);
    canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  spawnPopup(gx: number, gy: number, text: string, color = '#4ade80'): void {
    this.popups.push({ x: gx, y: gy, text, color, life: 1.4, maxLife: 1.4 });
    if (this.popups.length > 24) this.popups.shift();
  }

  getSize(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  private getTileCacheKey(tile: Tile, rainfallMm: number): string {
    if (!tile.owned) {
      return tile.legality === 'protected_forest' ? 'unowned_forest' : 'unowned_legal';
    }
    if (tile.structure === 'parit') return 'parit_base';
    if (tile.structure === 'road' || tile.structure === 'mill_gate') {
      return tile.roadCondition < 48 || (rainfallMm > 55 && tile.roadCondition < 72)
        ? 'road_mud'
        : 'road_good';
    }
    if (tile.isPeatland) return tile.waterLevel < 38 ? 'soil_peat_dry' : 'soil_peat_wet';
    return tile.soilFertility >= 58 ? 'soil_lat_hi' : 'soil_lat_lo';
  }

  private getPalmSpriteKey(tile: Tile): string | null {
    const p = tile.palm;
    if (!p) return null;
    if (p.stage === 'nursery') return p.ageDays < 180 ? 'palm_stage_nursery_0' : 'palm_stage_nursery_1';
    if (p.stage === 'tbm') return p.ageDays < 730 ? 'palm_stage_tbm_y1' : p.ageDays < 1095 ? 'palm_stage_tbm_y2' : 'palm_stage_tbm_y3';
    if (p.stage === 'tm') return p.ageDays < 365 * 8 ? 'palm_stage_tm_young' : p.ageDays < 365 * 18 ? 'palm_stage_tm_peak' : 'palm_stage_tm_old';
    return 'palm_stage_senescent';
  }

  render(state: GameState, camera: CameraState, timeSec: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#0c1611';
    ctx.fillRect(0, 0, this.width, this.height);

    const z = camera.zoom;
    const hw = (TILE_W / 2) * z;
    const hh = (TILE_H / 2) * z;
    const tw = TILE_W * z;
    const thFull = (TILE_H + 10) * z;
    const skirt = 8 * z;

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = state.grid[y][x];
        const p = gridToScreen(x, y, camera, this.width, this.height);
        if (p.x + hw < -48 || p.x - hw > this.width + 48 || p.y + hh < -96 || p.y - hh > this.height + 96) {
          continue;
        }

        if (state.overlay === 'normal') {
          const img = this.tileCache.getTile(this.getTileCacheKey(tile, state.rainfallMm));
          ctx.drawImage(img, Math.round(p.x - hw), Math.round(p.y - hh), Math.ceil(tw), Math.ceil(thFull));

          // Subtle animated ripple shimmer on parit trenches only
          if (tile.owned && tile.structure === 'parit') {
            const shift = ((timeSec * 14 + x * 5 + y * 7) % 12) - 6;
            ctx.fillStyle = '#bae6fd';
            ctx.fillRect(Math.round(p.x + shift * z - 4 * z), Math.round(p.y - z), Math.ceil(8 * z), Math.ceil(2 * z));
          }

          // Subtle parcel boundary highlight so expandable plots read clearly
          if (x % PARCEL_SIZE === 0 || y % PARCEL_SIZE === 0) {
            ctx.strokeStyle = tile.owned ? 'rgba(74, 222, 128, 0.25)' : 'rgba(148, 163, 184, 0.18)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            if (x % PARCEL_SIZE === 0) {
              ctx.moveTo(p.x, p.y - hh);
              ctx.lineTo(p.x - hw, p.y);
            }
            if (y % PARCEL_SIZE === 0) {
              ctx.moveTo(p.x, p.y - hh);
              ctx.lineTo(p.x + hw, p.y);
            }
            ctx.stroke();
          }

          if (tile.owned && tile.legality === 'protected_forest' && tile.cleared) {
            this.drawDiamondOutline(p.x, p.y, hw * 0.88, hh * 0.88, '#ef4444', Math.max(1.2, 1.4 * z));
          }
        } else {
          this.drawOverlayDiamond(tile, p.x, p.y, hw, hh, skirt, state, z);
        }

        if (tile.owned) {
          this.drawTileContent(tile, p.x, p.y, hw, hh, z, timeSec);
        } else if (x % PARCEL_SIZE === 4 && y % PARCEL_SIZE === 4) {
          // Compact lock / parcel label at center of unowned 8x8 plots
          ctx.fillStyle = tile.legality === 'protected_forest' ? '#f87171' : '#94a3b8';
          ctx.font = `bold ${Math.max(9, Math.round(10 * z))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(tile.legality === 'protected_forest' ? 'FOREST' : 'BUY/RENT', p.x, p.y + 3);
        }
      }
    }

    this.drawTrucks(state, camera, z, timeSec);

    if (state.hoverTile) {
      const hp = gridToScreen(state.hoverTile.x, state.hoverTile.y, camera, this.width, this.height);
      this.drawDiamondOutline(hp.x, hp.y, hw, hh, 'rgba(255,255,255,0.65)', 1.4);
    }
    if (state.selectedTile) {
      const sp = gridToScreen(state.selectedTile.x, state.selectedTile.y, camera, this.width, this.height);
      this.drawDiamondOutline(sp.x, sp.y, hw, hh, '#fbbf24', 2.4);
    }

    if (state.rainfallMm > 42) this.drawRain(state.rainfallMm, timeSec);

    if (state.hazeLevel > 8) {
      const alpha = Math.min(0.42, (state.hazeLevel / 100) * 0.45);
      ctx.fillStyle = `rgba(180, 140, 88, ${alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Floating popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= 0.016;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      const sp = gridToScreen(pop.x, pop.y, camera, this.width, this.height);
      const t = 1 - pop.life / pop.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0c1410';
      ctx.fillText(pop.text, sp.x + 1, sp.y - 24 * z - t * 26 + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, sp.x, sp.y - 24 * z - t * 26);
      ctx.restore();
    }
  }

  private drawOverlayDiamond(
    tile: Tile,
    cx: number,
    cy: number,
    hw: number,
    hh: number,
    skirt: number,
    state: GameState,
    z: number
  ): void {
    const ctx = this.ctx;
    const colors = getTerrainColors(tile, state.overlay);
    ctx.fillStyle = colors.left;
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh + skirt);
    ctx.lineTo(cx - hw, cy + skirt);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = colors.right;
    ctx.beginPath();
    ctx.moveTo(cx, cy + hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx + hw, cy + skirt);
    ctx.lineTo(cx, cy + hh + skirt);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = tile.owned ? colors.top : '#16201a';
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = Math.max(0.6, 0.8 * z);
    ctx.stroke();
  }

  private drawTileContent(tile: Tile, cx: number, cy: number, hw: number, hh: number, z: number, timeSec: number): void {
    const ctx = this.ctx;

    if (!tile.cleared) {
      const fKey = tile.legality === 'protected_forest' ? 'tile_forest_protected_canopy' : 'tile_forest_legal_uncleared';
      if (this.atlas.draw(ctx, fKey, cx, cy, z)) return;
      ctx.fillStyle = tile.legality === 'protected_forest' ? '#14532d' : '#1f5e3b';
      ctx.beginPath();
      ctx.arc(cx, cy - 8 * z, 8 * z, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (tile.structure === 'mill_gate') {
      if (this.atlas.draw(ctx, 'building_mill_gate', cx, cy, z)) return;
      ctx.fillStyle = '#d97706';
      ctx.fillRect(cx - 10 * z, cy - 16 * z, 20 * z, 16 * z);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `bold ${Math.max(8, Math.round(7 * z))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('GATE', cx, cy - 5 * z);
      return;
    }

    if (tile.structure === 'office') {
      if (this.atlas.draw(ctx, 'building_estate_office', cx, cy, z)) return;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(cx - 9 * z, cy - 12 * z, 18 * z, 12 * z);
      ctx.fillStyle = '#0c4a6e';
      ctx.fillRect(cx - 11 * z, cy - 16 * z, 22 * z, 5 * z);
      return;
    }

    if (tile.fireIntensity > 0) {
      const f = Math.sin(timeSec * 12 + tile.x * 3 + tile.y * 5) * 2 * z;
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.moveTo(cx - 7 * z, cy + 2 * z);
      ctx.lineTo(cx, cy - 14 * z - f);
      ctx.lineTo(cx + 7 * z, cy + 2 * z);
      ctx.closePath();
      ctx.fill();
    }

    const palm = tile.palm;
    if (!palm) return;

    const pKey = this.getPalmSpriteKey(tile);
    if (!pKey || !this.atlas.draw(ctx, pKey, cx, cy, z)) {
      if (palm.stage === 'nursery') {
        ctx.fillStyle = '#65a30d';
        ctx.fillRect(cx - 5 * z, cy - 4 * z, 4 * z, 4 * z);
        ctx.fillRect(cx + 1 * z, cy - 2 * z, 4 * z, 4 * z);
      } else {
        const th = (palm.stage === 'tbm' ? 10 : palm.stage === 'tm' ? 20 : 23) * z;
        ctx.strokeStyle = '#573619';
        ctx.lineWidth = Math.max(2, 3.2 * z);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy - th);
        ctx.stroke();

        ctx.fillStyle = palm.stage === 'senescent' ? '#facc15' : palm.stage === 'tbm' ? '#65a30d' : '#22c55e';
        ctx.beginPath();
        ctx.arc(cx, cy - th, (palm.stage === 'tbm' ? 7 : 10) * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (palm.yieldReadyKg >= 100) {
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.arc(cx + 4 * z, cy - 16 * z, 3.4 * z, 0, Math.PI * 2);
      ctx.fill();
    }
    if (palm.stage === 'senescent') {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx - 5 * z, cy - 23 * z, 3 * z, 0, Math.PI * 2);
      ctx.fill();
    }
    void hw;
    void hh;
  }

  private drawTrucks(state: GameState, camera: CameraState, z: number, timeSec: number): void {
    const ctx = this.ctx;
    const active = state.trucks.filter((t) => t.status !== 'idle');
    active.forEach((truck, idx) => {
      const roadX = truck.status === 'returning' ? 8 + truck.tripProgress * 4 : 12 - truck.tripProgress * 4;
      const pos = gridToScreen(roadX, 12, camera, this.width, this.height);
      const yOffset = (idx % 2) * 3 * z - 5 * z;
      ctx.fillStyle = truck.ownership === 'owned' ? '#0ea5e9' : '#d97706';
      ctx.fillRect(pos.x - 8 * z, pos.y + yOffset - 6 * z, 16 * z, 8 * z);
      if (truck.status === 'broken_down') {
        const puff = (timeSec * 12) % 8;
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y + yOffset - (12 + puff) * z, 4 * z, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private drawDiamondOutline(cx: number, cy: number, hw: number, hh: number, stroke: string, lineWidth: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  private drawRain(rainfallMm: number, timeSec: number): void {
    const ctx = this.ctx;
    const count = Math.min(70, Math.round(rainfallMm * 0.7));
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const rx = ((i * 73 + timeSec * 180) % (this.width + 80)) - 40;
      const ry = ((i * 97 + timeSec * 460) % (this.height + 60)) - 30;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 7, ry + 18);
    }
    ctx.stroke();
  }
}
