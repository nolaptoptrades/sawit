import { COSTS, GameState, LaborState } from '../core/types';
import { clamp, formatIdr } from '../core/pwa';
import { pushNotification } from './economy';

export const BASE_MARKET_WAGE_IDR = 145_000;
export const KG_PER_WORKER_DAY = 320;
export const KG_PER_ANGKONG_DAY = 550;

export function createInitialLaborState(): LaborState {
  return {
    crewCount: 4,
    angkongCount: 3,
    dailyWageIdr: BASE_MARKET_WAGE_IDR,
    premiPerKgIdr: 60,
    morale: 76,
    strikeDaysLeft: 0,
    unpaidDaysStreak: 0,
    harvestedTodayKg: 0,
    dailyCapacityKg: 1200
  };
}

/**
 * Effective daily harvest throughput in kg/day limited by BOTH crew morale
 * and angkong wheelbarrow availability (real bottleneck!).
 */
export function computeDailyHarvestCapacity(state: GameState): number {
  const l = state.labor;
  if (l.strikeDaysLeft > 0 || l.crewCount <= 0) return 0;

  const moraleFactor = 0.45 + (l.morale / 100) * 0.65;
  const premiBoost = l.premiPerKgIdr >= 140 ? 1.2 : l.premiPerKgIdr >= 60 ? 1.08 : 1.0;
  const crewCap = l.crewCount * KG_PER_WORKER_DAY * moraleFactor * premiBoost;
  const angkongCap = Math.max(1, l.angkongCount) * KG_PER_ANGKONG_DAY;

  return Math.round(Math.min(crewCap, angkongCap));
}

export function getExpectedDailyPayroll(state: GameState): number {
  const l = state.labor;
  return Math.round(l.crewCount * l.dailyWageIdr * state.wageMultiplier);
}

export function hireCrewMember(state: GameState): boolean {
  if (state.cash < COSTS.hireCrewFee) {
    pushNotification(state, `Need ${formatIdr(COSTS.hireCrewFee)} recruitment fee to hire pemanen.`, 'warn');
    return false;
  }
  state.cash -= COSTS.hireCrewFee;
  state.totalExpenses += COSTS.hireCrewFee;
  state.labor.crewCount++;
  state.labor.dailyCapacityKg = computeDailyHarvestCapacity(state);
  pushNotification(state, `Hired 1 pemanen (crew: ${state.labor.crewCount}).`, 'good');
  return true;
}

export function dismissCrewMember(state: GameState): boolean {
  if (state.labor.crewCount <= 1) {
    pushNotification(state, 'Must keep at least 1 pemanen on the estate.', 'warn');
    return false;
  }
  state.labor.crewCount--;
  state.labor.morale = clamp(state.labor.morale - 6, 0, 100);
  state.labor.dailyCapacityKg = computeDailyHarvestCapacity(state);
  pushNotification(state, `Dismissed 1 pemanen (-6% morale).`, 'warn');
  return true;
}

export function buyAngkong(state: GameState): boolean {
  if (state.cash < COSTS.angkongCost) {
    pushNotification(state, `Need ${formatIdr(COSTS.angkongCost)} to buy an angkong wheelbarrow.`, 'warn');
    return false;
  }
  state.cash -= COSTS.angkongCost;
  state.totalExpenses += COSTS.angkongCost;
  state.labor.angkongCount++;
  state.labor.dailyCapacityKg = computeDailyHarvestCapacity(state);
  pushNotification(state, `Bought 1 angkong wheelbarrow (total: ${state.labor.angkongCount}).`, 'good');
  return true;
}

export function adjustDailyWage(state: GameState, deltaIdr: number): void {
  state.labor.dailyWageIdr = clamp(state.labor.dailyWageIdr + deltaIdr, 95_000, 260_000);
}

