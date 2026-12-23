import { TILE_H, TILE_W, Tile } from '../core/types';

/**
 * Locked 32-color Tropical Oil Palm (Sawit) pixel-art palette.
 * Must stay synchronized with build-sprites.py.
 */
export const TROPICAL_PALETTE_32: readonly string[] = [
  // Outlines / Shadows (2)
  '#0c1410', '#1a241e',
  // Laterite Mineral Soil (4)
  '#c97a4a', '#a85d34', '#824223', '#592c17',
  // Deep Peat / Gambut Soil (4)
  '#6b4f3a', '#4f3626', '#382419', '#241610',
  // Water & Parit Ripples (4)
  '#bae6fd', '#38bdf8', '#0284c7', '#0c4a6e',
  // Foliage & Oil Palm Fronds (5)
  '#a3e635', '#65a30d', '#22c55e', '#15803d', '#14532d',
  // TBS Fruit / Rust / Senescent (4)
  '#fb923c', '#ea580c', '#7c2d12', '#facc15',
  // Industrial / Trucks / PKS Mill (5)
  '#f8fafc', '#cbd5e1', '#64748b', '#334155', '#0ea5e9',
  // Bark / Contractor Amber / Audit Red (4)
  '#d97706', '#92400e', '#573619', '#ef4444'
] as const;

export const PALETTE = {
  ink: '#0c1410',
  outline: '#1a241e',
  latHi: '#c97a4a',
  latMid: '#a85d34',
  latLow: '#824223',
  latDeep: '#592c17',
  peatDry: '#6b4f3a',
  peatMid: '#4f3626',
  peatWet: '#382419',
  peatDeep: '#241610',
  waterFoam: '#bae6fd',
  waterHi: '#38bdf8',
  waterMid: '#0284c7',
  waterDeep: '#0c4a6e',
  leafHi: '#a3e635',
  leafMid: '#65a30d',
  leafPalm: '#22c55e',
  leafDeep: '#15803d',
  leafShadow: '#14532d',
  tbsHi: '#fb923c',
  tbsMid: '#ea580c',
  mudDark: '#7c2d12',
  gold: '#facc15',
  steelHi: '#f8fafc',
  steelMid: '#cbd5e1',
  gravel: '#64748b',
  iron: '#334155',
  ownedBlue: '#0ea5e9',
  amber: '#d97706',
  barkHi: '#92400e',
  barkLow: '#573619',
  auditRed: '#ef4444'
} as const;

