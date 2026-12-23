import { CameraState, GRID_SIZE, GameState, TILE_H, TILE_W, Tile } from '../core/types';
import { gridToScreen } from '../core/iso';
import { SpriteAtlas } from './atlas';
import { getTerrainColors } from './colors';
import { renderProceduralTerrainTile } from './terrainRenderer';

export interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export class IsometricRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private atlas: SpriteAtlas;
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

  private getParitAxis(state: GameState, x: number, y: number): 'ew' | 'ns' | 'cross' {
    const ew =
      (x > 0 && state.grid[y][x - 1].structure === 'parit') ||
      (x < GRID_SIZE - 1 && state.grid[y][x + 1].structure === 'parit');
    const ns =
      (y > 0 && state.grid[y - 1][x].structure === 'parit') ||
      (y < GRID_SIZE - 1 && state.grid[y + 1][x].structure === 'parit');
    if (ew && ns) return 'cross';
    if (ns) return 'ns';
    return 'ew';
  }

  private getPalmSpriteKey(tile: Tile): string | null {
    const p = tile.palm;
    if (!p) return null;
    if (p.stage === 'nursery') {
      return p.ageDays < 180 ? 'palm_stage_nursery_0' : 'palm_stage_nursery_1';
    }
    if (p.stage === 'tbm') {
      if (p.ageDays < 730) return 'palm_stage_tbm_y1';
      if (p.ageDays < 1095) return 'palm_stage_tbm_y2';
      return 'palm_stage_tbm_y3';
    }
    if (p.stage === 'tm') {
      if (p.ageDays < 365 * 8) return 'palm_stage_tm_young';
      if (p.ageDays < 365 * 18) return 'palm_stage_tm_peak';
      return 'palm_stage_tm_old';
    }
    return 'palm_stage_senescent';
  }

  render(state: GameState, camera: CameraState, timeSec: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Dark tropical backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, '#0c1611');
    bgGrad.addColorStop(1, '#12211a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    const z = camera.zoom;
    const hw = (TILE_W / 2) * z;
    const hh = (TILE_H / 2) * z;
    const skirt = 8 * z;

    // Painter's algorithm back-to-front
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = state.grid[y][x];
        const p = gridToScreen(x, y, camera, this.width, this.height);
        if (p.x + hw < -48 || p.x - hw > this.width + 48 || p.y + hh < -96 || p.y - hh > this.height + 96) {
          continue;
        }

        if (state.overlay === 'normal') {
          // Crisp locked-palette procedural pixel-art terrain scaled cleanly at tile center
          ctx.save();
          ctx.translate(Math.round(p.x), Math.round(p.y));
          ctx.scale(z, z);
          renderProceduralTerrainTile(
            ctx,
            0,
            0,
            tile,
            state.rainfallMm,
            timeSec,
            tile.structure === 'parit' ? this.getParitAxis(state, x, y) : 'ew'
          );
          ctx.restore();

          // Encroached protected forest warning border
          if (tile.legality === 'protected_forest' && tile.cleared) {
            ctx.save();
            ctx.setLineDash([4 * z, 3 * z]);
            this.drawDiamondOutline(p.x, p.y, hw * 0.9, hh * 0.9, '#ef4444', Math.max(1.2, 1.5 * z));
            ctx.restore();
          }
        } else {
          this.drawOverlayDiamond(tile, p.x, p.y, hw, hh, skirt, state, z);
        }

        this.drawTileContent(tile, p.x, p.y, hw, hh, z, timeSec);
      }
    }

    // Draw moving trucks along the main road row (y = 9)
    this.drawTrucks(state, camera, z, timeSec);

    // Hover & selected cursor highlights
    if (state.hoverTile) {
      const hp = gridToScreen(state.hoverTile.x, state.hoverTile.y, camera, this.width, this.height);
      if (!this.atlas.draw(ctx, 'tile_selection_cursor', hp.x, hp.y, z)) {
        this.drawDiamondOutline(hp.x, hp.y, hw, hh, 'rgba(255, 255, 255, 0.72)', 1.5);
      }
    }
    if (state.selectedTile) {
      const sp = gridToScreen(state.selectedTile.x, state.selectedTile.y, camera, this.width, this.height);
      this.drawDiamondOutline(sp.x, sp.y, hw, hh, '#fbbf24', 2.4);
    }

    if (state.rainfallMm > 42) {
      this.drawRain(state.rainfallMm, timeSec);
    }

    // Smoke haze veil when peatland fires are burning
    if (state.hazeLevel > 8) {
      const alpha = Math.min(0.45, (state.hazeLevel / 100) * 0.48);
      ctx.fillStyle = `rgba(180, 140, 88, ${alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Draw floating feedback popups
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
      ctx.fillText(pop.text, sp.x + 1, sp.y - 24 * z - t * 28 + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, sp.x, sp.y - 24 * z - t * 28);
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

    ctx.beginPath();
    ctx.moveTo(cx - hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx, cy + hh + skirt);
    ctx.lineTo(cx - hw, cy + skirt);
    ctx.closePath();
    ctx.fillStyle = colors.left;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy + hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx + hw, cy + skirt);
    ctx.lineTo(cx, cy + hh + skirt);
    ctx.closePath();
    ctx.fillStyle = colors.right;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy - hh);
    ctx.lineTo(cx + hw, cy);
    ctx.lineTo(cx, cy + hh);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.fillStyle = colors.top;
    ctx.fill();
    ctx.lineWidth = Math.max(0.6, 0.8 * z);
    ctx.strokeStyle = colors.stroke;
    ctx.stroke();
  }

  private drawTileContent(
    tile: Tile,
    cx: number,
    cy: number,
    hw: number,
    hh: number,
    z: number,
    timeSec: number
  ): void {
    const ctx = this.ctx;

    // Uncleared forest canopy (atlas sprite with procedural fallback)
    if (!tile.cleared) {
      const forestKey =
        tile.legality === 'protected_forest'
          ? 'tile_forest_protected_canopy'
          : 'tile_forest_legal_uncleared';
      if (this.atlas.draw(ctx, forestKey, cx, cy, z)) return;

      const canopyColor = tile.legality === 'protected_forest' ? '#14532d' : '#15803d';
      ctx.fillStyle = canopyColor;
      ctx.beginPath();
      ctx.arc(cx - 5 * z, cy - 5 * z, 8 * z, 0, Math.PI * 2);
      ctx.arc(cx + 6 * z, cy - 4 * z, 7.5 * z, 0, Math.PI * 2);
      ctx.arc(cx, cy - 11 * z, 9 * z, 0, Math.PI * 2);
      ctx.fill();
      if (tile.legality === 'protected_forest') {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(cx, cy - 12 * z, 2.2 * z, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    // Structures (atlas sprite with procedural fallback)
    if (tile.structure === 'mill_gate') {
      if (this.atlas.draw(ctx, 'building_mill_gate', cx, cy, z)) return;
      ctx.fillStyle = '#d97706';
      ctx.fillRect(cx - 12 * z, cy - 18 * z, 24 * z, 18 * z);
      ctx.fillStyle = '#592c17';
      ctx.fillRect(cx - 14 * z, cy - 22 * z, 28 * z, 5 * z);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `bold ${Math.max(8, Math.round(7.5 * z))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('PKS', cx, cy - 7 * z);
      return;
    }

    if (tile.structure === 'office') {
      if (this.atlas.draw(ctx, 'building_estate_office', cx, cy, z)) return;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(cx - 10 * z, cy - 14 * z, 20 * z, 14 * z);
      ctx.fillStyle = '#0c4a6e';
      ctx.fillRect(cx - 12 * z, cy - 18 * z, 24 * z, 5 * z);
      return;
    }

    if (tile.structure === 'nursery_pad') {
      if (this.atlas.draw(ctx, 'building_nursery_pad', cx, cy, z)) return;
      ctx.fillStyle = '#1a241e';
      ctx.beginPath();
      ctx.moveTo(cx, cy - hh * 0.7);
      ctx.lineTo(cx + hw * 0.7, cy);
      ctx.lineTo(cx, cy + hh * 0.7);
      ctx.lineTo(cx - hw * 0.7, cy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(cx + i * 7 * z, cy - 2 * z, 2.5 * z, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    // Draw active peatland fire flame flicker
    if (tile.fireIntensity > 0) {
      const f = Math.sin(timeSec * 14 + tile.x * 3 + tile.y * 5) * 2.5 * z;
      const fh = (10 + tile.fireIntensity * 0.14) * z + f;
      ctx.fillStyle = 'rgba(234, 88, 12, 0.9)';
      ctx.beginPath();
      ctx.moveTo(cx - 8 * z, cy + 2 * z);
      ctx.lineTo(cx, cy - fh);
      ctx.lineTo(cx + 8 * z, cy + 2 * z);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(cx - 4 * z, cy + 2 * z);
      ctx.lineTo(cx, cy - fh * 0.6);
      ctx.lineTo(cx + 4 * z, cy + 2 * z);
      ctx.closePath();
      ctx.fill();
    }

    if (tile.structure === 'parit' || tile.structure === 'road') {
      return;
    }

    // Oil palm (sawit) rendering: try atlas first, then crisp procedural fallback
    const palm = tile.palm;
    if (!palm) return;

    const palmKey = this.getPalmSpriteKey(tile);
    const drewSprite = palmKey ? this.atlas.draw(ctx, palmKey, cx, cy, z) : false;

    if (!drewSprite) {
      const sway = Math.sin(timeSec * 1.8 + tile.x * 0.9 + tile.y * 0.7) * 1.2 * z;

      if (palm.stage === 'nursery') {
        ctx.fillStyle = '#15803d';
        for (const [ox, oy] of [
          [-6, 0],
          [6, 0],
          [0, -4],
          [0, 4]
        ]) {
          ctx.beginPath();
          ctx.arc(cx + ox * z, cy + oy * z - 2 * z, 3 * z, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }

      const trunkH =
        palm.stage === 'tbm' ? 11 * z : palm.stage === 'tm' ? 22 * z : 25 * z;
      const crownColor =
        palm.stage === 'senescent'
          ? '#facc15'
          : palm.stage === 'tbm'
            ? '#65a30d'
            : '#22c55e';
      const frondRadius = palm.stage === 'tbm' ? 10 * z : 14 * z;

      ctx.strokeStyle = '#573619';
      ctx.lineWidth = Math.max(2, (palm.stage === 'tbm' ? 2.8 : 4) * z);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + sway * 0.35, cy - trunkH);
      ctx.stroke();

      const topX = cx + sway * 0.35;
      const topY = cy - trunkH;
      ctx.strokeStyle = crownColor;
      ctx.lineWidth = Math.max(1.5, 2.6 * z);
      const frondCount = 6;
      for (let i = 0; i < frondCount; i++) {
        const ang = (i / frondCount) * Math.PI * 2 + 0.3;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.lineTo(
          topX + Math.cos(ang) * frondRadius,
          topY + Math.sin(ang) * frondRadius * 0.55 + 2 * z
        );
        ctx.stroke();
      }

      ctx.fillStyle = palm.stage === 'senescent' ? '#92400e' : '#15803d';
      ctx.beginPath();
      ctx.arc(topX, topY, 3.2 * z, 0, Math.PI * 2);
      ctx.fill();
    }

    // TBS harvestable badge & senescent alert overlay
    if (palm.yieldReadyKg >= 100) {
      if (!this.atlas.draw(ctx, 'palm_tbs_ready_badge', cx + 4 * z, cy - 18 * z, z)) {
        ctx.fillStyle = '#ea580c';
        ctx.beginPath();
        ctx.arc(cx + 4 * z, cy - 18 * z, 3.4 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = Math.max(0.8, 0.9 * z);
        ctx.stroke();
      }
    }

    if (palm.stage === 'senescent') {
      if (!this.atlas.draw(ctx, 'palm_stress_badge', cx - 6 * z, cy - 26 * z, z)) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(cx - 6 * z, cy - 26 * z, 3.2 * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawTrucks(state: GameState, camera: CameraState, z: number, timeSec: number): void {
    const ctx = this.ctx;
    const active = state.trucks.filter((t) => t.status !== 'idle');

    active.forEach((truck, idx) => {
      const roadX =
        truck.status === 'returning'
          ? truck.tripProgress * 8.5
          : (1 - truck.tripProgress) * 8.5;
      const pos = gridToScreen(roadX, 9, camera, this.width, this.height);
      const yOffset = (idx % 2) * 3 * z - 5 * z;

      const dir = truck.status === 'returning' ? 'se' : 'nw';
      const truckKey = `truck_${truck.ownership}_${dir}`;
      if (!this.atlas.draw(ctx, truckKey, pos.x, pos.y + yOffset, z)) {
        ctx.fillStyle = truck.ownership === 'owned' ? '#0ea5e9' : '#d97706';
        ctx.fillRect(pos.x - 8 * z, pos.y + yOffset - 6 * z, 16 * z, 8 * z);
        ctx.fillStyle = '#0c1410';
        ctx.fillRect(pos.x - 6 * z, pos.y + yOffset + 2 * z, 4 * z, 3 * z);
        ctx.fillRect(pos.x + 2 * z, pos.y + yOffset + 2 * z, 4 * z, 3 * z);
      }

      if (truck.status === 'broken_down') {
        const puff = (timeSec * 12) % 10;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y + yOffset - (12 + puff) * z, 4.5 * z, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private drawDiamondOutline(
    cx: number,
    cy: number,
    hw: number,
    hh: number,
    stroke: string,
    lineWidth: number
  ): void {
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
    const count = Math.min(90, Math.round(rainfallMm * 0.9));
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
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
