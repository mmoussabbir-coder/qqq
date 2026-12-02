export const TILE_SIZE = 64;

export type AppMode = 'title' | 'playing' | 'paused' | 'gameover' | 'editor';

export type GravityDir = 1 | -1;

export type ZoneId = 0 | 1 | 2 | 3 | 4 | 5;

export interface ZoneTheme {
  id: ZoneId;
  name: string;
  subtitle: string;
  tint: string;
  voidDeep: string;
  wall: string;
  wallCore: string;
  wallEdge: string;
  wallLip: string;
  accent: string;
  ambientLight: string;
  danger: string;
  blinker: string;
  fgDark: string;
  particleStyle: 'dust' | 'snow' | 'ember' | 'data' | 'ash';
  overlayStyle: 'lampFlicker' | 'neonFanSign' | 'spaceStrobe' | 'cavernCrystal';
  midiRoot: number;
  bpmMs: number;
}

export const ZONES: Record<ZoneId, ZoneTheme> = {
  0: {
    id: 0,
    name: 'THE FALL',
    subtitle: 'Subterranean Entry Shaft',
    tint: '#101c30',
    voidDeep: '#080e1a',
    wall: '#2b4364',
    wallCore: '#1c2d45',
    wallEdge: '#4a769f',
    wallLip: '#78aedb',
    accent: '#57d2ff',
    ambientLight: '#2f4568',
    danger: '#ff4b6e',
    blinker: '#b478ff',
    fgDark: '#050a14',
    particleStyle: 'dust',
    overlayStyle: 'lampFlicker',
    midiRoot: 45,
    bpmMs: 280,
  },
  1: {
    id: 1,
    name: 'GRAVITY LAB',
    subtitle: 'Inversion Testing Wing',
    tint: '#1a1636',
    voidDeep: '#0d0b1e',
    wall: '#3a3170',
    wallCore: '#251f4d',
    wallEdge: '#5f51a8',
    wallLip: '#8d7ee0',
    accent: '#c08bff',
    ambientLight: '#38306e',
    danger: '#ff3e7f',
    blinker: '#5ce1ff',
    fgDark: '#080614',
    particleStyle: 'dust',
    overlayStyle: 'lampFlicker',
    midiRoot: 47,
    bpmMs: 266,
  },
  2: {
    id: 2,
    name: 'FROZEN SECTOR',
    subtitle: 'Cryogenic Conduit Vault',
    tint: '#0d2432',
    voidDeep: '#06131c',
    wall: '#1f4f66',
    wallCore: '#143545',
    wallEdge: '#3794b5',
    wallLip: '#72cde8',
    accent: '#7ff0ff',
    ambientLight: '#2a5068',
    danger: '#ff5268',
    blinker: '#c08bff',
    fgDark: '#040d14',
    particleStyle: 'snow',
    overlayStyle: 'neonFanSign',
    midiRoot: 43,
    bpmMs: 274,
  },
  3: {
    id: 3,
    name: 'MAGNETIC CORE',
    subtitle: 'Thermal Induction Ring',
    tint: '#311a20',
    voidDeep: '#1a0c10',
    wall: '#6a2c38',
    wallCore: '#451a23',
    wallEdge: '#a34a58',
    wallLip: '#db7684',
    accent: '#ff8a5c',
    ambientLight: '#522f3a',
    danger: '#ff2e55',
    blinker: '#c77dff',
    fgDark: '#120709',
    particleStyle: 'ember',
    overlayStyle: 'neonFanSign',
    midiRoot: 41,
    bpmMs: 250,
  },
  4: {
    id: 4,
    name: 'ZERO POINT',
    subtitle: 'Orbital Dock',
    tint: '#131830',
    voidDeep: '#090d1f',
    wall: '#2a3260',
    wallCore: '#1c2245',
    wallEdge: '#4b59a5',
    wallLip: '#798ce0',
    accent: '#8affc8',
    ambientLight: '#313e6b',
    danger: '#ff3e7f',
    blinker: '#c06cff',
    fgDark: '#050814',
    particleStyle: 'data',
    overlayStyle: 'spaceStrobe',
    midiRoot: 48,
    bpmMs: 258,
  },
  5: {
    id: 5,
    name: 'THE COLLAPSE',
    subtitle: 'Deep Core Spire',
    tint: '#33120f',
    voidDeep: '#1b0806',
    wall: '#6b2420',
    wallCore: '#461513',
    wallEdge: '#a83e30',
    wallLip: '#e0725c',
    accent: '#ffb03a',
    ambientLight: '#552923',
    danger: '#ff3344',
    blinker: '#d57bff',
    fgDark: '#120504',
    particleStyle: 'ash',
    overlayStyle: 'cavernCrystal',
    midiRoot: 40,
    bpmMs: 242,
  },
};