/** Deterministic pixel hash for repeatable terrain speckling without flicker. */
function pixelHash(tx: number, ty: number, px: number, py: number): number {
  let h = (tx * 374761393 + ty * 668265263 + px * 2147483647 + py * 1274126177) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

/** Check whether a local pixel (lx, ly) lies inside the 64x32 isometric diamond. */
function insideDiamond(lx: number, ly: number): boolean {
  const dx = Math.abs(lx - (TILE_W / 2 - 0.5)) / (TILE_W / 2);
  const dy = Math.abs(ly - (TILE_H / 2 - 0.5)) / (TILE_H / 2);
  return dx + dy <= 1.0;
}

/**
 * Draw an extruded 2:1 isometric block skirt beneath the 64x32 diamond face.
 */
function drawSkirt(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  leftColor: string,
  rightColor: string,
  skirtHeight: number
): void {
  const hw = TILE_W / 2;
  const hh = TILE_H / 2;

  // Left vertical face
  ctx.fillStyle = leftColor;
  ctx.beginPath();
  ctx.moveTo(ox - hw, oy);
  ctx.lineTo(ox, oy + hh);
  ctx.lineTo(ox, oy + hh + skirtHeight);
  ctx.lineTo(ox - hw, oy + skirtHeight);
  ctx.closePath();
  ctx.fill();

  // Right vertical face
  ctx.fillStyle = rightColor;
  ctx.beginPath();
  ctx.moveTo(ox, oy + hh);
  ctx.lineTo(ox + hw, oy);
  ctx.lineTo(ox + hw, oy + skirtHeight);
  ctx.lineTo(ox, oy + hh + skirtHeight);
  ctx.closePath();
  ctx.fill();
}

/**
 * Crisp 2x2 pixel-art block helper snapped to integer coordinates.
 */
function pxRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/**
 * Draws mineral laterite soil diamond with subtle pixel-art clods & fertility tint.
 */
export function drawLateriteSoilTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  tile: Tile
): void {
  const hw = TILE_W / 2;
  const hh = TILE_H / 2;
  const topLeftX = Math.round(ox - hw);
  const topLeftY = Math.round(oy - hh);

  drawSkirt(ctx, Math.round(ox), Math.round(oy), PALETTE.latLow, PALETTE.latDeep, 8);

  // Base fill
  const baseColor =
    tile.soilFertility >= 70
      ? PALETTE.latMid
      : tile.soilFertility >= 40
        ? PALETTE.latHi
        : PALETTE.latLow;

  ctx.fillStyle = baseColor;
  ctx.beginPath();
  ctx.moveTo(ox, oy - hh);
  ctx.lineTo(ox + hw, oy);
  ctx.lineTo(ox, oy + hh);
  ctx.lineTo(ox - hw, oy);
  ctx.closePath();
  ctx.fill();

  // Pixel-art dithering & pebble/humus speckles (2px grid)
  for (let ly = 0; ly < TILE_H; ly += 2) {
    for (let lx = 0; lx < TILE_W; lx += 2) {
      if (!insideDiamond(lx, ly)) continue;
      const r = pixelHash(tile.x, tile.y, lx, ly);
      if (tile.soilFertility >= 65 && r > 0.78) {
        pxRect(ctx, topLeftX + lx, topLeftY + ly, 2, 2, PALETTE.leafShadow);
      } else if (r > 0.86) {
        pxRect(ctx, topLeftX + lx, topLeftY + ly, 2, 2, PALETTE.latHi);
      } else if (r < 0.14) {
        pxRect(ctx, topLeftX + lx, topLeftY + ly, 2, 2, PALETTE.latLow);
      }
    }
  }

  // Edge outline
  ctx.strokeStyle = PALETTE.outline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ox, oy - hh);
  ctx.lineTo(ox + hw, oy);
  ctx.lineTo(ox, oy + hh);
  ctx.lineTo(ox - hw, oy);
  ctx.closePath();
  ctx.stroke();
}

/**
 * Draws deep peatland (gambut) soil with moisture-reactive cracks & spongy texture.
 */
export function drawPeatSoilTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  tile: Tile
): void {
  const hw = TILE_W / 2;
  const hh = TILE_H / 2;
  const topLeftX = Math.round(ox - hw);
  const topLeftY = Math.round(oy - hh);

  const isDry = tile.waterLevel < 38;
  const isFlooded = tile.waterLevel > 75;

  drawSkirt(ctx, Math.round(ox), Math.round(oy), PALETTE.peatWet, PALETTE.peatDeep, 8);

  ctx.fillStyle = isDry ? PALETTE.peatDry : isFlooded ? PALETTE.peatDeep : PALETTE.peatMid;
  ctx.beginPath();
  ctx.moveTo(ox, oy - hh);
  ctx.lineTo(ox + hw, oy);
  ctx.lineTo(ox, oy + hh);
  ctx.lineTo(ox - hw, oy);
  ctx.closePath();
  ctx.fill();

  for (let ly = 0; ly < TILE_H; ly += 2) {
    for (let lx = 0; lx < TILE_W; lx += 2) {
      if (!insideDiamond(lx, ly)) continue;
      const r = pixelHash(tile.x + 17, tile.y + 31, lx, ly);
      if (isFlooded && r > 0.72) {
        pxRect(ctx, topLeftX + lx, topLeftY + ly, 2, 2, PALETTE.waterDeep);
      } else if (isDry && r > 0.8) {
        pxRect(ctx, topLeftX + lx, topLeftY + ly, 2, 2, PALETTE.barkLow);
      } else if (r < 0.22) {
        pxRect(ctx, topLeftX + lx, topLeftY + ly, 2, 2, PALETTE.peatWet);
      } else if (r > 0.88) {
        pxRect(ctx, topLeftX + lx, topLeftY + ly, 2, 2, PALETTE.peatDry);
      }
    }
  }

  // Dry subsidence micro-crack lines
  if (isDry) {
    pxRect(ctx, ox - 8, oy - 2, 6, 2, PALETTE.ink);
    pxRect(ctx, ox - 2, oy, 6, 2, PALETTE.ink);
    pxRect(ctx, ox + 6, oy - 4, 4, 2, PALETTE.ink);
  }
}

