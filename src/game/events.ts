import { COSTS, GRID_SIZE, GameState, RegulationEvent, RegulationType, Tile } from '../core/types';
import { clamp, formatIdr } from '../core/pwa';
import { pushNotification } from './economy';

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

/**
 * Daily El Niño drought, peatland (gambut) ignition, fire spread, and haze sanctions.
 */
export function tickPeatFiresAndHaze(state: GameState): void {
  // Toggle occasional El Niño drought windows
  if (state.day > 45 && state.day % 90 === 0) {
    const enterElNino = Math.random() < 0.42;
    if (enterElNino !== state.isElNino) {
      state.isElNino = enterElNino;
      pushNotification(
        state,
        enterElNino
          ? 'El Niño drought declared! Rainfall drops sharply—watch dry peatland (gambut)!'
          : 'El Niño subsided. Normal monsoon rainfall returning.',
        enterElNino ? 'danger' : 'good'
      );
    }
  }

  let activeFires = 0;
  const igniteCandidates: Tile[] = [];

  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = state.grid[y][x];

      // Natural ignition chance on over-drained cleared peatland
      if (tile.isPeatland && tile.cleared && tile.waterLevel < 35 && tile.fireIntensity === 0) {
        const dryness = (35 - tile.waterLevel) / 35;
        const baseIgnite = (state.isElNino ? 0.028 : 0.008) * dryness;
        if (Math.random() < baseIgnite) {
          igniteCandidates.push(tile);
        }
      }

      if (tile.fireIntensity > 0) {
        activeFires++;
        // Rain slowly suppresses small fires
        const rainSuppress = state.rainfallMm > 45 ? (state.rainfallMm - 40) * 0.45 : 0;
        const fuelBurn = tile.isPeatland ? 4.5 : 1.5;
        tile.fireIntensity = clamp(tile.fireIntensity + fuelBurn - rainSuppress, 0, 100);

        // Burn damage to palms & soil fertility
        if (tile.palm) {
          tile.palm.health = clamp(tile.palm.health - 9, 0, 100);
          if (tile.palm.health <= 10 || tile.fireIntensity >= 85) {
            tile.palm = null;
            tile.structure = 'none';
            tile.burned = true;
            tile.soilFertility = clamp(tile.soilFertility - 22, 10, 100);
            pushNotification(state, `Fire destroyed palm at (${x},${y})!`, 'danger');
          }
        }

        // Spread to dry adjacent tiles
        if (tile.fireIntensity > 45) {
          for (const [dx, dy] of NEIGHBORS) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= GRID_SIZE || ny >= GRID_SIZE) continue;
            const nb = state.grid[ny][nx];
            if (
              nb.cleared &&
              nb.structure !== 'parit' &&
              nb.fireIntensity === 0 &&
              nb.waterLevel < 45 &&
              Math.random() < (nb.isPeatland ? 0.09 : 0.03)
            ) {
              igniteCandidates.push(nb);
            }
          }
        }

        // Self-extinguish only if drenched
        if (tile.fireIntensity <= 0) {
          tile.fireIntensity = 0;
        }
      }
    }
  }

  for (const t of igniteCandidates) {
    if (t.fireIntensity === 0) {
      t.fireIntensity = 38;
      activeFires++;
      pushNotification(
        state,
        `Peat fire ignited at (${t.x},${t.y})! Use Extinguish or dig wet parit!`,
        'danger'
      );
    }
  }

  // Update smoke haze & KLHK haze sanction risk
  if (activeFires > 0) {
    state.hazeLevel = clamp(state.hazeLevel + activeFires * 3.2, 0, 100);
    if (state.hazeLevel >= 65 && Math.random() < 0.14) {
      const fine = 14_000_000 + activeFires * 5_000_000;
      state.cash -= fine;
      state.totalExpenses += fine;
      state.auditHeat = clamp(state.auditHeat + 9, 0, 100);
      pushNotification(
        state,
        `Haze emergency! Emergency penalty -${formatIdr(fine)} & +9 Audit Heat.`,
        'danger'
      );
    }
  } else {
    state.hazeLevel = Math.max(0, state.hazeLevel - 4.5);
  }
}

