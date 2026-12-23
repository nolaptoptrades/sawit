import { DAYS_PER_YEAR, GameSpeed, GameState, OverlayMode, ToolId } from '../core/types';
import { audio } from '../core/audio';
import { formatIdr } from '../core/pwa';
import { repayReplantLoan, takeReplantLoan } from '../game/finance';
import {
  getMaintenanceUpgradeCost,
  resolveAuditBribe,
  resolveAuditFine,
  upgradeTruckMaintenance
} from '../game/economy';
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
import { BuyerChannel } from '../core/types';
import { GameEngine } from '../game/engine';

const TOOLS: Array<{ id: ToolId; label: string }> = [
  { id: 'inspect', label: 'Inspect' },
  { id: 'clear', label: 'Clear' },
  { id: 'plant', label: 'Plant' },
  { id: 'harvest', label: 'Harvest' },
  { id: 'replant', label: 'Replant' },
  { id: 'fertilize', label: 'Fertilize' },
  { id: 'parit', label: 'Parit' },
  { id: 'road', label: 'Road' },
  { id: 'repair_road', label: 'Repair' },
  { id: 'extinguish', label: 'Fire!' }
];

const OVERLAYS: Array<{ id: OverlayMode; label: string }> = [
  { id: 'normal', label: 'Map' },
  { id: 'water', label: 'Water' },
  { id: 'fertility', label: 'Soil' },
  { id: 'road', label: 'Road' },
  { id: 'legality', label: 'Legal' }
];

const SPEEDS: GameSpeed[] = [0, 1, 2, 5];

export class HudController {
  private root: HTMLElement;
  private engine: GameEngine;

  constructor(root: HTMLElement, engine: GameEngine) {
    this.root = root;
    this.engine = engine;
  }

