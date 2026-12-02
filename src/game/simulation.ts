import { GravityAudioEngine } from './audio';
import { cloneLevel, ensureRotationsGrid } from './levelSchema';
import {
  AbilityKey,
  CompiledContinuousWorld,
  ContinuousRoomRegion,
  EdgeDirection,
  EdgeNeighborRoom,
  FootstepMaterial,
  GravityDir,
  HudSnapshot,
  LevelAbilities,
  LevelData,
  RoomDeltaState,
  RoomTransitionRequest,
  Rotation,
  TILE_SIZE,
  TileType,
  WireType,
  ZoneId,
  ZONES,
} from './types';
import { findSeamlessTargetAtEdge } from './worldSchema';
import { computeWiringPower, getCellPortMask, isCarryableWire, isConductiveCell, isElectricTube, PORT_D, PORT_L, PORT_R, PORT_U } from './wiring';
import {
  getTetherAnchors,
  HorizonTideBladeState,
  LatticeRelayJumpState,
  LatticeShardState,
  LatticeTetherLink,
  TetherNodeState,
  TetherRibbonState,
  TetherWhipState,
} from './enemyRendererNew';
import {
  DredgeCrossBlastState,
  DredgeMineState,
  DredgeSplashState,
  getShooterPivot,
  getShooterRailMuzzle,
  GlaiveBoomerangState,
  GlaiveDartState,
  PendulumShockwaveState,
  PendulumSteamWisp,
  PendulumVeilPoint,
  ShooterBoltState,
  ShooterMistState,
  ShooterRingState,
} from './enemyRendererWave2';

export const MAX_PARTICLES = 400;

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jumpHeld: boolean;
  dashHeld?: boolean;
  magnetAttract?: boolean;
  magnetRepel?: boolean;
}

export type ParticleKind = 'square' | 'spark' | 'circle' | 'smoke' | 'shard' | 'bubble' | 'droplet';

export interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  grav: number;
  kind: ParticleKind;
  drag: number;
  rot: number;
  vrot: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface WaterSplash {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
  color: string;
}

export interface EnemyDebris {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  w: number;
  h: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface SwitchLinkPulse {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
  t: number;
  dur: number;
}

export interface Shockwave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  speed: number;
  alpha: number;
}

export interface Afterimage {
  x: number;
  y: number;
  facing: number;
  flip: number;
  tilt: number;
  alpha: number;
  tint?: string;
}

export interface VerletNode {
  x: number;
  y: number;
  ox: number;
  oy: number;
}

export interface CarriedTubeState {
  wireType: WireType;
  rotation: Rotation;
  originCol: number;
  originRow: number;
  originRot: Rotation;
  viaMouse?: boolean;
  charge?: number;
}

export interface TubeGhostState {
  col: number;
  row: number;
  valid: boolean;
  alignedMask: number;
  wouldEnergize: boolean;
}

export interface EnemyShockwave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  speed: number;
  alpha: number;
  pushForce: number;
  lethal?: boolean;
  floorOnly?: boolean;
  dirX?: number;
}

export interface DashCrystalEntity {
  id: string;
  x: number;
  y: number;
  active: boolean;
  respawnTimer: number;
  phase: number;
}

export interface ZipTrackEntity {
  id: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  w: number;
  h: number;
  rotation: Rotation;
  state: 'idle' | 'zip' | 'pause' | 'return';
  progress: number;
  pauseTimer: number;
}

export interface GrappleNodeEntity {
  id: string;
  x: number;
  y: number;
  activeFlash: number;
  phase: number;
}

export interface GlassBlock {
  col: number;
  row: number;
  state: 'solid' | 'cracking' | 'shattered';
  timer: number;
}

export interface CryoPistonState {
  col: number;
  row: number;
  rot: Rotation;
  maxCells: number;
  extProg: number;
}

export interface TeslaSurfState {
  curCol: number;
  curRow: number;
  prevCol: number;
  prevRow: number;
  targetCol: number;
  targetRow: number;
  dirX: number;
  dirY: number;
  trail: Array<{ x: number; y: number }>;
}

export interface ChronoAnchorState {
  x: number;
  y: number;
  facing: 1 | -1;
  gravDir: GravityDir;
  timer: number;
  maxTimer: number;
}

export interface KineticWaveState {
  vx: number;
  vy: number;
  timer: number;
  maxTimer: number;
  sourceIdx: number;
  cooldown: number;
}

export interface PlayerState {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  gravDir: GravityDir;
  visualFlip: number;
  inZeroG: boolean;
  thrusterOn: boolean;
  thrustX: number;
  thrustY: number;
  tiltAngle: number;
  shadowBlend: number;
  grounded: boolean;
  wasGrounded: boolean;
  onSurface: 'normal' | 'ice' | 'sticky';
  coyote: number;
  jumpBuf: number;
  dropThroughTimer: number;
  dashTimer: number;
  dashCd: number;
  dashBuf: number;
  dashDirX: number;
  dashDirY: number;
  flipCd: number;
  freezeCd: number;
  freezeTimer: number;
  slowCd: number;
  slowTimer: number;
  airJumpsLeft: number;
  magnetMode: 'off' | 'attract' | 'repel';
  magnetTarget: { x: number; y: number } | null;
  hp: number;
  maxHp: number;
  invuln: number;
  hitFlash: number;
  runCycle: number;
  state: 'idle' | 'run' | 'jump' | 'fall' | 'dash' | 'zerog';
  sx: number;
  sy: number;
  svx: number;
  svy: number;
  antenna: VerletNode[];
  nearSwitchIdx: number | null;
  nearTubeIdx: number | null;
  carriedTube: CarriedTubeState | null;
  tubeGhost: TubeGhostState | null;
  mouseDragCell: { col: number; row: number } | null;
  // Previous frame position (tunneling-proof cord cut) + Z-22 Horizon Slingshot & Zero-G
  prevX: number;
  prevY: number;
  slingshotTimer: number;
  slingshotTargetId: string | null;
  slingshotTrail: Array<{ x: number; y: number }>;
  inHorizonZeroG: boolean;
  horizonInverted: boolean;
  bounceLockTimer: number;
  airMomentumTimer: number;
  wallSlideDir: -1 | 0 | 1;
  wallCoyoteTimer: number;
  wallCoyoteDir: -1 | 0 | 1;
  wallJumpLockTimer: number;
  inDreamBlock: boolean;
  slamming: boolean;
  pogoAnimTimer: number;
  pogoGraceTimer: number;
  bunnyHopTimer: number;
  bunnyHopVx: number;
  bumperCd: number;
  ridingPlatVx: number;
  ridingPlatVy: number;
  portalCd: number;
  underfootMaterial: FootstepMaterial;
  jumpAnimTimer: number;
  doubleJumpAnimTimer: number;
  pushingCrate: boolean;
  skidding: boolean;
  inWater: boolean;
  chronoSnapCd: number;
  laserGrindTimer: number;
  laserGrindAxis: 'h' | 'v' | null;
}

export interface CrateEntity {
  id: string;
  floating: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  dockedPlateId: string | null;
  bobPhase: number;
  portalCd: number;
}

export interface PlateEntity {
  id: string;
  col: number;
  row: number;
  rotation: Rotation;
  pressed: boolean;
  latchedByCrate: boolean;
}

export interface MovingPlatform {
  id: string;
  axis: 'h' | 'v' | 'arc';
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  w: number;
  h: number;
  baseX: number;
  baseY: number;
  ampX: number;
  ampY: number;
  speed: number;
  phase: number;
  arcRadiusPx?: number;
  arcHalfRad?: number;
  arcCenterAngle?: number;
  arcFullCircle?: boolean;
}

export interface CrumbleBlock {
  col: number;
  row: number;
  state: 'solid' | 'shaking' | 'fallen';
  timer: number;
  offsetY: number;
}

export interface EnemyEntity {
  id: string;
  kind:
    | 'sentinel'
    | 'drone'
    | 'turret'
    | 'jumper'
    | 'shield'
    | 'blinker'
    | 'shooter'
    | 'parasite'
    | 'alarm'
    | 'magnet'
    | 'manta'
    | 'cutter'
    | 'lens'
    | 'coil'
    | 'tether'
    | 'lattice'
    | 'horizon'
    | 'pendulum'
    | 'glaive'
    | 'dredge'
    | 'boss';
  alive: boolean;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  koTimer: number; // 0.36s KO dissolve / knockback arc
  hitFlash: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseX: number;
  baseY: number;
  floorY: number;
  radius: number;
  facing: 1 | -1;
  state:
    | 'active'
    | 'idle'
    | 'telegraph'
    | 'cooldown'
    | 'charge'
    | 'air'
    | 'land'
    | 'guard'
    | 'lock'
    | 'burst'
    | 'alarm'
    | 'attract'
    | 'repulse'
    | 'swim'
    | 'breach'
    | 'cooling'
    | 'beam_tele'
    | 'beam'
    | 'slam_rise'
    | 'slam'
    | 'overheat'
    | 'arm'
    | 'slash'
    | 'align'
    | 'fire'
    | 'coil'
    | 'strike'
    | 'anchored'
    | 'sweep'
    | 'scissor'
    | 'guillotine'
    | 'rupture'
    | 'pylon_tele'
    | 'pylon_barrage'
    | 'oscillate'
    | 'zenith'
    | 'stall'
    | 'hit'
    | 'ready'
    | 'windup'
    | 'guiding'
    | 'stun'
    | 'frozen_air'
    | 'magnet_slam'
    | 'stun_recover';
  timer: number;
  fireCooldown: number;
  chargeAmt: number;
  scaleX: number;
  scaleY: number;
  turnDelayTimer: number;
  aegisPower: number;
  blockRipple: number;
  blockFlash: number;
  shieldBulwarkTimer: number;
  shieldParryTimer: number;
  vulnTimer: number;
  recoil: number;
  launchRibbonAlpha: number;
  anchors: Array<{ x: number; y: number }>;
  anchorIdx: number;
  nextAnchorIdx: number;
  aimAngle: number;
  rotation: Rotation;
  // Extended state for A-10 Alarm, M-11 Magnet, H-12 Manta, Ω-01 Sentinel Prime
  shellOpen: number;
  wingSpread: number;
  rotorAngle: number;
  ringAngle2: number;
  waveTimer: number;
  spine: Array<{ x: number; y: number }>;
  breachTarget: { x: number; y: number; startX: number; startY: number } | null;
  homeMinX: number;
  homeMaxX: number;
  waterSurfaceY: number;
  beamAngle: number;
  beamSweepDir: number;
  beamActive: boolean;
  beamTelegraph: boolean;
  pylonSpread: number;
  overdrive: boolean;
  attackToggle: number;
  bossComboLeft: number;
  bossPylonTargets: Array<{ x: number; y: number; aimAngle: number; locked: boolean }>;
  bossBeamBounce: boolean;
  bossAnchorX: number;
  // Extended state for C-13 Cutter, L-14 Lens, W-15 Coil
  surface: 1 | -1;
  bladeAngle: number;
  bladeSpeed: number;
  bladeSpread: number;
  ribbon: Array<{ x: number; y: number }>;
  slashTarget: { x: number; y: number; surf: 1 | -1 } | null;
  mirrors: Array<{ x: number; y: number; tx: number; ty: number; rot: number; glow: number; locked: boolean }>;
  beamSegments: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  patternIndex: number;
  coilSegs: Array<{ x: number; y: number; ang: number }>;
  anchorPoint: { x: number; y: number; nx: number; ny: number } | null;
  strikeAngle: number;
  strikeTarget: { x: number; y: number } | null;
  aimLocked: boolean;
  // Extended state for X-16 Tether, F-21 Lattice, Z-22 Horizon
  tetherNodes: TetherNodeState[];
  tetherCordActive: boolean;
  tetherTension: number;
  tetherCutDur: number;
  tetherWhips: TetherWhipState[];
  tetherSweepRibbon: TetherRibbonState | null;
  tetherCutStartA: { x: number; y: number } | null;
  tetherCutStartB: { x: number; y: number } | null;
  tetherCutEndA: { x: number; y: number } | null;
  tetherCutEndB: { x: number; y: number } | null;
  tetherWaveProg: number;
  tetherWaveFrom: number;
  latticeShards: LatticeShardState[];
  latticeRelayIdx: number;
  latticeRelayTimer: number;
  latticeJump: LatticeRelayJumpState | null;
  latticeFormation: 'DIAMOND' | 'WALL' | 'PINCER' | 'APEX';
  latticePhase: 'orbit' | 'telegraph' | 'strike';
  latticeStrikeDur: number;
  latticeTethers: LatticeTetherLink[];
  horizonFieldR: number;
  horizonGateAngle: number;
  horizonGateHalfSpan: number;
  horizonOuterRot: number;
  horizonInnerRot: number;
  horizonRingExpand: number;
  horizonInvertedTimer: number;
  horizonTelegraphProg: number;
  horizonSlingshotFlash: number;
  horizonGateLockedTimer: number;
  horizonGateDir: 1 | -1;
  horizonTargetX: number;
  horizonTargetY: number;
  horizonBlades: HorizonTideBladeState[];
  // Tactical alert broadcast (Unit A-10 Alarm -> nearby units)
  alertedTimer: number;
  alertFlashTimer: number;
  alertTargetX: number;
  alertTargetY: number;
  alarmRelayTargets: Array<{ x: number; y: number }>;
  // Extended state for V-18 Pendulum, R-29 Glaive, D-30 Dredge
  pendCeilY: number;
  pendPivotY: number;
  pendRailMinX: number;
  pendRailMaxX: number;
  pendBaseArmLen: number;
  pendTargetArmLen: number;
  pendArmStretch: number;
  pendArmStretchVel: number;
  pendTheta: number;
  pendOmega: number;
  pendTorsionBend: number;
  pendSweepDir: 1 | -1;
  pendZenithDur: number;
  pendNadirTriggered: boolean;
  pendCowlLift: number;
  pendCowlVel: number;
  pendClutchDrop: number;
  pendClutchVel: number;
  pendCoreExposure: number;
  pendOpticTrack: number;
  pendOpticTight: number;
  pendPivotOx: number;
  pendPivotOy: number;
  pendPivotOvx: number;
  pendPivotOvy: number;
  pendPivotRipple: number;
  pendBobRipple: number;
  pendBobVib: number;
  pendPerturbTimer: number;
  pendChromaticTimer: number;
  pendShiver: number;
  pendSteamCd: number;
  pendAttackCd: number;
  pendSweepVeil: PendulumVeilPoint[];
  pendShockwaves: PendulumShockwaveState[];
  pendSteamWisps: PendulumSteamWisp[];
  glaiveArmed: boolean;
  glaiveCradleSpread: number;
  glaiveCradleVel: number;
  glaiveLean: number;
  glaiveLeanVel: number;
  glaiveLookY: number;
  glaiveCharge: number;
  glaiveCritFlash: number;
  glaiveRepositionDone: boolean;
  glaiveDartTimer: number;
  glaiveBoomerangs: GlaiveBoomerangState[];
  glaiveDarts: GlaiveDartState[];
  dredgeAngle: number;
  dredgeFlipY: 1 | -1;
  dredgeSurfaceY: number;
  dredgeOppSurfaceY: number | null;
  dredgeTailWag: number;
  dredgeTailVel: number;
  dredgeFinFlare: number;
  dredgeFinVel: number;
  dredgeBreachChainLeft: number;
  dredgeTelegraphX: number;
  dredgeTelegraphMax: number;
  dredgeFreezeTimer: number;
  dredgeFreezeMax: number;
  dredgeSlamDirY: 1 | -1;
  dredgeMineTimer: number;
  dredgeCritFlash: number;
  dredgeTrail: Array<{ x: number; y: number }>;
  dredgeMines: DredgeMineState[];
  dredgeSplashWaves: DredgeSplashState[];
  dredgeCrossBlasts: DredgeCrossBlastState[];
  shooterHoverY: number;
  shooterHoverVel: number;
  shooterBodyPitch: number;
  shooterBodyPitchVel: number;
  shooterAimPitch: number;
  shooterAimPitchTarget: number;
  shooterKnockVx: number;
  shooterShellSplit: number;
  shooterShellSplitVel: number;
  shooterRailRecoil: [number, number, number];
  shooterRailRecoilVel: [number, number, number];
  shooterRailSpread: number;
  shooterRailSpreadVel: number;
  shooterRailEnergy: number;
  shooterRailFlash: [number, number, number];
  shooterBurstStep: number;
  shooterBurstTimer: number;
  shooterCoolingTimer: number;
  shooterCoolingMix: number;
  shooterGazeX: number;
  shooterGazeY: number;
  shooterSlitNarrow: number;
  shooterEyeFlare: number;
  shooterBlinkTimer: number;
  shooterNextBlink: number;
  shooterIdleScanTimer: number;
  shooterIdleGoalY: number;
  shooterChromaticTimer: number;
  shooterCushionMagenta: number;
  shooterFloorSparkCd: number;
  shooterMistCd: number;
  shooterLaserStart: { x: number; y: number } | null;
  shooterLaserEnd: { x: number; y: number } | null;
  shooterBolts: ShooterBoltState[];
  shooterRings: ShooterRingState[];
  shooterMist: ShooterMistState[];
  // Neural Hack [H] state
  hackStunTimer: number;
  hackCyanWindowTimer: number;
  hackScanCooldown: number;
  returnGraceTimer: number;
}

export interface FriendlyHackBolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  radius: number;
  sourceId: string;
  label?: string;
  trail: Array<{ x: number; y: number }>;
}

export interface FriendlyHackBeam {
  segments: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  life: number;
  maxLife: number;
}

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  radius: number;
}

export interface Collectible {
  id: string;
  kind: 'shard' | 'mega_shard' | 'key';
  x: number;
  y: number;
  originX: number;
  originY: number;
  collected: boolean;
  phase: number;
  carriedByEnemyId: string | null;
  deliveringToPlayer: boolean;
}

export interface Checkpoint {
  id: string;
  x: number;
  y: number;
  active: boolean;
}

export interface RoomDoorRuntime {
  id: string;
  col: number;
  row: number;
  x: number;
  y: number;
  rotation: Rotation;
  targetRoomId?: string;
  targetDoorId?: string;
  doorLabel?: string;
}

export interface AbilityPickupRuntime {
  id: string;
  abilityKey: AbilityKey;
  x: number;
  y: number;
  collected: boolean;
  phase: number;
}

export interface StoryTriggerRuntime {
  id: string;
  col: number;
  row: number;
  x: number;
  y: number;
  cutsceneId?: string;
  triggered: boolean;
}

export interface WorldLoadOptions {
  worldMode?: boolean;
  worldCol?: number;
  worldRow?: number;
  edgeNeighbors?: EdgeNeighborRoom[];
  unlockedAbilities?: LevelAbilities;
  roomDelta?: RoomDeltaState;
  neighborDeltas?: Record<string, RoomDeltaState>;
  continuousWorld?: CompiledContinuousWorld;
  playedCutscenes?: string[];
  activatedCheckpoints?: string[];
  entryEdge?: EdgeDirection;
  entryGlobalX?: number;
  entryGlobalY?: number;
  entryCameraGlobalX?: number;
  entryCameraGlobalY?: number;
  entryCameraZoom?: number;
  prevZone?: ZoneId;
  carryOver?: {
    hp?: number;
    maxHp?: number;
    keysHeld?: number;
    score?: number;
    elapsedTime?: number;
    vx?: number;
    vy?: number;
    gravDir?: GravityDir;
    facing?: 1 | -1;
    visualFlip?: number;
    tiltAngle?: number;
  };
}

export const ABILITY_LABELS: Record<AbilityKey, { title: string; subtitle: string; color: string }> = {
  gravityFlip: { title: 'GRAVITY FLIP [F]', subtitle: 'Inverse la gravité locale à tout moment', color: '#8affc8' },
  dash: { title: 'PHASE DASH [SHIFT]', subtitle: 'Propulsion horizontale — brise les murs fissurés et pare les noyaux cyan', color: '#8affc8' },
  doubleJump: { title: 'DOUBLE SAUT [ESPACE]', subtitle: 'Propulseur secondaire en plein vol', color: '#57d2ff' },
  magnet: { title: 'MAGNET BEAM [X / V]', subtitle: 'Attire et repousse caisses lourdes et projectiles ennemis', color: '#57d2ff' },
  freeze: { title: 'CRYO FREEZE [E]', subtitle: 'Gèle l’eau profonde et fige les ennemis au contact', color: '#7ff0ff' },
  slowTime: { title: 'SLOW TIME [A/Q]', subtitle: 'Ralentit les dangers et ennemis à 35 % de vitesse', color: '#a78bfa' },
  hacking: { title: 'NEURAL HACK [H]', subtitle: 'Prend le contrôle des unités en fenêtre cyan à distance', color: '#38f9d7' },
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export class GameSimulation {
  public level: LevelData;
  public tiles: number[][];
  public wires: number[][];
  public rotations: number[][];
  public powered: Uint8Array;
  public activeSwitches = new Set<number>();
  public capacitorCharges = new Map<number, number>();
  public gateOpenMap = new Map<number, number>();
  public bridgeChargeMap = new Map<number, number>();
  public unlockedKeyDoors = new Set<number>();
  public switchBlockOn = true;
  public switchToggleCd = 0;
  public switchFlashTimer = 0;
  public switchGhostSet = new Set<number>();
  public bounceAnimMap = new Map<number, number>();
  public bridgeSagMap = new Map<number, number>();
  public portalFlashMap = new Map<number, number>();
  public keyFlights: Array<{
    id: string;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    targetX: number;
    targetY: number;
    targetCol: number;
    targetRow: number;
    t: number;
    dur: number;
    lockTurnPlayed?: boolean;
  }> = [];
  public keyDoorAnimMap = new Map<number, number>();
  public pickupBurstAnims: Array<{
    x: number;
    y: number;
    startX: number;
    startY: number;
    kind: 'shard' | 'mega_shard' | 'key' | 'ability';
    color: string;
    abilityKey?: AbilityKey;
    t: number;
    dur: number;
  }> = [];
  public checkpointDeployMap = new Map<string, number>();
  public plateDepressMap = new Map<string, number>();
  public crackBreakAnims: Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    rot: number;
    vrot: number;
    size: number;
    color: string;
    life: number;
    maxLife: number;
  }> = [];
  public floatingTexts: FloatingText[] = [];
  public waterSplashes: WaterSplash[] = [];
  public enemyDebris: EnemyDebris[] = [];
  public switchLinkPulses: SwitchLinkPulse[] = [];
  public leverAnimMap = new Map<number, number>();
  public tubeRotateAnimMap = new Map<number, number>();
  public laserAnimMap = new Map<number, number>();
  public crumbleRespawnMap = new Map<number, number>();
  public switchMorphProg = 1;
  public waterFreezeWave = 0;
  public damageVignetteAlpha = 0;
  public damageVignetteDirX = 0;
  public damageVignetteDirY = 0;
  public chromaticFlash = 0;
  public slowEndFlash = 0;
  public sectorBanner: { title: string; subtitle: string; color: string; timer: number; maxTimer: number } | null = null;
  public victoryAscension: { timer: number; dur: number; startX: number; startY: number } | null = null;
  public portalWarpAnim: { x: number; y: number; color: string; timer: number; dur: number; kind: 'in' | 'out' } | null = null;
  public unlockBannerKey: AbilityKey | null = null;
  public unlockBannerTimer = 0;
  private fallPeakVy = 0;
  private lowHpSmokeCd = 0;
  private prevSlowActive = false;
  private shardComboCount = 0;
  private shardComboTimer = 0;
  private gateSfxCd = 0;
  private bridgeSfxCd = 0;
  private bulletBlockSfxCd = 0;

  public player: PlayerState;
  public spawnPoint: { x: number; y: number };
  public safeRespawnPoint: { x: number; y: number; gravDir: GravityDir } = { x: 160, y: 160, gravDir: 1 };
  public celesteRespawn: {
    phase: 'burst' | 'reform';
    timer: number;
    duration: number;
    deathX: number;
    deathY: number;
    targetX: number;
    targetY: number;
    targetGravDir: GravityDir;
    restoreFullHp: boolean;
    returnToCheckpoint: boolean;
    wipeDir: 1 | -1;
    expectPx: number;
    expectPy: number;
    color: string;
  } | null = null;
  public lastCheckpointAnchor: { x: number; y: number } | null = null;
  public botwWarpTimer = 0;
  public activatedCheckpointIds = new Set<string>();
  public exitPoint: { x: number; y: number };
  public hasExit = true;

  public crates: CrateEntity[] = [];
  public plates: PlateEntity[] = [];
  public platforms: MovingPlatform[] = [];
  public crumbles: CrumbleBlock[] = [];
  public glassBlocks: GlassBlock[] = [];
  public dashCrystals: DashCrystalEntity[] = [];
  public zipTracks: ZipTrackEntity[] = [];
  public grappleNodes: GrappleNodeEntity[] = [];
  public grappleActive: { nodeId: string; x: number; y: number; timer: number; dirX: number; dirY: number } | null = null;
  public beatPhaseOn = true;
  public beatTimer = 0;
  public readonly beatPeriod = 1.6;
  public beatGhostSet = new Set<number>();
  public hasBeatBlocks = false;
  public bumperAnimMap = new Map<number, number>();
  public cryoPistons: CryoPistonState[] = [];
  public cryoPistonSolidSet = new Set<number>();
  public teslaSurf: TeslaSurfState | null = null;
  private teslaExitCd = 0;
  public chronoAnchor: ChronoAnchorState | null = null;
  public kineticWave: KineticWaveState | null = null;
  private laserGrindSfxCd = 0;
  private cryoPistonSfxCd = 0;
  public enemies: EnemyEntity[] = [];
  private conveyorCarriedEnemies = new Set<string>();
  public projectiles: Projectile[] = [];
  public collectibles: Collectible[] = [];
  public checkpoints: Checkpoint[] = [];

  // Metroidvania World & Cutscenes runtime state
  public worldMode = false;
  public worldCol = 0;
  public worldRow = 0;
  public edgeNeighbors: EdgeNeighborRoom[] = [];
  public neighborDeltas: Record<string, RoomDeltaState> = {};
  public continuousRegions: ContinuousRoomRegion[] = [];
  public roomIndexGrid: Int16Array | null = null;
  public entityOriginRoom: Record<string, string> = {};
  public currentRegionId: string | null = null;
  public visitedRegionIds = new Set<string>();
  public pendingRoomChange: string | null = null;
  public tilesRevision = 0;
  private wireSourceCells: Array<{ col: number; row: number }> = [];
  private capacitorCells: Array<{ col: number; row: number; idx: number }> = [];
  private capacitorLoadSet = new Set<number>();
  private wireQueueBuf = new Int32Array(0);
  private wiringDirty = true;
  private lastWiringSig = '';
  private cachedFedCaps: number[] = [];
  private smoothCamBounds: { minX: number; maxX: number; minY: number; maxY: number } | null = null;
  public roomDoors: RoomDoorRuntime[] = [];
  public abilityPickups: AbilityPickupRuntime[] = [];
  public storyTriggers: StoryTriggerRuntime[] = [];
  public brokenCrackCells = new Set<number>();
  private collectedEntityIds = new Set<string>();
  public playedCutsceneIds = new Set<string>();
  public pendingTransition: RoomTransitionRequest | null = null;
  public pendingAbilityUnlock: AbilityKey | null = null;
  public pendingCutsceneTrigger: string | null = null;
  public lastCheckpointSaved: { id: string; x: number; y: number } | null = null;
  public doorTransitionCd = 0;
  private entryEdgeSuppress: EdgeDirection | null = null;
  public zoneBlendTimer = 0;
  public zoneBlendFrom: ZoneId | null = null;
  public cutsceneActive = false;
  public cutsceneCameraTarget: { x: number; y: number } | null = null;
  public cutsceneTargetZoom = 1;
  public cameraZoom = 1;
  public cutsceneActorCmd: {
    action: 'walk' | 'run' | 'dash' | 'flip_gravity' | 'pose';
    targetX?: number;
    facing?: 1 | -1;
    remaining: number;
  } | null = null;

  public particles: ParticleSlot[] = [];
  private particleCursor = 0;
  public shockwaves: Shockwave[] = [];
  public enemyWaves: EnemyShockwave[] = [];
  public afterimages: Afterimage[] = [];

  public keysHeld = 0;
  public score = 0;
  public deaths = 0;
  public elapsedTime = 0;
  public worldTime = 0;
  public outcome: 'none' | 'victory' | 'defeat' = 'none';
  public defeatBeatTimer = 0;
  public hitstop = 0;
  public trauma = 0;
  public laserActive = true;
  public anyPlateActive = false;
  public toastMessage: string | null = null;
  public toastTimer = 0;

  public camera = { x: 0, y: 0, w: 1280, h: 720 };
  public autoTileDirty = true;
  private cameraFocusX = 0;
  private cameraFocusY = 0;
  private cameraLookX = 0;
  private cameraLookY = 0;
  private cameraLookHoldTimer = 0;
  private lockedDoorToastCd = 0;
  private magnetSfxCd = 0;

  // Neural Hack [H] state
  public hackedEnemyId: string | null = null;
  public hackBattery = 0;
  public readonly hackMaxBattery = 22.0;
  public hackCooldown = 0;
  public hackActionCd = 0;
  public hackLinkVisualTimer = 0;
  public hackBodyDanger = false;
  public hackCandidateId: string | null = null;
  public hackBolts: FriendlyHackBolt[] = [];
  public hackBeams: FriendlyHackBeam[] = [];
  public hackPowerNodes = new Map<number, number>();
  private lensBeamHitSwitches = new Set<number>();
  private lensBeamHitEnemies = new Set<string>();
  private hackAlertSfxCd = 0;

  private audio?: GravityAudioEngine;

  constructor(level: LevelData, audio?: GravityAudioEngine, worldOpts?: WorldLoadOptions) {
    this.audio = audio;
    this.level = cloneLevel(level);
    this.tiles = this.level.tiles.map((r) => r.slice());
    this.wires = this.level.wires.map((r) => r.slice());
    this.rotations = ensureRotationsGrid(this.level).map((r) => r.slice());
    this.powered = new Uint8Array(this.level.cols * this.level.rows);

    // Pre-allocate zero-GC particle ring buffer
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        color: '#8affc8',
        size: 3,
        grav: 0,
        kind: 'square',
        drag: 1,
        rot: 0,
        vrot: 0,
      });
    }

    this.spawnPoint = { x: 2.5 * TILE_SIZE, y: (this.level.rows - 3) * TILE_SIZE };
    this.exitPoint = { x: (this.level.cols - 3) * TILE_SIZE, y: (this.level.rows - 3) * TILE_SIZE };
    this.player = this.createInitialPlayer();
    this.loadLevel(level, true, worldOpts);
  }

  private createInitialPlayer(): PlayerState {
    return {
      x: this.spawnPoint.x,
      y: this.spawnPoint.y,
      w: 34,
      h: 46,
      vx: 0,
      vy: 0,
      facing: 1,
      gravDir: 1,
      visualFlip: 1,
      inZeroG: false,
      thrusterOn: false,
      thrustX: 0,
      thrustY: 0,
      tiltAngle: 0,
      shadowBlend: 1,
      grounded: false,
      wasGrounded: false,
      onSurface: 'normal',
      coyote: 0,
      jumpBuf: 0,
      dropThroughTimer: 0,
      dashTimer: 0,
      dashCd: 0,
      dashBuf: 0,
      dashDirX: 1,
      dashDirY: 0,
      flipCd: 0,
      freezeCd: 0,
      freezeTimer: 0,
      slowCd: 0,
      slowTimer: 0,
      airJumpsLeft: this.level.abilities.doubleJump ? 1 : 0,
      magnetMode: 'off',
      magnetTarget: null,
      hp: 5,
      maxHp: 5,
      invuln: 0,
      hitFlash: 0,
      runCycle: 0,
      state: 'idle',
      sx: 1,
      sy: 1,
      svx: 0,
      svy: 0,
      antenna: [],
      nearSwitchIdx: null,
      nearTubeIdx: null,
      carriedTube: null,
      tubeGhost: null,
      mouseDragCell: null,
      prevX: this.spawnPoint.x,
      prevY: this.spawnPoint.y,
      slingshotTimer: 0,
      slingshotTargetId: null,
      slingshotTrail: [],
      inHorizonZeroG: false,
      horizonInverted: false,
      bounceLockTimer: 0,
      airMomentumTimer: 0,
      wallSlideDir: 0,
      wallCoyoteTimer: 0,
      wallCoyoteDir: 0,
      wallJumpLockTimer: 0,
      inDreamBlock: false,
      slamming: false,
      pogoAnimTimer: 0,
      pogoGraceTimer: 0,
      bunnyHopTimer: 0,
      bunnyHopVx: 0,
      bumperCd: 0,
      ridingPlatVx: 0,
      ridingPlatVy: 0,
      portalCd: 0,
      underfootMaterial: 'metal',
      jumpAnimTimer: 0,
      doubleJumpAnimTimer: 0,
      pushingCrate: false,
      skidding: false,
      inWater: false,
      chronoSnapCd: 0,
      laserGrindTimer: 0,
      laserGrindAxis: null,
    };
  }

  public loadLevel(level: LevelData, fullReset = true, worldOpts?: WorldLoadOptions): void {
    this.level = cloneLevel(level);
    if (worldOpts?.unlockedAbilities) {
      this.level.abilities = { ...worldOpts.unlockedAbilities };
    }
    this.tiles = this.level.tiles.map((r) => r.slice());
    this.wires = this.level.wires.map((r) => r.slice());
    this.rotations = ensureRotationsGrid(this.level).map((r) => r.slice());
    this.powered = new Uint8Array(this.level.cols * this.level.rows);
    this.activeSwitches.clear();
    this.capacitorCharges.clear();
    this.gateOpenMap.clear();
    this.bridgeChargeMap.clear();
    this.unlockedKeyDoors.clear();
    this.switchBlockOn = true;
    this.switchToggleCd = 0;
    this.switchFlashTimer = 0;
    this.switchGhostSet.clear();
    this.bounceAnimMap.clear();
    this.bridgeSagMap.clear();
    this.portalFlashMap.clear();
    this.keyFlights = [];
    this.keyDoorAnimMap.clear();
    this.pickupBurstAnims = [];
    this.checkpointDeployMap.clear();
    this.plateDepressMap.clear();
    this.crackBreakAnims = [];
    this.floatingTexts = [];
    this.waterSplashes = [];
    this.enemyDebris = [];
    this.switchLinkPulses = [];
    this.leverAnimMap.clear();
    this.tubeRotateAnimMap.clear();
    this.laserAnimMap.clear();
    this.crumbleRespawnMap.clear();
    this.switchMorphProg = 1;
    this.waterFreezeWave = 0;
    this.damageVignetteAlpha = 0;
    this.damageVignetteDirX = 0;
    this.damageVignetteDirY = 0;
    this.chromaticFlash = 0;
    this.slowEndFlash = 0;
    this.sectorBanner = null;
    this.victoryAscension = null;
    this.portalWarpAnim = null;
    this.unlockBannerKey = null;
    this.unlockBannerTimer = 0;
    this.fallPeakVy = 0;
    this.lowHpSmokeCd = 0;
    this.prevSlowActive = false;
    this.shardComboCount = 0;
    this.shardComboTimer = 0;
    this.gateSfxCd = 0;
    this.bridgeSfxCd = 0;
    this.bulletBlockSfxCd = 0;

    const prevWCol = this.worldCol;
    const prevWRow = this.worldRow;
    const isSeamlessEntry = Boolean(worldOpts?.entryEdge && worldOpts.worldMode);
    const dxOff = isSeamlessEntry ? (prevWCol - (worldOpts?.worldCol ?? 0)) * TILE_SIZE : 0;
    const dyOff = isSeamlessEntry ? (prevWRow - (worldOpts?.worldRow ?? 0)) * TILE_SIZE : 0;
    const prevAntenna = isSeamlessEntry ? this.player?.antenna?.map((n) => ({ ...n })) : undefined;

    const cw = worldOpts?.continuousWorld;
    this.worldMode = Boolean(worldOpts?.worldMode || cw);
    this.worldCol = cw ? cw.minCol : (worldOpts?.worldCol ?? 0);
    this.worldRow = cw ? cw.minRow : (worldOpts?.worldRow ?? 0);
    this.edgeNeighbors = cw ? [] : (worldOpts?.edgeNeighbors ?? []);
    this.neighborDeltas = worldOpts?.neighborDeltas ?? {};
    this.continuousRegions = cw ? cw.regions : [];
    this.roomIndexGrid = cw ? cw.roomIndexGrid : null;
    this.entityOriginRoom = cw ? cw.entityOriginRoom : {};
    this.currentRegionId = cw ? cw.startRegionId : null;
    this.visitedRegionIds = new Set(cw ? [cw.startRegionId] : []);
    this.pendingRoomChange = null;
    this.smoothCamBounds = null;
    this.tilesRevision++;
    this.hasExit = false;
    this.roomDoors = [];
    this.abilityPickups = [];
    this.storyTriggers = [];
    this.brokenCrackCells.clear();
    this.collectedEntityIds = new Set(worldOpts?.roomDelta?.collectedEntityIds ?? []);
    this.playedCutsceneIds = new Set(cw?.playedCutscenes ?? worldOpts?.playedCutscenes ?? []);
    this.activatedCheckpointIds = new Set(worldOpts?.activatedCheckpoints ?? []);
    this.celesteRespawn = null;
    this.botwWarpTimer = 0;
    this.pendingTransition = null;
    this.pendingAbilityUnlock = null;
    this.pendingCutsceneTrigger = null;
    this.lastCheckpointSaved = null;
    this.doorTransitionCd = 0;
    this.entryEdgeSuppress = null;
    this.cutsceneActive = false;
    this.cutsceneCameraTarget = null;
    this.cutsceneActorCmd = null;
    this.cutsceneTargetZoom = worldOpts?.entryCameraZoom ?? 1;
    this.cameraZoom = worldOpts?.entryCameraZoom ?? 1;
    if (isSeamlessEntry && worldOpts?.prevZone !== undefined && worldOpts.prevZone !== this.level.zone) {
      this.zoneBlendFrom = worldOpts.prevZone;
      this.zoneBlendTimer = 0.55;
    } else {
      this.zoneBlendFrom = null;
      this.zoneBlendTimer = 0;
    }

    if (worldOpts?.roomDelta) {
      for (const idx of worldOpts.roomDelta.brokenCrackCells ?? []) {
        const col = idx % this.level.cols;
        const row = (idx - col) / this.level.cols;
        if (this.tiles[row]?.[col] === TileType.CRACK) {
          this.tiles[row][col] = TileType.AIR;
          this.brokenCrackCells.add(idx);
        }
      }
      for (const idx of worldOpts.roomDelta.unlockedKeyDoorCells ?? []) {
        this.unlockedKeyDoors.add(idx);
        this.keyDoorAnimMap.set(idx, 1);
      }
      for (const idx of worldOpts.roomDelta.activeSwitchCells ?? []) {
        this.activeSwitches.add(idx);
      }
      if (worldOpts.roomDelta.switchBlockOn !== undefined) {
        this.switchBlockOn = worldOpts.roomDelta.switchBlockOn;
      }
    }

    this.crates = [];
    this.plates = [];
    this.platforms = [];
    this.crumbles = [];
    this.glassBlocks = [];
    this.dashCrystals = [];
    this.zipTracks = [];
    this.grappleNodes = [];
    this.grappleActive = null;
    this.beatPhaseOn = true;
    this.beatTimer = 0;
    this.beatGhostSet.clear();
    this.hasBeatBlocks = false;
    this.bumperAnimMap.clear();
    this.enemies = [];
    this.conveyorCarriedEnemies.clear();
    this.projectiles = [];
    this.collectibles = [];
    this.checkpoints = [];
    if (isSeamlessEntry) {
      for (const sw of this.shockwaves) {
        sw.x += dxOff;
        sw.y += dyOff;
      }
      for (const af of this.afterimages) {
        af.x += dxOff;
        af.y += dyOff;
      }
      for (let i = 0; i < MAX_PARTICLES; i++) {
        if (this.particles[i].active) {
          this.particles[i].x += dxOff;
          this.particles[i].y += dyOff;
        }
      }
    } else {
      this.shockwaves = [];
      this.afterimages = [];
      for (let i = 0; i < MAX_PARTICLES; i++) this.particles[i].active = false;
    }
    this.enemyWaves = [];
    this.hackedEnemyId = null;
    this.hackBattery = 0;
    this.hackCooldown = 0;
    this.hackActionCd = 0;
    this.hackLinkVisualTimer = 0;
    this.hackBodyDanger = false;
    this.hackCandidateId = null;
    this.hackBolts = [];
    this.hackBeams = [];
    this.hackPowerNodes.clear();
    this.lensBeamHitSwitches.clear();
    this.lensBeamHitEnemies.clear();
    this.hackAlertSfxCd = 0;

    // Default fallback spawn/exit
    this.spawnPoint = { x: 2.5 * TILE_SIZE, y: (this.level.rows - 3) * TILE_SIZE - 23 };
    this.exitPoint = { x: (this.level.cols - 2.5) * TILE_SIZE, y: (this.level.rows - 2) * TILE_SIZE };

    // Extract crumble blocks, wiring gate/bridge nodes & pre-index SOURCE/CAPACITOR cells once
    this.wireSourceCells = [];
    this.capacitorCells = [];
    this.cryoPistons = [];
    this.cryoPistonSolidSet.clear();
    this.teslaSurf = null;
    this.teslaExitCd = 0;
    this.chronoAnchor = null;
    this.kineticWave = null;
    this.laserGrindSfxCd = 0;
    this.cryoPistonSfxCd = 0;
    const totalCells = this.level.cols * this.level.rows;
    if (this.wireQueueBuf.length !== totalCells) {
      this.wireQueueBuf = new Int32Array(totalCells);
    }
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        const t = this.tiles[r][c];
        const w = this.wires[r][c];
        const idx = r * this.level.cols + c;
        if (t === TileType.FALL) {
          this.crumbles.push({ col: c, row: r, state: 'solid', timer: 0, offsetY: 0 });
        } else if (t === TileType.GLASS) {
          this.glassBlocks.push({ col: c, row: r, state: 'solid', timer: 0 });
        } else if (t === TileType.CRYO_PISTON) {
          const rot = ((this.rotations[r]?.[c] ?? 0) & 3) as Rotation;
          this.cryoPistons.push({ col: c, row: r, rot, maxCells: 3, extProg: 0 });
        } else if (t === TileType.BEAT_A || t === TileType.BEAT_B) {
          this.hasBeatBlocks = true;
        } else if (t === TileType.E_GATE) {
          this.gateOpenMap.set(idx, 0);
        } else if (t === TileType.BRIDGE) {
          this.bridgeChargeMap.set(idx, 0);
        }
        if (w === WireType.SOURCE) {
          this.wireSourceCells.push({ col: c, row: r });
        } else if (w === WireType.CAPACITOR) {
          this.capacitorCells.push({ col: c, row: r, idx });
        }
      }
    }

    // Hydrate placed entities
    let blinkerSeq = 0;
    for (const e of this.level.entities) {
      const cx = (e.col + 0.5) * TILE_SIZE;
      const cy = (e.row + 0.5) * TILE_SIZE;
      const floorY = (e.row + 1) * TILE_SIZE;

      switch (e.kind) {
        case 'spawn':
          this.spawnPoint = { x: cx, y: floorY - 24 };
          break;
        case 'exit':
          this.hasExit = true;
          this.exitPoint = { x: cx, y: floorY };
          break;
        case 'checkpoint': {
          const isActivated =
            this.activatedCheckpointIds.has(e.id) ||
            Array.from(this.activatedCheckpointIds).some(
              (aid) => e.id.endsWith(`__${aid}`) || aid.endsWith(`__${e.id}`)
            );
          this.checkpoints.push({ id: e.id, x: cx, y: floorY, active: isActivated });
          this.checkpointDeployMap.set(e.id, isActivated ? 1 : 0);
          break;
        }
        case 'room_door':
          this.roomDoors.push({
            id: e.id,
            col: e.col,
            row: e.row,
            x: cx,
            y: cy,
            rotation: ((e.rotation ?? 1) & 3) as Rotation,
            targetRoomId: e.targetRoomId,
            targetDoorId: e.targetDoorId,
            doorLabel: e.doorLabel,
          });
          break;
        case 'ability_pickup': {
          const abilityKey = e.abilityKey ?? 'dash';
          const alreadyOwned = this.worldMode && Boolean(this.level.abilities[abilityKey]);
          this.abilityPickups.push({
            id: e.id,
            abilityKey,
            x: cx,
            y: cy,
            collected: this.collectedEntityIds.has(e.id) || alreadyOwned,
            phase: (e.col + e.row) * 0.8,
          });
          break;
        }
        case 'story_trigger':
          this.storyTriggers.push({
            id: e.id,
            col: e.col,
            row: e.row,
            x: cx,
            y: cy,
            cutsceneId: e.cutsceneId,
            triggered: Boolean(e.cutsceneId && this.playedCutsceneIds.has(e.cutsceneId)),
          });
          break;
        case 'plate':
          this.plates.push({
            id: e.id,
            col: e.col,
            row: e.row,
            rotation: ((e.rotation ?? 0) & 3) as Rotation,
            pressed: false,
            latchedByCrate: false,
          });
          this.plateDepressMap.set(e.id, 0);
          break;
        case 'crate':
        case 'float_crate':
          this.crates.push({
            id: e.id,
            floating: e.kind === 'float_crate',
            startX: cx,
            startY: cy,
            x: cx,
            y: cy,
            w: 44,
            h: 44,
            vx: 0,
            vy: 0,
            dockedPlateId: null,
            bobPhase: (e.col + e.row) * 0.7,
            portalCd: 0,
          });
          break;
        case 'plat_h': {
          const distTiles = clamp(Number(e.moveDist ?? 1.3), 0.2, 12);
          const spd = clamp(Number(e.moveSpeed ?? 1.15), 0.1, 6);
          this.platforms.push({
            id: e.id,
            axis: 'h',
            x: cx,
            y: cy + 16,
            prevX: cx,
            prevY: cy + 16,
            w: 128,
            h: 18,
            baseX: cx,
            baseY: cy + 16,
            ampX: distTiles * TILE_SIZE,
            ampY: 0,
            speed: spd,
            phase: e.col * 0.4,
          });
          break;
        }
        case 'plat_v': {
          const distTiles = clamp(Number(e.moveDist ?? 1.85), 0.2, 12);
          const spd = clamp(Number(e.moveSpeed ?? 1.05), 0.1, 6);
          this.platforms.push({
            id: e.id,
            axis: 'v',
            x: cx,
            y: cy,
            prevX: cx,
            prevY: cy,
            w: 118,
            h: 18,
            baseX: cx,
            baseY: cy,
            ampX: 0,
            ampY: distTiles * TILE_SIZE,
            speed: spd,
            phase: 1.2 + e.row * 0.4,
          });
          break;
        }
        case 'plat_arc': {
          const rot = ((e.rotation ?? 0) & 3) as Rotation;
          const centerAngle = rot === 0 ? Math.PI * 0.5 : rot === 1 ? Math.PI : rot === 2 ? -Math.PI * 0.5 : 0;
          const radiusPx = clamp(Number(e.arcRadius ?? 2.2), 0.4, 10) * TILE_SIZE;
          const deg = clamp(Number(e.arcDeg ?? 150), 15, 360);
          const spd = clamp(Number(e.moveSpeed ?? 1.2), 0.1, 6);
          const fullCircle = deg >= 359.5;
          const halfRad = (deg * Math.PI) / 360;
          const sx = cx + Math.cos(centerAngle) * radiusPx;
          const sy = cy + Math.sin(centerAngle) * radiusPx;
          this.platforms.push({
            id: e.id,
            axis: 'arc',
            x: sx,
            y: sy,
            prevX: sx,
            prevY: sy,
            w: 118,
            h: 18,
            baseX: cx,
            baseY: cy,
            ampX: 0,
            ampY: 0,
            speed: spd,
            phase: 0,
            arcRadiusPx: radiusPx,
            arcHalfRad: halfRad,
            arcCenterAngle: centerAngle,
            arcFullCircle: fullCircle,
          });
          break;
        }
        case 'zip_track': {
          const rot = ((e.rotation ?? 0) & 3) as Rotation;
          const distPx = clamp(Number(e.moveDist ?? 5), 1, 12) * TILE_SIZE;
          const dx = rot === 0 ? distPx : rot === 2 ? -distPx : 0;
          const dy = rot === 1 ? distPx : rot === 3 ? -distPx : 0;
          this.zipTracks.push({
            id: e.id,
            startX: cx,
            startY: cy,
            endX: cx + dx,
            endY: cy + dy,
            x: cx,
            y: cy,
            prevX: cx,
            prevY: cy,
            w: 64,
            h: 48,
            rotation: rot,
            state: 'idle',
            progress: 0,
            pauseTimer: 0,
          });
          break;
        }
        case 'dash_crystal':
          this.dashCrystals.push({
            id: e.id,
            x: cx,
            y: cy,
            active: true,
            respawnTimer: 0,
            phase: (e.col + e.row) * 0.65,
          });
          break;
        case 'grapple_node':
          this.grappleNodes.push({
            id: e.id,
            x: cx,
            y: cy,
            activeFlash: 0,
            phase: e.col * 0.7 + e.row * 0.5,
          });
          break;
        case 'shard':
        case 'mega_shard':
        case 'key':
          this.collectibles.push({
            id: e.id,
            kind: e.kind,
            x: cx,
            y: cy,
            originX: cx,
            originY: cy,
            collected: this.collectedEntityIds.has(e.id),
            phase: (e.col + e.row) * 0.9,
            carriedByEnemyId: null,
            deliveringToPlayer: false,
          });
          break;
        case 'sentinel': {
          const rot = ((e.rotation ?? 0) & 3) as Rotation;
          const dir: 1 | -1 = rot % 2 === 1 ? -1 : 1;
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'sentinel',
            x: cx,
            y: floorY - 18,
            vx: 95 * dir,
            facing: dir,
            baseX: cx,
            baseY: floorY - 18,
            floorY,
            radius: 18,
            rotation: rot,
          }));
          break;
        }
        case 'drone':
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'drone',
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 18,
            timer: e.col * 0.6,
            fireCooldown: 1.6,
          }));
          break;
        case 'turret': {
          const rot = ((e.rotation ?? 0) & 3) as Rotation;
          const tx = rot === 1 ? e.col * TILE_SIZE + 22 : rot === 3 ? (e.col + 1) * TILE_SIZE - 22 : cx;
          const ty = rot === 0 ? e.row * TILE_SIZE + 22 : rot === 2 ? (e.row + 1) * TILE_SIZE - 22 : cy;
          const baseAim =
            rot === 0 ? Math.PI * 0.5 : rot === 1 ? 0 : rot === 2 ? -Math.PI * 0.5 : Math.PI;
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'turret',
            hp: 2,
            maxHp: 2,
            x: tx,
            y: ty,
            baseX: tx,
            baseY: ty,
            floorY,
            radius: 20,
            state: 'cooldown',
            timer: 1.5,
            aimAngle: baseAim,
            rotation: rot,
          }));
          break;
        }
        case 'jumper':
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'jumper',
            x: cx,
            y: floorY - 22,
            baseX: cx,
            baseY: floorY - 22,
            floorY,
            radius: 19,
            state: 'active',
            timer: 0.9,
          }));
          break;
        case 'shield': {
          const rot = ((e.rotation ?? 0) & 3) as Rotation;
          const dir: 1 | -1 = rot % 2 === 1 ? 1 : -1;
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'shield',
            x: cx,
            y: floorY - 27,
            vx: 48,
            baseX: cx,
            baseY: floorY - 27,
            floorY,
            radius: 22,
            facing: dir,
            state: 'active',
            aegisPower: 1,
            rotation: rot,
          }));
          break;
        }
        case 'blinker': {
          const anchors = this.computeSafeBlinkerAnchors(e.col, e.row);
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'blinker',
            x: anchors[0].x,
            y: anchors[0].y,
            baseX: anchors[0].x,
            baseY: anchors[0].y,
            floorY,
            radius: 19,
            state: 'active',
            timer: 1.4 + (blinkerSeq++ % 3) * 0.45,
            anchors,
            anchorIdx: 0,
            nextAnchorIdx: anchors.length > 1 ? 1 : 0,
          }));
          break;
        }
        case 'shooter': {
          const rot = ((e.rotation ?? 0) & 3) as Rotation;
          const dir: 1 | -1 = rot % 2 === 1 ? -1 : 1;
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'shooter',
            hp: 2,
            maxHp: 2,
            x: cx,
            y: floorY - 30,
            baseX: cx,
            baseY: floorY - 30,
            floorY,
            radius: 22,
            facing: dir,
            state: 'idle',
            rotation: rot,
          }));
          break;
        }
        case 'parasite':
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'parasite',
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 22,
          }));
          break;
        case 'alarm':
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'alarm',
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 21,
            state: 'active',
            aimAngle: Math.PI * 0.5,
            timer: e.col * 0.5,
          }));
          break;
        case 'magnet':
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'magnet',
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 23,
            state: 'active',
            timer: 1.15,
          }));
          break;
        case 'manta': {
          // Scan horizontal basin/air corridor so H-12 patrols smoothly inside its basin
          let minC = e.col;
          let maxC = e.col;
          const homeTile = this.tiles[e.row]?.[e.col];
          const isWaterHome = homeTile === TileType.WATER;
          while (minC > 1 && (isWaterHome ? this.tiles[e.row][minC - 1] === TileType.WATER : !this.isTileSolid(minC - 1, e.row, false))) {
            minC--;
          }
          while (maxC < this.level.cols - 2 && (isWaterHome ? this.tiles[e.row][maxC + 1] === TileType.WATER : !this.isTileSolid(maxC + 1, e.row, false))) {
            maxC++;
          }
          const homeMinX = (minC + 0.55) * TILE_SIZE;
          const homeMaxX = Math.max(homeMinX + 48, (maxC + 0.45) * TILE_SIZE);
          const waterSurfaceY = e.row * TILE_SIZE + 10;
          const spine: Array<{ x: number; y: number }> = [];
          for (let i = 0; i < 10; i++) spine.push({ x: cx - i * 4.5, y: cy });
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'manta',
            x: cx,
            y: cy,
            vx: 105,
            facing: 1,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 21,
            state: 'swim',
            timer: 0.9,
            spine,
            homeMinX,
            homeMaxX,
            waterSurfaceY,
          }));
          break;
        }
        case 'cutter': {
          const rot = ((e.rotation ?? 0) & 3) as Rotation;
          const surface: 1 | -1 = rot === 2 || rot === 3 ? -1 : 1;
          const dir: 1 | -1 = rot === 1 || rot === 3 ? -1 : 1;
          const cySurf = surface === 1 ? floorY - 24 : e.row * TILE_SIZE + 24;
          let minC = e.col;
          let maxC = e.col;
          while (minC > 1 && !this.isTileSolid(minC - 1, e.row, false)) minC--;
          while (maxC < this.level.cols - 2 && !this.isTileSolid(maxC + 1, e.row, false)) maxC++;
          const homeMinX = Math.max(cx - 210, (minC + 0.55) * TILE_SIZE);
          const homeMaxX = Math.min(cx + 210, (maxC + 0.45) * TILE_SIZE);
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'cutter',
            x: cx,
            y: cySurf,
            vx: dir * 110,
            facing: dir,
            baseX: cx,
            baseY: cySurf,
            floorY,
            radius: 22,
            state: 'active',
            timer: 1.0,
            rotation: rot,
            surface,
            bladeSpeed: 4.5,
            homeMinX,
            homeMaxX: Math.max(homeMinX + 48, homeMaxX),
          }));
          break;
        }
        case 'lens': {
          const mirrors = [
            { x: cx - 72, y: cy - 28, tx: cx - 72, ty: cy - 28, rot: 0.4, glow: 0.4, locked: false },
            { x: cx + 72, y: cy + 28, tx: cx + 72, ty: cy + 28, rot: -0.4, glow: 0.4, locked: false },
          ];
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'lens',
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 22,
            state: 'active',
            timer: 1.2,
            mirrors,
            patternIndex: 0,
          }));
          break;
        }
        case 'coil': {
          const coilSegs: Array<{ x: number; y: number; ang: number }> = [];
          for (let i = 0; i < 5; i++) {
            coilSegs.push({ x: cx - i * 21, y: cy, ang: 0 });
          }
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'coil',
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 20,
            state: 'active',
            timer: 1.35,
            coilSegs,
          }));
          break;
        }
        case 'tether': {
          const halfSpan = 62;
          const tetherNodes: TetherNodeState[] = [
            { x: cx, y: cy - halfSpan, tx: cx, ty: cy - halfSpan, vx: 0, vy: 0, mirror: 1, ang: 0, open: 0, openVel: 0, recoil: 0 },
            { x: cx, y: cy + halfSpan, tx: cx, ty: cy + halfSpan, vx: 0, vy: 0, mirror: -1, ang: 0, open: 0, openVel: 0, recoil: 0 },
          ];
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'tether',
            hp: 3,
            maxHp: 3,
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 26,
            state: 'sweep',
            timer: 1.5,
            tetherNodes,
            tetherCordActive: true,
          }));
          break;
        }
        case 'lattice': {
          const rad = 64;
          const offsets: Array<[number, number]> = [
            [0, -rad],
            [rad, 0],
            [0, rad],
            [-rad, 0],
          ];
          const latticeShards: LatticeShardState[] = offsets.map(([ox, oy], idx) => ({
            x: cx + ox,
            y: cy + oy,
            vx: 0,
            vy: 0,
            tx: cx + ox,
            ty: cy + oy,
            ang: idx * Math.PI * 0.5,
            finOffset: 0,
            finVel: 0,
            alive: true,
            hitFlash: 0,
            trail: [],
          }));
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'lattice',
            hp: 4,
            maxHp: 4,
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 20,
            state: 'active',
            timer: 1.7,
            latticeShards,
            latticeRelayIdx: 1,
            latticeRelayTimer: 1.45,
            latticeFormation: 'DIAMOND',
            latticePhase: 'orbit',
            latticeTethers: [
              { a: 0, b: 2, lethal: false },
              { a: 2, b: 3, lethal: false },
              { a: 3, b: 0, lethal: false },
            ],
          }));
          break;
        }
        case 'horizon': {
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'horizon',
            hp: 3,
            maxHp: 3,
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY,
            radius: 26,
            state: 'active',
            timer: 1.35,
            horizonFieldR: 122,
            horizonGateAngle: -Math.PI * 0.78,
            horizonGateHalfSpan: 0.33,
            horizonGateDir: 1,
            horizonTargetX: cx,
            horizonTargetY: cy,
          }));
          break;
        }
        case 'pendulum': {
          // Raycast UP to snap Pivot Sled cleanly onto real ceiling above
          let ceilRow = e.row - 1;
          for (let r = e.row - 1; r >= 0; r--) {
            if (this.tiles[r]?.[e.col] === TileType.SOLID) {
              ceilRow = r;
              break;
            }
          }
          const ceilY =
            this.tiles[ceilRow]?.[e.col] === TileType.SOLID
              ? (ceilRow + 1) * TILE_SIZE
              : e.row * TILE_SIZE;
          const pivotY = ceilY + 8;

          // Scan horizontal ceiling rail span (bounded by walls or ceiling gaps)
          const belowRow = Math.min(this.level.rows - 1, Math.floor(ceilY / TILE_SIZE));
          let minC = e.col;
          let maxC = e.col;
          if (this.tiles[ceilRow]?.[e.col] === TileType.SOLID) {
            while (
              minC > 1 &&
              this.tiles[ceilRow]?.[minC - 1] === TileType.SOLID &&
              this.tiles[belowRow]?.[minC - 1] !== TileType.SOLID
            ) {
              minC--;
            }
            while (
              maxC < this.level.cols - 2 &&
              this.tiles[ceilRow]?.[maxC + 1] === TileType.SOLID &&
              this.tiles[belowRow]?.[maxC + 1] !== TileType.SOLID
            ) {
              maxC++;
            }
          }
          const railMinX = Math.min(cx - 88, minC * TILE_SIZE + 12);
          const railMaxX = Math.max(cx + 88, (maxC + 1) * TILE_SIZE - 12);

          // Probe floor clearance below pivot for adaptive starting arm length
          let localFloorY = (this.level.rows - 1) * TILE_SIZE;
          for (let r = belowRow; r < this.level.rows; r++) {
            const t = this.tiles[r]?.[e.col];
            if (t === TileType.SOLID || t === TileType.ONEWAY || t === TileType.ICE || t === TileType.STICKY) {
              localFloorY = r * TILE_SIZE;
              break;
            }
          }
          const initArm = clamp(localFloorY - pivotY - 24, 80, 340);

          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'pendulum',
            hp: 4,
            maxHp: 4,
            x: cx,
            y: pivotY,
            baseX: cx,
            baseY: pivotY,
            floorY: localFloorY,
            radius: 26,
            state: 'oscillate',
            timer: 0,
            pendCeilY: ceilY,
            pendPivotY: pivotY,
            pendRailMinX: railMinX,
            pendRailMaxX: railMaxX,
            pendBaseArmLen: initArm,
            pendTargetArmLen: initArm,
            pendTheta: 0.48,
            pendAttackCd: 1.05,
          }));
          break;
        }
        case 'glaive': {
          const rot = (e.rotation ?? 0) as Rotation;
          const surf: 1 | -1 = rot === 2 ? -1 : 1;
          let surfY = surf > 0 ? floorY : e.row * TILE_SIZE;
          if (surf < 0) {
            for (let r = e.row; r >= 0; r--) {
              if (this.tiles[r]?.[e.col] === TileType.SOLID) {
                surfY = (r + 1) * TILE_SIZE;
                break;
              }
            }
          }
          // Scan continuous solid surface bounds
          const surfRow = surf > 0 ? Math.floor(surfY / TILE_SIZE) : Math.max(0, Math.floor(surfY / TILE_SIZE) - 1);
          const airRow = surf > 0 ? Math.max(0, surfRow - 1) : Math.min(this.level.rows - 1, surfRow + 1);
          let minC = e.col;
          let maxC = e.col;
          while (
            minC > 1 &&
            this.tiles[surfRow]?.[minC - 1] === TileType.SOLID &&
            this.tiles[airRow]?.[minC - 1] !== TileType.SOLID
          ) {
            minC--;
          }
          while (
            maxC < this.level.cols - 2 &&
            this.tiles[surfRow]?.[maxC + 1] === TileType.SOLID &&
            this.tiles[airRow]?.[maxC + 1] !== TileType.SOLID
          ) {
            maxC++;
          }
          const spawnY = surf > 0 ? surfY - 20 : surfY + 20;
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'glaive',
            hp: 4,
            maxHp: 4,
            x: cx,
            y: spawnY,
            baseX: cx,
            baseY: spawnY,
            floorY: surfY,
            radius: 22,
            facing: -1,
            rotation: rot,
            surface: surf,
            homeMinX: minC * TILE_SIZE + 28,
            homeMaxX: (maxC + 1) * TILE_SIZE - 28,
            state: 'ready',
            timer: 0.9,
            glaiveArmed: true,
          }));
          break;
        }
        case 'dredge': {
          const rot = (e.rotation ?? 0) as Rotation;
          const surf: 1 | -1 = rot === 2 ? -1 : 1;
          let surfY = surf > 0 ? floorY : e.row * TILE_SIZE;
          if (surf < 0) {
            for (let r = e.row; r >= 0; r--) {
              if (this.tiles[r]?.[e.col] === TileType.SOLID) {
                surfY = (r + 1) * TILE_SIZE;
                break;
              }
            }
          }
          // Find opposite solid ceiling/floor for ballistic floor <-> ceiling breaches
          let oppSurfY: number | null = null;
          if (surf > 0) {
            for (let r = e.row - 1; r >= 0; r--) {
              if (this.tiles[r]?.[e.col] === TileType.SOLID) {
                oppSurfY = (r + 1) * TILE_SIZE;
                break;
              }
            }
          } else {
            for (let r = e.row + 1; r < this.level.rows; r++) {
              if (this.tiles[r]?.[e.col] === TileType.SOLID) {
                oppSurfY = r * TILE_SIZE;
                break;
              }
            }
          }
          const surfRow = surf > 0 ? Math.floor(surfY / TILE_SIZE) : Math.max(0, Math.floor(surfY / TILE_SIZE) - 1);
          const airRow = surf > 0 ? Math.max(0, surfRow - 1) : Math.min(this.level.rows - 1, surfRow + 1);
          let minC = e.col;
          let maxC = e.col;
          while (
            minC > 1 &&
            this.tiles[surfRow]?.[minC - 1] === TileType.SOLID &&
            this.tiles[airRow]?.[minC - 1] !== TileType.SOLID
          ) {
            minC--;
          }
          while (
            maxC < this.level.cols - 2 &&
            this.tiles[surfRow]?.[maxC + 1] === TileType.SOLID &&
            this.tiles[airRow]?.[maxC + 1] !== TileType.SOLID
          ) {
            maxC++;
          }
          const subY = surfY + surf * 8;
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'dredge',
            hp: 4,
            maxHp: 4,
            x: cx,
            y: subY,
            baseX: cx,
            baseY: subY,
            floorY: surfY,
            radius: 26,
            vx: -200,
            facing: -1,
            rotation: rot,
            surface: surf,
            homeMinX: Math.min(cx - 48, minC * TILE_SIZE + 34),
            homeMaxX: Math.max(cx + 48, (maxC + 1) * TILE_SIZE - 34),
            state: 'swim',
            timer: 1.25,
            dredgeAngle: Math.PI,
            dredgeFlipY: surf > 0 ? -1 : 1,
            dredgeSurfaceY: surfY,
            dredgeOppSurfaceY: oppSurfY,
            dredgeTelegraphX: cx,
            dredgeMineTimer: 1.8,
          }));
          break;
        }
        case 'boss': {
          // Find arena floor beneath Ω-01 Sentinel Prime
          let arenaFloorY = (this.level.rows - 2) * TILE_SIZE;
          for (let r = e.row; r < this.level.rows; r++) {
            if (this.tiles[r][e.col] === TileType.SOLID) {
              arenaFloorY = r * TILE_SIZE;
              break;
            }
          }
          this.enemies.push(this.makeEnemy({
            id: e.id,
            kind: 'boss',
            hp: 6,
            maxHp: 6,
            x: cx,
            y: cy,
            baseX: cx,
            baseY: cy,
            floorY: arenaFloorY,
            radius: 48,
            state: 'active',
            timer: 1.75,
            beamAngle: Math.PI * 0.5,
            beamSweepDir: 1,
          }));
          break;
        }
      }
    }

    if (worldOpts?.roomDelta?.defeatedBoss) {
      this.enemies = this.enemies.filter((en) => en.kind !== 'boss');
    }

    if (worldOpts?.entryEdge && worldOpts.entryGlobalX !== undefined && worldOpts.entryGlobalY !== undefined) {
      const localX = worldOpts.entryGlobalX - this.worldCol * TILE_SIZE;
      const localY = worldOpts.entryGlobalY - this.worldRow * TILE_SIZE;
      let spawnX = clamp(localX, -14, this.level.cols * TILE_SIZE + 14);
      let spawnY = clamp(localY, -14, this.level.rows * TILE_SIZE + 14);

      // Safety nudge out of solid step ONLY if the exact landing cell inside the neighbor is solid
      const checkCol = clamp(Math.floor(spawnX / TILE_SIZE), 0, this.level.cols - 1);
      const checkRow = clamp(Math.floor(spawnY / TILE_SIZE), 0, this.level.rows - 1);
      if (this.isTileSolid(checkCol, checkRow, false)) {
        for (let d = 1; d <= 3; d++) {
          if (checkRow - d >= 1 && !this.isTileSolid(checkCol, checkRow - d, false)) {
            spawnY = (checkRow - d + 0.5) * TILE_SIZE;
            break;
          }
          if (checkRow + d < this.level.rows - 1 && !this.isTileSolid(checkCol, checkRow + d, false)) {
            spawnY = (checkRow + d + 0.5) * TILE_SIZE;
            break;
          }
        }
      }

      this.spawnPoint = { x: spawnX, y: spawnY };
      this.entryEdgeSuppress = worldOpts.entryEdge;
      this.doorTransitionCd = 0.08;
    }

    this.player = this.createInitialPlayer();
    this.keysHeld = worldOpts?.carryOver?.keysHeld ?? 0;
    this.laserActive = true;
    this.anyPlateActive = false;
    this.outcome = 'none';
    this.defeatBeatTimer = 0;
    this.hitstop = 0;
    this.trauma = 0;
    if (worldOpts?.carryOver) {
      const co = worldOpts.carryOver;
      if (co.maxHp !== undefined) this.player.maxHp = co.maxHp;
      if (co.hp !== undefined) this.player.hp = Math.max(1, Math.min(this.player.maxHp, co.hp));
      if (co.vx !== undefined) this.player.vx = co.vx;
      if (co.vy !== undefined) this.player.vy = co.vy;
      if (co.gravDir !== undefined) {
        this.player.gravDir = co.gravDir;
        this.player.visualFlip = co.visualFlip ?? co.gravDir;
      }
      if (co.tiltAngle !== undefined) this.player.tiltAngle = co.tiltAngle;
      if (co.facing !== undefined) this.player.facing = co.facing;
      if (co.score !== undefined) this.score = co.score;
      if (co.elapsedTime !== undefined) this.elapsedTime = co.elapsedTime;
      this.player.invuln = 0.12;
    } else if (fullReset) {
      this.score = 0;
      this.deaths = 0;
      this.elapsedTime = 0;
    }

    if (worldOpts?.continuousWorld?.saveSpawnPx) {
      this.spawnPoint = { ...worldOpts.continuousWorld.saveSpawnPx };
      this.player.x = this.spawnPoint.x;
      this.player.y = this.spawnPoint.y;
      this.player.prevX = this.spawnPoint.x;
      this.player.prevY = this.spawnPoint.y;
    }
    if (fullReset) {
      const actCps = this.checkpoints.filter((cp) => cp.active);
      if (actCps.length > 0) {
        const chosen = actCps[actCps.length - 1];
        this.lastCheckpointAnchor = { x: chosen.x, y: chosen.y - 25 };
      } else {
        this.lastCheckpointAnchor = null;
      }
    }
    this.safeRespawnPoint = { x: this.player.x, y: this.player.y, gravDir: this.player.gravDir };
    if (isSeamlessEntry && prevAntenna && prevAntenna.length === 4) {
      this.player.antenna = prevAntenna.map((node) => ({
        x: node.x + dxOff,
        y: node.y + dyOff,
        ox: node.ox + dxOff,
        oy: node.oy + dyOff,
      }));
    } else {
      this.resetAntenna();
    }
    this.recomputeWiring();
    this.autoTileDirty = true;
    this.audio?.setZone(this.level.zone);
    if (
      isSeamlessEntry &&
      worldOpts?.entryCameraGlobalX !== undefined &&
      worldOpts?.entryCameraGlobalY !== undefined
    ) {
      this.camera.x = worldOpts.entryCameraGlobalX - this.worldCol * TILE_SIZE;
      this.camera.y = worldOpts.entryCameraGlobalY - this.worldRow * TILE_SIZE;
    } else {
      this.snapCamera();
    }
  }

  public getZoneAtCell(c: number, r: number): ZoneId {
    if (this.roomIndexGrid && c >= 0 && c < this.level.cols && r >= 0 && r < this.level.rows) {
      const rIdx = this.roomIndexGrid[r * this.level.cols + c];
      if (rIdx >= 0 && rIdx < this.continuousRegions.length) {
        return this.continuousRegions[rIdx].zone;
      }
    }
    return this.level.zone;
  }

  public getRegionAtPixel(x: number, y: number): ContinuousRoomRegion | null {
    if (this.continuousRegions.length === 0) return null;
    const c = clamp(Math.floor(x / TILE_SIZE), 0, this.level.cols - 1);
    const r = clamp(Math.floor(y / TILE_SIZE), 0, this.level.rows - 1);
    if (this.roomIndexGrid) {
      const idx = this.roomIndexGrid[r * this.level.cols + c];
      if (idx >= 0 && idx < this.continuousRegions.length) return this.continuousRegions[idx];
    }
    for (const reg of this.continuousRegions) {
      if (c >= reg.localCol0 && c < reg.localCol0 + reg.cols && r >= reg.localRow0 && r < reg.localRow0 + reg.rows) {
        return reg;
      }
    }
    return null;
  }

  /** Exports per-room persistent deltas across the entire compiled continuous open world. */
  public exportContinuousWorldDeltas(prevDeltas: Record<string, RoomDeltaState> = {}): Record<string, RoomDeltaState> {
    if (this.continuousRegions.length === 0) {
      return { ...prevDeltas, [this.level.id]: this.exportRoomDelta() };
    }
    const out: Record<string, RoomDeltaState> = {};
    for (const reg of this.continuousRegions) {
      const prev = prevDeltas[reg.id];
      out[reg.id] = {
        brokenCrackCells: prev ? [...prev.brokenCrackCells] : [],
        unlockedKeyDoorCells: prev ? [...prev.unlockedKeyDoorCells] : [],
        activeSwitchCells: prev ? [...prev.activeSwitchCells] : [],
        switchBlockOn: this.switchBlockOn,
        collectedEntityIds: prev ? [...prev.collectedEntityIds] : [],
        ...(prev?.defeatedBoss ? { defeatedBoss: true } : {}),
      };
    }

    const pushUnique = (arr: number[], val: number): void => {
      if (!arr.includes(val)) arr.push(val);
    };

    const toRoomLocal = (globalIdx: number): { roomId: string; localIdx: number } | null => {
      const gx = globalIdx % this.level.cols;
      const gy = (globalIdx - gx) / this.level.cols;
      const rIdx = this.roomIndexGrid?.[globalIdx] ?? -1;
      if (rIdx < 0 || rIdx >= this.continuousRegions.length) return null;
      const reg = this.continuousRegions[rIdx];
      const lc = gx - reg.localCol0;
      const lr = gy - reg.localRow0;
      return { roomId: reg.id, localIdx: lr * reg.cols + lc };
    };

    for (const idx of this.brokenCrackCells) {
      const m = toRoomLocal(idx);
      if (m && out[m.roomId]) pushUnique(out[m.roomId].brokenCrackCells, m.localIdx);
    }
    for (const idx of this.unlockedKeyDoors) {
      const m = toRoomLocal(idx);
      if (m && out[m.roomId]) pushUnique(out[m.roomId].unlockedKeyDoorCells, m.localIdx);
    }
    for (const idx of this.activeSwitches) {
      const m = toRoomLocal(idx);
      if (m && out[m.roomId]) pushUnique(out[m.roomId].activeSwitchCells, m.localIdx);
    }
    for (const eid of this.collectedEntityIds) {
      const originRoom = this.entityOriginRoom[eid] ?? this.currentRegionId;
      if (originRoom && out[originRoom]) {
        const cleanId = eid.startsWith(`${originRoom}__`) ? eid.slice(originRoom.length + 2) : eid;
        if (!out[originRoom].collectedEntityIds.includes(cleanId)) {
          out[originRoom].collectedEntityIds.push(cleanId);
        }
      }
    }
    for (const en of this.enemies) {
      if (en.kind === 'boss' && !en.alive) {
        const originRoom = this.entityOriginRoom[en.id];
        if (originRoom && out[originRoom]) out[originRoom].defeatedBoss = true;
      }
    }
    return out;
  }

  /** Captures persistent world state changes made inside this room (broken CRACK walls, doors, items, switches). */
  public exportRoomDelta(): RoomDeltaState {
    const hasBossPlaced = this.level.entities.some((e) => e.kind === 'boss');
    const bossStillAlive = this.enemies.some((e) => e.kind === 'boss' && e.alive);
    return {
      brokenCrackCells: Array.from(this.brokenCrackCells),
      unlockedKeyDoorCells: Array.from(this.unlockedKeyDoors),
      activeSwitchCells: Array.from(this.activeSwitches),
      switchBlockOn: this.switchBlockOn,
      collectedEntityIds: Array.from(this.collectedEntityIds),
      ...(hasBossPlaced && !bossStillAlive ? { defeatedBoss: true } : {}),
    };
  }

  public setCutsceneMode(
    active: boolean,
    focusOrOpts?:
      | {
          col?: number;
          row?: number;
          zoom?: number;
          actorCmd?: {
            action: 'walk' | 'run' | 'dash' | 'flip_gravity' | 'pose';
            targetCol?: number;
            facing?: 1 | -1;
            durationSec: number;
          } | null;
        }
      | null
  ): void {
    this.cutsceneActive = active;
    if (!active) {
      this.cutsceneCameraTarget = null;
      this.cutsceneTargetZoom = 1;
      this.cutsceneActorCmd = null;
      return;
    }
    this.player.vx = 0;
    this.player.dashTimer = 0;
    this.audio?.setThrusterHum(false);
    if (focusOrOpts?.zoom !== undefined) {
      this.cutsceneTargetZoom = clamp(focusOrOpts.zoom, 0.65, 2.0);
    }
    if (focusOrOpts?.actorCmd) {
      const cmd = focusOrOpts.actorCmd;
      this.cutsceneActorCmd = {
        action: cmd.action,
        targetX: cmd.targetCol !== undefined ? (cmd.targetCol + 0.5) * TILE_SIZE : undefined,
        facing: cmd.facing,
        remaining: Math.max(0.05, cmd.durationSec),
      };
      if (cmd.facing) this.player.facing = cmd.facing;
      if (cmd.action === 'flip_gravity') {
        this.player.gravDir = (this.player.gravDir === 1 ? -1 : 1) as GravityDir;
        this.audio?.flip(this.player.gravDir < 0);
        this.spawnParticles(this.player.x, this.player.y, 14, ZONES[this.level.zone].accent, 140, 0.4, 3, 20);
      } else if (cmd.action === 'dash') {
        this.player.dashTimer = 0.22;
        this.player.dashDirX = cmd.facing ?? this.player.facing;
        this.player.dashDirY = 0;
        this.audio?.dash();
      }
    } else if (focusOrOpts !== undefined) {
      this.cutsceneActorCmd = null;
    }
    if (focusOrOpts && focusOrOpts.col !== undefined && focusOrOpts.row !== undefined) {
      const worldW = this.level.cols * TILE_SIZE;
      const worldH = this.level.rows * TILE_SIZE;
      const z = this.cutsceneTargetZoom || 1;
      this.cutsceneCameraTarget = {
        x: clamp((focusOrOpts.col + 0.5) * TILE_SIZE - this.camera.w * 0.5, -this.camera.w * 0.15, Math.max(0, worldW - this.camera.w / z + this.camera.w * 0.15)),
        y: clamp((focusOrOpts.row + 0.5) * TILE_SIZE - this.camera.h * 0.5, -this.camera.h * 0.15, Math.max(0, worldH - this.camera.h / z + this.camera.h * 0.15)),
      };
    } else if (focusOrOpts === null) {
      this.cutsceneCameraTarget = null;
    }
  }

  private computeSafeBlinkerAnchors(col: number, row: number): Array<{ x: number; y: number }> {
    const candidates: Array<[number, number]> = [
      [col, row],
      [col + 1, row + 3],
      [col - 1, row + 2],
      [col + 2, row],
      [col - 2, row],
    ];
    const valid: Array<{ x: number; y: number }> = [];
    for (const [c, r] of candidates) {
      if (c >= 1 && c < this.level.cols - 1 && r >= 1 && r < this.level.rows - 1) {
        const t = this.tiles[r][c];
        if (t === TileType.AIR || t === TileType.ANTIGRAV) {
          valid.push({ x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE });
        }
      }
      if (valid.length === 3) break;
    }
    if (valid.length === 0) {
      valid.push({ x: (col + 0.5) * TILE_SIZE, y: (row + 0.5) * TILE_SIZE });
    }
    return valid;
  }

  public resetAntenna(): void {
    this.player.antenna = [];
    for (let i = 0; i < 4; i++) {
      this.player.antenna.push({
        x: this.player.x - i * 5,
        y: this.player.y - 22 - i * 4,
        ox: this.player.x - i * 5,
        oy: this.player.y - 22 - i * 4,
      });
    }
  }

  public snapCamera(): void {
    const worldW = this.level.cols * TILE_SIZE;
    const worldH = this.level.rows * TILE_SIZE;
    let minX = 0;
    let maxX = Math.max(0, worldW - this.camera.w);
    let minY = 0;
    let maxY = Math.max(0, worldH - this.camera.h);
    const reg = this.getRegionAtPixel(this.player.x, this.player.y);
    if (reg) {
      minX = reg.localCol0 * TILE_SIZE;
      maxX = Math.max(minX, (reg.localCol0 + reg.cols) * TILE_SIZE - this.camera.w);
      minY = reg.localRow0 * TILE_SIZE;
      maxY = Math.max(minY, (reg.localRow0 + reg.rows) * TILE_SIZE - this.camera.h);
      this.smoothCamBounds = { minX, maxX, minY, maxY };
    }
    this.cameraFocusX = this.player.x;
    this.cameraFocusY = this.player.y;
    this.cameraLookX = 0;
    this.cameraLookY = 0;
    this.cameraLookHoldTimer = 0;
    this.camera.x = clamp(this.player.x - this.camera.w * 0.5, minX, maxX);
    this.camera.y = clamp(this.player.y - this.camera.h * 0.52, minY, maxY);
  }

  public showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 2.6;
  }

  public spawnParticles(
    x: number,
    y: number,
    count: number,
    color: string,
    speed = 150,
    life = 0.42,
    size = 3.5,
    grav = 140,
    kind: ParticleKind = 'spark',
    drag = 0.98
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const a = Math.random() * Math.PI * 2;
      const s = (0.25 + Math.random() * 0.85) * speed;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.vx = Math.cos(a) * s;
      slot.vy = Math.sin(a) * s;
      slot.life = life;
      slot.maxLife = life;
      slot.color = color;
      slot.size = size * (0.6 + Math.random() * 0.7);
      slot.grav = grav;
      slot.kind = kind;
      slot.drag = drag;
      slot.rot = Math.random() * Math.PI * 2;
      slot.vrot = (Math.random() - 0.5) * 9;
    }
  }

  public spawnDirectionalParticles(
    x: number,
    y: number,
    dirAngle: number,
    spreadRad: number,
    count: number,
    color: string,
    speed = 160,
    life = 0.36,
    size = 3.2,
    grav = 120,
    kind: ParticleKind = 'spark'
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const a = dirAngle + (Math.random() - 0.5) * spreadRad;
      const s = (0.35 + Math.random() * 0.75) * speed;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.vx = Math.cos(a) * s;
      slot.vy = Math.sin(a) * s;
      slot.life = life * (0.75 + Math.random() * 0.45);
      slot.maxLife = slot.life;
      slot.color = color;
      slot.size = size * (0.65 + Math.random() * 0.6);
      slot.grav = grav;
      slot.kind = kind;
      slot.drag = kind === 'smoke' ? 0.92 : 0.97;
      slot.rot = Math.random() * Math.PI * 2;
      slot.vrot = (Math.random() - 0.5) * 8;
    }
  }

  public addFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    if (this.floatingTexts.length > 36) this.floatingTexts.shift();
    this.floatingTexts.push({
      x,
      y,
      vy: -56,
      text,
      color,
      scale,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  public spawnEnemyExplosion(x: number, y: number, primaryCol: string, secondaryCol: string, heavy = false): void {
    const pieces = heavy ? 16 : 7;
    for (let i = 0; i < pieces; i++) {
      const ang = (i / pieces) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = (heavy ? 180 : 120) + Math.random() * (heavy ? 240 : 150);
      if (this.enemyDebris.length > 90) this.enemyDebris.shift();
      this.enemyDebris.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (heavy ? 160 : 110),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        w: (heavy ? 7 : 5) + Math.random() * 6,
        h: (heavy ? 4 : 3) + Math.random() * 4,
        color: i % 3 === 0 ? primaryCol : i % 3 === 1 ? '#8fa3cf' : secondaryCol,
        life: (heavy ? 0.95 : 0.62) + Math.random() * 0.25,
        maxLife: heavy ? 1.15 : 0.85,
      });
    }
    this.spawnParticles(x, y, heavy ? 22 : 10, '#64748b', heavy ? 140 : 95, 0.7, heavy ? 8 : 5.5, -45, 'smoke', 0.92);
    this.spawnParticles(x, y, heavy ? 26 : 12, primaryCol, heavy ? 310 : 220, 0.45, heavy ? 4.2 : 3.2, 60, 'spark', 0.96);
  }

  public addShockwave(x: number, y: number, maxR: number, color: string, speed = 460): void {
    this.shockwaves.push({ x, y, r: 8, maxR, color, speed, alpha: 0.95 });
  }

  private applySquash(sx: number, sy: number): void {
    this.player.sx = sx;
    this.player.sy = sy;
  }

  /* =========================================================================
     ONE-SHOT PLAYER VERBS (EDGE-TRIGGERED)
     ========================================================================= */
  public isHackableKind(kind: EnemyEntity['kind']): boolean {
    return (
      kind === 'drone' ||
      kind === 'shooter' ||
      kind === 'jumper' ||
      kind === 'shield' ||
      kind === 'blinker' ||
      kind === 'sentinel' ||
      kind === 'parasite' ||
      kind === 'manta' ||
      kind === 'dredge' ||
      kind === 'alarm' ||
      kind === 'turret' ||
      kind === 'magnet' ||
      kind === 'lens' ||
      kind === 'glaive' ||
      kind === 'cutter' ||
      kind === 'coil' ||
      kind === 'horizon'
    );
  }

  public canEnemyPushCrates(kind: EnemyEntity['kind']): boolean {
    return (
      kind === 'shield' ||
      kind === 'sentinel' ||
      kind === 'jumper' ||
      kind === 'glaive' ||
      kind === 'cutter' ||
      kind === 'dredge' ||
      kind === 'magnet' ||
      kind === 'horizon' ||
      kind === 'coil' ||
      kind === 'manta'
    );
  }

  public canEnemyCarryTube(kind: EnemyEntity['kind']): boolean {
    return kind !== 'turret' && kind !== 'alarm';
  }

  private getActiveActor(): { x: number; y: number; facing: 1 | -1; enemy: EnemyEntity | null } {
    if (this.hackedEnemyId !== null) {
      const en = this.enemies.find((e) => e.id === this.hackedEnemyId && e.alive) ?? null;
      if (en) {
        return { x: en.x, y: en.y, facing: en.facing >= 0 ? 1 : -1, enemy: en };
      }
    }
    return { x: this.player.x, y: this.player.y, facing: this.player.facing, enemy: null };
  }

  public isEnemyHackable(e: EnemyEntity): boolean {
    if (!e.alive || e.hackStunTimer > 0 || !this.isHackableKind(e.kind)) return false;
    // Cross-ability synergy: Cryo Freeze [E] or Slow Time [Q] exposes all hackable units immediately!
    if (this.player.freezeTimer > 0 || this.player.slowTimer > 0) return true;
    switch (e.kind) {
      case 'shooter':
        return e.shooterCoolingTimer > 0.04;
      case 'blinker':
        return e.vulnTimer > 0.04;
      case 'shield':
        return (
          e.shieldBulwarkTimer > 0 ||
          (this.player.x - e.x) * e.facing < 6 ||
          e.turnDelayTimer > 0.02 ||
          e.hackCyanWindowTimer > 0
        );
      case 'manta':
        return e.state === 'breach' || e.state === 'cooling' || e.hackCyanWindowTimer > 0;
      case 'dredge':
        return (
          e.state === 'breach' ||
          e.state === 'frozen_air' ||
          e.state === 'stun_recover' ||
          e.hackCyanWindowTimer > 0
        );
      case 'alarm':
        return e.state === 'alarm' || e.hackCyanWindowTimer > 0;
      case 'turret':
        return e.state === 'cooldown' || e.hackCyanWindowTimer > 0;
      case 'magnet':
        return e.state === 'repulse' || e.hackCyanWindowTimer > 0;
      case 'lens':
        return e.state === 'overheat' || e.hackCyanWindowTimer > 0;
      case 'cutter':
        return e.state === 'overheat' || e.hackCyanWindowTimer > 0;
      case 'glaive':
        return e.state === 'stun' || e.glaiveBoomerangs.some((b) => b.isCyan) || e.hackCyanWindowTimer > 0;
      case 'coil':
        return e.state === 'anchored' || e.hackCyanWindowTimer > 0;
      case 'horizon':
        return (e.state === 'active' && e.horizonGateLockedTimer <= 0) || e.hackCyanWindowTimer > 0;
      case 'drone':
      case 'sentinel':
      case 'jumper':
      case 'parasite':
        return e.hackCyanWindowTimer > 0;
      default:
        return false;
    }
  }

  public getHackedUnitMeta(kind: EnemyEntity['kind']): { name: string; hint: string } {
    switch (kind) {
      case 'drone':
        return { name: 'DRONE D-02', hint: 'WASD: Fly 360° · [Space/Shift]: Cyan Plasma Shot + Pulse' };
      case 'shooter':
        return { name: 'SHOOTER R-08', hint: 'A/D: Glide · W/S: Aim · [Space/Shift]: Tri-Rail Shot' };
      case 'jumper':
        return { name: 'JUMPER J-04', hint: 'A/D: Hop-Move · [Space/Shift]: Extra Hyper Spring Leap' };
      case 'shield':
        return {
          name: 'SHIELD SH-05',
          hint: 'A/D: Advance · [Space/Shift]: Aegis Mirror Bash · [H]: Deploy 14s Bulwark Platform',
        };
      case 'blinker':
        return { name: 'BLINKER B-07', hint: 'WASD: Float · [Space/Shift]: Phase Blink (Walls/Gates)' };
      case 'sentinel':
        return { name: 'SENTINEL S-04', hint: 'A/D: Sprint · [Space]: Hop · [Shift]: Ram Tackle' };
      case 'parasite':
        return { name: 'PARASITE P-06', hint: 'WASD: Hover · [Space/Shift]: Inject 6.5s Conduit Power' };
      case 'manta':
        return { name: 'MANTA H-12', hint: 'WASD: Swim 360° (Water) · [Space/Shift]: Hydro Breach' };
      case 'dredge':
        return {
          name: 'DREDGE D-30',
          hint: 'A/D: Sub-Glide · W/S/[Space]: Breach Ceiling ↔ Floor · [Shift]: Breach + Cyan Mine',
        };
      case 'alarm':
        return { name: 'ALARM A-10', hint: 'WASD: Fly 360° · [Space/Shift]: Sonic Decoy Lure' };
      case 'turret':
        return { name: 'TURRET T-03', hint: 'WASD: Aim 360° · [Space/Shift]: Heavy Siege Plasma Shot' };
      case 'magnet':
        return { name: 'MAGNET M-11', hint: 'WASD: Hover · [Space/X]: Vortex Pull (Crates/Body) · [Shift/V]: Repulse Blast' };
      case 'lens':
        return { name: 'LENS L-14', hint: 'WASD: Move (or Steer Beam) · [Space/Shift]: Sustained Photovoltaic 2-Bounce Laser' };
      case 'glaive':
        return {
          name: 'GLAIVE R-29',
          hint: 'A/D: Move · [Space]: Jump · Hold [Shift]: Charge Boomerang Distance · W/S: Curve',
        };
      case 'cutter':
        return { name: 'CUTTER C-13', hint: 'A/D: Surface Glide · [Space/Shift]: Cyan Saw Slash' };
      case 'coil':
        return { name: 'COIL W-15', hint: 'WASD: Slither & Aim · [Space/Shift]: Hyper Harpoon Launch' };
      case 'horizon':
        return { name: 'HORIZON Z-22', hint: 'WASD: Carry Zero-G Field · [Space]: Gravity Lift · [Shift]: Singularity Surge' };
      default:
        return { name: kind.toUpperCase(), hint: '[H]: Eject' };
    }
  }

  public triggerHack(input?: InputState): void {
    if (this.outcome !== 'none' || !this.level.abilities.hacking) return;
    if (this.hackedEnemyId !== null) {
      this.ejectHack('manual');
      return;
    }
    if (this.hackCooldown > 0) return;

    const p = this.player;
    let best: EnemyEntity | null = null;
    let bestDist = 285;
    let blockedNear = false;
    for (const e of this.enemies) {
      if (!e.alive || !this.isHackableKind(e.kind)) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d <= 285) {
        if (this.isEnemyHackable(e)) {
          if (d < bestDist) {
            bestDist = d;
            best = e;
          }
        } else if (e.hackStunTimer <= 0) {
          blockedNear = true;
        }
      }
    }

    if (!best) {
      if (blockedNear) {
        this.showToast('Signal verrouillé — Attendez la fenêtre CYAN (ou Cryo [E] / Slow [A/Q])');
      }
      return;
    }

    this.hackedEnemyId = best.id;
    this.hackBattery = this.hackMaxBattery;
    this.hackActionCd = 0.12;
    this.hackLinkVisualTimer = 0.85;
    this.hackBodyDanger = false;
    this.hackCandidateId = null;
    this.lensBeamHitSwitches.clear();
    this.lensBeamHitEnemies.clear();

    // Halt Nova in place (neural link trance — body remains physically here!)
    p.vx = 0;
    p.dashTimer = 0;
    p.jumpBuf = 0;
    p.slingshotTimer = 0;

    // Cleanly reset enemy's hostile attack states on hijack
    best.state =
      best.kind === 'manta' || best.kind === 'dredge'
        ? 'swim'
        : best.kind === 'glaive'
        ? 'ready'
        : 'active';
    best.chargeAmt = 0;
    best.timer = best.kind === 'jumper' || best.kind === 'magnet' ? 0 : 0.8;
    best.vx = 0;
    best.vy = 0;
    best.shooterLaserStart = null;
    best.shooterLaserEnd = null;
    best.shooterCoolingTimer = 0;
    best.shooterBurstStep = 0;
    best.alertedTimer = 0;
    best.breachTarget = null;
    best.alarmRelayTargets = [];
    best.beamSegments = [];
    best.aimLocked = false;
    best.slashTarget = null;
    best.ribbon = [];
    best.glaiveBoomerangs = [];
    best.glaiveDarts = [];
    best.glaiveArmed = true;
    best.glaiveCharge = 0;
    best.shieldBulwarkTimer = 0;
    best.shieldParryTimer = 0;
    best.shellOpen = 0;
    best.strikeTarget = null;
    best.anchorPoint = null;
    best.horizonBlades = [];
    best.horizonInvertedTimer = 0;
    best.horizonTelegraphProg = 0;
    if (best.kind === 'lens' || best.kind === 'drone') {
      best.aimAngle = best.facing >= 0 ? 0 : Math.PI;
    } else if (best.kind === 'coil') {
      best.strikeAngle = best.facing >= 0 ? 0 : Math.PI;
    }
    if (input) {
      const ix = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (ix !== 0) best.facing = ix > 0 ? 1 : -1;
    }

    const meta = this.getHackedUnitMeta(best.kind);
    this.audio?.hackConnect();
    this.addShockwave(p.x, p.y, 92, '#38f9d7', 420);
    this.addShockwave(best.x, best.y, 110, '#38f9d7', 460);
    this.spawnParticles(p.x, p.y, 14, '#38f9d7', 170, 0.36, 3.2, 0);
    this.spawnParticles(best.x, best.y, 20, '#38f9d7', 220, 0.42, 3.6, 0);
    this.showToast(`NEURAL LINK: ${meta.name} — ${meta.hint}`);
  }

  public ejectHack(reason: 'manual' | 'battery' | 'body_hit' | 'lost'): void {
    if (this.hackedEnemyId === null) return;
    const controlled = this.enemies.find((e) => e.id === this.hackedEnemyId);
    let deployedShield = false;
    if (controlled && controlled.alive) {
      // Shield SH-05 deploys into a 14s Friendly Aegis Bulwark Platform on eject (blocks fire/lasers + reflects bolts + anti-spike platform!)
      if (controlled.kind === 'shield' && reason !== 'lost') {
        controlled.shieldBulwarkTimer = 14.0;
        controlled.shieldParryTimer = 0;
        controlled.hackStunTimer = 0;
        controlled.aegisPower = 1;
        deployedShield = true;
      } else {
        // Metroidvania-friendly overload stun (2.5s) instead of killing the enemy permanently
        controlled.hackStunTimer = 2.5;
      }
      controlled.vx = 0;
      controlled.vy = 0;
      controlled.state =
        controlled.kind === 'manta' || controlled.kind === 'dredge'
          ? 'swim'
          : controlled.kind === 'turret'
          ? 'cooldown'
          : controlled.kind === 'glaive'
          ? 'ready'
          : 'active';
      controlled.chargeAmt = 0;
      controlled.shooterLaserStart = null;
      controlled.shooterLaserEnd = null;
      controlled.alarmRelayTargets = [];
      controlled.beamSegments = [];
      controlled.aimLocked = false;
      controlled.slashTarget = null;
      controlled.ribbon = [];
      controlled.glaiveBoomerangs = [];
      controlled.glaiveDarts = [];
      controlled.glaiveArmed = true;
      controlled.glaiveCharge = 0;
      controlled.strikeTarget = null;
      controlled.anchorPoint = null;
      controlled.horizonBlades = [];
      controlled.horizonInvertedTimer = 0;
      controlled.horizonTelegraphProg = 0;
      if (
        controlled.kind === 'drone' ||
        controlled.kind === 'alarm' ||
        controlled.kind === 'parasite' ||
        controlled.kind === 'magnet' ||
        controlled.kind === 'lens' ||
        controlled.kind === 'coil' ||
        controlled.kind === 'horizon'
      ) {
        controlled.baseX = controlled.x;
        controlled.baseY = controlled.y;
        if (controlled.kind === 'horizon') {
          controlled.horizonTargetX = controlled.x;
          controlled.horizonTargetY = controlled.y;
        }
      } else if (controlled.kind === 'blinker' && controlled.anchors.length > 0) {
        controlled.anchors[controlled.anchorIdx] = { x: controlled.x, y: controlled.y };
      } else if (controlled.kind === 'dredge') {
        controlled.y = controlled.dredgeSurfaceY + controlled.surface * 8;
        controlled.dredgeAngle = controlled.facing >= 0 ? 0 : Math.PI;
      } else if (controlled.kind === 'cutter') {
        controlled.y = controlled.baseY;
        controlled.bladeSpeed = 4;
        controlled.bladeSpread = 0;
      } else if (controlled.kind === 'glaive') {
        controlled.baseX = controlled.x;
      } else if (controlled.kind === 'turret') {
        controlled.timer = 1.4;
      }
      this.addShockwave(controlled.x, controlled.y, 96, '#38f9d7', 380);
      this.spawnParticles(controlled.x, controlled.y, 16, '#38f9d7', 190, 0.4, 3.4, 40);
    }

    // Handle carried collectibles on eject:
    // - If enemy was destroyed ('lost'), anti-loss safety returns items cleanly to origin!
    // - Otherwise, drop items right where the unit stopped (enabling relay combos across Nova/Drone/Manta!)
    const prevCarrierId = this.hackedEnemyId;
    let droppedCount = 0;
    const carriedByPrev = this.collectibles.filter((c) => !c.collected && c.carriedByEnemyId === prevCarrierId);
    for (let i = 0; i < carriedByPrev.length; i++) {
      const col = carriedByPrev[i];
      col.carriedByEnemyId = null;
      col.deliveringToPlayer = false;
      if (reason === 'lost' || !controlled || !controlled.alive) {
        col.x = col.originX;
        col.y = col.originY;
        this.spawnParticles(col.x, col.y, 10, '#38f9d7', 140, 0.35, 3.0, 0);
      } else {
        const offset = (i - (carriedByPrev.length - 1) * 0.5) * 18;
        const dropX = clamp(controlled.x + offset, TILE_SIZE + 24, (this.level.cols - 1) * TILE_SIZE - 24);
        const dropY = clamp(controlled.y - 6, TILE_SIZE + 24, (this.level.rows - 1) * TILE_SIZE - 24);
        const dc = clamp(Math.floor(dropX / TILE_SIZE), 1, this.level.cols - 2);
        const dr = clamp(Math.floor(dropY / TILE_SIZE), 1, this.level.rows - 2);
        if (!this.isTileSolid(dc, dr, false)) {
          col.x = dropX;
          col.y = dropY;
        } else {
          col.x = controlled.x;
          col.y = controlled.y;
        }
        droppedCount++;
        this.spawnParticles(col.x, col.y, 8, '#38f9d7', 120, 0.3, 2.8, 0);
      }
    }

    // If the hacked unit was carrying an Electric Tube, snap-drop it cleanly nearby or return safely to origin!
    if (this.player.carriedTube && controlled && controlled.alive) {
      let placed = false;
      if (this.player.tubeGhost && this.player.tubeGhost.valid) {
        placed = this.placeCarriedTubeInto(this.player.tubeGhost.col, this.player.tubeGhost.row);
      }
      if (!placed) {
        const ec = clamp(Math.floor(controlled.x / TILE_SIZE), 1, this.level.cols - 2);
        const er = clamp(Math.floor(controlled.y / TILE_SIZE), 1, this.level.rows - 2);
        const fallbacks: Array<[number, number]> = [
          [ec, er],
          [ec + (controlled.facing >= 0 ? 1 : -1), er],
          [ec - (controlled.facing >= 0 ? 1 : -1), er],
          [ec, er - 1],
          [ec, er + 1],
        ];
        for (const [fc, fr] of fallbacks) {
          if (this.canPlaceTubeAt(fc, fr)) {
            placed = this.placeCarriedTubeInto(fc, fr);
            if (placed) break;
          }
        }
      }
      if (!placed) {
        this.returnCarriedTubeToOrigin();
      }
    }

    this.hackedEnemyId = null;
    this.hackBattery = 0;
    this.hackLinkVisualTimer = 0;
    this.hackBodyDanger = false;
    this.hackCooldown = 0.75;
    this.lensBeamHitSwitches.clear();
    this.lensBeamHitEnemies.clear();

    if (reason === 'body_hit') {
      this.audio?.hackAlert();
      this.showToast('LIEN NEURAL COUPÉ — Corps attaqué !');
    } else if (deployedShield) {
      this.audio?.hackEject();
      this.showToast('BOUCLIER SH-05 DÉPLOYÉ (14s) — Pare les lasers et protège des piques !');
    } else if (droppedCount > 0) {
      this.audio?.hackEject();
      this.showToast(`${droppedCount} item${droppedCount > 1 ? 's' : ''} déposé${droppedCount > 1 ? 's' : ''} sur place — Prêt pour relais !`);
    } else if (reason === 'battery') {
      this.audio?.hackEject();
      this.showToast('Batterie neurale épuisée — Retour sur Nova (Unité étourdie 2,5s)');
    } else if (reason === 'manual') {
      this.audio?.hackEject();
      this.showToast('Lien neural déconnecté — Unité étourdie 2,5s');
    }
  }

  public triggerJump(input?: InputState): void {
    if (this.outcome !== 'none') return;
    if (this.hackedEnemyId !== null) {
      this.triggerHackedUnitAction(
        input ?? {
          left: false,
          right: false,
          up: false,
          down: false,
          jumpHeld: true,
          magnetAttract: false,
          magnetRepel: false,
        },
        true
      );
      return;
    }
    this.player.jumpBuf = 0.12;
  }

  public triggerFlip(): void {
    if (this.outcome !== 'none' || !this.level.abilities.gravityFlip) return;
    if (this.hackedEnemyId !== null) return;
    if (this.player.flipCd > 0 || this.player.inZeroG) return;
    const theme = ZONES[this.level.zone];
    this.player.gravDir = (this.player.gravDir * -1) as GravityDir;
    this.player.flipCd = 0.2;
    this.player.vy = this.player.gravDir * 105;
    this.player.grounded = false;
    this.applySquash(0.84, 1.18);
    this.audio?.flip(this.player.gravDir < 0);
    this.addShockwave(this.player.x, this.player.y, 78, theme.accent, 360);
    this.spawnParticles(this.player.x, this.player.y, 12, theme.accent, 140, 0.34, 3.2, 30, 'spark');
    this.spawnDirectionalParticles(
      this.player.x,
      this.player.y,
      this.player.gravDir < 0 ? -Math.PI * 0.5 : Math.PI * 0.5,
      1.1,
      10,
      '#ffffff',
      175,
      0.26,
      2.6,
      0,
      'spark'
    );

    // Gravity Synergy: Flipping gravity during Unit V-18 Pendulum FAUCHAGE perturbs its plasma torsion arm!
    for (const e of this.enemies) {
      if (!e.alive || e.kind !== 'pendulum' || e.state !== 'sweep' || e.pendPerturbTimer > 0) continue;
      if (Math.hypot(e.x - this.player.x, e.pendPivotY - this.player.y) <= 680) {
        e.pendPerturbTimer = 0.28;
        e.pendOmega *= 0.62;
        const armL = e.pendBaseArmLen + e.pendArmStretch;
        const midX = e.x + Math.sin(e.pendTheta) * armL * 0.5;
        const midY = e.pendPivotY + Math.cos(e.pendTheta) * armL * 0.5;
        this.spawnParticles(midX, midY, 14, '#38f9d7', 160, 0.34, 3.4, 0);
        this.audio?.pendulumPerturb();
        this.showToast('PERTURBATION GRAV. — V-18 Pendulum ralenti !');
      }
    }
  }

  public triggerDash(input: InputState): void {
    if (this.outcome !== 'none') return;
    if (this.hackedEnemyId !== null) {
      this.triggerHackedUnitAction(input, false);
      return;
    }
    if (!this.level.abilities.dash) return;
    if (this.player.dashCd > 0 || this.player.dashTimer > 0) {
      this.player.dashBuf = 0.11;
      return;
    }
    this.player.dashBuf = 0;
    const theme = ZONES[this.level.zone];
    let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);

    // Pure Down + Dash in mid-air (normal gravity) triggers high-speed vertical SLAM!
    if (!this.player.grounded && !this.player.inZeroG && dx === 0 && dy * this.player.gravDir > 0) {
      this.player.slamming = true;
      this.player.dashTimer = 0;
      this.player.dashCd = 0.52;
      this.player.dashDirX = 0;
      this.player.dashDirY = this.player.gravDir;
      this.player.vx = 0;
      this.player.vy = 1040 * this.player.gravDir;
      this.applySquash(0.72, 1.38);
      this.audio?.dash();
      this.addShockwave(this.player.x, this.player.y, 68, '#ff8a5c', 420);
      this.spawnParticles(this.player.x, this.player.y - this.player.gravDir * 12, 14, '#ff8a5c', 200, 0.3, 3.6, 0, 'spark');
      return;
    }

    if (dx === 0 && dy === 0) dx = this.player.facing;
    const len = Math.hypot(dx, dy) || 1;
    this.player.dashDirX = dx / len;
    this.player.dashDirY = dy / len;
    if (dx !== 0) this.player.facing = dx > 0 ? 1 : -1;

    this.player.slamming = false;
    this.player.dashTimer = 0.17;
    this.player.dashCd = 0.68;
    this.player.vx = this.player.dashDirX * 820;
    this.player.vy = this.player.dashDirY * 820;
    this.applySquash(1.26, 0.78);
    this.audio?.dash();
    const dashBackAng = Math.atan2(-this.player.dashDirY, -this.player.dashDirX);
    this.addShockwave(this.player.x, this.player.y, 66, theme.accent, 390);
    this.spawnDirectionalParticles(
      this.player.x - this.player.dashDirX * 14,
      this.player.y - this.player.dashDirY * 14,
      dashBackAng,
      0.7,
      16,
      theme.accent,
      235,
      0.34,
      3.8,
      0,
      'spark'
    );
  }

  private shatterCrackedAt(col: number, row: number): boolean {
    if (col <= 0 || col >= this.level.cols - 1 || row <= 0 || row >= this.level.rows - 1) return false;
    if (this.tiles[row][col] !== TileType.CRACK) return false;
    this.tiles[row][col] = TileType.AIR;
    this.brokenCrackCells.add(row * this.level.cols + col);
    this.autoTileDirty = true;
    const cx = (col + 0.5) * TILE_SIZE;
    const cy = (row + 0.5) * TILE_SIZE;
    this.audio?.destroy();
    this.addShockwave(cx, cy, 88, '#38f9d7', 420);
    this.spawnParticles(cx, cy, 18, '#ff8a5c', 220, 0.45, 4.2, 240);
    this.trauma = Math.min(1, this.trauma + 0.32);
    return true;
  }

  private shatterCrackedNearby(x: number, y: number, radius: number): number {
    let broken = 0;
    const c0 = clamp(Math.floor((x - radius) / TILE_SIZE), 1, this.level.cols - 2);
    const c1 = clamp(Math.floor((x + radius) / TILE_SIZE), 1, this.level.cols - 2);
    const r0 = clamp(Math.floor((y - radius) / TILE_SIZE), 1, this.level.rows - 2);
    const r1 = clamp(Math.floor((y + radius) / TILE_SIZE), 1, this.level.rows - 2);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cx = (c + 0.5) * TILE_SIZE;
        const cy = (r + 0.5) * TILE_SIZE;
        if (Math.hypot(cx - x, cy - y) <= radius + 24) {
          if (this.shatterCrackedAt(c, r)) broken++;
        }
      }
    }
    return broken;
  }

  private toggleSwitchesNearby(x: number, y: number, radius: number): void {
    const c0 = clamp(Math.floor((x - radius) / TILE_SIZE), 0, this.level.cols - 1);
    const c1 = clamp(Math.floor((x + radius) / TILE_SIZE), 0, this.level.cols - 1);
    const r0 = clamp(Math.floor((y - radius) / TILE_SIZE), 0, this.level.rows - 1);
    const r1 = clamp(Math.floor((y + radius) / TILE_SIZE), 0, this.level.rows - 1);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cx = (c + 0.5) * TILE_SIZE;
        const cy = (r + 0.5) * TILE_SIZE;
        if (Math.hypot(cx - x, cy - y) > radius + 24) continue;
        if (this.tiles[r][c] === TileType.SWITCH_TRIG) {
          this.triggerSwitchBlocks(c, r);
        }
        if (this.wires[r][c] === WireType.SWITCH) {
          const idx = r * this.level.cols + c;
          const willTurnOn = !this.activeSwitches.has(idx);
          if (willTurnOn) this.activeSwitches.add(idx);
          else this.activeSwitches.delete(idx);
          if (!this.leverAnimMap.has(idx)) {
            this.leverAnimMap.set(idx, willTurnOn ? 0 : 1);
          }
          this.recomputeWiring();
          this.audio?.powerUp();
          this.addShockwave(cx, cy, 110, '#38f9d7', 420);
          this.spawnParticles(cx, cy, 14, willTurnOn ? '#38f9d7' : '#ff2a78', 165, 0.38, 3.4, 30, 'spark');
        }
      }
    }
  }

  private damageHostileEnemy(target: EnemyEntity, dmg: number, dirX: number, label: string): void {
    if (!target.alive || target.invulnTimer > 0) return;
    target.hp -= dmg;
    target.hitFlash = 0.22;
    target.invulnTimer = 0.28;
    if (target.hp > 0) {
      target.vx = dirX * 220;
      target.recoil = 1;
      this.audio?.hurt();
      this.addShockwave(target.x, target.y, 76, '#38f9d7', 380);
      this.spawnParticles(target.x, target.y, 14, '#38f9d7', 210, 0.36, 3.4, 80, 'shard');
      this.addFloatingText(target.x, target.y - 24, `-${dmg}`, '#38f9d7', 1.0);
      return;
    }
    target.alive = false;
    target.koTimer = target.kind === 'boss' ? 0.85 : 0.36;
    target.vx = dirX * 260;
    target.vy = -180;
    const pts = target.kind === 'boss' ? 1200 : 250;
    this.score += pts;
    this.audio?.destroy();
    this.addShockwave(target.x, target.y, 108, '#38f9d7', 440);
    this.spawnEnemyExplosion(target.x, target.y, '#38f9d7', '#e879f9', target.kind === 'boss');
    this.addFloatingText(target.x, target.y - 28, `+${pts}`, '#38f9d7', 1.15);
    this.trauma = Math.min(1, this.trauma + 0.35);
    this.showToast(`${label} — Hostile unit neutralized! (+250)`);
  }

  private triggerHackedUnitAction(input: InputState, isJumpKey: boolean): void {
    if (this.hackedEnemyId === null) return;
    const e = this.enemies.find((en) => en.id === this.hackedEnemyId && en.alive);
    if (!e) {
      this.ejectHack('lost');
      return;
    }

    const ix = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const iy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    if (ix !== 0) e.facing = ix > 0 ? 1 : -1;

    // Sentinel [Space] = crisp free ground hop; [Shift] = Ram Tackle
    if (e.kind === 'sentinel' && isJumpKey) {
      const footRow = Math.floor((e.y + 24) / TILE_SIZE);
      const midCol = Math.floor(e.x / TILE_SIZE);
      if (this.isHackedUnitFloorTile(midCol, footRow, e.y + 22) && Math.abs(e.vy) < 30) {
        e.vy = -520;
        this.audio?.jump();
        this.spawnParticles(e.x, e.y + 18, 8, '#38f9d7', 130, 0.25, 2.8, 90);
      }
      return;
    }

    // Glaive R-29 [Space] = crisp platformer Jump (free, no action cooldown!)
    if (e.kind === 'glaive' && isJumpKey) {
      const footRow = Math.floor((e.y + 25) / TILE_SIZE);
      const midCol = Math.floor(e.x / TILE_SIZE);
      if (this.isHackedUnitFloorTile(midCol, footRow, e.y + 20) && Math.abs(e.vy) < 35) {
        e.vy = -565;
        e.glaiveLeanVel -= e.facing * 2.4;
        this.audio?.jump();
        this.spawnParticles(e.x, e.y + 18, 10, '#38f9d7', 150, 0.28, 3.0, 90);
      }
      return;
    }

    if (this.hackActionCd > 0) return;

    if (e.kind === 'drone') {
      // D-02 Cyan Plasma Shot + Short-Range Pulse: fires a real directional Cyan Plasma Bolt AND pulses nearby switches/crates!
      this.hackActionCd = 0.34;
      this.hackBattery = Math.max(0, this.hackBattery - 0.38);
      const fireAng = ix !== 0 || iy !== 0 ? Math.atan2(iy, ix) : e.aimAngle;
      e.aimAngle = fireAng;
      const muzX = e.x + Math.cos(fireAng) * 20;
      const muzY = e.y + Math.sin(fireAng) * 20;
      this.hackBolts.push({
        x: muzX,
        y: muzY,
        vx: Math.cos(fireAng) * 740,
        vy: Math.sin(fireAng) * 740,
        life: 1.7,
        maxLife: 1.7,
        radius: 8,
        sourceId: e.id,
        label: 'D-02 CYAN CANNON',
        trail: [{ x: muzX, y: muzY }],
      });
      this.audio?.turretFire();
      this.addShockwave(e.x, e.y, 118, '#38f9d7', 480);
      this.spawnParticles(muzX, muzY, 16, '#38f9d7', 210, 0.34, 3.4, 0);
      this.toggleSwitchesNearby(e.x, e.y, 110);
      for (const c of this.crates) {
        if (c.dockedPlateId) continue;
        const dx = c.x - e.x;
        const dy = c.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d > 2 && d < 135) {
          c.vx = clamp(c.vx + (dx / d) * 320, -320, 320);
          c.vy = clamp(c.vy + (dy / d) * 240, -320, 320);
        }
      }
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id) continue;
        const d = Math.hypot(other.x - e.x, other.y - e.y);
        if (d < 125) {
          other.hackStunTimer = Math.max(other.hackStunTimer, 1.4);
          other.hitFlash = 0.2;
          this.spawnParticles(other.x, other.y, 10, '#38f9d7', 160, 0.3, 3.0, 0);
        }
      }
    } else if (e.kind === 'shooter') {
      // R-08 Friendly Tri-Rail Plasma Bolt: damages hostile enemies, shatters CRACK walls, flips switches!
      this.hackActionCd = 0.28;
      this.hackBattery = Math.max(0, this.hackBattery - 0.38);
      const railIdx = e.shooterBurstStep % 3;
      e.shooterBurstStep = (e.shooterBurstStep + 1) % 3;
      e.shooterRailFlash[railIdx] = 1.0;
      e.shooterRailRecoilVel[railIdx] += 130;
      e.shooterBodyPitchVel -= 3.2 * e.facing;
      const aimRad = e.shooterAimPitch;
      const vx = Math.cos(aimRad) * 760 * e.facing;
      const vy = Math.sin(aimRad) * 760;
      const muzX = e.x + e.facing * 26;
      const muzY = e.y - 6 + Math.sin(aimRad) * 18;
      this.hackBolts.push({
        x: muzX,
        y: muzY,
        vx,
        vy,
        life: 1.5,
        maxLife: 1.5,
        radius: 8,
        sourceId: e.id,
        trail: [{ x: muzX, y: muzY }],
      });
      this.audio?.shooterShot(railIdx);
      this.addShockwave(muzX, muzY, 44, '#38f9d7', 340);
      this.spawnParticles(muzX, muzY, 10, '#38f9d7', 190, 0.26, 3.0, 0);
    } else if (e.kind === 'jumper') {
      // J-04 Extra-High Hyper Spring Leap: huge vertical jump (works grounded OR during low movement hop!)
      const footRow = Math.floor((e.y + 26) / TILE_SIZE);
      const midCol = Math.floor(e.x / TILE_SIZE);
      const nearFloor = this.isHackedUnitFloorTile(midCol, footRow, e.y + 22) || Math.abs(e.floorY - (e.y + 22)) < 58;
      if (!nearFloor) return;
      this.hackActionCd = 0.36;
      this.hackBattery = Math.max(0, this.hackBattery - 0.4);
      e.vy = -860;
      e.vx = (ix !== 0 ? ix : e.facing) * 320;
      e.scaleX = 0.68;
      e.scaleY = 1.38;
      e.launchRibbonAlpha = 1;
      e.timer = 0.16;
      this.audio?.bounce();
      this.addShockwave(e.x, e.y + 20, 96, '#38f9d7', 420);
      this.spawnParticles(e.x, e.y + 18, 18, '#38f9d7', 220, 0.38, 3.6, 80);
      this.toggleSwitchesNearby(e.x, e.y, 76);
    } else if (e.kind === 'shield') {
      // SH-05 Aegis Mirror Bash: forward surge + 0.50s Aegis Mirror Parry reflecting incoming hostile shots into Cyan Mirror Bolts!
      this.hackActionCd = 0.44;
      this.hackBattery = Math.max(0, this.hackBattery - 0.45);
      e.vx = e.facing * 540;
      e.blockFlash = 0.46;
      e.blockRipple = 1.0;
      e.shieldParryTimer = 0.5;
      this.audio?.hackAction();
      this.addShockwave(e.x + e.facing * 24, e.y, 98, '#38f9d7', 440);
      this.spawnParticles(e.x + e.facing * 24, e.y, 18, '#38f9d7', 230, 0.36, 3.5, 40);
      this.shatterCrackedNearby(e.x + e.facing * 32, e.y, 48);
      this.toggleSwitchesNearby(e.x + e.facing * 26, e.y, 52);
      // Immediately reflect any nearby hostile projectiles / shooter bolts right in front of the Aegis barrier!
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        if (Math.hypot(pr.x - (e.x + e.facing * 24), pr.y - e.y) < 92) {
          this.reflectProjectileFromShield(e, pr.x, pr.y, pr.vx, pr.vy);
          this.projectiles.splice(i, 1);
        }
      }
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id) continue;
        if (other.shooterBolts.length > 0) {
          for (let bi = other.shooterBolts.length - 1; bi >= 0; bi--) {
            const sb = other.shooterBolts[bi];
            if (Math.hypot(sb.x - (e.x + e.facing * 24), sb.y - e.y) < 92) {
              this.reflectProjectileFromShield(e, sb.x, sb.y, sb.vx, sb.vy);
              other.shooterBolts.splice(bi, 1);
            }
          }
        }
      }
      for (const c of this.crates) {
        if (!c.dockedPlateId && Math.hypot(c.x - (e.x + e.facing * 24), c.y - e.y) < 74) {
          c.vx = e.facing * 340;
        }
      }
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id) continue;
        if (Math.hypot(other.x - (e.x + e.facing * 28), other.y - e.y) < 62) {
          this.damageHostileEnemy(other, 2, e.facing, 'SH-05 AEGIS BASH');
        }
      }
    } else if (e.kind === 'blinker') {
      // B-07 Phase Blink: teleports ~175px right through solid walls, Electric Gates, and Laser Gates!
      this.hackActionCd = 0.5;
      this.hackBattery = Math.max(0, this.hackBattery - 1.15);
      let dx = ix;
      let dy = iy;
      if (dx === 0 && dy === 0) dx = e.facing;
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      const worldMinX = TILE_SIZE * 1.4;
      const worldMaxX = (this.level.cols - 1.4) * TILE_SIZE;
      const worldMinY = TILE_SIZE * 1.4;
      const worldMaxY = (this.level.rows - 1.4) * TILE_SIZE;
      let landed = false;
      let destX = e.x;
      let destY = e.y;
      for (let dist = 176; dist >= 64; dist -= 16) {
        const tx = clamp(e.x + nx * dist, worldMinX, worldMaxX);
        const ty = clamp(e.y + ny * dist, worldMinY, worldMaxY);
        const tc = Math.floor(tx / TILE_SIZE);
        const tr = Math.floor(ty / TILE_SIZE);
        const tile = this.tiles[tr]?.[tc] ?? TileType.SOLID;
        if (!this.isTileSolid(tc, tr, false) && tile !== TileType.PLASMA && tile !== TileType.SPIKE) {
          destX = tx;
          destY = ty;
          landed = true;
          break;
        }
      }
      this.spawnParticles(e.x, e.y, 16, '#38f9d7', 190, 0.36, 3.4, 0);
      this.addShockwave(e.x, e.y, 72, '#38f9d7', 380);
      if (landed) {
        e.x = destX;
        e.y = destY;
        this.toggleSwitchesNearby(e.x, e.y, 56);
      }
      this.spawnParticles(e.x, e.y, 18, '#38f9d7', 210, 0.4, 3.6, 0);
      this.addShockwave(e.x, e.y, 84, '#38f9d7', 420);
      this.audio?.blinkerWarp();
    } else if (e.kind === 'sentinel') {
      // S-04 Ram Tackle: high-speed ground dash shattering Cracked Walls, flipping switches & damaging hostiles
      this.hackActionCd = 0.45;
      this.hackBattery = Math.max(0, this.hackBattery - 0.75);
      e.vx = e.facing * 580;
      this.audio?.dash();
      this.addShockwave(e.x + e.facing * 18, e.y, 80, '#38f9d7', 420);
      this.spawnParticles(e.x, e.y, 14, '#38f9d7', 200, 0.32, 3.4, 40);
      this.shatterCrackedNearby(e.x + e.facing * 28, e.y, 44);
      this.toggleSwitchesNearby(e.x + e.facing * 22, e.y, 44);
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id) continue;
        if (Math.hypot(other.x - (e.x + e.facing * 26), other.y - e.y) < 58) {
          this.damageHostileEnemy(other, 2, e.facing, 'S-04 RAM TACKLE');
        }
      }
    } else if (e.kind === 'parasite') {
      // P-06 Power Surge: injects 6.5s of live BFS conduit power into nearby wires, tubes, gates, bridges & capacitors!
      this.hackActionCd = 0.45;
      this.hackBattery = Math.max(0, this.hackBattery - 0.8);
      const rad = 122;
      const c0 = clamp(Math.floor((e.x - rad) / TILE_SIZE), 0, this.level.cols - 1);
      const c1 = clamp(Math.floor((e.x + rad) / TILE_SIZE), 0, this.level.cols - 1);
      const r0 = clamp(Math.floor((e.y - rad) / TILE_SIZE), 0, this.level.rows - 1);
      const r1 = clamp(Math.floor((e.y + rad) / TILE_SIZE), 0, this.level.rows - 1);
      let injected = 0;
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const cx = (c + 0.5) * TILE_SIZE;
          const cy = (r + 0.5) * TILE_SIZE;
          if (Math.hypot(cx - e.x, cy - e.y) > rad + 20) continue;
          const wt = this.wires[r][c];
          const tt = this.tiles[r][c];
          if (wt !== WireType.NONE || tt === TileType.E_GATE || tt === TileType.BRIDGE) {
            const idx = r * this.level.cols + c;
            this.hackPowerNodes.set(idx, 6.5);
            if (wt === WireType.CAPACITOR) {
              this.capacitorCharges.set(idx, 1.0);
            }
            injected++;
          }
        }
      }
      this.toggleSwitchesNearby(e.x, e.y, 92);
      this.recomputeWiring();
      this.audio?.powerUp();
      this.addShockwave(e.x, e.y, 132, '#38f9d7', 480);
      this.spawnParticles(e.x, e.y, 22, '#38f9d7', 230, 0.42, 3.6, 0);
      if (injected > 0) {
        this.showToast(`P-06 POWER SURGE — ${injected} conduit${injected > 1 ? 's' : ''} energized (6.5s)!`);
      }
    } else if (e.kind === 'manta') {
      // H-12 Hydro Breach: directional water/air lunge shattering CRACK walls, flipping switches & ramming hostiles!
      this.hackActionCd = 0.42;
      this.hackBattery = Math.max(0, this.hackBattery - 0.75);
      let dx = ix;
      let dy = iy;
      if (dx === 0 && dy === 0) {
        dx = e.facing * 0.65;
        dy = -0.76;
      }
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      e.vx = nx * 560;
      e.vy = ny * 560;
      e.state = 'breach';
      e.wingSpread = 8;
      this.audio?.mantaBreach();
      this.addShockwave(e.x, e.y, 102, '#38f9d7', 460);
      this.spawnParticles(e.x, e.y, 18, '#7ff0ff', 220, 0.4, 3.5, 160);
      this.shatterCrackedNearby(e.x + nx * 28, e.y + ny * 28, 48);
      this.toggleSwitchesNearby(e.x, e.y, 72);
      for (const c of this.crates) {
        if (!c.dockedPlateId && Math.hypot(c.x - e.x, c.y - e.y) < 86) {
          c.vx = clamp(c.vx + nx * 320, -320, 320);
          c.vy = clamp(c.vy + ny * 260, -320, 320);
        }
      }
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id) continue;
        if (Math.hypot(other.x - (e.x + nx * 24), other.y - (e.y + ny * 24)) < other.radius + 48) {
          this.damageHostileEnemy(other, 2, nx >= 0 ? 1 : -1, 'H-12 HYDRO BREACH');
        }
      }
    } else if (e.kind === 'dredge') {
      // D-30 Ceiling <-> Floor Breach! [Space] = clean Breach Launch across to ceiling/floor; [Shift] = Breach + 96px Cyan Depth Mine!
      const colNow = clamp(Math.floor(e.x / TILE_SIZE), 0, this.level.cols - 1);
      e.dredgeOppSurfaceY = this.scanDredgeOppSurface(colNow, e.dredgeSurfaceY, e.surface);
      e.state = 'breach';
      e.vy = -e.surface * 760;
      e.vx = (ix !== 0 ? ix : e.facing) * (isJumpKey ? 220 : 260);
      e.dredgeFinVel += 220;
      if (isJumpKey) {
        this.hackActionCd = 0.3;
        this.hackBattery = Math.max(0, this.hackBattery - 0.3);
        this.audio?.dredgeBreach(false);
        this.addShockwave(e.x, e.dredgeSurfaceY, 82, '#38f9d7', 380);
        this.spawnParticles(e.x, e.dredgeSurfaceY, 16, '#38f9d7', 210, 0.36, 3.2, 80);
      } else {
        this.hackActionCd = 0.44;
        this.hackBattery = Math.max(0, this.hackBattery - 0.45);
        const blastX = e.x;
        const blastY = e.y - e.surface * 24;
        e.dredgeCrossBlasts.push({ x: blastX, y: blastY, life: 0.38, maxLife: 0.38, isCyan: true });
        this.audio?.dredgeMineBlast(true);
        this.addShockwave(blastX, blastY, 122, '#38f9d7', 480);
        this.spawnParticles(blastX, blastY, 22, '#38f9d7', 240, 0.42, 3.6, 80);
        this.shatterCrackedNearby(blastX, blastY, 96);
        this.toggleSwitchesNearby(blastX, blastY, 96);
        for (const c of this.crates) {
          if (!c.dockedPlateId && Math.hypot(c.x - blastX, c.y - blastY) < 110) {
            c.vx = clamp(c.vx + (c.x >= blastX ? 1 : -1) * 320, -320, 320);
            c.vy = -220;
          }
        }
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          if (Math.hypot(other.x - blastX, other.y - blastY) < other.radius + 98) {
            this.damageHostileEnemy(other, 2, other.x >= blastX ? 1 : -1, 'D-30 CYAN MINE');
          }
        }
      }
    } else if (e.kind === 'alarm') {
      // A-10 Sonic Decoy Lure: emits a wide cyan acoustic pulse redirecting hostile enemies AWAY from Nova's body!
      this.hackActionCd = 0.5;
      this.hackBattery = Math.max(0, this.hackBattery - 0.8);
      e.shellOpen = 10;
      const relayTargets: Array<{ x: number; y: number }> = [];
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id || other.kind === 'parasite') continue;
        if (Math.hypot(other.x - e.x, other.y - e.y) <= 480) {
          other.alertedTimer = 5.0;
          other.alertTargetX = e.x;
          other.alertTargetY = e.y;
          relayTargets.push({ x: other.x, y: other.y });
          this.spawnParticles(other.x, other.y, 8, '#38f9d7', 140, 0.3, 3.0, 0);
        }
      }
      e.alarmRelayTargets = relayTargets;
      this.toggleSwitchesNearby(e.x, e.y, 115);
      this.audio?.alarmWave();
      this.addShockwave(e.x, e.y, 340, '#38f9d7', 540);
      this.spawnParticles(e.x, e.y, 22, '#38f9d7', 240, 0.44, 3.4, 0);
      if (relayTargets.length > 0) {
        this.showToast(
          `A-10 SONIC DECOY — ${relayTargets.length} hostile${relayTargets.length > 1 ? 's' : ''} lured away from Nova!`
        );
      }
    } else if (e.kind === 'turret') {
      // T-03 Heavy Siege Plasma Shot: long-range cyan cannon bolt shattering CRACK walls, flipping switches & blasting hostiles!
      this.hackActionCd = 0.34;
      this.hackBattery = Math.max(0, this.hackBattery - 0.4);
      e.recoil = 1;
      const ang = e.aimAngle;
      const muzX = e.x + Math.cos(ang) * 26;
      const muzY = e.y + Math.sin(ang) * 26;
      this.hackBolts.push({
        x: muzX,
        y: muzY,
        vx: Math.cos(ang) * 860,
        vy: Math.sin(ang) * 860,
        life: 2.2,
        maxLife: 2.2,
        radius: 10,
        sourceId: e.id,
        label: 'T-03 SIEGE CANNON',
        trail: [{ x: muzX, y: muzY }],
      });
      this.audio?.turretFire();
      this.addShockwave(muzX, muzY, 56, '#38f9d7', 380);
      this.spawnParticles(muzX, muzY, 14, '#38f9d7', 220, 0.3, 3.4, 0);
    } else if (e.kind === 'magnet') {
      // M-11 Dipole Magnet: [Space/X] Pulls crates, hostiles & even rescues Nova's body! [Shift/V] Violent Repulse Blast!
      if (isJumpKey) {
        this.hackActionCd = 0.36;
        this.hackBattery = Math.max(0, this.hackBattery - 0.35);
        e.shellOpen = -6;
        e.timer = 0.35; // Triggers visible cyan vortex pull rings in renderer
        this.audio?.magnetPull();
        this.addShockwave(e.x, e.y, 170, '#38f9d7', 420);
        this.spawnParticles(e.x, e.y, 20, '#38f9d7', 200, 0.38, 3.3, 0);
        this.toggleSwitchesNearby(e.x, e.y, 125);
        for (const c of this.crates) {
          if (c.dockedPlateId) continue;
          const dx = e.x - c.x;
          const dy = e.y - c.y;
          const d = Math.hypot(dx, dy);
          if (d > 24 && d < 460) {
            c.vx = clamp(c.vx + (dx / d) * 440, -390, 390);
            c.vy = clamp(c.vy + (dy / d) * 340, -350, 350);
          }
        }
        // Pull Nova's own idle body safely toward M-11 (rescue from hazards!)
        const pdx = e.x - this.player.x;
        const pdy = e.y - this.player.y;
        const pd = Math.hypot(pdx, pdy);
        if (pd > 36 && pd < 460) {
          const stepPull = Math.min(115, pd - 32);
          this.moveEntityClamped(this.player, (pdx / pd) * stepPull, (pdy / pd) * stepPull * 0.65, false);
          this.spawnParticles(this.player.x, this.player.y, 12, '#38f9d7', 160, 0.32, 3.2, 0);
        }
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          const dx = e.x - other.x;
          const dy = e.y - other.y;
          const d = Math.hypot(dx, dy);
          if (d > 30 && d < 400) {
            other.vx = clamp(other.vx + (dx / d) * 320, -360, 360);
            other.hackStunTimer = Math.max(other.hackStunTimer, 0.9);
            other.hitFlash = 0.2;
          }
        }
      } else {
        this.hackActionCd = 0.4;
        this.hackBattery = Math.max(0, this.hackBattery - 0.4);
        e.shellOpen = 12;
        e.timer = 0.35;
        this.audio?.magnetRepulse();
        this.addShockwave(e.x, e.y, 260, '#38f9d7', 540);
        this.spawnParticles(e.x, e.y, 26, '#38f9d7', 270, 0.44, 3.6, 0);
        this.shatterCrackedNearby(e.x, e.y, 102);
        this.toggleSwitchesNearby(e.x, e.y, 150);
        for (const c of this.crates) {
          if (c.dockedPlateId) continue;
          const dx = c.x - e.x;
          const dy = c.y - e.y;
          const d = Math.hypot(dx, dy);
          if (d > 2 && d < 440) {
            c.vx = clamp(c.vx + (dx / d) * 500, -440, 440);
            c.vy = clamp(c.vy + (dy / d) * 340 - 120, -400, 400);
          }
        }
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          const dx = other.x - e.x;
          const dy = other.y - e.y;
          const d = Math.hypot(dx, dy);
          if (d < 245) {
            this.damageHostileEnemy(other, 1, dx >= 0 ? 1 : -1, 'M-11 DIPOLE REPULSE');
            other.hackStunTimer = Math.max(other.hackStunTimer, 1.6);
          }
        }
      }
    } else if (e.kind === 'lens') {
      // L-14 Sustained Steerable Photovoltaic 2-Bounce Prism Laser!
      // Pressing [Space/Shift] anchors L-14 for 1.6s while WASD smoothly steers a live 2-bounce laser that
      // shatters CRACK walls, flips switches, slices hostiles AND remotely ENERGIZES wires/gates/bridges for 5.5s!
      if (e.state === 'fire') {
        e.state = 'active';
        e.timer = 0;
        this.hackActionCd = 0.18;
        return;
      }
      this.hackActionCd = 0.25;
      this.hackBattery = Math.max(0, this.hackBattery - 0.45);
      e.state = 'fire';
      e.timer = 1.6;
      e.shellOpen = 10;
      this.lensBeamHitSwitches.clear();
      this.lensBeamHitEnemies.clear();
      this.audio?.lensFire();
      this.addShockwave(e.x, e.y, 88, '#38f9d7', 420);
      this.spawnParticles(e.x, e.y, 16, '#38f9d7', 210, 0.36, 3.4, 0);
      this.fireHackedPrismBeam(e, e.x, e.y, e.aimAngle, this.lensBeamHitSwitches, this.lensBeamHitEnemies, 0.22);
    } else if (e.kind === 'glaive') {
      // R-29 Hold-to-Charge Cyan Boomerang: hold [Shift] to dial throw distance (155px..560px), release to throw!
      if (e.glaiveBoomerangs.length >= 2) return;
      if (input.dashHeld) {
        e.glaiveCharge = Math.max(e.glaiveCharge, 0.05);
        return;
      }
      this.launchHackedGlaiveBoomerang(e, input, 0.55);
    } else if (e.kind === 'cutter') {
      // C-13 Cyan Saw Slash: high-speed 720px/s saw-dash slicing CRACK walls, flipping switches & bisecting hostiles!
      this.hackActionCd = 0.38;
      this.hackBattery = Math.max(0, this.hackBattery - 0.4);
      let dx = ix;
      let dy = iy;
      if (dx === 0 && dy === 0) dx = e.facing;
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      e.state = 'slash';
      e.timer = 0.34;
      e.bladeSpeed = 34;
      e.bladeSpread = -2;
      e.vx = nx * 720;
      e.vy = ny * 720;
      e.ribbon = [{ x: e.x, y: e.y }];
      this.audio?.cutterSlash();
      this.addShockwave(e.x, e.y, 88, '#38f9d7', 440);
      this.spawnParticles(e.x, e.y, 18, '#38f9d7', 230, 0.36, 3.4, 0);
      this.shatterCrackedNearby(e.x + nx * 28, e.y + ny * 28, 48);
      this.toggleSwitchesNearby(e.x + nx * 24, e.y + ny * 24, 56);
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id) continue;
        if (Math.hypot(other.x - (e.x + nx * 24), other.y - (e.y + ny * 24)) < other.radius + 48) {
          this.damageHostileEnemy(other, 2, nx >= 0 ? 1 : -1, 'C-13 SAW SLASH');
        }
      }
    } else if (e.kind === 'coil') {
      // W-15 Hyper Harpoon Launch: 980px/s serpentine harpoon dash piercing CRACK walls, flipping switches & impaling hostiles!
      this.hackActionCd = 0.4;
      this.hackBattery = Math.max(0, this.hackBattery - 0.42);
      const ang = ix !== 0 || iy !== 0 ? Math.atan2(iy, ix) : e.strikeAngle;
      e.strikeAngle = ang;
      e.state = 'strike';
      e.timer = 0.55;
      e.vx = Math.cos(ang) * 980;
      e.vy = Math.sin(ang) * 980;
      e.ribbon = [{ x: e.x, y: e.y }];
      this.audio?.coilStrike();
      this.addShockwave(e.x, e.y, 92, '#38f9d7', 460);
      this.spawnParticles(e.x, e.y, 18, '#38f9d7', 240, 0.36, 3.4, 0);
      this.shatterCrackedNearby(e.x + Math.cos(ang) * 28, e.y + Math.sin(ang) * 28, 46);
      this.toggleSwitchesNearby(e.x, e.y, 56);
    } else if (e.kind === 'horizon') {
      // Z-22 Horizon Anomaly: [Space] Gravity Lift (floats crates, stuns/lifts hostiles & lifts Nova safely!)
      // [Shift] Singularity Surge (220px cyan zero-G blast shattering CRACK walls, flipping switches & blasting hostiles!)
      if (isJumpKey) {
        this.hackActionCd = 0.38;
        this.hackBattery = Math.max(0, this.hackBattery - 0.38);
        e.horizonRingExpand = 9;
        this.audio?.horizonInvert();
        this.addShockwave(e.x, e.y, e.horizonFieldR, '#38f9d7', 420);
        this.spawnParticles(e.x, e.y, 20, '#38f9d7', 190, 0.4, 3.4, 0);
        this.toggleSwitchesNearby(e.x, e.y, e.horizonFieldR);
        for (const c of this.crates) {
          if (c.dockedPlateId) continue;
          if (Math.hypot(c.x - e.x, c.y - e.y) <= e.horizonFieldR + 40) {
            c.vy = -340;
            c.vx = clamp(c.vx + (e.x - c.x) * 1.4, -300, 300);
          }
        }
        // Gently float Nova's body upward/toward Horizon center when inside bubble!
        const pdx = e.x - this.player.x;
        const pdy = e.y - this.player.y;
        const pd = Math.hypot(pdx, pdy);
        if (pd <= e.horizonFieldR + 60) {
          this.moveEntityClamped(
            this.player,
            pd > 24 ? (pdx / pd) * Math.min(72, pd - 16) : 0,
            -68,
            false
          );
          this.player.vy = -120;
          this.spawnParticles(this.player.x, this.player.y, 12, '#38f9d7', 150, 0.34, 3.2, 0);
        }
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          if (Math.hypot(other.x - e.x, other.y - e.y) <= e.horizonFieldR + 30) {
            other.vy = -320;
            other.hackStunTimer = Math.max(other.hackStunTimer, 1.3);
            other.hitFlash = 0.2;
          }
        }
      } else {
        this.hackActionCd = 0.44;
        this.hackBattery = Math.max(0, this.hackBattery - 0.45);
        e.horizonRingExpand = 13;
        this.audio?.horizonTide();
        this.addShockwave(e.x, e.y, e.horizonFieldR + 50, '#38f9d7', 520);
        this.spawnParticles(e.x, e.y, 26, '#38f9d7', 260, 0.45, 3.6, 0);
        this.shatterCrackedNearby(e.x, e.y, e.horizonFieldR + 30);
        this.toggleSwitchesNearby(e.x, e.y, e.horizonFieldR + 20);
        for (const c of this.crates) {
          if (c.dockedPlateId) continue;
          const dx = c.x - e.x;
          const dy = c.y - e.y;
          const d = Math.hypot(dx, dy);
          if (d > 2 && d < e.horizonFieldR + 50) {
            c.vx = clamp(c.vx + (dx / d) * 420, -400, 400);
            c.vy = -260;
          }
        }
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          const dx = other.x - e.x;
          const dy = other.y - e.y;
          if (Math.hypot(dx, dy) <= e.horizonFieldR + 35) {
            this.damageHostileEnemy(other, 2, dx >= 0 ? 1 : -1, 'Z-22 SINGULARITY SURGE');
            other.vy = -260;
          }
        }
      }
    }
  }

  private launchHackedGlaiveBoomerang(e: EnemyEntity, input: InputState, chargeFrac: number): void {
    if (e.glaiveBoomerangs.length >= 2) return;
    const iy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const charge = clamp(chargeFrac, 0, 1);
    const throwDist = 155 + charge * 405; // 155px quick tap -> 560px full charge!
    this.hackActionCd = 0.32;
    this.hackBattery = Math.max(0, this.hackBattery - 0.38);
    const curveSign: 1 | -1 = iy < 0 ? -1 : iy > 0 ? 1 : e.surface > 0 ? -1 : 1;
    const worldW = this.level.cols * TILE_SIZE;
    const worldH = this.level.rows * TILE_SIZE;
    const apexX = clamp(e.x + e.facing * throwDist, TILE_SIZE + 36, worldW - TILE_SIZE - 36);
    const apexY = clamp(
      e.y + (iy !== 0 ? iy * (80 + charge * 85) : curveSign * 26),
      TILE_SIZE + 36,
      worldH - TILE_SIZE - 36
    );
    const ctrlX = (e.x + apexX) * 0.52;
    const ctrlY = clamp((e.y + apexY) * 0.5 + curveSign * (82 + charge * 54), TILE_SIZE + 30, worldH - TILE_SIZE - 30);
    const outDur = 0.32 + charge * 0.28;
    const retDur = 0.36 + charge * 0.28;
    e.glaiveArmed = false;
    e.glaiveCharge = 0;
    e.glaiveCradleVel += 220;
    e.glaiveLeanVel -= 3.2 * e.facing;
    e.glaiveBoomerangs.push({
      x: e.x,
      y: e.y,
      startX: e.x,
      startY: e.y,
      ctrlX,
      ctrlY,
      apexX,
      apexY,
      vx: 0,
      vy: 0,
      curveSign,
      scale: 1.04 + charge * 0.16,
      spin: 0,
      state: 'OUTBOUND',
      delayTimer: 0,
      t: 0,
      outDur,
      apexTimer: 0.14,
      apexNotified: false,
      retDur,
      retCtrlOffset: -curveSign * (76 + charge * 54),
      isCyan: true,
      freezeTimer: 0,
      freezeMax: 2.8,
      life: 3.4,
      trail: [],
    });
    this.audio?.glaiveThrow(charge > 0.72);
    this.addShockwave(e.x, e.y, 56 + charge * 36, '#38f9d7', 360);
    this.spawnParticles(e.x, e.y, 12 + Math.round(charge * 8), '#38f9d7', 190, 0.32, 3.2, 0);
  }

  private reflectProjectileFromShield(
    shield: EnemyEntity,
    px: number,
    py: number,
    inVx: number,
    inVy: number
  ): void {
    const spd = Math.hypot(inVx, inVy);
    let rvx = shield.facing * 780;
    let rvy = 0;
    if (spd > 20) {
      rvx = (-inVx / spd) * 780;
      rvy = (-inVy / spd) * 780;
    }
    shield.blockFlash = 0.38;
    shield.blockRipple = 1.0;
    this.audio?.armoredParry();
    this.addShockwave(px, py, 64, '#38f9d7', 380);
    this.spawnParticles(px, py, 14, '#38f9d7', 210, 0.32, 3.3, 0);
    this.hackBolts.push({
      x: px + Math.sign(rvx || shield.facing) * 10,
      y: py,
      vx: rvx,
      vy: rvy,
      life: 1.9,
      maxLife: 1.9,
      radius: 9,
      sourceId: shield.id,
      label: 'SH-05 AEGIS MIRROR',
      trail: [{ x: px, y: py }],
    });
  }

  private clipRayAgainstShieldBulwarks(
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): { x: number; y: number; shield: EnemyEntity | null } {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) return { x: x2, y: y2, shield: null };
    let bestT = 1;
    let hitShield: EnemyEntity | null = null;
    for (const s of this.enemies) {
      if (!s.alive || s.kind !== 'shield') continue;
      if (s.id !== this.hackedEnemyId && s.shieldBulwarkTimer <= 0) continue;
      const sx = s.x + s.facing * 12;
      const sy = s.y;
      const proj = clamp(((sx - x1) * dx + (sy - y1) * dy) / lenSq, 0, 1);
      const cx = x1 + dx * proj;
      const cy = y1 + dy * proj;
      if (Math.hypot(cx - sx, cy - sy) <= 30 && proj < bestT) {
        bestT = proj;
        hitShield = s;
      }
    }
    if (hitShield) {
      const hx = x1 + dx * bestT;
      const hy = y1 + dy * bestT;
      hitShield.blockFlash = Math.max(hitShield.blockFlash, 0.14);
      hitShield.blockRipple = Math.max(hitShield.blockRipple, 0.65);
      return { x: hx, y: hy, shield: hitShield };
    }
    return { x: x2, y: y2, shield: null };
  }

  private scanDredgeOppSurface(col: number, surfaceY: number, surface: 1 | -1): number | null {
    const startRow = clamp(
      Math.floor((surfaceY - surface * 24) / TILE_SIZE),
      0,
      this.level.rows - 1
    );
    for (let step = 1; step < this.level.rows; step++) {
      const r = startRow - surface * step;
      if (r < 0 || r >= this.level.rows) break;
      if (this.isTileSolid(col, r, false)) {
        return surface > 0 ? (r + 1) * TILE_SIZE : r * TILE_SIZE;
      }
    }
    return null;
  }

  public previewPrismBeam(
    startX: number,
    startY: number,
    startAng: number
  ): Array<{ x1: number; y1: number; x2: number; y2: number }> {
    const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const worldW = this.level.cols * TILE_SIZE;
    const worldH = this.level.rows * TILE_SIZE;
    let ox = startX;
    let oy = startY;
    let dx = Math.cos(startAng);
    let dy = Math.sin(startAng);
    const step = 10;

    for (let bounce = 0; bounce < 3; bounce++) {
      let lx = ox;
      let ly = oy;
      let prevC = Math.floor(ox / TILE_SIZE);
      let prevR = Math.floor(oy / TILE_SIZE);
      let hitWall = false;
      const maxLen = bounce === 0 ? 480 : 340;
      for (let d = step; d <= maxLen; d += step) {
        const nx = ox + dx * d;
        const ny = oy + dy * d;
        if (nx <= TILE_SIZE || nx >= worldW - TILE_SIZE || ny <= TILE_SIZE || ny >= worldH - TILE_SIZE) {
          segments.push({ x1: ox, y1: oy, x2: lx, y2: ly });
          hitWall = true;
          if (nx <= TILE_SIZE || nx >= worldW - TILE_SIZE) dx = -dx;
          if (ny <= TILE_SIZE || ny >= worldH - TILE_SIZE) dy = -dy;
          ox = lx;
          oy = ly;
          break;
        }
        const c = Math.floor(nx / TILE_SIZE);
        const r = Math.floor(ny / TILE_SIZE);
        if (this.tiles[r]?.[c] !== TileType.CRACK && this.isTileSolid(c, r, false)) {
          segments.push({ x1: ox, y1: oy, x2: lx, y2: ly });
          hitWall = true;
          if (c !== prevC && r !== prevR) {
            if (this.isTileSolid(c, prevR, false)) dx = -dx;
            else dy = -dy;
          } else if (c !== prevC) {
            dx = -dx;
          } else {
            dy = -dy;
          }
          ox = lx;
          oy = ly;
          break;
        }
        lx = nx;
        ly = ny;
        prevC = c;
        prevR = r;
      }
      if (!hitWall) {
        segments.push({ x1: ox, y1: oy, x2: lx, y2: ly });
        break;
      }
    }
    return segments;
  }

  private fireHackedPrismBeam(
    e: EnemyEntity,
    startX: number,
    startY: number,
    startAng: number,
    hitSwitches = new Set<number>(),
    hitEnemies = new Set<string>(),
    beamDuration = 0.38
  ): void {
    const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const worldW = this.level.cols * TILE_SIZE;
    const worldH = this.level.rows * TILE_SIZE;
    let ox = startX;
    let oy = startY;
    let dx = Math.cos(startAng);
    let dy = Math.sin(startAng);
    const step = 8;
    let energizedCircuit = false;

    for (let bounce = 0; bounce < 3; bounce++) {
      let lx = ox;
      let ly = oy;
      let prevC = Math.floor(ox / TILE_SIZE);
      let prevR = Math.floor(oy / TILE_SIZE);
      let hitWall = false;
      const maxLen = bounce === 0 ? 520 : 380;
      for (let d = step; d <= maxLen; d += step) {
        const nx = ox + dx * d;
        const ny = oy + dy * d;
        if (nx <= TILE_SIZE || nx >= worldW - TILE_SIZE || ny <= TILE_SIZE || ny >= worldH - TILE_SIZE) {
          segments.push({ x1: ox, y1: oy, x2: lx, y2: ly });
          hitWall = true;
          if (nx <= TILE_SIZE || nx >= worldW - TILE_SIZE) dx = -dx;
          if (ny <= TILE_SIZE || ny >= worldH - TILE_SIZE) dy = -dy;
          ox = lx;
          oy = ly;
          break;
        }
        const c = Math.floor(nx / TILE_SIZE);
        const r = Math.floor(ny / TILE_SIZE);
        const cellIdx = r * this.level.cols + c;

        // Shatter Cracked Walls right through the beam path!
        if (this.tiles[r]?.[c] === TileType.CRACK) {
          this.shatterCrackedAt(c, r);
        }

        // Photovoltaic Optical Power Relay: laser energizes any Wire, Capacitor, E-Gate or Energy Bridge it hits for 5.5s!
        const wt = this.wires[r]?.[c] ?? WireType.NONE;
        const tt = this.tiles[r]?.[c] ?? TileType.AIR;
        if (wt !== WireType.NONE || tt === TileType.E_GATE || tt === TileType.BRIDGE) {
          this.hackPowerNodes.set(cellIdx, 5.5);
          if (wt === WireType.CAPACITOR) this.capacitorCharges.set(cellIdx, 1.0);
          energizedCircuit = true;
        }

        // Flip ON/OFF & Wire switches (once per firing cycle)
        if (!hitSwitches.has(cellIdx)) {
          if (tt === TileType.SWITCH_TRIG) {
            hitSwitches.add(cellIdx);
            this.switchToggleCd = 0;
            this.triggerSwitchBlocks(c, r);
          }
          if (wt === WireType.SWITCH) {
            hitSwitches.add(cellIdx);
            if (this.activeSwitches.has(cellIdx)) this.activeSwitches.delete(cellIdx);
            else this.activeSwitches.add(cellIdx);
            this.recomputeWiring();
            this.audio?.powerUp();
            this.addShockwave((c + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 96, '#38f9d7', 420);
          }
        }

        // Slice hostile enemies along beam
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id || hitEnemies.has(other.id)) continue;
          if (Math.hypot(other.x - nx, other.y - ny) < other.radius + 16) {
            hitEnemies.add(other.id);
            this.damageHostileEnemy(other, 2, dx >= 0 ? 1 : -1, 'L-14 PHOTOVOLTAIC BEAM');
          }
        }

        if (this.isTileSolid(c, r, false)) {
          segments.push({ x1: ox, y1: oy, x2: lx, y2: ly });
          if (Math.random() < 0.35) {
            this.spawnParticles(lx, ly, 3, '#38f9d7', 160, 0.24, 2.8, 0);
          }
          hitWall = true;
          if (c !== prevC && r !== prevR) {
            if (this.isTileSolid(c, prevR, false)) dx = -dx;
            else dy = -dy;
          } else if (c !== prevC) {
            dx = -dx;
          } else {
            dy = -dy;
          }
          ox = lx;
          oy = ly;
          break;
        }
        lx = nx;
        ly = ny;
        prevC = c;
        prevR = r;
      }
      if (!hitWall) {
        segments.push({ x1: ox, y1: oy, x2: lx, y2: ly });
        break;
      }
    }

    if (energizedCircuit) this.recomputeWiring();
    this.hackBeams = [{ segments, life: beamDuration, maxLife: beamDuration }];
  }

  private updateHackedEnemy(e: EnemyEntity, dt: number, input: InputState): void {
    const ix = this.outcome === 'none' ? (input.right ? 1 : 0) - (input.left ? 1 : 0) : 0;
    const iy = this.outcome === 'none' ? (input.down ? 1 : 0) - (input.up ? 1 : 0) : 0;
    if (ix !== 0) e.facing = ix > 0 ? 1 : -1;

    if (
      e.kind === 'drone' ||
      e.kind === 'blinker' ||
      e.kind === 'parasite' ||
      e.kind === 'alarm' ||
      e.kind === 'magnet' ||
      e.kind === 'lens' ||
      e.kind === 'horizon'
    ) {
      const lensFiring = e.kind === 'lens' && e.state === 'fire';
      const spd =
        e.kind === 'drone'
          ? 295
          : e.kind === 'alarm'
          ? 285
          : e.kind === 'magnet'
          ? 270
          : e.kind === 'horizon'
          ? 255
          : e.kind === 'parasite'
          ? 255
          : e.kind === 'lens'
          ? 235
          : 240;
      const tvx = lensFiring ? 0 : ix * spd;
      const tvy = lensFiring ? 0 : iy * spd;
      e.vx += (tvx - e.vx) * Math.min(1, dt * 11);
      e.vy += (tvy - e.vy) * Math.min(1, dt * 11);

      const nx = e.x + e.vx * dt;
      const sideCol = Math.floor((nx + Math.sign(e.vx) * 20) / TILE_SIZE);
      const curRow = Math.floor(e.y / TILE_SIZE);
      if (!this.isTileSolid(sideCol, curRow, false)) e.x = nx;
      else e.vx = 0;

      const ny = e.y + e.vy * dt;
      const vertRow = Math.floor((ny + Math.sign(e.vy) * 20) / TILE_SIZE);
      const curCol = Math.floor(e.x / TILE_SIZE);
      if (!this.isTileSolid(curCol, vertRow, false)) e.y = ny;
      else e.vy = 0;

      if (
        e.kind === 'drone' ||
        e.kind === 'parasite' ||
        e.kind === 'alarm' ||
        e.kind === 'magnet' ||
        e.kind === 'lens' ||
        e.kind === 'horizon'
      ) {
        e.baseX = e.x;
        e.baseY = e.y;
      }
      if (e.kind === 'drone') {
        if (ix !== 0 || iy !== 0) {
          const targetAng = Math.atan2(iy, ix);
          const diff = Math.atan2(Math.sin(targetAng - e.aimAngle), Math.cos(targetAng - e.aimAngle));
          e.aimAngle += diff * Math.min(1, dt * 14);
        }
      } else if (e.kind === 'alarm') {
        e.rotorAngle += dt * 11.5;
        e.shellOpen += (0 - e.shellOpen) * Math.min(1, dt * 5);
        e.aimAngle = Math.PI * 0.5 + ix * 0.35;
      } else if (e.kind === 'magnet') {
        e.rotorAngle += dt * (input.magnetAttract || input.magnetRepel ? 13 : 7.2);
        e.ringAngle2 -= dt * (input.magnetAttract || input.magnetRepel ? 10 : 5.4);
        e.timer = Math.max(0, e.timer - dt);
        if (input.magnetAttract) e.shellOpen += (-6 - e.shellOpen) * Math.min(1, dt * 10);
        else if (input.magnetRepel) e.shellOpen += (11 - e.shellOpen) * Math.min(1, dt * 10);
        else e.shellOpen += (0 - e.shellOpen) * Math.min(1, dt * 6);
        // Continuous dipole pull/push when holding [X] or [V]
        if (input.magnetAttract || input.magnetRepel) {
          const dirSign = input.magnetAttract ? 1 : -1;
          for (const c of this.crates) {
            if (c.dockedPlateId) continue;
            const dx = e.x - c.x;
            const dy = e.y - c.y;
            const d = Math.hypot(dx, dy);
            if (d > 24 && d < 460) {
              c.vx = clamp(c.vx + (dx / d) * dirSign * 1100 * dt, -390, 390);
              c.vy = clamp(c.vy + (dy / d) * dirSign * 920 * dt, -350, 350);
            }
          }
          const pdx = e.x - this.player.x;
          const pdy = e.y - this.player.y;
          const pd = Math.hypot(pdx, pdy);
          if (pd > 36 && pd < 460) {
            this.moveEntityClamped(
              this.player,
              (pdx / pd) * dirSign * 220 * dt,
              (pdy / pd) * dirSign * 140 * dt,
              false
            );
          }
        }
      } else if (e.kind === 'lens') {
        e.rotorAngle += dt * (lensFiring ? 5.0 : 2.2);
        e.shellOpen += ((lensFiring ? 9 : 0) - e.shellOpen) * Math.min(1, dt * 8);
        if (ix !== 0 || iy !== 0) {
          const targetAng = Math.atan2(iy, ix);
          const diff = Math.atan2(Math.sin(targetAng - e.aimAngle), Math.cos(targetAng - e.aimAngle));
          const maxTurn = (lensFiring ? 3.2 : 12) * dt;
          e.aimAngle += clamp(diff, -maxTurn, maxTurn);
        }
        if (lensFiring) {
          e.timer -= dt;
          this.fireHackedPrismBeam(e, e.x, e.y, e.aimAngle, this.lensBeamHitSwitches, this.lensBeamHitEnemies, 0.14);
          if (e.timer <= 0) {
            e.state = 'active';
            e.timer = 0;
          }
        }
        for (let i = 0; i < e.mirrors.length; i++) {
          const a = e.rotorAngle + i * Math.PI;
          const tx = e.x + Math.cos(a) * 58;
          const ty = e.y + Math.sin(a) * 40;
          e.mirrors[i].x += (tx - e.mirrors[i].x) * Math.min(1, dt * 10);
          e.mirrors[i].y += (ty - e.mirrors[i].y) * Math.min(1, dt * 10);
          e.mirrors[i].rot = a + Math.PI * 0.5;
          e.mirrors[i].locked = lensFiring;
        }
      } else if (e.kind === 'horizon') {
        e.horizonTargetX = e.x;
        e.horizonTargetY = e.y;
        e.horizonOuterRot += dt * 2.1;
        e.horizonInnerRot -= dt * 3.1;
        e.horizonGateAngle = (e.horizonGateAngle + dt * 1.1) % (Math.PI * 2);
        e.horizonRingExpand += (0 - e.horizonRingExpand) * Math.min(1, dt * 6);
        e.horizonInvertedTimer = 0;
        e.horizonGateLockedTimer = 0;
        // Zero-G Carry Field: floats crates gently inside Horizon's bubble as it flies!
        for (const c of this.crates) {
          if (c.dockedPlateId) continue;
          const d = Math.hypot(c.x - e.x, c.y - e.y);
          if (d <= e.horizonFieldR) {
            c.vy *= Math.exp(-dt * 4);
            c.vx += (e.vx - c.vx) * Math.min(1, dt * 3.5);
            c.vy += (e.vy - c.vy) * Math.min(1, dt * 3.5);
          }
        }
      }
    } else if (e.kind === 'coil') {
      // W-15 Serpentine Harpoon: agile 360° slither + blazing 980px/s Hyper Harpoon Launch!
      const worldW = this.level.cols * TILE_SIZE;
      const worldH = this.level.rows * TILE_SIZE;
      if (e.coilSegs.length !== 5) {
        e.coilSegs = [];
        for (let i = 0; i < 5; i++) e.coilSegs.push({ x: e.x - i * 21, y: e.y, ang: 0 });
      }
      if (e.state === 'strike') {
        e.timer -= dt;
        const moveDx = e.vx * dt;
        const moveDy = e.vy * dt;
        const subSteps = Math.max(1, Math.ceil(Math.hypot(moveDx, moveDy) / 10));
        let hitWall = false;
        for (let st = 0; st < subSteps; st++) {
          const nx = e.x + moveDx / subSteps;
          const ny = e.y + moveDy / subSteps;
          const c = clamp(Math.floor(nx / TILE_SIZE), 0, this.level.cols - 1);
          const r = clamp(Math.floor(ny / TILE_SIZE), 0, this.level.rows - 1);
          const out = nx < TILE_SIZE + 12 || nx > worldW - TILE_SIZE - 12 || ny < TILE_SIZE + 12 || ny > worldH - TILE_SIZE - 12;
          if (this.tiles[r]?.[c] === TileType.CRACK) {
            this.shatterCrackedAt(c, r);
          }
          if (out || this.isTileSolid(c, r, false)) {
            hitWall = true;
            break;
          }
          e.x = nx;
          e.y = ny;
          this.toggleSwitchesNearby(e.x, e.y, 40);
          for (const other of this.enemies) {
            if (!other.alive || other.id === e.id) continue;
            if (Math.hypot(other.x - e.x, other.y - e.y) < other.radius + 28) {
              this.damageHostileEnemy(other, 2, e.vx >= 0 ? 1 : -1, 'W-15 HYPER HARPOON');
            }
          }
        }
        e.ribbon.unshift({ x: e.x, y: e.y });
        if (e.ribbon.length > 14) e.ribbon.pop();
        if (hitWall || e.timer <= 0) {
          e.state = 'active';
          e.vx = 0;
          e.vy = 0;
          this.audio?.coilAnchor();
          this.addShockwave(e.x, e.y, 82, '#38f9d7', 400);
          this.spawnParticles(e.x, e.y, 14, '#38f9d7', 200, 0.34, 3.2, 0);
        }
      } else {
        if (e.ribbon.length > 0) e.ribbon.pop();
        const spd = 285;
        e.vx += (ix * spd - e.vx) * Math.min(1, dt * 11);
        e.vy += (iy * spd - e.vy) * Math.min(1, dt * 11);
        const nx = e.x + e.vx * dt;
        if (!this.isTileSolid(Math.floor((nx + Math.sign(e.vx) * 20) / TILE_SIZE), Math.floor(e.y / TILE_SIZE), false)) {
          e.x = nx;
        } else {
          e.vx = 0;
        }
        const ny = e.y + e.vy * dt;
        if (!this.isTileSolid(Math.floor(e.x / TILE_SIZE), Math.floor((ny + Math.sign(e.vy) * 20) / TILE_SIZE), false)) {
          e.y = ny;
        } else {
          e.vy = 0;
        }
        if (ix !== 0 || iy !== 0) {
          const targetAng = Math.atan2(iy, ix);
          const diff = Math.atan2(Math.sin(targetAng - e.strikeAngle), Math.cos(targetAng - e.strikeAngle));
          e.strikeAngle += diff * Math.min(1, dt * 14);
        }
      }
      e.baseX = e.x;
      e.baseY = e.y;
      e.coilSegs[0].x = e.x;
      e.coilSegs[0].y = e.y;
      e.coilSegs[0].ang = e.strikeAngle;
      for (let i = 1; i < e.coilSegs.length; i++) {
        const prev = e.coilSegs[i - 1];
        const curr = e.coilSegs[i];
        const sdx = curr.x - prev.x;
        const sdy = curr.y - prev.y;
        const d = Math.hypot(sdx, sdy) || 0.001;
        curr.x = prev.x + (sdx / d) * 21;
        curr.y = prev.y + (sdy / d) * 21;
        curr.ang = Math.atan2(prev.y - curr.y, prev.x - curr.x);
      }
    } else if (e.kind === 'turret') {
      // T-03 Mounted Siege Turret: stationary mount with crisp 360° barrel aiming!
      e.vx = 0;
      e.vy = 0;
      e.recoil = Math.max(0, e.recoil - dt * 5.2);
      if (ix !== 0 || iy !== 0) {
        const targetAng = Math.atan2(iy, ix);
        const diff = Math.atan2(Math.sin(targetAng - e.aimAngle), Math.cos(targetAng - e.aimAngle));
        const maxTurn = 8.5 * dt;
        e.aimAngle += clamp(diff, -maxTurn, maxTurn);
      }
    } else if (e.kind === 'cutter') {
      // C-13 Surface Reaper: fast floor/ceiling glide + blazing 720px/s Cyan Saw Slash!
      e.bladeAngle += dt * e.bladeSpeed;
      if (e.state === 'slash') {
        e.bladeSpeed = 34;
        e.timer -= dt;
        this.shatterCrackedNearby(e.x + Math.sign(e.vx) * 20, e.y + Math.sign(e.vy) * 20, 30);
        this.toggleSwitchesNearby(e.x, e.y, 44);
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          if (Math.hypot(other.x - e.x, other.y - e.y) < other.radius + 32) {
            this.damageHostileEnemy(other, 2, e.vx >= 0 ? 1 : -1, 'C-13 SAW SLASH');
          }
        }
        const nx = e.x + e.vx * dt;
        const ny = e.y + e.vy * dt;
        const cNext = clamp(Math.floor((nx + Math.sign(e.vx) * 18) / TILE_SIZE), 0, this.level.cols - 1);
        const rNext = clamp(Math.floor((ny + Math.sign(e.vy) * 18) / TILE_SIZE), 0, this.level.rows - 1);
        let hitStop = false;
        if (this.tiles[rNext]?.[cNext] === TileType.CRACK) {
          this.shatterCrackedAt(cNext, rNext);
          e.x = nx;
          e.y = ny;
        } else if (!this.isTileSolid(cNext, rNext, false)) {
          e.x = nx;
          e.y = ny;
        } else {
          hitStop = true;
        }
        e.ribbon.unshift({ x: e.x, y: e.y });
        if (e.ribbon.length > 14) e.ribbon.pop();
        if (hitStop || e.timer <= 0) {
          e.state = 'active';
          e.vx = 0;
          e.vy = 0;
        }
      } else {
        e.bladeSpeed += ((ix !== 0 ? 18 : 8) - e.bladeSpeed) * Math.min(1, dt * 8);
        e.bladeSpread += (0 - e.bladeSpread) * Math.min(1, dt * 8);
        if (e.ribbon.length > 0) e.ribbon.pop();
        const glideSpd = 315;
        e.vx += (ix * glideSpd - e.vx) * Math.min(1, dt * 11);
        const nx = e.x + e.vx * dt;
        const sideCol = clamp(Math.floor((nx + Math.sign(e.vx) * 22) / TILE_SIZE), 0, this.level.cols - 1);
        const curRow = clamp(Math.floor(e.y / TILE_SIZE), 0, this.level.rows - 1);
        if (sideCol > 0 && sideCol < this.level.cols - 1 && !this.isTileSolid(sideCol, curRow, false)) {
          e.x = nx;
        } else {
          e.vx = 0;
        }
        e.y += (e.baseY - e.y) * Math.min(1, dt * 7);
      }
    } else if (e.kind === 'glaive') {
      // R-29 Glaive: platformer movement + [Space] jump + Hold [Shift] charge boomerang distance + W/S live curve steering!
      const glideSpd = 275;
      e.vx += (ix * glideSpd - e.vx) * Math.min(1, dt * 10);
      const nx = e.x + e.vx * dt;
      const sideCol = clamp(Math.floor((nx + Math.sign(e.vx) * 22) / TILE_SIZE), 0, this.level.cols - 1);
      const curRow = clamp(Math.floor(e.y / TILE_SIZE), 0, this.level.rows - 1);
      if (sideCol > 0 && sideCol < this.level.cols - 1 && !this.isTileSolid(sideCol, curRow, false)) {
        e.x = nx;
      } else {
        e.vx = 0;
      }

      // Real platformer gravity & solid floor/ceiling collision for Glaive jumping!
      e.vy = clamp(e.vy + 1280 * dt, -680, 720);
      const ny = e.y + e.vy * dt;
      const headRow = Math.floor((ny - 20) / TILE_SIZE);
      const footRow = Math.floor((ny + 20) / TILE_SIZE);
      const midCol = clamp(Math.floor(e.x / TILE_SIZE), 0, this.level.cols - 1);
      if (e.vy < 0 && this.isTileSolid(midCol, headRow, false)) {
        e.y = (headRow + 1) * TILE_SIZE + 20;
        e.vy = 20;
      } else if (e.vy >= 0 && this.isHackedUnitFloorTile(midCol, footRow, e.y + 20)) {
        e.floorY = footRow * TILE_SIZE;
        e.y = e.floorY - 20;
        e.vy = 0;
        if (this.tiles[footRow]?.[midCol] === TileType.BRIDGE_DECK) {
          this.bridgeSagMap.set(footRow * this.level.cols + midCol, 4.5);
        }
      } else {
        e.y = ny;
      }
      e.baseX = e.x;

      // Hold-to-charge [Shift] boomerang distance -> throw cleanly on release!
      if (input.dashHeld) {
        if (e.glaiveCharge > 0 || (e.glaiveBoomerangs.length < 2 && this.hackActionCd <= 0)) {
          e.glaiveCharge = clamp(e.glaiveCharge + dt / 0.85, 0.05, 1.0);
        }
      } else if (e.glaiveCharge > 0) {
        const chargeSnap = e.glaiveCharge;
        e.glaiveCharge = 0;
        this.launchHackedGlaiveBoomerang(e, input, chargeSnap);
      }

      e.glaiveArmed = e.glaiveBoomerangs.length === 0;
      const tgtCradle = e.glaiveCharge > 0 ? 5.5 * e.glaiveCharge : e.glaiveArmed ? 0 : 4.2;
      e.glaiveCradleVel += ((tgtCradle - e.glaiveCradleSpread) * 210 - e.glaiveCradleVel * 12) * dt;
      e.glaiveCradleSpread = clamp(e.glaiveCradleSpread + e.glaiveCradleVel * dt, -2, 11);
      e.glaiveLeanVel += ((ix * 0.14 - e.glaiveLean) * 160 - e.glaiveLeanVel * 12) * dt;
      e.glaiveLean = clamp(e.glaiveLean + e.glaiveLeanVel * dt, -0.45, 0.45);

      // Advance friendly cyan boomerangs — W/S steers live outbound curve around obstacles!
      const worldH = this.level.rows * TILE_SIZE;
      for (let i = e.glaiveBoomerangs.length - 1; i >= 0; i--) {
        const bm = e.glaiveBoomerangs[i];
        bm.isCyan = true;
        bm.spin -= dt * 24;
        if (bm.state === 'OUTBOUND') {
          if (iy !== 0) {
            bm.ctrlY = clamp(bm.ctrlY + iy * 260 * dt, TILE_SIZE + 28, worldH - TILE_SIZE - 28);
            bm.apexY = clamp(bm.apexY + iy * 220 * dt, TILE_SIZE + 28, worldH - TILE_SIZE - 28);
          }
          bm.t += dt / bm.outDur;
          const u = clamp(bm.t, 0, 1);
          const ease = 1 - Math.pow(1 - u, 1.5);
          const inv = 1 - ease;
          bm.x = inv * inv * bm.startX + 2 * inv * ease * bm.ctrlX + ease * ease * bm.apexX;
          bm.y = inv * inv * bm.startY + 2 * inv * ease * bm.ctrlY + ease * ease * bm.apexY;
          if (bm.t >= 1) {
            bm.state = 'APEX';
            this.audio?.glaiveApex();
            this.addShockwave(bm.x, bm.y, 44, '#38f9d7', 280);
          }
        } else if (bm.state === 'APEX') {
          bm.apexTimer -= dt;
          if (bm.apexTimer <= 0) {
            bm.state = 'RETURN';
            bm.t = 0;
            bm.startX = bm.x;
            bm.startY = bm.y;
          }
        } else {
          bm.t += dt / bm.retDur;
          const u = clamp(bm.t, 0, 1);
          const ease = Math.pow(u, 1.2);
          const inv = 1 - ease;
          const rcX = (bm.startX + e.x) * 0.5;
          const rcY = (bm.startY + e.y) * 0.5 + bm.retCtrlOffset;
          bm.x = inv * inv * bm.startX + 2 * inv * ease * rcX + ease * ease * e.x;
          bm.y = inv * inv * bm.startY + 2 * inv * ease * rcY + ease * ease * e.y;
          if (u >= 0.96 || Math.hypot(bm.x - e.x, bm.y - e.y) < 24) {
            this.audio?.glaiveCatch();
            e.glaiveCradleVel -= 140;
            e.glaiveBoomerangs.splice(i, 1);
            continue;
          }
        }
        bm.trail.unshift({ x: bm.x, y: bm.y });
        if (bm.trail.length > 12) bm.trail.pop();

        // Friendly boomerang interactions along its curved flight path
        this.shatterCrackedNearby(bm.x, bm.y, 26);
        this.toggleSwitchesNearby(bm.x, bm.y, 32);
        for (const c of this.crates) {
          if (!c.dockedPlateId && Math.hypot(c.x - bm.x, c.y - bm.y) < 42) {
            c.vx = clamp(c.vx + e.facing * 260, -300, 300);
          }
        }
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          if (Math.hypot(other.x - bm.x, other.y - bm.y) < other.radius + 26) {
            this.damageHostileEnemy(other, 2, e.facing, 'R-29 CYAN GLAIVE');
          }
        }
      }
    } else if (e.kind === 'manta') {
      // H-12 Manta: agile 360° hydro swim inside Deep Water + ballistic breach glide in air!
      const curC = clamp(Math.floor(e.x / TILE_SIZE), 0, this.level.cols - 1);
      const curR = clamp(Math.floor(e.y / TILE_SIZE), 0, this.level.rows - 1);
      const inWater = this.tiles[curR][curC] === TileType.WATER && !this.isWaterFrozen();

      if (inWater) {
        const swimSpd = 320;
        const isBreaching = Math.hypot(e.vx, e.vy) > swimSpd + 45;
        if (!isBreaching) {
          e.vx += (ix * swimSpd - e.vx) * Math.min(1, dt * 10);
          e.vy += (iy * swimSpd - e.vy) * Math.min(1, dt * 10);
          e.state = 'swim';
        } else {
          e.vx *= Math.exp(-dt * 2.8);
          e.vy *= Math.exp(-dt * 2.8);
        }
        e.wingSpread += (2 - e.wingSpread) * Math.min(1, dt * 8);
      } else {
        // Airborne glide / breach arc
        e.vx += (ix * 280 - e.vx) * Math.min(1, dt * 4.5);
        e.vy = clamp(e.vy + 760 * dt, -680, 620);
        e.wingSpread += (6 - e.wingSpread) * Math.min(1, dt * 8);
      }

      const speedNow = Math.hypot(e.vx, e.vy);
      const isBreachImpact = e.state === 'breach' || speedNow > 300;
      if (isBreachImpact) {
        this.shatterCrackedNearby(e.x + Math.sign(e.vx) * 20, e.y + Math.sign(e.vy) * 20, 26);
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          if (Math.hypot(other.x - e.x, other.y - e.y) < other.radius + 26) {
            this.damageHostileEnemy(other, 2, e.vx >= 0 ? 1 : -1, 'H-12 HYDRO BREACH');
          }
        }
      }

      const nx = e.x + e.vx * dt;
      const sideCol = Math.floor((nx + Math.sign(e.vx) * 20) / TILE_SIZE);
      const rowCheck = clamp(Math.floor(e.y / TILE_SIZE), 0, this.level.rows - 1);
      if (this.isTileSolid(sideCol, rowCheck, false)) {
        if (isBreachImpact && this.tiles[rowCheck]?.[sideCol] === TileType.CRACK) {
          this.shatterCrackedAt(sideCol, rowCheck);
          e.x = nx;
        } else {
          e.vx = 0;
        }
      } else {
        e.x = nx;
      }

      const ny = e.y + e.vy * dt;
      const vertRow = Math.floor((ny + Math.sign(e.vy) * 18) / TILE_SIZE);
      const colCheck = clamp(Math.floor(e.x / TILE_SIZE), 0, this.level.cols - 1);
      if (this.isTileSolid(colCheck, vertRow, false)) {
        if (isBreachImpact && this.tiles[vertRow]?.[colCheck] === TileType.CRACK) {
          this.shatterCrackedAt(colCheck, vertRow);
          e.y = ny;
        } else {
          e.vy = 0;
        }
      } else {
        e.y = ny;
      }

      // Smoothly update trailing 10-point ribbon spine
      if (e.spine.length === 10) {
        e.spine[0].x = e.x;
        e.spine[0].y = e.y;
        const segLen = 5.2;
        for (let i = 1; i < 10; i++) {
          const prev = e.spine[i - 1];
          const curr = e.spine[i];
          const sdx = curr.x - prev.x;
          const sdy = curr.y - prev.y;
          const d = Math.hypot(sdx, sdy) || 0.001;
          curr.x = prev.x + (sdx / d) * segLen;
          curr.y = prev.y + (sdy / d) * segLen;
        }
      }
    } else if (e.kind === 'dredge') {
      // D-30 Dredge: sub-surface glide on FLOOR or CEILING + breach up into the ceiling (W/Space/Shift) and back down (S/Space/Shift)!
      const glideSpd = 315;
      e.vx += (ix * glideSpd - e.vx) * Math.min(1, dt * 10);

      const nx = e.x + e.vx * dt;
      const sideCol = clamp(Math.floor((nx + Math.sign(e.vx) * 24) / TILE_SIZE), 0, this.level.cols - 1);
      const probeRow = clamp(Math.floor((e.dredgeSurfaceY - e.surface * 24) / TILE_SIZE), 0, this.level.rows - 1);
      const hostSolidRow = clamp(Math.floor((e.dredgeSurfaceY + e.surface * 16) / TILE_SIZE), 0, this.level.rows - 1);
      const nextCenterCol = clamp(Math.floor(nx / TILE_SIZE), 0, this.level.cols - 1);
      if (e.state === 'breach') {
        const airRow = clamp(Math.floor(e.y / TILE_SIZE), 0, this.level.rows - 1);
        if (sideCol > 0 && sideCol < this.level.cols - 1 && !this.isTileSolid(sideCol, airRow, false)) {
          e.x = nx;
        } else {
          e.vx = 0;
        }
      } else {
        if (
          sideCol > 0 &&
          sideCol < this.level.cols - 1 &&
          !this.isTileSolid(sideCol, probeRow, false) &&
          this.isTileSolid(nextCenterCol, hostSolidRow, false)
        ) {
          e.x = nx;
        } else {
          e.vx = 0;
        }
      }

      const curCol = clamp(Math.floor(e.x / TILE_SIZE), 0, this.level.cols - 1);
      e.dredgeOppSurfaceY = this.scanDredgeOppSurface(curCol, e.dredgeSurfaceY, e.surface);

      // Pressing W on floor (surface === 1) or S on ceiling (surface === -1) launches straight toward the opposite surface!
      if (e.state !== 'breach' && ((e.surface > 0 && input.up) || (e.surface < 0 && input.down))) {
        e.state = 'breach';
        e.vy = -e.surface * 760;
        e.vx = ix * 240;
        e.dredgeFinVel += 210;
        this.audio?.dredgeBreach(false);
        this.addShockwave(e.x, e.dredgeSurfaceY, 76, '#38f9d7', 380);
        this.spawnParticles(e.x, e.dredgeSurfaceY, 14, '#38f9d7', 200, 0.34, 3.2, 80);
      }

      const subY = e.dredgeSurfaceY + e.surface * 8;
      if (e.state === 'breach') {
        // Mild gravity when an opposite ceiling/floor exists so Dredge reliably plunges into high ceilings!
        const gravPull = e.dredgeOppSurfaceY !== null ? 210 * e.surface : 980 * e.surface;
        e.vy += gravPull * dt;
        const ny = e.y + e.vy * dt;
        const headCol = clamp(Math.floor(e.x / TILE_SIZE), 0, this.level.cols - 1);
        const headRow = clamp(Math.floor((ny + Math.sign(e.vy) * 18) / TILE_SIZE), 0, this.level.rows - 1);
        const returnedToSurface =
          (e.surface > 0 && e.vy > 0 && ny >= subY) || (e.surface < 0 && e.vy < 0 && ny <= subY);
        if (returnedToSurface) {
          e.y = subY;
          e.vy = 0;
          e.state = 'swim';
          this.audio?.dredgeDive();
        } else if (this.tiles[headRow]?.[headCol] === TileType.CRACK) {
          this.shatterCrackedAt(headCol, headRow);
          e.y = ny;
        } else if (e.vy * -e.surface > 0 && this.isTileSolid(headCol, headRow, false)) {
          // Plunge directly into the opposite solid CEILING or FLOOR surface!
          const newSurf: 1 | -1 = e.vy < 0 ? -1 : 1;
          const oldSurfY = e.dredgeSurfaceY;
          e.surface = newSurf;
          e.dredgeSurfaceY = newSurf < 0 ? (headRow + 1) * TILE_SIZE : headRow * TILE_SIZE;
          e.dredgeOppSurfaceY = oldSurfY;
          e.floorY = e.dredgeSurfaceY;
          e.y = e.dredgeSurfaceY + e.surface * 8;
          e.vy = 0;
          e.state = 'swim';
          this.audio?.dredgeDive();
          this.addShockwave(e.x, e.dredgeSurfaceY, 86, '#38f9d7', 400);
          this.spawnParticles(e.x, e.dredgeSurfaceY, 16, '#38f9d7', 210, 0.36, 3.2, 80);
        } else {
          e.y = ny;
        }
        e.dredgeAngle = Math.atan2(e.vy, e.vx || e.facing);
        e.dredgeFlipY = Math.cos(e.dredgeAngle) < 0 ? -1 : 1;
        // Breach body contact damages hostiles!
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          if (Math.hypot(other.x - e.x, other.y - e.y) < other.radius + 28) {
            this.damageHostileEnemy(other, 2, e.facing, 'D-30 SUB-BREACH');
          }
        }
      } else {
        e.y = subY;
        e.vy = 0;
        e.dredgeAngle = e.facing >= 0 ? 0 : Math.PI;
        e.dredgeFlipY = e.surface > 0 ? (e.facing >= 0 ? 1 : -1) : e.facing >= 0 ? -1 : 1;
      }

      e.dredgeTailWag = Math.sin(this.worldTime * 11) * 4.5;
      e.dredgeTrail.unshift({ x: e.x, y: e.state === 'breach' ? e.y : e.dredgeSurfaceY - e.surface * 3 });
      if (e.dredgeTrail.length > 10) e.dredgeTrail.pop();
      for (let i = e.dredgeCrossBlasts.length - 1; i >= 0; i--) {
        e.dredgeCrossBlasts[i].life -= dt;
        if (e.dredgeCrossBlasts[i].life <= 0) e.dredgeCrossBlasts.splice(i, 1);
      }
    } else if (e.kind === 'shooter') {
      const spd = 215;
      const tvx = ix * spd;
      e.vx += (tvx - e.vx) * Math.min(1, dt * 10);
      const nx = e.x + e.vx * dt;
      const sideCol = Math.floor((nx + Math.sign(e.vx) * 20) / TILE_SIZE);
      const curRow = Math.floor(e.y / TILE_SIZE);
      if (!this.isTileSolid(sideCol, curRow, false)) {
        e.x = nx;
      } else {
        e.vx = 0;
      }
      // Gravity settle onto nearest floor beneath R-08
      e.vy = clamp(e.vy + 1250 * dt, -520, 620);
      const ny = e.y + e.vy * dt;
      const footRow = Math.floor((ny + 24) / TILE_SIZE);
      const midCol = Math.floor(e.x / TILE_SIZE);
      if (e.vy >= 0 && this.isHackedUnitFloorTile(midCol, footRow, e.y + 24)) {
        e.floorY = footRow * TILE_SIZE;
        e.y = e.floorY - 24;
        e.vy = 0;
      } else {
        e.y = ny;
        e.floorY = e.y + 24;
      }
      // Aim pitch control with W/S (±28°)
      const maxRad = (28 * Math.PI) / 180;
      e.shooterAimPitch = clamp(e.shooterAimPitch + iy * 1.8 * dt, -maxRad, maxRad);
      e.shooterAimPitchTarget = e.shooterAimPitch;
      e.shooterHoverY = 8 + Math.sin(this.worldTime * 4.5) * 2.2;
      for (let ri = 0; ri < 3; ri++) {
        e.shooterRailFlash[ri] = Math.max(0, e.shooterRailFlash[ri] - dt * 8.0);
        e.shooterRailRecoil[ri] = Math.max(0, e.shooterRailRecoil[ri] - dt * 36);
      }
      e.shooterBodyPitch *= Math.exp(-dt * 9);
    } else {
      // Ground-based hacked units: sentinel, shield, jumper
      const maxSpd = e.kind === 'sentinel' ? 320 : e.kind === 'jumper' ? 265 : 190;
      const isRamming = (e.kind === 'sentinel' || e.kind === 'shield') && Math.abs(e.vx) > maxSpd + 40;
      if (e.kind === 'jumper') {
        // J-04 moves exclusively by rhythmic spring hops on A/D + full air steering!
        const footCheckRow = Math.floor((e.y + 24) / TILE_SIZE);
        const midCheckCol = Math.floor(e.x / TILE_SIZE);
        const groundedNow = this.isHackedUnitFloorTile(midCheckCol, footCheckRow, e.y + 22) && e.vy >= -5 && e.vy <= 25;
        e.timer = Math.max(0, e.timer - dt);
        if (groundedNow) {
          if (ix !== 0 && e.timer <= 0) {
            e.vy = -345;
            e.vx = ix * 255;
            e.scaleX = 0.84;
            e.scaleY = 1.2;
            e.timer = 0.06;
            this.audio?.jump();
            this.spawnParticles(e.x, e.y + 18, 6, '#38f9d7', 120, 0.22, 2.6, 90);
          } else if (ix === 0) {
            e.vx *= Math.exp(-dt * 14);
          }
        } else {
          // Smooth responsive mid-air steering during hops and Extra Hyper Leaps
          e.vx += (ix * maxSpd - e.vx) * Math.min(1, dt * 6.5);
        }
      } else if (!isRamming) {
        const tvx = ix * maxSpd;
        e.vx += (tvx - e.vx) * Math.min(1, dt * 11);
      } else {
        e.vx *= Math.exp(-dt * 4.5);
        // Active ramming shatters Cracked Walls & damages hostiles on contact!
        this.shatterCrackedNearby(e.x + Math.sign(e.vx) * 26, e.y, 26);
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          if (Math.hypot(other.x - e.x, other.y - e.y) < other.radius + 26) {
            this.damageHostileEnemy(
              other,
              2,
              Math.sign(e.vx) || e.facing,
              e.kind === 'shield' ? 'SH-05 AEGIS BASH' : 'S-04 RAM TACKLE'
            );
          }
        }
      }

      const nx = e.x + e.vx * dt;
      const sideCol = Math.floor((nx + Math.sign(e.vx) * 21) / TILE_SIZE);
      const curRow = Math.floor(e.y / TILE_SIZE);
      if (this.isTileSolid(sideCol, curRow, false)) {
        if (isRamming && this.tiles[curRow]?.[sideCol] === TileType.CRACK) {
          this.shatterCrackedAt(sideCol, curRow);
        } else {
          e.vx = 0;
        }
      } else {
        e.x = nx;
      }

      e.vy = clamp(e.vy + 1280 * dt, -900, 740);
      const ny = e.y + e.vy * dt;
      const headRow = Math.floor((ny - 22) / TILE_SIZE);
      const footRow = Math.floor((ny + 22) / TILE_SIZE);
      const midCol = Math.floor(e.x / TILE_SIZE);
      if (e.vy < 0 && this.isTileSolid(midCol, headRow, false)) {
        if (e.kind === 'jumper' && this.tiles[headRow]?.[midCol] === TileType.CRACK) {
          this.shatterCrackedAt(midCol, headRow);
        } else {
          e.vy = 20;
        }
      } else if (e.vy >= 0 && this.isHackedUnitFloorTile(midCol, footRow, e.y + 22)) {
        const landedFromAir = e.vy > 120;
        e.y = footRow * TILE_SIZE - 22;
        e.floorY = footRow * TILE_SIZE;
        e.vy = 0;
        if (this.tiles[footRow]?.[midCol] === TileType.BRIDGE_DECK) {
          this.bridgeSagMap.set(footRow * this.level.cols + midCol, 4.5);
        }
        if (e.kind === 'jumper' && landedFromAir) {
          e.scaleX = 1.22;
          e.scaleY = 0.78;
          e.timer = Math.max(e.timer, 0.06);
        }
      } else {
        e.y = ny;
      }

      if (e.kind === 'jumper') {
        e.scaleX += (1 - e.scaleX) * Math.min(1, dt * 10);
        e.scaleY += (1 - e.scaleY) * Math.min(1, dt * 10);
      } else if (e.kind === 'shield') {
        e.aegisPower = 1;
        e.shieldParryTimer = Math.max(0, e.shieldParryTimer - dt);
        // Front Aegis blocks incoming hostile projectiles — and REFLECTS them as Cyan Mirror Bolts during Parry!
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
          const pr = this.projectiles[i];
          if (Math.hypot(pr.x - (e.x + e.facing * 20), pr.y - e.y) < 38) {
            if (e.shieldParryTimer > 0) {
              this.reflectProjectileFromShield(e, pr.x, pr.y, pr.vx, pr.vy);
            } else {
              e.blockFlash = 0.28;
              e.blockRipple = 1.0;
              this.audio?.armoredParry();
              this.spawnParticles(pr.x, pr.y, 8, '#38f9d7', 160, 0.25, 2.8, 0);
            }
            this.projectiles.splice(i, 1);
          }
        }
      }
    }

    // Carry any grounded hacked robot standing on a Conveyor belt
    this.applyConveyorToEnemy(e, dt);

    // Asymmetric hacked-unit crate pushing: only heavy/solid/force units can shove heavy crates on contact!
    if (this.canEnemyPushCrates(e.kind)) {
      for (const c of this.crates) {
        if (c.dockedPlateId) continue;
        const dx = c.x - e.x;
        const dy = c.y - e.y;
        const ox = 24 + c.w * 0.5 - Math.abs(dx);
        const oy = 22 + c.h * 0.5 - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          const s = Math.sign(dx) || e.facing;
          c.vx = clamp(c.vx + s * 280 * dt * 8, -280, 280);
          this.moveEntityClamped(c, s * Math.min(ox, 9), 0, false);
        }
      }
    }
    const ec = clamp(Math.floor(e.x / TILE_SIZE), 0, this.level.cols - 1);
    const er = clamp(Math.floor(e.y / TILE_SIZE), 0, this.level.rows - 1);
    if (this.tiles[er][ec] === TileType.SWITCH_TRIG) {
      this.triggerSwitchBlocks(ec, er);
    }
  }

  private updateHackBolts(dt: number): void {
    for (let i = this.hackBolts.length - 1; i >= 0; i--) {
      const b = this.hackBolts[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.trail.unshift({ x: b.x, y: b.y });
      if (b.trail.length > 7) b.trail.pop();

      const col = Math.floor(b.x / TILE_SIZE);
      const row = Math.floor(b.y / TILE_SIZE);
      if (b.life <= 0 || col < 0 || col >= this.level.cols || row < 0 || row >= this.level.rows) {
        this.hackBolts.splice(i, 1);
        continue;
      }

      const tile = this.tiles[row][col];
      if (tile === TileType.SWITCH_TRIG) {
        this.triggerSwitchBlocks(col, row);
        this.spawnParticles(b.x, b.y, 10, '#38f9d7', 160, 0.28, 3.0, 0);
        this.hackBolts.splice(i, 1);
        continue;
      }
      if (this.wires[row]?.[col] === WireType.SWITCH) {
        const wIdx = row * this.level.cols + col;
        if (this.activeSwitches.has(wIdx)) this.activeSwitches.delete(wIdx);
        else this.activeSwitches.add(wIdx);
        this.recomputeWiring();
        this.audio?.powerUp();
        this.addShockwave((col + 0.5) * TILE_SIZE, (row + 0.5) * TILE_SIZE, 96, '#38f9d7', 420);
        this.spawnParticles(b.x, b.y, 10, '#38f9d7', 160, 0.28, 3.0, 0);
        this.hackBolts.splice(i, 1);
        continue;
      }
      if (tile === TileType.CRACK) {
        this.shatterCrackedAt(col, row);
        this.hackBolts.splice(i, 1);
        continue;
      }
      if (this.isTileSolid(col, row, false)) {
        this.spawnParticles(b.x, b.y, 8, '#38f9d7', 140, 0.25, 2.8, 0);
        this.hackBolts.splice(i, 1);
        continue;
      }

      // Check hit against other hostile enemies!
      let hitHostile = false;
      for (const other of this.enemies) {
        if (!other.alive || other.id === b.sourceId) continue;
        if (Math.hypot(other.x - b.x, other.y - b.y) < other.radius + b.radius + 8) {
          this.damageHostileEnemy(other, 2, Math.sign(b.vx) || 1, b.label ?? 'R-08 HACKED RAIL');
          hitHostile = true;
          break;
        }
      }
      if (hitHostile) {
        this.hackBolts.splice(i, 1);
      }
    }

    for (let i = this.hackBeams.length - 1; i >= 0; i--) {
      this.hackBeams[i].life -= dt;
      if (this.hackBeams[i].life <= 0) this.hackBeams.splice(i, 1);
    }
  }

  public triggerFreeze(): void {
    if (this.outcome !== 'none' || !this.level.abilities.freeze) return;
    if (this.player.freezeCd > 0) return;
    this.player.freezeTimer = 6.0;
    this.player.freezeCd = 7.5;
    this.waterFreezeWave = 1.0;
    this.audio?.freeze();
    this.addShockwave(this.player.x, this.player.y, 240, '#7ff0ff', 580);
    this.spawnParticles(this.player.x, this.player.y, 26, '#7ff0ff', 220, 0.55, 4.0, 0, 'shard');

    // Cryo Stasis Combat Synergy: Freeze R-29 Glaive Boomerangs / shatter Darts, & Freeze D-30 Dredge mid-breach / Depth Mines!
    let tacticalMsg: string | null = null;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.kind === 'glaive') {
        for (const bm of e.glaiveBoomerangs) {
          if (
            bm.state !== 'DELAY' &&
            bm.state !== 'DEFLECTED' &&
            bm.state !== 'FROZEN' &&
            Math.hypot(bm.x - this.player.x, bm.y - this.player.y) <= 270
          ) {
            bm.state = 'FROZEN';
            bm.isCyan = true;
            bm.freezeTimer = 2.8;
            bm.freezeMax = 2.8;
            bm.vx = 0;
            bm.vy = 0;
            bm.trail = [];
            this.addShockwave(bm.x, bm.y, 58, '#38f9d7', 340);
            this.spawnParticles(bm.x, bm.y, 16, '#38f9d7', 180, 0.4, 3.4, 0);
            tacticalMsg = 'STASE LAME ! Dash [Shift] ou Magnet [X/V] pour renvoyer sur R-29 !';
          }
        }
        for (let i = e.glaiveDarts.length - 1; i >= 0; i--) {
          const d = e.glaiveDarts[i];
          if (Math.hypot(d.x - this.player.x, d.y - this.player.y) <= 175) {
            this.spawnParticles(d.x, d.y, 8, '#38f9d7', 120, 0.25, 2.8, 0);
            e.glaiveDarts.splice(i, 1);
          }
        }
      } else if (e.kind === 'dredge') {
        if (e.state === 'breach' && Math.hypot(e.x - this.player.x, e.y - this.player.y) <= 290) {
          e.state = 'frozen_air';
          e.dredgeFreezeTimer = 2.6;
          e.dredgeFreezeMax = 2.6;
          e.vx = 0;
          e.vy = 0;
          e.dredgeFinVel += 220;
          e.dredgeTrail = [];
          this.addShockwave(e.x, e.y, 86, '#38f9d7', 380);
          this.spawnParticles(e.x, e.y, 24, '#38f9d7', 210, 0.44, 3.8, 0);
          tacticalMsg = 'D-30 ÉCHOUÉ EN VOL ! Utilisez Magnet [X/V] ou Dash [Shift] !';
        }
        for (const m of e.dredgeMines) {
          if (m.state === 'HOSTILE' && Math.hypot(m.x - this.player.x, m.y - this.player.y) <= 280) {
            m.state = 'FROZEN';
            m.freezeTimer = 2.9;
            m.freezeMax = 2.9;
            m.vx = 0;
            m.vy = 0;
            this.addShockwave(m.x, m.y, 52, '#38f9d7', 320);
            this.spawnParticles(m.x, m.y, 12, '#38f9d7', 160, 0.34, 3.2, 0);
            if (!tacticalMsg) tacticalMsg = 'MINE GELÉE ! Utilisez Magnet [X/V] pour torpiller D-30 !';
          }
        }
      }
    }
    this.showToast(tacticalMsg ?? 'Impulsion Cryo active — Eau gelée pendant 6s');
  }

  public triggerSlowTime(): void {
    if (this.outcome !== 'none' || !this.level.abilities.slowTime) return;
    if (this.player.slowCd > 0) return;
    this.player.slowTimer = 4.5;
    this.player.slowCd = 8.0;
    this.chromaticFlash = Math.max(this.chromaticFlash, 0.25);
    this.audio?.slowTime();
    this.addShockwave(this.player.x, this.player.y, 260, '#a78bfa', 540);
    this.spawnParticles(this.player.x, this.player.y, 24, '#a78bfa', 200, 0.52, 3.6, 0, 'circle');
    this.showToast('Dilatation Chrono active — Monde ralenti pendant 4,5s');
  }

  /** Ancrage Temporel [T]: Press 1 drops a 3s violet holographic echo; Press 2 snaps Nova back while preserving switches/keys/shards! */
  public triggerChronoSnap(): boolean {
    if (this.outcome !== 'none' || !this.level.abilities.slowTime) return false;
    if (this.hackedEnemyId !== null || this.teslaSurf) return false;
    const p = this.player;
    if (!this.chronoAnchor) {
      if (p.chronoSnapCd > 0) return false;
      this.chronoAnchor = {
        x: p.x,
        y: p.y,
        facing: p.facing,
        gravDir: p.gravDir,
        timer: 3.0,
        maxTimer: 3.0,
      };
      this.audio?.chronoAnchorPlace();
      this.addShockwave(p.x, p.y, 96, '#c084fc', 420);
      this.spawnParticles(p.x, p.y, 18, '#c084fc', 165, 0.42, 3.2, 0, 'circle');
      this.showToast('Ancrage Temporel posé (3s) — [T] pour rembobiner !');
      return true;
    }

    // Press 2: Instant Chrono-Snap back to anchor while keeping all world progress!
    const anchor = this.chronoAnchor;
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const f = i / steps;
      this.afterimages.push({
        x: p.x + (anchor.x - p.x) * f,
        y: p.y + (anchor.y - p.y) * f,
        facing: p.facing,
        flip: p.visualFlip,
        tilt: 0,
        alpha: 0.72 - f * 0.28,
        tint: '#c084fc',
      });
    }
    p.x = anchor.x;
    p.y = anchor.y;
    p.prevX = anchor.x;
    p.prevY = anchor.y;
    p.vx = 0;
    p.vy = 0;
    p.facing = anchor.facing;
    p.dashTimer = 0;
    p.slamming = false;
    p.dashCd = 0;
    p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
    p.invuln = Math.max(p.invuln, 0.25);
    p.chronoSnapCd = 1.2;
    this.grappleActive = null;
    this.chronoAnchor = null;
    this.chromaticFlash = Math.max(this.chromaticFlash, 0.22);
    this.audio?.chronoAnchorSnap();
    this.addShockwave(p.x, p.y, 124, '#c084fc', 540);
    this.spawnParticles(p.x, p.y, 24, '#e879f9', 220, 0.44, 3.4, 0, 'spark');
    this.showToast('Chrono-Snap ! Retour à l’ancre temporelle');
    return true;
  }

  public triggerInteract(): void {
    if (this.outcome !== 'none') return;
    const theme = ZONES[this.level.zone];
    const actor = this.getActiveActor();

    // Priority 0: Rotate currently carried Electric Tube 90° clockwise live (works for Nova AND hacked units!)
    if (this.player.carriedTube) {
      if (this.player.carriedTube.wireType === WireType.CAPACITOR) {
        const pct = Math.round((this.player.carriedTube.charge ?? 0) * 100);
        this.showToast(`Condensateur portable (${pct}%) — [G] pour fixer`);
        return;
      }
      const nextRot = (((this.player.carriedTube.rotation + 1) & 3) as Rotation);
      this.player.carriedTube.rotation = nextRot;
      this.audio?.tubeRotate();
      if (this.player.tubeGhost) {
        this.player.tubeGhost = this.evaluateTubeGhost(
          this.player.tubeGhost.col,
          this.player.tubeGhost.row,
          this.player.carriedTube.wireType,
          nextRot
        );
      }
      this.spawnParticles(actor.x + actor.facing * 24, actor.y - 12, 8, '#57d2ff', 110, 0.28, 2.8, 0);
      this.showToast(`Conduit pivoté à ${nextRot * 90}° — [G] pour fixer`);
      return;
    }

    // Priority 1: Toggle nearby Power Switch (works for Nova AND all hacked units!)
    if (this.player.nearSwitchIdx !== null) {
      const idx = this.player.nearSwitchIdx;
      const isOn = !this.activeSwitches.has(idx);
      if (!this.leverAnimMap.has(idx)) {
        this.leverAnimMap.set(idx, isOn ? 0 : 1);
      }
      if (isOn) this.activeSwitches.add(idx);
      else this.activeSwitches.delete(idx);

      this.recomputeWiring();
      this.audio?.powerSwitch(isOn);
      const col = idx % this.level.cols;
      const row = (idx - col) / this.level.cols;
      const sx = (col + 0.5) * TILE_SIZE;
      const sy = (row + 0.5) * TILE_SIZE;
      this.addShockwave(sx, sy, 140, isOn ? theme.accent : theme.danger, 440);
      this.spawnParticles(sx, sy, 18, isOn ? theme.accent : theme.danger, 170, 0.45, 3.5, 40);

      const hasParasite = this.enemies.some((e) => e.kind === 'parasite' && e.alive);
      if (isOn) {
        this.showToast(
          hasParasite
            ? 'Interrupteur ON — Courant bloqué par un Parasite !'
            : 'Interrupteur ON — Circuit alimenté !'
        );
      } else {
        this.showToast('Interrupteur OFF — Courant coupé');
      }
      return;
    }

    // Priority 2: Rotate nearby Conductive Electric Tube 90° clockwise
    if (this.player.nearTubeIdx !== null) {
      const idx = this.player.nearTubeIdx;
      const col = idx % this.level.cols;
      const row = (idx - col) / this.level.cols;
      this.rotatePlacedTubeAt(col, row);
      return;
    }

    // Priority 3: Snap to nearest Grapple Anchor within 290px
    if (this.hackedEnemyId === null && this.tryGrappleSnap()) {
      return;
    }

    // Priority 3: Flip nearby Switch Trigger block (TileType.SWITCH_TRIG) within interact reach!
    this.toggleSwitchesNearby(actor.x, actor.y, 78);
  }

  private rotatePlacedTubeAt(col: number, row: number): boolean {
    if (col <= 0 || col >= this.level.cols - 1 || row <= 0 || row >= this.level.rows - 1) return false;
    if (!isElectricTube(this.wires[row][col])) return false;
    const theme = ZONES[this.level.zone];
    const idx = row * this.level.cols + col;
    const prevPow = this.powered[idx] === 1;
    const curRot = (this.rotations[row]?.[col] ?? 0) & 3;
    const curVis = this.tubeRotateAnimMap.get(idx) ?? curRot * Math.PI * 0.5;
    this.tubeRotateAnimMap.set(idx, curVis - Math.PI * 0.5);
    this.rotations[row][col] = (curRot + 1) & 3;
    this.recomputeWiring();
    const nowPow = this.powered[idx] === 1;
    this.audio?.tubeRotate();
    if (nowPow && !prevPow) this.audio?.powerUp();

    const sx = (col + 0.5) * TILE_SIZE;
    const sy = (row + 0.5) * TILE_SIZE;
    this.addShockwave(sx, sy, 92, nowPow ? theme.accent : '#57d2ff', 360);
    this.spawnParticles(sx, sy, 14, nowPow ? theme.accent : '#57d2ff', 150, 0.36, 3.2, 20);
    this.showToast(
      nowPow && !prevPow
        ? 'Tube électrique aligné — Circuit alimenté !'
        : `Tube électrique pivoté à ${((curRot + 1) & 3) * 90}°`
    );
    return true;
  }

  /* =========================================================================
     MAGNETIC CONDUIT CARRY & SNAP (EFFORTLESS ELECTRIC TUBE RELOCATION)
     Supports both [G] Pick Up / Snap-Place (+ [C] Rotate) AND Direct Mouse Drag!
     ========================================================================= */
  public canPlaceTubeAt(col: number, row: number): boolean {
    if (col <= 0 || col >= this.level.cols - 1 || row <= 0 || row >= this.level.rows - 1) return false;
    if (this.wires[row][col] !== WireType.NONE) return false;
    const t = this.tiles[row][col];
    return t === TileType.AIR || t === TileType.ANTIGRAV || t === TileType.ONEWAY || t === TileType.WATER;
  }

  private getTubePortMaskFor(wt: WireType, rot: Rotation): number {
    if (wt === WireType.CAPACITOR) return PORT_U | PORT_R | PORT_D | PORT_L;
    if (wt === WireType.TUBE_STRAIGHT) return rot % 2 === 0 ? PORT_L | PORT_R : PORT_U | PORT_D;
    if (wt === WireType.TUBE_ELBOW) {
      if (rot === 0) return PORT_U | PORT_R;
      if (rot === 1) return PORT_R | PORT_D;
      if (rot === 2) return PORT_D | PORT_L;
      return PORT_L | PORT_U;
    }
    if (wt === WireType.TUBE_TEE) {
      if (rot === 0) return PORT_L | PORT_U | PORT_R;
      if (rot === 1) return PORT_U | PORT_R | PORT_D;
      if (rot === 2) return PORT_R | PORT_D | PORT_L;
      return PORT_D | PORT_L | PORT_U;
    }
    return 0;
  }

  private evaluateTubeGhost(col: number, row: number, wt: WireType, rot: Rotation): TubeGhostState {
    const valid = this.canPlaceTubeAt(col, row);
    let alignedMask = 0;
    let wouldEnergize = false;
    const capCharge = wt === WireType.CAPACITOR ? (this.player.carriedTube?.charge ?? 0) : 0;
    if (valid) {
      const myMask = this.getTubePortMaskFor(wt, rot);
      const dirs: Array<[number, number, number, number]> = [
        [0, -1, PORT_U, PORT_D],
        [1, 0, PORT_R, PORT_L],
        [0, 1, PORT_D, PORT_U],
        [-1, 0, PORT_L, PORT_R],
      ];
      for (const [dx, dy, outBit, inBit] of dirs) {
        if ((myMask & outBit) === 0) continue;
        const nc = col + dx;
        const nr = row + dy;
        if (nc < 0 || nc >= this.level.cols || nr < 0 || nr >= this.level.rows) continue;
        const nbMask = getCellPortMask(this.tiles, this.wires, this.rotations, nc, nr);
        if ((nbMask & inBit) !== 0) {
          alignedMask |= outBit;
          if (this.powered[nr * this.level.cols + nc] === 1) {
            wouldEnergize = true;
          } else if (capCharge > 0.01 && isConductiveCell(this.tiles, this.wires, nc, nr)) {
            wouldEnergize = true;
          }
        }
      }
    }
    return { col, row, valid, alignedMask, wouldEnergize };
  }

  private countBits4(mask: number): number {
    return ((mask & 1) ? 1 : 0) + ((mask & 2) ? 1 : 0) + ((mask & 4) ? 1 : 0) + ((mask & 8) ? 1 : 0);
  }

  private updateTubeGhost(input: InputState): void {
    const p = this.player;
    if (!p.carriedTube) {
      p.tubeGhost = null;
      return;
    }
    const actor = this.getActiveActor();
    const { wireType, rotation } = p.carriedTube;
    if (p.mouseDragCell) {
      const { col, row } = p.mouseDragCell;
      const dist = Math.hypot((col + 0.5) * TILE_SIZE - actor.x, (row + 0.5) * TILE_SIZE - actor.y);
      const g = this.evaluateTubeGhost(col, row, wireType, rotation);
      if (dist > 340) g.valid = false;
      p.tubeGhost = g;
      return;
    }

    const pCol = clamp(Math.floor(actor.x / TILE_SIZE), 1, this.level.cols - 2);
    const pRow = clamp(Math.floor(actor.y / TILE_SIZE), 1, this.level.rows - 2);
    const yBias = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const candidates: Array<[number, number]> = [
      [pCol + actor.facing, pRow + yBias],
      [pCol + actor.facing, pRow],
      [pCol, pRow + yBias],
      [pCol, pRow],
      [pCol + actor.facing * 2, pRow],
      [pCol - actor.facing, pRow],
    ];

    // Pick best valid cell — strongly prefers sockets that magnetically align with adjacent conduits/sources/gates!
    let best: TubeGhostState | null = null;
    let bestScore = -1e9;
    const seen = new Set<number>();
    for (let i = 0; i < candidates.length; i++) {
      const c = clamp(candidates[i][0], 1, this.level.cols - 2);
      const r = clamp(candidates[i][1], 1, this.level.rows - 2);
      const key = r * this.level.cols + c;
      if (seen.has(key)) continue;
      seen.add(key);
      const g = this.evaluateTubeGhost(c, r, wireType, rotation);
      if (!g.valid) continue;
      const ports = this.countBits4(g.alignedMask);
      const score = ports * 40 + (g.wouldEnergize ? 25 : 0) - i * 8;
      if (score > bestScore) {
        bestScore = score;
        best = g;
      }
    }
    if (best) {
      p.tubeGhost = best;
    } else {
      const fc = clamp(pCol + actor.facing, 1, this.level.cols - 2);
      const fr = clamp(pRow + yBias, 1, this.level.rows - 2);
      p.tubeGhost = this.evaluateTubeGhost(fc, fr, wireType, rotation);
    }
  }

  private refreshCapacitorCells(): void {
    this.capacitorCells = [];
    for (let r = 0; r < this.level.rows; r++) {
      for (let c = 0; c < this.level.cols; c++) {
        if (this.wires[r][c] === WireType.CAPACITOR) {
          this.capacitorCells.push({ col: c, row: r, idx: r * this.level.cols + c });
        }
      }
    }
  }

  private placeCarriedTubeInto(col: number, row: number): boolean {
    const p = this.player;
    if (!p.carriedTube) return false;
    if (!this.canPlaceTubeAt(col, row)) return false;

    const theme = ZONES[this.level.zone];
    const { wireType, rotation, charge } = p.carriedTube;
    this.wires[row][col] = wireType;
    this.rotations[row][col] = wireType === WireType.CAPACITOR ? 0 : rotation;
    const placedIdx = row * this.level.cols + col;
    if (wireType === WireType.CAPACITOR) {
      if ((charge ?? 0) > 0) this.capacitorCharges.set(placedIdx, charge ?? 0);
      else this.capacitorCharges.delete(placedIdx);
      this.refreshCapacitorCells();
    }
    p.carriedTube = null;
    p.tubeGhost = null;
    p.mouseDragCell = null;

    this.recomputeWiring();
    const isPow = this.powered[placedIdx] === 1;
    this.audio?.tubeSnap();
    if (isPow) this.audio?.powerUp();

    const sx = (col + 0.5) * TILE_SIZE;
    const sy = (row + 0.5) * TILE_SIZE;
    this.addShockwave(sx, sy, 108, isPow ? theme.accent : '#57d2ff', 420);
    this.spawnParticles(sx, sy, 18, isPow ? theme.accent : '#57d2ff', 175, 0.4, 3.4, 20);
    if (wireType === WireType.CAPACITOR) {
      this.showToast(
        isPow
          ? 'Condensateur branché — Circuit alimenté !'
          : 'Condensateur posé — charge conservée'
      );
    } else {
      this.showToast(
        isPow
          ? 'Tube fixé — Circuit alimenté !'
          : 'Tube électrique clipsé dans la prise'
      );
    }
    return true;
  }

  private returnCarriedTubeToOrigin(): void {
    const ct = this.player.carriedTube;
    if (!ct) return;
    if (this.canPlaceTubeAt(ct.originCol, ct.originRow)) {
      this.wires[ct.originRow][ct.originCol] = ct.wireType;
      this.rotations[ct.originRow][ct.originCol] = ct.wireType === WireType.CAPACITOR ? 0 : ct.originRot;
      if (ct.wireType === WireType.CAPACITOR) {
        const originIdx = ct.originRow * this.level.cols + ct.originCol;
        if ((ct.charge ?? 0) > 0) this.capacitorCharges.set(originIdx, ct.charge ?? 0);
        this.refreshCapacitorCells();
      }
    }
    this.player.carriedTube = null;
    this.player.tubeGhost = null;
    this.player.mouseDragCell = null;
    this.recomputeWiring();
  }

  /** Keyboard [G]: Pick up nearest Electric Tube or Capacitor OR snap-place currently carried item */
  public triggerGrabOrPlaceTube(): boolean {
    if (this.outcome !== 'none') return false;
    const p = this.player;
    const actor = this.getActiveActor();
    if (actor.enemy && !this.canEnemyCarryTube(actor.enemy.kind)) {
      this.showToast('Cette unité ne peut pas transporter de composant électrique');
      return false;
    }

    if (p.carriedTube) {
      if (!p.tubeGhost) {
        this.updateTubeGhost({ left: false, right: false, up: false, down: false, jumpHeld: false });
      }
      if (p.tubeGhost && p.tubeGhost.valid) {
        return this.placeCarriedTubeInto(p.tubeGhost.col, p.tubeGhost.row);
      }
      this.showToast('Aucune prise libre ici — visez une case vide [G]');
      return false;
    }

    // Find nearest Electric Tube or Capacitor within comfortable 102px reach around active actor
    let targetIdx = p.nearTubeIdx;
    if (targetIdx === null) {
      let bestDist = 102;
      for (let r = 1; r < this.level.rows - 1; r++) {
        for (let c = 1; c < this.level.cols - 1; c++) {
          if (!isCarryableWire(this.wires[r][c])) continue;
          const d = Math.hypot(actor.x - (c + 0.5) * TILE_SIZE, actor.y - (r + 0.5) * TILE_SIZE);
          if (d < bestDist) {
            bestDist = d;
            targetIdx = r * this.level.cols + c;
          }
        }
      }
    }
    if (targetIdx === null) return false;

    const col = targetIdx % this.level.cols;
    const row = (targetIdx - col) / this.level.cols;
    const wt = this.wires[row][col] as WireType;
    const rot = ((this.rotations[row]?.[col] ?? 0) & 3) as Rotation;
    const storedCharge = wt === WireType.CAPACITOR ? (this.capacitorCharges.get(targetIdx) ?? 0) : undefined;
    this.wires[row][col] = WireType.NONE;
    this.rotations[row][col] = 0;
    if (wt === WireType.CAPACITOR) {
      this.capacitorCharges.delete(targetIdx);
      this.refreshCapacitorCells();
    }

    p.carriedTube = {
      wireType: wt,
      rotation: rot,
      originCol: col,
      originRow: row,
      originRot: rot,
      viaMouse: false,
      ...(storedCharge !== undefined ? { charge: storedCharge } : {}),
    };
    p.nearTubeIdx = null;
    this.recomputeWiring();
    this.updateTubeGhost({ left: false, right: false, up: false, down: false, jumpHeld: false });
    this.audio?.tubeGrab();
    const sx = (col + 0.5) * TILE_SIZE;
    const sy = (row + 0.5) * TILE_SIZE;
    this.addShockwave(sx, sy, 82, '#57d2ff', 340);
    this.spawnParticles(sx, sy, 14, '#57d2ff', 150, 0.34, 3.0, 0);
    this.showToast(
      wt === WireType.CAPACITOR
        ? `Condensateur saisi (${Math.round((storedCharge ?? 0) * 100)}%) — [G] Fixer`
        : 'Tube électrique magnétisé — [C] Pivoter · [G] Fixer'
    );
    return true;
  }

  /** Converts canvas viewport CSS coords into world tile (col, row) */
  public screenToCell(viewX: number, viewY: number): { col: number; row: number } {
    return {
      col: Math.floor((viewX + this.camera.x) / TILE_SIZE),
      row: Math.floor((viewY + this.camera.y) / TILE_SIZE),
    };
  }

  /** Direct Mouse Drag: grab an Electric Tube or Capacitor within magnetic reach (4.8 tiles) around active actor */
  public startMouseTubeDrag(col: number, row: number): boolean {
    if (this.outcome !== 'none' || this.player.carriedTube) return false;
    const actor = this.getActiveActor();
    if (actor.enemy && !this.canEnemyCarryTube(actor.enemy.kind)) {
      this.showToast('Cette unité ne peut pas transporter de composant électrique');
      return false;
    }
    if (col <= 0 || col >= this.level.cols - 1 || row <= 0 || row >= this.level.rows - 1) return false;
    const wt = this.wires[row][col] as WireType;
    if (!isCarryableWire(wt)) return false;
    const sx = (col + 0.5) * TILE_SIZE;
    const sy = (row + 0.5) * TILE_SIZE;
    if (Math.hypot(actor.x - sx, actor.y - sy) > 315) {
      this.showToast('Approchez-vous pour déplacer ce composant électrique');
      return false;
    }

    const idx = row * this.level.cols + col;
    const rot = ((this.rotations[row]?.[col] ?? 0) & 3) as Rotation;
    const storedCharge = wt === WireType.CAPACITOR ? (this.capacitorCharges.get(idx) ?? 0) : undefined;
    this.wires[row][col] = WireType.NONE;
    this.rotations[row][col] = 0;
    if (wt === WireType.CAPACITOR) {
      this.capacitorCharges.delete(idx);
      this.refreshCapacitorCells();
    }
    this.player.carriedTube = {
      wireType: wt,
      rotation: rot,
      originCol: col,
      originRow: row,
      originRot: rot,
      viaMouse: true,
      ...(storedCharge !== undefined ? { charge: storedCharge } : {}),
    };
    this.player.mouseDragCell = { col, row };
    this.recomputeWiring();
    this.player.tubeGhost = this.evaluateTubeGhost(col, row, wt, rot);
    this.audio?.tubeGrab();
    this.spawnParticles(sx, sy, 12, '#57d2ff', 140, 0.3, 2.8, 0);
    return true;
  }

  public updateMouseTubeDrag(col: number, row: number): void {
    if (!this.player.carriedTube || !this.player.carriedTube.viaMouse) return;
    const actor = this.getActiveActor();
    const c = clamp(col, 1, this.level.cols - 2);
    const r = clamp(row, 1, this.level.rows - 2);
    this.player.mouseDragCell = { col: c, row: r };
    const dist = Math.hypot((c + 0.5) * TILE_SIZE - actor.x, (r + 0.5) * TILE_SIZE - actor.y);
    const g = this.evaluateTubeGhost(c, r, this.player.carriedTube.wireType, this.player.carriedTube.rotation);
    if (dist > 340) g.valid = false;
    this.player.tubeGhost = g;
  }

  public endMouseTubeDrag(col: number, row: number): boolean {
    if (!this.player.carriedTube || !this.player.carriedTube.viaMouse) return false;
    const actor = this.getActiveActor();
    const c = clamp(col, 1, this.level.cols - 2);
    const r = clamp(row, 1, this.level.rows - 2);
    const dist = Math.hypot((c + 0.5) * TILE_SIZE - actor.x, (r + 0.5) * TILE_SIZE - actor.y);
    if (dist <= 340 && this.canPlaceTubeAt(c, r)) {
      return this.placeCarriedTubeInto(c, r);
    }
    this.returnCarriedTubeToOrigin();
    this.showToast('Conduit replacé dans son socket d’origine');
    return false;
  }

  /** Right-Click convenience: rotates carried tube OR any reachable placed tube under cursor around active actor */
  public rotateTubeAtWorldCell(col: number, row: number): boolean {
    if (this.outcome !== 'none') return false;
    if (this.player.carriedTube) {
      this.triggerInteract();
      return true;
    }
    const actor = this.getActiveActor();
    if (actor.enemy && !this.canEnemyCarryTube(actor.enemy.kind)) return false;
    if (col <= 0 || col >= this.level.cols - 1 || row <= 0 || row >= this.level.rows - 1) return false;
    if (!isElectricTube(this.wires[row][col])) return false;
    const sx = (col + 0.5) * TILE_SIZE;
    const sy = (row + 0.5) * TILE_SIZE;
    if (Math.hypot(actor.x - sx, actor.y - sy) > 315) return false;
    return this.rotatePlacedTubeAt(col, row);
  }

  /** Smart Respawn [R]: resets player to last safe Celeste foothold AND restores undocked crates + crumble blocks + carried tubes */
  public smartRespawn(): void {
    if (this.outcome !== 'none') return;
    this.celesteRespawn = null;
    this.hackedEnemyId = null;
    this.hackBattery = 0;
    this.hackLinkVisualTimer = 0;
    this.hackBodyDanger = false;
    this.hackCandidateId = null;
    this.hackBolts = [];
    this.hackBeams = [];
    this.hackPowerNodes.clear();
    this.lensBeamHitSwitches.clear();
    this.lensBeamHitEnemies.clear();
    this.returnCarriedTubeToOrigin();
    const anchor = this.safeRespawnPoint ?? { x: this.spawnPoint.x, y: this.spawnPoint.y, gravDir: 1 as GravityDir };
    this.player.x = anchor.x;
    this.player.y = anchor.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.gravDir = anchor.gravDir;
    this.player.visualFlip = anchor.gravDir;
    this.player.dashTimer = 0;
    this.player.dashCd = 0;
    this.player.dashBuf = 0;
    this.player.slamming = false;
    this.player.inDreamBlock = false;
    this.player.wallSlideDir = 0;
    this.player.wallCoyoteTimer = 0;
    this.player.wallCoyoteDir = 0;
    this.player.wallJumpLockTimer = 0;
    this.player.pogoAnimTimer = 0;
    this.player.pogoGraceTimer = 0;
    this.player.bunnyHopTimer = 0;
    this.player.bunnyHopVx = 0;
    this.player.bumperCd = 0;
    this.player.chronoSnapCd = 0;
    this.player.laserGrindTimer = 0;
    this.player.laserGrindAxis = null;
    this.grappleActive = null;
    this.teslaSurf = null;
    this.teslaExitCd = 0;
    this.chronoAnchor = null;
    this.kineticWave = null;
    this.player.slingshotTimer = 0;
    this.player.slingshotTargetId = null;
    this.player.slingshotTrail = [];
    this.player.prevX = anchor.x;
    this.player.prevY = anchor.y;
    this.player.dropThroughTimer = 0;
    this.player.inZeroG = false;
    this.player.inHorizonZeroG = false;
    this.player.horizonInverted = false;
    this.player.invuln = 0.85;
    this.cameraFocusX = anchor.x;
    this.cameraFocusY = anchor.y;
    this.cameraLookX = 0;
    this.cameraLookY = 0;
    this.cameraLookHoldTimer = 0;
    this.resetAntenna();

    for (const c of this.crates) {
      if (!c.dockedPlateId) {
        c.x = c.startX;
        c.y = c.startY;
        c.vx = 0;
        c.vy = 0;
      }
    }
    for (const cr of this.crumbles) {
      cr.state = 'solid';
      cr.timer = 0;
      cr.offsetY = 0;
    }
    for (const gb of this.glassBlocks) {
      gb.state = 'solid';
      gb.timer = 0;
    }
    for (const dc of this.dashCrystals) {
      dc.active = true;
      dc.respawnTimer = 0;
    }
    for (const zt of this.zipTracks) {
      zt.state = 'idle';
      zt.progress = 0;
      zt.pauseTimer = 0;
      zt.x = zt.startX;
      zt.y = zt.startY;
      zt.prevX = zt.startX;
      zt.prevY = zt.startY;
    }
    for (const col of this.collectibles) {
      if (!col.collected) {
        col.carriedByEnemyId = null;
        col.deliveringToPlayer = false;
        col.x = col.originX;
        col.y = col.originY;
      }
    }
    this.projectiles = [];
    this.enemyWaves = [];
    this.showToast('Position sûre réinitialisée (caisses & dalles restaurées)');
  }

  /** Breath of the Wild Fast-Travel Warp directly to an activated Checkpoint Balise */
  public fastTravelToPoint(localX: number, localY: number, label?: string): void {
    if (this.outcome !== 'none') return;
    const theme = ZONES[this.level.zone];
    this.celesteRespawn = null;
    if (this.hackedEnemyId !== null) this.ejectHack('manual');
    this.returnCarriedTubeToOrigin();
    this.player.x = localX;
    this.player.y = localY;
    this.player.prevX = localX;
    this.player.prevY = localY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.gravDir = 1;
    this.player.visualFlip = 1;
    this.player.dashTimer = 0;
    this.player.inZeroG = false;
    this.player.inHorizonZeroG = false;
    this.player.horizonInverted = false;
    this.player.hp = this.player.maxHp;
    this.player.invuln = 1.0;
    this.lastCheckpointAnchor = { x: localX, y: localY };
    this.safeRespawnPoint = { x: localX, y: localY, gravDir: 1 };
    this.resetAntenna();
    this.projectiles = [];
    this.enemyWaves = [];

    if (this.continuousRegions.length > 0) {
      const reg = this.getRegionAtPixel(localX, localY);
      if (reg) {
        this.currentRegionId = reg.id;
        this.visitedRegionIds.add(reg.id);
        this.level.name = reg.name;
        this.level.hint = reg.hint;
        this.level.zone = reg.zone;
        this.audio?.setZone(reg.zone);
      }
    }
    this.smoothCamBounds = null;
    this.cameraFocusX = localX;
    this.cameraFocusY = localY;
    this.cameraLookX = 0;
    this.cameraLookY = 0;
    this.cameraLookHoldTimer = 0;
    this.camera.x = clamp(localX - this.camera.w * 0.5, 0, Math.max(0, this.level.cols * TILE_SIZE - this.camera.w));
    this.camera.y = clamp(localY - this.camera.h * 0.52, 0, Math.max(0, this.level.rows * TILE_SIZE - this.camera.h));

    this.botwWarpTimer = 0.65;
    this.addShockwave(localX, localY, 175, '#38f9d7', 460);
    this.spawnParticles(localX, localY, 32, '#38f9d7', 230, 0.58, 3.8, -120);
    this.spawnParticles(localX, localY, 16, theme.accent, 160, 0.45, 3.2, -90);
    this.audio?.fastTravelWarp();
    this.showToast(label ? `Téléportation Balise : ${label}` : 'Téléportation vers la Balise');
  }

  /* =========================================================================
     COLLISION & WIRING HELPERS
     ========================================================================= */
  public isWaterFrozen(): boolean {
    return this.player.freezeTimer > 0;
  }

  private getNeighborCellInfo(c: number, r: number): { tile: TileType; rot: Rotation; inNeighbor: boolean } | null {
    if (!this.worldMode || this.edgeNeighbors.length === 0) return null;
    const gCol = this.worldCol + c;
    const gRow = this.worldRow + r;
    for (const nb of this.edgeNeighbors) {
      const lc = gCol - nb.worldCol;
      const lr = gRow - nb.worldRow;
      if (lc >= 0 && lc < nb.cols && lr >= 0 && lr < nb.rows) {
        let tile = (nb.tiles[lr]?.[lc] ?? TileType.SOLID) as TileType;
        if (tile === TileType.CRACK) {
          const delta = this.neighborDeltas[nb.roomId];
          if (delta?.brokenCrackCells?.includes(lr * nb.cols + lc)) {
            tile = TileType.AIR;
          }
        }
        const rot = ((nb.rotations?.[lr]?.[lc] ?? 0) & 3) as Rotation;
        return { tile, rot, inNeighbor: true };
      }
    }
    return null;
  }

  /** Checks whether a Mag-Grip tile is embedded into surrounding SOLID/ICE floor/wall blocks rather than floating as a thin strip. */
  private isEmbeddedSticky(c: number, r: number): boolean {
    if (c < 0 || c >= this.level.cols || r < 0 || r >= this.level.rows) return true;
    const isWall = (cc: number, rr: number): boolean => {
      if (cc < 0 || cc >= this.level.cols || rr < 0 || rr >= this.level.rows) return false;
      const nt = this.tiles[rr][cc];
      return nt === TileType.SOLID || nt === TileType.ICE;
    };
    return isWall(c - 1, r) || isWall(c + 1, r) || isWall(c, r - 1) || isWall(c, r + 1);
  }

  public isTileSolid(c: number, r: number, forCrate = false): boolean {
    if (c < 0 || c >= this.level.cols || r < 0 || r >= this.level.rows) {
      const nbCell = this.getNeighborCellInfo(c, r);
      if (!nbCell) return true;
      const nt = nbCell.tile;
      if (nt === TileType.BOUNCE && nbCell.rot === 0 && !forCrate) return false;
      if ((nt === TileType.CONVEY_L || nt === TileType.CONVEY_R) && !forCrate) return false;
      return (
        nt === TileType.SOLID ||
        nt === TileType.ICE ||
        nt === TileType.STICKY ||
        nt === TileType.BOUNCE ||
        nt === TileType.CONVEY_L ||
        nt === TileType.CONVEY_R ||
        nt === TileType.CRACK ||
        nt === TileType.SWITCH_TRIG ||
        nt === TileType.FALL ||
        (nt === TileType.WATER && this.isWaterFrozen())
      );
    }
    const t = this.tiles[r][c];
    const idx = r * this.level.cols + c;
    if (this.cryoPistonSolidSet.has(idx)) {
      return true;
    }
    if (
      t === TileType.SOLID ||
      t === TileType.ICE ||
      t === TileType.CRACK ||
      t === TileType.SWITCH_TRIG ||
      t === TileType.ELECTRO_WALL ||
      t === TileType.CRYO_PISTON
    ) {
      return true;
    }
    if (t === TileType.DREAM) {
      return forCrate || (this.player.dashTimer <= 0 && !this.player.inDreamBlock);
    }
    if (t === TileType.BEAT_A) {
      return this.beatPhaseOn && (forCrate || !this.beatGhostSet.has(idx));
    }
    if (t === TileType.BEAT_B) {
      return !this.beatPhaseOn && (forCrate || !this.beatGhostSet.has(idx));
    }
    if (t === TileType.GLASS) {
      const gb = this.glassBlocks.find((b) => b.col === c && b.row === r);
      return !gb || gb.state !== 'shattered';
    }
    if (t === TileType.STICKY) {
      return forCrate || this.isEmbeddedSticky(c, r);
    }
    if (t === TileType.BOUNCE) {
      const rot = (this.rotations[r]?.[c] ?? 0) & 3;
      return forCrate || rot !== 0;
    }
    if (t === TileType.CONVEY_L || t === TileType.CONVEY_R) {
      return forCrate;
    }
    if (t === TileType.SWITCH_A) {
      return this.switchBlockOn && (forCrate || !this.switchGhostSet.has(idx));
    }
    if (t === TileType.SWITCH_B) {
      return !this.switchBlockOn && (forCrate || !this.switchGhostSet.has(idx));
    }
    if (t === TileType.WATER && this.isWaterFrozen()) return true;
    if (t === TileType.E_GATE) {
      return (this.gateOpenMap.get(idx) ?? 0) < 0.72;
    }
    if (t === TileType.BRIDGE) {
      return (this.bridgeChargeMap.get(idx) ?? 0) > 0.45;
    }
    if (t === TileType.KEY_DOOR) {
      return !this.unlockedKeyDoors.has(idx);
    }
    if (forCrate && t === TileType.LASER_GATE && this.laserActive) {
      return true;
    }
    return false;
  }

  public getThinSolidRect(col: number, row: number, rot: Rotation): { x0: number; y0: number; x1: number; y1: number } {
    const x = col * TILE_SIZE;
    const y = row * TILE_SIZE;
    const thick = 18;
    const r = rot & 3;
    if (r === 1) return { x0: x + TILE_SIZE - thick, y0: y, x1: x + TILE_SIZE, y1: y + TILE_SIZE };
    if (r === 2) return { x0: x, y0: y + TILE_SIZE - thick, x1: x + TILE_SIZE, y1: y + TILE_SIZE };
    if (r === 3) return { x0: x, y0: y, x1: x + thick, y1: y + TILE_SIZE };
    return { x0: x, y0: y, x1: x + TILE_SIZE, y1: y + thick };
  }

  private getThinSolidAt(c: number, r: number, isPlayer: boolean): { x0: number; y0: number; x1: number; y1: number } | null {
    if (c >= 0 && c < this.level.cols && r >= 0 && r < this.level.rows) {
      if (this.tiles[r][c] !== TileType.THIN_SOLID) return null;
      return this.getThinSolidRect(c, r, ((this.rotations[r]?.[c] ?? 0) & 3) as Rotation);
    }
    if (isPlayer) {
      const nb = this.getNeighborCellInfo(c, r);
      if (nb && nb.tile === TileType.THIN_SOLID) {
        return this.getThinSolidRect(c, r, nb.rot);
      }
    }
    return null;
  }

  private segmentIntersectsAabb(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    rx0: number,
    ry0: number,
    rx1: number,
    ry1: number
  ): number | null {
    // Ignore geometry strictly enclosing ray origin so an adjacent actor is not self-occluded
    if (x0 > rx0 && x0 < rx1 && y0 > ry0 && y0 < ry1) return null;
    const dx = x1 - x0;
    const dy = y1 - y0;
    let tMin = 0;
    let tMax = 1;
    if (Math.abs(dx) < 1e-6) {
      if (x0 < rx0 || x0 > rx1) return null;
    } else {
      const inv = 1 / dx;
      let t1 = (rx0 - x0) * inv;
      let t2 = (rx1 - x0) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
    if (Math.abs(dy) < 1e-6) {
      if (y0 < ry0 || y0 > ry1) return null;
    } else {
      const inv = 1 / dy;
      let t1 = (ry0 - y0) * inv;
      let t2 = (ry1 - y0) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
    return tMin >= 0 && tMin <= 1 ? tMin : null;
  }

  private checkDynamicOrThinPointHit(x: number, y: number, pad = 0): { hit: boolean; color?: string } {
    const c = Math.floor(x / TILE_SIZE);
    const r = Math.floor(y / TILE_SIZE);
    for (let rr = r - 1; rr <= r + 1; rr++) {
      for (let cc = c - 1; cc <= c + 1; cc++) {
        const rect = this.getThinSolidAt(cc, rr, false);
        if (rect && x >= rect.x0 - pad && x <= rect.x1 + pad && y >= rect.y0 - pad && y <= rect.y1 + pad) {
          return { hit: true, color: '#9ab0ff' };
        }
      }
    }
    for (const mp of this.platforms) {
      const hw = mp.w * 0.5 + pad;
      const hh = mp.h * 0.5 + pad;
      if (Math.abs(x - mp.x) <= hw && Math.abs(y - mp.y) <= hh) {
        return { hit: true, color: '#38f9d7' };
      }
    }
    for (const cr of this.crates) {
      const hw = cr.w * 0.5 + pad;
      const hh = cr.h * 0.5 + pad;
      if (Math.abs(x - cr.x) <= hw && Math.abs(y - cr.y) <= hh) {
        return { hit: true, color: '#ffd166' };
      }
    }
    return { hit: false };
  }

  private checkDynamicOrThinSegmentHit(x0: number, y0: number, x1: number, y1: number, margin = 0): number | null {
    let bestT: number | null = null;
    const minC = Math.max(0, Math.floor(Math.min(x0, x1) / TILE_SIZE) - 1);
    const maxC = Math.min(this.level.cols - 1, Math.floor(Math.max(x0, x1) / TILE_SIZE) + 1);
    const minR = Math.max(0, Math.floor(Math.min(y0, y1) / TILE_SIZE) - 1);
    const maxR = Math.min(this.level.rows - 1, Math.floor(Math.max(y0, y1) / TILE_SIZE) + 1);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (this.tiles[r][c] !== TileType.THIN_SOLID) continue;
        const rect = this.getThinSolidRect(c, r, ((this.rotations[r]?.[c] ?? 0) & 3) as Rotation);
        const t = this.segmentIntersectsAabb(x0, y0, x1, y1, rect.x0 - margin, rect.y0 - margin, rect.x1 + margin, rect.y1 + margin);
        if (t !== null && t > 0.002 && (bestT === null || t < bestT)) {
          bestT = t;
        }
      }
    }
    for (const mp of this.platforms) {
      const hw = mp.w * 0.5 + margin;
      const hh = mp.h * 0.5 + margin;
      const t = this.segmentIntersectsAabb(x0, y0, x1, y1, mp.x - hw, mp.y - hh, mp.x + hw, mp.y + hh);
      if (t !== null && t > 0.002 && (bestT === null || t < bestT)) {
        bestT = t;
      }
    }
    for (const cr of this.crates) {
      const hw = cr.w * 0.5 + margin;
      const hh = cr.h * 0.5 + margin;
      const t = this.segmentIntersectsAabb(x0, y0, x1, y1, cr.x - hw, cr.y - hh, cr.x + hw, cr.y + hh);
      if (t !== null && t > 0.002 && (bestT === null || t < bestT)) {
        bestT = t;
      }
    }
    return bestT;
  }

  private emitBlockSparks(x: number, y: number, color = '#38f9d7'): void {
    this.spawnParticles(x, y, 7, color, 145, 0.24, 2.5, 40);
    if (this.bulletBlockSfxCd <= 0) {
      this.bulletBlockSfxCd = 0.07;
      this.audio?.bulletBlock();
    }
  }

  /** Checks whether a hacked ground unit can land on or jump off a tile (solid, ONEWAY up-platform, BRIDGE_DECK, or intact FALL bridge). */
  private isHackedUnitFloorTile(col: number, row: number, prevBottomY: number): boolean {
    if (this.isTileSolid(col, row, false)) return true;
    if (col < 0 || col >= this.level.cols || row < 0 || row >= this.level.rows) return false;
    const t = this.tiles[row][col];
    if (t === TileType.THIN_SOLID) {
      const rect = this.getThinSolidRect(col, row, ((this.rotations[row]?.[col] ?? 0) & 3) as Rotation);
      return prevBottomY <= rect.y0 + 14;
    }
    const rot = (this.rotations[row]?.[col] ?? 0) & 3;
    const isIntactCrumble =
      t === TileType.FALL && this.crumbles.find((b) => b.col === col && b.row === row)?.state !== 'fallen';
    const isThinDeck =
      t === TileType.CONVEY_L ||
      t === TileType.CONVEY_R ||
      (t === TileType.STICKY && !this.isEmbeddedSticky(col, row));
    const isTopPlatform =
      (t === TileType.ONEWAY && rot === 0) ||
      (t === TileType.BRIDGE_DECK && rot !== 2) ||
      isIntactCrumble ||
      isThinDeck;
    return isTopPlatform && prevBottomY <= row * TILE_SIZE + 14;
  }

  private recomputeWiring(): number[] {
    const aliveParasites = this.enemies
      .filter((e) => e.kind === 'parasite' && e.alive && e.id !== this.hackedEnemyId && e.hackStunTimer <= 0)
      .map((e) => ({ col: Math.floor(e.x / TILE_SIZE), row: Math.floor(e.y / TILE_SIZE) }));

    const activePlates = this.plates
      .filter((p) => p.pressed || p.latchedByCrate)
      .map((p) => ({ col: p.col, row: p.row }));

    const extraPowerSources: Array<{ col: number; row: number }> = [];
    for (const idx of this.hackPowerNodes.keys()) {
      const col = idx % this.level.cols;
      const row = (idx - col) / this.level.cols;
      extraPowerSources.push({ col, row });
    }

    const res = computeWiringPower({
      cols: this.level.cols,
      rows: this.level.rows,
      tiles: this.tiles,
      wires: this.wires,
      rotations: this.rotations,
      activeSwitches: this.activeSwitches,
      activePlates,
      aliveParasites,
      capacitorCharges: this.capacitorCharges,
      extraPowerSources,
      outPowered: this.powered,
      outQueue: this.wireQueueBuf,
      precomputedSources: this.wireSourceCells,
      seedChargedCapacitors: true,
    });
    this.cachedFedCaps = res.fedCapacitors;
    this.capacitorLoadSet.clear();
    if (this.capacitorCells.length > 0) {
      const dirs: ReadonlyArray<readonly [number, number, number, number]> = [
        [1, 0, PORT_R, PORT_L],
        [-1, 0, PORT_L, PORT_R],
        [0, 1, PORT_D, PORT_U],
        [0, -1, PORT_U, PORT_D],
      ];
      for (const cap of this.capacitorCells) {
        if ((this.capacitorCharges.get(cap.idx) ?? 0) <= 0.01) continue;
        // Flood connected downstream devices (ignoring SOURCE / OFF SWITCH / Parasites) to check if connected to a load
        const vis = new Set<number>([cap.idx]);
        const q = [cap.idx];
        let foundLoad = false;
        while (q.length > 0 && !foundLoad) {
          const cur = q.pop()!;
          const cx = cur % this.level.cols;
          const cy = (cur - cx) / this.level.cols;
          const t = this.tiles[cy][cx];
          if (t === TileType.E_GATE || t === TileType.BRIDGE) {
            foundLoad = true;
            break;
          }
          const curMask = getCellPortMask(this.tiles, this.wires, this.rotations, cx, cy);
          for (const [dx, dy, outBit, inBit] of dirs) {
            if ((curMask & outBit) === 0) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || nx >= this.level.cols || ny < 0 || ny >= this.level.rows) continue;
            const nIdx = ny * this.level.cols + nx;
            if (vis.has(nIdx)) continue;
            const nw = this.wires[ny][nx];
            if (nw === WireType.SOURCE) continue;
            if (nw === WireType.SWITCH && !this.activeSwitches.has(nIdx)) continue;
            if (aliveParasites.some((par) => par.col === nx && par.row === ny)) continue;
            const nMask = getCellPortMask(this.tiles, this.wires, this.rotations, nx, ny);
            if ((nMask & inBit) === 0) continue;
            vis.add(nIdx);
            q.push(nIdx);
          }
        }
        if (foundLoad) this.capacitorLoadSet.add(cap.idx);
      }
    }
    this.wiringDirty = false;
    return res.fedCapacitors;
  }

  private shatterCrackTile(c: number, r: number): void {
    if (c <= 0 || c >= this.level.cols - 1 || r <= 0 || r >= this.level.rows - 1) return;
    if (this.tiles[r][c] !== TileType.CRACK) return;

    const hasAntigravNeighbor =
      this.tiles[r]?.[c - 1] === TileType.ANTIGRAV ||
      this.tiles[r]?.[c + 1] === TileType.ANTIGRAV ||
      this.tiles[r - 1]?.[c] === TileType.ANTIGRAV ||
      this.tiles[r + 1]?.[c] === TileType.ANTIGRAV;
    this.tiles[r][c] = hasAntigravNeighbor ? TileType.ANTIGRAV : TileType.AIR;
    this.brokenCrackCells.add(r * this.level.cols + c);
    this.autoTileDirty = true;
    this.wiringDirty = true;
    this.tilesRevision++;

    const cx = (c + 0.5) * TILE_SIZE;
    const cy = (r + 0.5) * TILE_SIZE;
    this.spawnParticles(cx, cy, 16, '#95addb', 260, 0.52, 4.8, 120);
    this.spawnParticles(cx, cy, 12, '#ff8a5c', 300, 0.44, 3.6, 30);
    for (let k = 0; k < 7; k++) {
      const ang = (k / 7) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = 135 + Math.random() * 175;
      this.crackBreakAnims.push({
        x: cx + (Math.random() - 0.5) * 26,
        y: cy + (Math.random() - 0.5) * 26,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 90,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 15,
        size: 6 + Math.random() * 6,
        color: k % 2 === 0 ? '#7992c4' : '#ff8a5c',
        life: 0.65,
        maxLife: 0.65,
      });
    }
    this.addShockwave(cx, cy, 68, '#ff8a5c', 380);
    // Cap remaining dash duration so a single dash cleanly breaches the struck wall without piercing distant walls behind it
    this.player.dashTimer = Math.min(this.player.dashTimer, 0.042);
    this.hitstop = 0.045;
    this.trauma = Math.min(1, this.trauma + 0.45);
    this.score += 150;
    this.audio?.destroy();
    this.showToast('Cloison fissurée brisée ! (+150)');
  }

  private triggerSwitchBlocks(hitCol: number, hitRow: number): void {
    if (this.switchToggleCd > 0) return;
    this.switchBlockOn = !this.switchBlockOn;
    this.switchToggleCd = 0.28;
    this.switchFlashTimer = 0.42;
    this.switchMorphProg = 0;

    // Emit energy link pulses from Switch Trigger toward active Switch Blocks
    const swCx = (hitCol + 0.5) * TILE_SIZE;
    const swCy = (hitRow + 0.5) * TILE_SIZE;
    const activeTargetTile = this.switchBlockOn ? TileType.SWITCH_A : TileType.SWITCH_B;
    let pulseCount = 0;
    for (let r = 0; r < this.level.rows && pulseCount < 14; r++) {
      for (let c = 0; c < this.level.cols && pulseCount < 14; c++) {
        if (this.tiles[r][c] === activeTargetTile) {
          const tx = (c + 0.5) * TILE_SIZE;
          const ty = (r + 0.5) * TILE_SIZE;
          if (Math.hypot(tx - swCx, ty - swCy) <= 680) {
            this.switchLinkPulses.push({
              x0: swCx,
              y0: swCy,
              x1: tx,
              y1: ty,
              color: this.switchBlockOn ? '#38f9d7' : '#e040fb',
              t: 0,
              dur: 0.26,
            });
            pulseCount++;
          }
        }
      }
    }

    // Anti-crush safety: any newly-solid Switch Block overlapping the player stays ghosted until player steps out
    const p = this.player;
    const hw = p.w * 0.5 - 2;
    const hh = p.h * 0.5 - 2;
    const c0 = Math.max(0, Math.floor((p.x - hw) / TILE_SIZE));
    const c1 = Math.min(this.level.cols - 1, Math.floor((p.x + hw) / TILE_SIZE));
    const r0 = Math.max(0, Math.floor((p.y - hh) / TILE_SIZE));
    const r1 = Math.min(this.level.rows - 1, Math.floor((p.y + hh) / TILE_SIZE));
    const activeType = this.switchBlockOn ? TileType.SWITCH_A : TileType.SWITCH_B;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (this.tiles[r][c] === activeType) {
          this.switchGhostSet.add(r * this.level.cols + c);
        }
      }
    }

    const cx = swCx;
    const cy = swCy;
    const col = this.switchBlockOn ? '#38f9d7' : '#e040fb';
    this.audio?.switchBlock(this.switchBlockOn);
    this.addShockwave(cx, cy, 120, col, 480);
    this.spawnParticles(cx, cy, 18, col, 220, 0.36, 3.4, 20);
    this.trauma = Math.min(1, this.trauma + 0.2);
    this.showToast(this.switchBlockOn ? 'SWITCH ON — Blocs Cyan [A] actifs' : 'SWITCH OFF — Blocs Magenta [B] actifs');
  }

  private findLinkedPortal(
    col: number,
    row: number,
    kind: TileType.PORTAL_A | TileType.PORTAL_B
  ): { col: number; row: number; rot: Rotation; kind: TileType.PORTAL_A | TileType.PORTAL_B } | null {
    const otherKind: TileType.PORTAL_A | TileType.PORTAL_B =
      kind === TileType.PORTAL_A ? TileType.PORTAL_B : TileType.PORTAL_A;

    const scanBounds = (c0: number, r0: number, c1: number, r1: number) => {
      const same: Array<{ col: number; row: number; rot: Rotation; kind: TileType.PORTAL_A | TileType.PORTAL_B }> = [];
      const other: Array<{ col: number; row: number; rot: Rotation; kind: TileType.PORTAL_A | TileType.PORTAL_B }> = [];
      for (let r = r0; r < r1; r++) {
        for (let c = c0; c < c1; c++) {
          const t = this.tiles[r][c];
          if (t === kind) {
            same.push({ col: c, row: r, rot: ((this.rotations[r]?.[c] ?? 0) & 3) as Rotation, kind });
          } else if (t === otherKind) {
            other.push({ col: c, row: r, rot: ((this.rotations[r]?.[c] ?? 0) & 3) as Rotation, kind: otherKind });
          }
        }
      }
      if (same.length >= 2) {
        const idx = same.findIndex((pt) => pt.col === col && pt.row === row);
        if (idx >= 0) return same[(idx + 1) % same.length];
      }
      if (other.length >= 1) {
        return other[0];
      }
      return null;
    };

    // In continuous open worlds, link portals inside the current room first so each room can host independent portal puzzles!
    if (this.continuousRegions.length > 0) {
      const reg = this.getRegionAtPixel((col + 0.5) * TILE_SIZE, (row + 0.5) * TILE_SIZE);
      if (reg) {
        const localDest = scanBounds(
          reg.localCol0,
          reg.localRow0,
          Math.min(this.level.cols, reg.localCol0 + reg.cols),
          Math.min(this.level.rows, reg.localRow0 + reg.rows)
        );
        if (localDest) return localDest;
      }
    }

    return scanBounds(0, 0, this.level.cols, this.level.rows);
  }

  private tryPortalTeleport(
    ent: { x: number; y: number; w: number; h: number; vx: number; vy: number; portalCd: number; grounded?: boolean },
    isPlayer: boolean
  ): boolean {
    if (ent.portalCd > 0) return false;
    const c = clamp(Math.floor(ent.x / TILE_SIZE), 0, this.level.cols - 1);
    const r = clamp(Math.floor(ent.y / TILE_SIZE), 0, this.level.rows - 1);
    const t = this.tiles[r][c];
    if (t !== TileType.PORTAL_A && t !== TileType.PORTAL_B) return false;

    const pcx = (c + 0.5) * TILE_SIZE;
    const pcy = (r + 0.5) * TILE_SIZE;
    if (Math.hypot(ent.x - pcx, ent.y - pcy) > 28) return false;

    const dest = this.findLinkedPortal(c, r, t);
    if (!dest) return false;

    const srcRot = ((this.rotations[r]?.[c] ?? 0) & 3) as Rotation;
    const dstRot = dest.rot;
    const normalFor = (rot: Rotation): [number, number] => {
      if (rot === 1) return [1, 0];
      if (rot === 2) return [0, 1];
      if (rot === 3) return [-1, 0];
      return [0, -1];
    };
    const [nx, ny] = normalFor(dstRot);

    const destCx = (dest.col + 0.5) * TILE_SIZE;
    const destCy = (dest.row + 0.5) * TILE_SIZE;
    const offset = dstRot === 0 ? 0 : 12;
    let tx = destCx + nx * offset;
    let ty = destCy + ny * offset;
    // Keep inside non-solid bounds
    const tCol = clamp(Math.floor(tx / TILE_SIZE), 1, this.level.cols - 2);
    const tRow = clamp(Math.floor(ty / TILE_SIZE), 1, this.level.rows - 2);
    if (this.isTileSolid(tCol, tRow, !isPlayer)) {
      tx = destCx;
      ty = destCy;
    }

    const spd = Math.hypot(ent.vx, ent.vy);
    if (srcRot !== dstRot) {
      const launchSpd = Math.max(spd, dstRot === 0 ? 460 : 340);
      ent.vx = nx * launchSpd;
      ent.vy = ny * launchSpd;
      if (isPlayer && Math.abs(nx) > 0.5) {
        this.player.facing = nx > 0 ? 1 : -1;
        this.player.bounceLockTimer = Math.max(this.player.bounceLockTimer, 0.22);
      } else if (isPlayer && ny < -0.5) {
        this.player.bounceLockTimer = Math.max(this.player.bounceLockTimer, 0.26);
      }
    }
    if (isPlayer && this.player.dashTimer > 0 && srcRot !== dstRot) {
      this.player.dashDirX = nx;
      this.player.dashDirY = ny;
    }

    ent.x = tx;
    ent.y = ty;
    ent.portalCd = 0.4;
    if (ent.grounded !== undefined) ent.grounded = false;
    if (isPlayer) {
      this.player.prevX = tx;
      this.player.prevY = ty;
      this.player.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
      this.applySquash(0.76, 1.28);
    }

    const srcIdx = r * this.level.cols + c;
    const dstIdx = dest.row * this.level.cols + dest.col;
    this.portalFlashMap.set(srcIdx, 0.44);
    this.portalFlashMap.set(dstIdx, 0.44);

    const srcCol = t === TileType.PORTAL_A ? '#38f9d7' : '#e040fb';
    const dstCol = dest.kind === TileType.PORTAL_A ? '#38f9d7' : '#e040fb';
    if (isPlayer) {
      this.portalWarpAnim = { x: tx, y: ty, color: dstCol, timer: 0, dur: 0.28, kind: 'out' };
      this.chromaticFlash = Math.max(this.chromaticFlash, 0.32);
    }
    this.addShockwave(pcx, pcy, 74, srcCol, 420);
    this.addShockwave(destCx, destCy, 86, dstCol, 460);
    this.spawnParticles(pcx, pcy, 16, srcCol, 200, 0.34, 3.4, 0, 'spark');
    this.spawnParticles(destCx, destCy, 20, dstCol, 230, 0.38, 3.6, 0, 'spark');
    this.audio?.portalWarp(dest.kind === TileType.PORTAL_A);
    return true;
  }

  private completeKeyDoorUnlock(hitCol: number, hitRow: number): void {
    const theme = ZONES[this.level.zone];
    for (let dr = -3; dr <= 3; dr++) {
      const r = hitRow + dr;
      if (r > 0 && r < this.level.rows - 1 && this.tiles[r][hitCol] === TileType.KEY_DOOR) {
        const idx = r * this.level.cols + hitCol;
        this.unlockedKeyDoors.add(idx);
        if (!this.keyDoorAnimMap.has(idx)) {
          this.keyDoorAnimMap.set(idx, 0.02);
        }
        this.spawnParticles((hitCol + 0.5) * TILE_SIZE, (r + 0.5) * TILE_SIZE, 12, '#ffd166', 180, 0.45, 3.5, 40);
      }
    }
    this.audio?.doorOpen();
    this.addShockwave((hitCol + 0.5) * TILE_SIZE, (hitRow + 0.5) * TILE_SIZE, 130, theme.accent, 420);
    this.showToast('Security Door unlocked!');
  }

  private unlockKeyDoorColumn(hitCol: number, hitRow: number): boolean {
    const flightIdx = this.keyFlights.findIndex((kf) => kf.targetCol === hitCol);
    if (flightIdx >= 0) {
      // Wait for the key flight + insertion + lock-turn animation to finish before unlocking
      return false;
    }
    if (this.keysHeld <= 0) {
      if (this.lockedDoorToastCd <= 0) {
        this.lockedDoorToastCd = 2.0;
        this.showToast('Locked Security Door — Find the Security Key!');
      }
      return false;
    }
    let minR = hitRow;
    let maxR = hitRow;
    while (minR - 1 > 0 && this.tiles[minR - 1][hitCol] === TileType.KEY_DOOR) minR--;
    while (maxR + 1 < this.level.rows - 1 && this.tiles[maxR + 1][hitCol] === TileType.KEY_DOOR) maxR++;
    const midR = Math.floor((minR + maxR) * 0.5);
    const doorCx = (hitCol + 0.5) * TILE_SIZE;
    const doorCy = ((minR + maxR + 1) * 0.5) * TILE_SIZE;
    this.keysHeld--;
    this.keyFlights.push({
      id: `kf_${hitCol}_${midR}_${this.worldTime.toFixed(3)}`,
      startX: this.player.x,
      startY: this.player.y - 18,
      curX: this.player.x,
      curY: this.player.y - 18,
      targetX: doorCx,
      targetY: doorCy,
      targetCol: hitCol,
      targetRow: midR,
      t: 0,
      dur: 1.2,
      lockTurnPlayed: false,
    });
    this.audio?.keyFly();
    this.spawnParticles(this.player.x, this.player.y - 16, 8, '#ffd166', 140, 0.34, 3.0, -20);
    return false;
  }

  /** Safely displaces an entity (e.g. from conveyor belt or moving platform) without clipping into solid tiles or THIN_SOLID beams */
  private moveEntityClamped(
    ent: { x: number; y: number; w: number; h: number },
    dx: number,
    dy: number,
    isPlayer: boolean
  ): void {
    const hw = ent.w * 0.5;
    const hh = ent.h * 0.5;

    if (dx !== 0) {
      const prevX = ent.x;
      ent.x += dx;
      const topR = Math.floor((ent.y - hh + 4) / TILE_SIZE);
      const botR = Math.floor((ent.y + hh - 4) / TILE_SIZE);
      if (dx > 0) {
        const rightC = Math.floor((ent.x + hw) / TILE_SIZE);
        for (let r = topR; r <= botR; r++) {
          if (r < 0 || r >= this.level.rows) continue;
          if (this.isTileSolid(rightC, r, !isPlayer)) {
            ent.x = rightC * TILE_SIZE - hw - 0.01;
            break;
          }
        }
        const leftC0 = Math.floor((ent.x - hw) / TILE_SIZE);
        for (let r = topR; r <= botR; r++) {
          for (let c = leftC0; c <= rightC; c++) {
            const rect = this.getThinSolidAt(c, r, isPlayer);
            if (
              rect &&
              ent.y + hh - 4 > rect.y0 &&
              ent.y - hh + 4 < rect.y1 &&
              ent.x + hw > rect.x0 &&
              ent.x - hw < rect.x1 &&
              prevX + hw <= rect.x0 + 16
            ) {
              ent.x = rect.x0 - hw - 0.01;
            }
          }
        }
      } else {
        const leftC = Math.floor((ent.x - hw) / TILE_SIZE);
        for (let r = topR; r <= botR; r++) {
          if (r < 0 || r >= this.level.rows) continue;
          if (this.isTileSolid(leftC, r, !isPlayer)) {
            ent.x = (leftC + 1) * TILE_SIZE + hw + 0.01;
            break;
          }
        }
        const rightC0 = Math.floor((ent.x + hw) / TILE_SIZE);
        for (let r = topR; r <= botR; r++) {
          for (let c = leftC; c <= rightC0; c++) {
            const rect = this.getThinSolidAt(c, r, isPlayer);
            if (
              rect &&
              ent.y + hh - 4 > rect.y0 &&
              ent.y - hh + 4 < rect.y1 &&
              ent.x + hw > rect.x0 &&
              ent.x - hw < rect.x1 &&
              prevX - hw >= rect.x1 - 16
            ) {
              ent.x = rect.x1 + hw + 0.01;
            }
          }
        }
      }
    }

    if (dy !== 0) {
      const prevY = ent.y;
      ent.y += dy;
      const leftC = Math.floor((ent.x - hw + 4) / TILE_SIZE);
      const rightC = Math.floor((ent.x + hw - 4) / TILE_SIZE);
      if (dy > 0) {
        const botRow = Math.floor((ent.y + hh) / TILE_SIZE);
        for (let c = leftC; c <= rightC; c++) {
          if (c < 0 || c >= this.level.cols || botRow < 0 || botRow >= this.level.rows) continue;
          if (this.isTileSolid(c, botRow, !isPlayer)) {
            ent.y = botRow * TILE_SIZE - hh - 0.01;
            break;
          }
        }
        const topRow0 = Math.floor((ent.y - hh) / TILE_SIZE);
        for (let r = topRow0; r <= botRow; r++) {
          for (let c = leftC; c <= rightC; c++) {
            const rect = this.getThinSolidAt(c, r, isPlayer);
            if (
              rect &&
              ent.x + hw - 4 > rect.x0 &&
              ent.x - hw + 4 < rect.x1 &&
              ent.y + hh > rect.y0 &&
              ent.y - hh < rect.y1 &&
              prevY + hh <= rect.y0 + 16
            ) {
              ent.y = rect.y0 - hh - 0.01;
            }
          }
        }
      } else {
        const topRow = Math.floor((ent.y - hh) / TILE_SIZE);
        for (let c = leftC; c <= rightC; c++) {
          if (c < 0 || c >= this.level.cols || topRow < 0 || topRow >= this.level.rows) continue;
          if (this.isTileSolid(c, topRow, !isPlayer)) {
            ent.y = (topRow + 1) * TILE_SIZE + hh + 0.01;
            break;
          }
        }
        const botRow0 = Math.floor((ent.y + hh) / TILE_SIZE);
        for (let r = topRow; r <= botRow0; r++) {
          for (let c = leftC; c <= rightC; c++) {
            const rect = this.getThinSolidAt(c, r, isPlayer);
            if (
              rect &&
              ent.x + hw - 4 > rect.x0 &&
              ent.x - hw + 4 < rect.x1 &&
              ent.y + hh > rect.y0 &&
              ent.y - hh < rect.y1 &&
              prevY - hh >= rect.y1 - 16
            ) {
              ent.y = rect.y1 + hh + 0.01;
            }
          }
        }
      }
    }
  }

  private triggerCelesteRespawn(restoreFullHp: boolean, returnToCheckpoint = false): void {
    const theme = ZONES[this.level.zone];
    const p = this.player;
    this.returnCarriedTubeToOrigin();
    this.deaths++;
    p.vx = 0;
    p.vy = 0;
    p.dashTimer = 0;
    p.slingshotTimer = 0;
    p.slingshotTargetId = null;
    p.slingshotTrail = [];
    p.dropThroughTimer = 0;
    p.invuln = 0.95;
    this.audio?.setThrusterHum(false);
    this.audio?.celesteDeath();
    this.addShockwave(p.x, p.y, 135, theme.danger, 440);
    this.spawnParticles(p.x, p.y, 26, theme.danger, 260, 0.45, 3.8, 0);
    this.spawnParticles(p.x, p.y, 14, '#ffffff', 220, 0.35, 3.0, 0);

    const anchor = returnToCheckpoint
      ? { ...(this.lastCheckpointAnchor ?? this.spawnPoint), gravDir: 1 as GravityDir }
      : (this.safeRespawnPoint ?? { x: this.spawnPoint.x, y: this.spawnPoint.y, gravDir: 1 as GravityDir });
    this.celesteRespawn = {
      phase: 'burst',
      timer: 0,
      duration: returnToCheckpoint ? 0.36 : 0.22,
      deathX: p.x,
      deathY: p.y,
      targetX: anchor.x,
      targetY: anchor.y,
      targetGravDir: anchor.gravDir,
      restoreFullHp,
      returnToCheckpoint,
      wipeDir: p.facing >= 0 ? 1 : -1,
      expectPx: p.x,
      expectPy: p.y,
      color: returnToCheckpoint ? '#38f9d7' : theme.accent,
    };
  }

  private damagePlayer(instantHazard: boolean): void {
    if (this.outcome !== 'none' || this.celesteRespawn) return;
    if (!instantHazard && this.player.invuln > 0) return;
    if (this.hackedEnemyId !== null) {
      this.ejectHack('body_hit');
    }

    const theme = ZONES[this.level.zone];
    this.player.hp = Math.max(0, this.player.hp - 1);
    this.player.hitFlash = 0.08;
    this.hitstop = 0.05;
    this.trauma = Math.min(1, this.trauma + 0.72);
    this.damageVignetteAlpha = 0.78;
    this.damageVignetteDirX = -this.player.facing;
    this.damageVignetteDirY = 0;
    this.chromaticFlash = 0.65;
    this.spawnParticles(this.player.x, this.player.y, 24, theme.danger, 240, 0.5, 4, 160, 'spark');
    this.addFloatingText(this.player.x, this.player.y - 26, '-1 ♥', '#ff2a78', 1.15);

    // 0-HP Hollow Knight-style shatter: returns to last synchronized Checkpoint Balise with full Hull!
    if (this.player.hp <= 0) {
      this.triggerCelesteRespawn(true, true);
      return;
    }

    // Single-hit hazard with remaining hearts: crisp Celeste safe-ledge reassembly keeping current HP
    if (instantHazard) {
      this.triggerCelesteRespawn(false, false);
      return;
    }

    this.audio?.hurt();
    this.player.invuln = 1.15;
    this.player.vx = -this.player.facing * 240;
    this.player.vy = -190 * this.player.gravDir;
  }

  /** Moves grounded enemies (hostile or hacked) riding on top of Conveyor belts cleanly with wall/edge gravity support. */
  private applyConveyorToEnemy(e: EnemyEntity, dt: number): void {
    if (
      e.kind === 'drone' ||
      e.kind === 'turret' ||
      e.kind === 'blinker' ||
      e.kind === 'alarm' ||
      e.kind === 'manta' ||
      e.kind === 'lens' ||
      e.kind === 'coil' ||
      e.kind === 'tether' ||
      e.kind === 'lattice' ||
      e.kind === 'horizon' ||
      e.kind === 'pendulum' ||
      e.kind === 'dredge'
    ) {
      return;
    }
    if ((e.kind === 'cutter' || e.kind === 'glaive') && e.surface < 0) return;
    if (e.kind === 'cutter' && e.state === 'slash') return;

    const halfH = e.kind === 'boss' ? 30 : e.kind === 'shooter' ? 24 : 22;
    const footRow = clamp(Math.floor((e.y + halfH + 5) / TILE_SIZE), 0, this.level.rows - 1);
    const midCol = clamp(Math.floor(e.x / TILE_SIZE), 0, this.level.cols - 1);
    const floorTile = this.tiles[footRow]?.[midCol];
    const onConveyor =
      (floorTile === TileType.CONVEY_L || floorTile === TileType.CONVEY_R) &&
      Math.abs(e.y + halfH - footRow * TILE_SIZE) <= 8;

    if (onConveyor) {
      this.conveyorCarriedEnemies.add(e.id);
      const dir = floorTile === TileType.CONVEY_R ? 1 : -1;
      const stepX = dir * 155 * dt;
      const rad = Math.max(16, e.radius || 20);
      const sideCol = Math.floor((e.x + stepX + dir * rad) / TILE_SIZE);
      const bodyRow = clamp(Math.floor(e.y / TILE_SIZE), 0, this.level.rows - 1);
      if (!this.isTileSolid(sideCol, bodyRow, false)) {
        const minX = TILE_SIZE + rad;
        const maxX = (this.level.cols - 1) * TILE_SIZE - rad;
        e.x = clamp(e.x + stepX, minX, maxX);
        if (e.x < e.homeMinX) e.homeMinX = e.x;
        if (e.x > e.homeMaxX) e.homeMaxX = e.x;
      }
      return;
    }

    // Gravity catch ONLY when a grounded unit that rode a conveyor gets carried off the belt edge
    if (
      this.conveyorCarriedEnemies.has(e.id) &&
      (e.kind === 'sentinel' || e.kind === 'shield' || e.kind === 'magnet' || e.kind === 'shooter')
    ) {
      const hasFloorSupport =
        this.isTileSolid(midCol, footRow, true) ||
        this.tiles[footRow]?.[midCol] === TileType.ONEWAY ||
        this.tiles[footRow]?.[midCol] === TileType.BRIDGE_DECK ||
        this.tiles[footRow]?.[midCol] === TileType.FALL;
      if (!hasFloorSupport || e.y + halfH < footRow * TILE_SIZE - 4) {
        e.vy = clamp(e.vy + 1150 * dt, -500, 620);
        const ny = e.y + e.vy * dt;
        const nextFootRow = clamp(Math.floor((ny + halfH) / TILE_SIZE), 0, this.level.rows - 1);
        const nextTile = this.tiles[nextFootRow]?.[midCol];
        const landSupport =
          this.isTileSolid(midCol, nextFootRow, true) ||
          nextTile === TileType.ONEWAY ||
          nextTile === TileType.BRIDGE_DECK ||
          nextTile === TileType.FALL;
        if (e.vy >= 0 && landSupport && e.y + halfH <= nextFootRow * TILE_SIZE + 14) {
          e.y = nextFootRow * TILE_SIZE - halfH;
          e.floorY = nextFootRow * TILE_SIZE;
          e.vy = 0;
          this.conveyorCarriedEnemies.delete(e.id);
        } else {
          e.y = clamp(ny, TILE_SIZE + halfH, (this.level.rows - 1) * TILE_SIZE - halfH);
        }
      } else {
        this.conveyorCarriedEnemies.delete(e.id);
      }
    }
  }

  private resolveGridCollisions(
    ent: { x: number; y: number; w: number; h: number; vx: number; vy: number; grounded?: boolean },
    dt: number,
    isPlayer: boolean,
    input?: InputState
  ): {
    touchedFloorTile: TileType;
    floorCol: number;
    floorRow: number;
    bounceLaunchX: number;
    bounceLaunchY: number;
    bounceCol: number;
    bounceRow: number;
  } {
    const hw = ent.w * 0.5;
    const hh = ent.h * 0.5;
    const gDir = isPlayer ? this.player.gravDir : 1;
    let touchedFloorTile = TileType.AIR;
    let floorCol = -1;
    let floorRow = -1;
    let anyGrounded = false;
    let bounceLaunchX = 0;
    let bounceLaunchY = 0;
    let bounceCol = -1;
    let bounceRow = -1;

    // Velocity sub-stepping prevents tunneling during high-speed Dash (820px/s) or Bounce (920px/s)
    const maxDisp = Math.max(Math.abs(ent.vx * dt), Math.abs(ent.vy * dt));
    const steps = Math.min(6, Math.max(1, Math.ceil(maxDisp / 14)));
    const subDt = dt / steps;

    for (let s = 0; s < steps; s++) {
      // Axis X
      const subPrevX = ent.x;
      ent.x += ent.vx * subDt;
      const topR = Math.floor((ent.y - hh + 4) / TILE_SIZE);
      const botR = Math.floor((ent.y + hh - 4) / TILE_SIZE);

      if (ent.vx > 0) {
        const rightC = Math.floor((ent.x + hw) / TILE_SIZE);
        for (let r = topR; r <= botR; r++) {
          const inCur = r >= 0 && r < this.level.rows && rightC >= 0 && rightC < this.level.cols;
          const nbInfo = !inCur && isPlayer ? this.getNeighborCellInfo(rightC, r) : null;
          if (!inCur && !nbInfo) continue;
          const t = inCur ? this.tiles[r][rightC] : nbInfo!.tile;
          const rot = inCur ? (((this.rotations[r]?.[rightC] ?? 0) & 3) as Rotation) : nbInfo!.rot;
          if (inCur && isPlayer && this.player.dashTimer > 0 && this.player.dashDirX > 0.25 && t === TileType.CRACK) {
            this.shatterCrackTile(rightC, r);
            continue;
          }
          if (inCur && isPlayer && t === TileType.KEY_DOOR && !this.unlockedKeyDoors.has(r * this.level.cols + rightC)) {
            if (this.unlockKeyDoorColumn(rightC, r)) continue;
          }
          // 4-Way One-Way Barrier facing LEFT (rot === 3): pass moving LEFT, solid wall blocking rightward entry
          if (t === TileType.ONEWAY && rot === 3 && subPrevX + hw <= rightC * TILE_SIZE + 14) {
            ent.x = rightC * TILE_SIZE - hw - 0.01;
            ent.vx = isPlayer ? 0 : -ent.vx * 0.3;
            break;
          }
          // Compact floor Bounce Pad (rot=0, bottom 24px): walking straight onto pad launches Nova upward cleanly
          if (inCur && t === TileType.BOUNCE && rot === 0 && ent.y + hh > r * TILE_SIZE + 38) {
            bounceLaunchY = -920;
            bounceCol = rightC;
            bounceRow = r;
          }
          if (this.isTileSolid(rightC, r, !isPlayer)) {
            // Celeste-style vertical corner nudge (10px) so grazing a ledge lip during horizontal Dash glides smoothly
            if (isPlayer && this.player.dashTimer > 0 && Math.abs(this.player.dashDirY) < 0.25 && topR !== botR) {
              const curCol = Math.floor(ent.x / TILE_SIZE);
              const topSolid = this.isTileSolid(rightC, topR, false);
              const botSolid = this.isTileSolid(rightC, botR, false);
              if (botSolid && !topSolid && !this.isTileSolid(curCol, topR, false) && (ent.y + hh) - botR * TILE_SIZE <= 10) {
                ent.y = botR * TILE_SIZE - hh - 0.2;
                break;
              }
              if (topSolid && !botSolid && !this.isTileSolid(curCol, botR, false) && (topR + 1) * TILE_SIZE - (ent.y - hh) <= 10) {
                ent.y = (topR + 1) * TILE_SIZE + hh + 0.2;
                break;
              }
            }
            ent.x = rightC * TILE_SIZE - hw - 0.01;
            ent.vx = isPlayer ? 0 : -ent.vx * 0.3;
            if (inCur && isPlayer && t === TileType.SWITCH_TRIG) {
              this.triggerSwitchBlocks(rightC, r);
            }
            // Rotated Bounce Pad facing LEFT (rot=3) launches entity LEFT when hit from left side
            if (inCur && t === TileType.BOUNCE && rot === 3) {
              bounceLaunchX = -780;
              bounceCol = rightC;
              bounceRow = r;
            }
            if (isPlayer && this.player.dashTimer > 0 && Math.abs(this.player.dashDirX) > 0.25 && subPrevX + hw <= rightC * TILE_SIZE + 8) {
              this.player.dashTimer = 0;
            }
            break;
          }
        }
        // Thin Solid 18px 4-edge slab collision (X rightward)
        const thinC0 = Math.floor((ent.x - hw) / TILE_SIZE);
        const thinC1 = Math.floor((ent.x + hw) / TILE_SIZE);
        for (let r = topR; r <= botR; r++) {
          for (let c = thinC0; c <= thinC1; c++) {
            const rect = this.getThinSolidAt(c, r, isPlayer);
            if (
              rect &&
              ent.y + hh - 4 > rect.y0 &&
              ent.y - hh + 4 < rect.y1 &&
              ent.x + hw > rect.x0 &&
              ent.x - hw < rect.x1 &&
              subPrevX + hw <= rect.x0 + 16
            ) {
              ent.x = rect.x0 - hw - 0.01;
              ent.vx = isPlayer ? 0 : -ent.vx * 0.3;
            }
          }
        }
      } else if (ent.vx < 0) {
        const leftC = Math.floor((ent.x - hw) / TILE_SIZE);
        for (let r = topR; r <= botR; r++) {
          const inCur = r >= 0 && r < this.level.rows && leftC >= 0 && leftC < this.level.cols;
          const nbInfo = !inCur && isPlayer ? this.getNeighborCellInfo(leftC, r) : null;
          if (!inCur && !nbInfo) continue;
          const t = inCur ? this.tiles[r][leftC] : nbInfo!.tile;
          const rot = inCur ? (((this.rotations[r]?.[leftC] ?? 0) & 3) as Rotation) : nbInfo!.rot;
          if (inCur && isPlayer && this.player.dashTimer > 0 && this.player.dashDirX < -0.25 && t === TileType.CRACK) {
            this.shatterCrackTile(leftC, r);
            continue;
          }
          if (inCur && isPlayer && t === TileType.KEY_DOOR && !this.unlockedKeyDoors.has(r * this.level.cols + leftC)) {
            if (this.unlockKeyDoorColumn(leftC, r)) continue;
          }
          // 4-Way One-Way Barrier facing RIGHT (rot === 1): pass moving RIGHT, solid wall blocking leftward entry
          if (t === TileType.ONEWAY && rot === 1 && subPrevX - hw >= (leftC + 1) * TILE_SIZE - 14) {
            ent.x = (leftC + 1) * TILE_SIZE + hw + 0.01;
            ent.vx = isPlayer ? 0 : -ent.vx * 0.3;
            break;
          }
          // Compact floor Bounce Pad (rot=0, bottom 24px): walking straight onto pad launches Nova upward cleanly
          if (inCur && t === TileType.BOUNCE && rot === 0 && ent.y + hh > r * TILE_SIZE + 38) {
            bounceLaunchY = -920;
            bounceCol = leftC;
            bounceRow = r;
          }
          if (this.isTileSolid(leftC, r, !isPlayer)) {
            // Celeste-style vertical corner nudge (10px) when grazing a ledge lip during leftward horizontal Dash
            if (isPlayer && this.player.dashTimer > 0 && Math.abs(this.player.dashDirY) < 0.25 && topR !== botR) {
              const curCol = Math.floor(ent.x / TILE_SIZE);
              const topSolid = this.isTileSolid(leftC, topR, false);
              const botSolid = this.isTileSolid(leftC, botR, false);
              if (botSolid && !topSolid && !this.isTileSolid(curCol, topR, false) && (ent.y + hh) - botR * TILE_SIZE <= 10) {
                ent.y = botR * TILE_SIZE - hh - 0.2;
                break;
              }
              if (topSolid && !botSolid && !this.isTileSolid(curCol, botR, false) && (topR + 1) * TILE_SIZE - (ent.y - hh) <= 10) {
                ent.y = (topR + 1) * TILE_SIZE + hh + 0.2;
                break;
              }
            }
            ent.x = (leftC + 1) * TILE_SIZE + hw + 0.01;
            ent.vx = isPlayer ? 0 : -ent.vx * 0.3;
            if (inCur && isPlayer && t === TileType.SWITCH_TRIG) {
              this.triggerSwitchBlocks(leftC, r);
            }
            // Rotated Bounce Pad facing RIGHT (rot=1) launches entity RIGHT when hit from right side
            if (inCur && t === TileType.BOUNCE && rot === 1) {
              bounceLaunchX = 780;
              bounceCol = leftC;
              bounceRow = r;
            }
            if (isPlayer && this.player.dashTimer > 0 && Math.abs(this.player.dashDirX) > 0.25 && subPrevX - hw >= (leftC + 1) * TILE_SIZE - 8) {
              this.player.dashTimer = 0;
            }
            break;
          }
        }
        // Thin Solid 18px 4-edge slab collision (X leftward)
        const thinC0 = Math.floor((ent.x - hw) / TILE_SIZE);
        const thinC1 = Math.floor((ent.x + hw) / TILE_SIZE);
        for (let r = topR; r <= botR; r++) {
          for (let c = thinC0; c <= thinC1; c++) {
            const rect = this.getThinSolidAt(c, r, isPlayer);
            if (
              rect &&
              ent.y + hh - 4 > rect.y0 &&
              ent.y - hh + 4 < rect.y1 &&
              ent.x + hw > rect.x0 &&
              ent.x - hw < rect.x1 &&
              subPrevX - hw >= rect.x1 - 16
            ) {
              ent.x = rect.x1 + hw + 0.01;
              ent.vx = isPlayer ? 0 : -ent.vx * 0.3;
            }
          }
        }
      }

      // Axis Y
      const subPrevY = ent.y;
      ent.y += ent.vy * subDt;
      const leftC = Math.floor((ent.x - hw + 4) / TILE_SIZE);
      const rightC = Math.floor((ent.x + hw - 4) / TILE_SIZE);

      if (ent.vy >= 0) {
        const botRow = Math.floor((ent.y + hh) / TILE_SIZE);
        for (let c = leftC; c <= rightC; c++) {
          const inCur = c >= 0 && c < this.level.cols && botRow >= 0 && botRow < this.level.rows;
          const nbInfo = !inCur && isPlayer ? this.getNeighborCellInfo(c, botRow) : null;
          if (!inCur && !nbInfo) continue;
          const t = inCur ? this.tiles[botRow][c] : nbInfo!.tile;
          const rot = inCur ? (((this.rotations[botRow]?.[c] ?? 0) & 3) as Rotation) : nbInfo!.rot;
          if (inCur && isPlayer && (this.player.slamming || (this.player.dashTimer > 0 && this.player.dashDirY > 0.25)) && t === TileType.CRACK) {
            this.shatterCrackTile(c, botRow);
            continue;
          }
          if (inCur && isPlayer && t === TileType.KEY_DOOR && !this.unlockedKeyDoors.has(botRow * this.level.cols + c)) {
            if (this.unlockKeyDoorColumn(c, botRow)) continue;
          }
          if (this.isTileSolid(c, botRow, !isPlayer)) {
            // Head-nudge corner correction when jumping downward in inverted gravity
            if (isPlayer && gDir === -1 && !this.player.inZeroG && this.player.dashTimer <= 0 && ent.vy > 0 && leftC !== rightC) {
              const leftSolid = this.isTileSolid(leftC, botRow, false);
              const rightSolid = this.isTileSolid(rightC, botRow, false);
              if (leftSolid && !rightSolid && (leftC + 1) * TILE_SIZE - (ent.x - hw) <= 8) {
                ent.x = (leftC + 1) * TILE_SIZE + hw + 0.2;
                break;
              }
              if (rightSolid && !leftSolid && (ent.x + hw) - rightC * TILE_SIZE <= 8) {
                ent.x = rightC * TILE_SIZE - hw - 0.2;
                break;
              }
            }
            ent.y = botRow * TILE_SIZE - hh - 0.01;
            ent.vy = isPlayer ? 0 : -ent.vy * 0.25;
            if (inCur && isPlayer && t === TileType.SWITCH_TRIG) {
              this.triggerSwitchBlocks(c, botRow);
            }
            if (inCur && t === TileType.BOUNCE && rot === 0) {
              bounceLaunchY = isPlayer && this.player.slamming ? -1200 : -920;
              bounceCol = c;
              bounceRow = botRow;
            }
            if (gDir === 1) {
              anyGrounded = true;
              touchedFloorTile = t;
              floorCol = clamp(c, 0, this.level.cols - 1);
              floorRow = clamp(botRow, 0, this.level.rows - 1);
            }
            break;
          }
          // Compact floor Bounce Pad (rot === 0): lower 24px pad top sits at botRow * TILE_SIZE + 40
          if (t === TileType.BOUNCE && rot === 0) {
            const padTopY = botRow * TILE_SIZE + 40;
            if (ent.y + hh >= padTopY && subPrevY + hh <= padTopY + 18) {
              ent.y = padTopY - hh - 0.01;
              ent.vy = 0;
              if (inCur) {
                bounceLaunchY = isPlayer && this.player.slamming ? -1200 : -920;
                bounceCol = c;
                bounceRow = botRow;
              }
              break;
            }
          }
          // 4-Way One-Way Up, Crumble Bridge Slab, Slim Conveyor/Sticky top-deck, OR Suspension Bridge (only BRIDGE_DECK drops on Down!)
          const isTopOneWay = t === TileType.ONEWAY && rot === 0;
          const isTopBridge = t === TileType.BRIDGE_DECK && rot !== 2 && gDir === 1;
          const isTopCrumble =
            inCur &&
            t === TileType.FALL &&
            this.crumbles.find((b) => b.col === c && b.row === botRow)?.state !== 'fallen';
          const isTopSlimDeck =
            t === TileType.CONVEY_L ||
            t === TileType.CONVEY_R ||
            (t === TileType.STICKY && !this.isEmbeddedSticky(c, botRow));
          if (isTopOneWay || isTopBridge || isTopCrumble || isTopSlimDeck) {
            const canDrop = isPlayer && isTopBridge && (gDir === 1 || this.player.inZeroG);
            const wantsDrop = canDrop && (input?.down || this.player.dropThroughTimer > 0);
            if (wantsDrop) {
              if (isPlayer && input?.down) {
                this.player.dropThroughTimer = Math.max(this.player.dropThroughTimer, 0.18);
              }
            } else if (subPrevY + hh <= botRow * TILE_SIZE + 14) {
              ent.y = botRow * TILE_SIZE - hh - 0.01;
              ent.vy = 0;
              if (gDir === 1) {
                anyGrounded = true;
                touchedFloorTile = t;
                floorCol = clamp(c, 0, this.level.cols - 1);
                floorRow = clamp(botRow, 0, this.level.rows - 1);
              }
              if (inCur && t === TileType.BRIDGE_DECK) {
                this.bridgeSagMap.set(botRow * this.level.cols + c, 4.5);
              }
              break;
            }
          }
        }
        // Thin Solid 18px 4-edge slab collision (Y downward)
        const thinR0 = Math.floor((ent.y - hh) / TILE_SIZE);
        const thinR1 = Math.floor((ent.y + hh) / TILE_SIZE);
        for (let r = thinR0; r <= thinR1; r++) {
          for (let c = leftC; c <= rightC; c++) {
            const rect = this.getThinSolidAt(c, r, isPlayer);
            if (
              rect &&
              ent.x + hw - 4 > rect.x0 &&
              ent.x - hw + 4 < rect.x1 &&
              ent.y + hh > rect.y0 &&
              ent.y - hh < rect.y1 &&
              subPrevY + hh <= rect.y0 + 16
            ) {
              ent.y = rect.y0 - hh - 0.01;
              ent.vy = isPlayer ? 0 : -ent.vy * 0.25;
              if (gDir === 1) {
                anyGrounded = true;
                touchedFloorTile = TileType.THIN_SOLID;
                floorCol = clamp(c, 0, this.level.cols - 1);
                floorRow = clamp(r, 0, this.level.rows - 1);
              }
            }
          }
        }
      } else if (ent.vy < 0) {
        const topRow = Math.floor((ent.y - hh) / TILE_SIZE);
        for (let c = leftC; c <= rightC; c++) {
          const inCur = c >= 0 && c < this.level.cols && topRow >= 0 && topRow < this.level.rows;
          const nbInfo = !inCur && isPlayer ? this.getNeighborCellInfo(c, topRow) : null;
          if (!inCur && !nbInfo) continue;
          const t = inCur ? this.tiles[topRow][c] : nbInfo!.tile;
          const rot = inCur ? (((this.rotations[topRow]?.[c] ?? 0) & 3) as Rotation) : nbInfo!.rot;
          if (inCur && isPlayer && this.player.dashTimer > 0 && this.player.dashDirY < -0.25 && t === TileType.CRACK) {
            this.shatterCrackTile(c, topRow);
            continue;
          }
          if (inCur && isPlayer && t === TileType.KEY_DOOR && !this.unlockedKeyDoors.has(topRow * this.level.cols + c)) {
            if (this.unlockKeyDoorColumn(c, topRow)) continue;
          }
          if (this.isTileSolid(c, topRow, !isPlayer)) {
            // Head-nudge corner correction when jumping upward in normal gravity
            if (isPlayer && gDir === 1 && !this.player.inZeroG && this.player.dashTimer <= 0 && leftC !== rightC) {
              const leftSolid = this.isTileSolid(leftC, topRow, false);
              const rightSolid = this.isTileSolid(rightC, topRow, false);
              if (leftSolid && !rightSolid && (leftC + 1) * TILE_SIZE - (ent.x - hw) <= 8) {
                ent.x = (leftC + 1) * TILE_SIZE + hw + 0.2;
                break;
              }
              if (rightSolid && !leftSolid && (ent.x + hw) - rightC * TILE_SIZE <= 8) {
                ent.x = rightC * TILE_SIZE - hw - 0.2;
                break;
              }
            }
            ent.y = (topRow + 1) * TILE_SIZE + hh + 0.01;
            ent.vy = isPlayer ? 0 : -ent.vy * 0.25;
            if (isPlayer && t === TileType.SWITCH_TRIG) {
              this.triggerSwitchBlocks(c, topRow);
            }
            if (t === TileType.BOUNCE && rot === 2) {
              bounceLaunchY = 920;
              bounceCol = c;
              bounceRow = topRow;
            }
            if (gDir === -1) {
              anyGrounded = true;
              touchedFloorTile = t;
              floorCol = c;
              floorRow = topRow;
            }
            break;
          }
          // 4-Way One-Way Down (no Up drop-through!), Crumble Bridge underside (20px thin deck in Gravity Flip), OR Inverted Bridge Deck
          const isBotOneWay = t === TileType.ONEWAY && rot === 2;
          const isBotBridge = t === TileType.BRIDGE_DECK && rot === 2 && gDir === -1;
          const crumbleDeckBotY = topRow * TILE_SIZE + 20;
          const isBotCrumble =
            inCur &&
            t === TileType.FALL &&
            gDir === -1 &&
            this.crumbles.find((b) => b.col === c && b.row === topRow)?.state !== 'fallen';
          if (isBotOneWay || isBotBridge) {
            const canDrop = isPlayer && isBotBridge && (gDir === -1 || this.player.inZeroG);
            const wantsDrop = canDrop && (input?.up || this.player.dropThroughTimer > 0);
            if (wantsDrop) {
              if (isPlayer && input?.up) {
                this.player.dropThroughTimer = Math.max(this.player.dropThroughTimer, 0.18);
              }
            } else if (subPrevY - hh >= (topRow + 1) * TILE_SIZE - 14) {
              ent.y = (topRow + 1) * TILE_SIZE + hh + 0.01;
              ent.vy = 0;
              if (gDir === -1) {
                anyGrounded = true;
                touchedFloorTile = t;
                floorCol = c;
                floorRow = topRow;
              }
              if (t === TileType.BRIDGE_DECK) {
                this.bridgeSagMap.set(topRow * this.level.cols + c, 4.5);
              }
              break;
            }
          } else {
            const isBotSlimDeck =
              gDir === -1 &&
              (t === TileType.CONVEY_L ||
                t === TileType.CONVEY_R ||
                (t === TileType.STICKY && !this.isEmbeddedSticky(c, topRow)));
            const thinBotY = t === TileType.STICKY ? topRow * TILE_SIZE + 16 : crumbleDeckBotY;
            if ((isBotCrumble || isBotSlimDeck) && subPrevY - hh >= thinBotY - 12 && ent.y - hh <= thinBotY) {
              ent.y = thinBotY + hh + 0.01;
              ent.vy = 0;
              anyGrounded = true;
              touchedFloorTile = t;
              floorCol = c;
              floorRow = topRow;
              break;
            }
          }
        }
        // Thin Solid 18px 4-edge slab collision (Y upward)
        const thinR0 = Math.floor((ent.y - hh) / TILE_SIZE);
        const thinR1 = Math.floor((ent.y + hh) / TILE_SIZE);
        for (let r = thinR0; r <= thinR1; r++) {
          for (let c = leftC; c <= rightC; c++) {
            const rect = this.getThinSolidAt(c, r, isPlayer);
            if (
              rect &&
              ent.x + hw - 4 > rect.x0 &&
              ent.x - hw + 4 < rect.x1 &&
              ent.y + hh > rect.y0 &&
              ent.y - hh < rect.y1 &&
              subPrevY - hh >= rect.y1 - 16
            ) {
              ent.y = rect.y1 + hh + 0.01;
              ent.vy = isPlayer ? 0 : -ent.vy * 0.25;
              if (gDir === -1) {
                anyGrounded = true;
                touchedFloorTile = TileType.THIN_SOLID;
                floorCol = clamp(c, 0, this.level.cols - 1);
                floorRow = clamp(r, 0, this.level.rows - 1);
              }
            }
          }
        }
      }
    }

    if (ent.grounded !== undefined) ent.grounded = anyGrounded;
    return { touchedFloorTile, floorCol, floorRow, bounceLaunchX, bounceLaunchY, bounceCol, bounceRow };
  }

  private updateVerletAntenna(dt: number): void {
    const p = this.player;
    const ax = p.x - p.facing * 6;
    const ay = p.y - p.visualFlip * (p.h * 0.45);
    const nodes = p.antenna;
    if (nodes.length !== 4) return;
    nodes[0].x = ax;
    nodes[0].y = ay;

    const damp = p.inZeroG ? 0.94 : 0.88;
    const gravY = p.inZeroG ? Math.sin(this.worldTime * 3.2) * 35 : -p.gravDir * 310;
    const dragX = -p.vx * 0.5 - p.facing * (p.inZeroG ? 8 : 24);

    for (let i = 1; i < 4; i++) {
      const n = nodes[i];
      const vx = (n.x - n.ox) * damp;
      const vy = (n.y - n.oy) * damp;
      n.ox = n.x;
      n.oy = n.y;
      n.x += vx + dragX * dt * dt * 5;
      n.y += vy + gravY * dt * dt;
    }

    const seg = 6.2;
    for (let it = 0; it < 5; it++) {
      nodes[0].x = ax;
      nodes[0].y = ay;
      for (let i = 1; i < 4; i++) {
        const prev = nodes[i - 1];
        const curr = nodes[i];
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const diff = (d - seg) / d;
        curr.x -= dx * diff;
        curr.y -= dy * diff;
      }
    }
  }

  /* =========================================================================
     MAIN 60 FPS SIMULATION STEP
     ========================================================================= */
  public step(rawDt: number, input: InputState, titleDemoMode = false): void {
    const dt = Math.min(rawDt || 0.016, 0.05);
    const p = this.player;
    const isSlowed = !titleDemoMode && this.outcome === 'none' && p.slowTimer > 0;
    const worldDt = isSlowed ? dt * 0.35 : dt;
    const playerDt = isSlowed ? dt * 0.88 : dt;

    this.worldTime += worldDt;
    this.trauma = Math.max(0, this.trauma - dt * 2.1);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }
    if (this.botwWarpTimer > 0) {
      this.botwWarpTimer = Math.max(0, this.botwWarpTimer - dt);
    }

    // Celeste Death Burst -> Glitch Wipe -> 8-Orb Reassembly right on the last safe platform
    if (this.celesteRespawn) {
      const cr = this.celesteRespawn;
      if (Math.hypot(p.x - cr.expectPx, p.y - cr.expectPy) > 6 || p.invuln <= 0) {
        // External script/test repositioned player: abort visual transition cleanly
        this.celesteRespawn = null;
      } else {
        cr.timer += dt;
        this.updatePlatforms(dt);
        this.updateVisualFX(dt);

        const focusX = cr.phase === 'burst' ? cr.deathX : cr.targetX;
        const focusY = cr.phase === 'burst' ? cr.deathY : cr.targetY;
        const camTx = clamp(focusX - this.camera.w * 0.5, 0, Math.max(0, this.level.cols * TILE_SIZE - this.camera.w));
        const camTy = clamp(focusY - this.camera.h * 0.52, 0, Math.max(0, this.level.rows * TILE_SIZE - this.camera.h));
        this.camera.x += (camTx - this.camera.x) * Math.min(1, dt * 11.5);
        this.camera.y += (camTy - this.camera.y) * Math.min(1, dt * 11.5);

        if (cr.phase === 'burst' && cr.timer >= cr.duration) {
          p.x = cr.targetX;
          p.y = cr.targetY;
          p.prevX = cr.targetX;
          p.prevY = cr.targetY;
          p.vx = 0;
          p.vy = 0;
          p.gravDir = cr.targetGravDir;
          p.visualFlip = cr.targetGravDir;
          p.inZeroG = false;
          p.inHorizonZeroG = false;
          p.horizonInverted = false;
          p.dashCd = 0;
          p.dashTimer = 0;
          p.dashBuf = 0;
          p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
          if (cr.restoreFullHp) {
            p.hp = p.maxHp;
            this.showToast(
              cr.returnToCheckpoint
                ? 'Coque détruite — Retour à la dernière Balise (5/5)'
                : `Reconstitution complète — Coque restaurée (${p.hp}/${p.maxHp})`
            );
          }
          p.invuln = 0.9;
          this.resetAntenna();
          if (cr.returnToCheckpoint) {
            for (const c of this.crates) {
              if (!c.dockedPlateId) {
                c.x = c.startX;
                c.y = c.startY;
                c.vx = 0;
                c.vy = 0;
              }
            }
            if (this.continuousRegions.length > 0) {
              const reg = this.getRegionAtPixel(p.x, p.y);
              if (reg) {
                this.currentRegionId = reg.id;
                this.level.name = reg.name;
                this.level.hint = reg.hint;
                this.level.zone = reg.zone;
                this.audio?.setZone(reg.zone);
              }
            }
            this.smoothCamBounds = null;
            this.safeRespawnPoint = { x: p.x, y: p.y, gravDir: 1 };
            this.snapCamera();
          } else {
            this.cameraFocusX = p.x;
            this.cameraFocusY = p.y;
            this.cameraLookX = 0;
            this.cameraLookY = 0;
          }
          for (const cb of this.crumbles) {
            cb.state = 'solid';
            cb.timer = 0;
            cb.offsetY = 0;
          }
          this.projectiles = [];
          this.enemyWaves = [];
          cr.phase = 'reform';
          cr.timer = 0;
          cr.duration = 0.22;
          cr.expectPx = p.x;
          cr.expectPy = p.y;
          this.audio?.celesteReform();
        } else if (cr.phase === 'reform' && cr.timer >= cr.duration) {
          this.celesteRespawn = null;
          this.applySquash(0.74, 1.3);
          this.addShockwave(p.x, p.y, 82, cr.color, 360);
          this.spawnParticles(p.x, p.y, 12, cr.color, 130, 0.3, 2.8, 0);
        }
        return;
      }
    }

    // Handle defeat final beat before showing Game Over modal
    if (this.defeatBeatTimer > 0) {
      this.defeatBeatTimer -= dt;
      this.updateVisualFX(dt);
      if (this.defeatBeatTimer <= 0) {
        this.outcome = 'defeat';
      }
      return;
    }

    // Handle Exit Portal victory ascension suction before showing Victory modal
    if (this.victoryAscension) {
      this.victoryAscension.timer += dt;
      const u = clamp(this.victoryAscension.timer / this.victoryAscension.dur, 0, 1);
      const ease = u * u * (3 - 2 * u);
      const portalY = this.exitPoint.y - 52;
      p.x = this.victoryAscension.startX + (this.exitPoint.x - this.victoryAscension.startX) * ease;
      p.y = this.victoryAscension.startY + (portalY - this.victoryAscension.startY) * ease - Math.sin(u * Math.PI) * 16;
      p.vx = 0;
      p.vy = 0;
      p.sx = Math.max(0.08, 1 - ease * 0.9);
      p.sy = Math.max(0.08, 1 + ease * 0.45);
      p.tiltAngle = ease * Math.PI * 3.5;
      if (Math.random() < 0.75) {
        this.spawnParticles(p.x, p.y, 2, ZONES[this.level.zone].accent, 140, 0.35, 3.0, -40, 'spark');
      }
      this.updateVisualFX(dt);
      if (this.victoryAscension.timer >= this.victoryAscension.dur) {
        this.victoryAscension = null;
        this.outcome = 'victory';
      }
      return;
    }

    // Title screen live world parallax pan
    if (titleDemoMode) {
      const worldW = this.level.cols * TILE_SIZE;
      const worldH = this.level.rows * TILE_SIZE;
      const maxX = Math.max(0, worldW - this.camera.w);
      this.camera.x = maxX * (0.5 - 0.5 * Math.cos(this.worldTime * 0.14));
      this.camera.y = Math.max(0, (worldH - this.camera.h) * 0.5);
      this.updatePlatforms(dt);
      this.updateVerletAntenna(dt);
      return;
    }

    if (this.zoneBlendTimer > 0) {
      this.zoneBlendTimer = Math.max(0, this.zoneBlendTimer - dt);
      if (this.zoneBlendTimer === 0) this.zoneBlendFrom = null;
    }

    // In-Engine Cutscene playback: animate Nova choreography, camera pan + cinematic zoom & lighting FX
    if (this.cutsceneActive) {
      this.updateVisualFX(dt);
      const cp = this.player;
      cp.visualFlip += (cp.gravDir - cp.visualFlip) * Math.min(1, dt * 14);
      cp.svx += ((1 - cp.sx) * 230 - cp.svx * 16) * dt;
      cp.svy += ((1 - cp.sy) * 230 - cp.svy * 16) * dt;
      cp.sx += cp.svx * dt;
      cp.sy += cp.svy * dt;

      if (this.cutsceneActorCmd && this.cutsceneActorCmd.remaining > 0) {
        const cmd = this.cutsceneActorCmd;
        cmd.remaining -= dt;
        const speed = cmd.action === 'dash' ? 680 : cmd.action === 'run' ? 275 : cmd.action === 'walk' ? 145 : 0;
        if (speed > 0 && cmd.targetX !== undefined) {
          const dxToTarget = cmd.targetX - cp.x;
          if (Math.abs(dxToTarget) > 6) {
            const dir: 1 | -1 = dxToTarget > 0 ? 1 : -1;
            cp.facing = dir;
            cp.vx = dir * speed;
            cp.vy = clamp(cp.vy + 1800 * cp.gravDir * dt, -900, 900);
            this.resolveGridCollisions(cp, dt, true);
            cp.state = cmd.action === 'dash' ? 'dash' : 'run';
            cp.runCycle += dt * Math.abs(cp.vx) * 0.048;
            if (cmd.action === 'dash') {
              this.afterimages.push({ x: cp.x, y: cp.y, alpha: 0.7, flip: cp.visualFlip, facing: cp.facing, tilt: cp.tiltAngle });
            }
          } else {
            cp.vx = 0;
            cp.state = 'idle';
          }
        } else {
          cp.vx = 0;
          cp.vy = clamp(cp.vy + 1800 * cp.gravDir * dt, -900, 900);
          this.resolveGridCollisions(cp, dt, true);
          cp.state = 'idle';
        }
        if (cmd.remaining <= 0) {
          cp.vx = 0;
          cp.state = 'idle';
          this.cutsceneActorCmd = null;
        }
      }

      this.updateVerletAntenna(dt);
      this.cameraZoom += (this.cutsceneTargetZoom - this.cameraZoom) * Math.min(1, dt * 4.5);
      if (this.cutsceneCameraTarget) {
        this.camera.x += (this.cutsceneCameraTarget.x - this.camera.x) * Math.min(1, dt * 4.2);
        this.camera.y += (this.cutsceneCameraTarget.y - this.camera.y) * Math.min(1, dt * 4.2);
      } else {
        const worldW = this.level.cols * TILE_SIZE;
        const worldH = this.level.rows * TILE_SIZE;
        const tx = clamp(cp.x + cp.facing * 50 - this.camera.w * 0.5, 0, Math.max(0, worldW - this.camera.w));
        const ty = clamp(cp.y - this.camera.h * 0.52, 0, Math.max(0, worldH - this.camera.h));
        this.camera.x += (tx - this.camera.x) * Math.min(1, dt * 4.5);
        this.camera.y += (ty - this.camera.y) * Math.min(1, dt * 4.5);
      }
      return;
    }

    this.cameraZoom += (1 - this.cameraZoom) * Math.min(1, dt * 6);

    if (this.doorTransitionCd > 0) {
      this.doorTransitionCd = Math.max(0, this.doorTransitionCd - dt);
    }

    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.updateVisualFX(dt);
      return;
    }

    if (this.outcome === 'none') {
      this.elapsedTime += dt;
    }

    const theme = ZONES[this.level.zone];

    // 1. Update moving platforms & crumble blocks (scaled by Slow Time)
    this.updatePlatforms(worldDt);
    for (const cr of this.crumbles) {
      const crIdx = cr.row * this.level.cols + cr.col;
      if (cr.state === 'shaking') {
        cr.timer -= worldDt;
        if (Math.random() < 0.35) {
          this.spawnParticles(
            (cr.col + 0.2 + Math.random() * 0.6) * TILE_SIZE,
            (cr.row + 0.92) * TILE_SIZE,
            1,
            theme.wallEdge,
            55,
            0.38,
            2.5,
            280,
            'shard'
          );
        }
        if (cr.timer <= 0) {
          cr.state = 'fallen';
          cr.timer = 4.2;
          this.spawnParticles(
            (cr.col + 0.5) * TILE_SIZE,
            (cr.row + 0.5) * TILE_SIZE,
            14,
            theme.wallEdge,
            140,
            0.5,
            4.2,
            280,
            'shard'
          );
        }
      } else if (cr.state === 'fallen') {
        cr.offsetY += 320 * worldDt;
        cr.timer -= worldDt;
        if (cr.timer <= 0) {
          cr.state = 'solid';
          cr.offsetY = 0;
          this.crumbleRespawnMap.set(crIdx, 0.01);
          this.spawnParticles(
            (cr.col + 0.5) * TILE_SIZE,
            (cr.row + 0.5) * TILE_SIZE,
            8,
            '#38f9d7',
            90,
            0.35,
            2.6,
            0,
            'spark'
          );
        }
      }
    }

    // 2. Detect Zero-G field (Anti-Grav tiles + Z-22 Horizon Null-Zone bubbles)
    p.prevX = p.x;
    p.prevY = p.y;
    const pCol = clamp(Math.floor(p.x / TILE_SIZE), 0, this.level.cols - 1);
    const pRow = clamp(Math.floor(p.y / TILE_SIZE), 0, this.level.rows - 1);
    const prevZeroG = p.inZeroG;
    let inHorizonZone = false;
    let horizonInv = false;
    for (const he of this.enemies) {
      if (he.alive && he.kind === 'horizon') {
        if (Math.hypot(p.x - he.x, p.y - he.y) <= he.horizonFieldR && this.hasLineOfSight(he.x, he.y, p.x, p.y)) {
          inHorizonZone = true;
          if (he.horizonInvertedTimer > 0) horizonInv = true;
        }
      }
    }
    p.inHorizonZeroG = inHorizonZone;
    p.horizonInverted = horizonInv;
    p.inZeroG = this.tiles[pRow][pCol] === TileType.ANTIGRAV || inHorizonZone;
    if (p.inZeroG && !prevZeroG) {
      p.gravDir = 1;
      this.addShockwave(p.x, p.y, 64, '#57d2ff', 310);
      this.spawnParticles(p.x, p.y, 12, theme.accent, 110, 0.35, 2.8, 0, 'bubble');
    }
    if (p.inZeroG && Math.random() < 0.25) {
      this.spawnParticles(
        p.x + (Math.random() - 0.5) * 26,
        p.y + (Math.random() - 0.5) * 32,
        1,
        '#7ff0ff',
        32,
        0.55,
        2.6,
        -35,
        'bubble',
        0.96
      );
    }

    // 3. Timers & Player movement
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.dashBuf = Math.max(0, p.dashBuf - dt);
    if (p.dashBuf > 0 && p.dashCd <= 0 && p.dashTimer <= 0 && this.outcome === 'none' && this.hackedEnemyId === null) {
      this.triggerDash(input);
    }
    p.flipCd = Math.max(0, p.flipCd - dt);
    p.freezeCd = Math.max(0, p.freezeCd - dt);
    p.freezeTimer = Math.max(0, p.freezeTimer - dt);
    p.slowCd = Math.max(0, p.slowCd - dt);
    p.slowTimer = Math.max(0, p.slowTimer - dt);
    if (this.prevSlowActive && p.slowTimer <= 0) {
      this.slowEndFlash = 0.55;
      this.addShockwave(p.x, p.y, 160, '#a78bfa', 440);
    }
    this.prevSlowActive = p.slowTimer > 0;
    if (p.freezeTimer > 0 && Math.random() < 0.3) {
      this.spawnParticles(
        p.x + (Math.random() - 0.5) * 34,
        p.y + (Math.random() - 0.5) * 38,
        1,
        '#7ff0ff',
        40,
        0.45,
        2.6,
        -25,
        'shard'
      );
    }
    p.jumpBuf = Math.max(0, p.jumpBuf - dt);
    p.dropThroughTimer = Math.max(0, p.dropThroughTimer - dt);
    p.bounceLockTimer = Math.max(0, p.bounceLockTimer - dt);
    p.airMomentumTimer = Math.max(0, p.airMomentumTimer - dt);
    p.wallCoyoteTimer = Math.max(0, p.wallCoyoteTimer - dt);
    p.wallJumpLockTimer = Math.max(0, p.wallJumpLockTimer - dt);
    p.pogoAnimTimer = Math.max(0, p.pogoAnimTimer - dt);
    p.pogoGraceTimer = Math.max(0, p.pogoGraceTimer - dt);
    p.bunnyHopTimer = Math.max(0, p.bunnyHopTimer - dt);
    p.bumperCd = Math.max(0, p.bumperCd - dt);
    p.chronoSnapCd = Math.max(0, p.chronoSnapCd - dt);
    p.laserGrindTimer = Math.max(0, p.laserGrindTimer - dt);
    if (p.laserGrindTimer <= 0) p.laserGrindAxis = null;
    this.teslaExitCd = Math.max(0, this.teslaExitCd - dt);
    this.laserGrindSfxCd = Math.max(0, this.laserGrindSfxCd - dt);
    this.cryoPistonSfxCd = Math.max(0, this.cryoPistonSfxCd - dt);
    if (this.chronoAnchor) {
      this.chronoAnchor.timer -= dt;
      if (this.chronoAnchor.timer <= 0) {
        this.chronoAnchor = null;
      }
    }
    p.portalCd = Math.max(0, p.portalCd - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.jumpAnimTimer = Math.max(0, p.jumpAnimTimer - dt);
    p.doubleJumpAnimTimer = Math.max(0, p.doubleJumpAnimTimer - dt);
    this.lockedDoorToastCd = Math.max(0, this.lockedDoorToastCd - dt);
    this.magnetSfxCd = Math.max(0, this.magnetSfxCd - dt);
    this.switchToggleCd = Math.max(0, this.switchToggleCd - dt);
    this.switchFlashTimer = Math.max(0, this.switchFlashTimer - dt);

    // Decay per-tile visual micro-animations (Bounce spring, Bridge sag, Portal flash, Bumper flash)
    for (const [k, v] of this.bounceAnimMap) {
      if (v - dt <= 0) this.bounceAnimMap.delete(k);
      else this.bounceAnimMap.set(k, v - dt);
    }
    for (const [k, v] of this.bumperAnimMap) {
      if (v - dt <= 0) this.bumperAnimMap.delete(k);
      else this.bumperAnimMap.set(k, v - dt);
    }
    for (const [k, v] of this.bridgeSagMap) {
      const nv = v - dt * 16;
      if (nv <= 0.05) this.bridgeSagMap.delete(k);
      else this.bridgeSagMap.set(k, nv);
    }
    for (const [k, v] of this.portalFlashMap) {
      if (v - dt <= 0) this.portalFlashMap.delete(k);
      else this.portalFlashMap.set(k, v - dt);
    }
    // Clear anti-crush ghosted Switch & Beat Blocks once player fully steps outside them
    if (this.switchGhostSet.size > 0 || this.beatGhostSet.size > 0) {
      const hw = p.w * 0.5;
      const hh = p.h * 0.5;
      for (const ghostSet of [this.switchGhostSet, this.beatGhostSet]) {
        for (const idx of Array.from(ghostSet)) {
          const gc = idx % this.level.cols;
          const gr = (idx - gc) / this.level.cols;
          const rx0 = gc * TILE_SIZE;
          const ry0 = gr * TILE_SIZE;
          if (p.x + hw <= rx0 || p.x - hw >= rx0 + TILE_SIZE || p.y + hh <= ry0 || p.y - hh >= ry0 + TILE_SIZE) {
            ghostSet.delete(idx);
          }
        }
      }
    }

    // Update Beat Blocks, Glass Blocks, Dash Crystals, Zip-Tracks, Grapple Nodes, Wind Turbines, Dream Blocks & Turbo Bumpers
    this.updateNewPlatformingBlocks(dt, worldDt, playerDt, input);

    p.wasGrounded = p.grounded;
    if (p.grounded || p.inZeroG) {
      p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
    }

    this.hackCooldown = Math.max(0, this.hackCooldown - dt);
    this.hackActionCd = Math.max(0, this.hackActionCd - dt);
    this.hackAlertSfxCd = Math.max(0, this.hackAlertSfxCd - dt);

    const isHacking = this.hackedEnemyId !== null && this.outcome === 'none';
    const ix = this.outcome === 'none' && !isHacking ? (input.right ? 1 : 0) - (input.left ? 1 : 0) : 0;
    const iy = this.outcome === 'none' && !isHacking ? (input.down ? 1 : 0) - (input.up ? 1 : 0) : 0;
    if (ix !== 0 && p.dashTimer <= 0 && p.slingshotTimer <= 0) p.facing = ix > 0 ? 1 : -1;

    p.thrusterOn = false;
    p.thrustX = 0;
    p.thrustY = 0;

    if (p.slingshotTimer > 0) {
      p.slingshotTimer = Math.max(0, p.slingshotTimer - dt);
      const target = this.enemies.find((en) => en.alive && en.id === p.slingshotTargetId);
      if (target) {
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        p.vx = (dx / d) * 920;
        p.vy = (dy / d) * 920;
        p.facing = dx >= 0 ? 1 : -1;
      } else {
        p.slingshotTimer = 0;
        p.slingshotTargetId = null;
      }
      p.slingshotTrail.unshift({ x: p.x, y: p.y });
      if (p.slingshotTrail.length > 14) p.slingshotTrail.pop();
      if (Math.random() < 0.85) {
        this.spawnParticles(p.x, p.y, 1, '#38f9d7', 80, 0.24, 3.2, 0);
      }
      if (p.slingshotTimer <= 0) {
        p.slingshotTargetId = null;
      }
    } else {
      if (p.slingshotTrail.length > 0) p.slingshotTrail.pop();
    }

    if (p.slingshotTimer <= 0 && p.dashTimer <= 0 && p.slowTimer > 0 && Math.hypot(p.vx, p.vy) > 130 && Math.random() < 0.35) {
      this.afterimages.push({
        x: p.x,
        y: p.y,
        facing: p.facing,
        flip: p.visualFlip,
        tilt: p.tiltAngle,
        alpha: 0.42,
        tint: '#a78bfa',
      });
    }

    if (p.slingshotTimer > 0) {
      // Ballistic Hyper-Fronde velocity already applied above — bypass walk clamp & gravity
    } else if (this.teslaSurf) {
      // Conducteur Tesla — high-speed plasma wire surfing along connected circuits!
      const ts = this.teslaSurf;
      if (p.jumpBuf > 0 && this.outcome === 'none') {
        // Early manual Jump eject from the wire with full momentum + Dash refill!
        const ejectVx = ts.dirX !== 0 ? ts.dirX * 680 : ix * 440;
        const ejectVy = ts.dirY < 0 ? -740 * p.gravDir : -620 * p.gravDir;
        p.vx = ejectVx;
        p.vy = ejectVy;
        if (Math.abs(ejectVx) > 20) p.facing = ejectVx >= 0 ? 1 : -1;
        p.jumpBuf = 0;
        p.dashCd = 0;
        p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
        p.airMomentumTimer = 0.65;
        p.bounceLockTimer = 0.25;
        p.grounded = false;
        this.teslaSurf = null;
        this.teslaExitCd = 0.22;
        this.audio?.teslaExit();
        this.addShockwave(p.x, p.y, 88, '#38f9d7', 460);
        this.spawnParticles(p.x, p.y, 18, '#38f9d7', 240, 0.36, 3.4, 0, 'spark');
      } else {
        let remDist = 940 * playerDt;
        let safety = 0;
        while (remDist > 0 && this.teslaSurf && safety++ < 8) {
          const curTs = this.teslaSurf;
          const tx = (curTs.targetCol + 0.5) * TILE_SIZE;
          const ty = (curTs.targetRow + 0.5) * TILE_SIZE;
          const dx = tx - p.x;
          const dy = ty - p.y;
          const d = Math.hypot(dx, dy);
          if (d > remDist) {
            p.x += (dx / d) * remDist;
            p.y += (dy / d) * remDist;
            remDist = 0;
          } else {
            p.x = tx;
            p.y = ty;
            remDist -= d;
            // Toggle any Wire Switch passed along the circuit!
            if (this.wires[curTs.targetRow]?.[curTs.targetCol] === WireType.SWITCH) {
              const sIdx = curTs.targetRow * this.level.cols + curTs.targetCol;
              const nextOn = !this.activeSwitches.has(sIdx);
              if (nextOn) this.activeSwitches.add(sIdx);
              else this.activeSwitches.delete(sIdx);
              this.recomputeWiring();
              this.audio?.powerSwitch(nextOn);
              this.addShockwave(tx, ty, 110, '#38f9d7', 420);
            }
            // Pick next conductive cell (avoid immediately reversing into prev cell)
            const nextCell = this.pickNextTeslaCell(
              curTs.targetCol,
              curTs.targetRow,
              curTs.curCol,
              curTs.curRow,
              curTs.dirX,
              curTs.dirY,
              ix,
              iy
            );
            if (nextCell) {
              curTs.prevCol = curTs.curCol;
              curTs.prevRow = curTs.curRow;
              curTs.curCol = curTs.targetCol;
              curTs.curRow = curTs.targetRow;
              curTs.targetCol = nextCell.col;
              curTs.targetRow = nextCell.row;
              curTs.dirX = nextCell.col - curTs.curCol;
              curTs.dirY = nextCell.row - curTs.curRow;
            } else {
              // Terminal end of wire — erupt at high speed with Dash & Double Jump restored!
              const outDx = curTs.dirX;
              const outDy = curTs.dirY;
              const aheadBlocked = this.isTileSolid(curTs.targetCol + outDx, curTs.targetRow + outDy, false);
              if (aheadBlocked && outDy === 0) {
                p.vx = outDx * 360;
                p.vy = -660 * p.gravDir;
              } else {
                p.vx = outDx * 760;
                p.vy = outDy !== 0 ? outDy * 760 : -260 * p.gravDir;
              }
              if (outDx !== 0) p.facing = outDx > 0 ? 1 : -1;
              p.dashCd = 0;
              p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
              p.airMomentumTimer = 0.65;
              p.bounceLockTimer = 0.28;
              p.grounded = false;
              this.teslaSurf = null;
              this.teslaExitCd = 0.22;
              this.audio?.teslaExit();
              this.addShockwave(p.x, p.y, 96, '#38f9d7', 480);
              this.spawnParticles(p.x, p.y, 22, '#38f9d7', 260, 0.38, 3.6, 0, 'spark');
              break;
            }
          }
        }
        if (this.teslaSurf) {
          p.vx = this.teslaSurf.dirX * 940;
          p.vy = this.teslaSurf.dirY * 940;
          if (this.teslaSurf.dirX !== 0) p.facing = this.teslaSurf.dirX > 0 ? 1 : -1;
          p.grounded = false;
          p.invuln = Math.max(p.invuln, 0.12);
          this.teslaSurf.trail.unshift({ x: p.x, y: p.y });
          if (this.teslaSurf.trail.length > 18) this.teslaSurf.trail.pop();
          if (Math.random() < 0.75) {
            this.spawnParticles(p.x, p.y, 1, '#7dd3fc', 120, 0.22, 2.8, 0, 'spark');
          }
        }
      }
    } else if (this.grappleActive) {
      const g = this.grappleActive;
      g.timer -= dt;
      const gdx = g.x - p.x;
      const gdy = g.y - p.y;
      const gd = Math.hypot(gdx, gdy);
      if (gd > 26 && g.timer > 0) {
        g.dirX = gdx / gd;
        g.dirY = gdy / gd;
        p.vx = g.dirX * 760;
        p.vy = g.dirY * 760;
        p.facing = g.dirX >= 0 ? 1 : -1;
      } else {
        // Release slingshot boost past anchor!
        p.vx = g.dirX * 520;
        p.vy = Math.min(-340 * p.gravDir, g.dirY * 520 - 160 * p.gravDir);
        p.airMomentumTimer = 0.55;
        p.bounceLockTimer = 0.22;
        this.grappleActive = null;
      }
      if (Math.random() < 0.7) {
        this.spawnParticles(p.x, p.y, 1, '#f59e0b', 95, 0.22, 2.8, 0, 'spark');
      }
    } else if (p.slamming) {
      p.vx = 0;
      p.vy = 1040 * p.gravDir;
      if (Math.random() < 0.85) {
        this.afterimages.push({
          x: p.x,
          y: p.y,
          facing: p.facing,
          flip: p.visualFlip,
          tilt: p.tiltAngle,
          alpha: 0.55,
          tint: '#ff8a5c',
        });
      }
    } else if (p.dashTimer > 0) {
      // Wavedash / Hyperdash: pressing Jump on ground/coyote during horizontal or down-diag Dash launches a high-speed hyper-arc!
      if (
        p.jumpBuf > 0 &&
        this.outcome === 'none' &&
        !p.inZeroG &&
        !p.inDreamBlock &&
        (p.grounded || p.coyote > 0) &&
        Math.abs(p.dashDirX) > 0.2 &&
        p.dashDirY * p.gravDir >= -0.05
      ) {
        const dirSign = Math.sign(p.dashDirX) || p.facing;
        const isTrueWavedash = p.dashDirY * p.gravDir > 0.15;
        p.dashTimer = 0;
        p.dashCd = isTrueWavedash ? 0 : Math.min(p.dashCd, 0.18);
        p.vx = dirSign * 560;
        p.vy = -515 * p.gravDir;
        p.grounded = false;
        p.coyote = 0;
        p.jumpBuf = 0;
        p.airMomentumTimer = 0.65;
        p.jumpAnimTimer = 0.34;
        p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
        this.applySquash(1.36, 0.72);
        this.audio?.wavedash();
        this.addShockwave(p.x, p.y + p.gravDir * 18, 76, '#38f9d7', 420);
        this.spawnParticles(p.x, p.y + p.gravDir * 18, 16, '#facc15', 220, 0.34, 3.4, 80, 'spark');
        this.addFloatingText(p.x, p.y - 26, isTrueWavedash ? 'WAVEDASH!' : 'HYPER!', '#facc15', 0.95);
      } else {
        p.dashTimer = Math.max(0, p.dashTimer - dt);
        const dashSpd = p.inDreamBlock ? 780 : 820;
        p.vx = p.dashDirX * dashSpd;
        p.vy = p.dashDirY * dashSpd;
        if (Math.random() < 0.8) {
          this.afterimages.push({
            x: p.x,
            y: p.y,
            facing: p.facing,
            flip: p.visualFlip,
            tilt: p.tiltAngle,
            alpha: 0.65,
            tint: p.inDreamBlock ? '#c084fc' : undefined,
          });
        }
        if (p.dashTimer <= 0 && !p.inDreamBlock) {
          // Smooth exit momentum into controllable run/air speed on the final dash tick
          p.vx = p.dashDirX * 360;
          p.vy = p.dashDirY * 220;
          p.airMomentumTimer = Math.max(p.airMomentumTimer, 0.14);
        }
      }
    } else if (p.inZeroG) {
      const thrustAcc = 1220;
      const maxZeroG = 350;
      if (ix !== 0 || iy !== 0) {
        const len = Math.hypot(ix, iy);
        const nx = ix / len;
        const ny = iy / len;
        p.vx += nx * thrustAcc * dt;
        p.vy += ny * thrustAcc * dt;
        p.thrusterOn = true;
        p.thrustX = nx;
        p.thrustY = ny;
        if (Math.random() < 0.8) {
          this.spawnParticles(
            p.x - nx * 16,
            p.y - ny * 16,
            1,
            Math.random() < 0.35 ? '#ffffff' : theme.accent,
            90,
            0.22,
            3.5,
            0
          );
        }
      }
      if (p.horizonInverted) {
        p.vy -= 760 * dt;
      }
      const drag = Math.pow(0.08, dt);
      p.vx *= drag;
      p.vy *= drag;
      const spd = Math.hypot(p.vx, p.vy);
      if (spd > maxZeroG) {
        p.vx = (p.vx / spd) * maxZeroG;
        p.vy = (p.vy / spd) * maxZeroG;
      }
    } else {
      let maxMagRatio = 0;
      let magPullDirX = 0;
      for (const me of this.enemies) {
        if (
          me.alive &&
          me.kind === 'magnet' &&
          me.state === 'attract' &&
          me.id !== this.hackedEnemyId &&
          me.hackStunTimer <= 0 &&
          this.hasLineOfSight(me.x, me.y, p.x, p.y)
        ) {
          const md = Math.hypot(me.x - p.x, me.y - p.y);
          if (md < 440) {
            const r = clamp(1 - md / 440, 0.25, 1);
            if (r > maxMagRatio) {
              maxMagRatio = r;
              magPullDirX = Math.sign(me.x - p.x);
            }
          }
        }
      }
      const underMagnetPull = maxMagRatio > 0;

      const maxSpd = p.onSurface === 'sticky' ? 210 : p.onSurface === 'ice' ? 390 : 325;
      const baseAcc = p.grounded
        ? p.onSurface === 'ice'
          ? 780
          : p.onSurface === 'sticky'
          ? 3400
          : 2600
        : 1850;
      // Fighting against an active M-11 Magnet tractor beam reduces opposing foot traction slightly
      const fightingMagnet = underMagnetPull && ix !== 0 && ix === -magPullDirX;
      const acc = fightingMagnet ? baseAcc * (1 - 0.18 * maxMagRatio) : baseAcc;
      const fric = p.grounded
        ? p.onSurface === 'ice'
          ? 240
          : p.onSurface === 'sticky'
          ? 4200
          : 2400
        : 620;

      if (ix !== 0) {
        if (p.wallJumpLockTimer > 0) {
          // Preserve crisp Wall-Jump kick away from wall during brief lock window
          p.vx += ix * acc * 0.25 * dt;
        } else if ((p.bounceLockTimer > 0 || p.airMomentumTimer > 0) && Math.abs(p.vx) > maxSpd && Math.sign(ix) === Math.sign(p.vx)) {
          // Preserve horizontal bounce / platform jump / bunny-hop momentum when steering with the launch
        } else if ((p.bounceLockTimer > 0 || p.airMomentumTimer > 0) && Math.abs(p.vx) > maxSpd) {
          p.vx += ix * acc * (p.airMomentumTimer > 0 ? 0.72 : 0.42) * dt;
        } else {
          p.vx = clamp(p.vx + ix * acc * dt, -maxSpd, maxSpd);
        }
      } else if (underMagnetPull) {
        // Magnetic tractor beam overcomes static floor friction with smooth slide damping
        p.vx *= Math.pow(0.16, dt);
      } else if (p.bounceLockTimer > 0 && Math.abs(p.vx) > maxSpd) {
        // Low air drag during Bounce Pad horizontal arc
        p.vx *= Math.pow(0.45, dt);
      } else if (p.airMomentumTimer > 0 && !p.grounded) {
        // Gentle aerodynamic drag so jumping off a moving Hover platform / Zip-Track / Wavedash preserves inertia
        p.vx *= Math.pow(0.76, dt);
      } else if (Math.abs(p.vx) <= fric * dt) {
        p.vx = 0;
      } else {
        p.vx -= Math.sign(p.vx) * fric * dt;
      }

      const vyCap = p.bounceLockTimer > 0 ? 980 : 860;
      p.vy = clamp(p.vy + 1460 * p.gravDir * dt, -vyCap, vyCap);

      // Wall-Slide fall damping when actively pressing into a climbable wall
      if (p.wallSlideDir !== 0 && !p.grounded && p.vy * p.gravDir > 155) {
        p.vy = 155 * p.gravDir;
        if (Math.random() < 0.45) {
          this.spawnParticles(p.x + p.wallSlideDir * 16, p.y, 1, theme.accent, 60, 0.22, 2.2, 60, 'spark');
        }
      }

      if (p.grounded) p.coyote = 0.11;
      else p.coyote = Math.max(0, p.coyote - dt);

      if (p.jumpBuf > 0 && this.outcome === 'none') {
        if (p.laserGrindTimer > 0) {
          // Cryo Laser Grind boosted jump off the crystallized beam!
          const gDir = ix !== 0 ? ix : p.facing;
          p.vx = gDir * Math.max(Math.abs(p.vx), 460);
          p.vy = -660 * p.gravDir;
          p.facing = gDir >= 0 ? 1 : -1;
          p.laserGrindTimer = 0;
          p.laserGrindAxis = null;
          p.dashCd = 0;
          p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
          p.airMomentumTimer = 0.62;
          p.grounded = false;
          p.jumpBuf = 0;
          p.jumpAnimTimer = 0.3;
          this.applySquash(0.78, 1.28);
          this.audio?.jump();
          this.addShockwave(p.x, p.y, 58, '#7dd3fc', 360);
          this.spawnParticles(p.x, p.y, 14, '#7dd3fc', 210, 0.32, 3.2, 60, 'spark');
        } else if (p.coyote > 0) {
          const inheritedVx = p.ridingPlatVx;
          const inheritedVy =
            p.ridingPlatVy * p.gravDir < 0
              ? p.ridingPlatVy * 0.72
              : clamp(p.ridingPlatVy * p.gravDir, 0, 180) * p.gravDir * 0.35;
          if (Math.abs(inheritedVx) > 12) {
            p.vx = clamp(p.vx + inheritedVx, -820, 820);
            p.airMomentumTimer = 0.68;
          } else if (p.bunnyHopTimer > 0 && Math.abs(p.bunnyHopVx) > 335 && (ix === 0 || Math.sign(ix) === Math.sign(p.bunnyHopVx))) {
            // Momentum Conservation (Bunny-Hop): chaining jumps preserves 92% of high horizontal speed!
            p.vx = clamp(p.bunnyHopVx * 0.92, -780, 780);
            p.airMomentumTimer = 0.56;
            this.spawnParticles(p.x, p.y + p.gravDir * 20, 8, '#38f9d7', 140, 0.26, 2.6, 40, 'spark');
          } else if (p.onSurface === 'ice' && Math.abs(p.vx) > 330) {
            p.airMomentumTimer = 0.52;
          }
          p.vy = -650 * p.gravDir + inheritedVy;
          p.ridingPlatVx = 0;
          p.ridingPlatVy = 0;
          p.grounded = false;
          p.coyote = 0;
          p.bunnyHopTimer = 0;
          p.jumpBuf = 0;
          p.jumpAnimTimer = 0.30;
          p.doubleJumpAnimTimer = 0;
          this.applySquash(0.82, 1.22);
          this.audio?.jump();
          this.addShockwave(p.x, p.y + p.gravDir * 20, 34, theme.accent, 210);
          this.spawnParticles(p.x, p.y + p.gravDir * 22, 10, theme.accent, 125, 0.32, 3, 140);
        } else if (input.down && this.tryPogoStrike()) {
          // Down + Jump Pogo bounce off spikes/enemies handled in tryPogoStrike()
        } else if (p.wallCoyoteTimer > 0 && p.wallCoyoteDir !== 0) {
          // Crisp Wall-Jump away from climbable wall (preserves Double Jump!)
          const kickDir = (-p.wallCoyoteDir) as 1 | -1;
          p.vx = kickDir * 395;
          p.vy = -615 * p.gravDir;
          p.facing = kickDir;
          p.wallJumpLockTimer = 0.13;
          p.wallCoyoteTimer = 0;
          p.wallSlideDir = 0;
          p.jumpBuf = 0;
          p.jumpAnimTimer = 0.3;
          this.applySquash(0.8, 1.24);
          this.audio?.wallJump();
          this.addShockwave(p.x - kickDir * 14, p.y, 44, theme.accent, 280);
          this.spawnParticles(p.x - kickDir * 14, p.y, 12, theme.accent, 160, 0.3, 3, 80, 'spark');
        } else if (p.airJumpsLeft > 0 && this.level.abilities.doubleJump) {
          p.vy = -595 * p.gravDir;
          p.airJumpsLeft -= 1;
          p.jumpBuf = 0;
          p.jumpAnimTimer = 0;
          p.doubleJumpAnimTimer = 0.44;
          this.applySquash(0.84, 1.2);
          this.audio?.airJump();
          this.addShockwave(p.x, p.y + p.gravDir * 20, 62, '#57d2ff', 330);
          this.addShockwave(p.x, p.y, 44, '#8affc8', 250);
          this.spawnParticles(p.x, p.y + p.gravDir * 20, 14, '#57d2ff', 165, 0.34, 3.4, 40);
        }
      }
      // Bypass variable jump cut during Bounce Pad / Portal launches so zero Jump timing is ever required!
      if (!input.jumpHeld && p.bounceLockTimer <= 0 && p.vy * p.gravDir < -220) {
        // Frame-rate-independent variable jump cut (~0.88 per 60Hz frame)
        p.vy *= Math.pow(0.0005, playerDt);
      }
    }

    // Unit M-11 · THE MAGNET: balanced magnetic tractor pull (grounded, airborne & Zero-G)
    if (this.outcome === 'none' && p.dashTimer <= 0 && p.slingshotTimer <= 0) {
      for (const me of this.enemies) {
        if (!me.alive || me.kind !== 'magnet' || me.state !== 'attract') continue;
        const mdx = me.x - p.x;
        const mdy = me.y - p.y;
        const md = Math.hypot(mdx, mdy);
        if (md > 20 && md < 440) {
          const ratio = clamp(1 - md / 440, 0.28, 1);
          const nx = mdx / md;
          const ny = mdy / md;
          const pullH = (p.grounded ? 1900 : 1480) * ratio;
          const pullV = (p.inZeroG ? 1100 : 1480) * ratio;
          p.vx = clamp(p.vx + nx * pullH * dt, -430, 430);
          if (p.inZeroG || !p.grounded) {
            p.vy = clamp(p.vy + ny * pullV * dt, -520, 520);
          } else if (mdy * p.gravDir < -18 && ratio > 0.42) {
            // Overhead / elevated magnet gently lifts player off the deck
            p.vy = clamp(p.vy + ny * pullV * dt, -380, 380);
            if (p.vy * p.gravDir < -55) p.grounded = false;
          }
          if (Math.random() < 0.45) {
            this.spawnParticles(
              p.x + nx * 12,
              p.y + ny * 12,
              1,
              '#ff2a85',
              115,
              0.24,
              2.8,
              0
            );
          }
        }
      }
    }

    this.audio?.setThrusterHum(p.thrusterOn && this.outcome === 'none');

    const prevPlayerY = p.y;
    const hitInfo = this.teslaSurf
      ? {
          touchedFloorTile: TileType.AIR,
          floorCol: -1,
          floorRow: -1,
          bounceLaunchX: 0,
          bounceLaunchY: 0,
          bounceCol: -1,
          bounceRow: -1,
        }
      : this.resolveGridCollisions(p, playerDt, true, input);

    // 4-way rotated Bounce Pad instant auto-launches (no jump timing required!)
    if (hitInfo.bounceLaunchX !== 0) {
      p.vx = hitInfo.bounceLaunchX;
      p.vy = -310 * p.gravDir;
      p.grounded = false;
      p.dashTimer = 0;
      p.bounceLockTimer = 0.28;
      p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
      if (hitInfo.bounceCol >= 0 && hitInfo.bounceRow >= 0) {
        this.bounceAnimMap.set(hitInfo.bounceRow * this.level.cols + hitInfo.bounceCol, 0.36);
      }
      this.applySquash(1.32, 0.74);
      this.audio?.bounce();
      this.addShockwave(p.x, p.y, 72, '#00d4ff', 420);
      this.spawnParticles(p.x, p.y, 16, '#00d4ff', 210, 0.38, 3.6, 80);
    }
    if (hitInfo.bounceLaunchY !== 0) {
      const wasSlam = p.slamming;
      p.slamming = false;
      p.vy = hitInfo.bounceLaunchY;
      p.grounded = false;
      p.dashTimer = 0;
      p.bounceLockTimer = wasSlam ? 0.48 : 0.38;
      if (wasSlam) p.dashCd = 0;
      p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
      if (hitInfo.bounceCol >= 0 && hitInfo.bounceRow >= 0) {
        this.bounceAnimMap.set(hitInfo.bounceRow * this.level.cols + hitInfo.bounceCol, 0.36);
      }
      this.applySquash(0.72, 1.36);
      if (wasSlam) {
        this.audio?.slamImpact();
        this.addFloatingText(p.x, p.y - 26, 'SUPER BOUNCE!', '#38f9d7', 1.05);
      }
      this.audio?.bounce();
      const sy = p.y + Math.sign(-hitInfo.bounceLaunchY) * 22;
      this.addShockwave(p.x, sy, wasSlam ? 112 : 76, '#00d4ff', 440);
      this.spawnParticles(p.x, sy, wasSlam ? 24 : 16, '#00d4ff', 220, 0.4, 3.8, 120);
    }

    // Linked Warp Portals (A <-> B or same-color pairs)
    if (this.outcome === 'none') {
      this.tryPortalTeleport(p, true);
    }

    // Wall-Slide & Wall-Coyote detection (climbable solid walls excluding ELECTRO_WALL / hazards)
    p.wallSlideDir = 0;
    if (!p.grounded && !p.inZeroG && p.dashTimer <= 0 && !p.slamming && !this.grappleActive) {
      const midR = clamp(Math.floor(p.y / TILE_SIZE), 0, this.level.rows - 1);
      const rCol = Math.floor((p.x + p.w * 0.5 + 3) / TILE_SIZE);
      const lCol = Math.floor((p.x - p.w * 0.5 - 3) / TILE_SIZE);
      if (this.isWallClimbable(rCol, midR)) {
        p.wallCoyoteDir = 1;
        p.wallCoyoteTimer = 0.11;
        if (ix > 0 && p.vy * p.gravDir > 0) {
          p.wallSlideDir = 1;
          if (p.vy * p.gravDir > 155) p.vy = 155 * p.gravDir;
        }
      } else if (this.isWallClimbable(lCol, midR)) {
        p.wallCoyoteDir = -1;
        p.wallCoyoteTimer = 0.11;
        if (ix < 0 && p.vy * p.gravDir > 0) {
          p.wallSlideDir = -1;
          if (p.vy * p.gravDir > 155) p.vy = 155 * p.gravDir;
        }
      }
    }

    // Surface special behaviors (Ice, Sticky, Conveyor, Crumble, Cryo Glass, Slam Impact, Bunny-Hop capture)
    p.onSurface = 'normal';
    let onConveyorVx = 0;
    if (p.grounded) {
      if (!p.wasGrounded && Math.abs(p.vx) > 335) {
        p.bunnyHopTimer = 0.13;
        p.bunnyHopVx = p.vx;
      }
      p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
      p.airMomentumTimer = 0;
      if (p.slamming) {
        p.slamming = false;
        this.audio?.slamImpact();
        this.trauma = Math.min(1, this.trauma + 0.42);
        this.addShockwave(p.x, p.y + p.gravDir * 20, 128, '#ff8a5c', 480);
        this.spawnParticles(p.x, p.y + p.gravDir * 20, 22, '#ff8a5c', 240, 0.45, 4.2, 160, 'spark');
        this.toggleSwitchesNearby(p.x, p.y + p.gravDir * 20, 88);
        for (const e of this.enemies) {
          if (e.alive && Math.hypot(e.x - p.x, e.y - p.y) <= 105) {
            this.damageHostileEnemy(e, 2, e.x >= p.x ? 1 : -1, 'SLAM');
          }
        }
      }
      if (hitInfo.touchedFloorTile === TileType.ICE || (hitInfo.touchedFloorTile === TileType.WATER && this.isWaterFrozen())) {
        p.onSurface = 'ice';
      } else if (hitInfo.touchedFloorTile === TileType.STICKY) {
        p.onSurface = 'sticky';
      } else if (hitInfo.touchedFloorTile === TileType.CONVEY_L) {
        this.moveEntityClamped(p, -155 * playerDt, 0, true);
        onConveyorVx = -155;
      } else if (hitInfo.touchedFloorTile === TileType.CONVEY_R) {
        this.moveEntityClamped(p, 155 * playerDt, 0, true);
        onConveyorVx = 155;
      } else if (hitInfo.touchedFloorTile === TileType.FALL) {
        const cr = this.crumbles.find((b) => b.col === hitInfo.floorCol && b.row === hitInfo.floorRow);
        if (cr && cr.state === 'solid') {
          cr.state = 'shaking';
          cr.timer = 0.52;
        }
      } else if (hitInfo.touchedFloorTile === TileType.GLASS) {
        // Cryo Glass shatters if Nova slows down/stops, unless Dash or Cryo Freeze [E] reinforces it!
        if (!this.isWaterFrozen() && p.dashTimer <= 0 && Math.abs(p.vx) < 250) {
          const gb = this.glassBlocks.find((b) => b.col === hitInfo.floorCol && b.row === hitInfo.floorRow);
          if (gb && gb.state === 'solid') {
            gb.state = 'cracking';
            gb.timer = 0.14;
          }
        }
      }
    }

    // Moving platforms rider support (both normal and inverted gravity, wall-clamped, supports H / V / Arc)
    let standingOnDynamic = false;
    let standingOnHover = false;
    let carriedPlatVx = 0;
    let carriedPlatVy = 0;
    const safePlayerDt = Math.max(1 / 240, playerDt);
    for (const mp of this.platforms) {
      const halfW = mp.w * 0.5;
      const halfH = mp.h * 0.5;
      const platDx = mp.x - mp.prevX;
      const platDy = mp.y - mp.prevY;
      const vSnapTol = Math.max(4, Math.abs(platDy) + 4);
      if (Math.abs(p.x - mp.x) < halfW + p.w * 0.45 && !p.inZeroG) {
        if (p.gravDir === 1) {
          const pBot = p.y + p.h * 0.5;
          const prevBot = prevPlayerY + p.h * 0.5;
          const platTop = mp.y - halfH;
          if (p.vy >= -20 && prevBot <= mp.prevY - halfH + 14 && pBot >= platTop - vSnapTol) {
            this.moveEntityClamped(p, platDx, platTop - p.h * 0.5 - p.y, true);
            p.vy = 0;
            p.grounded = true;
            p.airMomentumTimer = 0;
            standingOnDynamic = true;
            standingOnHover = true;
            carriedPlatVx = platDx / safePlayerDt;
            carriedPlatVy = platDy / safePlayerDt;
          }
        } else {
          const pTop = p.y - p.h * 0.5;
          const prevTop = prevPlayerY - p.h * 0.5;
          const platBot = mp.y + halfH;
          if (p.vy <= 20 && prevTop >= mp.prevY + halfH - 14 && pTop <= platBot + vSnapTol) {
            this.moveEntityClamped(p, platDx, platBot + p.h * 0.5 - p.y, true);
            p.vy = 0;
            p.grounded = true;
            p.airMomentumTimer = 0;
            standingOnDynamic = true;
            standingOnHover = true;
            carriedPlatVx = platDx / safePlayerDt;
            carriedPlatVy = platDy / safePlayerDt;
          }
        }
      }
    }

    // Zip-Track kinetic rail block rider & touch-trigger support
    for (const zt of this.zipTracks) {
      const halfW = zt.w * 0.5;
      const halfH = zt.h * 0.5;
      const zDx = zt.x - zt.prevX;
      const zDy = zt.y - zt.prevY;
      const vSnapTol = Math.max(6, Math.abs(zDy) + 6);
      if (Math.abs(p.x - zt.x) < halfW + p.w * 0.45 && !p.inZeroG) {
        const pBot = p.y + p.h * 0.5;
        const prevBot = prevPlayerY + p.h * 0.5;
        const zTop = zt.y - halfH;
        if (p.gravDir === 1 && p.vy >= -20 && prevBot <= zt.prevY - halfH + 16 && pBot >= zTop - vSnapTol) {
          this.moveEntityClamped(p, zDx, zTop - p.h * 0.5 - p.y, true);
          p.vy = 0;
          p.grounded = true;
          p.airMomentumTimer = 0;
          standingOnDynamic = true;
          standingOnHover = true;
          carriedPlatVx = zDx / safePlayerDt;
          carriedPlatVy = zDy / safePlayerDt;
          if (zt.state === 'idle') {
            zt.state = 'zip';
            this.audio?.zipLaunch();
            this.addShockwave(zt.x, zt.y, 64, '#38f9d7', 380);
          }
        }
      }
      // Side touch / wall-cling also activates Zip-Track!
      if (
        zt.state === 'idle' &&
        Math.abs(p.x - zt.x) <= halfW + p.w * 0.5 + 6 &&
        Math.abs(p.y - zt.y) <= halfH + p.h * 0.5
      ) {
        zt.state = 'zip';
        this.audio?.zipLaunch();
        this.addShockwave(zt.x, zt.y, 64, '#38f9d7', 380);
      }
    }

    if (standingOnDynamic) {
      p.ridingPlatVx = carriedPlatVx;
      p.ridingPlatVy = carriedPlatVy;
    } else if (onConveyorVx !== 0) {
      p.ridingPlatVx = onConveyorVx;
      p.ridingPlatVy = 0;
    } else if (p.grounded || p.coyote <= 0) {
      p.ridingPlatVx = 0;
      p.ridingPlatVy = 0;
    }

    // 3b. Magnet Tractor Beam ([X] Attract / [V] Repel)
    p.magnetMode = 'off';
    p.magnetTarget = null;
    if (this.level.abilities.magnet && this.outcome === 'none' && (input.magnetAttract || input.magnetRepel)) {
      const attract = !!input.magnetAttract;
      p.magnetMode = attract ? 'attract' : 'repel';
      let bestCrate: CrateEntity | null = null;
      let bestDist = 360;
      for (const c of this.crates) {
        if (c.dockedPlateId) continue;
        const d = Math.hypot(c.x - p.x, c.y - p.y);
        if (d < bestDist && d > 18) {
          bestDist = d;
          bestCrate = c;
        }
      }
      if (bestCrate) {
        p.magnetTarget = { x: bestCrate.x, y: bestCrate.y };
        const dx = bestCrate.x - p.x;
        const dy = bestCrate.y - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        const dir = attract ? -1 : 1;
        const fx = (dx / dist) * dir * 920;
        const fy = (dy / dist) * dir * (bestCrate.floating ? 920 : 480);
        bestCrate.vx = clamp(bestCrate.vx + fx * dt, -300, 300);
        bestCrate.vy = clamp(bestCrate.vy + fy * dt, -340, 420);
        if (Math.random() < 0.35) {
          this.spawnParticles(
            bestCrate.x,
            bestCrate.y,
            1,
            attract ? '#57d2ff' : '#f472b6',
            90,
            0.24,
            2.8,
            0
          );
        }
      }
      // Repel also deflects incoming enemy plasma projectiles within 190px
      if (!attract) {
        for (const pr of this.projectiles) {
          const dx = pr.x - p.x;
          const dy = pr.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 4 && dist < 190) {
            pr.vx += (dx / dist) * 1100 * dt;
            pr.vy += (dy / dist) * 1100 * dt;
            if (!p.magnetTarget) p.magnetTarget = { x: pr.x, y: pr.y };
          }
        }
      }
      // Magnet Combat Synergy: Catapult R-29 Cyan/Frozen Boomerangs, Slam Frozen D-30 Dredge, & Launch Frozen Depth Mines!
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (e.kind === 'glaive') {
          for (const bm of e.glaiveBoomerangs) {
            if (
              (bm.state === 'FROZEN' || bm.state === 'APEX' || (bm.state === 'RETURN' && bm.isCyan)) &&
              Math.hypot(bm.x - p.x, bm.y - p.y) <= 340
            ) {
              const bdx = e.x - bm.x;
              const bdy = e.y - bm.y;
              const blen = Math.hypot(bdx, bdy) || 1;
              bm.state = 'DEFLECTED';
              bm.isCyan = true;
              bm.vx = (bdx / blen) * 1240;
              bm.vy = (bdy / blen) * 1240;
              bm.life = 1.05;
              bm.trail = [{ x: bm.x, y: bm.y }];
              p.magnetTarget = { x: bm.x, y: bm.y };
              this.trauma = Math.min(1, this.trauma + 0.32);
              this.audio?.glaiveDeflect();
              this.addShockwave(bm.x, bm.y, 68, '#38f9d7', 420);
              this.spawnParticles(bm.x, bm.y, 18, '#38f9d7', 230, 0.36, 3.4, 0);
              this.showToast('MAGNO-RETOUR ! Boomerang renvoyé sur R-29 GLAIVE !');
            }
          }
        } else if (e.kind === 'dredge') {
          if (e.state === 'frozen_air' && Math.hypot(e.x - p.x, e.y - p.y) <= 380) {
            e.state = 'magnet_slam';
            const slamDown = e.dredgeOppSurfaceY === null || Math.abs(e.y - e.dredgeSurfaceY) <= Math.abs(e.y - e.dredgeOppSurfaceY);
            e.dredgeSlamDirY = slamDown ? (e.dredgeSurfaceY >= e.y ? 1 : -1) : (e.dredgeOppSurfaceY! >= e.y ? 1 : -1);
            e.vx = 0;
            e.vy = e.dredgeSlamDirY * 1280;
            e.dredgeAngle = e.dredgeSlamDirY > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
            e.dredgeTrail = [{ x: e.x, y: e.y }];
            p.magnetTarget = { x: e.x, y: e.y };
            this.trauma = Math.min(1, this.trauma + 0.36);
            this.audio?.magnetPulse(false);
            this.addShockwave(e.x, e.y, 82, '#38f9d7', 440);
            this.showToast('ÉCRASEMENT MAGNÉTIQUE sur D-30 DREDGE !');
          } else {
            for (const m of e.dredgeMines) {
              if (m.state === 'FROZEN' && Math.hypot(m.x - p.x, m.y - p.y) <= 360) {
                const mdx = e.x - m.x;
                const mdy = e.y - m.y;
                const mlen = Math.hypot(mdx, mdy) || 1;
                m.state = 'MAGNETIZED';
                m.vx = (mdx / mlen) * 1140;
                m.vy = (mdy / mlen) * 1140;
                m.life = 1.0;
                m.trail = [{ x: m.x, y: m.y }];
                p.magnetTarget = { x: m.x, y: m.y };
                this.trauma = Math.min(1, this.trauma + 0.28);
                this.audio?.magnetPulse(false);
                this.addShockwave(m.x, m.y, 64, '#38f9d7', 400);
                this.showToast('TORPILLE CYAN lancée sur D-30 DREDGE !');
              }
            }
          }
        }
      }
      if (this.magnetSfxCd <= 0) {
        this.magnetSfxCd = 0.28;
        this.audio?.magnetPulse(attract);
      }
    }

    // 4. Crates & Pressure Plates (supports Nova, actively piloted hacked unit, AND deployed Shield SH-05 Bulwarks!)
    const hackedEntForPlates =
      this.hackedEnemyId !== null ? this.enemies.find((en) => en.id === this.hackedEnemyId && en.alive) ?? null : null;
    for (const pl of this.plates) {
      pl.pressed = pl.latchedByCrate;
      const plX = (pl.col + 0.5) * TILE_SIZE;
      const plY = pl.rotation === 2 ? pl.row * TILE_SIZE : (pl.row + 1) * TILE_SIZE;
      const pRefY = pl.rotation === 2 ? p.y - p.h * 0.5 : p.y + p.h * 0.5;
      if (Math.abs(p.x - plX) < 32 && Math.abs(pRefY - plY) < 20) {
        pl.pressed = true;
      }
      if (hackedEntForPlates) {
        const hRefY = pl.rotation === 2 ? hackedEntForPlates.y - 22 : hackedEntForPlates.y + 22;
        if (Math.abs(hackedEntForPlates.x - plX) < 34 && Math.abs(hRefY - plY) < 24) {
          pl.pressed = true;
        }
      }
      if (!pl.pressed) {
        for (const s of this.enemies) {
          if (!s.alive || s.kind !== 'shield' || s.shieldBulwarkTimer <= 0) continue;
          const sRefY = pl.rotation === 2 ? s.y - 22 : s.y + 22;
          if (Math.abs(s.x - plX) < 34 && Math.abs(sRefY - plY) < 24) {
            pl.pressed = true;
            break;
          }
        }
      }
    }

    let standingOnCrate = false;
    p.pushingCrate = false;
    for (const c of this.crates) {
      c.bobPhase += dt * 2.4;
      if (c.dockedPlateId) {
        const pl = this.plates.find((x) => x.id === c.dockedPlateId);
        if (pl) {
          const tx = (pl.col + 0.5) * TILE_SIZE;
          const ty =
            pl.rotation === 2
              ? pl.row * TILE_SIZE + c.h * 0.5 + 4
              : (pl.row + 1) * TILE_SIZE - c.h * 0.5 - 4;
          c.x += (tx - c.x) * Math.min(1, dt * 10);
          c.y += (ty - c.y) * Math.min(1, dt * 10);
          pl.pressed = true;
          pl.latchedByCrate = true;
        }
        // Allow player to stand cleanly on top of a docked crate
        const ddx = c.x - p.x;
        const ddy = c.y - p.y;
        const dox = (p.w + c.w) * 0.5 - Math.abs(ddx);
        const doy = (p.h + c.h) * 0.5 - Math.abs(ddy);
        if (dox > 4 && doy > 0 && doy <= dox && ddy > 0 && p.gravDir === 1 && !p.inZeroG && p.vy >= -15) {
          p.y = c.y - (c.h + p.h) * 0.5 - 0.01;
          p.vy = 0;
          p.grounded = true;
          standingOnDynamic = true;
          standingOnCrate = true;
        }
        continue;
      }

      const cCol = clamp(Math.floor(c.x / TILE_SIZE), 0, this.level.cols - 1);
      const cRow = clamp(Math.floor(c.y / TILE_SIZE), 0, this.level.rows - 1);
      const inAntigrav = c.floating || this.tiles[cRow][cCol] === TileType.ANTIGRAV;
      if (inAntigrav && Math.random() < 0.22) {
        this.spawnParticles(c.x + (Math.random() - 0.5) * 26, c.y + 18, 1, '#57d2ff', 35, 0.45, 2.2, -30, 'bubble');
      }

      // Player <-> Crate interaction (stand on top, or smooth side push)
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const ox = (p.w + c.w) * 0.5 - Math.abs(dx);
      const oy = (p.h + c.h) * 0.5 - Math.abs(dy);
      if (ox > 0 && oy > 0) {
        if (oy <= ox && !p.inZeroG && ((dy > 0 && p.gravDir === 1 && p.vy >= -15) || (dy < 0 && p.gravDir === -1 && p.vy <= 15))) {
          // Player riding on top (or inverted bottom) of crate
          const dir = dy > 0 ? -1 : 1;
          p.y = c.y + dir * ((c.h + p.h) * 0.5 + 0.01);
          p.vy = 0;
          p.grounded = true;
          standingOnDynamic = true;
          standingOnCrate = true;
          this.moveEntityClamped(p, c.vx * dt, 0, true);
        } else if (ox < oy) {
          const s = Math.sign(dx) || 1;
          p.pushingCrate = true;
          this.moveEntityClamped(c, s * ox * 0.65, 0, false);
          this.moveEntityClamped(p, -s * ox * 0.35, 0, true);
          c.vx = clamp(p.vx * 0.85 + s * 45, -195, 195);
          if (Math.abs(c.vx) > 28 && Math.random() < 0.45) {
            this.spawnParticles(c.x - s * 16, c.y + c.h * 0.5 - 2, 1, '#f59e0b', 75, 0.24, 2.2, 180, 'spark');
          }
        } else {
          const s = Math.sign(dy) || 1;
          this.moveEntityClamped(c, 0, s * oy * 0.6, false);
          this.moveEntityClamped(p, 0, -s * oy * 0.4, true);
          if (inAntigrav) {
            c.vy = clamp(c.vy + s * 80 + p.vy * 0.4, -220, 220);
          } else {
            p.vy = 0;
          }
        }
      }

      if (inAntigrav) {
        const drag = Math.pow(0.18, dt);
        c.vx *= drag;
        c.vy *= drag;
      } else {
        c.vy = clamp(c.vy + 1300 * dt, -600, 680);
        c.vx *= Math.pow(0.05, dt);
      }
      c.vx = clamp(c.vx, -260, 260);
      c.vy = clamp(c.vy, -360, 680);

      c.portalCd = Math.max(0, c.portalCd - dt);
      const prevCrateY = c.y;
      const prevCrateVy = c.vy;
      const cHit = this.resolveGridCollisions(c, dt, false);
      if (prevCrateVy > 180 && c.vy === 0 && !inAntigrav) {
        this.spawnParticles(c.x, c.y + c.h * 0.5, 8, '#b8c4d9', 95, 0.28, 3.0, 90, 'smoke');
      }
      if (cHit.touchedFloorTile === TileType.CONVEY_L) {
        this.moveEntityClamped(c, -150 * dt, 0, false);
        c.vx = Math.min(c.vx, -125);
      } else if (cHit.touchedFloorTile === TileType.CONVEY_R) {
        this.moveEntityClamped(c, 150 * dt, 0, false);
        c.vx = Math.max(c.vx, 125);
      }
      if (cHit.bounceLaunchX !== 0) {
        c.vx = Math.sign(cHit.bounceLaunchX) * 520;
        c.vy = -220;
        if (cHit.bounceCol >= 0 && cHit.bounceRow >= 0) {
          this.bounceAnimMap.set(cHit.bounceRow * this.level.cols + cHit.bounceCol, 0.36);
        }
        this.audio?.bounce();
      } else if (cHit.bounceLaunchY !== 0 && !inAntigrav) {
        c.vy = Math.sign(cHit.bounceLaunchY) * 580;
        if (cHit.bounceCol >= 0 && cHit.bounceRow >= 0) {
          this.bounceAnimMap.set(cHit.bounceRow * this.level.cols + cHit.bounceCol, 0.36);
        }
        this.audio?.bounce();
      }
      this.tryPortalTeleport(c, false);

      // Let non-floating crates ride moving platforms
      if (!inAntigrav) {
        for (const mp of this.platforms) {
          const halfW = mp.w * 0.5;
          const halfH = mp.h * 0.5;
          if (Math.abs(c.x - mp.x) < halfW + c.w * 0.4) {
            const cBot = c.y + c.h * 0.5;
            const prevBot = prevCrateY + c.h * 0.5;
            const platTop = mp.y - halfH;
            const cSnapTol = Math.max(4, Math.abs(mp.y - mp.prevY) + 4);
            if (c.vy >= -20 && prevBot <= mp.prevY - halfH + 14 && cBot >= platTop - cSnapTol) {
              c.y = platTop - c.h * 0.5;
              c.vy = 0;
              this.moveEntityClamped(c, mp.x - mp.prevX, 0, false);
            }
          }
        }
      }

      // Check plate magnetic latch
      for (const pl of this.plates) {
        if (pl.latchedByCrate) continue;
        const plX = (pl.col + 0.5) * TILE_SIZE;
        const plY =
          pl.rotation === 2
            ? pl.row * TILE_SIZE + c.h * 0.5 + 4
            : (pl.row + 1) * TILE_SIZE - c.h * 0.5 - 4;
        if (Math.hypot(c.x - plX, c.y - plY) < 54) {
          c.dockedPlateId = pl.id;
          pl.latchedByCrate = true;
          pl.pressed = true;
          this.score += 200;
          this.audio?.plateDock();
          this.addShockwave(plX, plY, 130, theme.accent, 420);
          this.addFloatingText(plX, plY - 26, '+200', '#38f9d7', 1.1);
          this.showToast('Crate docked on Pressure Plate! (+200)');
          break;
        }
      }
    }

    // Crate-to-crate separation so two crates never overlap
    for (let i = 0; i < this.crates.length; i++) {
      const a = this.crates[i];
      if (a.dockedPlateId) continue;
      for (let j = i + 1; j < this.crates.length; j++) {
        const b = this.crates[j];
        if (b.dockedPlateId) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const ox = (a.w + b.w) * 0.5 - Math.abs(dx);
        const oy = (a.h + b.h) * 0.5 - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          if (ox < oy) {
            const s = Math.sign(dx) || 1;
            this.moveEntityClamped(a, -s * ox * 0.5, 0, false);
            this.moveEntityClamped(b, s * ox * 0.5, 0, false);
          } else {
            const s = Math.sign(dy) || 1;
            this.moveEntityClamped(a, 0, -s * oy * 0.5, false);
            this.moveEntityClamped(b, 0, s * oy * 0.5, false);
          }
        }
      }
    }

    // Deployed SH-05 Shield Bulwark Armored Platform riding (Nova stands safely on its spike-proof armored back!)
    let standingOnShield = false;
    for (const s of this.enemies) {
      if (!s.alive || s.kind !== 'shield' || s.shieldBulwarkTimer <= 0) continue;
      const deckW = 58;
      const deckTop = s.y - 24;
      const pFeet = p.y + p.h * 0.5;
      if (
        Math.abs(p.x - s.x) <= (p.w + deckW) * 0.5 &&
        p.gravDir === 1 &&
        !p.inZeroG &&
        p.vy >= -20 &&
        pFeet >= deckTop - 8 &&
        pFeet <= s.y + 10
      ) {
        p.y = deckTop - p.h * 0.5 - 0.01;
        p.vy = 0;
        p.grounded = true;
        standingOnShield = true;
      }
    }

    // Determine surface material underfoot for dynamic footsteps & landing audio/particles
    if (standingOnHover) p.underfootMaterial = 'hover';
    else if (standingOnCrate) p.underfootMaterial = 'crate';
    else if (hitInfo.touchedFloorTile === TileType.ICE) p.underfootMaterial = 'ice';
    else if (hitInfo.touchedFloorTile === TileType.WATER && this.isWaterFrozen()) p.underfootMaterial = 'water_ice';
    else if (hitInfo.touchedFloorTile === TileType.STICKY) p.underfootMaterial = 'sticky';
    else if (hitInfo.touchedFloorTile === TileType.CONVEY_L || hitInfo.touchedFloorTile === TileType.CONVEY_R) p.underfootMaterial = 'conveyor';
    else if (hitInfo.touchedFloorTile === TileType.BRIDGE || hitInfo.touchedFloorTile === TileType.BRIDGE_DECK) p.underfootMaterial = 'bridge';
    else if (hitInfo.touchedFloorTile === TileType.FALL) p.underfootMaterial = 'crumble';
    else p.underfootMaterial = 'metal';

    if (!p.grounded && !p.inZeroG) {
      this.fallPeakVy = Math.max(this.fallPeakVy, Math.abs(p.vy));
    }

    // Landing impact juice (covers terrain, moving platforms, crate tops, and deployed SH-05 decks)
    if (p.grounded && !p.wasGrounded && !p.inZeroG) {
      const impact = this.fallPeakVy;
      const heavyFall = impact > 620;
      this.applySquash(heavyFall ? 1.38 : 1.22, heavyFall ? 0.68 : 0.8);
      this.audio?.land(p.underfootMaterial);
      const landDustCol =
        p.underfootMaterial === 'ice' || p.underfootMaterial === 'water_ice'
          ? '#a8e6ff'
          : p.underfootMaterial === 'sticky'
          ? '#5ce6b8'
          : p.underfootMaterial === 'crumble'
          ? '#f59e0b'
          : p.underfootMaterial === 'hover' || p.underfootMaterial === 'bridge'
          ? '#38f9d7'
          : p.underfootMaterial === 'crate' || p.underfootMaterial === 'conveyor'
          ? '#b8c4d9'
          : theme.wallLip;
      const footY = p.y + p.gravDir * 22;
      this.spawnParticles(p.x, footY, heavyFall ? 16 : 7, landDustCol, heavyFall ? 165 : 85, heavyFall ? 0.42 : 0.25, heavyFall ? 3.8 : 2.6, 120, 'smoke');
      if (heavyFall) {
        this.addShockwave(p.x, footY, 72, landDustCol, 340);
        this.spawnParticles(p.x, footY, 10, '#ffffff', 180, 0.3, 2.4, 180, 'spark');
        this.trauma = Math.min(1, this.trauma + 0.22);
      }
      this.fallPeakVy = 0;
    } else if (p.grounded) {
      this.fallPeakVy = 0;
    }

    this.anyPlateActive = this.plates.some((pl) => pl.pressed || pl.latchedByCrate);
    const nextLaserActive = !this.anyPlateActive;
    if (nextLaserActive !== this.laserActive) {
      const startVal = this.laserActive ? 1 : 0;
      for (let r = 0; r < this.level.rows; r++) {
        for (let c = 0; c < this.level.cols; c++) {
          if (this.tiles[r][c] === TileType.LASER_GATE) {
            this.laserAnimMap.set(r * this.level.cols + c, startVal);
          }
        }
      }
      this.laserActive = nextLaserActive;
    }

    // 5. Hazards check — forgiving inner player hurtbox vs exact rendered hazard AABBs
    const px0 = p.x - 11;
    const px1 = p.x + 11;
    const py0 = p.y - 17;
    const py1 = p.y + 17;
    const cMin = clamp(Math.floor(px0 / TILE_SIZE), 0, this.level.cols - 1);
    const cMax = clamp(Math.floor(px1 / TILE_SIZE), 0, this.level.cols - 1);
    const rMin = clamp(Math.floor(py0 / TILE_SIZE), 0, this.level.rows - 1);
    const rMax = clamp(Math.floor(py1 / TILE_SIZE), 0, this.level.rows - 1);
    let hazardHit = false;
    let hitWaterY: number | null = null;
    if (!this.teslaSurf) {
      for (let r = rMin; r <= rMax && !hazardHit; r++) {
        for (let c = cMin; c <= cMax && !hazardHit; c++) {
          const t = this.tiles[r][c];
          const rot = (this.rotations[r]?.[c] ?? 0) & 3;
          const tx = c * TILE_SIZE;
          const ty = r * TILE_SIZE;
          if (t === TileType.SPIKE && p.pogoGraceTimer <= 0) {
            if (rot === 0) {
              if (!standingOnShield && px0 < tx + 58 && px1 > tx + 6 && py0 < ty + 64 && py1 > ty + 24) hazardHit = true;
            } else if (rot === 1) {
              if (px0 < tx + 40 && px1 > tx && py0 < ty + 58 && py1 > ty + 6) hazardHit = true;
            } else if (rot === 2) {
              if (px0 < tx + 58 && px1 > tx + 6 && py0 < ty + 40 && py1 > ty) hazardHit = true;
            } else {
              if (px0 < tx + 64 && px1 > tx + 24 && py0 < ty + 58 && py1 > ty + 6) hazardHit = true;
            }
          } else if (t === TileType.PLASMA) {
            if (!standingOnShield && px0 < tx + 62 && px1 > tx + 2 && py0 < ty + 64 && py1 > ty + 12) hazardHit = true;
          } else if (t === TileType.WATER && !this.isWaterFrozen()) {
            if (px0 < tx + 62 && px1 > tx + 2 && py0 < ty + 64 && py1 > ty + 10) {
              hazardHit = true;
              hitWaterY = ty + 12;
            }
          } else if (t === TileType.LASER_GATE && this.laserActive) {
            // Piloted or deployed Shield SH-05 parked inside a Laser Gate physically blocks the gate beam!
            const gateBlockedByShield = this.enemies.some(
              (s) =>
                s.alive &&
                s.kind === 'shield' &&
                (s.id === this.hackedEnemyId || s.shieldBulwarkTimer > 0) &&
                Math.hypot(s.x - (tx + 32), s.y - (ty + 32)) < 46
            );
            if (!gateBlockedByShield) {
              const isHoriz = rot % 2 === 1;
              const overlapsBeam = isHoriz
                ? px0 < tx + 64 && px1 > tx && py0 < ty + 44 && py1 > ty + 20
                : px0 < tx + 44 && px1 > tx + 20 && py0 < ty + 64 && py1 > ty;
              if (overlapsBeam) {
                if (this.isWaterFrozen()) {
                  // Cryo Laser Grind: frozen laser crystallizes into a high-speed safe grind rail!
                  if (isHoriz) {
                    if (p.vy * p.gravDir >= -200) {
                      p.laserGrindTimer = 0.14;
                      p.laserGrindAxis = 'h';
                      p.dashCd = 0;
                      p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
                      p.grounded = false;
                      const gDir = ix !== 0 ? ix : Math.abs(p.vx) > 40 ? Math.sign(p.vx) : p.facing;
                      p.vx = gDir * 540;
                      p.vy = 0;
                      p.y += (ty + 22 - p.y) * Math.min(1, dt * 18);
                      p.facing = gDir >= 0 ? 1 : -1;
                      p.airMomentumTimer = 0.55;
                    }
                  } else {
                    p.laserGrindTimer = 0.14;
                    p.laserGrindAxis = 'v';
                    p.dashCd = 0;
                    p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
                    p.grounded = false;
                    p.vy = -460 * p.gravDir;
                    p.vx *= 0.85;
                    p.x += (tx + 32 - p.x) * Math.min(1, dt * 16);
                  }
                  if (this.laserGrindSfxCd <= 0) {
                    this.laserGrindSfxCd = 0.12;
                    this.audio?.laserGrindTick();
                  }
                  if (Math.random() < 0.65) {
                    this.spawnParticles(p.x, p.y + 14, 1, '#7dd3fc', 130, 0.24, 2.6, 40, 'spark');
                  }
                } else {
                  hazardHit = true;
                }
              }
            }
          }
        }
      }
    }
    if (hazardHit) {
      if (hitWaterY !== null) {
        this.waterSplashes.push({ x: p.x, y: hitWaterY, r: 6, maxR: 48, alpha: 0.9, color: '#7dd3fc' });
        this.spawnParticles(p.x, hitWaterY, 14, '#7dd3fc', 190, 0.45, 3.2, 420, 'droplet');
      }
      this.damagePlayer(true);
    } else if (
      this.outcome === 'none' &&
      !this.celesteRespawn &&
      p.grounded &&
      !p.inZeroG &&
      !standingOnDynamic &&
      !standingOnShield &&
      p.dashTimer <= 0 &&
      p.slingshotTimer <= 0 &&
      (hitInfo.touchedFloorTile === TileType.SOLID ||
        hitInfo.touchedFloorTile === TileType.THIN_SOLID ||
        hitInfo.touchedFloorTile === TileType.ONEWAY ||
        hitInfo.touchedFloorTile === TileType.BRIDGE_DECK ||
        hitInfo.touchedFloorTile === TileType.ICE ||
        hitInfo.touchedFloorTile === TileType.STICKY ||
        hitInfo.touchedFloorTile === TileType.BRIDGE)
    ) {
      const footRow = clamp(Math.floor((p.y + p.gravDir * (p.h * 0.5 + 8)) / TILE_SIZE), 0, this.level.rows - 1);
      const bodyRow = clamp(Math.floor(p.y / TILE_SIZE), 0, this.level.rows - 1);
      const leftCol = clamp(Math.floor((p.x - 10) / TILE_SIZE), 0, this.level.cols - 1);
      const rightCol = clamp(Math.floor((p.x + 10) / TILE_SIZE), 0, this.level.cols - 1);
      const isPermanentSafeSupport = (col: number, row: number): boolean => {
        const ft = this.tiles[row]?.[col] ?? TileType.AIR;
        return (
          ft === TileType.SOLID ||
          ft === TileType.THIN_SOLID ||
          ft === TileType.ONEWAY ||
          ft === TileType.BRIDGE_DECK ||
          ft === TileType.ICE ||
          ft === TileType.STICKY ||
          (ft === TileType.BRIDGE && this.isTileSolid(col, row, true))
        );
      };
      const isHazardCell = (col: number, row: number): boolean => {
        const bt = this.tiles[row]?.[col] ?? TileType.AIR;
        return (
          bt === TileType.SPIKE ||
          bt === TileType.PLASMA ||
          bt === TileType.WATER ||
          bt === TileType.LASER_GATE ||
          bt === TileType.FALL
        );
      };
      const midCol = clamp(Math.floor(p.x / TILE_SIZE), 0, this.level.cols - 1);
      if (
        isPermanentSafeSupport(leftCol, footRow) &&
        isPermanentSafeSupport(midCol, footRow) &&
        isPermanentSafeSupport(rightCol, footRow) &&
        !isHazardCell(leftCol, bodyRow) &&
        !isHazardCell(midCol, bodyRow) &&
        !isHazardCell(rightCol, bodyRow) &&
        !isHazardCell(midCol, footRow)
      ) {
        this.safeRespawnPoint = { x: p.x, y: p.y, gravDir: p.gravDir };
      }
    }

    // 6. Neural Hack Update + Enemies & Projectiles (scaled by Slow Time)
    if (this.hackedEnemyId !== null && this.outcome === 'none') {
      const controlled = this.enemies.find((en) => en.id === this.hackedEnemyId && en.alive);
      if (!controlled) {
        this.ejectHack('lost');
      } else {
        this.hackLinkVisualTimer = Math.max(0, this.hackLinkVisualTimer - dt);
        this.hackBattery = Math.max(0, this.hackBattery - dt);
        this.updateHackedEnemy(controlled, dt, input);
        if (this.hackBattery <= 0) {
          this.ejectHack('battery');
        }
      }
    }
    this.updateHackBolts(dt);
    this.updateEnemies(worldDt);
    this.updateProjectiles(worldDt);

    // Neural Hack Candidate Lock & Body Danger Detection
    if (this.hackedEnemyId !== null && this.outcome === 'none') {
      this.hackCandidateId = null;
      let danger = false;
      for (const other of this.enemies) {
        if (!other.alive || other.id === this.hackedEnemyId || other.hackStunTimer > 0) continue;
        if (Math.hypot(other.x - p.x, other.y - p.y) < 155) {
          danger = true;
          break;
        }
        if (other.kind === 'shooter') {
          for (const sb of other.shooterBolts) {
            if (Math.hypot(sb.x - p.x, sb.y - p.y) < 150) {
              danger = true;
              break;
            }
          }
          if (danger) break;
        }
      }
      if (!danger) {
        for (const pr of this.projectiles) {
          if (Math.hypot(pr.x - p.x, pr.y - p.y) < 145) {
            danger = true;
            break;
          }
        }
      }
      if (danger && !this.hackBodyDanger && this.hackAlertSfxCd <= 0) {
        this.audio?.hackAlert();
        this.hackAlertSfxCd = 1.6;
      }
      this.hackBodyDanger = danger;
    } else {
      this.hackBodyDanger = false;
      let cand: string | null = null;
      if (this.level.abilities.hacking && this.hackCooldown <= 0 && this.outcome === 'none') {
        let bestD = 285;
        for (const en of this.enemies) {
          if (!this.isEnemyHackable(en)) continue;
          const d = Math.hypot(en.x - p.x, en.y - p.y);
          if (d < bestD) {
            bestD = d;
            cand = en.id;
          }
        }
      }
      this.hackCandidateId = cand;
    }

    // 7. Wiring BFS (dirty-gated so idle frames skip 19k-cell BFS!), Capacitor Charge, E-Gates & Energy Bridges
    const prevHackNodesSize = this.hackPowerNodes.size;
    for (const [idx, rem] of this.hackPowerNodes.entries()) {
      if (rem - dt <= 0) this.hackPowerNodes.delete(idx);
      else this.hackPowerNodes.set(idx, rem - dt);
    }
    if (this.hackPowerNodes.size !== prevHackNodesSize) {
      this.wiringDirty = true;
    }

    let plateSig = 0;
    for (let i = 0; i < this.plates.length; i++) {
      if (this.plates[i].pressed || this.plates[i].latchedByCrate) {
        plateSig ^= (i + 1) * 7919;
      }
    }
    let paraSig = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const en = this.enemies[i];
      if (en.kind === 'parasite' && en.alive && en.id !== this.hackedEnemyId && en.hackStunTimer <= 0) {
        const pc = Math.floor(en.x / TILE_SIZE);
        const pr = Math.floor(en.y / TILE_SIZE);
        paraSig = (paraSig * 31 + pc * 257 + pr * 65537 + 1) | 0;
      }
    }
    let switchSig = 0;
    for (const sw of this.activeSwitches) switchSig = (switchSig + sw * 131 + 17) | 0;
    const wiringSig = `${this.tilesRevision}|${switchSig}|${plateSig}|${paraSig}|${this.hackPowerNodes.size}`;
    if (this.wiringDirty || wiringSig !== this.lastWiringSig) {
      this.lastWiringSig = wiringSig;
      this.recomputeWiring();
    }

    if (this.capacitorCells.length > 0) {
      const fedCaps = this.cachedFedCaps;
      const fedSet = fedCaps.length > 0 ? new Set(fedCaps) : null;
      let capCrossed = false;
      for (const cap of this.capacitorCells) {
        const prev = this.capacitorCharges.get(cap.idx) ?? 0;
        const isFed = fedSet !== null && fedSet.has(cap.idx);
        if (!isFed && prev === 0) continue;
        if (isFed && prev === 1) continue;
        // Charged Capacitor holds 100% of its electricity indefinitely until plugged into an active load (E_GATE / BRIDGE)!
        const connectedToLoad = this.capacitorLoadSet.has(cap.idx);
        if (!isFed && !connectedToLoad) continue;
        const next = isFed
          ? Math.min(1, prev + dt * 1.65)
          : Math.max(0, prev - dt * 0.18);
        this.capacitorCharges.set(cap.idx, next);
        if (
          (prev < 0.15 && next >= 0.15) ||
          (prev >= 0.15 && next < 0.15) ||
          (prev > 0.01 && next <= 0.01)
        ) {
          capCrossed = true;
        }
        if (prev < 0.15 && next >= 0.15) {
          this.addShockwave((cap.col + 0.5) * TILE_SIZE, (cap.row + 0.5) * TILE_SIZE, 220, theme.accent, 500);
        }
      }
      if (capCrossed) {
        this.recomputeWiring();
      }
    }

    for (const [idx, open] of this.gateOpenMap.entries()) {
      const target = this.powered[idx] ? 1 : 0;
      const next = open + (target - open) * Math.min(1, dt * 6);
      this.gateOpenMap.set(idx, next);
      if (this.gateSfxCd <= 0) {
        if (open < 0.25 && next >= 0.25) {
          this.gateSfxCd = 0.16;
          this.audio?.gateOpen(true);
        } else if (open >= 0.75 && next < 0.75) {
          this.gateSfxCd = 0.16;
          this.audio?.gateOpen(false);
        }
      }
    }
    for (const [idx, charge] of this.bridgeChargeMap.entries()) {
      const target = this.powered[idx] ? 1 : 0;
      const next = charge + (target - charge) * Math.min(1, dt * 5.5);
      this.bridgeChargeMap.set(idx, next);
      if (this.bridgeSfxCd <= 0 && charge < 0.25 && next >= 0.25) {
        this.bridgeSfxCd = 0.16;
        this.audio?.bridgeDeploy();
      }
    }

    // Nearest Power Switch & nearest rotatable/movable Electric Tube check around active actor (O(25) local window!)
    const activeActor = this.getActiveActor();
    const canCarryTubeNow = !activeActor.enemy || this.canEnemyCarryTube(activeActor.enemy.kind);
    p.nearSwitchIdx = null;
    p.nearTubeIdx = null;
    let bestSwDist = 78;
    let bestTubeDist = 96;
    const acCol = Math.floor(activeActor.x / TILE_SIZE);
    const acRow = Math.floor(activeActor.y / TILE_SIZE);
    const swRMin = Math.max(0, acRow - 2);
    const swRMax = Math.min(this.level.rows - 1, acRow + 2);
    const swCMin = Math.max(0, acCol - 2);
    const swCMax = Math.min(this.level.cols - 1, acCol + 2);
    for (let r = swRMin; r <= swRMax; r++) {
      for (let c = swCMin; c <= swCMax; c++) {
        const wt = this.wires[r][c];
        if (wt === WireType.SWITCH) {
          const d = Math.hypot(activeActor.x - (c + 0.5) * TILE_SIZE, activeActor.y - (r + 0.5) * TILE_SIZE);
          if (d < bestSwDist) {
            bestSwDist = d;
            p.nearSwitchIdx = r * this.level.cols + c;
          }
        } else if (!p.carriedTube && canCarryTubeNow && isCarryableWire(wt)) {
          const d = Math.hypot(activeActor.x - (c + 0.5) * TILE_SIZE, activeActor.y - (r + 0.5) * TILE_SIZE);
          if (d < bestTubeDist) {
            bestTubeDist = d;
            p.nearTubeIdx = r * this.level.cols + c;
          }
        }
      }
    }
    this.updateTubeGhost(input);

    // 7b. Proximity Key Flight -> Launch golden key gracefully from Nova toward nearby locked KEY_DOOR!
    if (this.keysHeld > 0 && this.outcome === 'none' && !this.celesteRespawn) {
      const kdC0 = Math.max(0, Math.floor(p.x / TILE_SIZE) - 2);
      const kdC1 = Math.min(this.level.cols - 1, Math.floor(p.x / TILE_SIZE) + 2);
      const kdR0 = Math.max(1, Math.floor(p.y / TILE_SIZE) - 2);
      const kdR1 = Math.min(this.level.rows - 2, Math.floor(p.y / TILE_SIZE) + 2);
      let launchedFlight = false;
      for (let c = kdC0; c <= kdC1 && !launchedFlight; c++) {
        if (this.keyFlights.some((kf) => kf.targetCol === c)) continue;
        for (let r = kdR0; r <= kdR1; r++) {
          if (this.tiles[r][c] === TileType.KEY_DOOR && !this.unlockedKeyDoors.has(r * this.level.cols + c)) {
            let minR = r;
            let maxR = r;
            while (minR - 1 > 0 && this.tiles[minR - 1][c] === TileType.KEY_DOOR) minR--;
            while (maxR + 1 < this.level.rows - 1 && this.tiles[maxR + 1][c] === TileType.KEY_DOOR) maxR++;
            const midR = Math.floor((minR + maxR) * 0.5);
            const doorCx = (c + 0.5) * TILE_SIZE;
            const doorCy = ((minR + maxR + 1) * 0.5) * TILE_SIZE;
            if (Math.hypot(p.x - doorCx, p.y - doorCy) < 92) {
              this.keysHeld--;
              this.keyFlights.push({
                id: `kf_${c}_${midR}_${this.worldTime.toFixed(3)}`,
                startX: p.x,
                startY: p.y - 18,
                curX: p.x,
                curY: p.y - 18,
                targetX: doorCx,
                targetY: doorCy,
                targetCol: c,
                targetRow: midR,
                t: 0,
                dur: 1.2,
                lockTurnPlayed: false,
              });
              this.audio?.keyFly();
              this.spawnParticles(p.x, p.y - 16, 8, '#ffd166', 140, 0.34, 3.0, -20);
              launchedFlight = true;
              break;
            }
          }
        }
      }
    }

    // 8. Collectibles (Choice B: hacked units carry items in cyan orbit chain -> auto-deliver when passing near Nova!), Checkpoints & Exit Portal
    const collectItemForNova = (col: Collectible) => {
      col.collected = true;
      col.carriedByEnemyId = null;
      col.deliveringToPlayer = false;
      this.collectedEntityIds.add(col.id);
      if (col.kind === 'key') {
        this.keysHeld++;
        this.score += 150;
        this.audio?.keyPickup();
        this.pickupBurstAnims.push({
          x: col.x,
          y: col.y,
          startX: col.x,
          startY: col.y,
          kind: 'key',
          color: '#ffd166',
          t: 0,
          dur: 0.34,
        });
        this.spawnParticles(col.x, col.y, 18, '#ffd166', 180, 0.45, 3.5, 20, 'spark');
        this.addFloatingText(col.x, col.y - 20, '+150 🔑', '#ffd166', 1.1);
        this.showToast('Security Key acquired!');
      } else {
        const isMega = col.kind === 'mega_shard';
        this.shardComboCount = this.shardComboTimer > 0 ? this.shardComboCount + 1 : 0;
        this.shardComboTimer = 1.35;
        const addPts = isMega ? 500 : 100;
        this.score += addPts;
        this.audio?.shard(isMega, this.shardComboCount);
        const burstCol = isMega ? '#fff275' : theme.accent;
        this.pickupBurstAnims.push({
          x: col.x,
          y: col.y,
          startX: col.x,
          startY: col.y,
          kind: isMega ? 'mega_shard' : 'shard',
          color: burstCol,
          t: 0,
          dur: isMega ? 0.42 : 0.28,
        });
        this.spawnParticles(
          col.x,
          col.y,
          isMega ? 26 : 14,
          burstCol,
          200,
          0.5,
          isMega ? 4.4 : 3.2,
          20,
          'shard'
        );
        this.addFloatingText(col.x, col.y - 18, `+${addPts}`, burstCol, isMega ? 1.25 : 0.95);
        if (isMega) {
          this.addShockwave(col.x, col.y, 140, '#fff275', 420);
          this.showToast('Mega Shard collected! (+500)');
        }
      }
    };

    // Pass 1: Hacked unit picks up nearby collectibles into its orbiting cyan trail
    const activeHacked = activeActor.enemy;
    if (activeHacked) {
      let newlyGrabbed = 0;
      for (const col of this.collectibles) {
        if (col.collected || col.carriedByEnemyId !== null || col.deliveringToPlayer) continue;
        const rad = col.kind === 'mega_shard' ? 44 : 38;
        if (Math.hypot(activeHacked.x - col.x, activeHacked.y - col.y) < rad) {
          col.carriedByEnemyId = activeHacked.id;
          newlyGrabbed++;
          this.audio?.tubeGrab();
          this.spawnParticles(col.x, col.y, 10, '#38f9d7', 150, 0.3, 3.0, 0);
        }
      }
      if (newlyGrabbed > 0) {
        const totalCarried = this.collectibles.filter(
          (c) => !c.collected && c.carriedByEnemyId === activeHacked.id
        ).length;
        this.showToast(
          `Transport : ${totalCarried} item${totalCarried > 1 ? 's' : ''} — Passe près de Nova pour livrer (ou [H] pour déposer)`
        );
      }
    }

    // Pass 2: Update orbiting carried items, auto-delivery arcs, anti-loss carrier check, & direct Nova pickups
    const carriedByActive = activeHacked
      ? this.collectibles.filter((c) => !c.collected && c.carriedByEnemyId === activeHacked.id)
      : [];
    const nearNovaForDelivery = activeHacked !== null && Math.hypot(activeHacked.x - p.x, activeHacked.y - p.y) <= 94;

    for (const col of this.collectibles) {
      if (col.collected) continue;

      if (col.carriedByEnemyId !== null) {
        const carrier = this.enemies.find((en) => en.id === col.carriedByEnemyId && en.alive);
        if (!carrier) {
          // Anti-loss safety: carrier died -> return item cleanly to its origin!
          col.carriedByEnemyId = null;
          col.deliveringToPlayer = false;
          col.x = col.originX;
          col.y = col.originY;
          this.spawnParticles(col.x, col.y, 12, '#38f9d7', 150, 0.35, 3.0, 0);
          continue;
        }
        if (activeHacked && carrier.id === activeHacked.id && nearNovaForDelivery) {
          // Auto-deliver smoothly into Nova's body!
          col.carriedByEnemyId = null;
          col.deliveringToPlayer = true;
          this.spawnParticles(col.x, col.y, 8, '#38f9d7', 140, 0.25, 2.8, 0);
        } else {
          // Smooth cyan trailing orbit behind the carrier
          const idx = Math.max(0, carriedByActive.indexOf(col));
          const orbitAng = this.worldTime * 3.4 + idx * ((Math.PI * 2) / Math.max(3, carriedByActive.length));
          const trailX = carrier.x - carrier.facing * (24 + idx * 14) + Math.cos(orbitAng) * 10;
          const trailY = carrier.y - 10 + Math.sin(orbitAng) * 12;
          col.x += (trailX - col.x) * Math.min(1, dt * 13);
          col.y += (trailY - col.y) * Math.min(1, dt * 13);
        }
        continue;
      }

      if (col.deliveringToPlayer) {
        const dx = p.x - col.x;
        const dy = p.y - col.y;
        const d = Math.hypot(dx, dy);
        if (d < 26) {
          collectItemForNova(col);
        } else {
          const step = Math.min(d, 720 * dt);
          col.x += (dx / d) * step;
          col.y += (dy / d) * step;
        }
        continue;
      }

      // Standard direct collection by Nova's body (works for both untouched & dropped relay items!)
      const rad = col.kind === 'mega_shard' ? 38 : 32;
      if (Math.hypot(p.x - col.x, p.y - col.y) < rad) {
        collectItemForNova(col);
      }
    }

    for (const cp of this.checkpoints) {
      if (Math.hypot(p.x - cp.x, p.y - (cp.y - 32)) < 48 && (!cp.active || (this.worldMode && p.hp < p.maxHp))) {
        const newlySynced = !cp.active;
        cp.active = true;
        this.activatedCheckpointIds.add(cp.id);
        p.hp = p.maxHp;
        this.lastCheckpointAnchor = { x: cp.x, y: cp.y - 25 };
        this.lastCheckpointSaved = { id: cp.id, x: cp.x, y: cp.y - 25 };
        this.audio?.checkpoint();
        this.addShockwave(cp.x, cp.y - 36, 105, '#38f9d7', 360);
        this.spawnParticles(cp.x, cp.y - 36, 18, '#38f9d7', 160, 0.48, 3.4, -20, 'spark');
        this.addFloatingText(cp.x, cp.y - 54, '+SOIN!', '#38f9d7', 1.12);
        this.showToast(
          this.worldMode
            ? newlySynced
              ? 'Balise synchronisée — Téléportation rapide [Tab]'
              : 'Balise activée — Vitalité restaurée'
            : 'Balise activée — Vitalité restaurée'
        );
      }
    }

    // Metroidvania Ability Capsules
    for (const ap of this.abilityPickups) {
      if (ap.collected) continue;
      if (Math.hypot(p.x - ap.x, p.y - ap.y) < 40) {
        ap.collected = true;
        this.collectedEntityIds.add(ap.id);
        this.level.abilities[ap.abilityKey] = true;
        if (ap.abilityKey === 'doubleJump') {
          p.airJumpsLeft = Math.max(p.airJumpsLeft, 1);
        }
        this.pendingAbilityUnlock = ap.abilityKey;
        this.unlockBannerKey = ap.abilityKey;
        this.unlockBannerTimer = 3.2;
        const meta = ABILITY_LABELS[ap.abilityKey];
        this.score += 500;
        this.audio?.powerUp();
        this.pickupBurstAnims.push({
          x: ap.x,
          y: ap.y,
          startX: ap.x,
          startY: ap.y,
          kind: 'ability',
          color: meta.color,
          abilityKey: ap.abilityKey,
          t: 0,
          dur: 0.44,
        });
        this.addShockwave(ap.x, ap.y, 150, meta.color, 420);
        this.spawnParticles(ap.x, ap.y, 28, meta.color, 230, 0.58, 4.2, 10, 'shard');
        this.addFloatingText(ap.x, ap.y - 30, '+500 MODULE!', meta.color, 1.25);
        this.showToast(`MODULE ACQUIS : ${meta.title}`);
      }
    }

    // In-Engine Story Triggers (defer if Nova is plummeting fast down a vertical shaft so cutscenes don't freeze mid-drop)
    for (const st of this.storyTriggers) {
      if (st.triggered || !st.cutsceneId) continue;
      if (Math.hypot(p.x - st.x, p.y - st.y) < 46) {
        if (!p.grounded && !p.inZeroG && Math.abs(p.vy) > 220) continue;
        st.triggered = true;
        if (!this.playedCutsceneIds.has(st.cutsceneId)) {
          this.playedCutsceneIds.add(st.cutsceneId);
          this.pendingCutsceneTrigger = st.cutsceneId;
        }
      }
    }

    // Hollow Knight / Super Metroid Seamless Edge Crossing along open room borders
    if (this.entryEdgeSuppress) {
      const clearLeft = this.entryEdgeSuppress === 'left' && p.x > 16;
      const clearRight = this.entryEdgeSuppress === 'right' && p.x < this.level.cols * TILE_SIZE - 16;
      const clearTop = this.entryEdgeSuppress === 'top' && p.y > 16;
      const clearBot = this.entryEdgeSuppress === 'bottom' && p.y < this.level.rows * TILE_SIZE - 16;
      if (clearLeft || clearRight || clearTop || clearBot) {
        this.entryEdgeSuppress = null;
      }
    }

    const camGlobalX = this.worldCol * TILE_SIZE + this.camera.x;
    const camGlobalY = this.worldRow * TILE_SIZE + this.camera.y;

    if (this.outcome === 'none' && !this.pendingTransition && this.doorTransitionCd <= 0 && this.edgeNeighbors.length > 0) {
      const worldW = this.level.cols * TILE_SIZE;
      const worldH = this.level.rows * TILE_SIZE;
      const gX = this.worldCol * TILE_SIZE + p.x;
      const gY = this.worldRow * TILE_SIZE + p.y;
      const rowCell = clamp(Math.floor(p.y / TILE_SIZE), 0, this.level.rows - 1);
      const colCell = clamp(Math.floor(p.x / TILE_SIZE), 0, this.level.cols - 1);

      let exitEdge: EdgeDirection | null = null;
      let target: EdgeNeighborRoom | null = null;
      const passGX = gX;
      const passGY = gY;

      if (this.entryEdgeSuppress !== 'right' && p.x >= worldW + 2 && (input.right || p.vx > 8 || p.dashTimer > 0) && !this.isTileSolid(this.level.cols - 1, rowCell, false)) {
        target = findSeamlessTargetAtEdge(this.edgeNeighbors, 'right', (this.worldCol + this.level.cols) * TILE_SIZE, gY);
        if (target) exitEdge = 'right';
      } else if (this.entryEdgeSuppress !== 'left' && p.x <= -2 && (input.left || p.vx < -8 || p.dashTimer > 0) && !this.isTileSolid(0, rowCell, false)) {
        target = findSeamlessTargetAtEdge(this.edgeNeighbors, 'left', this.worldCol * TILE_SIZE, gY);
        if (target) exitEdge = 'left';
      } else if (this.entryEdgeSuppress !== 'bottom' && p.y >= worldH + 2 && (p.vy > 8 || input.down) && !this.isTileSolid(colCell, this.level.rows - 1, false)) {
        target = findSeamlessTargetAtEdge(this.edgeNeighbors, 'bottom', gX, (this.worldRow + this.level.rows) * TILE_SIZE);
        if (target) exitEdge = 'bottom';
      } else if (this.entryEdgeSuppress !== 'top' && p.y <= -2 && (p.vy < -8 || input.up) && !this.isTileSolid(colCell, 0, false)) {
        target = findSeamlessTargetAtEdge(this.edgeNeighbors, 'top', gX, this.worldRow * TILE_SIZE);
        if (target) exitEdge = 'top';
      }

      if (exitEdge && target) {
        if (this.hackedEnemyId !== null) this.ejectHack('manual');
        if (p.carriedTube) this.returnCarriedTubeToOrigin();
        this.pendingTransition = {
          fromRoomId: this.level.id,
          exitEdge,
          targetRoomId: target.roomId,
          globalX: passGX,
          globalY: passGY,
          enterVx: p.vx,
          enterVy: p.vy,
          enterGravDir: p.gravDir,
          enterFacing: p.facing,
          cameraGlobalX: camGlobalX,
          cameraGlobalY: camGlobalY,
          zoneBlendFrom: this.level.zone !== target.zone ? this.level.zone : undefined,
        };
      }
    }

    if (this.hasExit && this.outcome === 'none' && !this.victoryAscension && Math.hypot(p.x - this.exitPoint.x, p.y - (this.exitPoint.y - 52)) < 46) {
      this.victoryAscension = { timer: 0, dur: 0.78, startX: p.x, startY: p.y };
      this.score += 1000;
      this.audio?.setThrusterHum(false);
      this.audio?.victory();
      this.addShockwave(this.exitPoint.x, this.exitPoint.y - 52, 220, theme.accent, 520);
      this.spawnParticles(this.exitPoint.x, this.exitPoint.y - 52, 46, theme.accent, 280, 0.9, 4.5, 20, 'spark');
      this.addFloatingText(this.exitPoint.x, this.exitPoint.y - 84, '+1000 PORTAIL!', theme.accent, 1.3);
    }

    // 9. Animation springs, antenna & continuous multi-room camera
    p.visualFlip += (p.gravDir - p.visualFlip) * Math.min(1, dt * 16);
    p.shadowBlend += ((p.inZeroG ? 0 : 1) - p.shadowBlend) * Math.min(1, dt * 10);
    const targetTilt = p.inZeroG
      ? clamp(p.vx * 0.0011, -0.36, 0.36) * p.facing
      : p.dashTimer > 0
      ? 0.24
      : p.grounded && Math.abs(p.vx) > 25
      ? 0.09
      : 0;
    p.tiltAngle += (targetTilt - p.tiltAngle) * Math.min(1, dt * 12);

    p.svx += ((1 - p.sx) * 230 - p.svx * 16) * dt;
    p.svy += ((1 - p.sy) * 230 - p.svy * 16) * dt;
    p.sx += p.svx * dt;
    p.sy += p.svy * dt;

    p.skidding = Boolean(
      p.grounded &&
        !p.inZeroG &&
        p.dashTimer <= 0 &&
        Math.abs(p.vx) > 135 &&
        ((ix !== 0 && Math.sign(ix) !== Math.sign(p.vx)) || p.onSurface === 'ice')
    );

    if (p.dashTimer > 0) p.state = 'dash';
    else if (p.inZeroG) p.state = 'zerog';
    else if (!p.grounded) p.state = p.vy * p.gravDir < 0 ? 'jump' : 'fall';
    else if (Math.abs(p.vx) > 22) {
      p.state = 'run';
      const prevStride = Math.floor(p.runCycle / Math.PI);
      p.runCycle += dt * Math.abs(p.vx) * 0.048;
      const nextStride = Math.floor(p.runCycle / Math.PI);
      if (nextStride !== prevStride && this.outcome === 'none' && !this.celesteRespawn) {
        this.audio?.footstep(p.underfootMaterial);
        const stepDustCol =
          p.underfootMaterial === 'ice' || p.underfootMaterial === 'water_ice'
            ? '#a8e6ff'
            : p.underfootMaterial === 'sticky'
            ? '#5ce6b8'
            : p.underfootMaterial === 'crumble'
            ? '#f59e0b'
            : p.underfootMaterial === 'hover' || p.underfootMaterial === 'bridge'
            ? '#38f9d7'
            : '#94a3b8';
        this.spawnParticles(
          p.x - p.facing * 4,
          p.y + p.gravDir * (p.h * 0.5 - 1),
          p.onSurface === 'sticky' ? 3 : 2,
          stepDustCol,
          45,
          0.22,
          2.2,
          90,
          p.onSurface === 'sticky' ? 'droplet' : 'smoke'
        );
      }
      if (p.skidding && Math.random() < 0.45) {
        this.spawnParticles(
          p.x + Math.sign(p.vx) * 6,
          p.y + p.gravDir * (p.h * 0.5 - 1),
          1,
          p.onSurface === 'ice' ? '#a8e6ff' : '#cbd5e1',
          75,
          0.24,
          2.4,
          60,
          p.onSurface === 'ice' ? 'shard' : 'smoke'
        );
      }
    } else p.state = 'idle';

    // Low-HP warning wisps when Nova is down to 1 HP
    if (this.outcome === 'none' && !this.celesteRespawn && p.hp === 1) {
      this.lowHpSmokeCd -= dt;
      if (this.lowHpSmokeCd <= 0) {
        this.lowHpSmokeCd = 0.22;
        this.spawnParticles(p.x - p.facing * 4, p.y - 4, 1, '#94a3b8', 35, 0.52, 4.2, -55, 'smoke');
        if (Math.random() < 0.45) {
          this.spawnParticles(p.x, p.y, 1, '#ff2a78', 95, 0.28, 2.2, 160, 'spark');
        }
      }
    }

    this.updateVerletAntenna(dt);
    this.updateVisualFX(dt);

    if (this.continuousRegions.length > 0) {
      const reg = this.getRegionAtPixel(p.x, p.y);
      if (reg && reg.id !== this.currentRegionId) {
        const prevZone = this.level.zone;
        this.currentRegionId = reg.id;
        this.visitedRegionIds.add(reg.id);
        this.level.name = reg.name;
        this.level.hint = reg.hint;
        this.level.zone = reg.zone;
        this.pendingRoomChange = reg.id;
        this.sectorBanner = {
          title: reg.name,
          subtitle: ZONES[reg.zone].name,
          color: ZONES[reg.zone].accent,
          timer: 2.6,
          maxTimer: 2.6,
        };
        if (reg.zone !== prevZone) {
          this.zoneBlendFrom = prevZone;
          this.zoneBlendTimer = 0.55;
          this.audio?.setZone(reg.zone);
        }
      }
    }

    const worldW = this.level.cols * TILE_SIZE;
    const worldH = this.level.rows * TILE_SIZE;
    const camFocus =
      this.hackedEnemyId !== null ? this.enemies.find((en) => en.id === this.hackedEnemyId && en.alive) ?? null : null;
    const focusX = camFocus ? camFocus.x : p.x;
    const focusY = camFocus ? camFocus.y : p.y;
    const focusVx = camFocus ? camFocus.vx : p.vx;
    const focusVy = camFocus ? camFocus.vy : p.vy;
    const focusFacing = camFocus ? camFocus.facing : p.facing;

    // Hollow Knight-style Camera:
    // 1) Horizontal & vertical deadzones prevent camera snapping when turning in place or micro-hopping
    if (this.cameraFocusX === 0 && this.cameraFocusY === 0) {
      this.cameraFocusX = focusX;
      this.cameraFocusY = focusY;
    }
    const deadzoneX = 48;
    if (focusX > this.cameraFocusX + deadzoneX) {
      this.cameraFocusX = focusX - deadzoneX;
    } else if (focusX < this.cameraFocusX - deadzoneX) {
      this.cameraFocusX = focusX + deadzoneX;
    }

    const deadzoneYUp = 52;
    const deadzoneYDown = 34;
    if (focusY < this.cameraFocusY - deadzoneYUp) {
      this.cameraFocusY = focusY + deadzoneYUp;
    } else if (focusY > this.cameraFocusY + deadzoneYDown) {
      this.cameraFocusY = focusY - deadzoneYDown;
    } else if (!camFocus && p.grounded && !p.inZeroG) {
      // Gently recenter vertical anchor once settled on solid ground
      this.cameraFocusY += (focusY - this.cameraFocusY) * Math.min(1, dt * 4.2);
    }

    // 2) Slow, progressive forward look-ahead ONLY when actively moving (never whips on quick turns!)
    const isMovingActively =
      Math.abs(focusVx) > 58 || (!camFocus && (input.left || input.right || p.dashTimer > 0));
    if (isMovingActively) {
      const targetLookX = focusFacing * (camFocus ? 52 : 64);
      this.cameraLookX += (targetLookX - this.cameraLookX) * Math.min(1, dt * 2.2);
    }

    // 3) Hollow Knight look-down after brief ~0.35s hold while standing still
    const wantsLookDown = !camFocus && p.grounded && !p.inZeroG && Math.abs(p.vx) < 25 && input.down;
    if (wantsLookDown) {
      this.cameraLookHoldTimer += dt;
    } else {
      this.cameraLookHoldTimer = 0;
    }
    const targetLookY = wantsLookDown && this.cameraLookHoldTimer >= 0.35 ? 92 * p.gravDir : 0;
    this.cameraLookY += (targetLookY - this.cameraLookY) * Math.min(1, dt * 4.5);

    let minCamX = 0;
    let maxCamX = Math.max(0, worldW - this.camera.w);
    let minCamY = 0;
    let maxCamY = Math.max(0, worldH - this.camera.h);
    if (this.continuousRegions.length > 0 && !camFocus) {
      const activeReg =
        this.continuousRegions.find((r) => r.id === this.currentRegionId) ??
        this.getRegionAtPixel(p.x, p.y);
      if (activeReg) {
        const rLeft = activeReg.localCol0 * TILE_SIZE;
        const rRight = (activeReg.localCol0 + activeReg.cols) * TILE_SIZE;
        const rTop = activeReg.localRow0 * TILE_SIZE;
        const rBot = (activeReg.localRow0 + activeReg.rows) * TILE_SIZE;
        const hasOpenNeighbor = (side: 'left' | 'right' | 'top' | 'bottom') =>
          this.continuousRegions.some((other) => {
            if (other.id === activeReg.id) return false;
            const oLeft = other.localCol0 * TILE_SIZE;
            const oRight = (other.localCol0 + other.cols) * TILE_SIZE;
            const oTop = other.localRow0 * TILE_SIZE;
            const oBot = (other.localRow0 + other.rows) * TILE_SIZE;
            if (side === 'right') return oLeft === rRight && oTop < rBot && oBot > rTop;
            if (side === 'left') return oRight === rLeft && oTop < rBot && oBot > rTop;
            if (side === 'bottom') return oTop === rBot && oLeft < rRight && oRight > rLeft;
            return oBot === rTop && oLeft < rRight && oRight > rLeft;
          });

        const goalMinX = hasOpenNeighbor('left') ? 0 : rLeft;
        const goalMaxX = hasOpenNeighbor('right') ? Math.max(0, worldW - this.camera.w) : Math.max(goalMinX, rRight - this.camera.w);
        const goalMinY = hasOpenNeighbor('top') ? 0 : rTop;
        const goalMaxY = hasOpenNeighbor('bottom') ? Math.max(0, worldH - this.camera.h) : Math.max(goalMinY, rBot - this.camera.h);

        if (!this.smoothCamBounds) {
          this.smoothCamBounds = { minX: goalMinX, maxX: goalMaxX, minY: goalMinY, maxY: goalMaxY };
        } else {
          const xLerp = Math.min(1, dt * 5.0);
          const yLerp = Math.min(1, dt * 3.0);
          this.smoothCamBounds.minX += (goalMinX - this.smoothCamBounds.minX) * xLerp;
          this.smoothCamBounds.maxX += (goalMaxX - this.smoothCamBounds.maxX) * xLerp;
          this.smoothCamBounds.minY += (goalMinY - this.smoothCamBounds.minY) * yLerp;
          this.smoothCamBounds.maxY += (goalMaxY - this.smoothCamBounds.maxY) * yLerp;
        }
        minCamX = this.smoothCamBounds.minX;
        maxCamX = Math.max(minCamX, this.smoothCamBounds.maxX);
        minCamY = this.smoothCamBounds.minY;
        maxCamY = Math.max(minCamY, this.smoothCamBounds.maxY);
      }
    } else if (this.worldMode && this.edgeNeighbors.length > 0 && !camFocus) {
      for (const nb of this.edgeNeighbors) {
        if (nb.worldCol === this.worldCol + this.level.cols) {
          maxCamX = Math.max(maxCamX, worldW - this.camera.w * 0.42);
        } else if (nb.worldCol + nb.cols === this.worldCol) {
          minCamX = Math.min(minCamX, -this.camera.w * 0.58);
        }
        if (nb.worldRow === this.worldRow + this.level.rows) {
          maxCamY = Math.max(maxCamY, worldH - this.camera.h * 0.42);
        } else if (nb.worldRow + nb.rows === this.worldRow) {
          minCamY = Math.min(minCamY, -this.camera.h * 0.58);
        }
      }
    }

    const targetX = clamp(this.cameraFocusX + this.cameraLookX - this.camera.w * 0.5, minCamX, maxCamX);
    const targetY = clamp(this.cameraFocusY + this.cameraLookY - this.camera.h * 0.52, minCamY, maxCamY);
    const yFollowRate = Math.abs(focusVy) > 420 ? 9.5 : 5.8;
    this.camera.x += (targetX - this.camera.x) * Math.min(1, dt * 5.6);
    this.camera.y += (targetY - this.camera.y) * Math.min(1, dt * yFollowRate);
  }

  public tryGrappleSnap(): boolean {
    if (this.outcome !== 'none' || this.grappleActive) return false;
    const p = this.player;
    let best: GrappleNodeEntity | null = null;
    let bestDist = 290;
    for (const gn of this.grappleNodes) {
      const d = Math.hypot(gn.x - p.x, gn.y - p.y);
      if (d < bestDist && d > 24 && this.hasLineOfSight(p.x, p.y, gn.x, gn.y)) {
        bestDist = d;
        best = gn;
      }
    }
    if (!best) return false;
    const dx = best.x - p.x;
    const dy = best.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    this.grappleActive = {
      nodeId: best.id,
      x: best.x,
      y: best.y,
      timer: clamp(bestDist / 760 + 0.08, 0.14, 0.42),
      dirX: dx / len,
      dirY: dy / len,
    };
    best.activeFlash = 0.45;
    p.dashTimer = 0;
    p.slamming = false;
    p.grounded = false;
    p.dashCd = 0;
    p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
    this.audio?.grappleSnap();
    this.addShockwave(best.x, best.y, 72, '#f59e0b', 420);
    this.spawnParticles(best.x, best.y, 14, '#f59e0b', 190, 0.32, 3.2, 0, 'spark');
    return true;
  }

  private isWallClimbable(c: number, r: number): boolean {
    if (c < 0 || c >= this.level.cols || r < 0 || r >= this.level.rows) return false;
    if (!this.isTileSolid(c, r, false)) return false;
    const t = this.tiles[r][c];
    if (
      t === TileType.ELECTRO_WALL ||
      t === TileType.BOUNCE ||
      t === TileType.SPIKE ||
      t === TileType.PLASMA ||
      t === TileType.LASER_GATE
    ) {
      return false;
    }
    return true;
  }

  private tryPogoStrike(): boolean {
    const p = this.player;
    const g = p.gravDir;
    const footY = p.y + g * (p.h * 0.5);
    let hitTarget = false;
    let sparkX = p.x;
    let sparkY = footY + g * 18;

    // 1. Check pogoable tiles below feet (Spikes or Electro Wall within 62px)
    const c0 = clamp(Math.floor((p.x - 18) / TILE_SIZE), 0, this.level.cols - 1);
    const c1 = clamp(Math.floor((p.x + 18) / TILE_SIZE), 0, this.level.cols - 1);
    const r0 = clamp(Math.floor((footY + g * 2) / TILE_SIZE), 0, this.level.rows - 1);
    const r1 = clamp(Math.floor((footY + g * 62) / TILE_SIZE), 0, this.level.rows - 1);
    const rMin = Math.min(r0, r1);
    const rMax = Math.max(r0, r1);
    for (let r = rMin; r <= rMax && !hitTarget; r++) {
      for (let c = c0; c <= c1; c++) {
        const t = this.tiles[r][c];
        if (t === TileType.SPIKE || t === TileType.ELECTRO_WALL) {
          hitTarget = true;
          sparkX = (c + 0.5) * TILE_SIZE;
          sparkY = r * TILE_SIZE + (g > 0 ? 12 : TILE_SIZE - 12);
          break;
        }
      }
    }

    // 2. Check alive enemies below feet (deals 1 damage and pogo-bounces!)
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dy = (e.y - p.y) * g;
      if (dy > -4 && dy < e.radius + 68 && Math.abs(e.x - p.x) < e.radius + 32) {
        hitTarget = true;
        sparkX = e.x;
        sparkY = e.y - g * e.radius * 0.6;
        this.damageHostileEnemy(e, 1, p.facing, 'POGO');
        break;
      }
    }

    if (!hitTarget) return false;

    p.vy = -625 * g;
    p.jumpBuf = 0;
    p.slamming = false;
    p.pogoAnimTimer = 0.24;
    p.pogoGraceTimer = 0.22;
    p.dashCd = 0;
    p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
    p.bounceLockTimer = Math.max(p.bounceLockTimer, 0.16);
    this.applySquash(0.76, 1.3);
    this.audio?.pogoClang();
    this.addShockwave(sparkX, sparkY, 58, '#38f9d7', 380);
    this.spawnParticles(sparkX, sparkY, 14, '#ffffff', 210, 0.28, 3.0, 40, 'spark');
    return true;
  }

  private updateNewPlatformingBlocks(dt: number, worldDt: number, playerDt: number, input: InputState): void {
    const p = this.player;

    // 1. Beat Blocks (auto-alternating rhythmic 1-2 blocks, dilated by Slow Time via worldDt!)
    if (this.hasBeatBlocks && this.outcome === 'none') {
      this.beatTimer += worldDt;
      if (this.beatTimer >= this.beatPeriod) {
        this.beatTimer -= this.beatPeriod;
        this.beatPhaseOn = !this.beatPhaseOn;
        // Anti-crush safety for newly-solidified Beat Blocks overlapping Nova
        const hw = p.w * 0.5 - 2;
        const hh = p.h * 0.5 - 2;
        const c0 = clamp(Math.floor((p.x - hw) / TILE_SIZE), 0, this.level.cols - 1);
        const c1 = clamp(Math.floor((p.x + hw) / TILE_SIZE), 0, this.level.cols - 1);
        const r0 = clamp(Math.floor((p.y - hh) / TILE_SIZE), 0, this.level.rows - 1);
        const r1 = clamp(Math.floor((p.y + hh) / TILE_SIZE), 0, this.level.rows - 1);
        const activeBeat = this.beatPhaseOn ? TileType.BEAT_A : TileType.BEAT_B;
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            if (this.tiles[r][c] === activeBeat) {
              this.beatGhostSet.add(r * this.level.cols + c);
            }
          }
        }
        this.audio?.beatTick(this.beatPhaseOn);
      }
    }

    // 2. Cryo Glass cracking & reforming
    for (const gb of this.glassBlocks) {
      if (gb.state === 'cracking') {
        gb.timer -= worldDt;
        if (gb.timer <= 0) {
          gb.state = 'shattered';
          gb.timer = 3.5;
          const gx = (gb.col + 0.5) * TILE_SIZE;
          const gy = (gb.row + 0.5) * TILE_SIZE;
          this.audio?.glassShatter();
          this.spawnParticles(gx, gy, 16, '#bae6fd', 210, 0.45, 3.6, 260, 'shard');
        }
      } else if (gb.state === 'shattered') {
        gb.timer -= worldDt;
        if (gb.timer <= 0) {
          gb.state = 'solid';
          gb.timer = 0;
          const gx = (gb.col + 0.5) * TILE_SIZE;
          const gy = (gb.row + 0.5) * TILE_SIZE;
          this.spawnParticles(gx, gy, 8, '#7dd3fc', 100, 0.3, 2.4, 0, 'spark');
        }
      }
    }

    // 3. Dash Crystals (mid-air instant Dash & Double Jump refill)
    for (const dc of this.dashCrystals) {
      if (!dc.active) {
        dc.respawnTimer -= worldDt;
        if (dc.respawnTimer <= 0) {
          dc.active = true;
          dc.respawnTimer = 0;
          this.spawnParticles(dc.x, dc.y, 10, '#34d399', 110, 0.32, 2.6, 0, 'spark');
        }
      } else if (this.outcome === 'none' && Math.hypot(p.x - dc.x, p.y - dc.y) < 36) {
        dc.active = false;
        dc.respawnTimer = 2.4;
        p.dashCd = 0;
        p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
        this.hitstop = Math.max(this.hitstop, 0.032);
        this.audio?.crystalRefill();
        this.addShockwave(dc.x, dc.y, 74, '#34d399', 420);
        this.spawnParticles(dc.x, dc.y, 18, '#34d399', 220, 0.38, 3.4, 40, 'shard');
      }
    }

    // 4. Zip-Track kinetic rail blocks (scaled by worldDt)
    for (const zt of this.zipTracks) {
      zt.prevX = zt.x;
      zt.prevY = zt.y;
      const totalDist = Math.max(1, Math.hypot(zt.endX - zt.startX, zt.endY - zt.startY));
      if (zt.state === 'zip') {
        zt.progress = Math.min(1, zt.progress + (540 / totalDist) * worldDt);
        if (Math.random() < 0.5) {
          this.spawnParticles(zt.x, zt.y, 1, '#38f9d7', 90, 0.22, 2.4, 0, 'spark');
        }
        if (zt.progress >= 1) {
          zt.state = 'pause';
          zt.pauseTimer = 0.35;
          this.trauma = Math.min(1, this.trauma + 0.14);
        }
      } else if (zt.state === 'pause') {
        zt.pauseTimer -= worldDt;
        if (zt.pauseTimer <= 0) zt.state = 'return';
      } else if (zt.state === 'return') {
        zt.progress = Math.max(0, zt.progress - (140 / totalDist) * worldDt);
        if (zt.progress <= 0) zt.state = 'idle';
      }
      zt.x = zt.startX + (zt.endX - zt.startX) * zt.progress;
      zt.y = zt.startY + (zt.endY - zt.startY) * zt.progress;
    }

    // 5. Grapple Anchor Nodes (auto-snap with Magnet Attract [X] or triggerInteract [C])
    for (const gn of this.grappleNodes) {
      if (gn.activeFlash > 0) gn.activeFlash = Math.max(0, gn.activeFlash - dt);
    }
    if (
      this.grappleNodes.length > 0 &&
      !this.grappleActive &&
      this.outcome === 'none' &&
      this.hackedEnemyId === null &&
      input.magnetAttract
    ) {
      this.tryGrappleSnap();
    }

    // 6. Dream Blocks (phase through while dashing -> exit boost + Dash & Double Jump reset!)
    const pCol = clamp(Math.floor(p.x / TILE_SIZE), 0, this.level.cols - 1);
    const pRow = clamp(Math.floor(p.y / TILE_SIZE), 0, this.level.rows - 1);
    const nowInDream = this.tiles[pRow]?.[pCol] === TileType.DREAM;
    if (nowInDream && (p.dashTimer > 0 || p.inDreamBlock)) {
      if (!p.inDreamBlock) {
        p.inDreamBlock = true;
        this.audio?.dreamPhase(false);
        this.addShockwave(p.x, p.y, 64, '#c084fc', 360);
      }
      p.dashTimer = Math.max(p.dashTimer, 0.08);
      if (Math.random() < 0.7) {
        this.spawnParticles(p.x, p.y, 1, Math.random() < 0.5 ? '#c084fc' : '#38f9d7', 90, 0.3, 2.8, 0, 'spark');
      }
    } else if (p.inDreamBlock && !nowInDream) {
      p.inDreamBlock = false;
      p.dashTimer = 0;
      p.dashCd = 0;
      p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
      p.vx = p.dashDirX * 540;
      p.vy = p.dashDirY * 540 - (Math.abs(p.dashDirY) < 0.2 ? 190 * p.gravDir : 0);
      p.airMomentumTimer = 0.52;
      p.bounceLockTimer = 0.2;
      this.audio?.dreamPhase(true);
      this.addShockwave(p.x, p.y, 82, '#c084fc', 440);
      this.spawnParticles(p.x, p.y, 16, '#c084fc', 220, 0.36, 3.4, 0, 'spark');
    }

    // 7. Wind Turbines (4-way directional 5-tile airflow cone — Cryo Freeze [E] stops blades!)
    if (!this.isWaterFrozen() && this.outcome === 'none' && p.dashTimer <= 0 && !p.slamming && !this.grappleActive) {
      const windDirs: ReadonlyArray<[number, number, number]> = [
        [0, -1, 0], // rot 0: UP
        [1, 0, 1],  // rot 1: RIGHT
        [0, 1, 2],  // rot 2: DOWN
        [-1, 0, 3], // rot 3: LEFT
      ];
      let windApplied = false;
      for (const [dx, dy, rotMatch] of windDirs) {
        for (let step = 0; step <= 4; step++) {
          const sc = pCol - dx * step;
          const sr = pRow - dy * step;
          if (sc < 0 || sc >= this.level.cols || sr < 0 || sr >= this.level.rows) break;
          const st = this.tiles[sr][sc];
          if (st === TileType.WIND && ((this.rotations[sr]?.[sc] ?? 0) & 3) === rotMatch) {
            if (dx === 0 && dy === -1) {
              p.vy = clamp(p.vy - 2150 * playerDt, -460, 420);
              p.grounded = false;
            } else if (dx === 0 && dy === 1) {
              p.vy = clamp(p.vy + 1250 * playerDt, -540, 760);
            } else {
              p.vx = clamp(p.vx + dx * 1450 * playerDt, -540, 540);
              p.airMomentumTimer = Math.max(p.airMomentumTimer, 0.18);
            }
            if (Math.random() < 0.35) {
              this.spawnParticles(p.x - dx * 16, p.y - dy * 16, 1, '#bae6fd', 120, 0.25, 2.2, 0, 'spark');
            }
            windApplied = true;
            break;
          }
          if (step > 0 && this.isTileSolid(sc, sr, false)) break;
        }
        if (windApplied) break;
      }
    }

    // 8. Turbo Bumpers (4-diagonal supersonic boost ↗ ↘ ↙ ↖ + instant Dash & Double Jump reset!)
    if (this.outcome === 'none' && p.bumperCd <= 0) {
      const cMin = clamp(pCol - 1, 0, this.level.cols - 1);
      const cMax = clamp(pCol + 1, 0, this.level.cols - 1);
      const rMin = clamp(pRow - 1, 0, this.level.rows - 1);
      const rMax = clamp(pRow + 1, 0, this.level.rows - 1);
      for (let r = rMin; r <= rMax; r++) {
        for (let c = cMin; c <= cMax; c++) {
          if (this.tiles[r][c] !== TileType.BUMPER) continue;
          const bx = (c + 0.5) * TILE_SIZE;
          const by = (r + 0.5) * TILE_SIZE;
          if (Math.hypot(p.x - bx, p.y - by) < 38) {
            const rot = (this.rotations[r]?.[c] ?? 0) & 3;
            const diag: ReadonlyArray<[number, number]> = [
              [0.7071, -0.7071], // 0: Up-Right ↗
              [0.7071, 0.7071],  // 1: Down-Right ↘
              [-0.7071, 0.7071], // 2: Down-Left ↙
              [-0.7071, -0.7071], // 3: Up-Left ↖
            ];
            const [nx, ny] = diag[rot];
            p.vx = nx * 860;
            p.vy = ny * 860;
            p.facing = nx >= 0 ? 1 : -1;
            p.grounded = false;
            p.dashTimer = 0;
            p.slamming = false;
            p.dashCd = 0;
            p.bumperCd = 0.26;
            p.bounceLockTimer = 0.34;
            p.airMomentumTimer = 0.52;
            p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
            this.bumperAnimMap.set(r * this.level.cols + c, 0.38);
            this.hitstop = Math.max(this.hitstop, 0.032);
            this.applySquash(1.32, 0.74);
            this.audio?.turboBumper();
            this.addShockwave(bx, by, 86, '#facc15', 460);
            this.spawnParticles(bx, by, 18, '#facc15', 240, 0.36, 3.6, 40, 'spark');
            break;
          }
        }
        if (p.bumperCd > 0) break;
      }
    }

    // 9. Cryo-Dilating Pistons (TileType.CRYO_PISTON — expand up to 3 solid crystal-ice tiles when Cryo Freeze [E] is active!)
    if (this.cryoPistons.length > 0) {
      this.cryoPistonSolidSet.clear();
      const frozen = this.isWaterFrozen();
      const pDirs: ReadonlyArray<[number, number]> = [
        [0, -1], // 0: UP
        [1, 0],  // 1: RIGHT
        [0, 1],  // 2: DOWN
        [-1, 0], // 3: LEFT
      ];
      for (const cp of this.cryoPistons) {
        const [dx, dy] = pDirs[cp.rot & 3];
        let avail = 0;
        for (let s = 1; s <= 3; s++) {
          const nc = cp.col + dx * s;
          const nr = cp.row + dy * s;
          if (nc < 0 || nc >= this.level.cols || nr < 0 || nr >= this.level.rows) break;
          const nt = this.tiles[nr][nc];
          if (
            nt === TileType.SOLID ||
            nt === TileType.ICE ||
            nt === TileType.CRACK ||
            nt === TileType.SWITCH_TRIG ||
            nt === TileType.ELECTRO_WALL ||
            nt === TileType.CRYO_PISTON ||
            nt === TileType.STICKY
          ) {
            break;
          }
          avail = s;
        }
        cp.maxCells = avail;
        const prevCells = Math.min(avail, Math.ceil(cp.extProg * avail - 0.001));
        if (frozen && avail > 0) {
          if (cp.extProg === 0 && this.cryoPistonSfxCd <= 0) {
            this.cryoPistonSfxCd = 0.16;
            this.audio?.cryoPistonExtend();
          }
          cp.extProg = Math.min(1, cp.extProg + dt * 6.5);
        } else {
          cp.extProg = Math.max(0, cp.extProg - dt * 4.5);
        }
        const activeCells = Math.min(avail, Math.ceil(cp.extProg * avail - 0.001));
        for (let s = 1; s <= activeCells; s++) {
          const nc = cp.col + dx * s;
          const nr = cp.row + dy * s;
          this.cryoPistonSolidSet.add(nr * this.level.cols + nc);
        }

        // Catapult Nova if piston rapidly expands underneath or into her!
        if (frozen && activeCells > prevCells && this.outcome === 'none' && !this.teslaSurf) {
          const hw = p.w * 0.5;
          const hh = p.h * 0.5;
          let hitShaft = false;
          for (let s = 1; s <= activeCells; s++) {
            const rx0 = (cp.col + dx * s) * TILE_SIZE - 4;
            const ry0 = (cp.row + dy * s) * TILE_SIZE - 4;
            if (p.x + hw > rx0 && p.x - hw < rx0 + TILE_SIZE + 8 && p.y + hh > ry0 && p.y - hh < ry0 + TILE_SIZE + 8) {
              hitShaft = true;
              break;
            }
          }
          if (hitShaft) {
            const tipCol = cp.col + dx * activeCells;
            const tipRow = cp.row + dy * activeCells;
            if (dy === -1) {
              p.y = tipRow * TILE_SIZE - hh - 2;
              p.vy = -780 * p.gravDir;
              p.grounded = false;
              p.bounceLockTimer = 0.36;
              p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
            } else if (dx !== 0) {
              p.x = dx > 0 ? (tipCol + 1) * TILE_SIZE + hw + 2 : tipCol * TILE_SIZE - hw - 2;
              p.vx = dx * 680;
              p.vy = -300 * p.gravDir;
              p.facing = dx > 0 ? 1 : -1;
              p.grounded = false;
              p.airMomentumTimer = 0.58;
              p.bounceLockTimer = 0.32;
              p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
            } else {
              p.y = (tipRow + 1) * TILE_SIZE + hh + 2;
              p.vy = 540 * p.gravDir;
              p.grounded = false;
            }
            this.applySquash(dx !== 0 ? 1.3 : 0.74, dx !== 0 ? 0.76 : 1.32);
            this.addShockwave((tipCol + 0.5) * TILE_SIZE, (tipRow + 0.5) * TILE_SIZE, 92, '#7dd3fc', 440);
            this.spawnParticles(p.x, p.y, 18, '#bae6fd', 220, 0.4, 3.6, 80, 'shard');
          }
        }
      }
    }

    // 10. Conducteur Tesla (TileType.TESLA_NODE — Dash into node or adjacent wire to surf connected circuits!)
    if (
      this.outcome === 'none' &&
      !this.teslaSurf &&
      this.teslaExitCd <= 0 &&
      p.dashTimer > 0 &&
      this.hackedEnemyId === null
    ) {
      let startCol = -1;
      let startRow = -1;
      // Direct check on player cell or immediate nearby TESLA_NODE
      if (this.tiles[pRow]?.[pCol] === TileType.TESLA_NODE) {
        startCol = pCol;
        startRow = pRow;
      } else {
        const cMinT = clamp(pCol - 1, 0, this.level.cols - 1);
        const cMaxT = clamp(pCol + 1, 0, this.level.cols - 1);
        const rMinT = clamp(pRow - 1, 0, this.level.rows - 1);
        const rMaxT = clamp(pRow + 1, 0, this.level.rows - 1);
        let bestDist = 48;
        for (let r = rMinT; r <= rMaxT; r++) {
          for (let c = cMinT; c <= cMaxT; c++) {
            if (this.tiles[r][c] === TileType.TESLA_NODE) {
              const d = Math.hypot(p.x - (c + 0.5) * TILE_SIZE, p.y - (r + 0.5) * TILE_SIZE);
              if (d < bestDist) {
                bestDist = d;
                startCol = c;
                startRow = r;
              }
            }
          }
        }
        // Also allow dashing into a wire cell directly adjacent to a TESLA_NODE
        if (startCol < 0 && this.wires[pRow]?.[pCol] !== WireType.NONE) {
          const adjTesla =
            this.tiles[pRow]?.[pCol + 1] === TileType.TESLA_NODE ||
            this.tiles[pRow]?.[pCol - 1] === TileType.TESLA_NODE ||
            this.tiles[pRow + 1]?.[pCol] === TileType.TESLA_NODE ||
            this.tiles[pRow - 1]?.[pCol] === TileType.TESLA_NODE;
          if (adjTesla) {
            startCol = pCol;
            startRow = pRow;
          }
        }
      }

      if (startCol >= 0) {
        // Pick best conductive neighbor aligned with Nova's dash direction
        const dirs: ReadonlyArray<[number, number]> = [
          [1, 0],
          [-1, 0],
          [0, -1],
          [0, 1],
        ];
        let bestNext: { col: number; row: number; score: number } | null = null;
        for (const [dx, dy] of dirs) {
          const nc = startCol + dx;
          const nr = startRow + dy;
          if (!this.isTeslaConductive(nc, nr)) continue;
          const score = dx * p.dashDirX + dy * p.dashDirY;
          if (!bestNext || score > bestNext.score) {
            bestNext = { col: nc, row: nr, score };
          }
        }
        if (bestNext) {
          const sx = (startCol + 0.5) * TILE_SIZE;
          const sy = (startRow + 0.5) * TILE_SIZE;
          p.x = sx;
          p.y = sy;
          p.dashTimer = 0;
          p.slamming = false;
          this.grappleActive = null;
          this.teslaSurf = {
            curCol: startCol,
            curRow: startRow,
            prevCol: startCol,
            prevRow: startRow,
            targetCol: bestNext.col,
            targetRow: bestNext.row,
            dirX: bestNext.col - startCol,
            dirY: bestNext.row - startRow,
            trail: [{ x: sx, y: sy }],
          };
          if (this.wires[startRow]?.[startCol] === WireType.SWITCH) {
            const sIdx = startRow * this.level.cols + startCol;
            const nextOn = !this.activeSwitches.has(sIdx);
            if (nextOn) this.activeSwitches.add(sIdx);
            else this.activeSwitches.delete(sIdx);
            this.recomputeWiring();
            this.audio?.powerSwitch(nextOn);
          }
          this.audio?.teslaEnter();
          this.addShockwave(sx, sy, 88, '#38f9d7', 460);
          this.spawnParticles(sx, sy, 18, '#7dd3fc', 220, 0.32, 3.2, 0, 'spark');
        }
      }
    }

    // 11. Bloc Mémoire Cinétique (TileType.KINETIC_MEM — Pass 1 records velocity vector; Pass 2 / downstream block replays it!)
    if (this.kineticWave) {
      this.kineticWave.cooldown = Math.max(0, this.kineticWave.cooldown - dt);
      if (!this.isWaterFrozen()) {
        this.kineticWave.timer -= worldDt;
      }
      if (this.kineticWave.timer <= 0) {
        this.kineticWave = null;
      }
    }
    if (this.outcome === 'none' && !this.teslaSurf && this.hackedEnemyId === null) {
      let kCol = -1;
      let kRow = -1;
      if (this.tiles[pRow]?.[pCol] === TileType.KINETIC_MEM) {
        kCol = pCol;
        kRow = pRow;
      } else {
        const cMinK = clamp(pCol - 1, 0, this.level.cols - 1);
        const cMaxK = clamp(pCol + 1, 0, this.level.cols - 1);
        const rMinK = clamp(pRow - 1, 0, this.level.rows - 1);
        const rMaxK = clamp(pRow + 1, 0, this.level.rows - 1);
        for (let r = rMinK; r <= rMaxK && kCol < 0; r++) {
          for (let c = cMinK; c <= cMaxK; c++) {
            if (this.tiles[r][c] === TileType.KINETIC_MEM) {
              const d = Math.hypot(p.x - (c + 0.5) * TILE_SIZE, p.y - (r + 0.5) * TILE_SIZE);
              if (d < 34) {
                kCol = c;
                kRow = r;
                break;
              }
            }
          }
        }
      }
      if (kCol >= 0) {
        const kIdx = kRow * this.level.cols + kCol;
        const kx = (kCol + 0.5) * TILE_SIZE;
        const ky = (kRow + 0.5) * TILE_SIZE;
        if (!this.kineticWave) {
          const spd = Math.hypot(p.vx, p.vy);
          if (spd > 140) {
            const targetSpd = clamp(spd * 1.15, 580, 860);
            let recVx = (p.vx / spd) * targetSpd;
            let recVy = (p.vy / spd) * targetSpd;
            if (Math.abs(recVy) < 60 && Math.abs(recVx) > 250) {
              recVy = -140 * p.gravDir;
            }
            this.kineticWave = {
              vx: recVx,
              vy: recVy,
              timer: 6.0,
              maxTimer: 6.0,
              sourceIdx: kIdx,
              cooldown: 0.24,
            };
            this.audio?.kineticRecord();
            this.addShockwave(kx, ky, 86, '#fbbf24', 420);
            this.spawnParticles(kx, ky, 16, '#fbbf24', 200, 0.36, 3.2, 0, 'spark');
            this.addFloatingText(kx, ky - 26, 'VECTEUR ENREGISTRÉ', '#fbbf24', 0.9);
          }
        } else if (kIdx !== this.kineticWave.sourceIdx || this.kineticWave.cooldown <= 0) {
          p.vx = this.kineticWave.vx;
          p.vy = this.kineticWave.vy;
          if (Math.abs(p.vx) > 20) p.facing = p.vx >= 0 ? 1 : -1;
          p.grounded = false;
          p.dashTimer = 0;
          p.slamming = false;
          p.dashCd = 0;
          p.airJumpsLeft = this.level.abilities.doubleJump ? 1 : 0;
          p.airMomentumTimer = 0.65;
          p.bounceLockTimer = 0.34;
          this.kineticWave.sourceIdx = kIdx;
          this.kineticWave.cooldown = 0.28;
          this.kineticWave.timer = Math.max(this.kineticWave.timer, 4.5);
          this.hitstop = Math.max(this.hitstop, 0.03);
          this.applySquash(1.28, 0.78);
          this.audio?.kineticReplay();
          this.addShockwave(kx, ky, 102, '#38f9d7', 500);
          this.spawnParticles(kx, ky, 20, '#38f9d7', 260, 0.38, 3.6, 0, 'spark');
          this.addFloatingText(kx, ky - 26, 'REPLAY CINÉTIQUE !', '#38f9d7', 0.95);
        }
      }
    }
  }

  private isTeslaConductive(c: number, r: number): boolean {
    if (c < 0 || c >= this.level.cols || r < 0 || r >= this.level.rows) return false;
    return this.tiles[r][c] === TileType.TESLA_NODE || this.wires[r][c] !== WireType.NONE;
  }

  private pickNextTeslaCell(
    c: number,
    r: number,
    prevC: number,
    prevR: number,
    dirX: number,
    dirY: number,
    ix: number,
    iy: number
  ): { col: number; row: number } | null {
    // 1. Prefer straight ahead if conductive
    const sc = c + dirX;
    const sr = r + dirY;
    const straightOk = (sc !== prevC || sr !== prevR) && this.isTeslaConductive(sc, sr);
    // 2. Check perpendicular branches (if player steers into a T-junction, honor their input!)
    const dirs: ReadonlyArray<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, -1],
      [0, 1],
    ];
    if (ix !== 0 || iy !== 0) {
      for (const [dx, dy] of dirs) {
        if ((dx === ix && ix !== 0) || (dy === iy && iy !== 0)) {
          const nc = c + dx;
          const nr = r + dy;
          if ((nc !== prevC || nr !== prevR) && this.isTeslaConductive(nc, nr)) {
            return { col: nc, row: nr };
          }
        }
      }
    }
    if (straightOk) return { col: sc, row: sr };
    // 3. Otherwise take any available 90° turn
    for (const [dx, dy] of dirs) {
      const nc = c + dx;
      const nr = r + dy;
      if ((nc !== prevC || nr !== prevR) && this.isTeslaConductive(nc, nr)) {
        return { col: nc, row: nr };
      }
    }
    return null;
  }

  private updatePlatforms(dt: number): void {
    for (const mp of this.platforms) {
      mp.prevX = mp.x;
      mp.prevY = mp.y;
      if (mp.axis === 'arc') {
        const r = mp.arcRadiusPx ?? 140;
        const cAng = mp.arcCenterAngle ?? Math.PI * 0.5;
        const ang = mp.arcFullCircle
          ? cAng + this.worldTime * mp.speed + mp.phase
          : cAng + Math.sin(this.worldTime * mp.speed + mp.phase) * (mp.arcHalfRad ?? Math.PI * 0.4);
        mp.x = mp.baseX + Math.cos(ang) * r;
        mp.y = mp.baseY + Math.sin(ang) * r;
      } else {
        mp.x = mp.baseX + Math.sin(this.worldTime * mp.speed + mp.phase) * mp.ampX;
        mp.y = mp.baseY + Math.sin(this.worldTime * mp.speed + mp.phase) * mp.ampY;
      }
    }
  }

  private makeEnemy(
    partial: Partial<EnemyEntity> & Pick<EnemyEntity, 'id' | 'kind' | 'x' | 'y' | 'baseX' | 'baseY' | 'floorY' | 'radius'>
  ): EnemyEntity {
    return {
      alive: true,
      hp: 1,
      maxHp: 1,
      invulnTimer: 0,
      koTimer: 0,
      hitFlash: 0,
      alertFlashTimer: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      state: 'active',
      timer: 0,
      fireCooldown: 0,
      chargeAmt: 0,
      scaleX: 1,
      scaleY: 1,
      turnDelayTimer: 0,
      aegisPower: 0,
      blockRipple: 0,
      blockFlash: 0,
      shieldBulwarkTimer: 0,
      shieldParryTimer: 0,
      vulnTimer: 0,
      recoil: 0,
      launchRibbonAlpha: 0,
      anchors: [],
      anchorIdx: 0,
      nextAnchorIdx: 0,
      aimAngle: 0,
      rotation: 0,
      shellOpen: 0,
      wingSpread: 0,
      rotorAngle: 0,
      ringAngle2: 0,
      waveTimer: 0,
      spine: [],
      breachTarget: null,
      homeMinX: partial.baseX - 120,
      homeMaxX: partial.baseX + 120,
      waterSurfaceY: partial.baseY - 12,
      beamAngle: Math.PI * 0.5,
      beamSweepDir: 1,
      beamActive: false,
      beamTelegraph: false,
      pylonSpread: 0,
      overdrive: false,
      attackToggle: 0,
      bossComboLeft: 2,
      bossPylonTargets: [],
      bossBeamBounce: false,
      bossAnchorX: partial.baseX,
      surface: 1,
      bladeAngle: 0,
      bladeSpeed: 4.5,
      bladeSpread: 0,
      ribbon: [],
      slashTarget: null,
      mirrors: [],
      beamSegments: [],
      patternIndex: 0,
      coilSegs: [],
      anchorPoint: null,
      strikeAngle: 0,
      strikeTarget: null,
      aimLocked: false,
      tetherNodes: [],
      tetherCordActive: false,
      tetherTension: 0,
      tetherCutDur: 0.56,
      tetherWhips: [],
      tetherSweepRibbon: null,
      tetherCutStartA: null,
      tetherCutStartB: null,
      tetherCutEndA: null,
      tetherCutEndB: null,
      tetherWaveProg: 0,
      tetherWaveFrom: 0,
      latticeShards: [],
      latticeRelayIdx: 0,
      latticeRelayTimer: 1.4,
      latticeJump: null,
      latticeFormation: 'DIAMOND',
      latticePhase: 'orbit',
      latticeStrikeDur: 0.84,
      latticeTethers: [],
      horizonFieldR: 122,
      horizonGateAngle: -Math.PI * 0.78,
      horizonGateHalfSpan: 0.33,
      horizonOuterRot: 0,
      horizonInnerRot: 0,
      horizonRingExpand: 0,
      horizonInvertedTimer: 0,
      horizonTelegraphProg: 0,
      horizonSlingshotFlash: 0,
      horizonGateLockedTimer: 0,
      horizonGateDir: 1,
      horizonTargetX: partial.baseX,
      horizonTargetY: partial.baseY,
      horizonBlades: [],
      alertedTimer: 0,
      alertTargetX: partial.baseX,
      alertTargetY: partial.baseY,
      alarmRelayTargets: [],
      pendCeilY: partial.baseY - 8,
      pendPivotY: partial.baseY,
      pendRailMinX: partial.baseX - 110,
      pendRailMaxX: partial.baseX + 110,
      pendBaseArmLen: 138,
      pendTargetArmLen: 138,
      pendArmStretch: 0,
      pendArmStretchVel: 0,
      pendTheta: 0.48,
      pendOmega: 0,
      pendTorsionBend: 0,
      pendSweepDir: 1,
      pendZenithDur: 0.68,
      pendNadirTriggered: false,
      pendCowlLift: 0,
      pendCowlVel: 0,
      pendClutchDrop: 0,
      pendClutchVel: 0,
      pendCoreExposure: 0,
      pendOpticTrack: 0,
      pendOpticTight: 0,
      pendPivotOx: 0,
      pendPivotOy: 0,
      pendPivotOvx: 0,
      pendPivotOvy: 0,
      pendPivotRipple: 0,
      pendBobRipple: 0,
      pendBobVib: 0,
      pendPerturbTimer: 0,
      pendChromaticTimer: 0,
      pendShiver: 0,
      pendSteamCd: 0,
      pendAttackCd: 1.0,
      pendSweepVeil: [],
      pendShockwaves: [],
      pendSteamWisps: [],
      glaiveArmed: true,
      glaiveCradleSpread: 0,
      glaiveCradleVel: 0,
      glaiveLean: 0,
      glaiveLeanVel: 0,
      glaiveLookY: 0,
      glaiveCharge: 0,
      glaiveCritFlash: 0,
      glaiveRepositionDone: false,
      glaiveDartTimer: 1.0,
      glaiveBoomerangs: [],
      glaiveDarts: [],
      dredgeAngle: Math.PI,
      dredgeFlipY: -1,
      dredgeSurfaceY: partial.floorY,
      dredgeOppSurfaceY: null,
      dredgeTailWag: 0,
      dredgeTailVel: 0,
      dredgeFinFlare: 0,
      dredgeFinVel: 0,
      dredgeBreachChainLeft: 1,
      dredgeTelegraphX: partial.baseX,
      dredgeTelegraphMax: 0.56,
      dredgeFreezeTimer: 0,
      dredgeFreezeMax: 2.6,
      dredgeSlamDirY: 1,
      dredgeMineTimer: 1.8,
      dredgeCritFlash: 0,
      dredgeTrail: [],
      dredgeMines: [],
      dredgeSplashWaves: [],
      dredgeCrossBlasts: [],
      shooterHoverY: 8.0,
      shooterHoverVel: 0,
      shooterBodyPitch: 0,
      shooterBodyPitchVel: 0,
      shooterAimPitch: 0,
      shooterAimPitchTarget: 0,
      shooterKnockVx: 0,
      returnGraceTimer: 0,
      shooterShellSplit: 0,
      shooterShellSplitVel: 0,
      shooterRailRecoil: [0, 0, 0],
      shooterRailRecoilVel: [0, 0, 0],
      shooterRailSpread: 0,
      shooterRailSpreadVel: 0,
      shooterRailEnergy: 0,
      shooterRailFlash: [0, 0, 0],
      shooterBurstStep: 0,
      shooterBurstTimer: 0,
      shooterCoolingTimer: 0,
      shooterCoolingMix: 0,
      shooterGazeX: 0.45,
      shooterGazeY: 0,
      shooterSlitNarrow: 0,
      shooterEyeFlare: 0,
      shooterBlinkTimer: 0,
      shooterNextBlink: 2.6 + Math.random() * 2.4,
      shooterIdleScanTimer: 1.9,
      shooterIdleGoalY: 0,
      shooterChromaticTimer: 0,
      shooterCushionMagenta: 0,
      shooterFloorSparkCd: 0,
      shooterMistCd: 0,
      shooterLaserStart: null,
      shooterLaserEnd: null,
      shooterBolts: [],
      shooterRings: [],
      shooterMist: [],
      hackStunTimer: 0,
      hackCyanWindowTimer: 0,
      hackScanCooldown: 1.4 + Math.random() * 1.1,
      ...partial,
    };
  }

  private raycastSolid(x0: number, y0: number, ang: number, maxDist = 420): { x: number; y: number; hit: boolean } {
    const step = 12;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const worldW = this.level.cols * TILE_SIZE;
    const worldH = this.level.rows * TILE_SIZE;
    let lastX = x0;
    let lastY = y0;
    let tileHit = false;
    let tileHitDist = maxDist;
    for (let d = step; d <= maxDist; d += step) {
      const nx = x0 + dx * d;
      const ny = y0 + dy * d;
      if (nx < TILE_SIZE || nx > worldW - TILE_SIZE || ny < TILE_SIZE || ny > worldH - TILE_SIZE) {
        tileHit = true;
        tileHitDist = Math.hypot(lastX - x0, lastY - y0);
        break;
      }
      const c = Math.floor(nx / TILE_SIZE);
      const r = Math.floor(ny / TILE_SIZE);
      if (this.isTileSolid(c, r, false)) {
        tileHit = true;
        tileHitDist = Math.hypot(lastX - x0, lastY - y0);
        break;
      }
      lastX = nx;
      lastY = ny;
    }
    const endX = x0 + dx * maxDist;
    const endY = y0 + dy * maxDist;
    const dynT = this.checkDynamicOrThinSegmentHit(x0, y0, endX, endY, 0);
    if (dynT !== null) {
      const dynDist = dynT * maxDist;
      if (!tileHit || dynDist < tileHitDist) {
        return { x: x0 + dx * dynDist, y: y0 + dy * dynDist, hit: true };
      }
    }
    if (tileHit) return { x: lastX, y: lastY, hit: true };
    return { x: lastX, y: lastY, hit: false };
  }

  /** True when unobstructed air separates (x0, y0) and (x1, y1) with zero solid tiles, thin beams, hover platforms, or crates between them */
  public hasLineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist <= 10) return true;
    const inv = 1 / dist;
    const dirX = dx * inv;
    const dirY = dy * inv;
    const worldW = this.level.cols * TILE_SIZE;
    const worldH = this.level.rows * TILE_SIZE;
    const step = 12;
    for (let d = step; d <= dist - 8; d += step) {
      const nx = x0 + dirX * d;
      const ny = y0 + dirY * d;
      if (nx < 0 || nx >= worldW || ny < 0 || ny >= worldH) return false;
      if (this.isTileSolid(Math.floor(nx / TILE_SIZE), Math.floor(ny / TILE_SIZE), false)) return false;
    }
    if (this.checkDynamicOrThinSegmentHit(x0, y0, x1, y1, 0) !== null) return false;
    return true;
  }

  private isCircleFree(x: number, y: number, margin: number): boolean {
    const worldW = this.level.cols * TILE_SIZE;
    const worldH = this.level.rows * TILE_SIZE;
    if (
      x - margin < TILE_SIZE ||
      x + margin > worldW - TILE_SIZE ||
      y - margin < TILE_SIZE ||
      y + margin > worldH - TILE_SIZE
    ) {
      return false;
    }
    const c0 = Math.floor((x - margin) / TILE_SIZE);
    const c1 = Math.floor((x + margin) / TILE_SIZE);
    const r0 = Math.floor((y - margin) / TILE_SIZE);
    const r1 = Math.floor((y + margin) / TILE_SIZE);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (this.isTileSolid(c, r, false)) return false;
        const rect = this.getThinSolidAt(c, r, false);
        if (rect && x + margin > rect.x0 && x - margin < rect.x1 && y + margin > rect.y0 && y - margin < rect.y1) {
          return false;
        }
      }
    }
    return true;
  }

  private movePosSlide(pos: { x: number; y: number }, targetX: number, targetY: number, margin = 16): boolean {
    let moved = false;
    if (this.isCircleFree(targetX, pos.y, margin)) {
      pos.x = targetX;
      moved = true;
    }
    if (this.isCircleFree(pos.x, targetY, margin)) {
      pos.y = targetY;
      moved = true;
    }
    return moved;
  }

  private distPointToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 <= 0.0001) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  private segmentsIntersect(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    dx: number,
    dy: number
  ): boolean {
    const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) =>
      (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
    return (
      ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
      ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
    );
  }

  private angleDiff(a: number, b: number): number {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  private moveTowards2D(
    x: number,
    y: number,
    tx: number,
    ty: number,
    rate: number,
    maxSpeed: number,
    dt: number
  ): [number, number] {
    let dx = (tx - x) * Math.min(1, dt * rate);
    let dy = (ty - y) * Math.min(1, dt * rate);
    const len = Math.hypot(dx, dy);
    const maxStep = maxSpeed * dt;
    if (len > maxStep && len > 0.0001) {
      dx = (dx / len) * maxStep;
      dy = (dy / len) * maxStep;
    }
    return [x + dx, y + dy];
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    const edt = dt;
    const camCenterX = this.camera.x + this.camera.w * 0.5;
    const camCenterY = this.camera.y + this.camera.h * 0.5;
    const activeHalfW = this.camera.w * 0.5 + 880;
    const activeHalfH = this.camera.h * 0.5 + 720;

    for (const e of this.enemies) {
      if (!e.alive) {
        if (e.koTimer > 0) {
          e.koTimer = Math.max(0, e.koTimer - dt);
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.vy += 520 * dt;
          if (Math.random() < 0.55) {
            this.spawnParticles(e.x, e.y, 1, '#94a3b8', 65, 0.35, 3.8, -30, 'smoke');
            this.spawnParticles(e.x, e.y, 1, '#ffd166', 120, 0.22, 2.2, 120, 'spark');
          }
        }
        continue;
      }

      // Open-world streaming bubble: simulate visible & adjacent rooms live in real time, sleep distant off-screen wings
      if (
        this.continuousRegions.length > 0 &&
        e.kind !== 'boss' &&
        e.id !== this.hackedEnemyId &&
        e.alertedTimer <= 0 &&
        (Math.abs(e.x - camCenterX) > activeHalfW || Math.abs(e.y - camCenterY) > activeHalfH)
      ) {
        continue;
      }

      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.alertFlashTimer = Math.max(0, e.alertFlashTimer - dt);
      e.invulnTimer = Math.max(0, e.invulnTimer - dt);
      e.vulnTimer = Math.max(0, e.vulnTimer - dt);
      e.recoil = Math.max(0, e.recoil - dt * 5.2);
      e.blockFlash = Math.max(0, e.blockFlash - dt);
      e.blockRipple = Math.max(0, e.blockRipple - dt * 2.4);
      e.launchRibbonAlpha = Math.max(0, e.launchRibbonAlpha - dt * 2.8);
      const wasAlerted = e.alertedTimer > 0;
      e.alertedTimer = Math.max(0, e.alertedTimer - dt);
      e.returnGraceTimer = Math.max(0, e.returnGraceTimer - dt);
      const isAlerted = e.alertedTimer > 0;
      if (isAlerted && !wasAlerted) {
        e.alertFlashTimer = 0.42;
      }

      // Skip hostile AI & contact damage for the actively hacked unit
      if (e.id === this.hackedEnemyId) {
        continue;
      }

      // Deployed Friendly Shield SH-05 Aegis Bulwark (14s persistent cover + mirror barrier + anti-spike platform!)
      if (e.kind === 'shield' && e.shieldBulwarkTimer > 0) {
        e.shieldBulwarkTimer = Math.max(0, e.shieldBulwarkTimer - dt);
        e.aegisPower = 1;
        e.vx *= Math.exp(-dt * 12);
        e.vy = clamp(e.vy + 1150 * dt, -500, 620);
        const ny = e.y + e.vy * dt;
        const footRow = Math.floor((ny + 22) / TILE_SIZE);
        const midCol = Math.floor(e.x / TILE_SIZE);
        if (e.vy >= 0 && this.isTileSolid(midCol, footRow, false)) {
          e.y = footRow * TILE_SIZE - 22;
          e.floorY = footRow * TILE_SIZE;
          e.vy = 0;
        } else {
          e.y = ny;
        }
        if (e.shieldBulwarkTimer <= 0) {
          this.addShockwave(e.x, e.y, 72, '#ffd166', 320);
        }
        this.applyConveyorToEnemy(e, dt);
        continue;
      }

      // Metroidvania-friendly 2.5s overload stun after Neural Hack eject
      if (e.hackStunTimer > 0) {
        e.hackStunTimer = Math.max(0, e.hackStunTimer - dt);
        e.vx *= Math.exp(-dt * 8);
        if (
          e.kind !== 'drone' &&
          e.kind !== 'blinker' &&
          e.kind !== 'parasite' &&
          e.kind !== 'alarm' &&
          e.kind !== 'manta' &&
          e.kind !== 'dredge' &&
          e.kind !== 'turret' &&
          e.kind !== 'magnet' &&
          e.kind !== 'lens' &&
          e.kind !== 'cutter' &&
          e.kind !== 'glaive' &&
          e.kind !== 'coil' &&
          e.kind !== 'horizon'
        ) {
          e.vy = clamp(e.vy + 1100 * dt, -500, 620);
          const ny = e.y + e.vy * dt;
          const footRow = Math.floor((ny + 22) / TILE_SIZE);
          const midCol = Math.floor(e.x / TILE_SIZE);
          if (e.vy >= 0 && this.isTileSolid(midCol, footRow, true)) {
            e.y = footRow * TILE_SIZE - 22;
            e.floorY = footRow * TILE_SIZE;
            e.vy = 0;
          } else {
            e.y = ny;
          }
        }
        this.applyConveyorToEnemy(e, dt);
        continue;
      }

      // Periodic cyan telemetry/sync window on hackable patrol/exploration units
      if (
        e.kind === 'drone' ||
        e.kind === 'sentinel' ||
        e.kind === 'jumper' ||
        e.kind === 'parasite' ||
        e.kind === 'alarm' ||
        e.kind === 'manta' ||
        e.kind === 'dredge' ||
        e.kind === 'turret' ||
        e.kind === 'magnet' ||
        e.kind === 'lens' ||
        e.kind === 'cutter' ||
        e.kind === 'glaive' ||
        e.kind === 'coil' ||
        e.kind === 'horizon'
      ) {
        if (e.hackCyanWindowTimer > 0) {
          e.hackCyanWindowTimer = Math.max(0, e.hackCyanWindowTimer - dt);
        } else {
          e.hackScanCooldown -= dt;
          if (e.hackScanCooldown <= 0) {
            e.hackCyanWindowTimer = 1.35;
            e.hackScanCooldown = 2.6;
          }
        }
      }

      if (e.kind === 'sentinel') {
        // Unit S-04: Hovering magnetic glider — sprints straight to Alarm-announced position!
        const baseSpd = Math.abs(e.vx) || 85;
        if (isAlerted && Math.abs(e.alertTargetX - e.x) > 18) {
          const wantDir = e.alertTargetX >= e.x ? 1 : -1;
          e.vx = wantDir * baseSpd;
          e.facing = wantDir;
        }
        const moveMul = isAlerted ? 1.85 : 1;
        const nextX = e.x + e.vx * moveMul * dt;
        const aheadCol = Math.floor((nextX + Math.sign(e.vx) * 22) / TILE_SIZE);
        const curRow = Math.floor(e.y / TILE_SIZE);
        const aheadTile = this.tiles[curRow]?.[aheadCol] ?? TileType.SOLID;
        const hazardAhead =
          aheadTile === TileType.SPIKE ||
          aheadTile === TileType.PLASMA ||
          aheadTile === TileType.WATER ||
          aheadTile === TileType.LASER_GATE;
        const floorBelow = this.isTileSolid(aheadCol, curRow + 1, true);
        const wallAhead = this.isTileSolid(aheadCol, curRow, false);
        if (wallAhead || hazardAhead || !floorBelow) {
          if (!isAlerted) {
            e.vx *= -1;
            e.facing = e.vx > 0 ? 1 : -1;
          }
        } else {
          e.x = nextX;
        }
      } else if (e.kind === 'drone') {
        // Unit D-02: Orbital probe — flies directly to Alarm-announced coordinates when alerted!
        e.timer += dt * (isAlerted ? 1.35 : 1);
        if (isAlerted) {
          const wantX = e.alertTargetX;
          const wantY = Math.max(TILE_SIZE * 1.6, e.alertTargetY - 82);
          const toX = wantX - e.x;
          const toY = wantY - e.y;
          const toDist = Math.hypot(toX, toY);
          if (toDist > 26) {
            const stepSpd = 205;
            const nx = e.x + (toX / toDist) * Math.min(toDist, stepSpd * dt);
            const ny = e.y + (toY / toDist) * Math.min(toDist, stepSpd * dt);
            this.movePosSlide(e, nx, ny, 15);
          }
          e.facing = p.x >= e.x ? 1 : -1;
        } else {
          const wantX = e.baseX + Math.sin(e.timer * 1.45) * 105;
          const wantY = e.baseY + Math.sin(e.timer * 2.9) * 26;
          const [dxR, dyR] = this.moveTowards2D(e.x, e.y, wantX, wantY, 4.2, 185, dt);
          this.movePosSlide(e, dxR, dyR, 15);
          e.facing = Math.cos(e.timer * 1.45) >= 0 ? 1 : -1;
        }
        e.fireCooldown = Math.max(0, e.fireCooldown - dt);

        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const inCone =
          (isAlerted ? Math.hypot(dx, dy) < 520 : dy > 16 && dy < 280 && Math.abs(dx) < 165) &&
          this.hasLineOfSight(e.x, e.y, p.x, p.y);
        if (inCone && e.fireCooldown <= 0) {
          e.fireCooldown = isAlerted ? 1.35 : 2.35;
          const ang = Math.atan2(dy, dx);
          e.aimAngle = ang;
          this.projectiles.push({
            x: e.x + Math.cos(ang) * 18,
            y: e.y + Math.sin(ang) * 18,
            vx: Math.cos(ang) * (isAlerted ? 345 : 285),
            vy: Math.sin(ang) * (isAlerted ? 345 : 285),
            life: 2.2,
            radius: 5.5,
          });
          this.audio?.turretFire();
          this.spawnParticles(e.x, e.y + 12, 5, '#e879f9', 100, 0.22, 2.8, 0);
        }
      } else if (e.kind === 'turret') {
        // Unit T-03: 2-HP Rotatable Wall/Ceiling/Floor Turret (Damaged 1-HP or Alerted fires faster & wider!)
        const damaged = e.hp === 1;
        if (damaged && Math.random() < 0.14) {
          this.spawnParticles(e.x - 10, e.y + 6, 1, '#ff2266', 110, 0.25, 2.4, 240);
        }
        const baseAim =
          e.rotation === 0
            ? Math.PI * 0.5
            : e.rotation === 1
            ? 0
            : e.rotation === 2
            ? -Math.PI * 0.5
            : Math.PI;
        const dist = Math.hypot(p.x - e.x, p.y - e.y);
        const rawAng = Math.atan2(p.y - e.y, p.x - e.x);
        const angDiff = Math.atan2(Math.sin(rawAng - baseAim), Math.cos(rawAng - baseAim));
        const maxRange = isAlerted ? 660 : 480;
        const maxArc = isAlerted ? Math.PI * 0.62 : Math.PI * 0.46;
        if (dist < maxRange && Math.abs(angDiff) <= maxArc && this.hasLineOfSight(e.x, e.y, p.x, p.y)) {
          e.aimAngle = baseAim + clamp(angDiff, -maxArc, maxArc);
          e.timer -= dt * (isAlerted ? 1.45 : 1);
          if (e.state === 'cooldown' && e.timer <= 0) {
            e.state = 'telegraph';
            e.timer = damaged ? 0.42 : 0.56;
            e.chargeAmt = 0;
            this.audio?.blinkerPing();
          } else if (e.state === 'telegraph') {
            e.chargeAmt = clamp(1 - e.timer / (damaged ? 0.42 : 0.56), 0, 1);
            if (e.timer <= 0) {
              e.state = 'cooldown';
              e.timer = damaged ? 1.2 : 1.85;
              e.chargeAmt = 0;
              e.recoil = 1;
              const spd = damaged || isAlerted ? 405 : 340;
              this.projectiles.push({
                x: e.x + Math.cos(e.aimAngle) * 24,
                y: e.y + Math.sin(e.aimAngle) * 24,
                vx: Math.cos(e.aimAngle) * spd,
                vy: Math.sin(e.aimAngle) * spd,
                life: 2.2,
                radius: 6,
              });
              this.audio?.turretFire();
              this.spawnParticles(
                e.x + Math.cos(e.aimAngle) * 22,
                e.y + Math.sin(e.aimAngle) * 22,
                6,
                damaged ? '#ff2266' : '#e879f9',
                130,
                0.24,
                3,
                0
              );
            }
          }
        } else {
          e.state = 'cooldown';
          e.chargeAmt = 0;
          e.timer = Math.max(e.timer, 0.7);
        }
      } else if (e.kind === 'jumper') {
        // Unit J-04: Kinetic charging parabolic leaper — leaps aggressively toward Alarm-announced position!
        const tgtX = isAlerted ? e.alertTargetX : p.x;
        const tgtY = isAlerted ? e.alertTargetY : p.y;
        if (e.state === 'active') {
          e.scaleX += (1 - e.scaleX) * Math.min(1, dt * 11);
          e.scaleY += (1 - e.scaleY) * Math.min(1, dt * 11);
          e.chargeAmt = 0;
          e.timer -= dt * (isAlerted ? 1.45 : 1);
          const dx = tgtX - e.x;
          const canSee = isAlerted || this.hasLineOfSight(e.x, e.y, p.x, p.y);
          if (canSee && Math.abs(dx) > 12) e.facing = dx >= 0 ? 1 : -1;
          if (canSee && e.timer <= 0 && Math.hypot(dx, tgtY - e.y) < (isAlerted ? 920 : 580)) {
            e.state = 'charge';
            e.timer = isAlerted ? 0.42 : 0.55;
            e.chargeAmt = 0;
          }
        } else if (e.state === 'charge') {
          const chargeDur = isAlerted ? 0.42 : 0.55;
          e.timer -= dt;
          e.chargeAmt = clamp(1 - e.timer / chargeDur, 0, 1);
          e.scaleX = 1 + e.chargeAmt * 0.18;
          e.scaleY = 1 - e.chargeAmt * 0.18;
          if (e.timer <= 0) {
            e.state = 'air';
            const dx = tgtX - e.x;
            const dir = Math.abs(dx) > 12 ? (dx >= 0 ? 1 : -1) : e.facing;
            e.facing = dir;
            const desiredSpd = clamp(Math.abs(dx) * 1.25, 145, isAlerted ? 360 : 260);
            e.vx = dir * desiredSpd;
            e.vy = -560;
            e.scaleX = 0.8;
            e.scaleY = 1.24;
            e.chargeAmt = 0;
            e.launchRibbonAlpha = 1;
            this.addShockwave(e.x, e.y + 20, 56, '#e879f9', 260);
            this.spawnParticles(e.x, e.y + 18, 10, '#e879f9', 150, 0.3, 3.2, 60);
            if (Math.abs(e.x - p.x) < 620) this.audio?.jump();
          }
        } else if (e.state === 'air') {
          e.vy = clamp(e.vy + 1280 * dt, -700, 740);
          e.scaleX += (0.86 - e.scaleX) * Math.min(1, dt * 8);
          e.scaleY += (1.16 - e.scaleY) * Math.min(1, dt * 8);

          const nextX = e.x + e.vx * dt;
          const wallCol = Math.floor((nextX + Math.sign(e.vx) * 20) / TILE_SIZE);
          const curRow = Math.floor(e.y / TILE_SIZE);
          if (this.isTileSolid(wallCol, curRow, false)) {
            e.vx *= -0.5;
          } else {
            e.x = nextX;
          }

          const nextY = e.y + e.vy * dt;
          const headRow = Math.floor((nextY - 22) / TILE_SIZE);
          const footRow = Math.floor((nextY + 22) / TILE_SIZE);
          const midCol = Math.floor(e.x / TILE_SIZE);

          if (e.vy < 0 && this.isTileSolid(midCol, headRow, false)) {
            e.vy = 20;
          } else if (e.vy > 0 && this.isTileSolid(midCol, footRow, false)) {
            e.y = footRow * TILE_SIZE - 22;
            e.floorY = footRow * TILE_SIZE;
            e.vx = 0;
            e.vy = 0;
            e.state = 'land';
            e.timer = 0.28;
            e.hackCyanWindowTimer = 1.35; // Landing recovery opens cyan Neural Hack window!
            e.scaleX = 1.26;
            e.scaleY = 0.76;
            this.addShockwave(e.x, e.floorY, 50, '#4ef2d2', 240);
            this.spawnParticles(e.x, e.floorY - 2, 8, '#4ef2d2', 110, 0.26, 2.8, 120);
          } else {
            e.y = nextY;
          }
        } else if (e.state === 'land') {
          e.timer -= dt;
          e.scaleX += (1 - e.scaleX) * Math.min(1, dt * 12);
          e.scaleY += (1 - e.scaleY) * Math.min(1, dt * 12);
          if (e.timer <= 0) {
            e.state = 'active';
            e.timer = isAlerted ? 0.55 : 0.95;
          }
        }
      } else if (e.kind === 'shield') {
        // Unit SH-05: Heavy Obsidian Monolith — pursues detected player steadily, damages AND shoves on impact!
        const tgtX = isAlerted ? e.alertTargetX : p.x;
        const tgtY = isAlerted ? e.alertTargetY : p.y;
        const dx = tgtX - e.x;
        const dy = tgtY - e.y;
        const dist = Math.hypot(dx, dy);
        const curRow = Math.floor(e.y / TILE_SIZE);

        if (isAlerted || (dist < 480 && this.hasLineOfSight(e.x, e.y, p.x, p.y))) {
          e.state = 'guard';
          e.aegisPower = Math.min(1, e.aegisPower + dt * 4);
          const desiredDir: 1 | -1 = dx >= 0 ? 1 : -1;
          if (desiredDir !== e.facing) {
            // Player flanked behind SH-05: 0.58s turn delay preserves rear-core Dash punish window!
            e.turnDelayTimer += dt * (isAlerted ? 1.35 : 1);
            if (e.turnDelayTimer >= 0.58) {
              e.facing = desiredDir;
              e.turnDelayTimer = 0;
            }
          } else {
            e.turnDelayTimer = 0;
            // March actively toward target to close distance and bash Nova back!
            if (Math.abs(dx) > 10) {
              const marchSpd = isAlerted ? 125 : 96;
              const stepX = e.x + e.facing * Math.min(Math.abs(dx), marchSpd * dt);
              const aheadCol = Math.floor((stepX + e.facing * 24) / TILE_SIZE);
              const aheadTile = this.tiles[curRow]?.[aheadCol] ?? TileType.SOLID;
              const hazardAhead =
                aheadTile === TileType.SPIKE ||
                aheadTile === TileType.PLASMA ||
                aheadTile === TileType.WATER ||
                aheadTile === TileType.LASER_GATE;
              if (!this.isTileSolid(aheadCol, curRow, false) && !hazardAhead && this.isTileSolid(aheadCol, curRow + 1, true)) {
                e.x = stepX;
              }
            }
          }
        } else {
          // Calm slow hover patrol
          e.state = 'active';
          e.turnDelayTimer = 0;
          e.aegisPower = Math.max(0.7, e.aegisPower - dt * 1.2);
          const spd = Math.abs(e.vx) || 44;
          const nextX = e.x + e.facing * spd * dt;
          const aheadCol = Math.floor((nextX + e.facing * 24) / TILE_SIZE);
          const aheadTile = this.tiles[curRow]?.[aheadCol] ?? TileType.SOLID;
          const hazardAhead =
            aheadTile === TileType.SPIKE ||
            aheadTile === TileType.PLASMA ||
            aheadTile === TileType.WATER ||
            aheadTile === TileType.LASER_GATE;
          const floorBelow = this.isTileSolid(aheadCol, curRow + 1, true);
          const wallAhead = this.isTileSolid(aheadCol, curRow, false);
          if (wallAhead || hazardAhead || !floorBelow) {
            e.facing = e.facing === 1 ? -1 : 1;
          } else {
            e.x = nextX;
          }
        }
      } else if (e.kind === 'blinker') {
        // Unit B-07: Split-shell phase warper — warps toward Alarm-announced position when alerted!
        e.timer -= dt * (isAlerted ? 1.4 : 1);
        const curA = e.anchors[e.anchorIdx];
        if (e.state === 'active') {
          if (!isAlerted) {
            e.x = curA.x + Math.cos(this.worldTime * 2.2 + e.anchorIdx) * 10;
            e.y = curA.y + Math.sin(this.worldTime * 3.1 + e.anchorIdx) * 8;
          }
          if (e.timer <= 0 && (e.anchors.length > 1 || isAlerted)) {
            e.state = 'telegraph';
            e.timer = isAlerted ? 0.72 : 1.05;
            e.nextAnchorIdx = (e.anchorIdx + 1) % e.anchors.length;
            if (Math.abs(e.x - p.x) < 680) this.audio?.blinkerPing();
          }
        } else {
          e.x += (Math.random() - 0.5) * 3;
          e.y += (Math.random() - 0.5) * 3;
          if (e.timer <= 0) {
            this.spawnParticles(e.x, e.y, 12, '#e879f9', 160, 0.34, 3.2, 0);
            this.addShockwave(e.x, e.y, 60, '#e879f9', 320);
            if (isAlerted) {
              const warpX = clamp(e.alertTargetX + (e.x < e.alertTargetX ? -78 : 78), TILE_SIZE * 1.5, (this.level.cols - 1.5) * TILE_SIZE);
              const warpY = clamp(e.alertTargetY - 36, TILE_SIZE * 1.5, (this.level.rows - 2.2) * TILE_SIZE);
              if (this.isCircleFree(warpX, warpY, 14)) {
                e.x = warpX;
                e.y = warpY;
              } else {
                e.anchorIdx = e.nextAnchorIdx;
                e.x = e.anchors[e.anchorIdx].x;
                e.y = e.anchors[e.anchorIdx].y;
              }
            } else {
              e.anchorIdx = e.nextAnchorIdx;
              e.x = e.anchors[e.anchorIdx].x;
              e.y = e.anchors[e.anchorIdx].y;
            }
            e.state = 'active';
            e.timer = isAlerted ? 1.45 : 2.0;
            e.vulnTimer = 0.7; // Cyan post-blink stabilization window!
            this.spawnParticles(e.x, e.y, 14, '#4ef2d2', 180, 0.36, 3.5, 0);
            this.addShockwave(e.x, e.y, 72, '#4ef2d2', 360);
            if (Math.abs(e.x - p.x) < 680) this.audio?.blinkerWarp();
          }
        }
      } else if (e.kind === 'shooter') {
        // Unit R-08 · THE SHOOTER (Artilleur Tri-Rail):
        // Patrols floor -> Lock (0.65s dashed laser) -> 3-shot staggered Tri-Rail Burst (140ms) -> 0.85s Mint-Cyan Cooling CRIT window!
        const edt = dt * (p.freezeTimer > 0 ? 0.35 : 1);
        const piv = getShooterPivot(e.x, e.floorY, e.shooterHoverY);
        const dxP = p.x - piv.x;
        const dyP = p.y - piv.y;
        const distP = Math.hypot(dxP, dyP);
        const detectRange = isAlerted ? 640 : 470;
        const maxRad = (28 * Math.PI) / 180;

        // Decay flashes & timers
        e.shooterChromaticTimer = Math.max(0, e.shooterChromaticTimer - dt);
        e.shooterEyeFlare = Math.max(0, e.shooterEyeFlare - edt * 5.2);
        e.shooterCushionMagenta = Math.max(0, e.shooterCushionMagenta - edt * 2.6);
        for (let ri = 0; ri < 3; ri++) {
          e.shooterRailFlash[ri] = Math.max(0, e.shooterRailFlash[ri] - edt * 8.5);
        }

        // Knockback motion decay (clamped safely against walls & ledges)
        if (Math.abs(e.shooterKnockVx) > 2) {
          const knX = e.x + e.shooterKnockVx * edt;
          const knSideCol = Math.floor((knX + Math.sign(e.shooterKnockVx) * 20) / TILE_SIZE);
          const knRow = Math.floor((e.floorY - 22) / TILE_SIZE);
          const knFloorRow = Math.floor((e.floorY + 6) / TILE_SIZE);
          if (!this.isTileSolid(knSideCol, knRow, false) && this.isTileSolid(knSideCol, knFloorRow, true)) {
            e.x = knX;
          }
          e.shooterKnockVx *= Math.exp(-edt * 8.5);
        } else {
          e.shooterKnockVx = 0;
        }

        // Post-Salvo 0.85s Mint-Cyan Cooling Window + Rising Thermal Mist Wisps
        if (e.shooterCoolingTimer > 0) {
          e.shooterCoolingTimer = Math.max(0, e.shooterCoolingTimer - edt);
          e.shooterMistCd -= edt;
          if (e.shooterMistCd <= 0) {
            e.shooterMistCd = 0.065;
            const mMid = getShooterRailMuzzle(
              e.x,
              e.floorY,
              e.shooterHoverY,
              e.facing,
              e.shooterAimPitch,
              e.shooterBodyPitch,
              e.shooterRailSpread,
              e.shooterRailRecoil,
              1
            );
            const tM = Math.random() * 0.72;
            const mx = piv.x + e.facing * 14 + (mMid.x - (piv.x + e.facing * 14)) * tM;
            const my = piv.y + (mMid.y - piv.y) * tM + (Math.random() - 0.5) * 8;
            e.shooterMist.push({
              x: mx,
              y: my,
              vx: (Math.random() - 0.5) * 14 - e.facing * 8,
              vy: -(16 + Math.random() * 20),
              r: 1.8 + Math.random() * 2.2,
              grow: 7.5,
              life: 0.48 + Math.random() * 0.32,
              maxLife: 0.8,
            });
          }
        }
        e.shooterCoolingMix += ((e.shooterCoolingTimer > 0 ? 1 : 0) - e.shooterCoolingMix) * Math.min(1, edt * 12);

        // State targets
        let tgtHover = 8.0 + Math.sin(this.worldTime * 2.4) * 1.4;
        let tgtBodyPitch = 0;
        let tgtSpread = 0;
        let tgtRailEnergy = 0;
        let tgtSlit = 0;
        let desiredVx = 0;
        let trackPlayer = false;

        if (e.state === 'idle') {
          desiredVx = e.facing * 58;
          tgtBodyPitch = 0.045;
          e.shooterIdleScanTimer -= edt;
          if (e.shooterIdleScanTimer <= 0) {
            e.shooterIdleScanTimer = 1.9 + Math.random() * 2.2;
            e.shooterIdleGoalY = (Math.random() - 0.5) * 0.22;
          }
          // Detect player inside corridor range with clear line of sight & engage VISÉE (lock)
          if (distP < detectRange && Math.abs(dyP) < 250 && this.hasLineOfSight(piv.x, piv.y, p.x, p.y)) {
            if (Math.abs(dxP) > 10) e.facing = dxP >= 0 ? 1 : -1;
            e.state = 'lock';
            e.timer = 0.65;
            e.shooterCoolingTimer = 0;
            e.shooterRailSpreadVel += 12;
            if (distP < 680) this.audio?.shooterLock();
          }
        } else if (e.state === 'lock') {
          trackPlayer = true;
          if (Math.abs(dxP) > 16) e.facing = dxP >= 0 ? 1 : -1;
          tgtSpread = 1.0;
          tgtRailEnergy = 0.82;
          tgtSlit = 0.86;
          tgtHover = 7.4 + Math.sin(this.worldTime * 5.2) * 0.7;
          e.timer -= edt;
          if (distP > detectRange + 150 || !this.hasLineOfSight(piv.x, piv.y, p.x, p.y)) {
            e.state = 'idle';
          } else if (e.timer <= 0) {
            e.state = 'burst';
            e.shooterBurstStep = 0;
            e.shooterBurstTimer = 0.04;
            e.shooterRailSpreadVel += 14;
          }
        } else if (e.state === 'burst') {
          if (e.shooterCoolingTimer > 0) {
            // 0.85s Mint-Cyan Thermal Cooling Window (CRIT opening!)
            tgtSpread = 0.62;
            tgtRailEnergy = 0;
            tgtSlit = 0.14;
            tgtHover = 8.4 + Math.sin(this.worldTime * 3.0) * 0.9;
            if (e.shooterCoolingTimer <= 0.01) {
              if (distP < detectRange + 60 && Math.abs(dyP) < 270 && this.hasLineOfSight(piv.x, piv.y, p.x, p.y)) {
                if (Math.abs(dxP) > 14) e.facing = dxP >= 0 ? 1 : -1;
                e.state = 'lock';
                e.timer = 0.65;
                e.shooterRailSpreadVel += 12;
                if (distP < 680) this.audio?.shooterLock();
              } else {
                e.state = 'idle';
              }
            }
          } else {
            trackPlayer = true;
            tgtSpread = 1.0;
            tgtRailEnergy = 1.0;
            tgtSlit = 0.95;
            tgtHover = 7.0;
            e.shooterBurstTimer -= edt;
            if (e.shooterBurstTimer <= 0) {
              const railIdx = (e.shooterBurstStep % 3) as 0 | 1 | 2;
              const m = getShooterRailMuzzle(
                e.x,
                e.floorY,
                e.shooterHoverY,
                e.facing,
                e.shooterAimPitch,
                e.shooterBodyPitch,
                e.shooterRailSpread,
                e.shooterRailRecoil,
                railIdx
              );
              const boltSpeed = 415;
              e.shooterBolts.push({
                x: m.x,
                y: m.y,
                vx: Math.cos(m.ang) * boltSpeed,
                vy: Math.sin(m.ang) * boltSpeed,
                ang: m.ang,
                life: 1.5,
                trail: [{ x: m.x, y: m.y }],
              });
              // Independent damped spring kickback on the fired rail + body counter-recoil
              e.shooterRailRecoil[railIdx] = 6.4;
              e.shooterRailRecoilVel[railIdx] = 42;
              e.shooterRailFlash[railIdx] = 1.0;
              e.shooterEyeFlare = 1.0;
              e.shooterCushionMagenta = 1.0;
              e.shooterBodyPitchVel -= 2.4;
              e.shooterHoverVel -= 18;
              e.shooterRings.push({
                x: m.x,
                y: m.y,
                ang: m.ang,
                r: 2.2,
                maxR: 13.5,
                alpha: 0.95,
              });
              this.spawnParticles(e.x - e.facing * 4, e.floorY - 1.5, 3, '#f0abfc', 85, 0.24, 1.8, 95);
              if (distP < 720) this.audio?.shooterShot(railIdx);

              e.shooterBurstStep++;
              if (e.shooterBurstStep >= 3) {
                e.shooterCoolingTimer = 0.85;
                e.shooterBurstStep = 0;
                e.shooterBurstTimer = 0.42;
                if (distP < 720) this.audio?.shooterCool();
              } else {
                e.shooterBurstTimer = 0.14; // Exact 140ms stagger Top -> Mid -> Bot
              }
            }
          }
        } else if (e.state === 'hit') {
          e.timer -= edt;
          const decay = Math.exp(-Math.max(0, 0.52 - e.timer) * 3.0);
          tgtSpread = 1.15 * decay;
          tgtHover = 9.0;
          if (e.timer <= 0) {
            e.state = distP < detectRange ? 'lock' : 'idle';
            e.timer = 0.65;
            e.shooterBurstStep = 0;
          }
        }

        // Floor patrol with wall + ledge bounds check
        e.vx += (desiredVx - e.vx) * Math.min(1, edt * 8);
        if (Math.abs(e.vx) > 1.5) {
          const nextX = e.x + e.vx * edt;
          const dirMove = Math.sign(e.vx);
          const aheadCol = Math.floor((nextX + dirMove * 24) / TILE_SIZE);
          const bodyRow = Math.floor((e.floorY - 22) / TILE_SIZE);
          const floorRow = Math.floor((e.floorY + 6) / TILE_SIZE);
          const wallAhead = this.isTileSolid(aheadCol, bodyRow, false);
          const floorBelow = this.isTileSolid(aheadCol, floorRow, true);
          if (wallAhead || !floorBelow) {
            e.facing = e.facing === 1 ? -1 : 1;
            e.vx = 0;
          } else {
            e.x = nextX;
            if (Math.abs(e.vx) > 28) {
              e.shooterFloorSparkCd -= edt;
              if (e.shooterFloorSparkCd <= 0) {
                e.shooterFloorSparkCd = 0.16;
                this.spawnParticles(e.x - e.facing * 5, e.floorY - 1.2, 1, '#38f6d2', 52, 0.22, 1.6, 95);
              }
            }
          }
        }

        // Smooth elevation pitch aiming (±28°)
        if (trackPlayer) {
          const fwd = dxP * e.facing;
          if (fwd > -18) {
            e.shooterAimPitchTarget = clamp(Math.atan2(dyP, Math.max(24, fwd)), -maxRad, maxRad);
          }
        } else if (e.state === 'idle') {
          e.shooterAimPitchTarget = e.shooterIdleGoalY;
        }
        e.shooterAimPitch += (e.shooterAimPitchTarget - e.shooterAimPitch) * Math.min(1, edt * 11);

        // Damped springs for hover, counter-recoil, cowl split & all 3 rails
        e.shooterHoverVel += ((tgtHover - e.shooterHoverY) * 160 - e.shooterHoverVel * 13) * edt;
        e.shooterHoverY = clamp(e.shooterHoverY + e.shooterHoverVel * edt, 2.0, 16.0);

        e.shooterBodyPitchVel += ((tgtBodyPitch - e.shooterBodyPitch) * 135 - e.shooterBodyPitchVel * 11.5) * edt;
        e.shooterBodyPitch = clamp(e.shooterBodyPitch + e.shooterBodyPitchVel * edt, -0.26, 0.24);

        e.shooterShellSplitVel += ((0 - e.shooterShellSplit) * 185 - e.shooterShellSplitVel * 11.5) * edt;
        e.shooterShellSplit = clamp(e.shooterShellSplit + e.shooterShellSplitVel * edt, 0, 9.0);

        e.shooterRailSpreadVel += ((tgtSpread - e.shooterRailSpread) * 165 - e.shooterRailSpreadVel * 12) * edt;
        e.shooterRailSpread = clamp(e.shooterRailSpread + e.shooterRailSpreadVel * edt, -0.1, 1.8);

        for (let ri = 0; ri < 3; ri++) {
          e.shooterRailRecoilVel[ri] += ((0 - e.shooterRailRecoil[ri]) * 210 - e.shooterRailRecoilVel[ri] * 13) * edt;
          e.shooterRailRecoil[ri] = clamp(e.shooterRailRecoil[ri] + e.shooterRailRecoilVel[ri] * edt, -2.5, 13.5);
        }

        e.shooterRailEnergy += (tgtRailEnergy - e.shooterRailEnergy) * Math.min(1, edt * 13);
        e.shooterSlitNarrow += (tgtSlit - e.shooterSlitNarrow) * Math.min(1, edt * 13);

        // Gaze tracking & natural blink in idle
        e.shooterGazeX += (0.55 - e.shooterGazeX) * Math.min(1, edt * 12);
        const tgtGazeY = clamp(e.shooterAimPitch / maxRad, -0.9, 0.9);
        e.shooterGazeY += (tgtGazeY - e.shooterGazeY) * Math.min(1, edt * 12);

        if (e.state === 'idle') {
          if (e.shooterBlinkTimer > 0) e.shooterBlinkTimer = Math.max(0, e.shooterBlinkTimer - edt);
          else {
            e.shooterNextBlink -= edt;
            if (e.shooterNextBlink <= 0) {
              e.shooterBlinkTimer = 0.12;
              e.shooterNextBlink = 2.6 + Math.random() * 3.0;
            }
          }
        } else {
          e.shooterBlinkTimer = 0;
        }

        // Sync world Y to hovering cowl pivot
        e.y = e.floorY - e.shooterHoverY - 22;

        // Compute raycast-clipped targeting laser sight during lock & active burst
        if (e.state === 'lock' || (e.state === 'burst' && e.shooterCoolingTimer <= 0)) {
          const m = getShooterRailMuzzle(
            e.x,
            e.floorY,
            e.shooterHoverY,
            e.facing,
            e.shooterAimPitch,
            e.shooterBodyPitch,
            e.shooterRailSpread,
            e.shooterRailRecoil,
            1
          );
          const solidHit = this.raycastSolid(m.x, m.y, m.ang, 460);
          let endX = solidHit.x;
          let endY = solidHit.y;
          // Also clip laser cleanly against player AABB if closer than wall
          const cos = Math.cos(m.ang);
          const sin = Math.sin(m.ang);
          const bestSolidT = Math.hypot(endX - m.x, endY - m.y);
          const tx1 = (p.x - 14 - m.x) / (Math.abs(cos) > 1e-5 ? cos : 1e-5);
          const tx2 = (p.x + 14 - m.x) / (Math.abs(cos) > 1e-5 ? cos : 1e-5);
          const ty1 = (p.y - 20 - m.y) / (Math.abs(sin) > 1e-5 ? sin : 1e-5);
          const ty2 = (p.y + 20 - m.y) / (Math.abs(sin) > 1e-5 ? sin : 1e-5);
          const tMin = Math.max(Math.min(tx1, tx2), Math.min(ty1, ty2));
          const tMax = Math.min(Math.max(tx1, tx2), Math.max(ty1, ty2));
          if (tMax >= 0 && tMin <= tMax && tMin > 0 && tMin < bestSolidT) {
            endX = m.x + cos * tMin;
            endY = m.y + sin * tMin;
          }
          e.shooterLaserStart = { x: m.x, y: m.y };
          e.shooterLaserEnd = { x: endX, y: endY };
        } else {
          e.shooterLaserStart = null;
          e.shooterLaserEnd = null;
        }

        // Update Plasma Bolts (solid wall/floor/ceiling splash + player hit check)
        for (let bi = e.shooterBolts.length - 1; bi >= 0; bi--) {
          const b = e.shooterBolts[bi];
          b.x += b.vx * edt;
          b.y += b.vy * edt;
          b.trail.unshift({ x: b.x, y: b.y });
          if (b.trail.length > 10) b.trail.pop();
          b.life -= edt;

          const bc = Math.floor(b.x / TILE_SIZE);
          const br = Math.floor(b.y / TILE_SIZE);
          const dynBoltHit = this.checkDynamicOrThinPointHit(b.x, b.y, 4);
          if (this.isTileSolid(bc, br, false) || dynBoltHit.hit) {
            this.spawnParticles(b.x, b.y, 7, dynBoltHit.hit ? (dynBoltHit.color ?? '#38f9d7') : '#f0abfc', 135, 0.28, 2.2, 220);
            this.spawnParticles(b.x, b.y, 4, '#38f6d2', 95, 0.24, 1.8, 180);
            if (dynBoltHit.hit) this.emitBlockSparks(b.x, b.y, dynBoltHit.color);
            e.shooterBolts.splice(bi, 1);
            continue;
          }
          // Piloted or Deployed Shield SH-05 intercepts & reflects Shooter R-08 Tri-Rail Bolts!
          let blockedByShield = false;
          for (const s of this.enemies) {
            if (!s.alive || s.kind !== 'shield') continue;
            if (s.id !== this.hackedEnemyId && s.shieldBulwarkTimer <= 0) continue;
            if (Math.hypot(b.x - (s.x + s.facing * 14), b.y - s.y) < 38) {
              if (s.shieldBulwarkTimer > 0 || s.shieldParryTimer > 0) {
                this.reflectProjectileFromShield(s, b.x, b.y, b.vx, b.vy);
              } else {
                s.blockFlash = 0.28;
                s.blockRipple = 1.0;
                this.audio?.armoredParry();
                this.spawnParticles(b.x, b.y, 10, '#38f9d7', 160, 0.25, 2.8, 0);
              }
              e.shooterBolts.splice(bi, 1);
              blockedByShield = true;
              break;
            }
          }
          if (blockedByShield) continue;
          // Player collision (dodgeable by jump, dash, or gravity flip)
          if (Math.abs(b.x - p.x) < 16 && Math.abs(b.y - p.y) < 21) {
            this.spawnParticles(b.x, b.y, 10, '#f0abfc', 165, 0.3, 2.6, 120);
            e.shooterBolts.splice(bi, 1);
            if (p.dashTimer <= 0) {
              this.damagePlayer(false);
            }
            continue;
          }
          if (b.life <= 0) e.shooterBolts.splice(bi, 1);
        }

        // Update Muzzle Shockwave Rings
        for (let ri = e.shooterRings.length - 1; ri >= 0; ri--) {
          const mr = e.shooterRings[ri];
          mr.r += (mr.maxR - mr.r) * Math.min(1, edt * 15);
          mr.alpha -= edt * 5.2;
          if (mr.alpha <= 0.01) e.shooterRings.splice(ri, 1);
        }

        // Update Cooling Mist Wisps
        for (let mi = e.shooterMist.length - 1; mi >= 0; mi--) {
          const ms = e.shooterMist[mi];
          ms.x += ms.vx * edt;
          ms.y += ms.vy * edt;
          ms.r += ms.grow * edt;
          ms.life -= edt;
          if (ms.life <= 0) e.shooterMist.splice(mi, 1);
        }
      } else if (e.kind === 'parasite') {
        // Unit P-06: Conduit siphon limpet
        if (this.activeSwitches.size > 0 && Math.random() < 0.25) {
          this.spawnParticles(e.x - 14, e.y, 1, Math.random() < 0.5 ? '#e879f9' : '#4ef2d2', 95, 0.28, 3, 20);
        }
      } else if (e.kind === 'alarm') {
        // Unit A-10: Bi-Rotor Acoustic Beacon — detects player and dispatches ALL nearby enemies to player's exact position!
        e.rotorAngle += dt * (e.state === 'alarm' ? 14 : 7.5);
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy);

        const broadcastAlert = (showNotice: boolean) => {
          const targets: Array<{ x: number; y: number }> = [];
          for (const ally of this.enemies) {
            if (!ally.alive || ally.id === e.id || ally.kind === 'parasite') continue;
            const dAlly = Math.hypot(ally.x - e.x, ally.y - e.y);
            if (dAlly <= 960) {
              ally.alertedTimer = Math.max(ally.alertedTimer, 7.5);
              ally.alertTargetX = p.x;
              ally.alertTargetY = p.y;
              targets.push({ x: ally.x, y: ally.y });
              // Immediately rouse idle allies to converge on the player's announced coordinates!
              if (ally.kind === 'drone') {
                ally.fireCooldown = Math.min(ally.fireCooldown, 0.32);
              } else if (ally.kind === 'turret' && ally.state === 'cooldown') {
                ally.timer = Math.min(ally.timer, 0.22);
              } else if (ally.kind === 'jumper' && ally.state === 'active') {
                ally.timer = Math.min(ally.timer, 0.12);
              } else if (
                (ally.kind === 'cutter' ||
                  ally.kind === 'lens' ||
                  ally.kind === 'coil' ||
                  ally.kind === 'magnet' ||
                  ally.kind === 'horizon' ||
                  ally.kind === 'manta') &&
                (ally.state === 'active' || ally.state === 'swim')
              ) {
                ally.timer = Math.min(ally.timer, 0.12);
              } else if (ally.kind === 'tether' && ally.state === 'sweep') {
                ally.timer = Math.min(ally.timer, 0.14);
              } else if (ally.kind === 'lattice' && ally.latticePhase === 'orbit') {
                ally.timer = Math.min(ally.timer, 0.18);
              } else if (ally.kind === 'pendulum' && ally.state === 'oscillate') {
                ally.pendAttackCd = Math.min(ally.pendAttackCd, 0.22);
              } else if (ally.kind === 'glaive' && ally.state === 'ready') {
                ally.timer = Math.min(ally.timer, 0.18);
              } else if (ally.kind === 'dredge' && ally.state === 'swim') {
                ally.timer = Math.min(ally.timer, 0.22);
              }
            }
          }
          e.alarmRelayTargets = targets;
          if (showNotice && targets.length > 0) {
            this.showToast(`ALERTE A-10 ! ${targets.length} unité${targets.length > 1 ? 's' : ''} convergent sur votre position !`);
          }
        };

        if (e.state === 'active') {
          e.shellOpen += (0 - e.shellOpen) * Math.min(1, dt * 8);
          e.alarmRelayTargets = [];
          e.timer += dt;
          const wantX = e.baseX + Math.sin(e.timer * 0.95) * 110;
          const wantY = e.baseY + Math.sin(e.timer * 1.9) * 18;
          this.movePosSlide(e, wantX, wantY, 16);
          e.aimAngle = Math.PI * 0.5 + Math.sin(e.timer * 1.25) * 0.46;
          e.facing = Math.cos(e.timer * 0.95) >= 0 ? 1 : -1;

          const angToP = Math.atan2(dy, dx);
          const angDiff = Math.abs(Math.atan2(Math.sin(angToP - e.aimAngle), Math.cos(angToP - e.aimAngle)));
          if (((dist < 360 && angDiff < 0.56 && dy > -18) || dist < 135) && this.hasLineOfSight(e.x, e.y, p.x, p.y)) {
            e.state = 'lock';
            e.timer = 0.42;
            e.aimAngle = angToP;
            if (dist < 620) this.audio?.alarmPing();
          }
        } else if (e.state === 'lock') {
          e.shellOpen += (2.5 - e.shellOpen) * Math.min(1, dt * 8);
          e.aimAngle = Math.atan2(dy, dx);
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'alarm';
            e.timer = 2.15;
            e.waveTimer = 0.04;
            broadcastAlert(true);
            if (dist < 680) this.audio?.alarmWave();
          }
        } else if (e.state === 'alarm') {
          e.shellOpen += (10 - e.shellOpen) * Math.min(1, dt * 9);
          e.aimAngle = Math.atan2(dy, dx);
          e.timer -= dt;
          e.waveTimer -= dt;
          if (e.waveTimer <= 0) {
            e.waveTimer = 0.48;
            broadcastAlert(false);
            this.enemyWaves.push({
              x: e.x,
              y: e.y,
              r: 16,
              maxR: 280,
              color: '#ff2a78',
              speed: 350,
              alpha: 0.92,
              pushForce: 340,
            });
            if (dist < 680) this.audio?.alarmWave();
          }
          if (e.timer <= 0) {
            e.state = 'active';
            e.timer = 0;
            e.alarmRelayTargets = [];
          }
        }
      } else if (e.kind === 'magnet') {
        // Unit M-11: Dipole Magnet — Balanced 440px Pull -> Repulse Blast -> Generous 1.25s Cyan Counter Window
        e.rotorAngle += dt * (e.state === 'attract' ? 8.0 : e.state === 'repulse' ? 1.5 : 2.6);
        e.ringAngle2 -= dt * (e.state === 'attract' ? 6.4 : 2.0);
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy);
        const detectRange = isAlerted ? 540 : 440;

        if (e.state === 'active') {
          e.shellOpen += (0 - e.shellOpen) * Math.min(1, dt * 7);
          if (isAlerted) {
            const tx = e.alertTargetX;
            const ty = Math.max(TILE_SIZE * 1.8, e.alertTargetY - 46);
            const tdx = tx - e.x;
            const tdy = ty - e.y;
            const td = Math.hypot(tdx, tdy);
            if (td > 40) {
              const nx = e.x + (tdx / td) * Math.min(td, 130 * dt);
              const ny = e.y + (tdy / td) * Math.min(td, 130 * dt);
              this.movePosSlide(e, nx, ny, 16);
            }
          } else {
            const [mx, my] = this.moveTowards2D(
              e.x,
              e.y,
              e.x,
              e.baseY + Math.sin(this.worldTime * 2.4 + e.baseX * 0.01) * 12,
              5,
              150,
              dt
            );
            this.movePosSlide(e, mx, my, 16);
          }
          e.timer -= dt;
          if (e.timer <= 0 && dist < detectRange && (isAlerted || this.hasLineOfSight(e.x, e.y, p.x, p.y))) {
            e.state = 'attract';
            e.timer = 1.75;
            if (dist < 680) this.audio?.magnetPull();
          }
        } else if (e.state === 'attract') {
          e.shellOpen += (-5 - e.shellOpen) * Math.min(1, dt * 10);
          e.timer -= dt;
          // Emit inward magnetic spark stream toward dipole core (only with LOS!)
          const hasLosMag = this.hasLineOfSight(e.x, e.y, p.x, p.y);
          if (dist < 440 && hasLosMag && Math.random() < 0.55) {
            this.spawnParticles(p.x, p.y, 1, '#ff2a85', 145, 0.25, 3.0, 0);
          }
          // Pull nearby undocked crates smoothly toward M-11
          for (const cr of this.crates) {
            if (cr.dockedPlateId) continue;
            const cdx = cr.x - e.x;
            const cdy = cr.y - e.y;
            const cd = Math.hypot(cdx, cdy);
            if (cd > 36 && cd < 420 && this.hasLineOfSight(e.x, e.y, cr.x, cr.y)) {
              const cRatio = clamp(1 - cd / 440, 0.3, 1);
              cr.vx -= (cdx / cd) * 1050 * cRatio * dt;
              cr.vy -= (cdy / cd) * (cr.floating ? 920 : 720) * cRatio * dt;
            }
          }
          if (e.timer <= 0) {
            if (dist < 480 && (isAlerted || hasLosMag)) {
              e.state = 'repulse';
              e.timer = 1.25; // Fair cyan counter-Dash window!
              // Moderate radial magnetic repulse blast pushes player back without excessive knockback
              if (dist < 290 && hasLosMag && p.dashTimer <= 0 && p.slingshotTimer <= 0) {
                const dSafe = Math.max(1, dist);
                const blast = clamp(1.12 - dist / 340, 0.48, 1.0);
                p.vx = (dx / dSafe) * 490 * blast;
                p.vy = (dy / dSafe) * 280 * blast - 210 * p.gravDir;
                p.grounded = false;
                this.trauma = Math.min(1, this.trauma + 0.32);
              }
              for (const cr of this.crates) {
                if (cr.dockedPlateId) continue;
                const cdx = cr.x - e.x;
                const cdy = cr.y - e.y;
                const cd = Math.hypot(cdx, cdy);
                if (cd > 1 && cd < 300) {
                  cr.vx += (cdx / cd) * 440;
                  cr.vy += (cdy / cd) * 240 - 150;
                }
              }
              this.enemyWaves.push({
                x: e.x,
                y: e.y,
                r: 18,
                maxR: 260,
                color: '#38f9d7',
                speed: 440,
                alpha: 0.92,
                pushForce: 460,
              });
              this.spawnParticles(e.x, e.y, 20, '#38f9d7', 230, 0.42, 3.4, 0);
              if (dist < 680) this.audio?.magnetRepulse();
            } else {
              // Player stayed outside engagement range -> reset armored cleanly
              e.state = 'active';
              e.timer = 1.55;
            }
          }
        } else if (e.state === 'repulse') {
          // Depolarized open cyan dipole core! Counter-Dash punish window!
          e.shellOpen += (12 - e.shellOpen) * Math.min(1, dt * 13);
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'active';
            e.timer = 1.75;
          }
        }
      } else if (e.kind === 'manta') {
        // Unit H-12: Basin Hunter — Swim -> Lock (dashed parabola) -> Breach -> Cooling (open cyan core!)
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const frozenWater = this.isWaterFrozen();

        if (e.state === 'swim') {
          e.wingSpread += (0 - e.wingSpread) * Math.min(1, dt * 8);
          e.breachTarget = null;
          e.timer = Math.max(0, e.timer - dt);
          if (!frozenWater) {
            e.x += e.vx * dt;
            if (e.x <= e.homeMinX) {
              e.x = e.homeMinX;
              e.vx = Math.abs(e.vx) || 105;
            } else if (e.x >= e.homeMaxX) {
              e.x = e.homeMaxX;
              e.vx = -(Math.abs(e.vx) || 105);
            }
            e.facing = e.vx >= 0 ? 1 : -1;
            e.y = e.baseY + Math.sin(this.worldTime * 3.4) * 5;
            if (e.timer <= 0 && Math.abs(dx) < 240 && dy < 45 && dy > -260 && this.hasLineOfSight(e.x, e.waterSurfaceY - 20, p.x, p.y)) {
              e.state = 'lock';
              e.timer = 0.55;
              const targetX = clamp(p.x, e.homeMinX - 80, e.homeMaxX + 80);
              const targetY = Math.min(e.waterSurfaceY - 90, p.y - 24);
              e.breachTarget = { startX: e.x, startY: e.y, x: targetX, y: targetY };
              e.facing = targetX >= e.x ? 1 : -1;
              this.audio?.blinkerPing();
            }
          }
        } else if (e.state === 'lock') {
          e.wingSpread += (-4 - e.wingSpread) * Math.min(1, dt * 10);
          e.y = e.baseY + 8;
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'breach';
            const tx = e.breachTarget ? e.breachTarget.x : p.x;
            e.vx = clamp((tx - e.x) * 1.45, -240, 240);
            e.vy = -590;
            e.facing = e.vx >= 0 ? 1 : -1;
            this.spawnParticles(e.x, e.waterSurfaceY, 14, '#7ff0ff', 190, 0.42, 3.4, 260);
            this.addShockwave(e.x, e.waterSurfaceY, 72, '#38f9d7', 340);
            if (Math.abs(dx) < 620) this.audio?.mantaBreach();
          }
        } else if (e.state === 'breach') {
          e.wingSpread += (2 - e.wingSpread) * Math.min(1, dt * 8);
          e.breachTarget = null;
          e.vy = clamp(e.vy + 1180 * dt, -680, 680);
          const nextX = e.x + e.vx * dt;
          const wallC = Math.floor((nextX + Math.sign(e.vx) * 20) / TILE_SIZE);
          const curR = Math.floor(e.y / TILE_SIZE);
          if (!this.isTileSolid(wallC, curR, false)) e.x = nextX;
          else e.vx *= -0.4;
          e.y += e.vy * dt;
          if (e.vy > 0 && e.y >= e.baseY) {
            e.y = e.baseY;
            e.vx = 0;
            e.vy = 0;
            e.state = 'cooling';
            e.timer = 1.3;
            this.spawnParticles(e.x, e.waterSurfaceY, 12, '#38f9d7', 160, 0.36, 3.2, 220);
          }
        } else if (e.state === 'cooling') {
          e.wingSpread += (11 - e.wingSpread) * Math.min(1, dt * 10);
          // Buoyant cooling posture right at the water meniscus so players can Dash-strike cleanly above water
          e.y = e.waterSurfaceY - 14 + Math.sin(this.worldTime * 4) * 2.5;
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'swim';
            e.vx = e.facing * 105;
            e.timer = 1.25;
          }
        }

        // Update 10-point trailing fluid ribbon spine
        if (e.spine.length === 10) {
          e.spine[0].x = e.x;
          e.spine[0].y = e.y;
          const segLen = 5.2;
          for (let i = 1; i < 10; i++) {
            const prev = e.spine[i - 1];
            const curr = e.spine[i];
            const sdx = curr.x - prev.x;
            const sdy = curr.y - prev.y;
            const d = Math.hypot(sdx, sdy) || 0.001;
            curr.x = prev.x + (sdx / d) * segLen;
            curr.y = prev.y + (sdy / d) * segLen + (e.state === 'swim' ? Math.sin(this.worldTime * 9 - i * 0.65) * 0.45 : 0);
          }
        }
      } else if (e.kind === 'cutter') {
        // Unit C-13: Surface Reaper — Aggressive Patrol -> Fast Arm -> High-Speed Slash (780 px/s!) -> Overheat (Cyan Vulnerable!)
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy);
        const detectRange = isAlerted ? 620 : 490;
        const patrolSpd = isAlerted ? 215 : 165;
        e.bladeAngle += dt * e.bladeSpeed;

        if (e.state === 'active') {
          e.bladeSpeed += (6.4 - e.bladeSpeed) * Math.min(1, dt * 7);
          e.bladeSpread += (0 - e.bladeSpread) * Math.min(1, dt * 8);
          e.shellOpen += (0 - e.shellOpen) * Math.min(1, dt * 8);
          e.slashTarget = null;
          if (e.ribbon.length > 0) e.ribbon.pop();

          if (e.x < e.homeMinX) {
            e.vx = Math.min(patrolSpd, 160);
          } else if (e.x > e.homeMaxX) {
            e.vx = -Math.min(patrolSpd, 160);
          } else if (isAlerted && Math.abs(e.alertTargetX - e.x) > 20) {
            e.vx = (e.alertTargetX >= e.x ? 1 : -1) * 215;
          } else {
            e.vx = (e.vx >= 0 ? 1 : -1) * patrolSpd;
          }
          e.x += e.vx * dt;
          if (!isAlerted) {
            if (e.x <= e.homeMinX && e.vx < 0 && e.x >= e.homeMinX - 8) {
              e.x = e.homeMinX;
              e.vx = patrolSpd;
            } else if (e.x >= e.homeMaxX && e.vx > 0 && e.x <= e.homeMaxX + 8) {
              e.x = e.homeMaxX;
              e.vx = -patrolSpd;
            }
          }
          e.facing = e.vx >= 0 ? 1 : -1;
          e.timer = Math.max(0, e.timer - dt);
          const [, gy] = this.moveTowards2D(e.x, e.y, e.x, e.baseY, 4.2, 160, dt);
          e.y = gy;

          if (e.timer <= 0 && e.returnGraceTimer <= 0 && dist < detectRange && (isAlerted || this.hasLineOfSight(e.x, e.y, p.x, p.y))) {
            e.state = 'arm';
            e.timer = 0.36;
            e.facing = dx >= 0 ? 1 : -1;
            const aimAng = Math.atan2(dy, dx);
            const ray = this.raycastSolid(e.x, e.y, Math.abs(dy) < 56 ? (dx >= 0 ? 0 : Math.PI) : aimAng, 390);
            const tx = clamp(ray.x, Math.min(e.homeMinX, TILE_SIZE + 26), Math.max(e.homeMaxX, (this.level.cols - 1) * TILE_SIZE - 26));
            const ty = clamp(ray.y, TILE_SIZE + 26, (this.level.rows - 1) * TILE_SIZE - 26);
            e.slashTarget = { x: tx, y: ty, surf: e.surface };
            if (dist < 680) this.audio?.cutterArm();
          }
        } else if (e.state === 'arm') {
          e.bladeSpeed += (30 - e.bladeSpeed) * Math.min(1, dt * 12);
          e.bladeSpread += (-2.5 - e.bladeSpread) * Math.min(1, dt * 10);
          e.shellOpen += (0 - e.shellOpen) * Math.min(1, dt * 8);
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'slash';
            e.timer = 0.44;
            e.ribbon = [{ x: e.x, y: e.y }];
            const tgt = e.slashTarget ?? { x: e.x + e.facing * 260, y: e.y, surf: e.surface };
            const sdx = tgt.x - e.x;
            const sdy = tgt.y - e.y;
            const sLen = Math.hypot(sdx, sdy) || 1;
            e.vx = (sdx / sLen) * 780;
            e.vy = (sdy / sLen) * 780;
            if (dist < 680) this.audio?.cutterSlash();
          }
        } else if (e.state === 'slash') {
          e.bladeSpeed = 34;
          e.bladeSpread += (-2 - e.bladeSpread) * Math.min(1, dt * 10);
          const nextX = e.x + e.vx * dt;
          const nextY = e.y + e.vy * dt;
          let hitStop = false;
          if (this.isCircleFree(nextX, nextY, 13)) {
            e.x = nextX;
            e.y = nextY;
          } else {
            hitStop = true;
          }
          e.ribbon.unshift({ x: e.x, y: e.y });
          if (e.ribbon.length > 16) e.ribbon.pop();

          e.timer -= dt;
          const tgt = e.slashTarget;
          const reached = tgt ? Math.hypot(tgt.x - e.x, tgt.y - e.y) < 22 : false;
          if (hitStop || reached || e.timer <= 0) {
            e.state = 'overheat';
            e.timer = 1.15;
            e.vx = 0;
            e.vy = 0;
            e.slashTarget = null;
            this.addShockwave(e.x, e.y, 76, '#38f9d7', 340);
            this.spawnParticles(e.x, e.y, 12, '#38f9d7', 160, 0.35, 3, 20);
          }
        } else if (e.state === 'overheat') {
          e.bladeSpeed += (2.2 - e.bladeSpeed) * Math.min(1, dt * 8);
          e.bladeSpread += (11 - e.bladeSpread) * Math.min(1, dt * 9);
          e.shellOpen += (8 - e.shellOpen) * Math.min(1, dt * 9);
          if (e.ribbon.length > 0) e.ribbon.pop();
          // Smoothly capped glide back to surface height while venting cyan cooling core
          const [, gy] = this.moveTowards2D(e.x, e.y, e.x, e.baseY, 3.8, 155, dt);
          e.y = gy;
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'active';
            e.returnGraceTimer = 0.5;
            e.vx = (e.baseX >= e.x ? 1 : -1) * Math.min(patrolSpd, 160);
            e.timer = 0.85;
          }
        }
      } else if (e.kind === 'lens') {
        // Unit L-14: Refracting Prism — Idle Orbit -> Align (0.40s track + 0.28s HARD LOCK!) -> Fire (Fast 480px 0.72 rad/s sweep) -> Overheat
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy);
        e.rotorAngle += dt * 1.45;
        this.movePosSlide(e, e.x, e.baseY + Math.sin(this.worldTime * 2.2 + e.baseX * 0.01) * 8, 16);

        const buildBeam = (baseExitAng: number, sweepOffset: number) => {
          if (e.mirrors.length < 2) return;
          const m0 = e.mirrors[0];
          const m1 = e.mirrors[1];
          const exitAng = baseExitAng + sweepOffset;
          const endRaw = this.raycastSolid(m1.x, m1.y, exitAng, 480);
          const endPt = this.clipRayAgainstShieldBulwarks(m1.x, m1.y, endRaw.x, endRaw.y);
          e.beamSegments = [
            { x1: e.x, y1: e.y, x2: m0.x, y2: m0.y },
            { x1: m0.x, y1: m0.y, x2: m1.x, y2: m1.y },
            { x1: m1.x, y1: m1.y, x2: endPt.x, y2: endPt.y },
          ];
          // Orient mirror normals to bisect incoming/outgoing rays
          const in0 = Math.atan2(e.y - m0.y, e.x - m0.x);
          const out0 = Math.atan2(m1.y - m0.y, m1.x - m0.x);
          m0.rot = (in0 + out0) * 0.5 + Math.PI * 0.5;
          const in1 = Math.atan2(m0.y - m1.y, m0.x - m1.x);
          m1.rot = (in1 + exitAng) * 0.5 + Math.PI * 0.5;
        };

        if (e.state === 'active') {
          e.shellOpen += (0 - e.shellOpen) * Math.min(1, dt * 8);
          e.beamSegments = [];
          e.aimLocked = false;
          if (isAlerted) {
            const tx = e.alertTargetX;
            const ty = Math.max(TILE_SIZE * 1.8, e.alertTargetY - 78);
            const tdx = tx - e.x;
            const tdy = ty - e.y;
            const td = Math.hypot(tdx, tdy);
            if (td > 65) {
              const nx = e.x + (tdx / td) * Math.min(td, 155 * dt);
              const ny = e.y + (tdy / td) * Math.min(td, 155 * dt);
              const prevY = e.y;
              this.movePosSlide(e, nx, ny, 16);
              if (e.y !== prevY) e.baseY = e.y;
            }
          }
          for (let i = 0; i < e.mirrors.length; i++) {
            const a = e.rotorAngle + i * Math.PI;
            const rawTx = e.x + Math.cos(a) * 66;
            const rawTy = e.y + Math.sin(a) * 44;
            const mRay = this.raycastSolid(e.x, e.y, Math.atan2(rawTy - e.y, rawTx - e.x), Math.hypot(rawTx - e.x, rawTy - e.y));
            e.mirrors[i].x += (mRay.x - e.mirrors[i].x) * Math.min(1, dt * 7);
            e.mirrors[i].y += (mRay.y - e.mirrors[i].y) * Math.min(1, dt * 7);
            e.mirrors[i].rot = a + Math.PI * 0.5;
            e.mirrors[i].locked = false;
          }
          e.timer -= dt;
          if (e.timer <= 0 && dist < (isAlerted ? 580 : 440) && (isAlerted || this.hasLineOfSight(e.x, e.y, p.x, p.y))) {
            e.state = 'align';
            e.timer = 0.68; // Snappy 0.40s mirror alignment -> 0.28s HARD LOCK before firing!
            e.aimLocked = false;
            e.patternIndex = (e.patternIndex + 1) % 2;
            const dir = dx >= 0 ? 1 : -1;
            const sign = e.patternIndex === 0 ? 1 : -1;
            const r0 = this.raycastSolid(e.x, e.y, Math.atan2(sign * -76, dir * 88), 115);
            const r1 = this.raycastSolid(e.x, e.y, Math.atan2(sign * 68, dir * 104), 135);
            if (e.mirrors.length >= 2) {
              e.mirrors[0].tx = r0.x;
              e.mirrors[0].ty = r0.y;
              e.mirrors[1].tx = r1.x;
              e.mirrors[1].ty = r1.y;
              e.strikeAngle = Math.atan2(p.y - r1.y, p.x - r1.x) - 0.22;
            }
            if (dist < 650) this.audio?.lensAlign();
          }
        } else if (e.state === 'align') {
          e.shellOpen += (2 - e.shellOpen) * Math.min(1, dt * 8);
          for (const m of e.mirrors) {
            const [mx, my] = this.moveTowards2D(m.x, m.y, m.tx, m.ty, 13, 380, dt);
            m.x = mx;
            m.y = my;
            m.locked = true;
          }
          // Track player close offset during first 0.40s, then HARD LOCK exit angle for final 0.28s!
          if (e.timer > 0.28) {
            if (e.mirrors.length >= 2) {
              const m1 = e.mirrors[1];
              e.strikeAngle = Math.atan2(p.y - m1.y, p.x - m1.x) - 0.22;
            }
          } else if (!e.aimLocked) {
            e.aimLocked = true;
            if (dist < 650) this.audio?.blinkerPing();
          }
          buildBeam(e.strikeAngle, 0);
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'fire';
            e.timer = 0.96;
            e.aimAngle = 0; // Starts right on the locked preview line & sweeps rapidly across player's axis!
            if (dist < 650) this.audio?.lensFire();
          }
        } else if (e.state === 'fire') {
          e.shellOpen += (4 - e.shellOpen) * Math.min(1, dt * 8);
          e.aimAngle += dt * 0.72;
          buildBeam(e.strikeAngle, e.aimAngle);
          // Point-to-segment lethal check against non-dashing player
          if (p.dashTimer <= 0 && p.invuln <= 0) {
            for (const seg of e.beamSegments) {
              if (this.distPointToSegment(p.x, p.y, seg.x1, seg.y1, seg.x2, seg.y2) < 16) {
                this.damagePlayer(false);
                break;
              }
            }
          }
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'overheat';
            e.timer = 1.12;
            e.aimLocked = false;
            e.beamSegments = [];
            for (const m of e.mirrors) m.locked = false;
            this.addShockwave(e.x, e.y, 82, '#38f9d7', 350);
          }
        } else if (e.state === 'overheat') {
          e.shellOpen += (11 - e.shellOpen) * Math.min(1, dt * 9);
          for (let i = 0; i < e.mirrors.length; i++) {
            const a = e.rotorAngle * 0.5 + i * Math.PI;
            e.mirrors[i].x += (e.x + Math.cos(a) * 86 - e.mirrors[i].x) * Math.min(1, dt * 5);
            e.mirrors[i].y += (e.y + Math.sin(a) * 58 - e.mirrors[i].y) * Math.min(1, dt * 5);
          }
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'active';
            e.timer = 1.15;
          }
        }
      } else if (e.kind === 'coil') {
        // Unit W-15: Serpentine Harpoon — 2x Detection (700px) · 0.40s Track + 0.36s HARD LOCK · 1160px/s Wall-Only Strike!
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy);
        const worldW = this.level.cols * TILE_SIZE;
        const worldH = this.level.rows * TILE_SIZE;

        if (e.coilSegs.length !== 5) {
          e.coilSegs = [];
          for (let i = 0; i < 5; i++) e.coilSegs.push({ x: e.x - i * 21, y: e.y, ang: 0 });
        }

        const solveChain = (spacing: number, whipAmp = 0) => {
          e.coilSegs[0].x = e.x;
          e.coilSegs[0].y = e.y;
          for (let i = 1; i < e.coilSegs.length; i++) {
            const prev = e.coilSegs[i - 1];
            const curr = e.coilSegs[i];
            const sdx = curr.x - prev.x;
            const sdy = curr.y - prev.y;
            const d = Math.hypot(sdx, sdy) || 0.001;
            let nx = prev.x + (sdx / d) * spacing;
            let ny = prev.y + (sdy / d) * spacing;
            if (whipAmp > 0) {
              const perpX = -sdy / d;
              const perpY = sdx / d;
              const w = Math.sin(this.worldTime * 14 - i * 1.15) * whipAmp * i;
              nx += perpX * w;
              ny += perpY * w;
            }
            curr.x = nx;
            curr.y = ny;
            curr.ang = Math.atan2(prev.y - curr.y, prev.x - curr.x);
          }
        };

        if (e.state === 'active') {
          e.strikeTarget = null;
          e.aimLocked = false;
          if (e.ribbon.length > 0) e.ribbon.pop();
          const tMove = this.worldTime * 2.5 + e.baseX * 0.01;
          const targetX = isAlerted ? e.alertTargetX : e.baseX + Math.sin(tMove) * 140;
          const targetY = isAlerted ? e.alertTargetY : e.baseY + Math.sin(tMove * 2.1) * 40;
          const returnCap = e.returnGraceTimer > 0 ? 170 : isAlerted ? 220 : 185;
          const [nextX, nextY] = this.moveTowards2D(e.x, e.y, targetX, targetY, 3.8, returnCap, dt);
          const prevX = e.x;
          const prevY = e.y;
          if (this.movePosSlide(e, nextX, nextY, 14)) {
            if (Math.hypot(e.x - prevX, e.y - prevY) > 0.1) {
              e.coilSegs[0].ang = Math.atan2(e.y - prevY, e.x - prevX);
            }
          }
          solveChain(21, 0.32);

          e.timer -= dt;
          if (e.timer <= 0 && e.returnGraceTimer <= 0 && dist < (isAlerted ? 860 : 700) && (isAlerted || this.hasLineOfSight(e.x, e.y, p.x, p.y))) {
            e.state = 'coil';
            e.timer = 0.76; // 0.40s aim tracking -> 0.36s HARD LOCK before 1160px/s harpoon launch!
            e.aimLocked = false;
            e.strikeAngle = Math.atan2(dy, dx);
            const ray = this.raycastSolid(e.x, e.y, e.strikeAngle, 1400);
            e.strikeTarget = { x: ray.x, y: ray.y };
            e.coilSegs[0].ang = e.strikeAngle;
            if (dist < 820) this.audio?.coilTension();
          }
        } else if (e.state === 'coil') {
          // Track player only while timer > 0.36; freeze strikeAngle & strikeTarget for final 0.36s!
          if (e.timer > 0.36) {
            e.strikeAngle = Math.atan2(dy, dx);
            const ray = this.raycastSolid(e.x, e.y, e.strikeAngle, 1400);
            e.strikeTarget = { x: ray.x, y: ray.y };
          } else if (!e.aimLocked) {
            e.aimLocked = true;
            if (dist < 820) this.audio?.blinkerPing();
          }
          e.coilSegs[0].ang = e.strikeAngle;
          // Compress body into a taut S-spring behind prow (vibrates rapidly when hard-locked!)
          const bx = -Math.cos(e.strikeAngle);
          const by = -Math.sin(e.strikeAngle);
          const px = -by;
          const py = bx;
          const springFreq = e.aimLocked ? 34 : 18;
          const springAmp = e.aimLocked ? 7.5 : 12;
          for (let i = 1; i < 5; i++) {
            const sOff = Math.sin(i * 1.7 + this.worldTime * springFreq) * springAmp;
            const tx = e.x + bx * (i * 13) + px * sOff;
            const ty = e.y + by * (i * 13) + py * sOff;
            const [sx, sy] = this.moveTowards2D(e.coilSegs[i].x, e.coilSegs[i].y, tx, ty, 12, 360, dt);
            e.coilSegs[i].x = sx;
            e.coilSegs[i].y = sy;
            e.coilSegs[i].ang = Math.atan2(e.coilSegs[i - 1].y - e.coilSegs[i].y, e.coilSegs[i - 1].x - e.coilSegs[i].x);
          }
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'strike';
            e.aimLocked = false;
            e.timer = 4.0; // Safety ceiling only — strike continues until SOLID wall/floor impact!
            e.vx = Math.cos(e.strikeAngle) * 1160;
            e.vy = Math.sin(e.strikeAngle) * 1160;
            e.ribbon = [{ x: e.x, y: e.y }];
            if (dist < 820) this.audio?.coilStrike();
          }
        } else if (e.state === 'strike') {
          // Sub-step high-speed 1160px/s harpoon so it never tunnels through solid tiles or the player
          const moveDx = e.vx * dt;
          const moveDy = e.vy * dt;
          const moveLen = Math.hypot(moveDx, moveDy);
          const subSteps = Math.max(1, Math.ceil(moveLen / 10));
          let hitWall = false;
          let struckPlayerNonDash = false;
          for (let st = 0; st < subSteps; st++) {
            const nextX = e.x + moveDx / subSteps;
            const nextY = e.y + moveDy / subSteps;
            const outOfBounds =
              nextX < TILE_SIZE + 8 ||
              nextX > worldW - TILE_SIZE - 8 ||
              nextY < TILE_SIZE + 8 ||
              nextY > worldH - TILE_SIZE - 8;
            const solidAhead = !this.isCircleFree(nextX, nextY, 9);
            if (outOfBounds || solidAhead) {
              hitWall = true;
              break;
            }
            e.x = nextX;
            e.y = nextY;
            if (p.dashTimer <= 0 && Math.hypot(p.x - e.x, p.y - e.y) < 32) {
              struckPlayerNonDash = true;
              break;
            }
          }
          e.coilSegs[0].ang = e.strikeAngle;
          solveChain(21, 0);
          e.ribbon.unshift({ x: e.x, y: e.y });
          if (e.ribbon.length > 16) e.ribbon.pop();

          if (struckPlayerNonDash) {
            // Coil caught the player! Deal damage and glide back to active cleanly
            this.damagePlayer(false);
            p.vx += Math.cos(e.strikeAngle) * 320;
            p.vy = -210 * p.gravDir;
            e.state = 'active';
            e.timer = 1.05;
            e.returnGraceTimer = 0.65;
            e.vx = 0;
            e.vy = 0;
            e.strikeTarget = null;
            e.anchorPoint = null;
            this.addShockwave(e.x, e.y, 72, '#ff2a85', 360);
            this.spawnParticles(e.x, e.y, 14, '#ff2a85', 220, 0.35, 3.2, 40);
          } else if (hitWall) {
            // Dodged into a solid surface -> embed harpoon and grant cyan anchored punish window!
            e.state = 'anchored';
            e.timer = 1.45;
            e.vx = 0;
            e.vy = 0;
            e.anchorPoint = { x: e.x, y: e.y, nx: -Math.cos(e.strikeAngle), ny: -Math.sin(e.strikeAngle) };
            this.addShockwave(e.x, e.y, 92, '#38f9d7', 380);
            this.spawnParticles(e.x, e.y, 16, '#38f9d7', 200, 0.38, 3.4, 40);
            if (dist < 760) this.audio?.coilAnchor();
          }
        } else if (e.state === 'anchored') {
          if (e.ribbon.length > 0) e.ribbon.pop();
          // Prow pinned in slab while trailing 4 segments wave elastically and glow cyan!
          const bx = -Math.cos(e.strikeAngle);
          const by = -Math.sin(e.strikeAngle);
          const px = -by;
          const py = bx;
          for (let i = 1; i < 5; i++) {
            const wave = Math.sin(this.worldTime * 11 - i * 0.95) * (4 + i * 2.6);
            const tx = e.x + bx * (i * 21) + px * wave;
            const ty = e.y + by * (i * 21) + py * wave;
            e.coilSegs[i].x += (tx - e.coilSegs[i].x) * Math.min(1, dt * 12);
            e.coilSegs[i].y += (ty - e.coilSegs[i].y) * Math.min(1, dt * 12);
            e.coilSegs[i].ang = Math.atan2(e.coilSegs[i - 1].y - e.coilSegs[i].y, e.coilSegs[i - 1].x - e.coilSegs[i].x);
          }
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'active';
            e.timer = 1.15;
            e.returnGraceTimer = 0.65;
            e.anchorPoint = null;
          }
        }
      } else if (e.kind === 'boss') {
        // BOSS FINAL: SENTINEL PRIME (Unit Ω-01 · 6 HP · Phase 2 Overdrive at ≤ 3 HP)
        // 3 Attacks: Aimed 820px Sovereign Laser (Bounce in P2) · Twin Pylon Cross-Fire Barrage · Shockwave Slam
        // Multi-attack combos (2 in P1, 3 in P2) before earned Overheat window + Crit Repositioning!
        e.overdrive = e.hp <= 3;
        e.rotorAngle += dt * (e.overdrive ? 4.4 : 2.3);
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy);
        e.beamActive = false;
        e.beamTelegraph = false;
        const finishBossAttack = () => {
          e.bossComboLeft -= 1;
          e.bossPylonTargets = [];
          if (e.bossComboLeft <= 0) {
            e.state = 'overheat';
            e.timer = e.overdrive ? 1.05 : 1.30;
            e.bossComboLeft = e.overdrive ? 3 : 2;
            this.addShockwave(e.x, e.y, 145, '#38f9d7', 420);
          } else {
            e.state = 'active';
            e.returnGraceTimer = 0.5;
            e.timer = e.overdrive ? 0.52 : 0.72;
          }
        };

        if (e.state === 'active') {
          e.shellOpen += (0 - e.shellOpen) * Math.min(1, dt * 7);
          e.pylonSpread += (0 - e.pylonSpread) * Math.min(1, dt * 6);
          const hoverX = e.bossAnchorX + Math.sin(this.worldTime * (e.overdrive ? 1.65 : 1.05)) * 115;
          const hoverY = e.baseY + Math.sin(this.worldTime * (e.overdrive ? 2.6 : 1.7)) * 18;
          const maxSpd = e.returnGraceTimer > 0 ? 190 : e.overdrive ? 320 : 255;
          const [bx, by] = this.moveTowards2D(e.x, e.y, hoverX, hoverY, 4.5, maxSpd, dt);
          e.x = bx;
          e.y = by;
          e.facing = dx >= 0 ? 1 : -1;

          // Phase 2 Overdrive: twin floating pylons fire pressure plasma darts while hovering
          const bossHasLos = this.hasLineOfSight(e.x, e.y, p.x, p.y);
          if (e.overdrive && dist < 860 && bossHasLos) {
            e.fireCooldown -= dt;
            if (e.fireCooldown <= 0) {
              e.fireCooldown = 1.35;
              for (const side of [-1, 1]) {
                const px = e.x + side * 66;
                const py = e.y - 26;
                const a = Math.atan2(p.y - py, p.x - px);
                this.projectiles.push({
                  x: px,
                  y: py,
                  vx: Math.cos(a) * 390,
                  vy: Math.sin(a) * 390,
                  life: 2.3,
                  radius: 6,
                });
              }
              this.audio?.turretFire();
            }
          }

          if (dist < 860 && bossHasLos) {
            e.timer -= dt;
            if (e.timer <= 0) {
              e.attackToggle = (e.attackToggle + 1) % 3;
              if (e.attackToggle === 1) {
                // Attack 1: Real Aimed 820px Sovereign Laser (sweeps directly THROUGH player's true angle!)
                e.state = 'beam_tele';
                e.timer = e.overdrive ? 0.45 : 0.56;
                e.bossBeamBounce = false;
                const playerAng = Math.atan2(p.y - (e.y + 8), p.x - e.x);
                e.beamSweepDir = e.patternIndex % 2 === 0 ? 1 : -1;
                e.patternIndex++;
                e.beamAngle = playerAng - e.beamSweepDir * 0.44;
                this.audio?.alarmPing();
              } else if (e.attackToggle === 2) {
                // Attack 2: Twin Pylon Cross-Fire Barrage (detached flanking pylons with lock-on sightlines!)
                e.state = 'pylon_tele';
                e.timer = e.overdrive ? 0.58 : 0.68;
                e.aimLocked = false;
                const worldW = this.level.cols * TILE_SIZE;
                const clampArenaX = (v: number) => clamp(v, TILE_SIZE + 54, worldW - TILE_SIZE - 54);
                const pyY = Math.max(TILE_SIZE + 68, e.baseY - 46);
                const lx = clampArenaX(e.x - 175);
                const rx = clampArenaX(e.x + 175);
                e.bossPylonTargets = [
                  { x: lx, y: pyY, aimAngle: Math.atan2(p.y - pyY, p.x - lx), locked: false },
                  { x: rx, y: pyY, aimAngle: Math.atan2(p.y - pyY, p.x - rx), locked: false },
                ];
                this.audio?.lensAlign();
              } else {
                // Attack 3: Ground-Shattering Sovereign Slam + Twin Floor Shockwaves
                e.state = 'slam_rise';
                e.timer = e.overdrive ? 0.44 : 0.54;
                this.audio?.magnetPull();
              }
            }
          }
        } else if (e.state === 'beam_tele') {
          e.shellOpen += (5 - e.shellOpen) * Math.min(1, dt * 8);
          e.pylonSpread += (1 - e.pylonSpread) * Math.min(1, dt * 8);
          e.beamTelegraph = true;
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'beam';
            e.timer = e.overdrive ? 1.28 : 0.88;
            e.bossBeamBounce = false;
            this.audio?.bossBeam();
          }
        } else if (e.state === 'beam') {
          e.shellOpen += (7 - e.shellOpen) * Math.min(1, dt * 8);
          e.pylonSpread += (1 - e.pylonSpread) * Math.min(1, dt * 8);
          e.beamActive = true;
          // Phase 2 Overdrive: lethal mid-sweep bounce reversal!
          if (e.overdrive && !e.bossBeamBounce && e.timer <= 0.64) {
            e.bossBeamBounce = true;
            e.beamSweepDir *= -1;
            this.audio?.blinkerPing();
          }
          const sweepSpeed = e.overdrive ? 1.52 : 1.32;
          e.beamAngle += e.beamSweepDir * sweepSpeed * dt;
          e.timer -= dt;

          // Full 820px ray-to-player intersection (clipped by BOTH solid walls AND Shield SH-05 Aegis Bulwarks!)
          if (p.dashTimer <= 0 && p.invuln <= 0) {
            const bx = Math.cos(e.beamAngle);
            const by = Math.sin(e.beamAngle);
            const wallHit = this.raycastSolid(e.x, e.y + 8, e.beamAngle, 820);
            const clipped = this.clipRayAgainstShieldBulwarks(e.x, e.y + 8, wallHit.x, wallHit.y);
            const maxReach = Math.hypot(clipped.x - e.x, clipped.y - (e.y + 8));
            const relX = p.x - e.x;
            const relY = p.y - (e.y + 8);
            const proj = relX * bx + relY * by;
            if (proj > 24 && proj < maxReach) {
              const perp = Math.abs(relX * -by + relY * bx);
              if (perp < 22) {
                this.damagePlayer(false);
              }
            }
          }

          if (e.timer <= 0) {
            finishBossAttack();
          }
        } else if (e.state === 'pylon_tele') {
          e.shellOpen += (4 - e.shellOpen) * Math.min(1, dt * 8);
          e.pylonSpread += (1 - e.pylonSpread) * Math.min(1, dt * 8);
          // Track player briefly then HARD LOCK cross-fire aim for final 0.35s!
          if (e.timer > 0.35) {
            for (const pt of e.bossPylonTargets) {
              pt.aimAngle = Math.atan2(p.y - pt.y, p.x - pt.x);
              pt.locked = false;
            }
          } else if (!e.aimLocked) {
            e.aimLocked = true;
            for (const pt of e.bossPylonTargets) pt.locked = true;
            this.audio?.blinkerPing();
          }
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'pylon_barrage';
            e.timer = e.overdrive ? 0.86 : 0.68;
            e.fireCooldown = 0;
          }
        } else if (e.state === 'pylon_barrage') {
          e.shellOpen += (6 - e.shellOpen) * Math.min(1, dt * 8);
          e.pylonSpread += (1 - e.pylonSpread) * Math.min(1, dt * 8);
          e.fireCooldown -= dt;
          if (e.fireCooldown <= 0) {
            e.fireCooldown = e.overdrive ? 0.21 : 0.23;
            const spd = e.overdrive ? 540 : 460;
            const spread = e.overdrive ? [-0.14, 0, 0.14] : [-0.1, 0.1];
            for (const pt of e.bossPylonTargets) {
              for (const off of spread) {
                const a = pt.aimAngle + off;
                this.projectiles.push({
                  x: pt.x,
                  y: pt.y,
                  vx: Math.cos(a) * spd,
                  vy: Math.sin(a) * spd,
                  life: 2.2,
                  radius: 6.5,
                });
              }
            }
            this.audio?.turretFire();
          }
          e.timer -= dt;
          if (e.timer <= 0) {
            finishBossAttack();
          }
        } else if (e.state === 'slam_rise') {
          e.pylonSpread += (0.85 - e.pylonSpread) * Math.min(1, dt * 8);
          e.y += (e.baseY - 46 - e.y) * Math.min(1, dt * 8);
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'slam';
            e.timer = 0.24;
          }
        } else if (e.state === 'slam') {
          e.y += (e.floorY - 64 - e.y) * Math.min(1, dt * 18);
          e.timer -= dt;
          if (e.timer <= 0) {
            this.trauma = Math.min(1, this.trauma + 0.72);
            this.audio?.bossSlam();
            this.addShockwave(e.x, e.floorY - 6, 180, e.overdrive ? '#ff2a78' : '#e879f9', 540);
            this.spawnParticles(e.x, e.floorY - 8, 22, e.overdrive ? '#ff2a78' : '#e879f9', 240, 0.48, 4, 240);
            // Emit twin left & right ground shockwaves along the arena floor
            for (const dirX of [-1, 1]) {
              this.enemyWaves.push({
                x: e.x + dirX * 42,
                y: e.floorY - 12,
                r: 18,
                maxR: 460,
                color: e.overdrive ? '#ff2a78' : '#e879f9',
                speed: e.overdrive ? 440 : 340,
                alpha: 0.95,
                pushForce: 280,
                lethal: true,
                floorOnly: true,
                dirX,
              });
            }
            // Phase 2 Slam bonus: twin angled aerial plasma darts so jumping requires timing/direction!
            if (e.overdrive) {
              for (const side of [-1, 1]) {
                const px = e.x + side * 68;
                const py = e.y - 34;
                const a = Math.atan2(p.y - py, p.x - px);
                this.projectiles.push({
                  x: px,
                  y: py,
                  vx: Math.cos(a) * 420,
                  vy: Math.sin(a) * 420,
                  life: 2.2,
                  radius: 6,
                });
              }
            }
            finishBossAttack();
          }
        } else if (e.state === 'overheat') {
          // Vulnerable Overheat Window — All 4 monolith pauldrons split wide open exposing the radiant mint-cyan Singularity Core!
          e.shellOpen += (18 - e.shellOpen) * Math.min(1, dt * 9);
          e.pylonSpread += (0.25 - e.pylonSpread) * Math.min(1, dt * 6);
          e.y += (e.baseY + 26 - e.y) * Math.min(1, dt * 5);
          e.timer -= dt;
          if (e.timer <= 0) {
            e.state = 'active';
            e.timer = e.overdrive ? 0.65 : 0.95;
          }
        }
      } else if (e.kind === 'tether') {
        // UNIT X-16 · THE TETHER (Dyade de Coupure — 3 HP · Standoff patrol, crisp 2-pattern attacks, responsive COUPURE!)
        const tetherDt = dt * (p.freezeTimer > 0 ? 0.5 : 1);
        const worldW = this.level.cols * TILE_SIZE;
        const worldH = this.level.rows * TILE_SIZE;
        const clampX = (v: number) => clamp(v, TILE_SIZE + 32, worldW - TILE_SIZE - 32);
        const clampY = (v: number) => clamp(v, TILE_SIZE + 32, worldH - TILE_SIZE - 32);
        const clampMidX = (v: number) => clamp(v, TILE_SIZE + 96, worldW - TILE_SIZE - 96);
        const clampMidY = (v: number) => clamp(v, TILE_SIZE + 96, worldH - TILE_SIZE - 96);
        const [nA, nB] = e.tetherNodes;
        if (nA && nB) {
          // Decay sweep ribbon, traveling BLINDÉ wave & retracting whips
          if (e.tetherSweepRibbon) {
            e.tetherSweepRibbon.life -= tetherDt;
            if (e.tetherSweepRibbon.life <= 0) e.tetherSweepRibbon = null;
          }
          if (e.tetherWaveProg > 0) {
            e.tetherWaveProg += tetherDt * 3.4;
            if (e.tetherWaveProg >= 1) e.tetherWaveProg = 0;
          }
          for (let wi = e.tetherWhips.length - 1; wi >= 0; wi--) {
            const w = e.tetherWhips[wi];
            const anchorNode = wi === 0 ? nA : nB;
            w.ax = anchorNode.x;
            w.ay = anchorNode.y;
            w.tipX += (w.ax - w.tipX) * Math.min(1, tetherDt * 8.5) + w.vx * tetherDt;
            w.tipY += (w.ay - w.tipY) * Math.min(1, tetherDt * 8.5) + w.vy * tetherDt;
            w.vx *= Math.pow(0.12, tetherDt);
            w.vy *= Math.pow(0.12, tetherDt);
            w.life -= tetherDt;
            if (w.life <= 0) e.tetherWhips.splice(wi, 1);
          }

          if (e.state === 'sweep') {
            e.tetherCordActive = true;
            e.tetherTension += (0.15 - e.tetherTension) * Math.min(1, tetherDt * 5);
            // Hold a readable 165px standoff beside Nova instead of drifting onto the player!
            const tetherLos = this.hasLineOfSight(e.x, e.y, p.x, p.y);
            const leashX = isAlerted ? 520 : 280;
            const leashY = isAlerted ? 420 : 250;
            const rawAimX = isAlerted ? e.alertTargetX : tetherLos ? p.x : e.baseX;
            const rawAimY = isAlerted ? e.alertTargetY : tetherLos ? p.y : e.baseY;
            const standoffSide = e.x <= rawAimX ? -1 : 1;
            const desiredCx = tetherLos || isAlerted
              ? clamp(rawAimX + standoffSide * 165, e.baseX - leashX, e.baseX + leashX)
              : e.baseX;
            const desiredCy = clamp(rawAimY, e.baseY - leashY, e.baseY + leashY);
            const swayX = Math.sin(this.worldTime * 1.55) * 20;
            const swayY = Math.cos(this.worldTime * 2.0) * 12;
            const midX = clampMidX(desiredCx + swayX);
            const midY = clampMidY(desiredCy + swayY);
            // Rigid 128px vertical span around shared clamped center (prevents node collapse against floors/ceilings)
            nA.tx = midX;
            nA.ty = clampY(midY - 64);
            nB.tx = midX;
            nB.ty = clampY(midY + 64);
            e.timer -= tetherDt;
            if (e.timer <= 0 && e.returnGraceTimer <= 0 && tetherLos && Math.hypot(p.x - e.x, p.y - e.y) < (isAlerted ? 760 : 580)) {
              e.state = 'scissor';
              e.timer = 0.95; // Fair 0.95s scissor anticipation with visible dashed magenta corridor!
              const pat = e.patternIndex % 2;
              e.patternIndex++;
              const dirX = e.x <= p.x ? 1 : -1;
              const dirY = e.y <= p.y ? 1 : -1;
              const tgtX = clampMidX(p.x);
              const tgtY = clampMidY(p.y);
              if (pat === 0) {
                // Pattern 0: Horizontal Sweep across player elevation (vertical cord, 128px span)
                const startX = clampX(tgtX - dirX * 116);
                const endX = clampX(tgtX + dirX * 116);
                e.tetherCutStartA = { x: startX, y: clampY(tgtY - 64) };
                e.tetherCutStartB = { x: startX, y: clampY(tgtY + 64) };
                e.tetherCutEndA = { x: endX, y: clampY(tgtY - 64) };
                e.tetherCutEndB = { x: endX, y: clampY(tgtY + 64) };
              } else {
                // Pattern 1: Vertical Drop/Rise across player X (horizontal cord, 128px span)
                const startY = clampY(tgtY - dirY * 106);
                const endY = clampY(tgtY + dirY * 106);
                e.tetherCutStartA = { x: clampX(tgtX - 64), y: startY };
                e.tetherCutStartB = { x: clampX(tgtX + 64), y: startY };
                e.tetherCutEndA = { x: clampX(tgtX - 64), y: endY };
                e.tetherCutEndB = { x: clampX(tgtX + 64), y: endY };
              }
              this.audio?.tetherScissor();
            }
          } else if (e.state === 'scissor') {
            e.tetherCordActive = true;
            e.tetherTension = clamp(e.tetherTension + tetherDt * 1.35, 0, 1);
            if (e.tetherCutStartA && e.tetherCutStartB) {
              nA.tx = e.tetherCutStartA.x;
              nA.ty = e.tetherCutStartA.y;
              nB.tx = e.tetherCutStartB.x;
              nB.ty = e.tetherCutStartB.y;
            }
            e.timer -= tetherDt;
            if (e.timer <= 0) {
              e.state = 'guillotine';
              e.tetherCutDur = 0.78;
              e.timer = e.tetherCutDur;
              e.tetherCutStartA = { x: nA.x, y: nA.y };
              e.tetherCutStartB = { x: nB.x, y: nB.y };
              this.audio?.tetherSlice();
              if (e.tetherCutEndA && e.tetherCutEndB) {
                e.tetherSweepRibbon = {
                  ax0: nA.x,
                  ay0: nA.y,
                  bx0: nB.x,
                  by0: nB.y,
                  ax1: nA.x,
                  ay1: nA.y,
                  bx1: nB.x,
                  by1: nB.y,
                  life: 0.78,
                  maxLife: 0.78,
                };
              }
            }
          } else if (e.state === 'guillotine') {
            e.tetherCordActive = true;
            e.tetherTension = 1;
            e.timer -= tetherDt;
            if (e.tetherCutStartA && e.tetherCutStartB && e.tetherCutEndA && e.tetherCutEndB) {
              const dur = Math.max(0.1, e.tetherCutDur || 0.78);
              const prog = clamp(1 - Math.max(0, e.timer) / dur, 0, 1);
              const ease = prog < 0.5 ? 2 * prog * prog : 1 - Math.pow(-2 * prog + 2, 2) / 2;
              const sMidX = (e.tetherCutStartA.x + e.tetherCutStartB.x) * 0.5;
              const sMidY = (e.tetherCutStartA.y + e.tetherCutStartB.y) * 0.5;
              const eMidX = (e.tetherCutEndA.x + e.tetherCutEndB.x) * 0.5;
              const eMidY = (e.tetherCutEndA.y + e.tetherCutEndB.y) * 0.5;
              const hAx = (e.tetherCutStartA.x - e.tetherCutStartB.x) * 0.5;
              const hAy = (e.tetherCutStartA.y - e.tetherCutStartB.y) * 0.5;
              const curCenter = { x: (nA.x + nB.x) * 0.5, y: (nA.y + nB.y) * 0.5 };
              const wantCx = sMidX + (eMidX - sMidX) * ease;
              const wantCy = sMidY + (eMidY - sMidY) * ease;
              this.movePosSlide(curCenter, clampX(wantCx), clampY(wantCy), 12);
              nA.x = clampX(curCenter.x + hAx);
              nA.y = clampY(curCenter.y + hAy);
              nB.x = clampX(curCenter.x - hAx);
              nB.y = clampY(curCenter.y - hAy);
              nA.tx = nA.x;
              nA.ty = nA.y;
              nB.tx = nB.x;
              nB.ty = nB.y;
            }
            if (e.tetherSweepRibbon) {
              e.tetherSweepRibbon.ax1 = nA.x;
              e.tetherSweepRibbon.ay1 = nA.y;
              e.tetherSweepRibbon.bx1 = nB.x;
              e.tetherSweepRibbon.by1 = nB.y;
            }
            if (e.timer <= 0) {
              e.state = 'sweep';
              e.timer = 1.9;
              e.returnGraceTimer = 0.72;
              e.tetherCutStartA = null;
              e.tetherCutStartB = null;
              e.tetherCutEndA = null;
              e.tetherCutEndB = null;
            }
          } else if (e.state === 'rupture') {
            e.tetherCordActive = false;
            e.tetherTension = 0;
            // Anchor nodes neatly side-by-side around center during Rupture so chaining 3 hits is crystal clear!
            const rMidX = clampMidX((nA.x + nB.x) * 0.5);
            const rMidY = clampMidY((nA.y + nB.y) * 0.5);
            nA.tx = clampX(rMidX - 56);
            nA.ty = rMidY;
            nB.tx = clampX(rMidX + 56);
            nB.ty = rMidY;
            e.timer -= tetherDt;
            if (e.timer <= 0) {
              e.state = 'sweep';
              e.tetherCordActive = true;
              e.timer = 1.95;
              e.returnGraceTimer = 0.72;
            }
          }

          // Smooth CAPPED node physics & jaw spring (strictly <= 360px/s during scissor setup)
          const follow = e.state === 'scissor' ? 8.5 : e.returnGraceTimer > 0 ? 4.0 : e.state === 'rupture' ? 4.4 : 5.4;
          const maxNodeSpd = e.state === 'scissor' ? 360 : e.returnGraceTimer > 0 ? 185 : e.state === 'rupture' ? 210 : 250;
          const targetOpen = e.state === 'rupture' ? 6.0 : 0;
          for (const nd of e.tetherNodes) {
            if (e.state !== 'guillotine') {
              const [nx, ny] = this.moveTowards2D(nd.x, nd.y, nd.tx, nd.ty, follow, maxNodeSpd, tetherDt);
              this.movePosSlide(nd, nx, ny, 13);
            }
            // Damped harmonic spring on jaw opening
            const force = (targetOpen - nd.open) * 180 - nd.openVel * 16;
            nd.openVel += force * tetherDt;
            nd.open = clamp(nd.open + nd.openVel * tetherDt, 0, 7.5);
          }

          // Orient mirrored nodes along the tether normal
          const dxN = nB.x - nA.x;
          const dyN = nB.y - nA.y;
          const baseAng = Math.atan2(dyN, dxN) - Math.PI * 0.5;
          nA.ang = baseAng;
          nB.ang = baseAng;
          e.x = (nA.x + nB.x) * 0.5;
          e.y = (nA.y + nB.y) * 0.5;

          // 1. Plasma Cord interaction: Dash across the exposed cord -> COUPURE! (Non-lethal during 'scissor' staging or returnGrace!)
          let severedThisFrame = false;
          if (e.tetherCordActive) {
            const anc = getTetherAnchors(e.tetherNodes);
            if (anc) {
              const distCord = this.distPointToSegment(p.x, p.y, anc.ax, anc.ay, anc.bx, anc.by);
              const crossed = this.segmentsIntersect(p.prevX, p.prevY, p.x, p.y, anc.ax, anc.ay, anc.bx, anc.by);
              const nearNodeA = Math.hypot(p.x - nA.x, p.y - nA.y) < 22;
              const nearNodeB = Math.hypot(p.x - nB.x, p.y - nB.y) < 22;
              if (!nearNodeA && !nearNodeB && (distCord < 30 || crossed)) {
                if (p.dashTimer > 0) {
                  // COUPURE! Sever plasma filament into 2 retracting whips, expose cyan capacitors, and reset Dash!
                  severedThisFrame = true;
                  e.tetherCordActive = false;
                  e.state = 'rupture';
                  e.timer = 3.5;
                  e.returnGraceTimer = 0;
                  e.invulnTimer = 0.12;
                  p.dashCd = 0; // Immediate Dash follow-up into exposed cyan nodes!
                  e.tetherCutStartA = null;
                  e.tetherCutStartB = null;
                  e.tetherCutEndA = null;
                  e.tetherCutEndB = null;
                  const midX = (anc.ax + anc.bx) * 0.5;
                  const midY = (anc.ay + anc.by) * 0.5;
                  e.tetherWhips = [
                    { ax: anc.ax, ay: anc.ay, tipX: midX, tipY: midY, vx: -anc.ny * 120, vy: anc.nx * 120, life: 0.42, maxLife: 0.42, phase: 0 },
                    { ax: anc.bx, ay: anc.by, tipX: midX, tipY: midY, vx: anc.ny * 120, vy: -anc.nx * 120, life: 0.42, maxLife: 0.42, phase: 2.3 },
                  ];
                  const rMidX = clampMidX(midX);
                  const rMidY = clampMidY(midY);
                  nA.tx = clampX(rMidX - 56);
                  nA.ty = rMidY;
                  nB.tx = clampX(rMidX + 56);
                  nB.ty = rMidY;
                  p.invuln = Math.max(p.invuln, 0.42);
                  this.hitstop = 0.042;
                  this.trauma = Math.min(1, this.trauma + 0.48);
                  this.audio?.tetherCut();
                  this.addShockwave(midX, midY, 130, '#38f9d7', 480);
                  this.spawnParticles(midX, midY, 20, '#38f9d7', 250, 0.42, 3.6, 20, 'spark');
                  this.spawnParticles(midX, midY, 14, '#e040fb', 210, 0.38, 3.2, 40, 'shard');
                  this.addFloatingText(midX, midY - 22, 'COUPURE!', '#38f9d7', 1.15);
                  this.showToast('COUPURE ! Cordon coupé + Dash rechargé — Frappez un cœur cyan !');
                } else if (e.state !== 'scissor' && e.returnGraceTimer <= 0 && this.hasLineOfSight((anc.ax + anc.bx) * 0.5, (anc.ay + anc.by) * 0.5, p.x, p.y)) {
                  this.damagePlayer(false);
                }
              }
            }
          }

          // 2. Wing-Sled Node collision (Alpha or Beta — passive setup/rupture/return contact is non-lethal!)
          if (!severedThisFrame) for (let ni = 0; ni < 2; ni++) {
            const nd = e.tetherNodes[ni];
            const nodeHitRad = e.state === 'rupture' ? 44 : 34;
            if (Math.hypot(p.x - nd.x, p.y - nd.y) < nodeHitRad) {
              if (p.dashTimer > 0) {
                if (e.state !== 'rupture') {
                  // BLINDÉ while plasma cord is intact — shockwave travels along cord to partner!
                  const away = p.x >= nd.x ? 1 : -1;
                  p.dashTimer = 0;
                  p.vx = away * 320;
                  p.vy = -210;
                  p.invuln = Math.max(p.invuln, 0.42);
                  e.tetherWaveProg = 0.01;
                  e.tetherWaveFrom = ni;
                  e.blockFlash = 0.34;
                  this.hitstop = 0.045;
                  this.trauma = Math.min(1, this.trauma + 0.35);
                  this.audio?.armoredParry();
                  this.addShockwave(nd.x, nd.y, 82, '#e040fb', 380);
                  this.spawnParticles(nd.x, nd.y, 16, '#e040fb', 220, 0.35, 3.4, 40, 'spark');
                  this.addFloatingText(nd.x, nd.y - 24, 'BLINDÉ', '#e040fb', 0.95);
                  this.showToast('BLINDÉ — Dash across X-16 plasma cord to sever it first!');
                  break;
                } else if (e.invulnTimer <= 0) {
                  // CRITIQUE! Open mint-cyan capacitor struck!
                  e.hp -= 1;
                  e.hitFlash = 0.22;
                  e.invulnTimer = 0.24;
                  p.dashTimer = 0;
                  p.vx = -(p.dashDirX || p.facing) * 145;
                  p.vy = -110 * p.gravDir;
                  p.invuln = Math.max(p.invuln, 0.48);
                  this.hitstop = 0.058;
                  this.trauma = Math.min(1, this.trauma + 0.58);
                  if (e.hp > 0) {
                    p.dashCd = 0; // Smooth chain-dash follow-up while rupture stays open!
                    e.timer = Math.max(e.timer, 1.5);
                    this.audio?.bossHit();
                    this.addShockwave(nd.x, nd.y, 125, '#38f9d7', 460);
                    this.spawnParticles(nd.x, nd.y, 24, '#38f9d7', 260, 0.46, 3.8, 40, 'shard');
                    this.addFloatingText(nd.x, nd.y - 26, 'CRITIQUE!', '#38f9d7', 1.15);
                    this.showToast(`CRITIQUE ! Cœur X-16 touché (${e.hp}/${e.maxHp} PV) — Enchaînez !`);
                  } else {
                    e.alive = false;
                    e.koTimer = 0.42;
                    this.score += 650;
                    this.audio?.destroy();
                    this.addShockwave(nA.x, nA.y, 145, '#38f9d7', 500);
                    this.addShockwave(nB.x, nB.y, 145, '#e040fb', 480);
                    this.spawnEnemyExplosion(nA.x, nA.y, '#38f9d7', '#e040fb', false);
                    this.spawnEnemyExplosion(nB.x, nB.y, '#e040fb', '#38f9d7', false);
                    this.addFloatingText(e.x, e.y - 30, '+650', '#38f9d7', 1.25);
                    this.showToast('Unit X-16 THE TETHER neutralized! (+650)');
                  }
                  break;
                }
              } else if (e.state !== 'scissor' && e.state !== 'rupture' && e.returnGraceTimer <= 0 && this.hasLineOfSight(nd.x, nd.y, p.x, p.y)) {
                this.damagePlayer(false);
                break;
              }
            }
          }
        }
        continue;
      } else if (e.kind === 'lattice') {
        // UNIT F-21 · LATTICE (Grappe Fractale — 4 Shards · Dash Cyan Relay Shard -> Shatter + Instant Dash Reset!)
        const worldW = this.level.cols * TILE_SIZE;
        const worldH = this.level.rows * TILE_SIZE;
        const clampX = (v: number) => clamp(v, TILE_SIZE + 26, worldW - TILE_SIZE - 26);
        const clampY = (v: number) => clamp(v, TILE_SIZE + 26, worldH - TILE_SIZE - 26);

        const aliveIndices: number[] = [];
        for (let i = 0; i < e.latticeShards.length; i++) {
          const s = e.latticeShards[i];
          if (s.alive) {
            aliveIndices.push(i);
            s.hitFlash = Math.max(0, s.hitFlash - dt);
          }
        }
        if (aliveIndices.length === 0) {
          e.alive = false;
          continue;
        }
        if (!e.latticeShards[e.latticeRelayIdx]?.alive) {
          e.latticeRelayIdx = aliveIndices[0];
        }

        // Advance curved cyan Relay Jump animation
        if (e.latticeJump) {
          e.latticeJump.t += dt;
          if (e.latticeJump.t >= e.latticeJump.dur) e.latticeJump = null;
        }

        // Periodic Relay Core hop between living shards
        if (aliveIndices.length > 1) {
          e.latticeRelayTimer -= dt;
          if (e.latticeRelayTimer <= 0) {
            const cur = e.latticeShards[e.latticeRelayIdx];
            const candidates = aliveIndices.filter((idx) => idx !== e.latticeRelayIdx);
            const nextIdx = candidates[Math.floor(Math.abs(Math.sin(this.worldTime * 11.7 + aliveIndices.length)) * candidates.length) % candidates.length];
            e.latticeJump = { fromX: cur.x, fromY: cur.y, toIdx: nextIdx, t: 0, dur: 0.28 };
            e.latticeRelayIdx = nextIdx;
            e.latticeRelayTimer = 1.3 + aliveIndices.length * 0.14;
            this.audio?.latticeRelayJump();
          }
        }

        // Compute formation targets (only track player with clear line of sight or Alarm alert!)
        const distPlayer = Math.hypot(p.x - e.baseX, p.y - e.baseY);
        const latticeHasLos = this.hasLineOfSight(e.x, e.y, p.x, p.y);
        const anchorX = isAlerted
          ? clampX(e.alertTargetX)
          : distPlayer < 460 && latticeHasLos
          ? clamp(p.x, e.baseX - 180, e.baseX + 180)
          : e.baseX;
        const anchorY = isAlerted
          ? clampY(e.alertTargetY - 36)
          : distPlayer < 460 && latticeHasLos
          ? clamp(p.y - 36, e.baseY - 110, e.baseY + 110)
          : e.baseY;

        if (aliveIndices.length === 1) {
          e.latticeFormation = 'APEX';
          e.latticePhase = 'strike';
          e.latticeTethers = [];
          const solo = e.latticeShards[aliveIndices[0]];
          const ang = this.worldTime * 2.8;
          solo.tx = clampX(anchorX + Math.cos(ang) * 78);
          solo.ty = clampY(anchorY + Math.sin(ang * 1.4) * 56);
        } else {
          e.timer -= dt;
          if (e.latticePhase === 'orbit') {
            e.latticeFormation = 'DIAMOND';
            const orbitR = 68;
            aliveIndices.forEach((idx, pos) => {
              const a = this.worldTime * 1.55 + (pos * Math.PI * 2) / aliveIndices.length;
              const s = e.latticeShards[idx];
              s.tx = clampX(anchorX + Math.cos(a) * orbitR);
              s.ty = clampY(anchorY + Math.sin(a) * orbitR);
            });
            // Subtle non-lethal geometric resonance links between armored shards
            const armored = aliveIndices.filter((idx) => idx !== e.latticeRelayIdx);
            e.latticeTethers = [];
            for (let k = 0; k < armored.length; k++) {
              if (armored.length >= 2) {
                e.latticeTethers.push({ a: armored[k], b: armored[(k + 1) % armored.length], lethal: false });
              }
            }
            if (e.timer <= 0 && distPlayer < 460 && (isAlerted || latticeHasLos)) {
              e.latticePhase = 'telegraph';
              e.latticeFormation = e.patternIndex % 2 === 0 ? 'WALL' : 'PINCER';
              e.patternIndex++;
              e.timer = 0.88; // Generous 0.88s telegraph: shards visibly form start wall/pincer + preview warning fence!
              this.audio?.latticeShift();

              // Build non-lethal warning fence links between armored shards immediately during telegraph!
              const armored = aliveIndices.filter((idx) => idx !== e.latticeRelayIdx);
              e.latticeTethers = [];
              for (let k = 0; k < armored.length - 1; k++) {
                e.latticeTethers.push({ a: armored[k], b: armored[k + 1], lethal: false });
              }

              if (e.latticeFormation === 'WALL') {
                // Smart WALL start side: form on Lattice's OWN side of the player so shards never sweep across player during setup!
                const startSide = e.x <= p.x ? -1 : 1;
                const wallX = clampX(p.x + startSide * 165);
                const sweepX = clampX(p.x - startSide * 155);
                aliveIndices.forEach((idx, k) => {
                  const yOff = (k - (aliveIndices.length - 1) * 0.5) * 58;
                  const s = e.latticeShards[idx];
                  s.stageX = wallX;
                  s.stageY = clampY(anchorY + yOff);
                  s.tx = sweepX;
                  s.ty = clampY(anchorY + yOff);
                });
              } else {
                // PINCER: stage wide around player during telegraph, then clamp inward smoothly on strike
                aliveIndices.forEach((idx, k) => {
                  const s = e.latticeShards[idx];
                  const top = k % 2 === 0;
                  const side = (k >> 1) === 0 ? -1 : 1;
                  s.stageX = clampX(p.x + side * 140);
                  s.stageY = clampY(p.y + (top ? -82 : 82));
                  s.tx = clampX(p.x + side * 42);
                  s.ty = clampY(p.y + (top ? -32 : 32));
                });
              }
            }
          } else if (e.latticePhase === 'telegraph') {
            // Keep warning tethers synced if the Cyan Relay Shard hops mid-telegraph
            const armored = aliveIndices.filter((idx) => idx !== e.latticeRelayIdx);
            e.latticeTethers = [];
            for (let k = 0; k < armored.length - 1; k++) {
              e.latticeTethers.push({ a: armored[k], b: armored[k + 1], lethal: false });
            }
            if (e.timer <= 0) {
              e.latticePhase = 'strike';
              e.latticeStrikeDur = 0.84;
              e.timer = e.latticeStrikeDur;
              this.audio?.tetherSlice();
              // Start strike with 0.14s non-lethal ignition grace period before plasma tethers become lethal!
              e.latticeTethers = [];
              for (let k = 0; k < armored.length - 1; k++) {
                e.latticeTethers.push({ a: armored[k], b: armored[k + 1], lethal: false });
              }
            }
          } else if (e.latticePhase === 'strike') {
            // Ignite plasma tethers to lethal after 0.14s activation grace delay!
            const elapsed = (e.latticeStrikeDur || 0.84) - e.timer;
            const shouldBeLethal = elapsed >= 0.14;
            const armored = aliveIndices.filter((idx) => idx !== e.latticeRelayIdx);
            e.latticeTethers = [];
            for (let k = 0; k < armored.length - 1; k++) {
              e.latticeTethers.push({ a: armored[k], b: armored[k + 1], lethal: shouldBeLethal });
            }
            if (e.timer <= 0) {
              e.latticePhase = 'orbit';
              e.latticeFormation = 'DIAMOND';
              e.timer = 1.8;
              e.returnGraceTimer = 0.55;
            }
          }
        }

        // Integrate CAPPED shard kinematics (gentle post-strike return, no explosive setup snaps!)
        let sumX = 0;
        let sumY = 0;
        const speedK = e.latticePhase === 'strike' ? 7.2 : e.latticePhase === 'telegraph' ? 7.5 : e.returnGraceTimer > 0 ? 3.8 : 5.6;
        const maxShardSpd = e.latticePhase === 'strike' ? 520 : e.latticePhase === 'telegraph' ? 340 : e.returnGraceTimer > 0 ? 175 : 240;
        for (const idx of aliveIndices) {
          const s = e.latticeShards[idx];
          const prevX = s.x;
          const prevY = s.y;
          if (e.latticePhase === 'telegraph') {
            // Smoothly glide into starting WALL / PINCER staging formation at capped speed (wall-safe!)
            const gx = s.stageX ?? s.x;
            const gy = s.stageY ?? s.y;
            const [nx, ny] = this.moveTowards2D(s.x, s.y, gx, gy, speedK, maxShardSpd, dt);
            this.movePosSlide(s, nx, ny, 13);
          } else {
            const [nx, ny] = this.moveTowards2D(s.x, s.y, s.tx, s.ty, speedK, maxShardSpd, dt);
            this.movePosSlide(s, nx, ny, 13);
          }
          s.vx = (s.x - prevX) / Math.max(0.001, dt);
          s.vy = (s.y - prevY) / Math.max(0.001, dt);
          const spd = Math.hypot(s.vx, s.vy);
          const targetAng = spd > 18 ? Math.atan2(s.vy, s.vx) : Math.atan2(p.y - s.y, p.x - s.x);
          s.ang += this.angleDiff(targetAng, s.ang) * Math.min(1, dt * 10);
          // Independent damped spring rear counter-fin
          const targetFin = clamp(spd * 0.022, 0, 7.5);
          const fAcc = (targetFin - s.finOffset) * 160 - s.finVel * 14;
          s.finVel += fAcc * dt;
          s.finOffset = clamp(s.finOffset + s.finVel * dt, -4, 9);
          // Continuous trail buffer
          s.trail.unshift({ x: s.x, y: s.y });
          if (s.trail.length > 9) s.trail.pop();
          sumX += s.x;
          sumY += s.y;
        }
        e.x = sumX / aliveIndices.length;
        e.y = sumY / aliveIndices.length;

        // 1. Lethal Tether Contact during WALL / PINCER strike
        if (e.latticePhase === 'strike' && p.dashTimer <= 0 && p.slingshotTimer <= 0) {
          for (const link of e.latticeTethers) {
            if (!link.lethal) continue;
            const sa = e.latticeShards[link.a];
            const sb = e.latticeShards[link.b];
            if (sa?.alive && sb?.alive && this.distPointToSegment(p.x, p.y, sa.x, sa.y, sb.x, sb.y) < 12 && this.hasLineOfSight((sa.x + sb.x) * 0.5, (sa.y + sb.y) * 0.5, p.x, p.y)) {
              this.damagePlayer(false);
              break;
            }
          }
        }

        // 2. Shard Collision (Cyan Relay Shard = Shatter + Instant Dash Reset! Passive setup during 'telegraph' is non-lethal!)
        for (const idx of aliveIndices) {
          const s = e.latticeShards[idx];
          if (Math.hypot(p.x - s.x, p.y - s.y) < 34) {
            if (p.dashTimer > 0) {
              if (idx === e.latticeRelayIdx) {
                s.alive = false;
                const remaining = e.latticeShards.map((sh, k) => (sh.alive ? k : -1)).filter((k) => k >= 0);
                e.hp = remaining.length;
                p.dashCd = 0; // Signature reward: instant Dash Reset!
                p.dashTimer = 0;
                p.vx = -(p.dashDirX || p.facing) * 190;
                p.vy = -175;
                p.invuln = Math.max(p.invuln, 0.44);
                this.hitstop = 0.056;
                this.trauma = Math.min(1, this.trauma + 0.56);
                this.audio?.latticeShatter();
                this.addShockwave(s.x, s.y, 130, '#38f9d7', 490);
                this.spawnParticles(s.x, s.y, 26, '#38f9d7', 270, 0.48, 4.0, 30);
                this.spawnParticles(s.x, s.y, 14, '#ffffff', 220, 0.35, 3.0, 0);
                if (remaining.length > 0) {
                  const nextIdx = remaining[0];
                  e.latticeJump = { fromX: s.x, fromY: s.y, toIdx: nextIdx, t: 0, dur: 0.26 };
                  e.latticeRelayIdx = nextIdx;
                  e.latticeRelayTimer = 1.45;
                  this.showToast(`CRITIQUE ! F-21 Relay Shattered · Dash Reset! (${remaining.length}/4 shards)`);
                } else {
                  e.alive = false;
                  e.koTimer = 0.4;
                  this.score += 700;
                  this.audio?.destroy();
                  this.showToast('Unit F-21 LATTICE dismantled! (+700)');
                }
                break;
              } else {
                // Armored Magenta Shard -> BLINDÉ!
                const away = p.x >= s.x ? 1 : -1;
                p.dashTimer = 0;
                p.vx = away * 320;
                p.vy = -210;
                p.invuln = Math.max(p.invuln, 0.42);
                s.hitFlash = 0.24;
                this.hitstop = 0.045;
                this.trauma = Math.min(1, this.trauma + 0.35);
                this.audio?.armoredParry();
                this.addShockwave(s.x, s.y, 82, '#e040fb', 380);
                this.spawnParticles(s.x, s.y, 16, '#e040fb', 220, 0.35, 3.4, 40);
                this.showToast('BLINDÉ — Dash the glowing Cyan Relay Shard!');
                break;
              }
              } else if (e.latticePhase !== 'telegraph' && e.returnGraceTimer <= 0 && this.hasLineOfSight(s.x, s.y, p.x, p.y)) {
              this.damagePlayer(false);
              break;
            }
          }
        }
        continue;
      } else if (e.kind === 'horizon') {
        // UNIT Z-22 · HORIZON (Challenging Apex Zero-G Anomaly — 3 HP · Precision Rotating Gate + Tide Lockout + Repositioning!)
        const worldW = this.level.cols * TILE_SIZE;
        const worldH = this.level.rows * TILE_SIZE;
        const rage = 3 - e.hp;
        // Tactical hover & smooth repositioning (converges toward Alarm-announced coordinates when alerted!)
        if (isAlerted) {
          e.horizonTargetX = clamp(e.alertTargetX, TILE_SIZE + 120, worldW - TILE_SIZE - 120);
          e.horizonTargetY = clamp(e.alertTargetY - 32, TILE_SIZE + 95, worldH - TILE_SIZE - 110);
        }
        const bobY = Math.sin(this.worldTime * (2.3 + rage * 0.5) + e.baseX * 0.01) * (10 + rage * 3);
        const [hx, hy] = this.moveTowards2D(e.x, e.y, e.horizonTargetX, e.horizonTargetY + bobY, 3.4, 185, dt);
        this.movePosSlide(e, hx, hy, 20);

        e.horizonOuterRot += dt * (1.35 + rage * 0.55);
        e.horizonInnerRot -= dt * (2.05 + rage * 0.65);
        e.horizonGateAngle = (e.horizonGateAngle + dt * e.horizonGateDir * (0.78 + rage * 0.34)) % (Math.PI * 2);
        e.horizonRingExpand += (0 - e.horizonRingExpand) * Math.min(1, dt * 6);
        e.horizonSlingshotFlash = Math.max(0, e.horizonSlingshotFlash - dt * 2.5);
        e.horizonInvertedTimer = Math.max(0, e.horizonInvertedTimer - dt);
        e.horizonGateLockedTimer = Math.max(0, e.horizonGateLockedTimer - dt);
        const gateLocked = e.state === 'telegraph' || e.horizonGateLockedTimer > 0;

        // Escalating Spiral Tide Blade Attack Cycle + Phase 2/3 Polarity Inversion & Gravity Snap!
        const distPlayer = Math.hypot(p.x - e.x, p.y - e.y);
        const detectRange = isAlerted ? 640 : 520;
        if (e.state === 'active') {
          e.horizonTelegraphProg = 0;
          e.timer -= dt;
          if (e.timer <= 0 && distPlayer < detectRange && (isAlerted || this.hasLineOfSight(e.x, e.y, p.x, p.y))) {
            e.state = 'telegraph';
            e.timer = Math.max(0.42, 0.52 - rage * 0.04);
          }
        } else if (e.state === 'telegraph') {
          e.timer -= dt;
          const dur = Math.max(0.42, 0.52 - rage * 0.04);
          e.horizonTelegraphProg = clamp(1 - e.timer / dur, 0, 1);
          e.horizonRingExpand += (-3.5 - e.horizonRingExpand) * Math.min(1, dt * 9);
          if (e.timer <= 0) {
            e.state = 'active';
            e.timer = Math.max(0.95, 1.5 - rage * 0.25);
            e.horizonGateLockedTimer = 0.65 + rage * 0.12; // Gate stays sealed briefly during blade burst!
            e.horizonRingExpand = 10;
            e.horizonTelegraphProg = 0;
            const bladeCount = rage === 0 ? 3 : rage === 1 ? 5 : 6;
            const baseA = Math.atan2(p.y - e.y, p.x - e.x);
            for (let bi = 0; bi < bladeCount; bi++) {
              const a = baseA + (bi * Math.PI * 2) / bladeCount;
              e.horizonBlades.push({
                x: e.x + Math.cos(a) * 26,
                y: e.y + Math.sin(a) * 26,
                angle: a,
                dist: 26,
                speed: 195 + rage * 34,
                spin: (1.75 + rage * 0.25) * (bi % 2 === 0 ? 1 : -1),
                life: 2.0,
                maxLife: 2.0,
                trail: [],
              });
            }
            this.audio?.horizonTide();
            // Phase 2/3: frequent polarity inversion + radial Gravity Snap shockwave!
            e.attackToggle = (e.attackToggle + 1) % 2;
            if (e.hp <= 2 && (e.attackToggle === 1 || e.hp === 1)) {
              e.horizonInvertedTimer = 2.1;
              this.audio?.horizonInvert();
              this.enemyWaves.push({
                x: e.x,
                y: e.y,
                r: 22,
                maxR: e.horizonFieldR + 45,
                color: '#ff2a85',
                speed: 360,
                alpha: 0.92,
                pushForce: 320,
              });
            }
          }
        }

        // Update Spiral Tide Blades
        for (let bi = e.horizonBlades.length - 1; bi >= 0; bi--) {
          const b = e.horizonBlades[bi];
          b.life -= dt;
          b.dist += b.speed * dt;
          b.angle += b.spin * dt;
          b.x = e.x + Math.cos(b.angle) * b.dist;
          b.y = e.y + Math.sin(b.angle) * b.dist;
          b.trail.unshift({ x: b.x, y: b.y });
          if (b.trail.length > 8) b.trail.pop();
          const dynBladeHit = this.checkDynamicOrThinPointHit(b.x, b.y, 4);
          if (this.isTileSolid(Math.floor(b.x / TILE_SIZE), Math.floor(b.y / TILE_SIZE), false) || dynBladeHit.hit) {
            this.spawnParticles(b.x, b.y, 6, dynBladeHit.hit ? (dynBladeHit.color ?? '#38f9d7') : '#ff2a85', 110, 0.24, 2.6, 0);
            if (dynBladeHit.hit) this.emitBlockSparks(b.x, b.y, dynBladeHit.color);
            e.horizonBlades.splice(bi, 1);
            continue;
          }
          if (b.life <= 0) {
            e.horizonBlades.splice(bi, 1);
            continue;
          }
          if (p.dashTimer <= 0 && p.slingshotTimer <= 0 && Math.hypot(p.x - b.x, p.y - b.y) < 17 && this.hasLineOfSight(b.x, b.y, p.x, p.y)) {
            this.damagePlayer(false);
            e.horizonBlades.splice(bi, 1);
          }
        }

        // 1. Precision Cyan Slingshot Gate Arc Entry (must be OPEN and aimed INWARD!) -> Launch HYPER-FRONDE!
        if (p.dashTimer > 0 && p.slingshotTimer <= 0) {
          const prevDist = Math.hypot(p.prevX - e.x, p.prevY - e.y);
          const curDist = Math.hypot(p.x - e.x, p.y - e.y);
          const nearGateRing =
            (prevDist >= e.horizonFieldR - 22 && curDist <= e.horizonFieldR + 22) ||
            Math.abs(curDist - e.horizonFieldR) < 22;
          if (nearGateRing) {
            const pAng = Math.atan2(p.y - e.y, p.x - e.x);
            const diff = Math.abs(this.angleDiff(pAng, e.horizonGateAngle));
            const toCenterX = (e.x - p.x) / Math.max(1, curDist);
            const toCenterY = (e.y - p.y) / Math.max(1, curDist);
            const inwardDot = p.dashDirX * toCenterX + p.dashDirY * toCenterY;
            if (diff <= e.horizonGateHalfSpan + 0.1 && inwardDot > 0.15) {
              if (gateLocked) {
                // Sealed magenta gate during Tide Surge -> bounces player back!
                p.dashTimer = 0;
                p.vx = -toCenterX * 320;
                p.vy = -toCenterY * 260;
                p.invuln = Math.max(p.invuln, 0.35);
                this.hitstop = 0.035;
                this.audio?.armoredParry();
                this.addShockwave(p.x, p.y, 84, '#ff2a85', 380);
                this.showToast('VERROUILLÉ — Attends la fin de la vague (Portail Cyan) !');
              } else {
                p.slingshotTimer = 0.38;
                p.slingshotTargetId = e.id;
                p.slingshotTrail = [{ x: p.x, y: p.y }];
                p.dashTimer = 0;
                p.invuln = Math.max(p.invuln, 0.55);
                e.horizonSlingshotFlash = 1.0;
                this.hitstop = 0.032;
                this.trauma = Math.min(1, this.trauma + 0.28);
                this.audio?.horizonSlingshot();
                this.addShockwave(p.x, p.y, 110, '#38f9d7', 460);
                this.spawnParticles(p.x, p.y, 18, '#38f9d7', 220, 0.38, 3.4, 0);
                this.showToast('FRONDE ! Hyper-launch locked onto Z-22 Spire!');
              }
            }
          }
        }

        // 2. Spire Core Impact
        if (Math.hypot(p.x - e.x, p.y - e.y) < e.radius + 18) {
          if (p.slingshotTimer > 0 && p.slingshotTargetId === e.id && e.invulnTimer <= 0) {
            // HYPER-FRONDE CRITICAL STRIKE!
            e.hp -= 1;
            e.hitFlash = 0.24;
            e.invulnTimer = 0.45;
            e.horizonRingExpand = 13;
            e.horizonSlingshotFlash = 1.0;
            // Clear only inner blades near the Spire so outer spiral blades still require awareness!
            e.horizonBlades = e.horizonBlades.filter((bl) => Math.hypot(bl.x - e.x, bl.y - e.y) > 95);
            // Reverse gate spin, jump gate to opposite side & lock briefly while Horizon repositions!
            e.horizonGateDir = (e.horizonGateDir * -1) as 1 | -1;
            e.horizonGateAngle = (e.horizonGateAngle + Math.PI) % (Math.PI * 2);
            e.horizonGateLockedTimer = 0.75;
            const shiftSign = p.x >= e.baseX ? -1 : 1;
            e.horizonTargetX = clamp(e.baseX + shiftSign * 85, TILE_SIZE + 120, worldW - TILE_SIZE - 120);
            e.horizonTargetY = clamp(e.baseY + (e.hp === 1 ? -34 : 26), TILE_SIZE + 95, worldH - TILE_SIZE - 110);

            const dirLen = Math.max(1, Math.hypot(p.vx, p.vy));
            p.vx = (p.vx / dirLen) * 340;
            p.vy = (p.vy / dirLen) * 340;
            p.slingshotTimer = 0;
            p.slingshotTargetId = null;
            p.dashCd = 0; // Immediate Dash Reset!
            p.invuln = Math.max(p.invuln, 0.65);
            this.hitstop = 0.075;
            this.trauma = Math.min(1, this.trauma + 0.65);
            this.audio?.horizonCrit();
            this.addShockwave(e.x, e.y, 175, '#38f9d7', 520);
            this.spawnParticles(e.x, e.y, 30, '#38f9d7', 290, 0.52, 4.2, 10);
            this.spawnParticles(e.x, e.y, 16, '#ffffff', 240, 0.36, 3.2, 0);

            if (e.hp > 0) {
              // Counter-retaliation pulse on entering Phase 2 / Phase 3!
              e.horizonInvertedTimer = 1.9;
              this.showToast(`FRONDE CRITIQUE ! Z-22 Phase ${4 - e.hp} engagée ! (${e.hp}/${e.maxHp} HP)`);
            } else {
              e.alive = false;
              e.koTimer = 0.45;
              this.score += 750;
              this.audio?.destroy();
              this.addShockwave(e.x, e.y, 240, '#e040fb', 560);
              this.showToast('Unit Z-22 HORIZON collapsed! (+750)');
            }
          } else if (p.dashTimer > 0) {
            // Normal dash without Hyper-Fronde -> BLINDÉ!
            const away = p.x >= e.x ? 1 : -1;
            p.dashTimer = 0;
            p.vx = away * 320;
            p.vy = -210;
            p.invuln = Math.max(p.invuln, 0.42);
            e.blockFlash = 0.34;
            this.hitstop = 0.045;
            this.trauma = Math.min(1, this.trauma + 0.35);
            this.audio?.armoredParry();
            this.addShockwave(e.x, e.y, 88, '#e040fb', 380);
            this.spawnParticles(e.x, e.y, 16, '#e040fb', 220, 0.35, 3.4, 40);
            this.showToast('BLINDÉ — Dash through the Cyan Slingshot Gate Arc to launch FRONDE!');
          } else if (p.slingshotTimer <= 0 && this.hasLineOfSight(e.x, e.y, p.x, p.y)) {
            this.damagePlayer(false);
          }
        }
        continue;
      } else if (e.kind === 'pendulum') {
        // UNIT V-18 · THE PENDULUM (Adaptive Ceiling-Rail Gravitational Scythe-Bob)
        const alerted = e.alertedTimer > 0;
        const trackX = alerted ? e.alertTargetX : p.x;
        const trackY = alerted ? e.alertTargetY : p.y;
        const dxP = trackX - e.x;
        const dyP = trackY - e.pendPivotY;
        const distP = Math.hypot(dxP, dyP);

        e.pendChromaticTimer = Math.max(0, e.pendChromaticTimer - edt);
        e.pendPerturbTimer = Math.max(0, e.pendPerturbTimer - edt);
        e.pendPivotRipple = Math.max(0, e.pendPivotRipple - edt * 4.4);
        e.pendBobRipple = Math.max(0, e.pendBobRipple - edt * 4.4);
        e.pendBobVib = Math.max(0, e.pendBobVib - edt * 5.0);
        e.pendAttackCd = Math.max(0, e.pendAttackCd - edt);

        // Situation-Aware Adaptive Attack Radius:
        // Probe straight down & flanking sweep angles from current pivot to prevent wall/floor clipping
        // AND dynamically adjust reach to match player's actual elevation/radial distance!
        const downHit = this.raycastSolid(e.x, e.pendPivotY + 6, Math.PI * 0.5, 580);
        const localFloorY = downHit.hit
          ? Math.floor((downHit.y + 12) / TILE_SIZE) * TILE_SIZE
          : e.floorY;
        e.floorY = localFloorY;
        const flankL = this.raycastSolid(e.x, e.pendPivotY + 6, Math.PI * 0.5 + 0.62, 540);
        const flankR = this.raycastSolid(e.x, e.pendPivotY + 6, Math.PI * 0.5 - 0.62, 540);
        const clearDown = localFloorY - e.pendPivotY - 24;
        const clearFlank = Math.min(
          Math.hypot(flankL.x - e.x, flankL.y - e.pendPivotY),
          Math.hypot(flankR.x - e.x, flankR.y - e.pendPivotY)
        ) - 18;
        const safeMaxArm = clamp(Math.min(clearDown, Math.max(92, clearFlank)), 76, 460);

        if (e.state === 'oscillate' || e.state === 'zenith') {
          const desiredArm =
            distP < 640 || alerted
              ? clamp(distP, 80, safeMaxArm)
              : clamp(safeMaxArm * 0.82, 80, safeMaxArm);
          e.pendTargetArmLen = desiredArm;
          const adaptRate = e.state === 'zenith' ? 5.6 : 3.8;
          e.pendBaseArmLen += (e.pendTargetArmLen - e.pendBaseArmLen) * Math.min(1, edt * adaptRate);
        } else {
          // Still enforce strict floor safety clamp
          e.pendBaseArmLen = Math.min(e.pendBaseArmLen, safeMaxArm + 6);
        }

        let tgtCowlLift = 0;
        let tgtClutchDrop = 0;
        let tgtArmStretch = 0;
        let tgtOpticTight = 0;
        let tgtShiver = 0;

        if (e.state === 'oscillate') {
          // Smooth capped rail glide tracking player X along ceiling rail (anti-snap!)
          const clampedGoal = clamp(trackX, e.pendRailMinX + 34, e.pendRailMaxX - 34);
          const desiredVx = distP < 640 || alerted ? clamp((clampedGoal - e.x) * 2.0, -96, 96) : clamp((e.baseX - e.x) * 1.4, -56, 56);
          e.vx += (desiredVx - e.vx) * Math.min(1, edt * 5.2);
          e.x = clamp(e.x + e.vx * edt, e.pendRailMinX + 26, e.pendRailMaxX - 26);

          // Natural self-sustaining pendulum oscillation (~±36°)
          const desiredAmp = 0.63;
          const gravTerm = -16.5 * Math.sin(e.pendTheta);
          const energy = 0.5 * e.pendOmega * e.pendOmega + 16.5 * (1 - Math.cos(e.pendTheta));
          const targetEnergy = 16.5 * (1 - Math.cos(desiredAmp));
          const pump = clamp((targetEnergy - energy) * 0.42, -2.6, 2.2) * Math.sign(e.pendOmega || 1);
          const railCoupling = -e.vx * 0.011 * Math.cos(e.pendTheta);
          e.pendOmega += (gravTerm + pump + railCoupling - 0.55 * e.pendOmega) * edt;
          e.pendTheta = clamp(e.pendTheta + e.pendOmega * edt, -1.48, 1.48);

          // Trigger ZÉNITH hoist when player is within sweep reach and clear line of sight
          if (e.pendAttackCd <= 0 && (distP < Math.max(360, e.pendBaseArmLen + 165) || (alerted && distP < 640)) && (alerted || this.hasLineOfSight(e.x, e.pendPivotY + 20, p.x, p.y))) {
            e.state = 'zenith';
            e.pendZenithDur = 0.68;
            e.timer = e.pendZenithDur;
            e.pendSweepDir = Math.abs(dxP) > 12 ? (dxP >= 0 ? 1 : -1) : e.pendTheta >= 0 ? -1 : 1;
            e.pendSweepVeil = [];
            this.audio?.pendulumZenith();
          }
        } else if (e.state === 'zenith') {
          e.vx *= Math.exp(-edt * 10);
          const targetTheta = -e.pendSweepDir * 1.257; // ±72°
          const prog = clamp(1 - e.timer / Math.max(0.01, e.pendZenithDur), 0, 1);
          const angAcc = (targetTheta - e.pendTheta) * 58 - e.pendOmega * 10.5;
          e.pendOmega += angAcc * edt;
          e.pendTheta = clamp(e.pendTheta + e.pendOmega * edt, -1.48, 1.48);
          tgtOpticTight = 0.92;
          tgtShiver = 0.35 + prog * 0.85;
          tgtArmStretch = -4.0 * prog;

          e.timer -= edt;
          if (e.timer <= 0) {
            e.state = 'sweep';
            e.timer = 0;
            e.pendNadirTriggered = false;
            e.pendSweepVeil = [];
            e.pendOmega = e.pendSweepDir * 6.5;
            e.pendArmStretchVel += 88;
            this.audio?.pendulumWhip();
          }
        } else if (e.state === 'sweep') {
          e.vx *= Math.exp(-edt * 12);
          const prevTheta = e.pendTheta;
          const drive = e.pendSweepDir * (e.pendPerturbTimer > 0 ? 8.5 : 26.5) * Math.cos(e.pendTheta * 0.55);
          const grav = -21.5 * Math.sin(e.pendTheta);
          e.pendOmega += (drive + grav - 0.35 * e.pendOmega) * edt;
          const minSpd = e.pendPerturbTimer > 0 ? 4.0 : 6.1;
          if (Math.sign(e.pendOmega) === e.pendSweepDir && Math.abs(e.pendOmega) < minSpd) {
            e.pendOmega = e.pendSweepDir * minSpd;
          }
          e.pendTheta += e.pendOmega * edt;

          tgtOpticTight = 1.0;
          tgtArmStretch = 9.5 * Math.pow(Math.cos(e.pendTheta), 2);
          tgtShiver = 0.35;

          const armL = e.pendBaseArmLen + e.pendArmStretch;
          const pivX = e.x + e.pendPivotOx;
          const pivY = e.pendPivotY + e.pendPivotOy;
          e.pendSweepVeil.unshift({
            ox: pivX + Math.sin(e.pendTheta) * (armL + 12.5),
            oy: pivY + Math.cos(e.pendTheta) * (armL + 12.5),
            ix: pivX + Math.sin(e.pendTheta) * (armL - 11.0),
            iy: pivY + Math.cos(e.pendTheta) * (armL - 11.0),
            life: 0.28,
            maxLife: 0.28,
          });
          if (e.pendSweepVeil.length > 18) e.pendSweepVeil.pop();

          // Nadir crossing -> spawn floor-skimming shockwaves if blade passes close to floor!
          if (!e.pendNadirTriggered && prevTheta * e.pendTheta <= 0) {
            e.pendNadirTriggered = true;
            const nadirY = pivY + armL + 12;
            if (nadirY >= e.floorY - 46) {
              for (const dir of [-1, 1] as const) {
                e.pendShockwaves.push({
                  x: e.x + dir * 16,
                  y: e.floorY,
                  startX: e.x,
                  dir,
                  speed: dir === e.pendSweepDir ? 285 : 210,
                  maxDist: dir === e.pendSweepDir ? 265 : 190,
                  alpha: 1.0,
                  hitPlayer: false,
                });
              }
              this.spawnParticles(e.x, e.floorY - 3, 14, '#ff3cac', 210, 0.36, 3.2, 160);
              this.trauma = Math.min(1, this.trauma + 0.32);
              this.audio?.pendulumNadir();
            }
          }

          if (e.pendTheta * e.pendSweepDir >= 1.275) {
            e.pendTheta = e.pendSweepDir * 1.275;
            e.state = 'stall';
            e.timer = 1.6;
            e.pendOmega *= 0.14;
            e.pendCowlVel -= 48;
            e.pendClutchVel += 88;
            this.audio?.pendulumClutch();
          }
        } else if (e.state === 'stall') {
          e.vx *= Math.exp(-edt * 10);
          const stallAngle = e.pendSweepDir * 1.22 + Math.sin(this.worldTime * 4.8) * 0.045;
          e.pendOmega += ((stallAngle - e.pendTheta) * 45 - e.pendOmega * 9.5) * edt;
          e.pendTheta = clamp(e.pendTheta + e.pendOmega * edt, -1.48, 1.48);
          tgtCowlLift = 3.5;
          tgtClutchDrop = 9.5;
          tgtOpticTight = 0.14;

          e.pendSteamCd -= edt;
          if (e.pendSteamCd <= 0) {
            e.pendSteamCd = 0.07;
            e.pendSteamWisps.push({
              x: e.x + e.pendPivotOx + (Math.random() - 0.5) * 14,
              y: e.pendPivotY + e.pendPivotOy + 5.5 + e.pendClutchDrop,
              vx: (Math.random() - 0.5) * 16,
              vy: 14 + Math.random() * 20,
              r: 1.9 + Math.random() * 2.1,
              grow: 7.5,
              life: 0.5 + Math.random() * 0.28,
              maxLife: 0.78,
            });
          }

          e.timer -= edt;
          if (e.timer <= 0) {
            e.state = 'oscillate';
            e.pendAttackCd = Math.max(0.85, 1.45 - (4 - e.hp) * 0.16);
            e.pendOmega = -e.pendSweepDir * 2.2;
          }
        } else if (e.state === 'hit') {
          e.timer -= edt;
          const decay = clamp(e.timer / 0.82, 0, 1);
          tgtCowlLift = 3.6 * decay;
          tgtClutchDrop = 9.5 * decay;
          tgtShiver = 1.1 * decay;
          const gravAcc = -20.0 * Math.sin(e.pendTheta) - 1.3 * e.pendOmega;
          e.pendOmega += gravAcc * edt;
          e.pendTheta = clamp(e.pendTheta + e.pendOmega * edt, -1.52, 1.52);
          if (e.timer <= 0) {
            e.state = 'oscillate';
            e.pendAttackCd = 0.95;
          }
        }

        // Damped spring integration
        e.pendCowlVel += ((tgtCowlLift - e.pendCowlLift) * 180 - e.pendCowlVel * 11.5) * edt;
        e.pendCowlLift = clamp(e.pendCowlLift + e.pendCowlVel * edt, -2, 10);
        e.pendClutchVel += ((tgtClutchDrop - e.pendClutchDrop) * 175 - e.pendClutchVel * 11.2) * edt;
        e.pendClutchDrop = clamp(e.pendClutchDrop + e.pendClutchVel * edt, -2, 16);
        e.pendPivotOvx += (-e.pendPivotOx * 175 - e.pendPivotOvx * 11.0) * edt;
        e.pendPivotOvy += (-e.pendPivotOy * 175 - e.pendPivotOvy * 11.0) * edt;
        e.pendPivotOx = clamp(e.pendPivotOx + e.pendPivotOvx * edt, -26, 26);
        e.pendPivotOy = clamp(e.pendPivotOy + e.pendPivotOvy * edt, -14, 14);
        e.pendArmStretchVel += ((tgtArmStretch - e.pendArmStretch) * 165 - e.pendArmStretchVel * 11.5) * edt;
        e.pendArmStretch = clamp(e.pendArmStretch + e.pendArmStretchVel * edt, -10, 20);

        const tgtBend = clamp(-e.pendOmega * 3.8, -26, 26);
        e.pendTorsionBend += (tgtBend - e.pendTorsionBend) * Math.min(1, edt * 14);
        const physExp = clamp((e.pendClutchDrop - 1.5) / 7.5, 0, 1);
        e.pendCoreExposure +=
          ((e.state === 'stall' ? Math.max(0.75, physExp) : physExp) - e.pendCoreExposure) * Math.min(1, edt * 15);
        const tgtTrack = clamp((trackX - e.x) / 110, -1, 1);
        e.pendOpticTrack += (tgtTrack - e.pendOpticTrack) * Math.min(1, edt * 13);
        e.pendOpticTight += (tgtOpticTight - e.pendOpticTight) * Math.min(1, edt * 14);
        e.pendShiver += (tgtShiver - e.pendShiver) * Math.min(1, edt * 14);

        // Update Sweep Veil, Shockwaves, and Steam Wisps
        for (let i = e.pendSweepVeil.length - 1; i >= 0; i--) {
          e.pendSweepVeil[i].life -= edt;
          if (e.pendSweepVeil[i].life <= 0) e.pendSweepVeil.splice(i, 1);
        }
        for (let i = e.pendSteamWisps.length - 1; i >= 0; i--) {
          const w = e.pendSteamWisps[i];
          w.x += w.vx * edt;
          w.y += w.vy * edt;
          w.r += w.grow * edt;
          w.life -= edt;
          if (w.life <= 0) e.pendSteamWisps.splice(i, 1);
        }
        for (let i = e.pendShockwaves.length - 1; i >= 0; i--) {
          const w = e.pendShockwaves[i];
          w.x += w.dir * w.speed * edt;
          const traveled = Math.abs(w.x - w.startX);
          w.alpha = clamp(1 - Math.pow(traveled / w.maxDist, 1.45), 0, 1);
          const colW = Math.floor(w.x / TILE_SIZE);
          const rowW = Math.floor((w.y - 6) / TILE_SIZE);
          if (!w.hitPlayer && Math.abs(p.x - w.x) < 18 && Math.abs(p.y + p.h * 0.5 - w.y) < 22 && p.dashTimer <= 0 && this.hasLineOfSight(w.x, w.y - 12, p.x, p.y)) {
            w.hitPlayer = true;
            this.damagePlayer(false);
          }
          if (traveled >= w.maxDist || this.isTileSolid(colW, rowW, false) || this.checkDynamicOrThinPointHit(w.x, w.y - 12, 2).hit) {
            e.pendShockwaves.splice(i, 1);
          }
        }

        // Compute live pivot, clutch core, and crescent bob world positions
        const pivX = e.x + e.pendPivotOx;
        const pivY = e.pendPivotY + e.pendPivotOy;
        const coreX = pivX;
        const coreY = pivY + 5.5 + e.pendClutchDrop;
        const armL = e.pendBaseArmLen + e.pendArmStretch;
        const bobX = pivX + Math.sin(e.pendTheta) * armL;
        const bobY = pivY + Math.cos(e.pendTheta) * armL;
        e.y = pivY;

        // Player collision with Pivot / Exposed Cyan Clutch Core
        const distCore = Math.hypot(p.x - coreX, p.y - coreY);
        const vulnerableCore = e.state === 'stall' || e.pendCoreExposure > 0.45;
        if (distCore < 32) {
          if (p.dashTimer > 0 && vulnerableCore && e.invulnTimer <= 0) {
            const pushDir = p.dashDirX !== 0 ? Math.sign(p.dashDirX) : p.x < coreX ? 1 : -1;
            e.hp -= 1;
            e.hitFlash = 0.24;
            e.invulnTimer = 0.42;
            e.pendChromaticTimer = 0.17;
            e.pendSweepVeil = [];
            e.pendPivotOvx += pushDir * 135;
            e.pendPivotOvy -= 44;
            e.pendCowlVel -= 95;
            e.pendClutchVel += 125;
            e.pendOmega = clamp(-pushDir * 9.0, -10.2, 10.2);
            e.pendArmStretchVel += 80;
            e.state = 'hit';
            e.timer = 0.82;

            p.dashTimer = 0;
            p.dashCd = 0;
            p.vx = -pushDir * 240;
            p.vy = p.gravDir * 120;
            p.invuln = Math.max(p.invuln, 0.55);
            this.hitstop = 0.075;
            this.trauma = Math.min(1, this.trauma + 0.6);
            this.audio?.pendulumCrit();
            this.addShockwave(coreX, coreY, 130, '#38f9d7', 460);
            this.spawnParticles(coreX, coreY, 26, '#38f9d7', 260, 0.48, 4.0, 10);
            this.spawnParticles(coreX, coreY, 12, '#ff3cac', 210, 0.36, 3.2, 0);

            if (e.hp <= 0) {
              e.alive = false;
              e.koTimer = 0.45;
              this.score += 700;
              this.audio?.destroy();
              this.addShockwave(coreX, coreY, 210, '#38f9d7', 520);
              this.showToast('Unit V-18 PENDULUM neutralized! (+700)');
            } else {
              this.showToast(`CRITIQUE ! Embrayage V-18 fracturé (${e.hp}/${e.maxHp} HP)`);
            }
          } else if (p.dashTimer > 0) {
            const pushDir = p.dashDirX !== 0 ? Math.sign(p.dashDirX) : p.x < pivX ? 1 : -1;
            e.pendPivotRipple = 1.0;
            e.pendPivotOvx += pushDir * 44;
            e.pendOmega = clamp(e.pendOmega - pushDir * 2.0, -8.5, 8.5);
            p.dashTimer = 0;
            p.vx = -pushDir * 280;
            p.vy = p.gravDir * 140;
            p.invuln = Math.max(p.invuln, 0.4);
            this.hitstop = 0.04;
            this.audio?.armoredParry();
            this.spawnParticles(pivX, pivY, 14, '#e8f8ff', 200, 0.32, 3.2, 30);
            this.showToast('BLINDÉ — Attendez DÉCROCHAGE (noyau cyan) pour frapper le pivot !');
          }
        }

        // Player collision with Crescent Scythe-Bob (armored on dash -> imparts real angular torque impulse!)
        const distBob = Math.hypot((p.x - bobX) * 0.85, p.y - bobY);
        if (distBob < 30 && e.alive) {
          if (p.dashTimer > 0) {
            const pushDir = p.dashDirX !== 0 ? Math.sign(p.dashDirX) : p.x < bobX ? 1 : -1;
            e.pendBobRipple = 1.0;
            e.pendBobVib = 1.0;
            e.pendOmega = clamp(e.pendOmega + pushDir * 4.6, -8.5, 8.5);
            e.pendArmStretchVel += 38;
            p.dashTimer = 0;
            p.vx = -pushDir * 300;
            p.vy = -170 * p.gravDir;
            p.invuln = Math.max(p.invuln, 0.42);
            this.hitstop = 0.045;
            this.trauma = Math.min(1, this.trauma + 0.3);
            this.audio?.armoredParry();
            this.spawnParticles(bobX, bobY, 16, '#f0abfc', 210, 0.34, 3.4, 30);
            this.showToast('BLINDÉ — Balancier repoussé ! Visez le noyau cyan au plafond !');
          } else if (this.hasLineOfSight(bobX, bobY, p.x, p.y)) {
            this.damagePlayer(false);
          }
        }
        continue;
      } else if (e.kind === 'glaive') {
        // UNIT R-29 · GLAIVE (Oblique Falcon-Chassis + Dynamic Boomerang-Glaive)
        const alerted = e.alertedTimer > 0;
        const trackX = alerted ? e.alertTargetX : p.x;
        const trackY = alerted ? e.alertTargetY : p.y;
        const dxP = trackX - e.x;
        const dyP = trackY - e.y;
        const distP = Math.hypot(dxP, dyP);
        const phase = Math.max(0, 4 - e.hp);

        const glaiveLos = this.hasLineOfSight(e.x, e.y, p.x, p.y);
        e.glaiveCritFlash = Math.max(0, e.glaiveCritFlash - edt * 1.8);
        if (glaiveLos || alerted) e.facing = dxP >= 0 ? 1 : -1;
        const tgtLookY = glaiveLos || alerted ? clamp((dyP * e.surface) / 180, -1, 1) : 0;
        e.glaiveLookY += (tgtLookY - e.glaiveLookY) * Math.min(1, edt * 9);

        // Helper: flip R-29 between floor & ceiling if valid opposite solid exists
        const tryFlipGlaiveSurface = () => {
          const colNow = clamp(Math.floor(e.x / TILE_SIZE), 1, this.level.cols - 2);
          const curRow = clamp(Math.floor(e.y / TILE_SIZE), 1, this.level.rows - 2);
          let foundSurfY: number | null = null;
          if (e.surface > 0) {
            for (let r = curRow - 1; r >= 0; r--) {
              if (this.tiles[r]?.[colNow] === TileType.SOLID) {
                foundSurfY = (r + 1) * TILE_SIZE;
                break;
              }
            }
          } else {
            for (let r = curRow + 1; r < this.level.rows; r++) {
              if (this.tiles[r]?.[colNow] === TileType.SOLID) {
                foundSurfY = r * TILE_SIZE;
                break;
              }
            }
          }
          if (foundSurfY !== null && Math.abs(foundSurfY - e.floorY) >= TILE_SIZE * 2) {
            const newSurf: 1 | -1 = e.surface > 0 ? -1 : 1;
            const sRow = newSurf > 0 ? Math.floor(foundSurfY / TILE_SIZE) : Math.max(0, Math.floor(foundSurfY / TILE_SIZE) - 1);
            const aRow = newSurf > 0 ? Math.max(0, sRow - 1) : Math.min(this.level.rows - 1, sRow + 1);
            if (this.tiles[aRow]?.[colNow] !== TileType.SOLID) {
              e.surface = newSurf;
              e.floorY = foundSurfY;
              let minC = colNow;
              let maxC = colNow;
              while (minC > 1 && this.tiles[sRow]?.[minC - 1] === TileType.SOLID && this.tiles[aRow]?.[minC - 1] !== TileType.SOLID) minC--;
              while (maxC < this.level.cols - 2 && this.tiles[sRow]?.[maxC + 1] === TileType.SOLID && this.tiles[aRow]?.[maxC + 1] !== TileType.SOLID) maxC++;
              e.homeMinX = minC * TILE_SIZE + 28;
              e.homeMaxX = (maxC + 1) * TILE_SIZE - 28;
              this.spawnParticles(e.x, e.y, 12, '#e040fb', 150, 0.3, 3.0, 0);
            }
          }
        };

        // Smooth capped surface y anchoring (anti-snap glide during floor<->ceiling flips)
        const desiredY = e.surface > 0 ? e.floorY - 20 : e.floorY + 20;
        const [, gy] = this.moveTowards2D(e.x, e.y, e.x, desiredY, 7.5, 220, edt);
        e.y = gy;

        let tgtCradle = e.glaiveArmed ? 0 : 4.2;
        let tgtLean = tgtLookY * 0.12;

        if (e.state === 'ready') {
          e.glaiveArmed = true;
          e.glaiveCharge = Math.max(0, e.glaiveCharge - edt * 4);
          // Maintain tactical spacing along host surface (capped anti-snap speed)
          const idealDist = 235;
          let desiredX = e.baseX;
          if (distP < 560 && (alerted || glaiveLos)) {
            const awaySide = dxP > 0 ? -1 : 1;
            desiredX = clamp(trackX + awaySide * idealDist, e.homeMinX, e.homeMaxX);
          }
          const stepVx = clamp((desiredX - e.x) * 2.4, -145, 145);
          e.vx += (stepVx - e.vx) * Math.min(1, edt * 6);
          e.x = clamp(e.x + e.vx * edt, e.homeMinX, e.homeMaxX);

          e.timer -= edt;
          if (e.timer <= 0 && ((distP < 560 && glaiveLos) || alerted)) {
            e.state = 'windup';
            e.timer = Math.max(0.38, 0.48 - phase * 0.03);
            e.glaiveLeanVel -= 2.8;
          }
        } else if (e.state === 'windup') {
          e.vx *= Math.exp(-edt * 10);
          e.glaiveCharge = clamp(1 - e.timer / 0.48, 0, 1);
          tgtLean = -0.24;
          tgtCradle = 1.8;
          e.timer -= edt;
          if (e.timer <= 0) {
            // Launch Boomerang Volley!
            e.state = 'guiding';
            e.glaiveArmed = false;
            e.glaiveCharge = 0;
            e.glaiveRepositionDone = false;
            e.glaiveDartTimer = 0.72;
            e.glaiveCradleVel += 220;
            e.glaiveLeanVel -= 3.6;

            const spawnBoomerang = (curveSign: 1 | -1, reachMult: number, extraScale: number, delay: number) => {
              const dirX = trackX >= e.x ? 1 : -1;
              const rawReach = clamp(Math.abs(trackX - e.x) + (75 + phase * 18) * reachMult, 175, 420);
              const worldW = this.level.cols * TILE_SIZE;
              const worldH = this.level.rows * TILE_SIZE;
              const apexX = clamp(e.x + dirX * rawReach, TILE_SIZE + 36, worldW - TILE_SIZE - 36);
              const apexY = clamp(trackY + curveSign * 24, TILE_SIZE + 36, worldH - TILE_SIZE - 36);
              const ctrlX = (e.x + apexX) * 0.52;
              const ctrlY = clamp((e.y + apexY) * 0.5 + curveSign * 115, TILE_SIZE + 30, worldH - TILE_SIZE - 30);

              e.glaiveBoomerangs.push({
                x: e.x,
                y: e.y,
                startX: e.x,
                startY: e.y,
                ctrlX,
                ctrlY,
                apexX,
                apexY,
                vx: 0,
                vy: 0,
                curveSign,
                scale: extraScale,
                spin: 0,
                state: delay > 0 ? 'DELAY' : 'OUTBOUND',
                delayTimer: delay,
                t: 0,
                outDur: Math.max(0.58, 0.78 - phase * 0.05),
                apexTimer: Math.max(0.32, 0.44 - phase * 0.03),
                apexNotified: false,
                retDur: Math.max(0.64, 0.86 - phase * 0.05),
                retCtrlOffset: -curveSign * 118,
                isCyan: false,
                freezeTimer: 0,
                freezeMax: 2.8,
                life: 3.5,
                trail: [],
              });
            };

            const defaultCurve: 1 | -1 = e.surface > 0 ? -1 : 1;
            if (phase === 0) {
              spawnBoomerang(defaultCurve, 1.0, 1.0, 0);
            } else if (phase === 1) {
              spawnBoomerang(defaultCurve, 1.05, 1.04, 0);
            } else if (phase === 2) {
              spawnBoomerang(-1, 1.05, 1.02, 0);
              spawnBoomerang(1, 0.96, 1.02, 0.26);
            } else {
              spawnBoomerang(-1, 1.12, 1.16, 0);
              spawnBoomerang(1, 1.04, 1.16, 0.22);
            }
            this.audio?.glaiveThrow(phase >= 2);
          }
        } else if (e.state === 'guiding') {
          e.vx *= Math.exp(-edt * 6);
          // Phase 2+: Flip surface once mid-flight to bend return curve + fire a feather dart
          if (phase >= 1 && !e.glaiveRepositionDone && e.glaiveBoomerangs.some((b) => b.state === 'APEX' || b.state === 'RETURN')) {
            e.glaiveRepositionDone = true;
            tryFlipGlaiveSurface();
          }
          if (phase >= 1 && e.glaiveBoomerangs.length > 0) {
            e.glaiveDartTimer -= edt;
            if (e.glaiveDartTimer <= 0 && distP < 540) {
              e.glaiveDartTimer = 1.45;
              const dLen = Math.hypot(dxP, dyP) || 1;
              e.glaiveDarts.push({
                x: e.x + e.facing * 16,
                y: e.y - e.surface * 6,
                vx: (dxP / dLen) * 340,
                vy: (dyP / dLen) * 340,
                life: 1.9,
                trail: [],
              });
              this.audio?.glaiveDart();
            }
          }
          if (e.glaiveBoomerangs.length === 0) {
            e.glaiveArmed = true;
            e.state = 'ready';
            e.timer = Math.max(0.58, 0.96 - phase * 0.1);
          }
        } else if (e.state === 'stun') {
          tgtLean = 0.25;
          tgtCradle = 6.0;
          e.timer -= edt;
          if (e.timer <= 0) {
            e.glaiveArmed = e.glaiveBoomerangs.length === 0;
            e.state = e.glaiveArmed ? 'ready' : 'guiding';
            e.timer = 0.65;
          }
        }

        // Update damped springs for cradle & lean
        e.glaiveCradleVel += ((tgtCradle - e.glaiveCradleSpread) * 210 - e.glaiveCradleVel * 12) * edt;
        e.glaiveCradleSpread = clamp(e.glaiveCradleSpread + e.glaiveCradleVel * edt, -2, 11);
        e.glaiveLeanVel += ((tgtLean - e.glaiveLean) * 160 - e.glaiveLeanVel * 12) * edt;
        e.glaiveLean = clamp(e.glaiveLean + e.glaiveLeanVel * edt, -0.5, 0.5);

        // Update Feather Darts
        for (let i = e.glaiveDarts.length - 1; i >= 0; i--) {
          const dart = e.glaiveDarts[i];
          dart.x += dart.vx * edt;
          dart.y += dart.vy * edt;
          dart.life -= edt;
          dart.trail.unshift({ x: dart.x, y: dart.y });
          if (dart.trail.length > 7) dart.trail.pop();
          const dc = Math.floor(dart.x / TILE_SIZE);
          const dr = Math.floor(dart.y / TILE_SIZE);
          if (Math.hypot(p.x - dart.x, p.y - dart.y) < 17 && p.dashTimer <= 0) {
            this.damagePlayer(false);
            e.glaiveDarts.splice(i, 1);
            continue;
          }
          const dynDartHit = this.checkDynamicOrThinPointHit(dart.x, dart.y, 3);
          if (dart.life <= 0 || this.isTileSolid(dc, dr, false) || dynDartHit.hit) {
            if (dynDartHit.hit) this.emitBlockSparks(dart.x, dart.y, dynDartHit.color);
            e.glaiveDarts.splice(i, 1);
          }
        }

        // Update Boomerangs
        for (let i = e.glaiveBoomerangs.length - 1; i >= 0; i--) {
          const bm = e.glaiveBoomerangs[i];
          if (bm.state === 'DELAY') {
            bm.delayTimer -= edt;
            bm.x = e.x;
            bm.y = e.y;
            bm.startX = e.x;
            bm.startY = e.y;
            if (bm.delayTimer <= 0) {
              bm.state = 'OUTBOUND';
              this.audio?.glaiveThrow(true);
            }
            continue;
          }

          if (bm.state === 'OUTBOUND') {
            bm.t += edt / bm.outDur;
            const u = clamp(bm.t, 0, 1);
            const ease = 1 - Math.pow(1 - u, 1.55);
            const inv = 1 - ease;
            const nxB = inv * inv * bm.startX + 2 * inv * ease * bm.ctrlX + ease * ease * bm.apexX;
            const nyB = inv * inv * bm.startY + 2 * inv * ease * bm.ctrlY + ease * ease * bm.apexY;
            const dynBmHit = this.checkDynamicOrThinPointHit(nxB, nyB, 6);
            if (this.isTileSolid(Math.floor(nxB / TILE_SIZE), Math.floor(nyB / TILE_SIZE), false) || dynBmHit.hit) {
              bm.state = 'APEX';
              bm.isCyan = true;
              bm.apexTimer = Math.min(bm.apexTimer, 0.25);
              if (dynBmHit.hit) this.emitBlockSparks(bm.x, bm.y, dynBmHit.color);
              this.spawnParticles(bm.x, bm.y, 6, '#38f9d7', 110, 0.22, 2.6, 0);
            } else {
              bm.x = nxB;
              bm.y = nyB;
            }
            bm.spin -= edt * 22;
            bm.isCyan = u > 0.84;
            bm.trail.unshift({ x: bm.x, y: bm.y });
            if (bm.trail.length > 12) bm.trail.pop();
            if (bm.t >= 1) {
              bm.state = 'APEX';
              bm.isCyan = true;
              if (!bm.apexNotified) {
                bm.apexNotified = true;
                this.audio?.glaiveApex();
                this.addShockwave(bm.x, bm.y, 44, '#38f9d7', 260);
              }
            }
          } else if (bm.state === 'APEX') {
            bm.isCyan = true;
            bm.spin -= edt * 11;
            bm.apexTimer -= edt;
            bm.trail.unshift({ x: bm.x, y: bm.y });
            if (bm.trail.length > 8) bm.trail.pop();
            if (bm.apexTimer <= 0) {
              bm.state = 'RETURN';
              bm.t = 0;
              bm.startX = bm.x;
              bm.startY = bm.y;
            }
          } else if (bm.state === 'RETURN') {
            bm.t += edt / bm.retDur;
            const u = clamp(bm.t, 0, 1);
            const ease = Math.pow(u, 1.25);
            const inv = 1 - ease;
            const rcX = (bm.startX + e.x) * 0.5;
            const rcY = (bm.startY + e.y) * 0.5 + bm.retCtrlOffset;
            bm.x = inv * inv * bm.startX + 2 * inv * ease * rcX + ease * ease * e.x;
            bm.y = inv * inv * bm.startY + 2 * inv * ease * rcY + ease * ease * e.y;
            bm.spin -= edt * 20;
            bm.isCyan = u < 0.45;
            bm.trail.unshift({ x: bm.x, y: bm.y });
            if (bm.trail.length > 12) bm.trail.pop();
            if (u >= 0.96 || Math.hypot(bm.x - e.x, bm.y - e.y) < 22) {
              this.audio?.glaiveCatch();
              e.glaiveCradleVel -= 140;
              e.glaiveBoomerangs.splice(i, 1);
              continue;
            }
          } else if (bm.state === 'FROZEN') {
            bm.isCyan = true;
            bm.freezeTimer -= edt;
            if (bm.freezeTimer <= 0) {
              bm.state = 'RETURN';
              bm.t = 0;
              bm.startX = bm.x;
              bm.startY = bm.y;
            }
          } else if (bm.state === 'DEFLECTED') {
            bm.isCyan = true;
            // Mild homing onto R-29 so deflected blade always feels super crisp!
            const hdx = e.x - bm.x;
            const hdy = e.y - bm.y;
            const hlen = Math.hypot(hdx, hdy) || 1;
            const spd = Math.hypot(bm.vx, bm.vy) || 1180;
            bm.vx = (hdx / hlen) * spd;
            bm.vy = (hdy / hlen) * spd;
            bm.x += bm.vx * edt;
            bm.y += bm.vy * edt;
            bm.spin -= edt * 32;
            bm.life -= edt;
            bm.trail.unshift({ x: bm.x, y: bm.y });
            if (bm.trail.length > 14) bm.trail.pop();

            if (Math.hypot(bm.x - e.x, bm.y - e.y) < 30 && e.invulnTimer <= 0) {
              // RETOUR CRITIQUE! R-29 sliced by its own boomerang!
              e.hp -= 1;
              e.hitFlash = 0.24;
              e.glaiveCritFlash = 1.0;
              e.invulnTimer = 0.35;
              e.state = 'stun';
              e.timer = 0.62;
              e.glaiveCradleVel += 340;
              e.glaiveLeanVel += 4.6;
              e.glaiveBoomerangs.splice(i, 1);
              e.glaiveDarts = [];

              this.hitstop = 0.075;
              this.trauma = Math.min(1, this.trauma + 0.65);
              this.audio?.glaiveCrit();
              this.addShockwave(e.x, e.y, 145, '#38f9d7', 480);
              this.spawnParticles(e.x, e.y, 28, '#38f9d7', 270, 0.5, 4.0, 0);
              this.spawnParticles(e.x, e.y, 14, '#ff3cac', 210, 0.38, 3.2, 0);

              if (e.hp <= 0) {
                e.alive = false;
                e.koTimer = 0.45;
                this.score += 750;
                this.audio?.destroy();
                this.addShockwave(e.x, e.y, 220, '#38f9d7', 540);
                this.showToast('Unit R-29 GLAIVE neutralized! (+750)');
              } else {
                tryFlipGlaiveSurface();
                this.showToast(`RETOUR CRITIQUE ! R-29 tranché (${e.hp}/${e.maxHp} HP)`);
              }
              continue;
            }
            if (bm.life <= 0) {
              e.glaiveBoomerangs.splice(i, 1);
              continue;
            }
          }

          // Player interaction with flying Boomerang
          if (bm.state !== 'DEFLECTED' && e.alive) {
            const distB = Math.hypot(p.x - bm.x, p.y - bm.y);
            if (distB < 28 * bm.scale) {
              const deflectable = bm.isCyan || bm.state === 'APEX' || bm.state === 'FROZEN';
              if (p.dashTimer > 0 && deflectable) {
                const bdx = e.x - bm.x;
                const bdy = e.y - bm.y;
                const blen = Math.hypot(bdx, bdy) || 1;
                bm.state = 'DEFLECTED';
                bm.isCyan = true;
                bm.vx = (bdx / blen) * 1180;
                bm.vy = (bdy / blen) * 1180;
                bm.life = 1.05;
                bm.trail = [{ x: bm.x, y: bm.y }];
                p.dashCd = 0;
                p.invuln = Math.max(p.invuln, 0.46);
                this.hitstop = 0.055;
                this.trauma = Math.min(1, this.trauma + 0.38);
                this.audio?.glaiveDeflect();
                this.addShockwave(bm.x, bm.y, 64, '#38f9d7', 400);
                this.spawnParticles(bm.x, bm.y, 18, '#38f9d7', 240, 0.38, 3.4, 0);
                this.showToast('RETOUR CYAN !');
              } else if (bm.state !== 'FROZEN' && p.dashTimer <= 0 && this.hasLineOfSight(bm.x, bm.y, p.x, p.y)) {
                this.damagePlayer(false);
              }
            }
          }
        }

        // Player body collision with R-29 GLAIVE (armored chassis -> BLINDÉ!)
        if (e.alive && Math.hypot(p.x - e.x, p.y - e.y) < e.radius + 15) {
          if (p.dashTimer > 0) {
            const away = p.x >= e.x ? 1 : -1;
            p.dashTimer = 0;
            p.vx = away * 310;
            p.vy = -170 * p.gravDir;
            p.invuln = Math.max(p.invuln, 0.42);
            e.glaiveCradleVel -= 180;
            e.glaiveLeanVel += away * 3.2;
            this.hitstop = 0.045;
            this.audio?.armoredParry();
            this.spawnParticles(e.x, e.y, 14, '#95addb', 200, 0.32, 3.2, 30);
            this.showToast('BLINDÉ — Renvoyez son Boomerang CYAN (Dash [Shift] ou Magnet [X/V]) !');
          } else if (this.hasLineOfSight(e.x, e.y, p.x, p.y)) {
            this.damagePlayer(false);
          }
        }
        continue;
      } else if (e.kind === 'dredge') {
        // UNIT D-30 · DREDGE (Sub-Surface Hydrodynamic Shark + Ballistic Breaches + Depth Mines)
        const alerted = e.alertedTimer > 0;
        const trackX = alerted ? e.alertTargetX : p.x;
        const trackY = alerted ? e.alertTargetY : p.y;
        const dxP = trackX - e.x;
        const dyP = trackY - e.y;
        const distP = Math.hypot(dxP, dyP);
        const phase = Math.max(0, 4 - e.hp);

        const dredgeLos = this.hasLineOfSight(e.x, e.dredgeSurfaceY - e.surface * 18, p.x, p.y);
        e.dredgeCritFlash = Math.max(0, e.dredgeCritFlash - edt * 1.8);

        const spawnDredgeSplash = (cx: number, surfY: number, surfDir: 1 | -1) => {
          const spd = 310 + phase * 36;
          e.dredgeSplashWaves.push(
            { x: cx - 16, y: surfY - surfDir * 8, vx: -spd, gDir: surfDir, life: 1.05, maxLife: 1.05, pts: [] },
            { x: cx + 16, y: surfY - surfDir * 8, vx: spd, gDir: surfDir, life: 1.05, maxLife: 1.05, pts: [] }
          );
        };

        const scoreDredgeCrit = (viaSlam: boolean) => {
          e.hp -= 1;
          e.hitFlash = 0.24;
          e.dredgeCritFlash = 1.0;
          e.invulnTimer = 0.42;
          e.state = 'stun_recover';
          e.timer = 0.72;
          e.vx = 0;
          e.vy = 0;
          e.dredgeFinVel += 380;
          e.dredgeTailVel += 260;
          e.dredgeSplashWaves = [];
          e.dredgeCrossBlasts = [];

          this.hitstop = 0.08;
          this.trauma = Math.min(1, this.trauma + 0.68);
          this.audio?.dredgeCrit();
          this.addShockwave(e.x, e.y, 155, '#38f9d7', 480);
          this.spawnParticles(e.x, e.y, 30, '#38f9d7', 270, 0.5, 4.0, 0);
          this.spawnParticles(e.x, e.y, 14, '#ff3cac', 220, 0.38, 3.2, 0);

          if (e.hp <= 0) {
            e.alive = false;
            e.koTimer = 0.45;
            this.score += 800;
            this.audio?.destroy();
            this.addShockwave(e.x, e.y, 230, '#38f9d7', 540);
            this.showToast('Unit D-30 DREDGE neutralized! (+800)');
          } else {
            this.showToast(
              viaSlam
                ? `ÉCRASEMENT CRITIQUE ! D-30 fracassé (${e.hp}/${e.maxHp} HP)`
                : `INTERCEPTION CRITIQUE ! Quille D-30 tranchée (${e.hp}/${e.maxHp} HP)`
            );
          }
        };

        const tgtTail = e.state === 'frozen_air' ? 0 : Math.sin(this.worldTime * (e.state === 'breach' ? 14 : 7.5)) * 5.2;
        const tgtFin = e.state === 'frozen_air' ? 4.8 : e.state === 'stun_recover' ? 6.5 : 0;
        e.dredgeTailVel += ((tgtTail - e.dredgeTailWag) * 180 - e.dredgeTailVel * 10) * edt;
        e.dredgeTailWag = clamp(e.dredgeTailWag + e.dredgeTailVel * edt, -10, 10);
        e.dredgeFinVel += ((tgtFin - e.dredgeFinFlare) * 210 - e.dredgeFinVel * 12) * edt;
        e.dredgeFinFlare = clamp(e.dredgeFinFlare + e.dredgeFinVel * edt, -4, 12);

        if (e.state === 'swim') {
          const swimSpd = 195 + phase * 26;
          if (Math.abs(e.vx) < 40) e.vx = e.facing * swimSpd;
          else e.vx = Math.sign(e.vx) * swimSpd;
          e.x += e.vx * edt;
          if (e.x <= e.homeMinX) {
            e.x = e.homeMinX;
            e.vx = Math.abs(swimSpd);
          } else if (e.x >= e.homeMaxX) {
            e.x = e.homeMaxX;
            e.vx = -Math.abs(swimSpd);
          }
          e.facing = e.vx >= 0 ? 1 : -1;
          e.y = e.dredgeSurfaceY + e.surface * 8;
          e.dredgeAngle = e.vx >= 0 ? 0 : Math.PI;
          e.dredgeFlipY = e.surface > 0 ? (e.vx >= 0 ? 1 : -1) : e.vx >= 0 ? -1 : 1;

          e.dredgeTrail.unshift({ x: e.x, y: e.dredgeSurfaceY - e.surface * 3 });
          if (e.dredgeTrail.length > 10) e.dredgeTrail.pop();

          // Drop Depth Mines periodically while patrolling near player (with LOS or alerted)
          if ((distP < 540 && dredgeLos) || alerted) {
            e.dredgeMineTimer -= edt;
            if (e.dredgeMineTimer <= 0 && e.dredgeMines.length < 2) {
              e.dredgeMineTimer = Math.max(1.7, 2.5 - phase * 0.2);
              const mStartY = e.dredgeSurfaceY - e.surface * 22;
              const targetX = clamp((e.x + trackX) * 0.5, e.homeMinX + 24, e.homeMaxX - 24);
              const targetY =
                e.dredgeOppSurfaceY !== null
                  ? (e.dredgeSurfaceY + e.dredgeOppSurfaceY) * 0.5 + (Math.random() - 0.5) * 44
                  : e.dredgeSurfaceY - e.surface * 105;
              e.dredgeMines.push({
                x: e.x,
                y: mStartY,
                vx: (targetX - e.x) * 1.35,
                vy: (targetY - mStartY) * 1.35,
                rot: 0,
                state: 'HOSTILE',
                timer: 3.1,
                maxTimer: 3.1,
                freezeTimer: 0,
                freezeMax: 2.9,
                life: 3.1,
                trail: [],
              });
            }
          }

          e.timer -= edt;
          if (e.timer <= 0 && ((distP < 500 && dredgeLos) || alerted)) {
            e.state = 'telegraph';
            e.dredgeTelegraphMax = Math.max(0.42, 0.56 - phase * 0.04);
            e.timer = e.dredgeTelegraphMax;
            e.dredgeTelegraphX = clamp(trackX, e.homeMinX + 24, e.homeMaxX - 24);
            e.dredgeBreachChainLeft = phase === 0 ? 1 : phase <= 2 ? 2 : 3;
            this.audio?.dredgeSonar();
          }
        } else if (e.state === 'telegraph') {
          e.x += clamp((e.dredgeTelegraphX - e.x) * 6.5, -240, 240) * edt;
          e.y = e.dredgeSurfaceY + e.surface * 9;
          e.timer -= edt;
          if (e.timer <= 0) {
            e.state = 'breach';
            const breachSpd = 540 + phase * 48;
            const leadX = clamp(trackX - e.x, -180, 180);
            e.vx = leadX * 1.35;
            e.vy = -e.surface * breachSpd;
            e.dredgeFinVel += 180;
            e.dredgeTrail = [{ x: e.x, y: e.y }];
            spawnDredgeSplash(e.x, e.dredgeSurfaceY, e.surface);
            this.spawnParticles(e.x, e.dredgeSurfaceY, 16, '#ff3cac', 200, 0.34, 3.2, 160);
            this.audio?.dredgeBreach(phase >= 2);
          }
        } else if (e.state === 'breach') {
          // Mild ballistic gravity pulling back toward host surface if no ceiling above
          const gravPull = e.dredgeOppSurfaceY === null ? 720 * e.surface : 210 * e.surface;
          e.vy += gravPull * edt;
          e.x += e.vx * edt;
          e.y += e.vy * edt;
          const colB = Math.floor(e.x / TILE_SIZE);
          const rowB = Math.floor(e.y / TILE_SIZE);
          if (this.isTileSolid(colB, rowB, false)) {
            // Re-check whether we plunged into a ceiling/floor surface
            e.vx *= -0.5;
          }
          e.dredgeAngle = Math.atan2(e.vy, e.vx || 1);
          e.dredgeFlipY = Math.cos(e.dredgeAngle) < 0 ? -1 : 1;
          e.dredgeTrail.unshift({ x: e.x, y: e.y });
          if (e.dredgeTrail.length > 13) e.dredgeTrail.pop();

          // Detect plunge into opposite solid surface OR dive back into origin surface
          const reachedOpp =
            e.dredgeOppSurfaceY !== null &&
            ((e.surface > 0 && e.vy < 0 && e.y <= e.dredgeOppSurfaceY + 10) ||
              (e.surface < 0 && e.vy > 0 && e.y >= e.dredgeOppSurfaceY - 10));
          const returnedHome =
            (e.surface > 0 && e.vy > 0 && e.y >= e.dredgeSurfaceY - 6) ||
            (e.surface < 0 && e.vy < 0 && e.y <= e.dredgeSurfaceY + 6);

          if (reachedOpp || returnedHome) {
            if (reachedOpp && e.dredgeOppSurfaceY !== null) {
              const oldSurfY = e.dredgeSurfaceY;
              e.dredgeSurfaceY = e.dredgeOppSurfaceY;
              e.dredgeOppSurfaceY = oldSurfY;
              e.surface = (e.surface * -1) as 1 | -1;
            }
            e.y = e.dredgeSurfaceY + e.surface * 8;
            e.floorY = e.dredgeSurfaceY;
            e.x = clamp(e.x, e.homeMinX, e.homeMaxX);
            e.vy = 0;
            spawnDredgeSplash(e.x, e.dredgeSurfaceY, e.surface);
            this.audio?.dredgeDive();
            e.dredgeBreachChainLeft -= 1;
            if (e.dredgeBreachChainLeft > 0) {
              e.state = 'telegraph';
              e.dredgeTelegraphMax = Math.max(0.36, 0.48 - phase * 0.03);
              e.timer = e.dredgeTelegraphMax;
              e.dredgeTelegraphX = clamp(trackX, e.homeMinX + 24, e.homeMaxX - 24);
              this.audio?.dredgeSonar();
            } else {
              e.state = 'swim';
              e.returnGraceTimer = 0.45;
              e.timer = Math.max(0.9, 1.45 - phase * 0.14);
              e.vx = (dxP >= 0 ? 1 : -1) * (195 + phase * 26);
            }
          }
        } else if (e.state === 'frozen_air') {
          e.vx = 0;
          e.vy = 0;
          e.dredgeFreezeTimer -= edt;
          if (e.dredgeFreezeTimer <= 0) {
            // Thaw and dive back into host surface
            e.state = 'breach';
            e.dredgeBreachChainLeft = 1;
            e.vy = e.surface * 420;
            e.vx = (dxP >= 0 ? 1 : -1) * 90;
          }
        } else if (e.state === 'magnet_slam') {
          e.y += e.vy * edt;
          e.dredgeTrail.unshift({ x: e.x, y: e.y });
          if (e.dredgeTrail.length > 14) e.dredgeTrail.pop();
          const hitOwn =
            (e.dredgeSlamDirY > 0 && e.surface === 1 && e.y >= e.dredgeSurfaceY - 12) ||
            (e.dredgeSlamDirY < 0 && e.surface === -1 && e.y <= e.dredgeSurfaceY + 12);
          const hitOpp =
            e.dredgeOppSurfaceY !== null &&
            ((e.dredgeSlamDirY < 0 && e.surface === 1 && e.y <= e.dredgeOppSurfaceY + 12) ||
              (e.dredgeSlamDirY > 0 && e.surface === -1 && e.y >= e.dredgeOppSurfaceY - 12));
          const colS = Math.floor(e.x / TILE_SIZE);
          const rowS = Math.floor((e.y + e.dredgeSlamDirY * 16) / TILE_SIZE);
          if (hitOwn || hitOpp || this.isTileSolid(colS, rowS, false)) {
            if (hitOpp && e.dredgeOppSurfaceY !== null && !hitOwn) {
              const oldY = e.dredgeSurfaceY;
              e.dredgeSurfaceY = e.dredgeOppSurfaceY;
              e.dredgeOppSurfaceY = oldY;
              e.surface = (e.surface * -1) as 1 | -1;
            }
            e.y = e.dredgeSurfaceY - e.surface * 10;
            scoreDredgeCrit(true);
          }
        } else if (e.state === 'stun_recover') {
          e.timer -= edt;
          const [, ry] = this.moveTowards2D(e.x, e.y, e.x, e.dredgeSurfaceY + e.surface * 8, 4.8, 175, edt);
          e.y = ry;
          if (e.timer <= 0) {
            e.state = 'swim';
            e.returnGraceTimer = 0.45;
            e.timer = Math.max(0.85, 1.3 - phase * 0.12);
            e.vx = (dxP >= 0 ? 1 : -1) * (195 + phase * 26);
          }
        }

        // Update Cross Blasts
        for (let i = e.dredgeCrossBlasts.length - 1; i >= 0; i--) {
          const cb = e.dredgeCrossBlasts[i];
          cb.life -= edt;
          if (
            !cb.isCyan &&
            cb.life > cb.maxLife * 0.45 &&
            p.dashTimer <= 0 &&
            this.hasLineOfSight(cb.x, cb.y, p.x, p.y) &&
            ((Math.abs(p.x - cb.x) < 74 && Math.abs(p.y - cb.y) < 18) ||
              (Math.abs(p.y - cb.y) < 74 && Math.abs(p.x - cb.x) < 18))
          ) {
            this.damagePlayer(false);
          }
          if (cb.life <= 0) e.dredgeCrossBlasts.splice(i, 1);
        }

        // Update Surface Splash Waves
        for (let i = e.dredgeSplashWaves.length - 1; i >= 0; i--) {
          const sw = e.dredgeSplashWaves[i];
          sw.x += sw.vx * edt;
          sw.life -= edt;
          sw.pts.unshift({ x: sw.x, y: sw.y });
          if (sw.pts.length > 8) sw.pts.pop();
          const sc = Math.floor(sw.x / TILE_SIZE);
          const sr = Math.floor(sw.y / TILE_SIZE);
          if (Math.hypot(p.x - sw.x, p.y - sw.y) < 20 && p.dashTimer <= 0) {
            this.damagePlayer(false);
            e.dredgeSplashWaves.splice(i, 1);
            continue;
          }
          const dynSplashHit = this.checkDynamicOrThinPointHit(sw.x, sw.y, 4);
          if (sw.life <= 0 || this.isTileSolid(sc, sr, false) || dynSplashHit.hit) {
            if (dynSplashHit.hit) this.emitBlockSparks(sw.x, sw.y, dynSplashHit.color);
            e.dredgeSplashWaves.splice(i, 1);
          }
        }

        // Update Depth Mines
        for (let i = e.dredgeMines.length - 1; i >= 0; i--) {
          const m = e.dredgeMines[i];
          m.rot += edt * (m.state === 'FROZEN' ? 0.5 : 2.6);
          if (m.state === 'HOSTILE') {
            m.x += m.vx * edt;
            m.y += m.vy * edt;
            m.vx *= Math.exp(-edt * 2.2);
            m.vy *= Math.exp(-edt * 2.2);
            m.timer -= edt;
            if (m.timer <= 0 || Math.hypot(p.x - m.x, p.y - m.y) < 24) {
              e.dredgeCrossBlasts.push({ x: m.x, y: m.y, life: 0.34, maxLife: 0.34, isCyan: false });
              this.audio?.dredgeMineBlast(false);
              this.spawnParticles(m.x, m.y, 16, '#ff3cac', 220, 0.38, 3.4, 0);
              e.dredgeMines.splice(i, 1);
            }
          } else if (m.state === 'FROZEN') {
            m.freezeTimer -= edt;
            if (m.freezeTimer <= 0) {
              m.state = 'HOSTILE';
              m.timer = 1.6;
            }
          } else if (m.state === 'MAGNETIZED') {
            // Homing cyan torpedo straight into D-30 Dredge!
            const hdx = e.x - m.x;
            const hdy = e.y - m.y;
            const hlen = Math.hypot(hdx, hdy) || 1;
            m.vx = (hdx / hlen) * 1140;
            m.vy = (hdy / hlen) * 1140;
            m.x += m.vx * edt;
            m.y += m.vy * edt;
            m.life -= edt;
            m.trail.unshift({ x: m.x, y: m.y });
            if (m.trail.length > 10) m.trail.pop();

            if (Math.hypot(m.x - e.x, m.y - e.y) < 34) {
              e.dredgeCrossBlasts.push({ x: m.x, y: m.y, life: 0.38, maxLife: 0.38, isCyan: true });
              this.audio?.dredgeMineBlast(true);
              this.spawnParticles(e.x, e.y, 24, '#38f9d7', 240, 0.44, 3.8, 0);
              e.dredgeMines.splice(i, 1);
              if (e.state === 'swim' || e.state === 'telegraph') {
                // Blast submerged D-30 straight out into mid-air frozen stasis!
                e.state = 'frozen_air';
                e.y = e.dredgeSurfaceY - e.surface * 96;
                e.vx = 0;
                e.vy = 0;
                e.dredgeAngle = -0.3 * e.surface;
                e.dredgeFreezeTimer = 2.6;
                e.dredgeFreezeMax = 2.6;
                e.dredgeFinVel += 280;
                this.trauma = Math.min(1, this.trauma + 0.45);
                this.addShockwave(e.x, e.y, 110, '#38f9d7', 420);
                this.showToast('EXPULSÉ EN VOL ! Utilisez Magnet [X/V] ou Dash [Shift] sur D-30 !');
              } else if (e.invulnTimer <= 0) {
                scoreDredgeCrit(false);
              }
              continue;
            }
            if (m.life <= 0) e.dredgeMines.splice(i, 1);
          }
        }

        // Player collision with D-30 DREDGE body / fin
        if (e.alive && Math.hypot(p.x - e.x, p.y - e.y) < 30) {
          const exposedBelly = e.state === 'breach' || e.state === 'frozen_air';
          if (p.dashTimer > 0 && exposedBelly && e.invulnTimer <= 0) {
            p.dashCd = 0;
            p.invuln = Math.max(p.invuln, 0.55);
            p.vx = -p.dashDirX * 220;
            p.vy = -160 * p.gravDir;
            p.dashTimer = 0;
            scoreDredgeCrit(false);
          } else if (p.dashTimer > 0) {
            const away = p.x >= e.x ? 1 : -1;
            p.dashTimer = 0;
            p.vx = away * 310;
            p.vy = -175 * p.gravDir;
            p.invuln = Math.max(p.invuln, 0.42);
            e.dredgeFinVel -= 180;
            this.hitstop = 0.045;
            this.audio?.armoredParry();
            this.spawnParticles(e.x, e.dredgeSurfaceY - e.surface * 10, 14, '#95addb', 200, 0.32, 3.2, 30);
            this.showToast('BLINDÉ — Attendez la Percée (ventre cyan) ou Freeze [E] !');
          } else if (e.state !== 'frozen_air' && e.state !== 'stun_recover' && this.hasLineOfSight(e.x, e.y, p.x, p.y)) {
            this.damagePlayer(false);
          }
        }
        continue;
      }

      // Apply belt carry to any grounded hostile enemy standing on a Conveyor
      this.applyConveyorToEnemy(e, edt);

      // Player collision with enemy (including multi-segment hit check for W-15 Coil)
      let hitEnemy = Math.hypot(p.x - e.x, p.y - e.y) < e.radius + 17;
      let coilHitSegIdx = 0;
      if (e.kind === 'coil' && e.coilSegs.length === 5) {
        hitEnemy = false;
        let bestDist = Infinity;
        for (let i = 0; i < e.coilSegs.length; i++) {
          const segR = i === 0 ? 18 : i === 4 ? 14 : 15;
          const d = Math.hypot(p.x - e.coilSegs[i].x, p.y - e.coilSegs[i].y);
          if (d < segR + 16 && d < bestDist) {
            bestDist = d;
            hitEnemy = true;
            coilHitSegIdx = i;
          }
        }
      }

      if (hitEnemy) {
        if (p.dashTimer > 0) {
          // 1. Armored Deflection Checks
          const deflectDash = (fxX: number, fxColor: string, toastMsg: string) => {
            const away = p.x >= e.x ? 1 : -1;
            p.dashTimer = 0;
            p.vx = away * 320;
            p.vy = -210;
            p.invuln = Math.max(p.invuln, 0.42);
            e.blockFlash = 0.34;
            e.blockRipple = 1.0;
            this.hitstop = 0.045;
            this.trauma = Math.min(1, this.trauma + 0.35);
            this.audio?.armoredParry();
            this.addShockwave(fxX, e.y, 82, fxColor, 380);
            this.spawnParticles(fxX, e.y, 16, fxColor, 220, 0.35, 3.4, 40);
            this.showToast(toastMsg);
          };

          if (e.kind === 'shield') {
            const frontHit = (p.x - e.x) * e.facing > -6 && e.aegisPower > 0.35;
            if (frontHit) {
              deflectDash(e.x + e.facing * 20, '#e879f9', 'Blocked by SH-05 Aegis! Flank from behind to shatter');
              continue;
            }
          } else if (e.kind === 'magnet' && e.state !== 'repulse') {
            deflectDash(e.x, '#f472b6', 'BLINDÉ — Dash M-11 Magnet when its cyan dipole opens!');
            continue;
          } else if (e.kind === 'manta' && e.state !== 'breach' && e.state !== 'cooling') {
            deflectDash(e.x, '#e879f9', 'BLINDÉ — Strike H-12 Manta mid-breach or during cyan cooling!');
            continue;
          } else if (e.kind === 'cutter' && e.state !== 'overheat') {
            deflectDash(e.x, '#ff2e97', 'BLINDÉ — Dash C-13 Cutter when its blades splay open (cyan overheat)!');
            continue;
          } else if (e.kind === 'lens' && e.state !== 'overheat') {
            deflectDash(e.x, '#67f2e8', 'BLINDÉ — Strike L-14 Lens when its cyan prism core opens!');
            continue;
          } else if (e.kind === 'coil' && e.state !== 'anchored' && coilHitSegIdx < 3) {
            deflectDash(e.x, '#c06cff', 'BLINDÉ — Hit W-15 Coil cyan tail or strike while anchored!');
            continue;
          } else if (e.kind === 'boss' && e.state !== 'overheat') {
            deflectDash(e.x, '#ff2a78', 'BLINDÉ — Strike Sentinel Prime Ω-01 when its cyan Core opens!');
            continue;
          }

          // 2. Multi-HP Damage Handling (Turret T-03 2-HP, Shooter R-08 2-HP w/ Cooling CRIT, & Boss Ω-01 6-HP)
          if (e.invulnTimer > 0) continue;
          const isShooterCoolCrit = e.kind === 'shooter' && e.shooterCoolingTimer > 0.05;
          e.hp -= isShooterCoolCrit ? 2 : 1;
          if (e.hp > 0) {
            e.hitFlash = e.kind === 'shooter' ? 1.0 : 0.18;
            e.invulnTimer = e.kind === 'boss' ? 0.55 : 0.32;
            e.recoil = 1;
            p.dashTimer = 0;
            const away = p.x >= e.x ? 1 : -1;
            p.vx = e.kind === 'boss' ? away * 290 : -(p.dashDirX || p.facing) * 190;
            p.vy = -200;
            p.invuln = Math.max(p.invuln, e.kind === 'boss' ? 0.65 : 0.45);
            this.hitstop = e.kind === 'boss' ? 0.09 : e.kind === 'shooter' ? 0.045 : 0.06;
            this.trauma = Math.min(1, this.trauma + (e.kind === 'boss' ? 0.68 : 0.45));
            if (e.kind === 'boss') {
              const enteringOverdrive = !e.overdrive && e.hp <= 3;
              e.overdrive = e.hp <= 3;
              e.timer = Math.min(e.timer, 0.22); // Wrap overheat window cleanly after critical strike
              e.bossComboLeft = e.overdrive ? 3 : 2;
              // Reposition Boss anchor to the opposite side of the arena + emit radial knockback wave to break camping!
              const shiftSide = p.x >= e.baseX ? -1 : 1;
              e.bossAnchorX = clamp(
                e.baseX + shiftSide * 145,
                TILE_SIZE * 2.5,
                this.level.cols * TILE_SIZE - TILE_SIZE * 2.5
              );
              this.enemyWaves.push({
                x: e.x,
                y: e.y,
                r: 28,
                maxR: 220,
                color: enteringOverdrive ? '#ff2a78' : '#38f9d7',
                speed: 440,
                alpha: 0.9,
                pushForce: 340,
                lethal: false,
              });
              this.audio?.bossHit();
              this.addShockwave(e.x, e.y, 170, enteringOverdrive ? '#ff2a78' : '#38f9d7', 480);
              this.spawnParticles(e.x, e.y, 28, '#38f9d7', 260, 0.5, 4.2, 60);
              this.spawnParticles(e.x, e.y, 16, '#ff2a78', 220, 0.45, 3.6, 80);
              this.showToast(
                enteringOverdrive
                  ? 'SENTINEL PRIME Ω-01 — PHASE 2 OVERDRIVE ENGAGED! (3/6 HP)'
                  : `SENTINEL PRIME Core Strike! (${e.hp}/${e.maxHp} HP)`
              );
            } else if (e.kind === 'shooter') {
              const pushDir = p.dashDirX !== 0 ? Math.sign(p.dashDirX) : -e.facing;
              e.state = 'hit';
              e.timer = 0.52;
              e.shooterCoolingTimer = 0;
              e.shooterChromaticTimer = 0.16;
              e.shooterKnockVx = pushDir * 155;
              e.shooterBodyPitchVel -= 4.8 * e.facing * pushDir;
              e.shooterHoverVel -= 34;
              e.shooterShellSplitVel += 88;
              e.shooterRailSpreadVel += 26;
              for (let ri = 0; ri < 3; ri++) {
                e.shooterRailRecoilVel[ri] += 75 + ri * 16;
              }
              this.audio?.shooterHit(false);
              this.addShockwave(e.x, e.y, 92, '#e879f9', 380);
              this.spawnParticles(e.x, e.y, 12, '#38f6d2', 180, 0.36, 3.0, 180);
              this.spawnParticles(e.x, e.y, 12, '#f054ff', 195, 0.38, 3.2, 180);
              this.showToast('R-08 Shooter damaged (1/2 HP) — Dash during cyan cool for CRIT!');
            } else {
              this.audio?.hurt();
              this.addShockwave(e.x, e.y, 88, '#ff2266', 380);
              this.spawnParticles(e.x, e.y, 18, '#ff2266', 230, 0.42, 3.6, 120);
              this.showToast('T-03 Turret damaged (1 HP left) — Dash again to destroy!');
            }
            continue;
          }

          // 3. Enemy / Boss Neutralized!
          e.alive = false;
          e.koTimer = e.kind === 'boss' ? 0.85 : 0.36;
          e.hitFlash = 0.16;
          if (e.kind === 'shooter') {
            e.shooterChromaticTimer = 0.16;
            e.shooterShellSplitVel += 95;
            e.shooterRailSpreadVel += 28;
            e.shooterLaserStart = null;
            e.shooterLaserEnd = null;
            if (isShooterCoolCrit) {
              p.dashCd = 0;
            }
          }
          e.vx = p.dashDirX * (e.kind === 'boss' ? 120 : 280);
          e.vy = e.kind === 'boss' ? -90 : -190;
          const isGuardBreak = e.kind === 'shield';
          const isBlinkerCrit = e.kind === 'blinker' && e.vulnTimer > 0;
          const isAlarmCrit = e.kind === 'alarm' && e.state === 'alarm';
          const isCoilTailCrit = e.kind === 'coil' && e.state !== 'anchored' && coilHitSegIdx >= 3;
          const isBossKO = e.kind === 'boss';
          this.hitstop = isBossKO
            ? 0.14
            : e.kind === 'parasite' || isGuardBreak || isCoilTailCrit || isShooterCoolCrit
            ? 0.085
            : 0.055;
          this.trauma = Math.min(1, this.trauma + (isBossKO ? 1.0 : isGuardBreak || isShooterCoolCrit ? 0.78 : 0.62));
          const pts = isBossKO
            ? 2000
            : e.kind === 'parasite' || isAlarmCrit || isCoilTailCrit
            ? 500
            : isBlinkerCrit ||
              isShooterCoolCrit ||
              e.kind === 'magnet' ||
              e.kind === 'manta' ||
              e.kind === 'cutter' ||
              e.kind === 'lens' ||
              e.kind === 'coil'
            ? 450
            : isGuardBreak
            ? 400
            : e.kind === 'turret' || e.kind === 'alarm' || e.kind === 'shooter'
            ? 350
            : e.kind === 'blinker'
            ? 300
            : e.kind === 'jumper' || e.kind === 'drone'
            ? 250
            : 200;
          this.score += pts;
          if (e.kind === 'shooter') {
            this.audio?.shooterHit(isShooterCoolCrit);
          }
          this.audio?.destroy();
          if (e.kind === 'parasite' || isBossKO) this.audio?.powerUp();

          // Defeating Sentinel Prime Ω-01 automatically unlocks/energizes all Exit Switches in the arena!
          if (isBossKO) {
            for (let r = 0; r < this.level.rows; r++) {
              for (let c = 0; c < this.level.cols; c++) {
                if (this.wires[r][c] === WireType.SWITCH) {
                  this.activeSwitches.add(r * this.level.cols + c);
                }
              }
            }
            this.recomputeWiring();
            this.enemyWaves = [];
            this.projectiles = [];
            this.chromaticFlash = 0.9;
            this.addShockwave(e.x, e.y, 340, '#38f9d7', 620);
            this.addShockwave(e.x, e.y, 260, '#ff2a78', 480);
            this.spawnEnemyExplosion(e.x, e.y, '#38f9d7', '#ff2a78', true);
            this.addFloatingText(e.x, e.y - 44, '+2000!', '#38f9d7', 1.45);
            this.showToast('SENTINEL PRIME Ω-01 DEFEATED! Exit Gate Energized! (+2000)');
          } else {
            this.chromaticFlash = Math.max(this.chromaticFlash, 0.25);
            this.addShockwave(
              e.x,
              e.y,
              e.kind === 'parasite' ? 240 : isGuardBreak || isShooterCoolCrit ? 165 : 120,
              isGuardBreak ||
                isBlinkerCrit ||
                isShooterCoolCrit ||
                isAlarmCrit ||
                e.kind === 'magnet' ||
                e.kind === 'manta' ||
                e.kind === 'cutter' ||
                e.kind === 'lens' ||
                e.kind === 'coil'
                ? '#4ef2d2'
                : '#e879f9',
              480
            );
            this.spawnEnemyExplosion(e.x, e.y, '#e879f9', '#4ef2d2', false);
            this.addFloatingText(e.x, e.y - 26, `+${pts}`, '#4ef2d2', 1.15);
            this.showToast(
              e.kind === 'parasite'
                ? 'P-06 Wire Parasite cleared — BFS power restored! (+500)'
                : isGuardBreak
                ? 'SH-05 Aegis shattered — Rear Core KO! (+400)'
                : isBlinkerCrit
                ? 'B-07 Phase Window Critical KO! (+450)'
                : isShooterCoolCrit
                ? 'R-08 Cooling Window CRIT KO! Dash Reset (+450)'
                : e.kind === 'shooter'
                ? 'R-08 Tri-Rail Shooter Neutralized! (+350)'
                : isAlarmCrit
                ? 'A-10 Acoustic Core Silenced! Critical KO (+500)'
                : isCoilTailCrit
                ? 'W-15 Coil Tail Critical KO! (+500)'
                : e.kind === 'cutter'
                ? 'C-13 Cutter Core Shattered! (+450)'
                : e.kind === 'lens'
                ? 'L-14 Lens Prism Shattered! (+450)'
                : e.kind === 'coil'
                ? 'W-15 Coil Harpoon Neutralized! (+450)'
                : e.kind === 'magnet'
                ? 'M-11 Dipole Shattered! (+450)'
                : e.kind === 'manta'
                ? 'H-12 Manta Neutralized! (+450)'
                : `${e.kind.toUpperCase()} neutralized! (+${pts})`
            );
          }
        } else {
          // Do not deal unfair passive setup/retreat damage during Coil coiling, post-attack return grace, NOR through solid walls!
          if ((e.kind === 'coil' && e.state === 'coil') || e.returnGraceTimer > 0) {
            continue;
          }
          const hitSrcX = e.kind === 'coil' && e.coilSegs.length === 5 ? e.coilSegs[coilHitSegIdx].x : e.x;
          const hitSrcY = e.kind === 'coil' && e.coilSegs.length === 5 ? e.coilSegs[coilHitSegIdx].y : e.y;
          if (!this.hasLineOfSight(hitSrcX, hitSrcY, p.x, p.y)) {
            continue;
          }
          const hpBefore = p.hp;
          this.damagePlayer(false);
          if (e.kind === 'shield' && !this.celesteRespawn && this.outcome === 'none') {
            // SH-05 Shield Bash: damages AND forcefully pushes Nova backward & slightly upward!
            const pushDir = Math.abs(p.x - e.x) > 4 ? (p.x >= e.x ? 1 : -1) : e.facing;
            p.vx = pushDir * 440;
            p.vy = -245 * p.gravDir;
            p.grounded = false;
            p.bounceLockTimer = Math.max(p.bounceLockTimer, 0.22);
            if (p.hp < hpBefore || e.recoil <= 0) {
              e.recoil = 0.65;
              e.blockFlash = 0.26;
              e.blockRipple = 1.0;
              this.audio?.armoredParry();
              this.addShockwave(e.x + e.facing * 18, e.y, 76, '#e879f9', 360);
              this.spawnParticles(e.x + e.facing * 18, e.y, 12, '#e879f9', 190, 0.34, 3.2, 40);
            }
          } else if (e.kind === 'magnet' && e.state === 'attract') {
            // Player got sucked into Magnet M-11 -> push away & reset armored
            const away = p.x >= e.x ? 1 : -1;
            p.vx = away * 360;
            p.vy = -220 * p.gravDir;
            p.grounded = false;
            e.state = 'active';
            e.timer = 1.45;
            this.addShockwave(e.x, e.y, 88, '#ff2a85', 380);
          } else if (e.kind === 'coil' && e.state === 'strike') {
            // Coil caught the player mid-strike -> smoothly return to active with return grace!
            e.state = 'active';
            e.timer = 1.05;
            e.returnGraceTimer = 0.65;
            e.vx = 0;
            e.vy = 0;
            e.strikeTarget = null;
            e.anchorPoint = null;
          }
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    const theme = ZONES[this.level.zone];
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      const col = Math.floor(pr.x / TILE_SIZE);
      const row = Math.floor(pr.y / TILE_SIZE);
      const dynProjHit = this.checkDynamicOrThinPointHit(pr.x, pr.y, pr.radius * 0.5);
      if (pr.life <= 0 || this.isTileSolid(col, row, false) || dynProjHit.hit) {
        if (dynProjHit.hit) {
          this.emitBlockSparks(pr.x, pr.y, dynProjHit.color);
        } else {
          this.spawnParticles(pr.x, pr.y, 6, theme.danger, 110, 0.25, 2.8, 0);
        }
        this.projectiles.splice(i, 1);
        continue;
      }
      // Piloted or Deployed Shield SH-05 intercepts & reflects hostile projectiles BEFORE hitting Nova!
      let shieldBlocked = false;
      for (const s of this.enemies) {
        if (!s.alive || s.kind !== 'shield') continue;
        if (s.id !== this.hackedEnemyId && s.shieldBulwarkTimer <= 0) continue;
        if (Math.hypot(pr.x - (s.x + s.facing * 14), pr.y - s.y) < pr.radius + 34) {
          if (s.shieldBulwarkTimer > 0 || s.shieldParryTimer > 0) {
            this.reflectProjectileFromShield(s, pr.x, pr.y, pr.vx, pr.vy);
          } else {
            s.blockFlash = 0.28;
            s.blockRipple = 1.0;
            this.audio?.armoredParry();
            this.spawnParticles(pr.x, pr.y, 10, '#38f9d7', 160, 0.25, 2.8, 0);
          }
          this.projectiles.splice(i, 1);
          shieldBlocked = true;
          break;
        }
      }
      if (shieldBlocked) continue;
      if (Math.hypot(p.x - pr.x, p.y - pr.y) < pr.radius + 16) {
        this.projectiles.splice(i, 1);
        if (p.dashTimer <= 0) {
          this.damagePlayer(false);
        }
      }
    }

    // Update enemy acoustic / magnetic / floor shockwaves (1:1 synced with renderer at w.x, w.y!)
    for (let i = this.enemyWaves.length - 1; i >= 0; i--) {
      const w = this.enemyWaves[i];
      w.r += w.speed * dt;
      if (w.floorOnly && w.dirX) {
        w.x += w.dirX * w.speed * dt;
        w.alpha = Math.max(0, 1 - w.r / w.maxR);
        // Break cleanly when floor wave impacts a solid wall, thin beam, hover platform, or crate
        const dynWaveHit = this.checkDynamicOrThinPointHit(w.x, w.y - 12, 2);
        if (this.isTileSolid(Math.floor(w.x / TILE_SIZE), Math.floor((w.y - 12) / TILE_SIZE), false) || dynWaveHit.hit) {
          this.spawnParticles(w.x, w.y - 10, 8, dynWaveHit.hit ? (dynWaveHit.color ?? w.color) : w.color, 130, 0.25, 2.8, 120);
          this.enemyWaves.splice(i, 1);
          continue;
        }
        // Tight AABB synced 1:1 with drawn wave crest at (w.x, w.y): crest spans [w.x - 24*dir, w.x + 12*dir], height [w.y - 34, w.y]
        const relAlong = (p.x - w.x) * w.dirX;
        const pBottom = p.y + p.h * 0.5;
        const pTop = p.y - p.h * 0.5;
        if (relAlong > -26 && relAlong < 14 && pBottom > w.y - 30 && pTop < w.y + 4 && this.hasLineOfSight(w.x, w.y - 12, p.x, p.y)) {
          if (p.dashTimer <= 0) {
            if (w.lethal) this.damagePlayer(false);
            p.vx += w.dirX * w.pushForce;
            p.vy = -210 * p.gravDir;
          }
        }
      } else {
        w.alpha = Math.max(0, 1 - w.r / w.maxR);
        const dist = Math.hypot(p.x - w.x, p.y - w.y);
        if (Math.abs(dist - w.r) < 18 && p.dashTimer <= 0 && dist > 1 && this.hasLineOfSight(w.x, w.y, p.x, p.y)) {
          p.vx += ((p.x - w.x) / dist) * w.pushForce * dt * 8;
          p.vy += ((p.y - w.y) / dist) * w.pushForce * dt * 4;
        }
      }
      if (w.r >= w.maxR) {
        this.enemyWaves.splice(i, 1);
      }
    }
  }

  private updateVisualFX(dt: number): void {
    this.gateSfxCd = Math.max(0, this.gateSfxCd - dt);
    this.bridgeSfxCd = Math.max(0, this.bridgeSfxCd - dt);
    this.bulletBlockSfxCd = Math.max(0, this.bulletBlockSfxCd - dt);
    if (this.shardComboTimer > 0) {
      this.shardComboTimer = Math.max(0, this.shardComboTimer - dt);
      if (this.shardComboTimer <= 0) this.shardComboCount = 0;
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        continue;
      }
      if (pt.drag !== 1) {
        const dMul = Math.pow(pt.drag, dt * 60);
        pt.vx *= dMul;
        pt.vy *= dMul;
      }
      pt.vy += pt.grav * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.rot += pt.vrot * dt;
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.r += sw.speed * dt;
      sw.alpha = Math.max(0, 1 - sw.r / sw.maxR);
      if (sw.r >= sw.maxR) this.shockwaves.splice(i, 1);
    }
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].alpha -= dt * 3.8;
      if (this.afterimages[i].alpha <= 0) this.afterimages.splice(i, 1);
    }

    // Floating score / status popups
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.92, dt * 60);
    }

    // Water splash rings
    for (let i = this.waterSplashes.length - 1; i >= 0; i--) {
      const ws = this.waterSplashes[i];
      ws.r += 110 * dt;
      ws.alpha = Math.max(0, 1 - ws.r / ws.maxR);
      if (ws.r >= ws.maxR) this.waterSplashes.splice(i, 1);
    }

    // Tumbling metallic enemy KO debris
    for (let i = this.enemyDebris.length - 1; i >= 0; i--) {
      const db = this.enemyDebris[i];
      db.life -= dt;
      if (db.life <= 0) {
        this.enemyDebris.splice(i, 1);
        continue;
      }
      db.vy += 680 * dt;
      db.x += db.vx * dt;
      db.y += db.vy * dt;
      db.rot += db.vrot * dt;
    }

    // Switch trigger -> block energy link pulses
    for (let i = this.switchLinkPulses.length - 1; i >= 0; i--) {
      const lp = this.switchLinkPulses[i];
      lp.t += dt;
      if (lp.t >= lp.dur) this.switchLinkPulses.splice(i, 1);
    }

    // Fullscreen & HUD transient timers
    this.damageVignetteAlpha = Math.max(0, this.damageVignetteAlpha - dt * 1.45);
    this.chromaticFlash = Math.max(0, this.chromaticFlash - dt * 2.6);
    this.slowEndFlash = Math.max(0, this.slowEndFlash - dt * 2.2);
    this.waterFreezeWave = Math.max(0, this.waterFreezeWave - dt * 1.6);
    this.switchMorphProg = Math.min(1, this.switchMorphProg + dt * 5.0);
    if (this.unlockBannerTimer > 0) {
      this.unlockBannerTimer = Math.max(0, this.unlockBannerTimer - dt);
      if (this.unlockBannerTimer <= 0) this.unlockBannerKey = null;
    }
    if (this.sectorBanner) {
      this.sectorBanner.timer -= dt;
      if (this.sectorBanner.timer <= 0) this.sectorBanner = null;
    }
    if (this.portalWarpAnim) {
      this.portalWarpAnim.timer += dt;
      if (this.portalWarpAnim.timer >= this.portalWarpAnim.dur) this.portalWarpAnim = null;
    }

    // Smooth Power Switch lever lerp & Electric Tube 90° rotation lerp
    for (const [idx, v] of this.leverAnimMap.entries()) {
      const tgt = this.activeSwitches.has(idx) ? 1 : 0;
      const next = v + (tgt - v) * Math.min(1, dt * 14);
      if (Math.abs(tgt - next) < 0.004) this.leverAnimMap.set(idx, tgt);
      else this.leverAnimMap.set(idx, next);
    }
    for (const [idx, visAng] of this.tubeRotateAnimMap.entries()) {
      const col = idx % this.level.cols;
      const row = (idx - col) / this.level.cols;
      const tgtAng = ((this.rotations[row]?.[col] ?? 0) & 3) * Math.PI * 0.5;
      const diff = tgtAng - visAng;
      if (Math.abs(diff) < 0.01) this.tubeRotateAnimMap.delete(idx);
      else this.tubeRotateAnimMap.set(idx, visAng + diff * Math.min(1, dt * 18));
    }

    // Laser gate smooth power-off fade + crumble respawn pop
    for (const [idx, cur] of this.laserAnimMap.entries()) {
      const tgt = this.laserActive ? 1 : 0;
      const next = cur + (tgt - cur) * Math.min(1, dt * 10);
      if (Math.abs(tgt - next) < 0.005) this.laserAnimMap.delete(idx);
      else this.laserAnimMap.set(idx, next);
    }
    for (const [idx, pVal] of this.crumbleRespawnMap.entries()) {
      const next = pVal + dt * 3.4;
      if (next >= 1) this.crumbleRespawnMap.delete(idx);
      else this.crumbleRespawnMap.set(idx, next);
    }

    // Ambient Plasma embers & Water bubbles inside visible viewport
    if (Math.random() < 0.45) {
      const c0 = clamp(Math.floor(this.camera.x / TILE_SIZE), 0, this.level.cols - 1);
      const c1 = clamp(Math.floor((this.camera.x + this.camera.w) / TILE_SIZE), 0, this.level.cols - 1);
      const r0 = clamp(Math.floor(this.camera.y / TILE_SIZE), 0, this.level.rows - 1);
      const r1 = clamp(Math.floor((this.camera.y + this.camera.h) / TILE_SIZE), 0, this.level.rows - 1);
      for (let sample = 0; sample < 2; sample++) {
        const sc = c0 + Math.floor(Math.random() * Math.max(1, c1 - c0 + 1));
        const sr = r0 + Math.floor(Math.random() * Math.max(1, r1 - r0 + 1));
        const st = this.tiles[sr]?.[sc];
        if (st === TileType.PLASMA) {
          this.spawnParticles(
            (sc + 0.15 + Math.random() * 0.7) * TILE_SIZE,
            (sr + 0.35) * TILE_SIZE,
            1,
            Math.random() < 0.5 ? '#ff7b00' : '#ff2a78',
            45,
            0.55,
            2.6,
            -85,
            'spark',
            0.96
          );
        } else if (st === TileType.WATER && !this.isWaterFrozen()) {
          this.spawnParticles(
            (sc + 0.15 + Math.random() * 0.7) * TILE_SIZE,
            (sr + 0.85) * TILE_SIZE,
            1,
            '#7dd3fc',
            28,
            0.65,
            2.5,
            -55,
            'bubble',
            0.97
          );
        }
      }
    }

    // Key flights: 1) curved arc to keyhole (0..0.38), 2) slide into keyhole (0.38..0.58), 3) turn key inside lock (0.58..1.0)
    for (let i = this.keyFlights.length - 1; i >= 0; i--) {
      const kf = this.keyFlights[i];
      kf.t += dt;
      const u = clamp(kf.t / kf.dur, 0, 1);
      if (u < 0.38) {
        const uFly = u / 0.38;
        const ease = 1 - Math.pow(1 - uFly, 2.1);
        const inv = 1 - ease;
        const destX = kf.targetX;
        const destY = kf.targetY - 14;
        const ctrlX = (kf.startX + destX) * 0.5;
        const ctrlY = Math.min(kf.startY, destY) - 48;
        kf.curX = inv * inv * kf.startX + 2 * inv * ease * ctrlX + ease * ease * destX;
        kf.curY = inv * inv * kf.startY + 2 * inv * ease * ctrlY + ease * ease * destY;
        if (Math.random() < 0.55) {
          this.spawnParticles(kf.curX, kf.curY, 1, '#ffd166', 45, 0.24, 2.4, 20);
        }
      } else if (u < 0.58) {
        const uIns = (u - 0.38) / 0.2;
        const ease = uIns * uIns * (3 - 2 * uIns);
        kf.curX = kf.targetX;
        kf.curY = kf.targetY - 14 * (1 - ease);
        if (u >= 0.56 && !kf.lockTurnPlayed) {
          kf.lockTurnPlayed = true;
          this.audio?.keyLockTurn();
          this.spawnParticles(kf.targetX, kf.targetY, 10, '#ffd166', 115, 0.35, 2.6, 0);
        }
      } else {
        kf.curX = kf.targetX;
        kf.curY = kf.targetY;
        if (!kf.lockTurnPlayed) {
          kf.lockTurnPlayed = true;
          this.audio?.keyLockTurn();
          this.spawnParticles(kf.targetX, kf.targetY, 10, '#ffd166', 115, 0.35, 2.6, 0);
        }
        if (Math.random() < 0.45) {
          this.spawnParticles(kf.targetX, kf.targetY, 1, '#ffe599', 80, 0.26, 2.2, 0);
        }
      }
      if (u >= 1) {
        this.completeKeyDoorUnlock(kf.targetCol, kf.targetRow);
        this.keyFlights.splice(i, 1);
      }
    }

    // Continuous vault door slide-open animation (0 -> 1 smoothly over ~1.1s)
    for (const [idx, v] of this.keyDoorAnimMap.entries()) {
      if (v < 1) {
        this.keyDoorAnimMap.set(idx, Math.min(1, v + dt * 0.92));
      }
    }

    // Smooth pickup swoop animations toward Nova
    for (let i = this.pickupBurstAnims.length - 1; i >= 0; i--) {
      const pb = this.pickupBurstAnims[i];
      pb.t += dt;
      const u = clamp(pb.t / pb.dur, 0, 1);
      const ease = u * u * (3 - 2 * u);
      const arcLift = Math.sin(u * Math.PI) * 24;
      pb.x = pb.startX + (this.player.x - pb.startX) * ease;
      pb.y = pb.startY + (this.player.y - pb.startY) * ease - arcLift;
      if (u >= 1) this.pickupBurstAnims.splice(i, 1);
    }

    // Continuous checkpoint activation unfold (0 -> 1)
    for (const cp of this.checkpoints) {
      const cur = this.checkpointDeployMap.get(cp.id) ?? (cp.active ? 1 : 0);
      const tgt = cp.active ? 1 : 0;
      if (Math.abs(tgt - cur) > 0.002) {
        this.checkpointDeployMap.set(cp.id, cur + (tgt - cur) * Math.min(1, dt * 3.8));
      } else {
        this.checkpointDeployMap.set(cp.id, tgt);
      }
    }

    // Smooth spring plunger depression on Pressure Plates
    for (const pl of this.plates) {
      const cur = this.plateDepressMap.get(pl.id) ?? 0;
      const tgt = pl.pressed || pl.latchedByCrate ? 1 : 0;
      if (Math.abs(tgt - cur) > 0.002) {
        this.plateDepressMap.set(pl.id, cur + (tgt - cur) * Math.min(1, dt * 11.5));
      } else {
        this.plateDepressMap.set(pl.id, tgt);
      }
    }

    // Tumbling debris chunks from shattered CRACK walls
    for (let i = this.crackBreakAnims.length - 1; i >= 0; i--) {
      const cb = this.crackBreakAnims[i];
      cb.life -= dt;
      if (cb.life <= 0) {
        this.crackBreakAnims.splice(i, 1);
        continue;
      }
      cb.vy += 680 * dt;
      cb.x += cb.vx * dt;
      cb.y += cb.vy * dt;
      cb.rot += cb.vrot * dt;
    }
  }

  public getHudSnapshot(): HudSnapshot {
    let shardsTotal = 0;
    let shardsCollected = 0;
    for (let i = 0; i < this.collectibles.length; i++) {
      const col = this.collectibles[i];
      if (col.kind === 'shard' || col.kind === 'mega_shard') {
        shardsTotal++;
        if (col.collected) shardsCollected++;
      }
    }
    const bossEnt = this.enemies.find(
      (e) =>
        e.kind === 'boss' &&
        e.alive &&
        (this.continuousRegions.length === 0 ||
          this.entityOriginRoom[e.id] === this.currentRegionId ||
          Math.hypot(e.x - this.player.x, e.y - this.player.y) < 1200)
    );

    return {
      score: Math.round(this.score),
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      shardsCollected,
      shardsTotal,
      keys: this.keysHeld,
      dashReady: this.player.dashCd <= 0,
      dashCooldown: this.player.dashCd,
      freezeReady: this.player.freezeCd <= 0,
      freezeCooldown: this.player.freezeCd,
      freezeActive: this.player.freezeTimer,
      slowReady: this.player.slowCd <= 0,
      slowCooldown: this.player.slowCd,
      slowActive: this.player.slowTimer,
      magnetMode: this.player.magnetMode,
      airJumpReady: this.player.airJumpsLeft > 0,
      gravDir: this.player.gravDir,
      inZeroG: this.player.inZeroG,
      elapsedTime: this.elapsedTime,
      deaths: this.deaths,
      levelName: this.level.name,
      zoneName: ZONES[this.level.zone].name,
      hint: this.level.hint,
      abilities: { ...this.level.abilities },
      carryingTube: this.player.carriedTube ? this.player.carriedTube.wireType : null,
      carryingTubeCharge:
        this.player.carriedTube?.wireType === WireType.CAPACITOR
          ? (this.player.carriedTube.charge ?? 0)
          : null,
      hackingActive: this.hackedEnemyId !== null,
      hackingReady: Boolean(this.level.abilities.hacking && this.hackCooldown <= 0 && this.hackCandidateId !== null),
      hackingCooldown: this.hackCooldown,
      hackingBattery: this.hackBattery,
      hackingMaxBattery: this.hackMaxBattery,
      hackingUnitName:
        this.hackedEnemyId !== null
          ? (() => {
              const he = this.enemies.find((en) => en.id === this.hackedEnemyId);
              return he ? this.getHackedUnitMeta(he.kind).name : null;
            })()
          : null,
      hackingUnitHint:
        this.hackedEnemyId !== null
          ? (() => {
              const he = this.enemies.find((en) => en.id === this.hackedEnemyId);
              return he ? this.getHackedUnitMeta(he.kind).hint : null;
            })()
          : null,
      hackingBodyInDanger: this.hackBodyDanger,
      boss: bossEnt
        ? {
            name: 'SENTINEL PRIME · UNIT Ω-01',
            hp: bossEnt.hp,
            maxHp: bossEnt.maxHp,
            overdrive: bossEnt.overdrive,
            vulnerable: bossEnt.state === 'overheat',
          }
        : null,
      unlockBannerKey: this.unlockBannerKey,
      outcome: this.outcome,
    };
  }
}