export const ZONE_LIST: ZoneTheme[] = [ZONES[0], ZONES[1], ZONES[2], ZONES[3], ZONES[4], ZONES[5]];

export type Rotation = 0 | 1 | 2 | 3;

export type FootstepMaterial =
  | 'metal'
  | 'ice'
  | 'water_ice'
  | 'sticky'
  | 'conveyor'
  | 'bridge'
  | 'crumble'
  | 'hover'
  | 'crate';

/** Tile IDs stored in the 2D level grid */
export enum TileType {
  AIR = 0,
  SOLID = 1,
  ONEWAY = 2,
  ICE = 3,
  STICKY = 4,
  BOUNCE = 5,
  CONVEY_L = 6,
  CONVEY_R = 7,
  CRACK = 8,
  FALL = 9,
  ANTIGRAV = 10,
  SPIKE = 11,
  PLASMA = 12,
  WATER = 13,
  LASER_GATE = 14,
  E_GATE = 15,
  BRIDGE = 16,
  KEY_DOOR = 17,
  PORTAL_A = 18,
  PORTAL_B = 19,
  BRIDGE_DECK = 20,
  SWITCH_TRIG = 21,
  SWITCH_A = 22,
  SWITCH_B = 23,
  THIN_SOLID = 24,
  DREAM = 25,
  WIND = 26,
  BEAT_A = 27,
  BEAT_B = 28,
  BUMPER = 29,
  GLASS = 30,
  ELECTRO_WALL = 31,
  TESLA_NODE = 32,
  CRYO_PISTON = 33,
  KINETIC_MEM = 34,
}

/** Wiring layer IDs (separate overlay so conduits & tubes can run over AIR, ANTIGRAV, or SOLID!) */
export enum WireType {
  NONE = 0,
  SOURCE = 1,
  SWITCH = 2,
  CONDUIT = 3,
  CAPACITOR = 4,
  GATE_NODE = 5,
  BRIDGE_NODE = 6,
  TUBE_STRAIGHT = 7,
  TUBE_ELBOW = 8,
  TUBE_TEE = 9,
}

/** Placed entity types (objects, progression, enemies) */
export type EntityKind =
  | 'spawn'
  | 'exit'
  | 'checkpoint'
  | 'plate'
  | 'crate'
  | 'float_crate'
  | 'plat_h'
  | 'plat_v'
  | 'plat_arc'
  | 'zip_track'
  | 'dash_crystal'
  | 'grapple_node'
  | 'shard'
  | 'mega_shard'
  | 'key'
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
  | 'boss'
  | 'room_door'
  | 'ability_pickup'
  | 'story_trigger';

export type AbilityKey = keyof LevelAbilities;

export interface PlacedEntity {
  id: string;
  kind: EntityKind;
  col: number;
  row: number;
  rotation?: Rotation;
  targetRoomId?: string;
  targetDoorId?: string;
  doorLabel?: string;
  abilityKey?: AbilityKey;
  cutsceneId?: string;
  moveDist?: number;
  moveSpeed?: number;
  arcDeg?: number;
  arcRadius?: number;
}

export interface LevelAbilities {
  gravityFlip: boolean;
  dash: boolean;
  freeze: boolean;
  slowTime?: boolean;
  magnet?: boolean;
  doubleJump?: boolean;
  hacking?: boolean;
}

export interface LevelData {
  id: string;
  name: string;
  zone: ZoneId;
  cols: number;
  rows: number;
  abilities: LevelAbilities;
  hint: string;
  tiles: number[][]; // TileType[rows][cols]
  wires: number[][]; // WireType[rows][cols]
  rotations?: number[][]; // Rotation[rows][cols] (0=Up/0°, 1=Right/90°, 2=Down/180°, 3=Left/270°)
  entities: PlacedEntity[];
  isBuiltIn?: boolean;
  updatedAt?: number;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  message: string;
}

export type PaletteCategory = 'terrain' | 'hazards' | 'wiring' | 'objects' | 'enemies';

export interface PaletteItem {
  id: string;
  label: string;
  shortDesc: string;
  category: PaletteCategory;
  layer: 'tile' | 'wire' | 'entity';
  tileType?: TileType;
  wireType?: WireType;
  entityKind?: EntityKind;
  abilityKey?: AbilityKey;
  rotatable?: boolean;
  accentColor: string;
}

