import { COSTS, GameState, PksMillState } from '../core/types';
import { clamp, formatIdr } from '../core/pwa';
import { computeFfaPercent, pushNotification } from './economy';
import { getBuyerPriceMultiplier } from './market';

export const PKS_BASE_CAPACITY_KG_DAY = 6000;
export const PKS_DAILY_FIXED_UPKEEP = 1_850_000;

export function createInitialMillState(): PksMillState {
  return {
    owned: false,
    boilerCondition: 100,
    effluentLevel: 12,
    rawTbsQueueKg: 0,
    queueAvgAgeHours: 0,
    lastOerPct: 21.5,
    shutdownDaysLeft: 0
  };
}

export function buildPksMill(state: GameState): boolean {
  if (state.mill.owned) return false;
  if (state.cash < COSTS.millBuildCost) {
    pushNotification(
      state,
      `Need ${formatIdr(COSTS.millBuildCost)} to construct estate PKS Mill.`,
      'warn'
    );
    return false;
  }
  state.cash -= COSTS.millBuildCost;
  state.totalExpenses += COSTS.millBuildCost;
  state.mill.owned = true;
  state.mill.boilerCondition = 100;
  state.mill.effluentLevel = 10;
  state.mill.shutdownDaysLeft = 0;
  pushNotification(
    state,
    'Estate PKS Mill online! Watch Boiler condition & IPAL effluent pond levels.',
    'good'
  );
  return true;
}

export function repairBoiler(state: GameState): boolean {
  const m = state.mill;
  if (!m.owned || (m.boilerCondition >= 98 && m.shutdownDaysLeft === 0)) return false;
  const dmg = Math.max(10, 100 - m.boilerCondition);
  const cost = Math.round(4_500_000 + dmg * 140_000);
  if (state.cash < cost) {
    pushNotification(state, `Need ${formatIdr(cost)} to overhaul PKS boiler.`, 'warn');
    return false;
  }
  state.cash -= cost;
  state.totalExpenses += cost;
  m.boilerCondition = 100;
  m.shutdownDaysLeft = 0;
  pushNotification(state, `PKS Boiler overhauled to 100% (-${formatIdr(cost)}).`, 'good');
  return true;
}

export function treatIpalPond(state: GameState): boolean {
  const m = state.mill;
  if (!m.owned || m.effluentLevel < 20) return false;
  const cost = Math.round(2_800_000 + m.effluentLevel * 75_000);
  if (state.cash < cost) {
    pushNotification(state, `Need ${formatIdr(cost)} to treat & drain IPAL effluent pond.`, 'warn');
    return false;
  }
  state.cash -= cost;
  state.totalExpenses += cost;
  m.effluentLevel = clamp(m.effluentLevel - 58, 0, 100);
  pushNotification(state, `IPAL POME effluent treated (-${formatIdr(cost)}).`, 'good');
  return true;
}

/**
 * Computes live Oil Extraction Rate (OER %) from boiler health & queued TBS FFA acidity.
 */
export function computeEffectiveOer(mill: PksMillState): number {
  const ffa = computeFfaPercent(mill.queueAvgAgeHours);
  const boilerFactor = 0.72 + (mill.boilerCondition / 100) * 0.28;
  const ffaLoss = Math.max(0, (ffa - 2.5) * 0.38);
  return clamp(24.2 * boilerFactor - ffaLoss, 12.0, 24.5);
}

/**
 * Routes a truck load directly into the player's own PKS loading ramp queue.
 */
export function queueAtOwnMill(state: GameState, massKg: number, avgAgeHours: number): void {
  const m = state.mill;
  const total = m.rawTbsQueueKg + massKg;
  if (total > 0) {
    m.queueAvgAgeHours =
      (m.queueAvgAgeHours * m.rawTbsQueueKg + avgAgeHours * massKg) / total;
  }
  m.rawTbsQueueKg = total;
}

/**
 * Daily PKS processing: converts queued TBS into CPO revenue, wears boiler, fills IPAL.
 */
export function tickPksMill(state: GameState): void {
  const m = state.mill;
  if (!m.owned) return;

  // Daily mill fixed upkeep
  state.cash -= PKS_DAILY_FIXED_UPKEEP;
  state.totalExpenses += PKS_DAILY_FIXED_UPKEEP;

  // Rain also adds runoff to the open IPAL effluent pond
  if (state.rainfallMm > 40) {
    m.effluentLevel = clamp(m.effluentLevel + (state.rainfallMm - 38) * 0.08, 0, 100);
  }

  // Natural aging of unpressed TBS in the mill ramp
  if (m.rawTbsQueueKg > 0) {
    m.queueAvgAgeHours += 24;
  } else {
    m.queueAvgAgeHours = 0;
  }

  // Handle boiler breakdown shutdown
  if (m.shutdownDaysLeft > 0) {
    m.shutdownDaysLeft--;
    if (m.shutdownDaysLeft === 0) {
      m.boilerCondition = Math.max(35, m.boilerCondition);
      pushNotification(state, 'PKS Mill restarted after emergency boiler repair.', 'info');
    }
    return;
  }

  // Process queued TBS up to capacity (degraded when boiler is worn)
  if (m.rawTbsQueueKg > 0) {
    const capMult = 0.55 + (m.boilerCondition / 100) * 0.45;
    const capacity = Math.round(PKS_BASE_CAPACITY_KG_DAY * capMult);
    const processedKg = Math.min(m.rawTbsQueueKg, capacity);
    m.rawTbsQueueKg -= processedKg;

    const oerPct = computeEffectiveOer(m);
    m.lastOerPct = oerPct;
    const cpoKg = processedKg * (oerPct / 100);
    const effectiveCpoPrice =
      state.cpoPriceIdrPerKg * state.cpoExportMultiplier * getBuyerPriceMultiplier(state);
    const revenue = Math.round(cpoKg * effectiveCpoPrice);

    state.cash += revenue;
    state.totalRevenue += revenue;

    // Industrial wear & effluent build-up per tonne processed
    const tonnes = processedKg / 1000;
    m.boilerCondition = clamp(m.boilerCondition - tonnes * 0.85, 5, 100);
    m.effluentLevel = clamp(m.effluentLevel + tonnes * 1.45, 0, 100);

    pushNotification(
      state,
      `PKS pressed ${Math.round(processedKg)}kg TBS → ${Math.round(cpoKg)}kg CPO (OER ${oerPct.toFixed(1)}%) +${formatIdr(revenue)}`,
      oerPct < 19 ? 'warn' : 'good'
    );

    // Random boiler failure if neglected below 50%
    if (m.boilerCondition < 50) {
      const failChance = ((50 - m.boilerCondition) / 50) * 0.25;
      if (Math.random() < failChance) {
        m.shutdownDaysLeft = 2 + Math.floor(Math.random() * 3);
        pushNotification(
          state,
          `PKS BOILER FAILURE! Mill halted for ${m.shutdownDaysLeft}d—queued TBS aging!`,
          'danger'
        );
      }
    }
  }

  // IPAL effluent pond overflow environmental spill!
  if (m.effluentLevel >= 92) {
    const fine = 22_000_000;
    state.cash -= fine;
    state.totalExpenses += fine;
    state.auditHeat = clamp(state.auditHeat + 14, 0, 100);
    m.effluentLevel = 65;
    pushNotification(
      state,
      `IPAL EFFLUENT SPILL! Environmental fine -${formatIdr(fine)} & +14 Audit Heat!`,
      'danger'
    );
  }
}
