import {
  DAYS_PER_MONTH,
  DAYS_PER_YEAR,
  GRID_SIZE,
  GameState,
  PalmStage,
  Tile,
  Truck
} from '../core/types';
import { clamp } from '../core/pwa';
import { createInitialLaborState } from './labor';
import { createInitialRivalState } from './market';
import { createInitialMillState } from './mill';

function seededNoise(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function createPalm(stage: PalmStage, ageDays: number, dayNow: number) {
  return {
    stage,
    ageDays,
    health: 86,
    yieldReadyKg: stage === 'tm' ? 180 + Math.round(Math.random() * 140) : stage === 'senescent' ? 75 : 0,
    lastHarvestDay: dayNow - 14,
    fertilizedDaysLeft: stage === 'tm' ? 45 : 0
  };
}

export function createInitialGameState(): GameState {
  const grid: Tile[][] = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const n = seededNoise(x, y);
      const isPeatland = y >= 13 || (y >= 11 && x >= 11 && n > 0.35);
      const isProtected = x >= 15 || (x >= 13 && y <= 5);

      const baseFertility = isPeatland
        ? 48 + Math.round(n * 22)
        : 62 + Math.round(n * 28);

      const waterLevel = isPeatland
        ? 64 + Math.round(n * 22)
        : 42 + Math.round(n * 24);

      row.push({
        x,
        y,
        soilFertility: clamp(baseFertility, 25, 95),
        isPeatland,
        waterLevel: clamp(waterLevel, 15, 95),
        roadCondition: 0,
        legality: isProtected ? 'protected_forest' : 'legal',
        cleared: false,
        structure: 'none',
        palm: null,
        subsidenceMm: 0,
        fireIntensity: 0,
        burned: false
      });
    }
    grid.push(row);
  }

  // Main estate road from Mill Gate (0,9)
  for (let x = 0; x <= 10; x++) {
    const t = grid[9][x];
    t.cleared = true;
    t.structure = x === 0 ? 'mill_gate' : 'road';
    t.roadCondition = x === 0 ? 100 : 78 - Math.min(20, x);
  }
  for (let y = 5; y <= 14; y++) {
    const t = grid[y][5];
    t.cleared = true;
    if (t.structure === 'none') {
      t.structure = 'road';
      t.roadCondition = 72;
    }
  }

  grid[8][2].cleared = true;
  grid[8][2].structure = 'office';
  grid[10][2].cleared = true;
  grid[10][2].structure = 'nursery_pad';

  for (let x = 2; x <= 11; x++) {
    const t = grid[12][x];
    if (t.structure === 'none') {
      t.cleared = true;
      t.structure = 'parit';
      t.waterLevel = 62;
    }
  }

  const starterCoords: Array<[number, number, PalmStage, number]> = [
    [6, 7, 'tm', DAYS_PER_YEAR * 9],
    [7, 7, 'tm', DAYS_PER_YEAR * 10],
    [8, 7, 'tm', DAYS_PER_YEAR * 8],
    [6, 8, 'tm', DAYS_PER_YEAR * 11],
    [7, 8, 'tm', DAYS_PER_YEAR * 9],
    [8, 8, 'tm', DAYS_PER_YEAR * 12],
    [6, 10, 'tm', DAYS_PER_YEAR * 7],
    [7, 10, 'tm', DAYS_PER_YEAR * 8],
    [8, 10, 'tbm', DAYS_PER_YEAR * 2],
    [9, 10, 'tbm', DAYS_PER_YEAR * 3],
    [3, 10, 'nursery', 140],
    [4, 10, 'nursery', 220],
    [9, 8, 'senescent', DAYS_PER_YEAR * 25 + 60]
  ];

  for (const [x, y, stage, ageDays] of starterCoords) {
    const t = grid[y][x];
    t.cleared = true;
    t.structure = 'palm';
    t.palm = createPalm(stage, ageDays, 1);
  }

  const trucks: Truck[] = [
    {
      id: 1,
      name: 'Owned Colt Diesel #1',
      ownership: 'owned',
      capacityKg: 5000,
      status: 'idle',
      condition: 86,
      tripProgress: 0,
      delayHoursRemaining: 0,
      cargoBatchIds: [],
      cargoMassKg: 0,
      totalTrips: 0,
      breakdowns: 0,
      routeAvgRoadCond: 72,
      dailyUpkeep: 350_000,
      tripFee: 450_000
    },
    {
      id: 2,
      name: 'Rented Contractor #1',
      ownership: 'rented',
      capacityKg: 6000,
      status: 'idle',
      condition: 70,
      tripProgress: 0,
      delayHoursRemaining: 0,
      cargoBatchIds: [],
      cargoMassKg: 0,
      totalTrips: 0,
      breakdowns: 0,
      routeAvgRoadCond: 72,
      dailyUpkeep: 0,
      tripFee: 1_650_000
    }
  ];

  const startCpo = 13_800;

  return {
    version: 6,
    cash: 260_000_000,
    totalRevenue: 0,
    totalExpenses: 0,
    day: 1,
    dayAccumulator: 0,
    speed: 1,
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
    nextRegulationDay: 38,
    cpoExportMultiplier: 1.0,
    fertilizerCostMultiplier: 1.0,
    wageMultiplier: 1.0,
    grid,
    tbsBatches: [],
    buyerChannel: 'ispo',
    certificationSuspendedDays: 0,
    rival: createInitialRivalState(),
    loanBalanceIdr: 0,
    insolvencyDays: 0,
    mill: createInitialMillState(),
    labor: createInitialLaborState(),
    trucks,
    notifications: [
      {
        id: 10,
        day: 1,
        text: 'Estate initialized. Full Phase 1–5 hardcore sim active: climate, labor, rivals, PKS mill, loans & sparklines.',
        severity: 'info'
      }
    ],
    nextId: 100,
    selectedTile: { x: 6, y: 7 },
    hoverTile: null,
    activeTool: 'inspect',
    overlay: 'normal',
    autoHarvest: false,
    autoDispatch: true,
    lastSavedAt: Date.now()
  };
}