export const PALETTE_ITEMS: PaletteItem[] = [
  // Terrain
  { id: 'tile_solid', label: 'Solid Hull', shortDesc: 'Auto-tiled wall & floor', category: 'terrain', layer: 'tile', tileType: TileType.SOLID, accentColor: '#4b59a5' },
  { id: 'tile_thin_solid', label: 'Thin Beam', shortDesc: 'Rotatable [R] 18px 4-edge solid beam', category: 'terrain', layer: 'tile', tileType: TileType.THIN_SOLID, rotatable: true, accentColor: '#798ce0' },
  { id: 'tile_oneway', label: 'One-Way Deck', shortDesc: 'Rotatable [R] pass-up barrier (solid under feet)', category: 'terrain', layer: 'tile', tileType: TileType.ONEWAY, rotatable: true, accentColor: '#57d2ff' },
  { id: 'tile_bridge_deck', label: 'Bridge', shortDesc: 'Rotatable [R] suspension bridge ([S] drops through)', category: 'terrain', layer: 'tile', tileType: TileType.BRIDGE_DECK, rotatable: true, accentColor: '#38f9d7' },
  { id: 'tile_ice', label: 'Cryo Ice', shortDesc: 'Low-friction slippery floor', category: 'terrain', layer: 'tile', tileType: TileType.ICE, accentColor: '#7ff0ff' },
  { id: 'tile_sticky', label: 'Mag-Grip', shortDesc: 'High-friction bio-magnetic surface', category: 'terrain', layer: 'tile', tileType: TileType.STICKY, accentColor: '#a8ff60' },
  { id: 'tile_bounce', label: 'Bounce Pad', shortDesc: 'Rotatable [R] instant auto-launcher', category: 'terrain', layer: 'tile', tileType: TileType.BOUNCE, rotatable: true, accentColor: '#00d4ff' },
  { id: 'tile_convey_l', label: 'Conveyor Left', shortDesc: 'Pushes player & crates left', category: 'terrain', layer: 'tile', tileType: TileType.CONVEY_L, rotatable: true, accentColor: '#ff9f43' },
  { id: 'tile_convey_r', label: 'Conveyor Right', shortDesc: 'Pushes player & crates right', category: 'terrain', layer: 'tile', tileType: TileType.CONVEY_R, rotatable: true, accentColor: '#ff9f43' },
  { id: 'tile_crack', label: 'Cracked Wall', shortDesc: 'Dash [Shift] to shatter touched tile', category: 'terrain', layer: 'tile', tileType: TileType.CRACK, accentColor: '#ff8a5c' },
  { id: 'tile_fall', label: 'Crumble Bridge', shortDesc: 'Thin cracked deck — shakes & falls', category: 'terrain', layer: 'tile', tileType: TileType.FALL, accentColor: '#e08e6d' },
  { id: 'tile_antigrav', label: 'Zero-G Field', shortDesc: 'Activates 360° Thruster', category: 'terrain', layer: 'tile', tileType: TileType.ANTIGRAV, accentColor: '#8affc8' },
  { id: 'tile_portal_a', label: 'Portal A (Cyan)', shortDesc: 'Rotatable [R] warp (links A↔B or A↔A)', category: 'terrain', layer: 'tile', tileType: TileType.PORTAL_A, rotatable: true, accentColor: '#38f9d7' },
  { id: 'tile_portal_b', label: 'Portal B (Magenta)', shortDesc: 'Rotatable [R] warp (links B↔A or B↔B)', category: 'terrain', layer: 'tile', tileType: TileType.PORTAL_B, rotatable: true, accentColor: '#e040fb' },
  { id: 'tile_switch_trig', label: 'ON/OFF Switch', shortDesc: 'Touch/hit to flip Switch Blocks A ↔ B', category: 'terrain', layer: 'tile', tileType: TileType.SWITCH_TRIG, accentColor: '#38f9d7' },
  { id: 'tile_switch_a', label: 'Switch Block A', shortDesc: 'Cyan block — solid when ON', category: 'terrain', layer: 'tile', tileType: TileType.SWITCH_A, accentColor: '#38f9d7' },
  { id: 'tile_switch_b', label: 'Switch Block B', shortDesc: 'Magenta block — solid when OFF', category: 'terrain', layer: 'tile', tileType: TileType.SWITCH_B, accentColor: '#e040fb' },
  { id: 'tile_tesla_node', label: 'Conducteur Tesla', shortDesc: 'Dash [Shift] dedans pour surfer en arc électrique sur tout le câble !', category: 'terrain', layer: 'tile', tileType: TileType.TESLA_NODE, accentColor: '#38f9d7' },
  { id: 'tile_cryo_piston', label: 'Piston Cryo (3×)', shortDesc: 'Rotatable [R] — Cryo [E] le dilate de 3 cases en glace solide !', category: 'terrain', layer: 'tile', tileType: TileType.CRYO_PISTON, rotatable: true, accentColor: '#7ff0ff' },
  { id: 'tile_kinetic_mem', label: 'Mémoire Cinétique', shortDesc: 'Enregistre ton vecteur vitesse/direction et le rejoue au passage suivant', category: 'terrain', layer: 'tile', tileType: TileType.KINETIC_MEM, accentColor: '#fbbf24' },
  { id: 'tile_wind', label: 'Turbine à Vent', shortDesc: 'Rotatable [R] 4 directions — Cryo [E] fige les pales', category: 'terrain', layer: 'tile', tileType: TileType.WIND, rotatable: true, accentColor: '#7dd3fc' },
  { id: 'tile_beat_a', label: 'Bloc Rythme 1', shortDesc: 'Alterne automatiquement — Slow Time [A/Q] ralentit le tempo', category: 'terrain', layer: 'tile', tileType: TileType.BEAT_A, accentColor: '#22d3ee' },
  { id: 'tile_beat_b', label: 'Bloc Rythme 2', shortDesc: 'Alterne en opposition au Rythme 1 — ralenti par Slow Time', category: 'terrain', layer: 'tile', tileType: TileType.BEAT_B, accentColor: '#fbbf24' },
  { id: 'tile_bumper', label: 'Flèche Turbo', shortDesc: 'Rotatable [R] 4 diagonales (↗↘↙↖) + recharge Dash', category: 'terrain', layer: 'tile', tileType: TileType.BUMPER, rotatable: true, accentColor: '#facc15' },
  { id: 'tile_glass', label: 'Verre Cryo', shortDesc: 'Se brise à l’arrêt — traverse en Dash ou fige avec Cryo [E]', category: 'terrain', layer: 'tile', tileType: TileType.GLASS, accentColor: '#bae6fd' },

  // Hazards
  { id: 'tile_spike', label: 'Spikes', shortDesc: 'Rotatable [R] floor/wall/ceiling (Pogo: Down+Jump)', category: 'hazards', layer: 'tile', tileType: TileType.SPIKE, rotatable: true, accentColor: '#ff3e7f' },
  { id: 'tile_electro_wall', label: 'Paroi Électrifiée', shortDesc: 'Mur anti-accroche — bloque Wall-Slide & Wall-Jump', category: 'hazards', layer: 'tile', tileType: TileType.ELECTRO_WALL, accentColor: '#fb7185' },
  { id: 'tile_plasma', label: 'Plasma Pit', shortDesc: 'Incinerates on contact', category: 'hazards', layer: 'tile', tileType: TileType.PLASMA, accentColor: '#ff3e7f' },
  { id: 'tile_water', label: 'Deep Water', shortDesc: 'Deadly until frozen [E]', category: 'hazards', layer: 'tile', tileType: TileType.WATER, accentColor: '#38bdf8' },
  { id: 'tile_laser', label: 'Laser Gate', shortDesc: 'Rotatable [R] V/H laser — Cryo [E] = Surf de Faisceau !', category: 'hazards', layer: 'tile', tileType: TileType.LASER_GATE, rotatable: true, accentColor: '#ff3e7f' },

  // Wiring, Electric Tubes & Gates
  { id: 'wire_source', label: 'Power Source', shortDesc: 'BFS energy generator', category: 'wiring', layer: 'wire', wireType: WireType.SOURCE, accentColor: '#8affc8' },
  { id: 'wire_switch', label: 'Power Switch', shortDesc: 'Toggle circuit with [C]', category: 'wiring', layer: 'wire', wireType: WireType.SWITCH, accentColor: '#ffd166' },
  { id: 'wire_conduit', label: 'Energy Wire', shortDesc: 'Auto-connects BFS power', category: 'wiring', layer: 'wire', wireType: WireType.CONDUIT, accentColor: '#8affc8' },
  { id: 'wire_tube_straight', label: 'Electric Tube (I)', shortDesc: 'Rotate [C] · Move [G] / Drag', category: 'wiring', layer: 'wire', wireType: WireType.TUBE_STRAIGHT, rotatable: true, accentColor: '#57d2ff' },
  { id: 'wire_tube_elbow', label: 'Electric Elbow (L)', shortDesc: 'Rotate [C] · Move [G] / Drag', category: 'wiring', layer: 'wire', wireType: WireType.TUBE_ELBOW, rotatable: true, accentColor: '#57d2ff' },
  { id: 'wire_tube_tee', label: 'Electric Tee (T)', shortDesc: 'Rotate [C] · Move [G] / Drag', category: 'wiring', layer: 'wire', wireType: WireType.TUBE_TEE, rotatable: true, accentColor: '#57d2ff' },
  { id: 'wire_capacitor', label: 'Capacitor', shortDesc: 'Stores & relays power', category: 'wiring', layer: 'wire', wireType: WireType.CAPACITOR, accentColor: '#57d2ff' },
  { id: 'tile_egate', label: 'Electric Gate', shortDesc: 'Rotatable [R] powered blast door', category: 'wiring', layer: 'tile', tileType: TileType.E_GATE, rotatable: true, accentColor: '#8affc8' },
  { id: 'tile_bridge', label: 'Energy Bridge', shortDesc: 'Solidifies when powered', category: 'wiring', layer: 'tile', tileType: TileType.BRIDGE, accentColor: '#8affc8' },
  { id: 'tile_keydoor', label: 'Key Door', shortDesc: 'Rotatable [R] locked security door', category: 'wiring', layer: 'tile', tileType: TileType.KEY_DOOR, rotatable: true, accentColor: '#ffd166' },
  { id: 'ent_plate', label: 'Pressure Plate', shortDesc: 'Rotatable [R] floor/ceiling plate', category: 'wiring', layer: 'entity', entityKind: 'plate', rotatable: true, accentColor: '#ff5c8a' },

  // Objects
  { id: 'ent_spawn', label: 'Player Spawn', shortDesc: 'Level start point (unique)', category: 'objects', layer: 'entity', entityKind: 'spawn', accentColor: '#8affc8' },
  { id: 'ent_exit', label: 'Exit Portal', shortDesc: 'Level finish goal (unique)', category: 'objects', layer: 'entity', entityKind: 'exit', accentColor: '#57d2ff' },
  { id: 'ent_checkpoint', label: 'Checkpoint', shortDesc: 'Saves respawn & heals HP', category: 'objects', layer: 'entity', entityKind: 'checkpoint', accentColor: '#8affc8' },
  { id: 'ent_crate', label: 'Gravity Crate', shortDesc: 'Pushable & magnetic [X/V]', category: 'objects', layer: 'entity', entityKind: 'crate', accentColor: '#ffb03a' },
  { id: 'ent_float_crate', label: 'Float Crate', shortDesc: 'Zero-G & magnetic [X/V] crate', category: 'objects', layer: 'entity', entityKind: 'float_crate', accentColor: '#8affc8' },
  { id: 'ent_plat_h', label: 'Hover Plat (H)', shortDesc: 'Horizontal moving platform (dist & speed)', category: 'objects', layer: 'entity', entityKind: 'plat_h', accentColor: '#798ce0' },
  { id: 'ent_plat_v', label: 'Hover Plat (V)', shortDesc: 'Vertical moving platform (dist & speed)', category: 'objects', layer: 'entity', entityKind: 'plat_v', accentColor: '#798ce0' },
  { id: 'ent_plat_arc', label: 'Hover Plat (Arc)', shortDesc: 'Rotatable [R] arc / orbit platform', category: 'objects', layer: 'entity', entityKind: 'plat_arc', rotatable: true, accentColor: '#38f9d7' },
  { id: 'ent_grapple_node', label: 'Ancre Grappin', shortDesc: 'Anneau magnétique — [X] ou [C] pour te propulser !', category: 'objects', layer: 'entity', entityKind: 'grapple_node', accentColor: '#f59e0b' },
  { id: 'ent_shard', label: 'Data Shard', shortDesc: 'Collectible (+100 pts)', category: 'objects', layer: 'entity', entityKind: 'shard', accentColor: '#8affc8' },
  { id: 'ent_mega_shard', label: 'Mega Shard', shortDesc: 'Rare collectible (+500 pts)', category: 'objects', layer: 'entity', entityKind: 'mega_shard', accentColor: '#fff275' },
  { id: 'ent_key', label: 'Security Key', shortDesc: 'Unlocks Key Doors', category: 'objects', layer: 'entity', entityKind: 'key', accentColor: '#ffd166' },
  { id: 'ent_story_trigger', label: 'Story Trigger', shortDesc: 'Launches a cutscene on first entry', category: 'objects', layer: 'entity', entityKind: 'story_trigger', accentColor: '#c08bff' },
  { id: 'ent_mod_gravity', label: 'Mod: Gravity Flip', shortDesc: 'Unlocks Gravity Flip [F]', category: 'objects', layer: 'entity', entityKind: 'ability_pickup', abilityKey: 'gravityFlip', accentColor: '#8affc8' },
  { id: 'ent_mod_dash', label: 'Mod: Phase Dash', shortDesc: 'Unlocks Dash [Shift] (breaks CRACK)', category: 'objects', layer: 'entity', entityKind: 'ability_pickup', abilityKey: 'dash', accentColor: '#8affc8' },
  { id: 'ent_mod_doublejump', label: 'Mod: Air Boost', shortDesc: 'Unlocks Double Jump [Space]', category: 'objects', layer: 'entity', entityKind: 'ability_pickup', abilityKey: 'doubleJump', accentColor: '#57d2ff' },
  { id: 'ent_mod_magnet', label: 'Mod: Magnet Beam', shortDesc: 'Unlocks Magnet [X / V]', category: 'objects', layer: 'entity', entityKind: 'ability_pickup', abilityKey: 'magnet', accentColor: '#57d2ff' },
  { id: 'ent_mod_freeze', label: 'Mod: Cryo Freeze', shortDesc: 'Unlocks Cryo Freeze [E] (freezes Water)', category: 'objects', layer: 'entity', entityKind: 'ability_pickup', abilityKey: 'freeze', accentColor: '#7ff0ff' },
  { id: 'ent_mod_slowtime', label: 'Mod: Slow Time', shortDesc: 'Unlocks Slow Time [Q]', category: 'objects', layer: 'entity', entityKind: 'ability_pickup', abilityKey: 'slowTime', accentColor: '#a78bfa' },
  { id: 'ent_mod_hacking', label: 'Mod: Neural Hack', shortDesc: 'Unlocks Neural Hack [H] (enemy control)', category: 'objects', layer: 'entity', entityKind: 'ability_pickup', abilityKey: 'hacking', accentColor: '#38f9d7' },

  // Enemies (21 Faction Units & Boss)
  { id: 'ent_sentinel', label: 'Sentinel (S-04)', shortDesc: 'Rotatable [R] ground patroller', category: 'enemies', layer: 'entity', entityKind: 'sentinel', rotatable: true, accentColor: '#e879f9' },
  { id: 'ent_drone', label: 'Drone (D-02)', shortDesc: 'Orbital searchlight probe', category: 'enemies', layer: 'entity', entityKind: 'drone', accentColor: '#4ef2d2' },
  { id: 'ent_turret', label: 'Turret (T-03)', shortDesc: 'Rotatable [R] 4-wall 2-HP turret', category: 'enemies', layer: 'entity', entityKind: 'turret', rotatable: true, accentColor: '#ff3e7f' },
  { id: 'ent_jumper', label: 'Jumper (J-04)', shortDesc: 'Kinetic charging leaper', category: 'enemies', layer: 'entity', entityKind: 'jumper', accentColor: '#f472b6' },
  { id: 'ent_shield', label: 'Shield (SH-05)', shortDesc: 'Rotatable [R] Aegis — flank rear!', category: 'enemies', layer: 'entity', entityKind: 'shield', rotatable: true, accentColor: '#5eead4' },
  { id: 'ent_parasite', label: 'Parasite (P-06)', shortDesc: 'Siphons BFS conduits & tubes', category: 'enemies', layer: 'entity', entityKind: 'parasite', accentColor: '#c06cff' },
  { id: 'ent_blinker', label: 'Blinker (B-07)', shortDesc: 'Phase warper (Cyan KO bonus)', category: 'enemies', layer: 'entity', entityKind: 'blinker', accentColor: '#d946ef' },
  { id: 'ent_shooter', label: 'Shooter (R-08)', shortDesc: 'Rotatable [R] tri-rail artillery — crit during cyan cool!', category: 'enemies', layer: 'entity', entityKind: 'shooter', rotatable: true, accentColor: '#e879f9' },
  { id: 'ent_alarm', label: 'Alarm (A-10)', shortDesc: 'Bi-rotor acoustic beacon', category: 'enemies', layer: 'entity', entityKind: 'alarm', accentColor: '#ff2a78' },
  { id: 'ent_magnet', label: 'Magnet (M-11)', shortDesc: 'Dipole pull/repulse — hit cyan!', category: 'enemies', layer: 'entity', entityKind: 'magnet', accentColor: '#f472b6' },
  { id: 'ent_manta', label: 'Manta (H-12)', shortDesc: 'Basin hunter — breach & cool', category: 'enemies', layer: 'entity', entityKind: 'manta', accentColor: '#38f9d7' },
  { id: 'ent_cutter', label: 'Cutter (C-13)', shortDesc: 'Rotatable [R] floor/ceiling blade slasher', category: 'enemies', layer: 'entity', entityKind: 'cutter', rotatable: true, accentColor: '#ff2e97' },
  { id: 'ent_lens', label: 'Lens (L-14)', shortDesc: 'Mirror-shard bounce laser prism', category: 'enemies', layer: 'entity', entityKind: 'lens', accentColor: '#67f2e8' },
  { id: 'ent_coil', label: 'Coil (W-15)', shortDesc: 'Serpentine harpoon — hit tail or anchored!', category: 'enemies', layer: 'entity', entityKind: 'coil', accentColor: '#c06cff' },
  { id: 'ent_tether', label: 'Tether (X-16)', shortDesc: 'Dyade de Coupure — dash cord to sever!', category: 'enemies', layer: 'entity', entityKind: 'tether', accentColor: '#e040fb' },
  { id: 'ent_lattice', label: 'Lattice (F-21)', shortDesc: '4-Shard Fractal — dash cyan Relay Core!', category: 'enemies', layer: 'entity', entityKind: 'lattice', accentColor: '#38f9d7' },
  { id: 'ent_horizon', label: 'Horizon (Z-22)', shortDesc: 'Zero-G Anomaly — dash Cyan Slingshot Gate!', category: 'enemies', layer: 'entity', entityKind: 'horizon', accentColor: '#38f9d7' },
  { id: 'ent_pendulum', label: 'Pendulum (V-18)', shortDesc: 'Adaptive ceiling scythe — dash Cyan Clutch in Stall!', category: 'enemies', layer: 'entity', entityKind: 'pendulum', accentColor: '#e040fb' },
  { id: 'ent_glaive', label: 'Glaive (R-29)', shortDesc: 'Rotatable [R] boomerang falcon — deflect Cyan blade!', category: 'enemies', layer: 'entity', entityKind: 'glaive', rotatable: true, accentColor: '#38f9d7' },
  { id: 'ent_dredge', label: 'Dredge (D-30)', shortDesc: 'Rotatable [R] sub-surface shark — breach, Freeze [E] & Magnet [X/V]!', category: 'enemies', layer: 'entity', entityKind: 'dredge', rotatable: true, accentColor: '#ff3cac' },
  { id: 'ent_boss', label: 'Sentinel Prime (Ω-01)', shortDesc: 'Final Boss · 6 HP Sovereign', category: 'enemies', layer: 'entity', entityKind: 'boss', accentColor: '#ff2a78' },
];

