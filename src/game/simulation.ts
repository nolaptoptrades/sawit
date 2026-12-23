import {
  COSTS,
  DAYS_PER_MONTH,
  DAYS_PER_YEAR,
  GRID_SIZE,
  GameState,
  NURSERY_END_DAY,
  REPLANT_AGE_DAY,
  TBM_END_DAY,
  TM_PEAK_END_DAY,
  TM_PEAK_START_DAY,
  Tile,
  ToolId
} from '../core/types';
import { clamp, formatIdr } from '../core/pwa';
import {
  computeFfaPercent,
  pushNotification,
  runMonthlyForestryAudit,
  updateCpoMarket
} from './economy';
import { extinguishTileFire, tickPeatFiresAndHaze, tickRegulations } from './events';
import { tickMarketAndRival } from './market';
import { tickPksMill } from './mill';
import { tickFinance } from './finance';
import { tickParcelRents } from './parcels';
import { computeDailyHarvestCapacity, tickLabor } from './labor';
import { dispatchAvailableTrucks, tickTrucks } from './logistics';

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

function countAdjacentParit(grid: Tile[][], x: number, y: number): number {
  let c = 0;
  for (const [dx, dy] of NEIGHBORS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < GRID_SIZE && ny < GRID_SIZE) {
      if (grid[ny][nx].structure === 'parit') c++;
    }
  }
  return c;
}

function getDailyYieldRate(tile: Tile): number {
  const p = tile.palm;
  if (!p) return 0;
  if (p.stage === 'nursery' || p.stage === 'tbm') return 0;

  let ageCurve = 1.0;
  if (p.stage === 'senescent') {
    ageCurve = 0.25;
  } else if (p.ageDays < TM_PEAK_START_DAY) {
    const t = (p.ageDays - TBM_END_DAY) / (TM_PEAK_START_DAY - TBM_END_DAY);
    ageCurve = 0.55 + t * 0.45;
  } else if (p.ageDays > TM_PEAK_END_DAY) {
    const t = (p.ageDays - TM_PEAK_END_DAY) / (REPLANT_AGE_DAY - TM_PEAK_END_DAY);
    ageCurve = 1.0 - t * 0.45;
  }

  const fertMult = 0.45 + (tile.soilFertility / 100) * 0.65;
  const bonusMult = p.fertilizedDaysLeft > 0 ? 1.25 : 1.0;
  const healthMult = p.health / 100;

  return 28 * ageCurve * fertMult * bonusMult * healthMult;
}

