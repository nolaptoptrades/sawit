import { BuyerChannel, DAYS_PER_YEAR, GameSpeed, GameState, HudTab, OverlayMode, ToolId, WorkerTask } from '../core/types';
import { audio } from '../core/audio';
import { formatIdr } from '../core/pwa';
import { getMaintenanceUpgradeCost, resolveAuditBribe, resolveAuditFine, upgradeTruckMaintenance } from '../game/economy';
import { repayReplantLoan, takeReplantLoan } from '../game/finance';
import {
  BASE_MARKET_WAGE_IDR,
  adjustDailyWage,
  buyAngkong,
  computeDailyHarvestCapacity,
  cyclePremiBonus,
  dismissCrewMember,
  getExpectedDailyPayroll,
  hireCrewMember,
  settleStrike
} from '../game/labor';
import {
  buyOwnedTruck,
  calculateBreakdownProbability,
  dispatchAvailableTrucks,
  getAverageRoadCondition,
  getTruckServiceCost,
  hireRentedTruck,
  serviceOwnedTruck
} from '../game/logistics';
import { BUYER_INFO, getBuyerPriceMultiplier, switchBuyerChannel } from '../game/market';
import { buildPksMill, repairBoiler, treatIpalPond } from '../game/mill';
import { buyParcel, getParcelAtTile, rentParcel } from '../game/parcels';
import { GameEngine } from '../game/engine';

const TOOLS: Array<{ id: ToolId; key: string; label: string }> = [
  { id: 'inspect', key: '1', label: 'Inspect' },
  { id: 'clear', key: '2', label: 'Clear' },
  { id: 'plant', key: '3', label: 'Plant' },
  { id: 'harvest', key: '4', label: 'Harvest' },
  { id: 'replant', key: '5', label: 'Replant' },
  { id: 'fertilize', key: '6', label: 'Fertilize' },
  { id: 'parit', key: '7', label: 'Parit' },
  { id: 'road', key: '8', label: 'Road' },
  { id: 'repair_road', key: '9', label: 'Repair' },
  { id: 'extinguish', key: '0', label: 'Fire' }
];

const OVERLAYS: Array<{ id: OverlayMode; label: string }> = [
  { id: 'normal', label: 'Map' },
  { id: 'water', label: 'Water' },
  { id: 'fertility', label: 'Soil' },
  { id: 'road', label: 'Road' },
  { id: 'legality', label: 'Legal' }
];

const SPEEDS: GameSpeed[] = [0, 1, 3, 10, 30];
const TASKS: Array<{ id: WorkerTask; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'clear', label: 'Clear' },
  { id: 'plant', label: 'Plant' },
  { id: 'harvest', label: 'Harvest' }
];

export class HudController {
  private root: HTMLElement;
  private engine: GameEngine;
  private lastSig = '';

  constructor(root: HTMLElement, engine: GameEngine) {
    this.root = root;
    this.engine = engine;
  }

  private signature(state: GameState): string {
    const sel = state.selectedTile ? `${state.selectedTile.x},${state.selectedTile.y}` : '-';
    const selTile = state.selectedTile ? state.grid[state.selectedTile.y][state.selectedTile.x] : null;
    const p = selTile ? getParcelAtTile(state, selTile.x, selTile.y) : null;
    return [
      Math.round(state.cash / 100_000),
      state.day,
      state.speed,
      state.activeTool,
      state.overlay,
      state.hudTab,
      state.showTutorial ? 1 : 0,
      state.clearedCount,
      state.plantedCount,
      state.harvestedCount,
      state.soldCount,
      sel,
      p ? p.ownership : '-',
      state.labor.crewCount,
      state.labor.angkongCount,
      state.labor.assignedTask,
      Math.round(state.labor.morale),
      state.labor.strikeDaysLeft,
      state.trucks.length,
      state.tbsBatches.length,
      state.buyerChannel,
      state.mill.owned ? 1 : 0,
      state.activeAudit ? state.activeAudit.id : 0,
      state.activeRegulation ? state.activeRegulation.id : 0,
      audio.muted ? 1 : 0,
      state.notifications[0]?.id ?? 0
    ].join('|');
  }