export type EditorTool = 'select' | 'brush' | 'erase' | 'rect' | 'fill' | 'eyedropper' | 'rotate';

export interface RenderPipelineFlags {
  parallax: boolean;
  autoTile: boolean;
  lightmap: boolean;
  emissive: boolean;
  foreground: boolean;
  grayscale: boolean;
}

export interface HudSnapshot {
  score: number;
  hp: number;
  maxHp: number;
  shardsCollected: number;
  shardsTotal: number;
  keys: number;
  dashReady: boolean;
  dashCooldown: number;
  freezeReady: boolean;
  freezeCooldown: number;
  freezeActive: number;
  slowReady: boolean;
  slowCooldown: number;
  slowActive: number;
  magnetMode: 'off' | 'attract' | 'repel';
  airJumpReady: boolean;
  gravDir: GravityDir;
  inZeroG: boolean;
  elapsedTime: number;
  deaths: number;
  levelName: string;
  zoneName: string;
  hint: string;
  abilities: LevelAbilities;
  carryingTube: WireType | null;
  carryingTubeCharge: number | null;
  hackingActive: boolean;
  hackingReady: boolean;
  hackingCooldown: number;
  hackingBattery: number;
  hackingMaxBattery: number;
  hackingUnitName: string | null;
  hackingUnitHint: string | null;
  hackingBodyInDanger: boolean;
  boss: {
    name: string;
    hp: number;
    maxHp: number;
    overdrive: boolean;
    vulnerable: boolean;
  } | null;
  unlockBannerKey?: AbilityKey | null;
  outcome: 'none' | 'victory' | 'defeat';
}

