export const GRID_SIZE = 32;
export const PARCEL_SIZE = 8; // 4x4 = 16 expandable land parcels
export const TILE_W = 64;
export const TILE_H = 32;

export const DAYS_PER_MONTH = 30;
export const DAYS_PER_YEAR = 365;

// Palm lifecycle thresholds (in game days)
export const NURSERY_END_DAY = 365; // Year 0 -> 1
export const TBM_END_DAY = 365 * 4; // Years 1 -> 4 (3-year cost sink)
export const TM_PEAK_START_DAY = 365 * 8;
export const TM_PEAK_END_DAY = 365 * 18;
export const REPLANT_AGE_DAY = 365 * 25; // Year 25 -> senescent

export type LegalityStatus = 'legal' | 'protected_forest';

export type StructureType =
  | 'none'
  | 'palm'
  | 'parit'
  | 'road'
  | 'mill_gate'
  | 'nursery_pad'
  | 'office';

export type PalmStage = 'nursery' | 'tbm' | 'tm' | 'senescent';

export type ToolId =
  | 'inspect'
  | 'clear'
  | 'plant'
  | 'harvest'
  | 'replant'
  | 'fertilize'
  | 'parit'
  | 'road'
  | 'repair_road'
  | 'extinguish';

export type OverlayMode = 'normal' | 'water' | 'fertility' | 'road' | 'legality';

export type GameSpeed = 0 | 1 | 3 | 10 | 30;
export type ParcelOwnership = 'unowned' | 'rented' | 'owned';
export type WorkerTask = 'idle' | 'clear' | 'plant' | 'harvest';
export type HudTab = 'ops' | 'crew' | 'market' | 'mill';

export interface PalmState {
  stage: PalmStage;
  ageDays: number;
  health: number; // 0..100
  yieldReadyKg: number; // Accumulates when TM/senescent
  lastHarvestDay: number;
  fertilizedDaysLeft: number;
}

export interface LandParcel {
  px: number; // 0..3
  py: number; // 0..3
  ownership: ParcelOwnership;
  permitType: 'none' | 'legal_hgu' | 'illegal_grab';
  buyPrice: number;
  monthlyRent: number;
  isPeatZone: boolean;
  isProtectedForest: boolean;
}

export interface Tile {
  x: number;
  y: number;
  soilFertility: number; // 0..100
  isPeatland: boolean; // gambut flag
  waterLevel: number; // 0..100 (optimal ~40..65)
  roadCondition: number; // 0..100%
  legality: LegalityStatus;
  cleared: boolean;
  structure: StructureType;
  palm: PalmState | null;
  subsidenceMm: number; // peat subsidence tracker if drained too low
  fireIntensity: number; // 0..100 (Phase 1: peatland fire disaster)
  burned: boolean;
  owned: boolean; // unlocked via parcel buy/rent
}

export interface TbsBatch {
  id: number;
  massKg: number;
  harvestedAtDay: number;
  ageHours: number; // continuous clock, 24h = 1 day
  ffaPercent: number; // Free Fatty Acid acidity %
  inTransit: boolean;
  truckId: number | null;
}

export type TruckOwnership = 'owned' | 'rented';

export type TruckStatus = 'idle' | 'outbound' | 'returning' | 'broken_down';

export interface Truck {
  id: number;
  name: string;
  ownership: TruckOwnership;
  capacityKg: number;
  status: TruckStatus;
  condition: number; // 0..100% mechanical health (wears down per trip!)
  tripProgress: number; // 0..1 along route
  delayHoursRemaining: number;
  cargoBatchIds: number[];
  cargoMassKg: number;
  totalTrips: number;
  breakdowns: number;
  routeAvgRoadCond: number;
  dailyUpkeep: number;
  tripFee: number;
}

export interface LaborState {
  crewCount: number;
  angkongCount: number;
  dailyWageIdr: number;
  premiPerKgIdr: number;
  morale: number; // 0..100
  strikeDaysLeft: number;
  unpaidDaysStreak: number;
  harvestedTodayKg: number;
  dailyCapacityKg: number;
  assignedTask: WorkerTask;
}

export interface AuditEvent {
  id: number;
  dayTriggered: number;
  encroachedTileCount: number;
  peatEncroachedCount: number;
  fineAmount: number;
  bribeAmount: number;
  bribeCatchChance: number; // 0..1
  resolved: boolean;
}