function stepOneDay(state: GameState): void {
  state.day++;
  state.seasonPhase = (state.day % DAYS_PER_YEAR) / DAYS_PER_YEAR;

  // Rainfall cycle modified sharply by El Niño drought
  const monsoonBase = 24 + Math.sin(state.seasonPhase * Math.PI * 2) * 28;
  const rawRain = monsoonBase + (Math.random() - 0.35) * 38;
  state.rainfallMm = Math.round(clamp(state.isElNino ? rawRain * 0.32 : rawRain, 0, 100));

  updateCpoMarket(state);

  let dailyFixedCost = 0;
  for (const truck of state.trucks) {
    if (truck.ownership === 'owned') {
      dailyFixedCost += truck.dailyUpkeep;
    }
  }

  let autoHarvestCount = 0;
  let tbmUpkeepCost = 0;

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = state.grid[y][x];
      const adjParit = countAdjacentParit(state.grid, x, y);

      const rainIn = state.rainfallMm * (tile.isPeatland ? 0.14 : 0.11);
      const evap = (tile.isPeatland ? 2.2 : 3.2) * (state.isElNino ? 1.45 : 1.0);
      const drainage = adjParit * (tile.waterLevel > 48 ? 3.8 : 0.6);

      if (tile.structure === 'parit') {
        tile.waterLevel = clamp(tile.waterLevel + rainIn * 0.8 - 2.0, 20, 100);
      } else {
        tile.waterLevel = clamp(tile.waterLevel + rainIn - evap - drainage, 5, 100);
      }

      if (tile.isPeatland && tile.waterLevel < 35 && tile.cleared) {
        tile.subsidenceMm += 0.25;
        tile.soilFertility = clamp(tile.soilFertility - 0.08, 10, 100);
      }

      if (tile.structure === 'road' && state.rainfallMm > 55) {
        tile.roadCondition = clamp(tile.roadCondition - (state.rainfallMm - 50) * 0.02, 0, 100);
      }

      const palm = tile.palm;
      if (palm) {
        palm.ageDays++;
        if (palm.fertilizedDaysLeft > 0) palm.fertilizedDaysLeft--;

        if (palm.stage === 'nursery' && palm.ageDays >= NURSERY_END_DAY) {
          palm.stage = 'tbm';
          pushNotification(state, `Tile (${x},${y}) palm entered TBM (3-year cost sink).`, 'info');
        } else if (palm.stage === 'tbm' && palm.ageDays >= TBM_END_DAY) {
          palm.stage = 'tm';
          pushNotification(state, `Tile (${x},${y}) palm matured to TM (harvestable)!`, 'good');
        } else if (palm.stage === 'tm' && palm.ageDays >= REPLANT_AGE_DAY) {
          palm.stage = 'senescent';
          pushNotification(state, `Tile (${x},${y}) reached Year 25 — replanting required!`, 'warn');
        }

        if (palm.stage === 'tbm') tbmUpkeepCost += 32_000 * state.wageMultiplier;
        else if (palm.stage === 'nursery') tbmUpkeepCost += 14_000 * state.wageMultiplier;
        else tbmUpkeepCost += 9_500 * state.wageMultiplier;

        const waterOptimal = tile.waterLevel >= 38 && tile.waterLevel <= 68;
        const deltaHealth = waterOptimal ? 0.35 : tile.waterLevel > 80 || tile.waterLevel < 24 ? -1.4 : -0.35;
        palm.health = clamp(palm.health + deltaHealth, 15, 100);

        if (palm.stage === 'tm') {
          tile.soilFertility = clamp(tile.soilFertility - 0.02, 12, 100);
          palm.yieldReadyKg = clamp(palm.yieldReadyKg + getDailyYieldRate(tile), 0, 520);
        } else if (palm.stage === 'senescent') {
          palm.yieldReadyKg = clamp(palm.yieldReadyKg + getDailyYieldRate(tile), 0, 180);
        }

        if (state.autoHarvest && (palm.stage === 'tm' || palm.stage === 'senescent') && palm.yieldReadyKg >= 220) {
          harvestTile(state, tile);
          autoHarvestCount++;
        }
      }
    }
  }

  // Tick Phase 1 disasters & dynamic regulations
  tickLabor(state);
  tickPeatFiresAndHaze(state);
  tickRegulations(state);
  tickMarketAndRival(state);
  tickPksMill(state);
  tickFinance(state);
  tickParcelRents(state);
  runAssignedWorkerTasks(state);

  dailyFixedCost += Math.round(tbmUpkeepCost);
  if (dailyFixedCost > 0) {
    state.cash -= dailyFixedCost;
    state.totalExpenses += dailyFixedCost;
  }

  if (autoHarvestCount > 0) {
    pushNotification(state, `Auto-harvested ${autoHarvestCount} ripe palm tile(s).`, 'info');
  }

  if (state.autoDispatch && state.tbsBatches.some((b) => !b.inTransit)) {
    dispatchAvailableTrucks(state);
  }

  if (state.day >= state.nextAuditDay) {
    state.nextAuditDay = state.day + DAYS_PER_MONTH;
    runMonthlyForestryAudit(state);
  }
}

export function advanceSimulation(state: GameState, dtSeconds: number): boolean {
  if (state.speed === 0 || state.activeAudit) return false;

  const gameDaysDelta = dtSeconds * state.speed;
  const gameHoursDelta = gameDaysDelta * 24;

  for (const batch of state.tbsBatches) {
    batch.ageHours += gameHoursDelta;
    batch.ffaPercent = computeFfaPercent(batch.ageHours);
  }

  tickTrucks(state, gameHoursDelta);

  state.dayAccumulator += gameDaysDelta;
  let steppedDay = false;
  while (state.dayAccumulator >= 1) {
    state.dayAccumulator -= 1;
    stepOneDay(state);
    steppedDay = true;
    if (state.activeAudit) break;
  }
  return steppedDay;
}

