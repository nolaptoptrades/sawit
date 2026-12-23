import {
  DAYS_PER_MONTH,
  GRID_SIZE,
  GameState,
  LandParcel,
  PARCEL_SIZE,
  Tile
} from '../core/types';
import { clamp } from '../core/pwa';
import { createInitialLaborState } from './labor';
import { createInitialRivalState } from './market';
import { createInitialMillState } from './mill';

function seededNoise(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * True Day-1 empty tycoon start:
 * - 32x32 expandable world split into 16 parcels (8x8 tiles each)
 * - Player owns ONLY parcel (1,1) — raw uncleared bush, 0 planted palms, 0 free income
 * - 0 workers & 0 trucks until player hires/contracts them (no magical passive cash!)
 */
export function createInitialGameState(): GameState {
  const parcels: LandParcel[] = [];
  for (let py = 0; py < 4; py++) {
    for (let px = 0; px < 4; px++) {
      const isStarter = px === 1 && py === 1;
      const isPeatZone = py >= 2;
      const isProtectedForest = px >= 3 || (px === 2 && py === 0);
      const buyPrice = isStarter
        ? 0
        : isProtectedForest
          ? 38_000_000
          : isPeatZone
            ? 52_000_000
            : 75_000_000;
      parcels.push({
        px,
        py,
        ownership: isStarter ? 'owned' : 'unowned',
        permitType: isStarter ? 'legal_hgu' : 'none',
        buyPrice,
        monthlyRent: Math.round(buyPrice * 0.08),
        isPeatZone,
        isProtectedForest
      });
    }
  }

  const grid: Tile[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const n = seededNoise(x, y);
      const px = Math.floor(x / PARCEL_SIZE);
      const py = Math.floor(y / PARCEL_SIZE);
      const parcel = parcels[py * 4 + px];
      const isPeatland = parcel.isPeatZone;
      const isProtected = parcel.isProtectedForest;

      row.push({
        x,
        y,
        soilFertility: clamp(isPeatland ? 50 + Math.round(n * 22) : 64 + Math.round(n * 26), 25, 95),
        isPeatland,
        waterLevel: clamp(isPeatland ? 64 + Math.round(n * 20) : 44 + Math.round(n * 20), 15, 95),
        roadCondition: 0,
        legality: isProtected ? 'protected_forest' : 'legal',
        cleared: false,
        structure: 'none',
        palm: null,
        subsidenceMm: 0,
        fireIntensity: 0,
        burned: false,
        owned: parcel.ownership === 'owned'
      });
    }
    grid.push(row);
  }

  // Tiny starter access gate & office on parcel (1,1) edge — NO pre-planted palms!
  const gate = grid[12][8];
  gate.cleared = true;
  gate.structure = 'mill_gate';
  gate.roadCondition = 90;

  const office = grid[11][8];
  office.cleared = true;
  office.structure = 'office';

  const entryRoad = grid[12][9];
  entryRoad.cleared = true;
  entryRoad.structure = 'road';
  entryRoad.roadCondition = 88;

  const startCpo = 13_800;
  const labor = createInitialLaborState();
  // Start with 0 workers so money stays FLAT until the player hires & farms!
  labor.crewCount = 0;
  labor.angkongCount = 0;
  labor.dailyCapacityKg = 0;
  labor.assignedTask = 'clear';

  return {
    version: 7,
    cash: 180_000_000, // Starting seed capital (no free income)
    totalRevenue: 0,
    totalExpenses: 0,
    day: 1,
    dayAccumulator: 0,
    speed: 0, // Start paused gently so player reads Step 1 without stress
    cpoPriceIdrPerKg: startCpo,
    tbsBasePriceIdrPerKg: Math.round(startCpo * 0.21),
    cpoHistory: [startCpo],
    rainfallMm: 22,
    seasonPhase: 0.2,
    isElNino: false,
    hazeLevel: 0,
    truckMaintenanceLevel: 0,
    auditHeat: 0,
    nextAuditDay: DAYS_PER_MONTH,
    activeAudit: null,
    activeRegulation: null,
    nextRegulationDay: 50,
    cpoExportMultiplier: 1.0,
    fertilizerCostMultiplier: 1.0,
    wageMultiplier: 1.0,
    buyerChannel: 'ispo',
    certificationSuspendedDays: 0,
    rival: createInitialRivalState(),
    loanBalanceIdr: 0,
    insolvencyDays: 0,
    mill: createInitialMillState(),
    labor,
    parcels,
    grid,
    tbsBatches: [],
    trucks: [], // Player chooses when to hire rented truck or buy owned truck!
    notifications: [
      {
        id: 1,
        day: 1,
        text: 'Welcome! Money stays flat until you hire workers, clear land, plant & sell TBS.',
        severity: 'info'
      }
    ],
    nextId: 100,
    selectedTile: { x: 10, y: 12 },
    hoverTile: null,
    activeTool: 'clear',
    overlay: 'normal',
    autoHarvest: false,
    autoDispatch: true,
    hudTab: 'ops',
    showTutorial: true,
    clearedCount: 0,
    plantedCount: 0,
    harvestedCount: 0,
    soldCount: 0,
    lastSavedAt: Date.now()
  };
}
