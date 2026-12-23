import { BuyerChannel, GameState, RivalState } from '../core/types';
import { clamp, formatIdr } from '../core/pwa';
import { countEncroachedTiles, pushNotification } from './economy';

export const BUYER_INFO: Record<
  BuyerChannel,
  { label: string; priceMult: number; desc: string }
> = {
  tengkulak: {
    label: 'Tengkulak (Gray)',
    priceMult: 0.88,
    desc: '-12% price, no questions asked, no mill delay penalty'
  },
  ispo: {
    label: 'ISPO Domestic',
    priceMult: 1.0,
    desc: '100% price, max 2 illegal tiles & heat < 65%'
  },
  rspo_eudr: {
    label: 'RSPO / EUDR Export',
    priceMult: 1.18,
    desc: '+18% premium, 0 illegal tiles & haze < 30%'
  }
};

export function createInitialRivalState(): RivalState {
  return {
    name: 'PT Sawit Nusantara',
    marketSharePct: 48,
    millQueueDelayHours: 2,
    wagePressureIdr: 0,
    poachCooldownDays: 22,
    floodCooldownDays: 14
  };
}

export function getBuyerPriceMultiplier(state: GameState): number {
  return BUYER_INFO[state.buyerChannel].priceMult;
}

export function checkBuyerCompliance(
  state: GameState,
  channel: BuyerChannel
): { ok: boolean; reason?: string } {
  const { total } = countEncroachedTiles(state);

  if (channel === 'tengkulak') return { ok: true };

  if (channel === 'ispo') {
    if (total > 2) return { ok: false, reason: `${total} illegal tiles (max 2 for ISPO)` };
    if (state.auditHeat >= 65) return { ok: false, reason: `Audit Heat ${state.auditHeat}% (must be < 65%)` };
    return { ok: true };
  }

  // rspo_eudr
  if (state.certificationSuspendedDays > 0) {
    return { ok: false, reason: `Suspended (${state.certificationSuspendedDays}d left)` };
  }
  if (total > 0) return { ok: false, reason: `Zero-deforestation required (${total} illegal tile(s))` };
  if (state.hazeLevel >= 30) return { ok: false, reason: `Haze ${Math.round(state.hazeLevel)}% (must be < 30%)` };
  return { ok: true };
}

export function switchBuyerChannel(state: GameState, target: BuyerChannel): boolean {
  if (state.buyerChannel === target) return false;
  const check = checkBuyerCompliance(state, target);
  if (!check.ok) {
    pushNotification(state, `Cannot sign ${BUYER_INFO[target].label}: ${check.reason}.`, 'warn');
    return false;
  }
  state.buyerChannel = target;
  pushNotification(
    state,
    `Switched buyer to ${BUYER_INFO[target].label} (${Math.round(BUYER_INFO[target].priceMult * 100)}% TBS price).`,
    target === 'rspo_eudr' ? 'good' : 'info'
  );
  return true;
}

/**
 * Daily compliance enforcement + Rival Estate AI (mill flooding & worker poaching).
 */
export function tickMarketAndRival(state: GameState): void {
  if (state.certificationSuspendedDays > 0) {
    state.certificationSuspendedDays--;
  }

  // Enforce active certification compliance
  if (state.buyerChannel !== 'tengkulak') {
    const check = checkBuyerCompliance(state, state.buyerChannel);
    if (!check.ok) {
      const oldLabel = BUYER_INFO[state.buyerChannel].label;
      const breachFee = state.buyerChannel === 'rspo_eudr' ? 12_000_000 : 4_500_000;
      state.cash -= breachFee;
      state.totalExpenses += breachFee;
      if (state.buyerChannel === 'rspo_eudr') {
        state.certificationSuspendedDays = 30;
      }
      state.buyerChannel = 'tengkulak';
      pushNotification(
        state,
        `${oldLabel} contract breached (${check.reason})! -${formatIdr(breachFee)} penalty, dropped to Tengkulak.`,
        'danger'
      );
    }
  }

  const r = state.rival;
  r.millQueueDelayHours = Math.max(1, r.millQueueDelayHours - 0.35);
  r.wagePressureIdr = Math.max(0, r.wagePressureIdr - 400);

  // Rival Estate action 1: Flood local PKS mill weighbridge queue
  r.floodCooldownDays--;
  if (r.floodCooldownDays <= 0) {
    r.floodCooldownDays = 16 + Math.floor(Math.random() * 14);
    const spike = 6 + Math.round(Math.random() * 10);
    r.millQueueDelayHours = clamp(r.millQueueDelayHours + spike, 1, 20);
    r.marketSharePct = clamp(r.marketSharePct + 1.2, 25, 78);
    pushNotification(
      state,
      `${r.name} flooded the PKS weighbridge! Queue wait now +${Math.round(r.millQueueDelayHours)}h (FFA risk).`,
      'warn'
    );
  }

  // Rival Estate action 2: Poach local pemanen harvesters with higher wages
  r.poachCooldownDays--;
  if (r.poachCooldownDays <= 0) {
    r.poachCooldownDays = 28 + Math.floor(Math.random() * 20);
    const hike = 10_000 + Math.round(Math.random() * 14_000);
    r.wagePressureIdr = clamp(r.wagePressureIdr + hike, 0, 40_000);
    state.labor.morale = clamp(state.labor.morale - 5, 0, 100);
    pushNotification(
      state,
      `${r.name} is poaching harvesters! Local wage expectation +${formatIdr(hike)}/d.`,
      'warn'
    );
  }
}
