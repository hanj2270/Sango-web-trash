// Shared domain contracts. Pure data only: no DOM, Node or database dependencies.
export type Arm = 'inf' | 'arc' | 'cav';
export const ARMS: readonly Arm[] = ['inf', 'arc', 'cav'] as const;
export type Side = 0 | 1;
export type Weather = 'clear' | 'rain' | 'wind' | 'fog';
export type Terrain = 'plain' | 'hill' | 'mountain' | 'forest' | 'river';
export type Troops = Record<Arm, number>;

export interface Stats {
  wu: number;
  zhi: number;
  lead: number;
  pol: number;
  cha: number;
  loyal: number;
}

export interface FactionDef {
  id: string;
  name: string;
  short: string;
  rulerId: string;
  color: string;
  accent: string;
  motto: string;
  description: string;
  arms: Record<Arm, string>;
}

export interface CityDef {
  id: string;
  name: string;
  region: string;
  terrain: Terrain;
  factionId: string;
  x: number;
  y: number;
  links: string[];
}

export interface OfficerDef {
  id: string;
  name: string;
  factionId: string;
  title: string;
  stats: Stats;
  signatureId: string;
  bio: string;
}

export type TargetKind =
  | 'none'
  | 'ownUnit'
  | 'ownInf'
  | 'ownArc'
  | 'ownCav'
  | 'enemyUnit'
  | 'ownArm'
  | 'enemyArm'
  | 'enemyHandArm'
  | 'weather';

export type EffectSpec =
  | { type: 'buff'; flat?: number; pct?: number }
  | { type: 'ward'; value: number }
  | { type: 'heal'; value: number }
  | { type: 'damage'; value: number }
  | { type: 'draw'; value: number }
  | { type: 'extraDeploy' }
  | { type: 'lockRow' }
  | { type: 'setWeather' }
  | { type: 'forceDeployRandom' }
  | { type: 'forceDeployArm' }
  | { type: 'fireRow'; value: number }
  | { type: 'rowDamage'; value: number }
  | { type: 'rowBuff'; flat?: number; pct?: number; ward?: number }
  | { type: 'rowDebuff'; flat?: number; pct?: number }
  | { type: 'globalBuff'; side: 'own' | 'enemy'; flat?: number; pct?: number; ward?: number }
  | { type: 'rally' };

export interface CardDef {
  id: string;
  name: string;
  kind: 'unit' | 'wu' | 'zhi' | 'signature';
  arm?: Arm;
  target?: TargetKind;
  effects?: EffectSpec[];
  counterable?: boolean;
  responseOnly?: boolean;
  isCounter?: boolean;
  desc: string;
  flavor?: string;
  officerId?: string;
  factionId?: string;
  basePower?: number;
}

export interface CardInstance {
  iid: string;
  defId: string;
  owner: Side;
  arm?: Arm;
  maxMen?: number;
}

export interface BattleUnit {
  iid: string;
  defId: string;
  owner: Side;
  arm: Arm;
  name: string;
  men: number;
  maxMen: number;
  flatBonus: number;
  pctBonus: number;
  ward: number;
}

export type Target =
  | { type: 'none' }
  | { type: 'unit'; iid: string }
  | { type: 'arm'; arm: Arm }
  | { type: 'weather'; weather: Weather };

export interface StackEntry {
  cardIid: string;
  defId: string;
  owner: Side;
  target?: Target;
  cancelled: boolean;
  counterTarget?: string;
}

export interface ResponseWindow {
  stack: StackEntry[];
  priority: Side;
  consecutiveDeclines: number;
  initiator: Side;
}

export interface RowLock {
  owner: Side;
  arm: Arm;
  life: number;
}

export interface BattleSide {
  factionId: string;
  commanderId: string;
  officerIds: string[];
  hand: string[];
  deck: string[];
  discard: string[];
  passed: boolean;
  locks: RowLock[];
  /** Net unrecovered casualties by arm. survivors = initial troops - loss. */
  loss: Troops;
  training: number;
  defense: number;
}

export interface BattleLogEntry {
  seq: number;
  side?: Side;
  kind: 'system' | 'deploy' | 'wu' | 'zhi' | 'counter' | 'damage' | 'heal' | 'draw' | 'pass' | 'settle';
  text: string;
}

