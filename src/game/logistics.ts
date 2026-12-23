import { COSTS, GameState, Truck } from '../core/types';
import { clamp, formatIdr } from '../core/pwa';
import { computeFfaPercent, getFfaPriceMultiplier, pushNotification } from './economy';
import { getBuyerPriceMultiplier } from './market';
import { queueAtOwnMill } from './mill';

export function getAverageRoadCondition(state: GameState): number {
  let sum = 0;
  let count = 0;
  for (const row of state.grid) {
    for (const tile of row) {
      if (tile.structure === 'road' || tile.structure === 'mill_gate') {
        sum += tile.roadCondition;
        count++;
      }
    }
  }
  return count > 0 ? sum / count : 50;
}

/**
 * Breakdown probability per trip based on ownership, road wear, rain,
 * mechanical condition (wear!), and Truck Maintenance R&D level.
 */
export function calculateBreakdownProbability(
  truck: Truck,
  avgRoadCond: number,
  rainfallMm: number,
  maintenanceLevel: number
): number {
  const baseRisk = truck.ownership === 'owned' ? 0.04 : 0.095;
  const roadWearFactor = ((100 - avgRoadCond) / 100) * 0.4;
  const rainFactor = (rainfallMm / 100) * 0.22;
  const conditionPenalty =
    truck.ownership === 'owned' ? ((100 - truck.condition) / 100) * 0.46 : 0.06;
  const rdReduction = maintenanceLevel * (truck.ownership === 'owned' ? 0.045 : 0.02);

  return clamp(baseRisk + roadWearFactor + rainFactor + conditionPenalty - rdReduction, 0.02, 0.88);
}

function applyRoadWearFromTrip(state: GameState): void {
  const rainMultiplier = 1 + (state.rainfallMm / 100) * 1.4;
  for (const row of state.grid) {
    for (const tile of row) {
      if (tile.structure === 'road') {
        const wear = (0.9 + Math.random() * 1.3) * rainMultiplier;
        tile.roadCondition = clamp(tile.roadCondition - wear, 0, 100);
      }
    }
  }
}

export function getTruckServiceCost(truck: Truck): number {
  const damage = Math.max(0, 100 - truck.condition);
  return Math.round(1_800_000 + damage * 95_000);
}

export function serviceOwnedTruck(state: GameState, truckId: number): boolean {
  const truck = state.trucks.find((t) => t.id === truckId && t.ownership === 'owned');
  if (!truck || truck.condition >= 98) return false;
  const cost = getTruckServiceCost(truck);
  if (state.cash < cost) {
    pushNotification(state, `Need ${formatIdr(cost)} to service ${truck.name}.`, 'warn');
    return false;
  }
  state.cash -= cost;
  state.totalExpenses += cost;
  truck.condition = 100;
  pushNotification(
    state,
    `Serviced ${truck.name} to 100% condition (-${formatIdr(cost)}).`,
    'good'
  );
  return true;
}

export function buyOwnedTruck(state: GameState): boolean {
  if (state.cash < COSTS.ownedTruckCost) {
    pushNotification(
      state,
      `Need ${formatIdr(COSTS.ownedTruckCost)} to buy an owned dump truck.`,
      'warn'
    );
    return false;
  }
  state.cash -= COSTS.ownedTruckCost;
  state.totalExpenses += COSTS.ownedTruckCost;
  const ownedCount = state.trucks.filter((t) => t.ownership === 'owned').length + 1;
  state.trucks.push({
    id: state.nextId++,
    name: `Owned Colt Diesel #${ownedCount}`,
    ownership: 'owned',
    capacityKg: 5500,
    status: 'idle',
    condition: 100,
    tripProgress: 0,
    delayHoursRemaining: 0,
    cargoBatchIds: [],
    cargoMassKg: 0,
    totalTrips: 0,
    breakdowns: 0,
    routeAvgRoadCond: getAverageRoadCondition(state),
    dailyUpkeep: COSTS.ownedTruckDailyUpkeep,
    tripFee: 450_000
  });
  pushNotification(state, `Purchased Owned Colt Diesel #${ownedCount}!`, 'good');
  return true;
}

export function hireRentedTruck(state: GameState): boolean {
  const rentedCount = state.trucks.filter((t) => t.ownership === 'rented').length + 1;
  state.trucks.push({
    id: state.nextId++,
    name: `Rented Contractor #${rentedCount}`,
    ownership: 'rented',
    capacityKg: 6000,
    status: 'idle',
    condition: 70,
    tripProgress: 0,
    delayHoursRemaining: 0,
    cargoBatchIds: [],
    cargoMassKg: 0,
    totalTrips: 0,
    breakdowns: 0,
    routeAvgRoadCond: getAverageRoadCondition(state),
    dailyUpkeep: 0,
    tripFee: COSTS.rentedTruckTripFee
  });
  pushNotification(state, `Contracted Rented Truck #${rentedCount} (fee charged per trip).`, 'info');
  return true;
}