  render(state: GameState): void {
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

    const hist = state.cpoHistory.length >= 2 ? state.cpoHistory : [state.cpoPriceIdrPerKg, state.cpoPriceIdrPerKg];
    const minCpo = Math.min(...hist);
    const maxCpo = Math.max(...hist);
    const span = Math.max(1, maxCpo - minCpo);
    const sparkPts = hist
      .map((val, i) => `${((i / (hist.length - 1)) * 180).toFixed(1)},${(28 - ((val - minCpo) / span) * 24).toFixed(1)}`)
      .join(' ');
    const sparkColor = hist[hist.length - 1] >= hist[0] ? '#4ade80' : '#f87171';

    const selTile = state.selectedTile
      ? state.grid[state.selectedTile.y][state.selectedTile.x]
      : null;

    this.root.innerHTML = `
      <header class="hud-top">
        <div class="stat"><span class="k">Cash</span><span class="v ${state.cash < 0 ? 'bad' : 'good'}">${formatIdr(state.cash)}</span></div>
        <div class="stat"><span class="k">Y${year} · D${dayOfYear}</span><span class="v ${state.isElNino ? 'bad' : ''}">${state.isElNino ? 'EL NIÑO ' : ''}${state.rainfallMm}mm</span></div>
        <div class="stat"><span class="k">CPO / Eff. TBS</span><span class="v ${state.cpoExportMultiplier < 1 ? 'warn' : ''}">${state.cpoPriceIdrPerKg.toLocaleString()} / ${effTbsPrice.toLocaleString()}</span></div>
        <div class="stat"><span class="k">TBS · FFA</span><span class="v ${worstFfa > 5 ? 'bad' : ''}">${totalWaitingKg}kg · ${worstFfa.toFixed(1)}%</span></div>
        <div class="stat"><span class="k">Morale · Haze</span><span class="v ${l.strikeDaysLeft > 0 || l.morale < 35 || state.hazeLevel > 35 ? 'bad' : ''}">${l.strikeDaysLeft > 0 ? 'STRIKE' : `${Math.round(l.morale)}%`} · ${Math.round(state.hazeLevel)}%</span></div>
        <div class="speed-group">
          ${SPEEDS.map(
            (s) => `<button class="chip ${state.speed === s ? 'active' : ''}" data-speed="${s}">${s === 0 ? '⏸' : `${s}x`}</button>`
          ).join('')}
          <button class="chip" data-action="toggle-mute" title="Toggle Sound">${audio.muted ? '🔇' : '🔊'}</button>
        </div>
      </header>

      <aside class="hud-panel right">
        ${
          state.activeRegulation
            ? `<div class="panel-card" style="border-color:#f59e0b">
                <h4 style="color:#fbbf24">Policy: ${state.activeRegulation.title}</h4>
                <div class="tiny-meta">${state.activeRegulation.description} (${Math.max(0, state.activeRegulation.endsOnDay - state.day)}d left)</div>
              </div>`
            : ''
        }

        <div class="panel-card">
          <h4>CPO Market & Loan</h4>
          <svg viewBox="0 0 180 32" width="100%" height="32" style="display:block;background:#0c1611;border-radius:5px;margin-bottom:5px">
            <polyline fill="none" stroke="${sparkColor}" stroke-width="2" points="${sparkPts}" />
          </svg>
          <div class="kv"><span>Loan (11% APR)</span><b class="${state.loanBalanceIdr > 0 ? 'warn' : ''}">${formatIdr(state.loanBalanceIdr)}</b></div>
          ${state.insolvencyDays > 0 ? `<div class="tiny-meta bad">Overdraft day ${state.insolvencyDays}!</div>` : ''}
          <div class="btn-row" style="margin-top:5px">
            <button class="chip" data-action="loan-take">+100M Loan</button>
            <button class="chip" data-action="loan-repay" ${state.loanBalanceIdr <= 0 ? 'disabled' : ''}>-50M Repay</button>
          </div>
        </div>

        <div class="panel-card" ${l.strikeDaysLeft > 0 ? 'style="border-color:#ef4444"' : ''}>
          <h4>Labor (Pemanen)</h4>
          <div class="kv"><span>Crew / Angkong</span><b>${l.crewCount} / ${l.angkongCount}</b></div>
          <div class="kv"><span>Harvest Cap</span><b>${l.harvestedTodayKg}/${harvestCap} kg/d</b></div>
          <div class="kv"><span>Morale</span><b class="${l.morale < 35 ? 'bad' : l.morale < 60 ? 'warn' : 'good'}">${Math.round(l.morale)}%</b></div>
          <div class="kv"><span>Wage (UMK ${formatIdr(targetWage)})</span><b>${formatIdr(l.dailyWageIdr)}/d</b></div>
          <div class="kv"><span>Payroll / Premi</span><b>${formatIdr(payroll)} · Rp ${l.premiPerKgIdr}/kg</b></div>
          <div class="btn-row" style="margin-top:5px">
            <button class="chip" data-action="hire-crew">+Crew</button>
            <button class="chip" data-action="fire-crew">-Crew</button>
            <button class="chip" data-action="buy-angkong">+Angkong</button>
            <button class="chip" data-action="wage-down">-Wage</button>
            <button class="chip" data-action="wage-up">+Wage</button>
            <button class="chip" data-action="cycle-premi">Premi</button>
          </div>
          ${
            l.strikeDaysLeft > 0
              ? `<button class="btn danger" style="width:100%;margin-top:6px" data-action="settle-strike">
                  STRIKE (${l.strikeDaysLeft}d) — Settle Now
                </button>`
              : ''
          }
        </div>

        <div class="panel-card">
          <h4>Buyer & Rival (${state.rival.name})</h4>
          <div class="kv"><span>Contract</span><b>${BUYER_INFO[state.buyerChannel].label}</b></div>
          <div class="kv"><span>Mill Queue</span><b class="${state.rival.millQueueDelayHours > 6 ? 'bad' : ''}">+${Math.round(state.rival.millQueueDelayHours)}h wait</b></div>
          <div class="kv"><span>Wage Poach</span><b class="${state.rival.wagePressureIdr > 0 ? 'warn' : ''}">+${formatIdr(state.rival.wagePressureIdr)}/d</b></div>
          <div class="btn-row" style="margin-top:5px">
            <button class="chip ${state.buyerChannel === 'tengkulak' ? 'active' : ''}" data-buyer="tengkulak">Tengkulak</button>
            <button class="chip ${state.buyerChannel === 'ispo' ? 'active' : ''}" data-buyer="ispo">ISPO</button>
            <button class="chip ${state.buyerChannel === 'rspo_eudr' ? 'active' : ''}" data-buyer="rspo_eudr">RSPO</button>
          </div>
          ${state.certificationSuspendedDays > 0 ? `<div class="tiny-meta bad" style="margin-top:4px">RSPO suspended: ${state.certificationSuspendedDays}d left</div>` : ''}
        </div>

        <div class="panel-card">
          <h4>Overlays</h4>
          <div class="btn-row">
            ${OVERLAYS.map(
              (o) => `<button class="chip ${state.overlay === o.id ? 'active' : ''}" data-overlay="${o.id}">${o.label}</button>`
            ).join('')}
          </div>
        </div>

        <div class="panel-card" ${state.mill.shutdownDaysLeft > 0 || state.mill.effluentLevel >= 80 ? 'style="border-color:#ef4444"' : ''}>
          <h4>PKS Mill (CPO Extraction)</h4>
          ${
            state.mill.owned
              ? `<div class="kv"><span>Status / OER</span><b class="${state.mill.shutdownDaysLeft > 0 ? 'bad' : 'good'}">${state.mill.shutdownDaysLeft > 0 ? `DOWN (${state.mill.shutdownDaysLeft}d)` : `${state.mill.lastOerPct.toFixed(1)}% OER`}</b></div>
                 <div class="kv"><span>Boiler Cond</span><b class="${state.mill.boilerCondition < 50 ? 'bad' : state.mill.boilerCondition < 75 ? 'warn' : ''}">${Math.round(state.mill.boilerCondition)}%</b></div>
                 <div class="kv"><span>IPAL Effluent</span><b class="${state.mill.effluentLevel >= 80 ? 'bad' : state.mill.effluentLevel >= 60 ? 'warn' : ''}">${Math.round(state.mill.effluentLevel)}%</b></div>
                 <div class="kv"><span>Ramp Queue</span><b>${Math.round(state.mill.rawTbsQueueKg)} kg</b></div>
                 <div class="btn-row" style="margin-top:5px">
                   <button class="chip" data-action="repair-boiler">Fix Boiler</button>
                   <button class="chip" data-action="treat-ipal">Treat IPAL</button>
                 </div>`
              : `<div class="tiny-meta">Selling raw TBS externally. Build your own PKS to skip rival queues & press CPO directly.</div>
                 <button class="btn secondary" style="width:100%;margin-top:6px" data-action="build-mill">Build PKS Mill (Rp 420.0M)</button>`
          }
        </div>

        <div class="panel-card">
          <h4>Logistics & R&D</h4>
          <div class="tiny-meta">Fleet: ${state.trucks.length} · Maint Lv.${state.truckMaintenanceLevel}/5 · Road ${avgRoad}%</div>
          <div class="btn-col">
            <button class="btn" data-action="dispatch">Dispatch Trucks (${waitingTbs.length})</button>
            <button class="btn secondary" data-action="buy-truck">Buy Owned (${formatIdr(180_000_000)})</button>
            <button class="btn secondary" data-action="rent-truck">Hire Rented Truck</button>
            <button class="btn secondary" data-action="upgrade-rd" ${state.truckMaintenanceLevel >= 5 ? 'disabled' : ''}>
              ${state.truckMaintenanceLevel >= 5 ? 'Maint R&D MAX' : `Maint R&D Lv.${state.truckMaintenanceLevel + 1} (${formatIdr(nextRdCost)})`}
            </button>
          </div>
          <div class="toggle-row">
            <label><input type="checkbox" data-toggle="autoHarvest" ${state.autoHarvest ? 'checked' : ''} /> Auto-Harvest</label>
            <label><input type="checkbox" data-toggle="autoDispatch" ${state.autoDispatch ? 'checked' : ''} /> Auto-Dispatch</label>
          </div>
          <div class="truck-list">
            ${state.trucks
              .slice(0, 4)
              .map((t) => {
                const risk = Math.round(
                  calculateBreakdownProbability(t, avgRoad, state.rainfallMm, state.truckMaintenanceLevel) * 100
                );
                const needsSvc = t.ownership === 'owned' && t.condition < 85;
                return `<div class="truck-row">
                  <span>${t.ownership === 'owned' ? 'OWN' : 'RNT'} #${t.id} ${t.ownership === 'owned' ? `(${Math.round(t.condition)}%)` : ''}</span>
                  <span class="tag ${t.status === 'broken_down' ? 'bad' : ''}">${t.status === 'idle' && needsSvc ? `<button class="chip" style="padding:1px 5px;font-size:10px" data-service="${t.id}">Fix ${formatIdr(getTruckServiceCost(t))}</button>` : `${t.status} ${risk}%`}</span>
                </div>`;
              })
              .join('')}
          </div>
        </div>

        ${
          selTile
            ? `<div class="panel-card">
                <h4>Tile (${selTile.x}, ${selTile.y})</h4>
                <div class="kv"><span>Terrain</span><b>${selTile.isPeatland ? 'Peatland (Gambut)' : 'Mineral'}</b></div>
                <div class="kv"><span>Legality</span><b class="${selTile.legality === 'protected_forest' ? 'bad' : 'good'}">${selTile.legality === 'protected_forest' ? 'Protected Forest' : 'Legal'}</b></div>
                <div class="kv"><span>Water / Soil</span><b>${Math.round(selTile.waterLevel)}% / ${Math.round(selTile.soilFertility)}%</b></div>
                ${selTile.fireIntensity > 0 ? `<div class="kv"><span>FIRE</span><b class="bad">${Math.round(selTile.fireIntensity)}% burning!</b></div>` : ''}
                ${selTile.structure === 'road' ? `<div class="kv"><span>Road Cond</span><b>${Math.round(selTile.roadCondition)}%</b></div>` : ''}
                ${
                  selTile.palm
                    ? `<div class="kv"><span>Palm Stage</span><b>${selTile.palm.stage.toUpperCase()} (${(selTile.palm.ageDays / DAYS_PER_YEAR).toFixed(1)}y)</b></div>
                       <div class="kv"><span>Health / TBS</span><b>${Math.round(selTile.palm.health)}% / ${Math.round(selTile.palm.yieldReadyKg)}kg</b></div>`
                    : `<div class="kv"><span>Structure</span><b>${selTile.structure}</b></div>`
                }
              </div>`
            : ''
        }

        <div class="panel-card log-card">
          <h4>Log</h4>
          ${state.notifications
            .slice(0, 4)
            .map((n) => `<div class="log-item ${n.severity}">D${n.day}: ${n.text}</div>`)
            .join('')}
        </div>

        <div class="btn-row">
          <button class="chip" data-action="save">Save</button>
          <button class="chip" data-action="reset">Reset</button>
        </div>
      </aside>

      <nav class="hud-bottom">
        ${TOOLS.map(
          (t) => `<button class="tool-btn ${state.activeTool === t.id ? 'active' : ''}" data-tool="${t.id}">${t.label}</button>`
        ).join('')}
      </nav>

      ${
        state.activeAudit
          ? `<div class="modal-backdrop">
              <div class="modal">
                <h3>Satellite Forestry Audit (KLHK)</h3>
                <p>Detected <strong>${state.activeAudit.encroachedTileCount}</strong> illegal cleared tile(s) (${state.activeAudit.peatEncroachedCount} peatland).</p>
                <div class="modal-choices">
                  <button class="btn danger" data-action="audit-fine">
                    Pay Official Fine (${formatIdr(state.activeAudit.fineAmount)})<br/>
                    <small>Settles flagged tiles legal · -18 Heat</small>
                  </button>
                  <button class="btn warn" data-action="audit-bribe">
                    Bribe Insider / Uang Koordinasi (${formatIdr(state.activeAudit.bribeAmount)})<br/>
                    <small>${Math.round(state.activeAudit.bribeCatchChance * 100)}% backfire risk · +14 Heat</small>
                  </button>
                </div>
              </div>
            </div>`
          : ''
      }
    `;

    this.bindHandlers();
  }

  private bindHandlers(): void {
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

    this.root.querySelectorAll<HTMLInputElement>('[data-toggle]').forEach((chk) => {
      chk.onchange = () => {
        const key = chk.dataset.toggle as 'autoHarvest' | 'autoDispatch';
        this.engine.state[key] = chk.checked;
        this.engine.notifyUi();
      };
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((btn) => {
      btn.onclick = () => {
        const action = btn.dataset.action;
        const s = this.engine.state;
        if (action === 'dispatch') dispatchAvailableTrucks(s);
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
        else if (action === 'audit-fine') resolveAuditFine(s);
        else if (action === 'audit-bribe') resolveAuditBribe(s);
        else if (action === 'save') void this.engine.forceSave();
        else if (action === 'reset') void this.engine.resetGame();
        this.engine.notifyUi();
      };
    });
  }
}