/**
 * Draws a dug drainage water trench (parit) with recessed earthen banks and animated water ripples.
 */
export function drawParitTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  tile: Tile,
  timeSec: number,
  axis: 'ew' | 'ns' | 'cross' = 'ew'
): void {
  const hw = TILE_W / 2;
  const hh = TILE_H / 2;

  // Surrounding bank base (peat or laterite)
  if (tile.isPeatland) {
    drawPeatSoilTile(ctx, ox, oy, tile);
  } else {
    drawLateriteSoilTile(ctx, ox, oy, tile);
  }

  // Recessed dark earthen bank lip
  ctx.fillStyle = PALETTE.peatDeep;
  ctx.beginPath();
  ctx.moveTo(ox, oy - hh + 4);
  ctx.lineTo(ox + hw - 8, oy);
  ctx.lineTo(ox, oy + hh - 4);
  ctx.lineTo(ox - hw + 8, oy);
  ctx.closePath();
  ctx.fill();

  // Water fill shifted by waterLevel (higher water -> brighter blue)
  const waterColor = tile.waterLevel >= 65 ? PALETTE.waterMid : PALETTE.waterDeep;
  ctx.fillStyle = waterColor;
  ctx.beginPath();
  ctx.moveTo(ox, oy - hh + 6);
  ctx.lineTo(ox + hw - 12, oy);
  ctx.lineTo(ox, oy + hh - 6);
  ctx.lineTo(ox - hw + 12, oy);
  ctx.closePath();
  ctx.fill();

  // Animated pixel-art ripples drifting along trench axis
  const phase = (timeSec * 14 + tile.x * 5 + tile.y * 7) % 16;
  const shift = Math.round(phase - 8);
  const foamColor = tile.waterLevel > 75 ? PALETTE.waterFoam : PALETTE.waterHi;

  if (axis === 'ew' || axis === 'cross') {
    pxRect(ctx, ox - 8 + shift * 0.5, oy - 3 + shift * 0.25, 8, 2, foamColor);
    pxRect(ctx, ox - 2 - shift * 0.4, oy + 4 - shift * 0.2, 6, 2, PALETTE.waterHi);
  }
  if (axis === 'ns' || axis === 'cross') {
    pxRect(ctx, ox + 4 - shift * 0.4, oy - 4 + shift * 0.2, 6, 2, foamColor);
    pxRect(ctx, ox - 6 + shift * 0.3, oy + 2 - shift * 0.15, 6, 2, PALETTE.waterHi);
  }
}

/**
 * Draws an isometric dirt road that visibly degrades into muddy tire ruts
 * when roadCondition drops or during heavy rainfall.
 */