export type CutsceneSpeakerId = 'nova' | 'ai' | 'sentinel' | 'system';

export type CutsceneMood = 'calm' | 'alert' | 'corrupted';

export type CutsceneStep =
  | {
      id: string;
      type: 'dialogue';
      speaker: CutsceneSpeakerId;
      name: string;
      text: string;
      mood?: CutsceneMood;
      accent?: string;
    }
  | {
      id: string;
      type: 'camera';
      col: number;
      row: number;
      zoom?: number;
      durationSec?: number;
      holdSec?: number;
    }
  | {
      id: string;
      type: 'wait';
      durationSec: number;
    }
  | {
      id: string;
      type: 'fx';
      effect: 'shake' | 'shockwave' | 'flash' | 'slowmo';
      col?: number;
      row?: number;
      color?: string;
      durationSec?: number;
    }
  | {
      id: string;
      type: 'actor';
      action?: 'walk' | 'run' | 'dash' | 'flip_gravity' | 'pose';
      targetCol?: number;
      facing?: 1 | -1;
      moveDx?: number;
      durationSec?: number;
    }
  | {
      id: string;
      type: 'title_card';
      kicker?: string;
      title: string;
      subtitle?: string;
      zone?: ZoneId;
      durationSec?: number;
    }
  | {
      id: string;
      type: 'cg_card';
      title: string;
      subtitle: string;
      zone?: ZoneId;
      durationSec?: number;
    }
  | {
      id: string;
      type: 'media_video';
      title?: string;
      mediaId?: string;
      url?: string;
      caption?: string;
      muted?: boolean;
    }
  | {
      id: string;
      type: 'media_image';
      title?: string;
      mediaId?: string;
      url?: string;
      audioMediaId?: string;
      durationSec?: number;
      caption?: string;
      pan?: 'none' | 'zoom_in' | 'zoom_out' | 'pan_right';
    };

