import { CameraState, GRID_SIZE, TILE_H, TILE_W } from './types';

export interface IsoPoint {
  x: number;
  y: number;
}

/**
 * Convert grid coordinates (gx, gy) to world-space isometric center of the tile diamond.
 * 2:1 isometric projection using 64x32 base tiles.
 */
export function gridToWorld(gx: number, gy: number): IsoPoint {
  return {
    x: (gx - gy) * (TILE_W / 2),
    y: (gx + gy) * (TILE_H / 2)
  };
}

/**
 * Convert world-space isometric coordinates to screen pixels given camera & viewport center.
 */
export function worldToScreen(
  wx: number,
  wy: number,
  camera: CameraState,
  viewportW: number,
  viewportH: number
): IsoPoint {
  return {
    x: viewportW / 2 + (wx - camera.x) * camera.zoom,
    y: viewportH / 2 + (wy - camera.y) * camera.zoom
  };
}

/**
 * Convert grid coordinates directly to screen pixels.
 */
export function gridToScreen(
  gx: number,
  gy: number,
  camera: CameraState,
  viewportW: number,
  viewportH: number
): IsoPoint {
  const w = gridToWorld(gx, gy);
  return worldToScreen(w.x, w.y, camera, viewportW, viewportH);
}

/**
 * Inverse projection: convert screen pixel coordinates back to integer grid tile coordinates.
 * Returns null if outside the 20x20 bounds.
 */
export function screenToGrid(
  sx: number,
  sy: number,
  camera: CameraState,
  viewportW: number,
  viewportH: number
): { x: number; y: number } | null {
  const wx = (sx - viewportW / 2) / camera.zoom + camera.x;
  const wy = (sy - viewportH / 2) / camera.zoom + camera.y;

  const halfW = TILE_W / 2;
  const halfH = TILE_H / 2;

  const gx = Math.floor((wx / halfW + wy / halfH) / 2 + 0.5);
  const gy = Math.floor((wy / halfH - wx / halfW) / 2 + 0.5);

  if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) {
    return null;
  }
  return { x: gx, y: gy };
}

export function clampCamera(camera: CameraState): void {
  camera.zoom = Math.max(0.45, Math.min(2.6, camera.zoom));
  const maxSpanX = (GRID_SIZE * TILE_W) / 2 + 120;
  const minY = -80;
  const maxY = GRID_SIZE * TILE_H + 80;
  camera.x = Math.max(-maxSpanX, Math.min(maxSpanX, camera.x));
  camera.y = Math.max(minY, Math.min(maxY, camera.y));
}

export function createInitialCamera(): CameraState {
  // Center roughly on middle of the 20x20 diamond map
  const center = gridToWorld(GRID_SIZE / 2 - 0.5, GRID_SIZE / 2 - 0.5);
  return {
    x: center.x,
    y: center.y,
    zoom: 1.0
  };
}
