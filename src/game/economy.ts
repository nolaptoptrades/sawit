import { AuditEvent, COSTS, GameState, NotificationItem } from '../core/types';
import { clamp, formatIdr } from '../core/pwa';

export function pushNotification(
  state: GameState,
  text: string,
  severity: NotificationItem['severity'] = 'info'
): void {
  state.notifications.unshift({
    id: state.nextId++,
    day: state.day,
    text,
    severity
  });
  if (state.notifications.length > 14) {
    state.notifications.length = 14;
  }
}

/**
 * Computes FFA (Free Fatty Acid) acidity % given batch age in hours.
 * 0-48h: gradual climb (1.4% -> ~4.2%).
 * >48h: sharp exponential spike severely slashing mill price.
 */
export function computeFfaPercent(ageHours: number): number {
  if (ageHours <= 48) {
    return clamp(1.4 + (ageHours / 48) * 2.8, 1.4, 4.4);
  }
  const overHours = ageHours - 48;
  // Steep post-48h acidification curve
  return clamp(4.2 + overHours * 0.24 + Math.pow(overHours / 18, 1.65) * 1.4, 4.2, 35);
}

/**
 * Mill price multiplier based on FFA acidity %.
 */
export function getFfaPriceMultiplier(ffaPercent: number): number {
  if (ffaPercent <= 3.5) return 1.0;
  if (ffaPercent <= 5.0) {
    // 3.5% -> 100%, 5.0% -> 82%
    return 1.0 - ((ffaPercent - 3.5) / 1.5) * 0.18;
  }
  if (ffaPercent <= 10.0) {
    // 5.0% -> 82%, 10.0% -> 46%
    return 0.82 - ((ffaPercent - 5.0) / 5.0) * 0.36;
  }
  // >10%: salvage / near-rejection
  return clamp(0.46 - ((ffaPercent - 10.0) / 20.0) * 0.31, 0.15, 0.46);
}

/**
 * Updates fluctuating daily CPO market price and derived TBS base price.
 */
export function updateCpoMarket(state: GameState): void {
  const meanCpo = 13_800;
  const pull = (meanCpo - state.cpoPriceIdrPerKg) * 0.04;
  const shock = (Math.random() - 0.5) * 950;
  const seasonal = Math.sin(state.seasonPhase * Math.PI * 2) * 180;
  state.cpoPriceIdrPerKg = Math.round(
    clamp(state.cpoPriceIdrPerKg + pull + shock + seasonal * 0.15, 10_200, 17_800)
  );
  // TBS mill reference price (~21% of CPO benchmark)
  state.tbsBasePriceIdrPerKg = Math.round(state.cpoPriceIdrPerKg * 0.21);
  state.cpoHistory.push(state.cpoPriceIdrPerKg);
  if (state.cpoHistory.length > 90) {
    state.cpoHistory.shift();
  }
}

export function countEncroachedTiles(state: GameState): {
  total: number;
  peat: number;
} {
  let total = 0;
  let peat = 0;
  for (const row of state.grid) {
    for (const tile of row) {
      if (tile.legality === 'protected_forest' && tile.cleared) {
        total++;
        if (tile.isPeatland) peat++;
      }
    }
  }
  return { total, peat };
}

/**
 * Monthly satellite/forestry audit check on encroached protected forest tiles.
 */
export function runMonthlyForestryAudit(state: GameState): void {
  const { total, peat } = countEncroachedTiles(state);
  if (total === 0) {
    // Cool down heat gradually if clean
    state.auditHeat = Math.max(0, state.auditHeat - 4);
    return;
  }

  // Satellite detection probability increases with illegal footprint + peatland + heat
  const detectChance = clamp(
    0.18 + total * 0.055 + peat * 0.05 + state.auditHeat * 0.004,
    0.15,
    0.92
  );

  if (Math.random() <= detectChance) {
    const fineAmount =
      total * 18_000_000 + peat * 12_000_000 + Math.round(state.auditHeat * 550_000);
    const bribeAmount = Math.round(fineAmount * 0.28);
    const bribeCatchChance = clamp(0.16 + state.auditHeat * 0.0065, 0.16, 0.72);

    const audit: AuditEvent = {
      id: state.nextId++,
      dayTriggered: state.day,
      encroachedTileCount: total,
      peatEncroachedCount: peat,
      fineAmount,
      bribeAmount,
      bribeCatchChance,
      resolved: false
    };

    state.activeAudit = audit;
    state.speed = 0; // Auto-pause so player makes the critical political choice
    pushNotification(
      state,
      `Satellite Audit! ${total} illegal tile(s) flagged (${peat} peatland). Choose: Fine or Uang Koordinasi.`,
      'danger'
    );
  } else {
    state.auditHeat = clamp(state.auditHeat + 2, 0, 100);
    pushNotification(
      state,
      `Monthly forestry scan passed undetected (${total} illegal tile(s) active).`,
      'warn'
    );
  }
}

export function resolveAuditFine(state: GameState): void {
  const audit = state.activeAudit;
  if (!audit) return;

  state.cash -= audit.fineAmount;
  state.totalExpenses += audit.fineAmount;
  state.auditHeat = Math.max(0, state.auditHeat - 18);

  // Legalize cleared tiles via penalty settlement (remediation permit)
  for (const row of state.grid) {
    for (const tile of row) {
      if (tile.legality === 'protected_forest' && tile.cleared) {
        tile.legality = 'legal';
      }
    }
  }

  pushNotification(
    state,
    `Paid official forestry fine of ${formatIdr(audit.fineAmount)}. Flagged tiles settled.`,
    'warn'
  );
  state.activeAudit = null;
}

export function resolveAuditBribe(state: GameState): void {
  const audit = state.activeAudit;
  if (!audit) return;

  state.cash -= audit.bribeAmount;
  state.totalExpenses += audit.bribeAmount;

  const backfired = Math.random() < audit.bribeCatchChance;
  if (backfired) {
    const doublePenalty = Math.round(audit.fineAmount * 1.45);
    state.cash -= doublePenalty;
    state.totalExpenses += doublePenalty;
    state.auditHeat = clamp(state.auditHeat + 28, 0, 100);
    pushNotification(
      state,
      `Uang koordinasi backfired! Anti-graft escalated penalty: -${formatIdr(doublePenalty)} & +28 Heat.`,
      'danger'
    );
  } else {
    state.auditHeat = clamp(state.auditHeat + 14, 0, 100);
    pushNotification(
      state,
      `Insider paid (${formatIdr(audit.bribeAmount)}). Report buried—Audit Heat increased.`,
      'warn'
    );
  }

  state.activeAudit = null;
}

export function getMaintenanceUpgradeCost(level: number): number {
  return Math.round(COSTS.maintenanceRdBaseCost * Math.pow(1.65, level));
}

export function upgradeTruckMaintenance(state: GameState): boolean {
  if (state.truckMaintenanceLevel >= 5) return false;
  const cost = getMaintenanceUpgradeCost(state.truckMaintenanceLevel);
  if (state.cash < cost) {
    pushNotification(state, `Need ${formatIdr(cost)} for Truck Maintenance R&D.`, 'warn');
    return false;
  }
  state.cash -= cost;
  state.totalExpenses += cost;
  state.truckMaintenanceLevel++;
  pushNotification(
    state,
    `Truck Maintenance R&D upgraded to Lv.${state.truckMaintenanceLevel}. Breakdown risk reduced!`,
    'good'
  );
  return true;
}