export function harvestTile(state: GameState, tile: Tile): boolean {
  if (!tile.palm || tile.palm.yieldReadyKg < 25) return false;
  if (state.labor.strikeDaysLeft > 0) {
    pushNotification(state, 'Cannot harvest — pemanen crews are on strike!', 'danger');
    return false;
  }
  const cap = computeDailyHarvestCapacity(state);
  if (state.labor.harvestedTodayKg >= cap) {
    pushNotification(state, `Daily harvest cap hit (${cap} kg). Hire crew or buy angkong!`, 'warn');
    return false;
  }
  const avail = Math.max(0, cap - state.labor.harvestedTodayKg);
  const mass = Math.round(Math.min(tile.palm.yieldReadyKg, avail));
  if (mass < 20) return false;
  tile.palm.yieldReadyKg -= mass;
  tile.palm.lastHarvestDay = state.day;
  state.labor.harvestedTodayKg += mass;
  state.harvestedCount++;

  // Pay per-kg premi harvest bonus directly
  const premiCost = mass * state.labor.premiPerKgIdr;
  if (premiCost > 0) {
    state.cash -= premiCost;
    state.totalExpenses += premiCost;
  }

  state.tbsBatches.push({
    id: state.nextId++,
    massKg: mass,
    harvestedAtDay: state.day,
    ageHours: 0,
    ffaPercent: computeFfaPercent(0),
    inTransit: false,
    truckId: null
  });
  return true;
}

