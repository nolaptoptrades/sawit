import { OverlayMode, Tile } from '../core/types';

export function getTerrainColors(tile: Tile, overlay: OverlayMode): {
  top: string;
  left: string;
  right: string;
  stroke: string;
} {
  if (overlay === 'water') {
    const w = tile.waterLevel;
    if (w >= 75) return { top: '#1d4ed8', left: '#1e3a8a', right: '#1e40af', stroke: '#93c5fd' };
    if (w >= 40) return { top: '#0284c7', left: '#0369a1', right: '#075985', stroke: '#7dd3fc' };
    if (w >= 25) return { top: '#0d9488', left: '#0f766e', right: '#115e59', stroke: '#5eead4' };
    return { top: '#b45309', left: '#92400e', right: '#78350f', stroke: '#fcd34d' };
  }

  if (overlay === 'fertility') {
    const f = tile.soilFertility;
    if (f >= 75) return { top: '#15803d', left: '#166534', right: '#14532d', stroke: '#86efac' };
    if (f >= 50) return { top: '#65a30d', left: '#4d7c0f', right: '#3f6212', stroke: '#bef264' };
    if (f >= 30) return { top: '#ca8a04', left: '#a16207', right: '#854d0e', stroke: '#fde047' };
    return { top: '#991b1b', left: '#7f1d1d', right: '#6b1a1a', stroke: '#fca5a5' };
  }

  if (overlay === 'road') {
    if (tile.structure !== 'road' && tile.structure !== 'mill_gate') {
      return { top: '#2b332e', left: '#1e2421', right: '#171c19', stroke: '#3f4a43' };
    }
    const r = tile.roadCondition;
    if (r >= 70) return { top: '#16a34a', left: '#15803d', right: '#166534', stroke: '#bbf7d0' };
    if (r >= 35) return { top: '#d97706', left: '#b45309', right: '#92400e', stroke: '#fde68a' };
    return { top: '#dc2626', left: '#991b1b', right: '#7f1d1d', stroke: '#fecaca' };
  }

  if (overlay === 'legality') {
    if (tile.legality === 'protected_forest') {
      return tile.cleared
        ? { top: '#dc2626', left: '#991b1b', right: '#7f1d1d', stroke: '#fecaca' }
        : { top: '#7f1d1d', left: '#5f1515', right: '#450a0a', stroke: '#f87171' };
    }
    return { top: '#1f5e3b', left: '#17482d', right: '#123823', stroke: '#6ee7b7' };
  }

  // Normal view
  if (tile.structure === 'parit') {
    return {
      top: tile.waterLevel > 70 ? '#1d4ed8' : '#0284c7',
      left: '#1e3a5f',
      right: '#172554',
      stroke: '#38bdf8'
    };
  }

  if (tile.structure === 'road' || tile.structure === 'mill_gate') {
    const r = tile.roadCondition;
    if (r >= 70) return { top: '#8d7b68', left: '#6d5d4e', right: '#594b3e', stroke: '#a89681' };
    if (r >= 35) return { top: '#7a6349', left: '#5d4a35', right: '#4a3b2a', stroke: '#8f7558' };
    return { top: '#59422b', left: '#42301e', right: '#332516', stroke: '#705234' };
  }

  if (!tile.cleared) {
    if (tile.legality === 'protected_forest') {
      return { top: '#1b4332', left: '#133124', right: '#0d2219', stroke: '#2d6a4f' };
    }
    return { top: '#31572c', left: '#244121', right: '#1a3018', stroke: '#4f772d' };
  }

  if (tile.isPeatland) {
    if (tile.waterLevel < 38) {
      return { top: '#5c4028', left: '#452e1b', right: '#362314', stroke: '#7c5838' };
    }
    return { top: '#3f2e21', left: '#2e2117', right: '#221810', stroke: '#5c4330' };
  }

  // Cleared mineral soil shaded by fertility
  if (tile.soilFertility >= 70) {
    return { top: '#6d8c4c', left: '#526b38', right: '#3f522b', stroke: '#82a65c' };
  }
  if (tile.soilFertility >= 40) {
    return { top: '#8a8248', left: '#696235', right: '#524d29', stroke: '#a19858' };
  }
  return { top: '#946e48', left: '#705336', right: '#57402a', stroke: '#ad845a' };
}
