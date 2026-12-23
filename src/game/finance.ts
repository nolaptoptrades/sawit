import { GameState } from '../core/types';
import { formatIdr } from '../core/pwa';
import { pushNotification } from './economy';

export const LOAN_TRANCHE_IDR = 100_000_000;
export const LOAN_REPAY_IDR = 50_000_000;
export const MAX_LOAN_BALANCE_IDR = 600_000_000;
export const ANNUAL_INTEREST_RATE = 0.11; // 11% APR replanting / KUR facility
export const OVERDRAFT_DAILY_RATE = 0.0012; // Punitive overdraft penalty if cash < 0

export function takeReplantLoan(state: GameState): boolean {
  if (state.loanBalanceIdr + LOAN_TRANCHE_IDR > MAX_LOAN_BALANCE_IDR) {
    pushNotification(
      state,
      `Credit limit reached (${formatIdr(MAX_LOAN_BALANCE_IDR)} max).`,
      'warn'
    );
    return false;
  }
  state.loanBalanceIdr += LOAN_TRANCHE_IDR;
  state.cash += LOAN_TRANCHE_IDR;
  pushNotification(
    state,
    `Drew ${formatIdr(LOAN_TRANCHE_IDR)} Replanting Loan (11% APR).`,
    'warn'
  );
  return true;
}

export function repayReplantLoan(state: GameState): boolean {
  if (state.loanBalanceIdr <= 0) return false;
  const amount = Math.min(LOAN_REPAY_IDR, state.loanBalanceIdr);
  if (state.cash < amount) {
    pushNotification(state, `Need ${formatIdr(amount)} to repay loan tranche.`, 'warn');
    return false;
  }
  state.cash -= amount;
  state.loanBalanceIdr -= amount;
  pushNotification(
    state,
    `Repaid ${formatIdr(amount)} loan principal (remaining: ${formatIdr(state.loanBalanceIdr)}).`,
    'good'
  );
  return true;
}

/**
 * Daily loan interest accrual + punitive overdraft fee when insolvent.
 */
export function tickFinance(state: GameState): void {
  if (state.loanBalanceIdr > 0) {
    const dailyInterest = Math.round(state.loanBalanceIdr * (ANNUAL_INTEREST_RATE / 365));
    state.cash -= dailyInterest;
    state.totalExpenses += dailyInterest;
  }

  if (state.cash < 0) {
    const overdraft = Math.round(Math.abs(state.cash) * OVERDRAFT_DAILY_RATE);
    state.cash -= overdraft;
    state.totalExpenses += overdraft;
    state.insolvencyDays++;
    if (state.insolvencyDays % 5 === 1) {
      pushNotification(
        state,
        `INSOLVENCY WARNING (Day ${state.insolvencyDays}): negative cash accruing overdraft fees!`,
        'danger'
      );
    }
  } else {
    state.insolvencyDays = 0;
  }
}