export function dispatchAvailableTrucks(state: GameState): number {
  const waitingBatches = state.tbsBatches
    .filter((b) => !b.inTransit)
    .sort((a, b) => b.ageHours - a.ageHours);

  if (waitingBatches.length === 0) return 0;

  let dispatched = 0;
  const idleTrucks = state.trucks
    .filter((t) => t.status === 'idle')
    .sort((a, b) => (a.ownership === 'owned' ? -1 : b.ownership === 'owned' ? 1 : 0));

  for (const truck of idleTrucks) {
    if (waitingBatches.length === 0) break;

    let loadedMass = 0;
    const loadedIds: number[] = [];

    for (let i = 0; i < waitingBatches.length; ) {
      const batch = waitingBatches[i];
      if (loadedMass + batch.massKg <= truck.capacityKg || loadedIds.length === 0) {
        loadedMass += batch.massKg;
        loadedIds.push(batch.id);
        batch.inTransit = true;
        batch.truckId = truck.id;
        waitingBatches.splice(i, 1);
      } else {
        i++;
      }
    }

    if (loadedIds.length === 0) continue;

    state.cash -= truck.tripFee;
    state.totalExpenses += truck.tripFee;

    const avgRoad = getAverageRoadCondition(state);
    truck.routeAvgRoadCond = avgRoad;
    truck.cargoBatchIds = loadedIds;
    truck.cargoMassKg = loadedMass;
    truck.status = 'outbound';
    truck.tripProgress = 0;
    truck.totalTrips++;
    applyRoadWearFromTrip(state);

    // Real mechanical wear on owned trucks every single haul
    if (truck.ownership === 'owned') {
      const wear = 3.5 + ((100 - avgRoad) / 100) * 5.0 + (state.rainfallMm / 100) * 2.5;
      truck.condition = clamp(truck.condition - wear, 10, 100);
    }

    const bdProb = calculateBreakdownProbability(
      truck,
      avgRoad,
      state.rainfallMm,
      state.truckMaintenanceLevel
    );
    if (Math.random() < bdProb) {
      truck.status = 'broken_down';
      truck.breakdowns++;
      const delayHrs = 18 + Math.round(Math.random() * 24);
      truck.delayHoursRemaining = delayHrs;
      const repairFee =
        truck.ownership === 'owned'
          ? Math.round(2_400_000 + (100 - truck.condition) * 45_000)
          : 1_100_000;
      state.cash -= repairFee;
      state.totalExpenses += repairFee;
      if (truck.ownership === 'owned') {
        truck.condition = clamp(truck.condition - 8, 10, 100);
      }
      pushNotification(
        state,
        `${truck.name} broke down (${Math.round(truck.condition)}% cond)! +${delayHrs}h delay & -${formatIdr(repairFee)}.`,
        'danger'
      );
    }

    dispatched++;
  }

  return dispatched;
}

export function tickTrucks(state: GameState, deltaHours: number): void {
  const tripDurationHours = 12;

  for (const truck of state.trucks) {
    if (truck.status === 'broken_down') {
      truck.delayHoursRemaining -= deltaHours;
      if (truck.delayHoursRemaining <= 0) {
        truck.delayHoursRemaining = 0;
        truck.status = 'outbound';
      }
      continue;
    }

    if (truck.status === 'outbound') {
      const roadSpeedMult = 0.45 + (truck.routeAvgRoadCond / 100) * 0.55;
      truck.tripProgress += (deltaHours / tripDurationHours) * roadSpeedMult;

      if (truck.tripProgress >= 1) {
        let payout = 0;
        let deliveredMass = 0;
        let avgFfa = 0;
        let batchCount = 0;

        // Effective mill TBS price reflects any active Export Ban / DMO policy shock!
        const useOwnMill = state.mill.owned;
        const effectiveTbsPrice = state.tbsBasePriceIdrPerKg * state.cpoExportMultiplier * getBuyerPriceMultiplier(state);
        let weightedAgeSum = 0;

        for (const id of truck.cargoBatchIds) {
          const idx = state.tbsBatches.findIndex((b) => b.id === id);
          if (idx >= 0) {
            const batch = state.tbsBatches[idx];
            if (useOwnMill) {
              deliveredMass += batch.massKg;
              weightedAgeSum += batch.ageHours * batch.massKg;
            } else {
              const queueWait = state.buyerChannel === 'tengkulak' ? 0 : state.rival.millQueueDelayHours;
              batch.ageHours += queueWait;
              batch.ffaPercent = computeFfaPercent(batch.ageHours);
              const mult = getFfaPriceMultiplier(batch.ffaPercent);
              payout += batch.massKg * effectiveTbsPrice * mult;
              deliveredMass += batch.massKg;
              avgFfa += batch.ffaPercent;
              batchCount++;
            }
            state.tbsBatches.splice(idx, 1);
          }
        }

        if (useOwnMill && deliveredMass > 0) {
          queueAtOwnMill(state, deliveredMass, weightedAgeSum / deliveredMass);
          pushNotification(
            state,
            `${truck.name} unloaded ${Math.round(deliveredMass)}kg TBS into own PKS ramp.`,
            'info'
          );
        } else {
          const roundedPayout = Math.round(payout);
          state.cash += roundedPayout;
          state.totalRevenue += roundedPayout;
          if (roundedPayout > 0) state.soldCount++;
          const meanFfa = batchCount > 0 ? avgFfa / batchCount : 0;

          pushNotification(
            state,
            `${truck.name} delivered ${Math.round(deliveredMass)} kg TBS (FFA ${meanFfa.toFixed(1)}%) → +${formatIdr(roundedPayout)}`,
            meanFfa > 5.0 ? 'warn' : 'good'
          );
        }

        truck.cargoBatchIds = [];
        truck.cargoMassKg = 0;
        truck.status = 'returning';
        truck.tripProgress = 0;
      }
    } else if (truck.status === 'returning') {
      const roadSpeedMult = 0.55 + (truck.routeAvgRoadCond / 100) * 0.45;
      truck.tripProgress += (deltaHours / (tripDurationHours * 0.85)) * roadSpeedMult;
      if (truck.tripProgress >= 1) {
        truck.status = 'idle';
        truck.tripProgress = 0;
      }
    }
  }
}