export function drawRoadTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  tile: Tile,
  rainfallMm: number,
  timeSec: number
): void {
  const hw = TILE_W / 2;
  const hh = TILE_H / 2;
  const topLeftX = Math.round(ox - hw);
  const topLeftY = Math.round(oy - hh);

  // Underlying terrain skirt
  drawSkirt(ctx, Math.round(ox), Math.round(oy), PALETTE.latLow, PALETTE.latDeep, 8);

  const wetness = rainfallMm / 100; // 0..1
  const wear = (100 - tile.roadCondition) / 100; // 0..1
  const mudSeverity = Math.min(1, wear * 0.75 + wetness * 0.55);

  const baseFill =
    mudSeverity > 0.65
      ? PALETTE.peatWet
      : mudSeverity > 0.35
        ? PALETTE.mudDark
        : PALETTE.latMid;

  ctx.fillStyle = baseFill;
  ctx.beginPath();
  ctx.moveTo(ox, oy - hh);
  ctx.lineTo(ox + hw, oy);
  ctx.lineTo(ox, oy + hh);
  ctx.lineTo(ox - hw, oy);
  ctx.closePath();
  ctx.fill();

  // Gravel flecks when road is relatively dry & intact
  if (mudSeverity < 0.55) {
    for (let ly = 2; ly < TILE_H - 2; ly += 4) {
      for (let lx = 6; lx < TILE_W - 6; lx += 4) {
        if (!insideDiamond(lx, ly)) continue;
        const r = pixelHash(tile.x + 9, tile.y + 3, lx, ly);
        if (r > 0.72) {
          pxRect(ctx, topLeftX + lx, topLeftY + ly, 2, 2, PALETTE.gravel);
        } else if (r < 0.16) {
          pxRect(ctx, topLeftX + lx, topLeftY + ly, 2, 2, PALETTE.latHi);
        }
      }
    }
  }

  // Parallel diagonal tire ruts (NE-SW axis) growing deeper with wear & rain
  const rutColor = mudSeverity > 0.55 ? PALETTE.ink : PALETTE.peatDeep;
  const rutThickness = mudSeverity > 0.6 ? 4 : 2;

  for (let i = -12; i <= 12; i += 2) {
    // Upper tire track
    pxRect(ctx, ox + i, oy - 5 + i * 0.5, 2, rutThickness, rutColor);
    // Lower tire track
    pxRect(ctx, ox + i - 2, oy + 3 + i * 0.5, 2, rutThickness, rutColor);
  }

  // Standing rainwater puddles inside deep ruts during rain or mud bog
  if (mudSeverity > 0.48 && (rainfallMm > 35 || tile.roadCondition < 40)) {
    const shimmer = Math.sin(timeSec * 3.5 + tile.x + tile.y) > 0.2 ? PALETTE.waterHi : PALETTE.waterMid;
    pxRect(ctx, ox - 8, oy - 6, 8, 2, PALETTE.waterDeep);
    pxRect(ctx, ox - 6, oy - 6, 4, 2, shimmer);
    pxRect(ctx, ox + 2, oy + 4, 8, 2, PALETTE.waterDeep);
    pxRect(ctx, ox + 4, oy + 4, 4, 2, shimmer);
  }

  // Diamond rim
  ctx.strokeStyle = PALETTE.outline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ox, oy - hh);
  ctx.lineTo(ox + hw, oy);
  ctx.lineTo(ox, oy + hh);
  ctx.lineTo(ox - hw, oy);
  ctx.closePath();
  ctx.stroke();
}

/**
 * Unified procedural terrain entry point usable inside IsometricRenderer.
 */
export function renderProceduralTerrainTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  tile: Tile,
  rainfallMm: number,
  timeSec: number,
  paritAxis: 'ew' | 'ns' | 'cross' = 'ew'
): void {
  if (tile.structure === 'parit') {
    drawParitTile(ctx, ox, oy, tile, timeSec, paritAxis);
  } else if (tile.structure === 'road' || tile.structure === 'mill_gate') {
    drawRoadTile(ctx, ox, oy, tile, rainfallMm, timeSec);
  } else if (tile.isPeatland) {
    drawPeatSoilTile(ctx, ox, oy, tile);
  } else {
    drawLateriteSoilTile(ctx, ox, oy, tile);
  }
}