export interface BattleState {
  id: number;
  rngState: number;
  attackerFactionId: string;
  defenderFactionId: string;
  originCityId: string;
  targetCityId: string;
  targetCityName: string;
  terrain: Terrain;
  weather: Weather;
  initialTroops: [Troops, Troops];
  cards: Record<string, CardInstance>;
  units: BattleUnit[];
  sides: [BattleSide, BattleSide];
  activeSide: Side;
  roundActions: number;
  bonusDeploy: 0 | 1;
  response: ResponseWindow | null;
  pendingNormal: { side: Side; cardIid: string } | null;
  winner: Side | 'draw' | null;
  settled: boolean;
  turnSerial: number;
  nextLogSeq: number;
  log: BattleLogEntry[];
}

export type BattleAction =
  | { type: 'PLAY_CARD'; cardIid: string; target?: Target }
  | { type: 'PASS' }
  | { type: 'RESPOND'; cardIid: string | null };

export interface SiegeContext {
  battle: BattleState;
  attackerOriginId: string;
  targetCityId: string;
  attackerOfficerIds: string[];
  defenderOfficerIds: string[];
  initialAttacker: Troops;
  initialDefender: Troops;
}

export interface OfficerState {
  id: string;
  factionId: string | null;
  cityId: string | null;
  status: 'active' | 'prisoner' | 'gone';
  holderId?: string;
  loyalty: number;
  capturedFrom?: string;
}

export interface CityState {
  id: string;
  ownerId: string;
  agri: number;
  commerce: number;
  defense: number;
  order: number;
  population: number;
  training: number;
  troops: Troops;
}

export interface FactionState {
  id: string;
  alive: boolean;
  gold: number;
  food: number;
  reserve: Troops;
  edicts: number;
  attackedThisMonth: boolean;
}

export interface CampaignLogEntry {
  seq: number;
  year: number;
  month: number;
  factionId?: string;
  kind: 'system' | 'domestic' | 'war' | 'result';
  text: string;
}

export interface BattleReport {
  id: number;
  attackerName: string;
  defenderName: string;
  targetName: string;
  attackerPower: number;
  defenderPower: number;
  winner: 'attacker' | 'defender' | 'draw';
  attackerSurvivors: Troops;
  defenderSurvivors: Troops;
  attackerInitial: Troops;
  defenderInitial: Troops;
  capturedOfficerIds: string[];
  retreatedOfficerIds: string[];
  goneOfficerIds: string[];
  retreatCityId?: string;
  cityCaptured: boolean;
  summary: string;
  details: string[];
}

export interface CampaignState {
  schemaVersion: 1;
  rulesVersion: string;
  seed: number;
  rngState: number;
  createdAt: string;
  updatedAt: string;
  playerFactionId: string;
  year: number;
  month: number;
  weather: Weather;
  roundPhase: 'player' | 'ai' | 'gameover';
  aiCursor: number;
  outcome: 'playing' | 'victory' | 'defeat';
  nextBattleId: number;
  nextLogSeq: number;
  cities: Record<string, CityState>;
  factions: Record<string, FactionState>;
  officers: Record<string, OfficerState>;
  siege: SiegeContext | null;
  lastReport: BattleReport | null;
  logs: CampaignLogEntry[];
}

export type DevelopStat = 'agri' | 'commerce' | 'defense' | 'order' | 'training';

export type CampaignAction =
  | { type: 'END_TURN' }
  | { type: 'DEVELOP'; cityId: string; stat: DevelopStat; officerId: string }
  | { type: 'RECRUIT'; cityId: string; arm: Arm }
  | { type: 'INTEGRATE'; cityId: string; amounts: Troops }
  | { type: 'RECRUIT_PRISONER'; prisonerId: string }
  | {
      type: 'ATTACK';
      fromCityId: string;
      toCityId: string;
      mainOfficerId: string;
      deputyIds: string[];
      troops: Troops;
    };

export interface ApiError {
  error: string;
  message: string;
  current?: SaveSnapshot;
}

export interface SaveSummary {
  slot: number;
  occupied: boolean;
  version: number;
  updatedAt?: string;
  createdAt?: string;
  playerFactionId?: string;
  rulerName?: string;
  year?: number;
  month?: number;
  cities?: number;
  officers?: number;
  troopTotal?: number;
  outcome?: CampaignState['outcome'];
}

export interface SaveSnapshot {
  slot: number;
  version: number;
  state: CampaignState;
  meta: {
    edition: string;
    playerFactionName: string;
    rulesVersion: string;
  };
}