export function applyToolToTile(state: GameState, tile: Tile, tool: ToolId = state.activeTool): boolean {
  if (tool === 'inspect') {
    state.selectedTile = { x: tile.x, y: tile.y };
    return true;
  }

  state.selectedTile = { x: tile.x, y: tile.y };

  if (!tile.owned) {
    pushNotification(state, 'Buy or Rent this parcel first to work on it!', 'info');
    return false;
  }
  if (tool === 'extinguish') {
    return extinguishTileFire(state, tile);
  }

  if (tile.structure === 'mill_gate' || tile.structure === 'office' || tile.structure === 'nursery_pad') {
    return false;
  }

  switch (tool) {
    case 'clear': {
      if (tile.cleared) return false;
      const cost =
        tile.legality === 'protected_forest' ? COSTS.clearCostProtected : COSTS.clearCostLegal;
      if (state.cash < cost) {
        pushNotification(state, `Need ${formatIdr(cost)} to clear land.`, 'warn');
        return false;
      }
      state.cash -= cost;
      state.totalExpenses += cost;
      tile.cleared = true;
      state.clearedCount++;
      if (tile.legality === 'protected_forest') {
        state.auditHeat = clamp(state.auditHeat + 8, 0, 100);
        pushNotification(
          state,
          `Encroached Protected Forest at (${tile.x},${tile.y})! Audit risk rising.`,
          'danger'
        );
      } else {
        pushNotification(state, `Cleared legal land at (${tile.x},${tile.y}).`, 'info');
      }
      return true;
    }

    case 'plant': {
      if (!tile.cleared || tile.structure !== 'none') return false;
      if (state.cash < COSTS.plantCost) {
        pushNotification(state, `Need ${formatIdr(COSTS.plantCost)} to plant nursery seedlings.`, 'warn');
        return false;
      }
      state.cash -= COSTS.plantCost;
      state.totalExpenses += COSTS.plantCost;
      tile.structure = 'palm';
      tile.burned = false;
      state.plantedCount++;
      tile.palm = {
        stage: 'nursery',
        ageDays: 0,
        health: 92,
        yieldReadyKg: 0,
        lastHarvestDay: state.day,
        fertilizedDaysLeft: 0
      };
      pushNotification(state, `Planted nursery sawit at (${tile.x},${tile.y}).`, 'good');
      return true;
    }

    case 'harvest': {
      const ok = harvestTile(state, tile);
      if (ok) {
        pushNotification(state, `Harvested TBS from (${tile.x},${tile.y}). Dispatch truck < 48h!`, 'good');
      }
      return ok;
    }

    case 'replant': {
      if (!tile.palm || (tile.palm.stage !== 'senescent' && tile.palm.ageDays < REPLANT_AGE_DAY - 365)) {
        pushNotification(state, 'Replant tool targets Year 25+ senescent palms.', 'info');
        return false;
      }
      if (state.cash < COSTS.replantCost) {
        pushNotification(state, `Need ${formatIdr(COSTS.replantCost)} to fell & replant.`, 'warn');
        return false;
      }
      state.cash -= COSTS.replantCost;
      state.totalExpenses += COSTS.replantCost;
      tile.soilFertility = clamp(tile.soilFertility + 15, 0, 100);
      tile.palm = {
        stage: 'nursery',
        ageDays: 0,
        health: 95,
        yieldReadyKg: 0,
        lastHarvestDay: state.day,
        fertilizedDaysLeft: 30
      };
      pushNotification(state, `Replanted aged palm at (${tile.x},${tile.y}).`, 'good');
      return true;
    }

    case 'fertilize': {
      if (!tile.palm) return false;
      const fertCost = Math.round(COSTS.fertilizeCost * state.fertilizerCostMultiplier);
      if (state.cash < fertCost) {
        pushNotification(state, `Need ${formatIdr(fertCost)} for NPK fertilizer.`, 'warn');
        return false;
      }
      state.cash -= fertCost;
      state.totalExpenses += fertCost;
      tile.soilFertility = clamp(tile.soilFertility + 18, 0, 100);
      tile.palm.fertilizedDaysLeft = 120;
      tile.palm.health = clamp(tile.palm.health + 12, 0, 100);
      pushNotification(state, `Fertilized (${tile.x},${tile.y}) (-${formatIdr(fertCost)}).`, 'good');
      return true;
    }

    case 'parit': {
      if (!tile.cleared || tile.structure === 'parit') return false;
      if (state.cash < COSTS.paritCost) {
        pushNotification(state, `Need ${formatIdr(COSTS.paritCost)} to dig drainage trench (parit).`, 'warn');
        return false;
      }
      state.cash -= COSTS.paritCost;
      state.totalExpenses += COSTS.paritCost;
      tile.structure = 'parit';
      tile.palm = null;
      tile.fireIntensity = 0;
      pushNotification(state, `Dug water trench (parit) at (${tile.x},${tile.y}).`, 'good');
      return true;
    }

    case 'road': {
      if (!tile.cleared || tile.structure === 'road') return false;
      if (state.cash < COSTS.roadBuildCost) {
        pushNotification(state, `Need ${formatIdr(COSTS.roadBuildCost)} to build dirt road.`, 'warn');
        return false;
      }
      state.cash -= COSTS.roadBuildCost;
      state.totalExpenses += COSTS.roadBuildCost;
      tile.structure = 'road';
      tile.palm = null;
      tile.roadCondition = 95;
      pushNotification(state, `Built estate road at (${tile.x},${tile.y}).`, 'good');
      return true;
    }

    case 'repair_road': {
      if (tile.structure !== 'road' || tile.roadCondition >= 98) return false;
      if (state.cash < COSTS.roadRepairCost) {
        pushNotification(state, `Need ${formatIdr(COSTS.roadRepairCost)} to grade & gravel road.`, 'warn');
        return false;
      }
      state.cash -= COSTS.roadRepairCost;
      state.totalExpenses += COSTS.roadRepairCost;
      tile.roadCondition = 100;
      pushNotification(state, `Repaired road at (${tile.x},${tile.y}) to 100%.`, 'good');
      return true;
    }
  }
}


/**
 * Automated daily worker execution when player assigns crew to Clear, Plant, or Harvest.
 * Makes worker management genuinely tangible on the map!
 */
function runAssignedWorkerTasks(state: GameState): void {
  const l = state.labor;
  if (l.crewCount <= 0 || l.strikeDaysLeft > 0 || l.assignedTask === 'idle') return;

  const actionsLeft = Math.max(1, Math.min(4, Math.floor(l.crewCount / 2) || 1));
  let done = 0;

  for (let y = 0; y < GRID_SIZE && done < actionsLeft; y++) {
    for (let x = 0; x < GRID_SIZE && done < actionsLeft; x++) {
      const tile = state.grid[y][x];
      if (!tile.owned || tile.structure === 'mill_gate' || tile.structure === 'office') continue;

      if (l.assignedTask === 'clear' && !tile.cleared) {
        if (applyToolToTile(state, tile, 'clear')) done++;
      } else if (l.assignedTask === 'plant' && tile.cleared && tile.structure === 'none') {
        if (applyToolToTile(state, tile, 'plant')) done++;
      } else if (l.assignedTask === 'harvest' && tile.palm && tile.palm.yieldReadyKg >= 120) {
        if (harvestTile(state, tile)) done++;
      }
    }
  }
}