export function extinguishTileFire(state: GameState, tile: Tile): boolean {
  if (tile.fireIntensity <= 0) return false;
  if (state.cash < COSTS.extinguishCost) {
    pushNotification(
      state,
      `Need ${formatIdr(COSTS.extinguishCost)} to deploy fire-suppression team.`,
      'warn'
    );
    return false;
  }
  state.cash -= COSTS.extinguishCost;
  state.totalExpenses += COSTS.extinguishCost;
  tile.fireIntensity = 0;
  tile.waterLevel = clamp(tile.waterLevel + 18, 0, 100);
  pushNotification(state, `Extinguished peat fire at (${tile.x},${tile.y}).`, 'good');
  return true;
}

/**
 * Dynamic government regulation & policy shocks that create real estate pressure.
 */
export function tickRegulations(state: GameState): void {
  // Expire active regulation
  if (state.activeRegulation && state.day >= state.activeRegulation.endsOnDay) {
    pushNotification(
      state,
      `Policy ended: ${state.activeRegulation.title}. Markets stabilizing.`,
      'info'
    );
    state.activeRegulation = null;
    state.cpoExportMultiplier = 1.0;
    state.fertilizerCostMultiplier = 1.0;
    state.wageMultiplier = 1.0;
  }

  if (state.activeRegulation || state.day < state.nextRegulationDay) return;

  // Schedule next policy review in 55–85 days
  state.nextRegulationDay = state.day + 55 + Math.round(Math.random() * 30);

  const pool: RegulationType[] = [
    'export_ban',
    'fertilizer_shock',
    'wage_hike',
    'peat_rewetting_order'
  ];
  const pick = pool[Math.floor(Math.random() * pool.length)];

  let event: RegulationEvent | null = null;

  if (pick === 'export_ban') {
    state.cpoExportMultiplier = 0.78;
    event = {
      id: state.nextId++,
      type: 'export_ban',
      title: 'DMO / CPO Export Restriction',
      description: 'Domestic Market Obligation imposed: mill TBS prices slashed -22% for 25 days.',
      dayStarted: state.day,
      endsOnDay: state.day + 25
    };
  } else if (pick === 'fertilizer_shock') {
    state.fertilizerCostMultiplier = 1.45;
    event = {
      id: state.nextId++,
      type: 'fertilizer_shock',
      title: 'NPK Fertilizer Subsidy Cut',
      description: 'Global potash/NPK spike: fertilizer costs +45% for 30 days.',
      dayStarted: state.day,
      endsOnDay: state.day + 30
    };
  } else if (pick === 'wage_hike') {
    state.wageMultiplier = 1.2;
    event = {
      id: state.nextId++,
      type: 'wage_hike',
      title: 'Regional Minimum Wage (UMK) Hike',
      description: 'Daily estate upkeep & labor expenses rise +20% for 35 days.',
      dayStarted: state.day,
      endsOnDay: state.day + 35
    };
  } else {
    // Immediate peatland rewetting inspection
    let dryPeat = 0;
    for (const row of state.grid) {
      for (const tile of row) {
        if (tile.isPeatland && tile.cleared && tile.waterLevel < 40) {
          dryPeat++;
        }
      }
    }
    if (dryPeat > 0) {
      const fine = dryPeat * 6_500_000;
      state.cash -= fine;
      state.totalExpenses += fine;
      state.auditHeat = clamp(state.auditHeat + 6, 0, 100);
      event = {
        id: state.nextId++,
        type: 'peat_rewetting_order',
        title: 'Peatland Rewetting Order (BRGM)',
        description: `${dryPeat} over-drained gambut tile(s) (<40% water) fined -${formatIdr(fine)}.`,
        dayStarted: state.day,
        endsOnDay: state.day + 15
      };
    }
  }

  if (event) {
    state.activeRegulation = event;
    pushNotification(state, `${event.title}: ${event.description}`, 'warn');
  }
}