  render(state: GameState): void {
    // Dirty-check: skip expensive DOM rebuild when visible state hasn't changed!
    const sig = this.signature(state);
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    const year = Math.floor((state.day - 1) / DAYS_PER_YEAR) + 1;
    const dayOfYear = ((state.day - 1) % DAYS_PER_YEAR) + 1;
    const avgRoad = Math.round(getAverageRoadCondition(state));
    const waitingTbs = state.tbsBatches.filter((b) => !b.inTransit);
    const totalWaitingKg = Math.round(waitingTbs.reduce((s, b) => s + b.massKg, 0));
    const worstFfa = state.tbsBatches.reduce((m, b) => Math.max(m, b.ffaPercent), 0);
    const nextRdCost = getMaintenanceUpgradeCost(state.truckMaintenanceLevel);
    const effTbsPrice = Math.round(state.tbsBasePriceIdrPerKg * state.cpoExportMultiplier * getBuyerPriceMultiplier(state));

    const l = state.labor;
    const harvestCap = computeDailyHarvestCapacity(state);
    const payroll = getExpectedDailyPayroll(state);
    const targetWage = Math.round(BASE_MARKET_WAGE_IDR * state.wageMultiplier + state.rival.wagePressureIdr);

    const selTile = state.selectedTile ? state.grid[state.selectedTile.y][state.selectedTile.x] : null;
    const selParcel = selTile ? getParcelAtTile(state, selTile.x, selTile.y) : null;

    // Tutorial progression
    const steps = [
      { done: state.labor.crewCount > 0, label: 'Hire 1 worker (Crew tab)' },
      { done: state.clearedCount >= 3, label: 'Clear 3 raw tiles [2]' },
      { done: state.plantedCount >= 3, label: 'Plant 3 seedlings [3]' },
      { done: state.trucks.length > 0, label: 'Rent or buy a truck (Market tab)' },
      { done: state.harvestedCount >= 1, label: 'Fast-forward [10x/30x] & Harvest TBS [4]' },
      { done: state.soldCount >= 1, label: 'Sell first TBS load to mill' }
    ];

    const hist = state.cpoHistory.length >= 2 ? state.cpoHistory : [state.cpoPriceIdrPerKg, state.cpoPriceIdrPerKg];
    const minCpo = Math.min(...hist);
    const maxCpo = Math.max(...hist);
    const span = Math.max(1, maxCpo - minCpo);
    const sparkPts = hist
      .map((val, i) => `${((i / (hist.length - 1)) * 180).toFixed(1)},${(28 - ((val - minCpo) / span) * 24).toFixed(1)}`)
      .join(' ');
    const sparkColor = hist[hist.length - 1] >= hist[0] ? '#4ade80' : '#f87171';

    let tabBody = '';
    if (state.hudTab === 'ops') {
      tabBody = `
        <div class="panel-card">
          <h4>Selected ${selTile ? `(${selTile.x},${selTile.y})` : ''}</h4>
          ${
            selParcel && selParcel.ownership === 'unowned'
              ? `<div class="tiny-meta">Unowned ${selParcel.isProtectedForest ? 'Protected Forest' : selParcel.isPeatZone ? 'Peatland' : 'Mineral'} Parcel (${selParcel.px},${selParcel.py})</div>
                 <div class="btn-col">
                   <button class="btn" data-action="parcel-buy-legal">Buy + Legal HGU (${formatIdr(selParcel.buyPrice + 28_000_000)})</button>
                   <button class="btn danger" data-action="parcel-buy-illegal">Buy No Permit (${formatIdr(selParcel.buyPrice)})</button>
                   <button class="btn secondary" data-action="parcel-rent">Rent (${formatIdr(selParcel.monthlyRent)}/mo)</button>
                 </div>`
              : selTile
                ? `<div class="kv"><span>Soil / Water</span><b>${Math.round(selTile.soilFertility)}% / ${Math.round(selTile.waterLevel)}%</b></div>
                   <div class="kv"><span>Type</span><b>${selTile.isPeatland ? 'Gambut' : 'Mineral'} · ${selTile.legality === 'protected_forest' ? 'Illegal' : 'Legal'}</b></div>
                   ${selTile.palm ? `<div class="kv"><span>Palm</span><b>${selTile.palm.stage.toUpperCase()} ${(selTile.palm.ageDays / DAYS_PER_YEAR).toFixed(1)}y · ${Math.round(selTile.palm.yieldReadyKg)}kg</b></div>` : `<div class="kv"><span>State</span><b>${selTile.cleared ? selTile.structure : 'Uncleared bush'}</b></div>`}`
                : `<div class="tiny-meta">Click any tile or unowned plot.</div>`
          }
        </div>
        <div class="panel-card">
          <h4>Overlays</h4>
          <div class="btn-row">
            ${OVERLAYS.map((o) => `<button class="chip ${state.overlay === o.id ? 'active' : ''}" data-overlay="${o.id}">${o.label}</button>`).join('')}
          </div>
        </div>
        <div class="panel-card log-card">
          <h4>Activity</h4>
          ${state.notifications.slice(0, 4).map((n) => `<div class="log-item ${n.severity}">D${n.day}: ${n.text}</div>`).join('')}
        </div>`;
    } else if (state.hudTab === 'crew') {
      tabBody = `
        <div class="panel-card" ${l.strikeDaysLeft > 0 ? 'style="border-color:#ef4444"' : ''}>
          <h4>Crew & Assignment</h4>
          <div class="kv"><span>Pemanen / Angkong</span><b>${l.crewCount} / ${l.angkongCount}</b></div>
          <div class="kv"><span>Morale / Cap</span><b class="${l.morale < 35 ? 'bad' : 'good'}">${Math.round(l.morale)}% · ${harvestCap}kg/d</b></div>
          <div class="kv"><span>Wage (Mkt ${formatIdr(targetWage)})</span><b>${formatIdr(l.dailyWageIdr)}/d</b></div>
          <div class="kv"><span>Daily Payroll</span><b>${formatIdr(payroll)} · Rp ${l.premiPerKgIdr}/kg</b></div>
          <div class="tiny-meta" style="margin:6px 0 3px">Auto-Assign Crew Task:</div>
          <div class="btn-row">
            ${TASKS.map((t) => `<button class="chip ${l.assignedTask === t.id ? 'active' : ''}" data-task="${t.id}">${t.label}</button>`).join('')}
          </div>
          <div class="btn-row" style="margin-top:6px">
            <button class="chip" data-action="hire-crew">+Worker</button>
            <button class="chip" data-action="fire-crew">-Worker</button>
            <button class="chip" data-action="buy-angkong">+Angkong</button>
            <button class="chip" data-action="wage-down">-Wage</button>
            <button class="chip" data-action="wage-up">+Wage</button>
            <button class="chip" data-action="cycle-premi">Premi</button>
          </div>
          ${l.strikeDaysLeft > 0 ? `<button class="btn danger" style="width:100%;margin-top:6px" data-action="settle-strike">STRIKE (${l.strikeDaysLeft}d) — Settle</button>` : ''}
        </div>`;
    } else if (state.hudTab === 'market') {
      tabBody = `
        <div class="panel-card">
          <h4>CPO Market & Loan</h4>
          <svg viewBox="0 0 180 32" width="100%" height="32" style="display:block;background:#0c1611;border-radius:5px;margin-bottom:5px">
            <polyline fill="none" stroke="${sparkColor}" stroke-width="2" points="${sparkPts}" />
          </svg>
          <div class="kv"><span>Loan (11% APR)</span><b>${formatIdr(state.loanBalanceIdr)}</b></div>
          <div class="btn-row" style="margin-top:5px">
            <button class="chip" data-action="loan-take">+100M Loan</button>
            <button class="chip" data-action="loan-repay" ${state.loanBalanceIdr <= 0 ? 'disabled' : ''}>-50M Repay</button>
          </div>
        </div>
        <div class="panel-card">
          <h4>Buyer & Rival (${state.rival.name})</h4>
          <div class="kv"><span>Contract</span><b>${BUYER_INFO[state.buyerChannel].label}</b></div>
          <div class="kv"><span>Queue / Poach</span><b>+${Math.round(state.rival.millQueueDelayHours)}h · +${formatIdr(state.rival.wagePressureIdr)}</b></div>
          <div class="btn-row" style="margin-top:5px">
            <button class="chip ${state.buyerChannel === 'tengkulak' ? 'active' : ''}" data-buyer="tengkulak">Tengkulak</button>
            <button class="chip ${state.buyerChannel === 'ispo' ? 'active' : ''}" data-buyer="ispo">ISPO</button>
            <button class="chip ${state.buyerChannel === 'rspo_eudr' ? 'active' : ''}" data-buyer="rspo_eudr">RSPO</button>
          </div>
        </div>
        <div class="panel-card">
          <h4>Trucks (Road ${avgRoad}%)</h4>
          <div class="btn-col">
            <button class="btn" data-action="dispatch">Dispatch (${waitingTbs.length})</button>
            <button class="btn secondary" data-action="rent-truck">Hire Rented Truck</button>
            <button class="btn secondary" data-action="buy-truck">Buy Owned (${formatIdr(180_000_000)})</button>
            <button class="btn secondary" data-action="upgrade-rd" ${state.truckMaintenanceLevel >= 5 ? 'disabled' : ''}>Maint R&D Lv.${state.truckMaintenanceLevel + 1} (${formatIdr(nextRdCost)})</button>
          </div>
          <div class="truck-list">
            ${state.trucks
              .map((t) => {
                const risk = Math.round(calculateBreakdownProbability(t, avgRoad, state.rainfallMm, state.truckMaintenanceLevel) * 100);
                const needsSvc = t.ownership === 'owned' && t.condition < 85;
                return `<div class="truck-row"><span>${t.ownership === 'owned' ? 'OWN' : 'RNT'} #${t.id} ${t.ownership === 'owned' ? `${Math.round(t.condition)}%` : ''}</span><span>${t.status === 'idle' && needsSvc ? `<button class="chip" data-service="${t.id}">Fix ${formatIdr(getTruckServiceCost(t))}</button>` : `${t.status} ${risk}%`}</span></div>`;
              })
              .join('')}
          </div>
        </div>`;
    } else {
      tabBody = `
        <div class="panel-card">
          <h4>PKS Mill</h4>
          ${
            state.mill.owned
              ? `<div class="kv"><span>Status / OER</span><b>${state.mill.shutdownDaysLeft > 0 ? `DOWN ${state.mill.shutdownDaysLeft}d` : `${state.mill.lastOerPct.toFixed(1)}%`}</b></div>
                 <div class="kv"><span>Boiler / IPAL</span><b>${Math.round(state.mill.boilerCondition)}% / ${Math.round(state.mill.effluentLevel)}%</b></div>
                 <div class="kv"><span>Queue</span><b>${Math.round(state.mill.rawTbsQueueKg)} kg</b></div>
                 <div class="btn-row" style="margin-top:6px">
                   <button class="chip" data-action="repair-boiler">Fix Boiler</button>
                   <button class="chip" data-action="treat-ipal">Treat IPAL</button>
                 </div>`
              : `<div class="tiny-meta">Build your own PKS to skip rival queues & press CPO directly.</div>
                 <button class="btn secondary" style="width:100%;margin-top:6px" data-action="build-mill">Build PKS (Rp 420M)</button>`
          }
        </div>
        <div class="panel-card">
          <h4>Shortcuts & Save</h4>
          <div class="tiny-meta">1–0 Tools · Space Pause · WASD Pan · +/- Zoom · T Guide · M Audio</div>
          <div class="btn-row" style="margin-top:6px">
            <button class="chip" data-action="save">Save</button>
            <button class="chip" data-action="reset">New Game</button>
          </div>
        </div>`;
    }

    this.root.innerHTML = `
      <header class="hud-top">
        <div class="stat"><span class="k">Cash</span><span class="v ${state.cash < 0 ? 'bad' : 'good'}">${formatIdr(state.cash)}</span></div>
        <div class="stat"><span class="k">Y${year} · D${dayOfYear}</span><span class="v">${state.isElNino ? 'EL NIÑO ' : ''}${state.rainfallMm}mm</span></div>
        <div class="stat"><span class="k">TBS / FFA</span><span class="v ${worstFfa > 5 ? 'bad' : ''}">${totalWaitingKg}kg · ${worstFfa.toFixed(1)}%</span></div>
        <div class="stat"><span class="k">Eff. Price</span><span class="v">Rp ${effTbsPrice.toLocaleString()}</span></div>
        <div class="speed-group">
          ${SPEEDS.map((s) => `<button class="chip ${state.speed === s ? 'active' : ''}" data-speed="${s}">${s === 0 ? '⏸' : `${s}x`}</button>`).join('')}
          <button class="chip" data-action="toggle-tut">${state.showTutorial ? 'Hide Guide' : 'Guide'}</button>
          <button class="chip" data-action="toggle-mute">${audio.muted ? '🔇' : '🔊'}</button>
        </div>
      </header>

      ${
        state.showTutorial
          ? `<div class="panel-card" style="position:fixed;left:10px;bottom:64px;width:230px;pointer-events:auto;border-color:#22c55e">
              <h4>First Steps [T]</h4>
              ${steps.map((s) => `<div style="font-size:11px;margin:2px 0;color:${s.done ? '#4ade80' : '#cbd5e1'}">${s.done ? '✓' : '○'} ${s.label}</div>`).join('')}
            </div>`
          : ''
      }

      <aside class="hud-panel right">
        <div class="panel-card" style="padding:5px">
          <div class="btn-row" style="justify-content:space-between">
            ${(['ops', 'crew', 'market', 'mill'] as HudTab[]).map((t) => `<button class="chip ${state.hudTab === t ? 'active' : ''}" data-tab="${t}">${t.toUpperCase()}</button>`).join('')}
          </div>
        </div>
        ${state.activeRegulation ? `<div class="panel-card" style="border-color:#f59e0b"><h4 style="color:#fbbf24">${state.activeRegulation.title}</h4><div class="tiny-meta">${state.activeRegulation.description}</div></div>` : ''}
        ${tabBody}
      </aside>

      <nav class="hud-bottom">
        ${TOOLS.map((t) => `<button class="tool-btn ${state.activeTool === t.id ? 'active' : ''}" data-tool="${t.id}"><small style="opacity:.65">${t.key}</small> ${t.label}</button>`).join('')}
      </nav>

      ${
        state.activeAudit
          ? `<div class="modal-backdrop">
              <div class="modal">
                <h3>Satellite Forestry Audit (KLHK)</h3>
                <p>Detected <strong>${state.activeAudit.encroachedTileCount}</strong> illegal tile(s).</p>
                <div class="modal-choices">
                  <button class="btn danger" data-action="audit-fine">Pay Fine (${formatIdr(state.activeAudit.fineAmount)})</button>
                  <button class="btn warn" data-action="audit-bribe">Uang Koordinasi (${formatIdr(state.activeAudit.bribeAmount)})</button>
                </div>
              </div>
            </div>`
          : ''
      }
    `;

    this.bindHandlers();
  }

  private bindHandlers(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      b.onclick = () => {
        this.engine.state.hudTab = b.dataset.tab as HudTab;
        this.engine.notifyUi();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-task]').forEach((b) => {
      b.onclick = () => {
        this.engine.state.labor.assignedTask = b.dataset.task as WorkerTask;
        this.engine.notifyUi();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
      btn.onclick = () => {
        this.engine.state.activeTool = btn.dataset.tool as ToolId;
        this.engine.notifyUi();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-overlay]').forEach((btn) => {
      btn.onclick = () => {
        this.engine.state.overlay = btn.dataset.overlay as OverlayMode;
        this.engine.notifyUi();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((btn) => {
      btn.onclick = () => {
        this.engine.state.speed = Number(btn.dataset.speed) as GameSpeed;
        this.engine.notifyUi();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-buyer]').forEach((btn) => {
      btn.onclick = () => {
        switchBuyerChannel(this.engine.state, btn.dataset.buyer as BuyerChannel);
        this.engine.notifyUi();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-service]').forEach((btn) => {
      btn.onclick = () => {
        serviceOwnedTruck(this.engine.state, Number(btn.dataset.service));
        this.engine.notifyUi();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      btn.onclick = () => {
        const action = btn.dataset.action;
        const s = this.engine.state;
        const selTile = s.selectedTile ? s.grid[s.selectedTile.y][s.selectedTile.x] : null;
        const selParcel = selTile ? getParcelAtTile(s, selTile.x, selTile.y) : null;

        if (action === 'parcel-buy-legal' && selParcel) buyParcel(s, selParcel, 'legal_hgu');
        else if (action === 'parcel-buy-illegal' && selParcel) buyParcel(s, selParcel, 'illegal_grab');
        else if (action === 'parcel-rent' && selParcel) rentParcel(s, selParcel);
        else if (action === 'dispatch') dispatchAvailableTrucks(s);
        else if (action === 'buy-truck') buyOwnedTruck(s);
        else if (action === 'rent-truck') hireRentedTruck(s);
        else if (action === 'upgrade-rd') upgradeTruckMaintenance(s);
        else if (action === 'hire-crew') hireCrewMember(s);
        else if (action === 'fire-crew') dismissCrewMember(s);
        else if (action === 'buy-angkong') buyAngkong(s);
        else if (action === 'wage-down') adjustDailyWage(s, -15_000);
        else if (action === 'wage-up') adjustDailyWage(s, 15_000);
        else if (action === 'cycle-premi') cyclePremiBonus(s);
        else if (action === 'settle-strike') settleStrike(s);
        else if (action === 'build-mill') buildPksMill(s);
        else if (action === 'repair-boiler') repairBoiler(s);
        else if (action === 'treat-ipal') treatIpalPond(s);
        else if (action === 'loan-take') { takeReplantLoan(s); audio.playCoin(); }
        else if (action === 'loan-repay') { repayReplantLoan(s); audio.playTap(); }
        else if (action === 'toggle-mute') audio.toggleMute();
        else if (action === 'toggle-tut') s.showTutorial = !s.showTutorial;
        else if (action === 'audit-fine') resolveAuditFine(s);
        else if (action === 'audit-bribe') resolveAuditBribe(s);
        else if (action === 'save') void this.engine.forceSave();
        else if (action === 'reset') void this.engine.resetGame();
        this.engine.notifyUi();
      };
    });
  }
}