export type BuyerChannel = 'tengkulak' | 'ispo' | 'rspo_eudr';

export interface PksMillState {
  owned: boolean;
  boilerCondition: number; // 0..100
  effluentLevel: number; // 0..100 IPAL POME pond fill
  rawTbsQueueKg: number;
  queueAvgAgeHours: number;
  lastOerPct: number;
  shutdownDaysLeft: number;
}

export interface RivalState {
  name: string;
  marketSharePct: number;
  millQueueDelayHours: number; // extra wait added to outbound TBS deliveries!
  wagePressureIdr: number; // pushes effective market wage higher
  poachCooldownDays: number;
  floodCooldownDays: number;
}

export type RegulationType =
  | 'export_ban'
  | 'fertilizer_shock'
  | 'wage_hike'
  | 'peat_rewetting_order';

export interface RegulationEvent {
  id: number;
  type: RegulationType;
  title: string;
  description: string;
  dayStarted: number;
  endsOnDay: number;
}

export interface NotificationItem {
  id: number;
  day: number;
  text: string;
  severity: 'info' | 'warn' | 'danger' | 'good';
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface EconomicsConfig {
  clearCostLegal: number;
  clearCostProtected: number;
  plantCost: number;
  replantCost: number;
  fertilizeCost: number;
  paritCost: number;
  roadBuildCost: number;
  roadRepairCost: number;
  extinguishCost: number;
  hireCrewFee: number;
  angkongCost: number;
  millBuildCost: number;
  ownedTruckCost: number;
  ownedTruckDailyUpkeep: number;
  rentedTruckTripFee: number;
  maintenanceRdBaseCost: number;
}

export const COSTS: EconomicsConfig = {
  clearCostLegal: 2_500_000,
  clearCostProtected: 1_500_000,
  plantCost: 3_200_000,
  replantCost: 5_000_000,
  fertilizeCost: 1_100_000,
  paritCost: 2_000_000,
  roadBuildCost: 1_800_000,
  roadRepairCost: 850_000,
  extinguishCost: 3_500_000,
  hireCrewFee: 2_800_000,
  angkongCost: 1_250_000,
  millBuildCost: 420_000_000,
  ownedTruckCost: 180_000_000,
  ownedTruckDailyUpkeep: 350_000,
  rentedTruckTripFee: 1_650_000,
  maintenanceRdBaseCost: 45_000_000
};

export interface GameState {
  version: number;
  cash: number;
  totalRevenue: number;
  totalExpenses: number;
  day: number;
  dayAccumulator: number;
  speed: GameSpeed;
  cpoPriceIdrPerKg: number;
  tbsBasePriceIdrPerKg: number;
  cpoHistory: number[];
  rainfallMm: number;
  seasonPhase: number;
  isElNino: boolean; // Severe drought cycle raising peat fire risk
  hazeLevel: number; // 0..100 smoke haze intensity
  truckMaintenanceLevel: number; // R&D level 0..5
  auditHeat: number; // 0..100 political scrutiny heat
  nextAuditDay: number;
  activeAudit: AuditEvent | null;
  activeRegulation: RegulationEvent | null;
  nextRegulationDay: number;
  cpoExportMultiplier: number; // Modified by export_ban / DMO
  fertilizerCostMultiplier: number; // Modified by fertilizer_shock
  wageMultiplier: number; // Modified by wage_hike
  parcels: LandParcel[];
  grid: Tile[][];
  hudTab: HudTab;
  showTutorial: boolean;
  clearedCount: number;
  plantedCount: number;
  harvestedCount: number;
  soldCount: number;
  tbsBatches: TbsBatch[];
  buyerChannel: BuyerChannel;
  certificationSuspendedDays: number;
  rival: RivalState;
  loanBalanceIdr: number;
  insolvencyDays: number;
  mill: PksMillState;
  labor: LaborState;
  trucks: Truck[];
  notifications: NotificationItem[];
  nextId: number;
  selectedTile: { x: number; y: number } | null;
  hoverTile: { x: number; y: number } | null;
  activeTool: ToolId;
  overlay: OverlayMode;
  autoHarvest: boolean;
  autoDispatch: boolean;
  lastSavedAt: number;
}