export interface CutsceneSequence {
  id: string;
  title: string;
  steps: CutsceneStep[];
}

export interface WorldRoom {
  level: LevelData;
  worldCol: number;
  worldRow: number;
}

export type EdgeDirection = 'left' | 'right' | 'top' | 'bottom';

export interface EdgeNeighborRoom {
  roomId: string;
  roomName: string;
  zone: ZoneId;
  worldCol: number;
  worldRow: number;
  cols: number;
  rows: number;
  tiles: number[][];
  rotations?: number[][];
  entities?: PlacedEntity[];
}

export interface WorldData {
  id: string;
  name: string;
  startRoomId: string;
  startAbilities: LevelAbilities;
  rooms: WorldRoom[];
  cutscenes: CutsceneSequence[];
  isBuiltIn?: boolean;
  updatedAt?: number;
}

export interface RoomDeltaState {
  brokenCrackCells: number[];
  unlockedKeyDoorCells: number[];
  activeSwitchCells: number[];
  switchBlockOn?: boolean;
  collectedEntityIds: string[];
  defeatedBoss?: boolean;
}

export interface MetroidvaniaSaveState {
  worldId: string;
  currentRoomId: string;
  saveRoomId: string;
  saveSpawnX: number;
  saveSpawnY: number;
  unlockedAbilities: LevelAbilities;
  hp: number;
  maxHp: number;
  keysHeld: number;
  score: number;
  elapsedTime: number;
  visitedRoomIds: string[];
  activatedCheckpoints?: string[];
  playedCutscenes: string[];
  roomDeltas: Record<string, RoomDeltaState>;
  updatedAt: number;
}

export interface RoomTransitionRequest {
  fromRoomId: string;
  exitEdge: EdgeDirection;
  targetRoomId: string;
  globalX: number;
  globalY: number;
  enterVx: number;
  enterVy: number;
  enterGravDir: GravityDir;
  enterFacing: 1 | -1;
  cameraGlobalX: number;
  cameraGlobalY: number;
  zoneBlendFrom?: ZoneId;
}

export interface WorldValidationIssue {
  severity: 'error' | 'warning';
  roomId?: string;
  message: string;
}

export interface ContinuousRoomRegion {
  id: string;
  name: string;
  hint: string;
  zone: ZoneId;
  localCol0: number;
  localRow0: number;
  cols: number;
  rows: number;
}

export interface CompiledContinuousWorld {
  level: LevelData;
  minCol: number;
  minRow: number;
  regions: ContinuousRoomRegion[];
  roomIndexGrid: Int16Array;
  entityOriginRoom: Record<string, string>;
  startRegionId: string;
  playedCutscenes: string[];
  saveSpawnPx?: { x: number; y: number };
}
