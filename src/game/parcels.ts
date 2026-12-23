import { GameState, LandParcel, PARCEL_SIZE } from '../core/types';
import { clamp, formatIdr } from '../core/pwa';
import { pushNotification } from './economy';

export function getParcelAtTile(state: GameState, tx: number, ty: number): LandParcel | undefined {
  const px = Math.floor(tx / PARCEL_SIZE);
  const py = Math.floor(ty / PARCEL_SIZE);
  return state.parcels.find((p) => p.px === px && p.py === py);
}

function unlockParcelTiles(state: GameState, parcel: LandParcel, legality: 'legal' | 'protected_forest'): void {
  const sx = parcel.px * PARCEL_SIZE;
  const sy = parcel.py * PARCEL_SIZE;
  for (let y = sy; y < sy + PARCEL_SIZE; y++) {
    for (let x = sx; x < sx + PARCEL_SIZE; x++) {
      const t = state.grid[y][x];
      t.owned = true;
      t.legality = legality;
    }
  }
}

export function buyParcel(
  state: GameState,
  parcel: LandParcel,
  permit: 'legal_hgu' | 'illegal_grab'
): boolean {
  if (parcel.ownership === 'owned') return false;
  const permitFee = permit === 'legal_hgu' ? 28_000_000 : 0;
  const totalCost = parcel.buyPrice + permitFee;

  if (state.cash < totalCost) {
    pushNotification(
      state,
      `Need ${formatIdr(totalCost)} to buy parcel (${parcel.px},${parcel.py}) with ${permit === 'legal_hgu' ? 'HGU Permit' : 'no permit'}.`,
      'warn'
    );
    return false;
  }

  state.cash -= totalCost;
  state.totalExpenses += totalCost;
  parcel.ownership = 'owned';
  parcel.permitType = permit;

  if (permit === 'illegal_grab') {
    unlockParcelTiles(state, parcel, 'protected_forest');
    state.auditHeat = clamp(state.auditHeat + 14, 0, 100);
    pushNotification(
      state,
      `Acquired (${parcel.px},${parcel.py}) WITHOUT permit! Audit Heat +14%.`,
      'danger'
    );
  } else {
    unlockParcelTiles(state, parcel, 'legal');
    pushNotification(
      state,
      `Bought legal HGU parcel (${parcel.px},${parcel.py}) (-${formatIdr(totalCost)}).`,
      'good'
    );
  }
  return true;
}

export function rentParcel(state: GameState, parcel: LandParcel): boolean {
  if (parcel.ownership !== 'unowned') return false;
  const deposit = parcel.monthlyRent;
  if (state.cash < deposit) {
    pushNotification(state, `Need ${formatIdr(deposit)} first month rent deposit.`, 'warn');
    return false;
  }
  state.cash -= deposit;
  state.totalExpenses += deposit;
  parcel.ownership = 'rented';
  parcel.permitType = parcel.isProtectedForest ? 'illegal_grab' : 'legal_hgu';
  unlockParcelTiles(state, parcel, parcel.isProtectedForest ? 'protected_forest' : 'legal');
  pushNotification(
    state,
    `Rented parcel (${parcel.px},${parcel.py}) at ${formatIdr(parcel.monthlyRent)}/mo.`,
    'good'
  );
  return true;
}

/**
 * Deducts monthly land lease fees for rented parcels.
 */
export function tickParcelRents(state: GameState): void {
  if (state.day % 30 !== 0) return;
  let totalRent = 0;
  for (const p of state.parcels) {
    if (p.ownership === 'rented') totalRent += p.monthlyRent;
  }
  if (totalRent > 0) {
    state.cash -= totalRent;
    state.totalExpenses += totalRent;
    pushNotification(state, `Paid monthly land lease: -${formatIdr(totalRent)}.`, 'info');
  }
}