export function cyclePremiBonus(state: GameState): void {
  const l = state.labor;
  if (l.premiPerKgIdr < 60) l.premiPerKgIdr = 60;
  else if (l.premiPerKgIdr < 140) l.premiPerKgIdr = 140;
  else l.premiPerKgIdr = 0;
  l.dailyCapacityKg = computeDailyHarvestCapacity(state);
}

export function settleStrike(state: GameState): boolean {
  const l = state.labor;
  if (l.strikeDaysLeft <= 0) return false;
  const settlement = Math.max(4_000_000, l.crewCount * 1_650_000);
  if (state.cash < settlement) {
    pushNotification(state, `Need ${formatIdr(settlement)} for emergency strike settlement.`, 'warn');
    return false;
  }
  state.cash -= settlement;
  state.totalExpenses += settlement;
  l.strikeDaysLeft = 0;
  l.unpaidDaysStreak = 0;
  l.morale = clamp(l.morale + 28, 35, 80);
  l.dailyCapacityKg = computeDailyHarvestCapacity(state);
  pushNotification(state, `Strike settled (-${formatIdr(settlement)}). Crews back in the blocks.`, 'good');
  return true;
}

/**
 * Daily labor payroll, morale dynamics, resignation, and strike checks.
 */
export function tickLabor(state: GameState): void {
  const l = state.labor;
  l.harvestedTodayKg = 0;

  // Payroll check
  const payroll = getExpectedDailyPayroll(state);
  if (state.cash >= payroll - 2_000_000) {
    state.cash -= payroll;
    state.totalExpenses += payroll;
    l.unpaidDaysStreak = 0;
  } else {
    l.unpaidDaysStreak++;
    l.morale = clamp(l.morale - 9, 0, 100);
    pushNotification(state, `Payroll shortfall! Unpaid streak: ${l.unpaidDaysStreak}d.`, 'danger');
  }

  // Active strike countdown
  if (l.strikeDaysLeft > 0) {
    l.strikeDaysLeft--;
    l.dailyCapacityKg = 0;
    if (l.strikeDaysLeft === 0) {
      l.morale = clamp(l.morale + 14, 25, 70);
      pushNotification(state, 'Pemanen strike ended. Crews cautiously returned.', 'info');
    }
    return;
  }

  // Morale drivers: wage vs UMK target, premi bonus, haze, heavy rain/El Niño
  const targetWage = BASE_MARKET_WAGE_IDR * state.wageMultiplier + state.rival.wagePressureIdr;
  const wageRatio = l.dailyWageIdr / targetWage;
  let moraleDelta = 0;

  if (wageRatio >= 1.12) moraleDelta += 1.6;
  else if (wageRatio >= 0.98) moraleDelta += 0.35;
  else if (wageRatio >= 0.85) moraleDelta -= 1.5;
  else moraleDelta -= 3.6;

  if (l.premiPerKgIdr >= 140) moraleDelta += 1.4;
  else if (l.premiPerKgIdr >= 60) moraleDelta += 0.45;
  else moraleDelta -= 0.6;

  // Environmental hardship
  if (state.hazeLevel > 30) moraleDelta -= 2.2;
  if (state.rainfallMm > 75) moraleDelta -= 0.9;
  if (state.isElNino) moraleDelta -= 0.6;

  l.morale = clamp(l.morale + moraleDelta, 0, 100);
  l.dailyCapacityKg = computeDailyHarvestCapacity(state);

  // Strike trigger if morale collapses or payroll bounces repeatedly
  const strikeChance =
    l.unpaidDaysStreak >= 2
      ? 0.55
      : l.morale < 20
        ? 0.38
        : l.morale < 30
          ? 0.14
          : 0;

  if (strikeChance > 0 && Math.random() < strikeChance) {
    l.strikeDaysLeft = 3 + Math.floor(Math.random() * 4);
    l.dailyCapacityKg = 0;
    pushNotification(
      state,
      `MOGOK KERJA! Pemanen crews on strike for ${l.strikeDaysLeft} days—no TBS harvested!`,
      'danger'
    );
  }
}
