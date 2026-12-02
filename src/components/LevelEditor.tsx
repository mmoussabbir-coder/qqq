import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brush,
  Eraser,
  Square,
  PaintBucket,
  Pipette,
  Undo2,
  Redo2,
  Play,
  Save,
  Grid3X3,
  Zap,
  Sun,
  ZoomIn,
  ZoomOut,
  Maximize2,
  FileJson,
  AlertTriangle,
  CheckCircle2,
  X,
  Download,
  Upload,
  Copy,
  Sliders,
  Layers,
  RotateCw,
  Compass,
  Film,
  Sparkles,
  MousePointer,
  Trash2,
} from 'lucide-react';
import { WorldAtlasPanel } from './WorldAtlasPanel';
import { audioEngine } from '../game/audio';
import {
  applyBrushAt,
  applyBrushInPlace,
  applyFloodFill,
  applyRectFill,
  createHistory,
  EditorHistory,
  eraseCellAt,
  eraseCellInPlace,
  isRotatableTile,
  pickPaletteIdAt,
  pushHistory,
  redoHistory,
  rotateCellAt,
  undoHistory,
} from '../game/editorLogic';
import {
  MAX_COLS,
  MAX_ROWS,
  MIN_COLS,
  MIN_ROWS,
  CAMPAIGN_LEVELS,
  cloneLevel,
  createEmptyLevel,
  parseLevelJson,
  resizeLevel,
  serializeLevelJson,
  validateLevel,
} from '../game/levelSchema';
import { GravityRenderer } from '../game/renderer';
import {
  autoAlignNeighborBorders,
  getRoomEdgeNeighbors,
  resizeWorldRoom,
  syncCellAcrossTouchingBorder,
} from '../game/worldSchema';
import {
  AbilityKey,
  EdgeNeighborRoom,
  EditorTool,
  LevelData,
  PALETTE_ITEMS,
  PaletteCategory,
  PaletteItem,
  PlacedEntity,
  Rotation,
  TILE_SIZE,
  TileType,
  WireType,
  WorldData,
  ZONE_LIST,
  ZoneId,
} from '../game/types';

interface LevelEditorProps {
  initialLevel: LevelData;
  customLevels: LevelData[];
  onSaveLevel: (level: LevelData) => LevelData;
  onPlayTest: (level: LevelData) => void;
  onExitEditor: () => void;
  onUpdateWorkingLevel: (level: LevelData) => void;
  initialWorld?: WorldData;
  initialStudioTab?: 'room' | 'atlas';
  onSaveWorld?: (world: WorldData) => WorldData;
  onUpdateWorkingWorld?: (world: WorldData) => void;
  onPlayWorldFromRoom?: (world: WorldData, roomId: string) => void;
}

const CATEGORIES: Array<{ id: PaletteCategory; label: string }> = [
  { id: 'terrain', label: 'Terrain' },
  { id: 'hazards', label: 'Hazards' },
  { id: 'wiring', label: 'Wiring' },
  { id: 'objects', label: 'Objects' },
  { id: 'enemies', label: 'Enemies' },
];

const PaletteIcon: React.FC<{ item: PaletteItem }> = ({ item }) => {
  const c = item.accentColor;
  return (
    <svg viewBox="0 0 28 28" className="w-7 h-7 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="24" height="24" rx="4" fill="#0d132b" stroke="#2c3769" strokeWidth="1.2" />
      {item.layer === 'tile' && item.id === 'tile_solid' && (
        <rect x="5" y="5" width="18" height="18" rx="2" fill="#2a3260" stroke={c} strokeWidth="2" />
      )}
      {item.id === 'tile_thin_solid' && (
        <>
          <rect x="4" y="6" width="20" height="6" rx="1" fill="#2a3260" stroke={c} strokeWidth="1.6" />
          <line x1="6" y1="8.5" x2="22" y2="8.5" stroke="#c8d6ff" strokeWidth="1" />
        </>
      )}
      {item.id === 'tile_oneway' && (
        <>
          <rect x="4" y="8" width="20" height="4.5" rx="1" fill="#1e2a4d" stroke={c} strokeWidth="1.2" />
          <line x1="5" y1="8.5" x2="23" y2="8.5" stroke="#d8f6ff" strokeWidth="1.4" />
          <path d="M9 19 L14 14.5 L19 19" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {item.id === 'tile_bridge_deck' && (
        <>
          <path d="M4 16 Q14 21 24 16" fill="none" stroke="#6c84bd" strokeWidth="1.3" />
          <rect x="4" y="10" width="6" height="5" rx="0.8" fill="#233054" stroke={c} strokeWidth="1.1" />
          <rect x="11" y="10" width="6" height="5" rx="0.8" fill="#233054" stroke={c} strokeWidth="1.1" />
          <rect x="18" y="10" width="6" height="5" rx="0.8" fill="#233054" stroke={c} strokeWidth="1.1" />
        </>
      )}
      {item.id === 'tile_ice' && (
        <>
          <rect x="5" y="5" width="18" height="18" rx="2" fill="#2b86ab" stroke={c} strokeWidth="1.8" />
          <line x1="8" y1="12" x2="15" y2="7" stroke="#e4feff" strokeWidth="1.6" />
        </>
      )}
      {item.id === 'tile_sticky' && (
        <rect x="5" y="5" width="18" height="18" rx="2" fill="#335224" stroke={c} strokeWidth="1.8" />
      )}
      {item.id === 'tile_bounce' && (
        <>
          <rect x="6" y="17" width="16" height="6" rx="1" fill="#1b2542" stroke="#53679e" strokeWidth="1" />
          <path d="M9 17 L19 12 M19 17 L9 12" stroke="#6d82bd" strokeWidth="1.4" />
          <rect x="5" y="9" width="18" height="4" rx="1.2" fill={c} stroke="#fff3c4" strokeWidth="0.9" />
          <path d="M10.5 7 L14 4.2 L17.5 7" fill="none" stroke="#ffe484" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {(item.id === 'tile_convey_l' || item.id === 'tile_convey_r') && (
        <>
          <rect x="4" y="9" width="20" height="10" rx="2" fill="#23283d" stroke={c} strokeWidth="1.4" />
          <path
            d={item.id === 'tile_convey_r' ? 'M11 11 L17 14 L11 17' : 'M17 11 L11 14 L17 17'}
            fill="none"
            stroke={c}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
      {item.id === 'tile_crack' && (
        <>
          <rect x="5" y="5" width="18" height="18" rx="1.8" fill="#090d1c" stroke="#5c6da8" strokeWidth="1.2" />
          <polygon points="6,6 15,6 13,12 6,13" fill="#2b3866" />
          <polygon points="17,6 22,6 22,14 15,12" fill="#35457a" />
          <polygon points="6,15 12,14 14,22 6,22" fill="#232e54" />
          <polygon points="15,14 22,16 22,22 16,22" fill="#2b3866" />
          <path d="M16 5.5 L14 12.5 L6 14 M14 12.5 L22 15 M12.5 14 L15 22.5" fill="none" stroke={c} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M16 5.5 L14 12.5 L6 14" fill="none" stroke="#ffe8c6" strokeWidth="0.7" />
        </>
      )}
      {item.id === 'tile_fall' && (
        <rect x="6" y="6" width="16" height="16" rx="2" fill="#5c3c36" stroke={c} strokeWidth="1.8" strokeDasharray="3 2" />
      )}
      {item.id === 'tile_antigrav' && (
        <rect x="5" y="5" width="18" height="18" rx="2" fill="rgba(138,255,200,0.16)" stroke={c} strokeWidth="1.5" strokeDasharray="3 2" />
      )}
      {(item.id === 'tile_portal_a' || item.id === 'tile_portal_b') && (
        <>
          <circle cx="14" cy="14" r="8" fill={item.id === 'tile_portal_a' ? '#072a30' : '#2a0730'} stroke={c} strokeWidth="2.2" strokeDasharray="8 3" />
          <circle cx="14" cy="14" r="4.2" fill="none" stroke="#ffffff" strokeWidth="1.3" opacity="0.85" />
          <circle cx="14" cy="14" r="1.8" fill={c} />
        </>
      )}
      {item.id === 'tile_switch_trig' && (
        <>
          <rect x="5" y="5" width="18" height="18" rx="3" fill="#141c36" stroke={c} strokeWidth="1.6" />
          <rect x="8" y="10" width="5.5" height="8" rx="1" fill="#38f9d7" />
          <rect x="14.5" y="10" width="5.5" height="8" rx="1" fill="#e040fb" opacity="0.7" />
        </>
      )}
      {item.id === 'tile_switch_a' && (
        <>
          <rect x="5" y="5" width="18" height="18" rx="2" fill="#103942" stroke={c} strokeWidth="2" />
          <polygon points="14,9 19,14 14,19 9,14" fill="none" stroke="#ffffff" strokeWidth="1.3" />
        </>
      )}
      {item.id === 'tile_switch_b' && (
        <>
          <rect x="5" y="5" width="18" height="18" rx="2" fill="rgba(224,64,251,0.12)" stroke={c} strokeWidth="1.8" strokeDasharray="4 2.5" />
          <polygon points="14,9 19,14 14,19 9,14" fill="none" stroke={c} strokeWidth="1.3" />
        </>
      )}
      {item.id === 'tile_spike' && (
        <path d="M5 22 L10 8 L14 22 L18 8 L23 22 Z" fill={c} />
      )}
      {item.id === 'tile_plasma' && (
        <rect x="4" y="10" width="20" height="13" rx="2" fill={c} />
      )}
      {item.id === 'tile_water' && (
        <path d="M4 13 Q9 9 14 13 T24 13 V23 H4 Z" fill={c} />
      )}
      {item.id === 'tile_laser' && (
        <line x1="14" y1="4" x2="14" y2="24" stroke={c} strokeWidth="3.5" />
      )}
      {item.id === 'tile_egate' && (
        <>
          <rect x="10" y="4" width="8" height="20" fill="#2b3566" stroke={c} strokeWidth="1.5" />
          <line x1="14" y1="6" x2="14" y2="22" stroke={c} strokeWidth="2" />
        </>
      )}
      {item.id === 'tile_bridge' && (
        <rect x="4" y="11" width="20" height="5" rx="1" fill={c} />
      )}
      {item.id === 'tile_keydoor' && (
        <>
          <rect x="9" y="4" width="10" height="20" rx="1" fill="#3a2d15" stroke={c} strokeWidth="1.6" />
          <circle cx="14" cy="13" r="2.2" fill={c} />
        </>
      )}
      {item.id === 'wire_source' && (
        <circle cx="14" cy="14" r="7" fill="none" stroke={c} strokeWidth="2.4" />
      )}
      {item.id === 'wire_switch' && (
        <>
          <rect x="7" y="18" width="14" height="4" fill="#4b59a5" />
          <line x1="14" y1="18" x2="19" y2="8" stroke={c} strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
      {item.id === 'wire_conduit' && (
        <path d="M4 14 H24 M14 4 V24" stroke={c} strokeWidth="2.6" />
      )}
      {item.id === 'wire_capacitor' && (
        <rect x="8" y="6" width="12" height="16" rx="2" fill="#172347" stroke={c} strokeWidth="2" />
      )}
      {item.id === 'wire_tube_straight' && (
        <>
          <rect x="4" y="10" width="20" height="8" rx="1.5" fill="#121c38" stroke="#5c72b8" strokeWidth="1.2" />
          <line x1="4" y1="14" x2="24" y2="14" stroke={c} strokeWidth="3" />
          <rect x="3" y="9" width="2.5" height="10" rx="0.8" fill="#4f64a8" />
          <rect x="22.5" y="9" width="2.5" height="10" rx="0.8" fill="#4f64a8" />
        </>
      )}
      {item.id === 'wire_tube_elbow' && (
        <>
          <path d="M14 4 V14 H24" fill="none" stroke="#3c4d85" strokeWidth="7.5" strokeLinejoin="round" />
          <path d="M14 4 V14 H24" fill="none" stroke={c} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="14" cy="14" r="3" fill="#0d1730" stroke={c} strokeWidth="1.2" />
        </>
      )}
      {item.id === 'wire_tube_tee' && (
        <>
          <path d="M4 14 H24 M14 4 V14" fill="none" stroke="#3c4d85" strokeWidth="7" strokeLinejoin="round" />
          <path d="M4 14 H24 M14 4 V14" fill="none" stroke={c} strokeWidth="2.8" strokeLinejoin="round" />
          <circle cx="14" cy="14" r="2.8" fill="#0d1730" stroke={c} strokeWidth="1.2" />
        </>
      )}
      {item.id === 'ent_plate' && (
        <rect x="5" y="17" width="18" height="5" rx="1" fill={c} />
      )}
      {item.id === 'ent_spawn' && (
        <>
          <rect x="8" y="6" width="12" height="16" rx="4" fill="#e6f2ff" />
          <rect x="11" y="9" width="7" height="4" rx="1" fill={c} />
        </>
      )}
      {item.id === 'ent_exit' && (
        <circle cx="14" cy="14" r="8" fill="none" stroke={c} strokeWidth="2.8" strokeDasharray="6 3" />
      )}
      {item.id === 'ent_checkpoint' && (
        <>
          <rect x="13" y="10" width="2.5" height="13" fill="#5e6fb8" />
          <circle cx="14.2" cy="8" r="3.5" fill={c} />
        </>
      )}
      {(item.id === 'ent_crate' || item.id === 'ent_float_crate') && (
        <rect x="6" y="6" width="16" height="16" rx="3" fill={item.id === 'ent_float_crate' ? '#263469' : '#6e4722'} stroke={c} strokeWidth="1.8" />
      )}
      {(item.id === 'ent_plat_h' || item.id === 'ent_plat_v') && (
        <>
          <rect x="4" y="11" width="20" height="6" rx="1.5" fill="#2b3569" stroke={c} strokeWidth="1.6" />
          <circle cx="14" cy="14" r="2" fill="#8affc8" />
        </>
      )}
      {item.id === 'ent_plat_arc' && (
        <>
          <circle cx="14" cy="8" r="2.2" fill="#202a52" stroke={c} strokeWidth="1.4" />
          <path d="M6.5 16 A9 9 0 0 0 21.5 16" fill="none" stroke={c} strokeWidth="1.3" strokeDasharray="2.5 2" />
          <rect x="7" y="16" width="14" height="5" rx="1.5" fill="#2b3569" stroke={c} strokeWidth="1.5" />
        </>
      )}
      {(item.id === 'ent_shard' || item.id === 'ent_mega_shard') && (
        <polygon points="14,4 21,14 14,24 7,14" fill={c} />
      )}
      {item.id === 'ent_key' && (
        <>
          <circle cx="10" cy="14" r="3.5" fill="none" stroke={c} strokeWidth="2" />
          <line x1="13.5" y1="14" x2="22" y2="14" stroke={c} strokeWidth="2" />
        </>
      )}
      {item.id === 'tile_tesla_node' && (
        <>
          <circle cx="14" cy="14" r="9" fill="#0c1b2e" stroke={c} strokeWidth="2" />
          <circle cx="14" cy="14" r="5.5" fill="none" stroke="#fbbf24" strokeWidth="1.4" strokeDasharray="3 2" />
          <path d="M15 8 L11 14 H14 L13 20 L17 14 H14 Z" fill="#ffffff" />
        </>
      )}
      {item.id === 'tile_cryo_piston' && (
        <>
          <rect x="6" y="13" width="16" height="11" rx="2.5" fill="#0e1e36" stroke={c} strokeWidth="1.8" />
          <rect x="8" y="4" width="12" height="9" rx="2" fill="rgba(125,211,252,0.4)" stroke="#e0faff" strokeWidth="1.5" strokeDasharray="3 2" />
          <path d="M14 6 L17 10 H11 Z" fill="#ffffff" />
        </>
      )}
      {item.id === 'tile_kinetic_mem' && (
        <>
          <polygon points="14,3 23,8.5 23,19.5 14,25 5,19.5 5,8.5" fill="rgba(40,28,10,0.75)" stroke={c} strokeWidth="1.8" />
          <path d="M9 14 H18 M15 10 L19 14 L15 18" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {item.id === 'tile_wind' && (
        <>
          <rect x="5" y="10" width="18" height="13" rx="3" fill="#131b36" stroke={c} strokeWidth="1.6" />
          <circle cx="14" cy="16.5" r="3.2" fill="#38f9d7" />
          <path d="M9 8 L9 4 M14 8 L14 3 M19 8 L19 4" stroke="#9ff7ff" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {(item.id === 'tile_beat_a' || item.id === 'tile_beat_b') && (
        <>
          <rect x="4" y="4" width="20" height="20" rx="3" fill="#10182b" stroke={c} strokeWidth="1.8" />
          <circle cx="14" cy="14" r="6" fill="none" stroke={c} strokeWidth="1.4" />
          <text x="14" y="17.5" textAnchor="middle" fontSize="9.5" fontWeight="bold" fill="#ffffff">
            {item.id === 'tile_beat_a' ? '1' : '2'}
          </text>
        </>
      )}
      {item.id === 'tile_bumper' && (
        <>
          <polygon points="10,4 18,4 24,10 24,18 18,24 10,24 4,18 4,10" fill="#181429" stroke={c} strokeWidth="1.8" />
          <path d="M10 18 L18 10 M12 10 H18 V16" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {item.id === 'tile_glass' && (
        <>
          <rect x="4" y="4" width="20" height="20" rx="2" fill="rgba(128,232,255,0.28)" stroke={c} strokeWidth="1.6" />
          <path d="M6 12 L12 6 M10 22 L22 10" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" opacity="0.75" />
        </>
      )}
      {item.id === 'tile_electro_wall' && (
        <>
          <rect x="4" y="4" width="20" height="20" rx="2" fill="#181024" stroke={c} strokeWidth="2" />
          <path d="M15 7 L10 15 H14 L13 21 L18 13 H14 Z" fill="#ffd166" />
        </>
      )}
      {item.id === 'ent_grapple_node' && (
        <>
          <circle cx="14" cy="14" r="8" fill="none" stroke={c} strokeWidth="1.8" strokeDasharray="5 3" />
          <circle cx="14" cy="14" r="4" fill="#0e1630" stroke="#38f9d7" strokeWidth="1.6" />
          <circle cx="14" cy="14" r="1.6" fill="#ffffff" />
        </>
      )}
      {item.id === 'ent_sentinel' && (
        <>
          <path d="M5 11 L10 8 L20 9 L23 14 L21 19 L7 19 Z" fill="#1b2238" stroke="#536599" strokeWidth="1.2" />
          <rect x="13" y="11" width="7" height="4.5" rx="1.5" fill="#04060d" />
          <circle cx="17.5" cy="13.2" r="1.8" fill="#e879f9" />
          <ellipse cx="14" cy="22" rx="7" ry="1.8" fill="rgba(232,121,249,0.45)" />
        </>
      )}
      {item.id === 'ent_drone' && (
        <>
          <ellipse cx="14" cy="6.5" rx="7.5" ry="2" fill="none" stroke="#4ef2d2" strokeWidth="1.4" />
          <circle cx="14" cy="14.5" r="6" fill="#1b2238" stroke="#536599" strokeWidth="1.3" />
          <circle cx="14" cy="14.5" r="3.4" fill="#04060d" />
          <circle cx="14.5" cy="14.5" r="1.8" fill="#e879f9" />
          <path d="M11 20 L11 24 M17 20 L17 24" stroke="#4ef2d2" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
      {item.id === 'ent_turret' && (
        <>
          <path d="M6 4 H22 L19 9 H9 Z" fill="#232c47" stroke="#536599" strokeWidth="1.1" />
          <rect x="9" y="5.5" width="2.2" height="1.8" fill="#4ef2d2" />
          <rect x="16.8" y="5.5" width="2.2" height="1.8" fill="#4ef2d2" />
          <path d="M8 10 H20 L18 17 Q14 20 10 17 Z" fill="#1b2238" stroke="#536599" strokeWidth="1.2" />
          <circle cx="14" cy="14.5" r="2.2" fill="#e879f9" />
          <line x1="14" y1="18" x2="14" y2="24" stroke="#ff3e7f" strokeWidth="2.2" />
        </>
      )}
      {item.id === 'ent_jumper' && (
        <>
          <path d="M9 6 H19 L22 12 L20.5 18 H7.5 L6 12 Z" fill="#1b2238" stroke="#536599" strokeWidth="1.3" />
          <rect x="9.5" y="9" width="9" height="4.8" rx="1.8" fill="#04060d" />
          <circle cx="15.2" cy="11.4" r="1.9" fill="#e879f9" />
          <ellipse cx="14" cy="21" rx="6.5" ry="2" fill="#121829" stroke="#4ef2d2" strokeWidth="1.3" />
        </>
      )}
      {item.id === 'ent_shield' && (
        <>
          <rect x="5" y="10" width="3" height="8" rx="1.2" fill="#4ef2d2" />
          <path d="M8 6 H16 L18 10 V20 L15 23 H8 Z" fill="#1b2238" stroke="#536599" strokeWidth="1.2" />
          <rect x="11" y="9" width="5" height="4.5" rx="1" fill="#04060d" />
          <circle cx="14" cy="11.2" r="1.5" fill="#e879f9" />
          <path d="M20 5 Q25 14 20 23" fill="none" stroke="#f0abfc" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
      {item.id === 'ent_parasite' && (
        <>
          <ellipse cx="14" cy="11.5" rx="6.5" ry="4.5" fill="#d946ef" opacity="0.85" />
          <path d="M5 17 Q9 9 13 11 L12 18 H6 Z M15 11 Q20 10 23 16 L21 18 H15 Z" fill="#1b2238" stroke="#536599" strokeWidth="1.1" />
          <circle cx="19" cy="15" r="1.4" fill="#e879f9" />
          <path d="M10 19 L9 23 M14 19 L14 23.5 M18 19 L19 23" stroke="#4ef2d2" strokeWidth="1.3" strokeLinecap="round" />
        </>
      )}
      {item.id === 'ent_blinker' && (
        <>
          <ellipse cx="14" cy="14.5" rx="9" ry="2.8" fill="none" stroke="#e879f9" strokeWidth="1.4" />
          <polygon points="14,4 20,12 14,10.5 8,12" fill="#1b2238" stroke="#536599" strokeWidth="1.1" />
          <polygon points="9,16.5 14,15 19,16.5 14,24" fill="#1b2238" stroke="#536599" strokeWidth="1.1" />
          <ellipse cx="14" cy="13.8" rx="4" ry="1.6" fill="#4ef2d2" />
          <ellipse cx="14" cy="9" rx="1.2" ry="2" fill="#e879f9" />
        </>
      )}
      {item.id === 'ent_shooter' && (
        <>
          <ellipse cx="10.5" cy="23.5" rx="6.5" ry="1.6" fill="#38f6d2" opacity="0.78" />
          <path d="M4.5 15 L6.2 9.2 Q7.4 7.4 10.5 7.4 L14.5 7.8 Q16.8 8.3 17.6 11 L18.2 15 Z" fill="#1b2238" stroke="#5b70a8" strokeWidth="1.1" />
          <path d="M5.5 16.5 H17.2 L15.6 20.5 H7 Z" fill="#151b2d" stroke="#455582" strokeWidth="1" />
          <rect x="10.5" y="10.2" width="5.2" height="3.2" rx="1.5" fill="#04060d" />
          <circle cx="13.6" cy="11.8" r="1.35" fill="#e879f9" />
          <line x1="18.2" y1="10.2" x2="24.2" y2="10.2" stroke="#7d96c8" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="18.0" y1="13.6" x2="26.2" y2="13.6" stroke="#e879f9" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="18.2" y1="17.0" x2="24.2" y2="17.0" stroke="#7d96c8" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
      {item.id === 'ent_alarm' && (
        <>
          <line x1="6" y1="5" x2="22" y2="5" stroke="#38f9d7" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="6" y1="23" x2="22" y2="23" stroke="#38f9d7" strokeWidth="1.6" strokeLinecap="round" />
          <polygon points="9,8 19,8 22,14 19,20 9,20 6,14" fill="#1b2238" stroke="#5b70a8" strokeWidth="1.2" />
          <circle cx="14" cy="14" r="3.4" fill="#050814" />
          <circle cx="14" cy="14" r="1.9" fill="#ff2a78" />
        </>
      )}
      {item.id === 'ent_magnet' && (
        <>
          <ellipse cx="14" cy="14" rx="10" ry="3.2" fill="none" stroke="#38f9d7" strokeWidth="1.3" transform="rotate(-24 14 14)" />
          <path d="M8 12 A6 6 0 0 1 20 12 Z" fill="#1b2238" stroke="#ff2e93" strokeWidth="1.4" />
          <path d="M8 16 A6 6 0 0 0 20 16 Z" fill="#1b2238" stroke="#38f9d7" strokeWidth="1.4" />
          <circle cx="14" cy="14" r="2.2" fill="#38f9d7" />
        </>
      )}
      {item.id === 'ent_manta' && (
        <>
          <path d="M23 14 Q14 5 5 8 L9 14 L5 20 Q14 23 23 14 Z" fill="#1b2238" stroke="#5b70a8" strokeWidth="1.2" />
          <path d="M16 12 L9 9.5 M16 16 L9 18.5" stroke="#e879f9" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="18.5" cy="14" r="1.7" fill="#ff2e97" />
        </>
      )}
      {item.id === 'ent_cutter' && (
        <>
          <path d="M5 12 A9 9 0 0 1 16 5" fill="none" stroke="#ff2e97" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M23 14 A9 9 0 0 1 14 23" fill="none" stroke="#ff2e97" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M9 21 A9 9 0 0 1 6 13" fill="none" stroke="#ff2e97" strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="14" cy="14" r="5.2" fill="#182036" />
          <circle cx="14" cy="14" r="2.6" fill="#060914" />
          <line x1="10.5" y1="14" x2="17.5" y2="14" stroke="#ff2e97" strokeWidth="1.5" />
          <circle cx="14" cy="14" r="1.2" fill="#ffffff" />
        </>
      )}
      {item.id === 'ent_lens' && (
        <>
          <line x1="4" y1="8" x2="14" y2="14" stroke="#ff2e97" strokeWidth="1.3" strokeDasharray="2 1.5" />
          <line x1="14" y1="14" x2="24" y2="20" stroke="#ff2e97" strokeWidth="1.5" />
          <line x1="3" y1="10" x2="7" y2="6" stroke="#67f2e8" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="21" y1="22" x2="25" y2="18" stroke="#67f2e8" strokeWidth="2.2" strokeLinecap="round" />
          <polygon points="14,4 19,10 19,18 14,24 9,18 9,10" fill="#182036" />
          <polygon points="14,10.5 16.5,14 14,17.5 11.5,14" fill="#67f2e8" />
        </>
      )}
      {item.id === 'ent_coil' && (
        <>
          <path d="M22 10 Q16 14 12 12 T4 18" fill="none" stroke="#c06cff" strokeWidth="2" strokeLinecap="round" />
          <polygon points="24,9 18,7 19.5,10.5 17.5,13" fill="#1b2238" />
          <line x1="19" y1="10" x2="22.5" y2="9.3" stroke="#ff2e97" strokeWidth="1.4" />
          <polygon points="15,12.5 11,10.5 12,13 10.5,15" fill="#1b2238" />
          <polygon points="7,17 3,16.5 4.5,18.5 3.5,20" fill="#38f9d7" />
        </>
      )}
      {item.id === 'ent_tether' && (
        <>
          <path d="M14 8 Q17 14 14 20" fill="none" stroke="#e040fb" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M14 8 Q16 14 14 20" fill="none" stroke="#ffffff" strokeWidth="0.9" strokeLinecap="round" />
          <polygon points="6,7 22,7 19,4 9,4" fill="#1e2740" stroke="#95addb" strokeWidth="0.8" />
          <rect x="12" y="5" width="4.5" height="1.3" rx="0.6" fill="#ff2a85" />
          <polygon points="6,21 22,21 19,24 9,24" fill="#1e2740" stroke="#95addb" strokeWidth="0.8" />
          <rect x="12" y="21.7" width="4.5" height="1.3" rx="0.6" fill="#38f9d7" />
        </>
      )}
      {item.id === 'ent_lattice' && (
        <>
          <path d="M8 14 L14 6 L20 14 L14 22 Z" fill="none" stroke="#ff2a85" strokeWidth="1" strokeDasharray="2 1.5" />
          <polygon points="14,3 17,7.5 14,9 11,7.5" fill="#1c2338" stroke="#95addb" strokeWidth="0.8" />
          <polygon points="24.5,14 20,17 18.5,14 20,11" fill="#1c2338" stroke="#38f9d7" strokeWidth="1" />
          <circle cx="20.5" cy="14" r="1.6" fill="#38f9d7" />
          <polygon points="14,25 11,20.5 14,19 17,20.5" fill="#1c2338" stroke="#95addb" strokeWidth="0.8" />
          <polygon points="3.5,14 8,11 9.5,14 8,17" fill="#1c2338" stroke="#95addb" strokeWidth="0.8" />
          <circle cx="7.5" cy="14" r="1.2" fill="#e040fb" />
        </>
      )}
      {item.id === 'ent_horizon' && (
        <>
          <circle cx="14" cy="14" r="11" fill="rgba(56,249,215,0.08)" stroke="rgba(56,249,215,0.35)" strokeWidth="1" strokeDasharray="2.5 2.5" />
          <path d="M5.5 8 A10.8 10.8 0 0 1 19 4.5" fill="none" stroke="#38f9d7" strokeWidth="2.1" strokeLinecap="round" />
          <ellipse cx="14" cy="14" rx="8.5" ry="4.5" fill="none" stroke="#95addb" strokeWidth="1.2" strokeDasharray="6 3" />
          <polygon points="14,5 17,12 16,18 14,23 12,18 11,12" fill="#1b233a" stroke="#95addb" strokeWidth="0.8" />
          <polygon points="14,9 15.2,14 14,19 12.8,14" fill="#e040fb" />
        </>
      )}
      {item.id === 'ent_pendulum' && (
        <>
          <line x1="4" y1="4.5" x2="24" y2="4.5" stroke="#38f9d7" strokeWidth="1.2" strokeLinecap="round" />
          <polygon points="9,4.5 19,4.5 17.5,8.5 10.5,8.5" fill="#1e2740" stroke="#95addb" strokeWidth="0.8" />
          <rect x="11.5" y="6" width="5" height="1.3" rx="0.6" fill="#ff3cac" />
          <path d="M13 8.8 Q11.5 14 13.5 19.5" fill="none" stroke="#e040fb" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M15 8.8 Q13.5 14 15.5 19.5" fill="none" stroke="#ff3cac" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M6.5 18.5 Q14 21 21.5 18.5 Q19 25 14 25.2 Q9 25 6.5 18.5 Z" fill="#1b233a" stroke="#95addb" strokeWidth="0.8" />
          <path d="M7.5 20.5 Q14 26.2 20.5 20.5" fill="none" stroke="#ff3cac" strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
      {item.id === 'ent_glaive' && (
        <>
          <path d="M22 6 C14 6 9 9 7 13 C9 17 14 20 19 21 C15 17 12.5 15 11.5 13 C13 11 16 9 22 6 Z" fill="#1e2740" stroke="#38f9d7" strokeWidth="1.1" />
          <path d="M20.5 7.2 C15.5 9.5 12.5 11 11.5 13 C13 15 15.5 17.2 18.2 20" fill="none" stroke="#38f9d7" strokeWidth="1.3" strokeLinecap="round" />
          <polygon points="10,12 16,8.5 15,15 10.5,21 6.5,18" fill="#1b233a" stroke="#95addb" strokeWidth="0.8" />
          <line x1="8" y1="12.5" x2="13.5" y2="11.5" stroke="#ff3cac" strokeWidth="1.3" strokeLinecap="round" />
        </>
      )}
      {item.id === 'ent_dredge' && (
        <>
          <line x1="3" y1="21" x2="25" y2="21" stroke="#ff3cac" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M23 19.5 C19 15 15 14 12.5 13 C11 8.5 9 6 7 5 C8.5 9.5 8.8 12.5 7.5 14.5 C5 15.5 4 17 3.5 19.5 Z" fill="#1c243b" stroke="#95addb" strokeWidth="0.9" />
          <path d="M7.3 5.5 C8.6 9.5 8.8 12.2 7.8 14.2" fill="none" stroke="#ff3cac" strokeWidth="1.3" strokeLinecap="round" />
          <line x1="14" y1="17" x2="20.5" y2="18.2" stroke="#38f9d7" strokeWidth="1.3" strokeLinecap="round" />
        </>
      )}
      {item.id === 'ent_boss' && (
        <>
          <circle cx="14" cy="13" r="10.5" fill="none" stroke="#e879f9" strokeWidth="1.2" strokeDasharray="4 2.5" />
          <polygon points="14,4 19,9 17,15 14,23 11,15 9,9" fill="#1b2238" stroke="#7c94d4" strokeWidth="1.2" />
          <polygon points="4,10 9,9 8,17 4,15" fill="#1b2238" stroke="#ff2a78" strokeWidth="1.1" />
          <polygon points="24,10 19,9 20,17 24,15" fill="#1b2238" stroke="#ff2a78" strokeWidth="1.1" />
          <circle cx="14" cy="11" r="2" fill="#ff2a78" />
          <circle cx="14" cy="16" r="2.1" fill="#38f9d7" />
        </>
      )}
      {item.id === 'ent_room_door' && (
        <>
          <rect x="6" y="5" width="16" height="18" rx="3" fill="#0d2633" stroke="#38f9d7" strokeWidth="1.8" />
          <path d="M11 10 L16 14 L11 18" fill="none" stroke="#38f9d7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {item.id === 'ent_story_trigger' && (
        <>
          <rect x="5" y="6" width="18" height="16" rx="2" fill="#1d1336" stroke="#c08bff" strokeWidth="1.6" strokeDasharray="3 2" />
          <circle cx="14" cy="14" r="3" fill="#c08bff" />
        </>
      )}
      {item.entityKind === 'ability_pickup' && (
        <>
          <polygon points="14,4 22,9 22,19 14,24 6,19 6,9" fill="#101b38" stroke={c} strokeWidth="2" />
          <circle cx="14" cy="14" r="3.4" fill={c} />
        </>
      )}
    </svg>
  );
};

export const LevelEditor: React.FC<LevelEditorProps> = ({
  initialLevel,
  customLevels,
  onSaveLevel,
  onPlayTest,
  onExitEditor,
  onUpdateWorkingLevel,
  initialWorld,
  initialStudioTab = 'room',
  onSaveWorld,
  onUpdateWorkingWorld,
  onPlayWorldFromRoom,
}) => {
  const [history, setHistory] = useState<EditorHistory>(() => createHistory(initialLevel));
  const level = history.present;
  const [workingWorld, setWorkingWorld] = useState<WorldData | null>(() => initialWorld ?? null);
  const [studioView, setStudioView] = useState<'room' | 'atlas'>(() => (initialWorld ? initialStudioTab : 'room'));
  const [selectedLinkEntId, setSelectedLinkEntId] = useState<string | null>(null);
  const workingWorldRef = useRef<WorldData | null>(workingWorld);
  const worldNeighborsRef = useRef<EdgeNeighborRoom[]>([]);
  const worldOriginRef = useRef<{ worldCol: number; worldRow: number } | null>(null);

  const [sidebarTab, setSidebarTab] = useState<'palette' | 'settings'>('palette');
  const [category, setCategory] = useState<PaletteCategory>('terrain');
  const [selectedId, setSelectedId] = useState<string>('tile_solid');
  const [tool, setTool] = useState<EditorTool>('brush');
  const [brushRotation, setBrushRotation] = useState<Rotation>(0);
  const [showGrid, setShowGrid] = useState(true);
  const [showWiring, setShowWiring] = useState(true);
  const [showLighting, setShowLighting] = useState(false);
  const [zoom, setZoom] = useState(0.82);

  const [resizeCols, setResizeCols] = useState(level.cols);
  const [resizeRows, setResizeRows] = useState(level.rows);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<GravityRenderer | null>(null);

  const camRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(zoom);
  const levelRef = useRef(level);
  const cacheVersionRef = useRef(1);
  const hoverRef = useRef<{ col: number; row: number }>({ col: -1, row: -1 });
  const hoverCoordElRef = useRef<HTMLSpanElement | null>(null);
  const showGridRef = useRef(showGrid);
  const showWiringRef = useRef(showWiring);
  const showLightingRef = useRef(showLighting);
  const selectedItemRef = useRef<PaletteItem | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ col: number; row: number } | null>(null);
  const selectedCellRef = useRef<{ col: number; row: number } | null>(null);
  const [brushMoveDist, setBrushMoveDist] = useState(1.3);
  const [brushMoveSpeed, setBrushMoveSpeed] = useState(1.15);
  const [brushArcDeg, setBrushArcDeg] = useState(150);
  const [brushArcRadius, setBrushArcRadius] = useState(2.2);
  const [brushPanelDismissed, setBrushPanelDismissed] = useState(false);
  const brushParamsRef = useRef({
    moveDist: 1.3,
    moveSpeed: 1.15,
    arcDeg: 150,
    arcRadius: 2.2,
  });
  const sliderStartLevelRef = useRef<LevelData | null>(null);
  const studioViewRef = useRef<'room' | 'atlas'>(studioView);
  const brushRotationRef = useRef<Rotation>(brushRotation);
  const toolRef = useRef<EditorTool>(tool);
  const rectDragRef = useRef<{ c0: number; r0: number; c1: number; r1: number } | null>(null);

  const dragStateRef = useRef<{
    active: boolean;
    mode: 'paint' | 'erase' | 'pan' | 'rect';
    lastCol: number;
    lastRow: number;
    panStartX: number;
    panStartY: number;
    camStartX: number;
    camStartY: number;
    workingLevel: LevelData | null;
    dirty: boolean;
  }>({
    active: false,
    mode: 'paint',
    lastCol: -1,
    lastRow: -1,
    panStartX: 0,
    panStartY: 0,
    camStartX: 0,
    camStartY: 0,
    workingLevel: null,
    dirty: false,
  });

  const spaceHeldRef = useRef(false);

  const selectedItem = useMemo(
    () => PALETTE_ITEMS.find((p) => p.id === selectedId) ?? PALETTE_ITEMS[0],
    [selectedId]
  );
  const validationIssues = useMemo(() => validateLevel(level), [level]);
  const hasErrors = validationIssues.some((i) => i.severity === 'error');

  // Keep refs synced for 60 FPS canvas loop without restarting loop
  useEffect(() => {
    levelRef.current = level;
    cacheVersionRef.current += 1;
    setResizeCols(level.cols);
    setResizeRows(level.rows);
    onUpdateWorkingLevel(level);
    setWorkingWorld((prev) => {
      if (!prev) return prev;
      const idx = prev.rooms.findIndex((r) => r.level.id === level.id);
      if (idx < 0) return prev;
      return {
        ...prev,
        rooms: prev.rooms.map((r, i) => (i === idx ? { ...r, level: cloneLevel(level) } : r)),
        updatedAt: Date.now(),
      };
    });
  }, [level, onUpdateWorkingLevel]);

  useEffect(() => {
    workingWorldRef.current = workingWorld;
    if (workingWorld) {
      const curRoom = workingWorld.rooms.find((r) => r.level.id === level.id);
      worldOriginRef.current = curRoom ? { worldCol: curRoom.worldCol, worldRow: curRoom.worldRow } : null;
      worldNeighborsRef.current = getRoomEdgeNeighbors(workingWorld, level.id);
      onUpdateWorkingWorld?.(workingWorld);
    } else {
      worldOriginRef.current = null;
      worldNeighborsRef.current = [];
    }
  }, [workingWorld, level.id, onUpdateWorkingWorld]);

  const loadRoomIntoEditor = (worldSnap: WorldData, roomId: string, openRoom = true) => {
    const room = worldSnap.rooms.find((r) => r.level.id === roomId);
    if (!room) return;
    setHistory(createHistory(room.level));
    setSelectedLinkEntId(null);
    setSelectedCell(null);
    if (openRoom) {
      setStudioView('room');
      window.setTimeout(() => fitView(), 20);
    }
  };

  const handleApplyWorldChange = (nextWorld: WorldData) => {
    setWorkingWorld(nextWorld);
    const updatedRoom = nextWorld.rooms.find((r) => r.level.id === levelRef.current.id);
    if (updatedRoom) {
      setHistory((h) => ({ ...h, present: cloneLevel(updatedRoom.level) }));
    }
  };

  const syncCommittedBorderCells = (prevLvl: LevelData, nextLvl: LevelData) => {
    if (!workingWorldRef.current) return;
    let w: WorldData = {
      ...workingWorldRef.current,
      rooms: workingWorldRef.current.rooms.map((r) =>
        r.level.id === nextLvl.id ? { ...r, level: cloneLevel(nextLvl) } : r
      ),
    };
    let synced = false;
    for (let r = 0; r < nextLvl.rows; r++) {
      for (let c = 0; c < nextLvl.cols; c++) {
        if (c > 0 && c < nextLvl.cols - 1 && r > 0 && r < nextLvl.rows - 1) continue;
        if (prevLvl.tiles[r]?.[c] !== nextLvl.tiles[r]?.[c]) {
          w = syncCellAcrossTouchingBorder(w, nextLvl.id, c, r);
          synced = true;
        }
      }
    }
    if (synced) {
      setWorkingWorld(w);
    }
  };

  const updateHoverCell = (cell: { col: number; row: number }) => {
    if (cell.col === hoverRef.current.col && cell.row === hoverRef.current.row) return;
    hoverRef.current = cell;
    if (hoverCoordElRef.current) {
      hoverCoordElRef.current.textContent = cell.col >= 0 ? `Cell: ${cell.col}, ${cell.row}` : 'Cell: --, --';
    }
  };

  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  useEffect(() => { showGridRef.current = showGrid; }, [showGrid]);
  useEffect(() => { showWiringRef.current = showWiring; }, [showWiring]);
  useEffect(() => { showLightingRef.current = showLighting; }, [showLighting]);
  useEffect(() => { selectedItemRef.current = selectedItem; }, [selectedItem]);
  useEffect(() => { studioViewRef.current = studioView; }, [studioView]);
  useEffect(() => { brushRotationRef.current = brushRotation; }, [brushRotation]);
  useEffect(() => { toolRef.current = tool; }, [tool]);
  useEffect(() => { selectedCellRef.current = selectedCell; }, [selectedCell]);
  useEffect(() => {
    brushParamsRef.current = {
      moveDist: brushMoveDist,
      moveSpeed: brushMoveSpeed,
      arcDeg: brushArcDeg,
      arcRadius: brushArcRadius,
    };
  }, [brushMoveDist, brushMoveSpeed, brushArcDeg, brushArcRadius]);

  const itemHasParams = (item: PaletteItem | null | undefined): boolean => {
    if (!item) return false;
    return Boolean(
      item.rotatable ||
        item.entityKind === 'plat_h' ||
        item.entityKind === 'plat_v' ||
        item.entityKind === 'plat_arc' ||
        item.entityKind === 'zip_track' ||
        item.entityKind === 'story_trigger' ||
        item.tileType === TileType.CONVEY_L ||
        item.tileType === TileType.CONVEY_R
    );
  };

  const getBrushEntityOverrides = (item: PaletteItem): Partial<PlacedEntity> | undefined => {
    const bp = brushParamsRef.current;
    if (item.entityKind === 'plat_h' || item.entityKind === 'plat_v') {
      return { moveDist: bp.moveDist, moveSpeed: bp.moveSpeed };
    }
    if (item.entityKind === 'zip_track') {
      return { moveDist: Math.max(1, Math.round(bp.moveDist)) };
    }
    if (item.entityKind === 'plat_arc') {
      return { arcDeg: bp.arcDeg, arcRadius: bp.arcRadius, moveSpeed: bp.moveSpeed };
    }
    return undefined;
  };

  const selectPaletteItem = (item: PaletteItem) => {
    setSelectedId(item.id);
    setSelectedCell(null);
    setBrushPanelDismissed(false);
    if (item.entityKind === 'plat_h') {
      setBrushMoveDist(1.3);
      setBrushMoveSpeed(1.15);
    } else if (item.entityKind === 'plat_v') {
      setBrushMoveDist(1.85);
      setBrushMoveSpeed(1.05);
    } else if (item.entityKind === 'zip_track') {
      setBrushMoveDist(5);
    } else if (item.entityKind === 'plat_arc') {
      setBrushArcDeg(150);
      setBrushArcRadius(2.2);
      setBrushMoveSpeed(1.2);
    }
    if (tool === 'select' || tool === 'erase' || tool === 'eyedropper' || tool === 'rotate') {
      setTool('brush');
    }
  };

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const commitLevel = (next: LevelData) => {
    const prev = levelRef.current;
    setHistory((h) => pushHistory(h, next));
    syncCommittedBorderCells(prev, next);
  };

  const beginSliderEdit = () => {
    if (!sliderStartLevelRef.current) {
      sliderStartLevelRef.current = cloneLevel(levelRef.current);
    }
  };

  const previewEntityPatch = (entId: string, patch: Partial<PlacedEntity>) => {
    setHistory((h) => ({
      ...h,
      present: {
        ...h.present,
        entities: h.present.entities.map((ent) => (ent.id === entId ? { ...ent, ...patch } : ent)),
        updatedAt: Date.now(),
      },
    }));
  };

  const commitSliderEdit = () => {
    const startSnap = sliderStartLevelRef.current;
    sliderStartLevelRef.current = null;
    if (!startSnap) return;
    setHistory((h) => {
      const nextPast = [...h.past, startSnap];
      if (nextPast.length > h.maxDepth) nextPast.shift();
      return {
        ...h,
        past: nextPast,
        future: [],
      };
    });
  };

  const fitView = () => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const worldW = levelRef.current.cols * TILE_SIZE;
    const worldH = levelRef.current.rows * TILE_SIZE;
    const fitZ = Math.max(0.45, Math.min(1.15, Math.min((rect.width - 48) / worldW, (rect.height - 48) / worldH)));
    setZoom(Number(fitZ.toFixed(2)));
    camRef.current = {
      x: Math.round((worldW - rect.width / fitZ) * 0.5),
      y: Math.round((worldH - rect.height / fitZ) * 0.5),
    };
  };

  // Mount live 6-pass editor render loop once
  useEffect(() => {
    const canvas = canvasRef.current;
    const vp = viewportRef.current;
    if (!canvas || !vp) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    if (!rendererRef.current) rendererRef.current = new GravityRenderer();

    let viewW = vp.clientWidth;
    let viewH = vp.clientHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const handleResize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewW = Math.max(1, vp.clientWidth);
      viewH = Math.max(1, vp.clientHeight);
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    handleResize();
    const ro = new ResizeObserver(handleResize);
    ro.observe(vp);

    // Center view nicely on mount
    const worldW = levelRef.current.cols * TILE_SIZE;
    const worldH = levelRef.current.rows * TILE_SIZE;
    const initZ = Math.max(0.5, Math.min(0.95, Math.min((viewW - 40) / worldW, (viewH - 40) / worldH)));
    setZoom(Number(initZ.toFixed(2)));
    zoomRef.current = initZ;
    camRef.current = {
      x: Math.round((worldW - viewW / initZ) * 0.5),
      y: Math.round((worldH - viewH / initZ) * 0.5),
    };

    let raf = 0;
    let timer = 0;
    let disposed = false;
    let queuedAt = performance.now();
    let emaCost = 16;

    const scheduleNext = (delayMs: number) => {
      if (disposed) return;
      if (delayMs > 0) {
        timer = window.setTimeout(() => {
          if (disposed) return;
          queuedAt = performance.now();
          raf = requestAnimationFrame(loop);
        }, delayMs);
      } else {
        queuedAt = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };

    const loop = (now: number) => {
      if (disposed) return;
      const compositorWait = performance.now() - queuedAt;
      const t0 = performance.now();
      const renderLevel = dragStateRef.current.workingLevel ?? levelRef.current;
      rendererRef.current!.renderEditor(
        ctx,
        {
          level: renderLevel,
          cacheKey: `${renderLevel.id}_${renderLevel.zone}_${renderLevel.cols}x${renderLevel.rows}_${cacheVersionRef.current}`,
          camX: camRef.current.x,
          camY: camRef.current.y,
          zoom: zoomRef.current,
          showGrid: showGridRef.current,
          showWiring: showWiringRef.current,
          showLighting: showLightingRef.current,
          hoverCol: hoverRef.current.col,
          hoverRow: hoverRef.current.row,
          selectedCell: selectedCellRef.current,
          selectedItem: selectedItemRef.current,
          brushRotation: brushRotationRef.current,
          activeTool: toolRef.current,
          rectDrag: rectDragRef.current,
          allowBorderEdit: Boolean(workingWorldRef.current),
          worldCol: worldOriginRef.current?.worldCol,
          worldRow: worldOriginRef.current?.worldRow,
          edgeNeighbors: worldNeighborsRef.current,
        },
        viewW,
        viewH,
        now / 1000
      );
      const jsElapsed = performance.now() - t0;
      emaCost = emaCost * 0.7 + jsElapsed * 0.3;
      const slowSoftware = emaCost > 10 || compositorWait > 26;
      const delay = dragStateRef.current.active ? (slowSoftware ? 32 : 0) : slowSoftware ? 110 : 32;
      scheduleNext(delay);
    };
    scheduleNext(0);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  // Keyboard shortcuts for editor tools, undo/redo, save, and pan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (studioViewRef.current === 'atlas') return;

      if (e.code === 'Space') {
        e.preventDefault();
        spaceHeldRef.current = true;
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) setHistory((h) => redoHistory(h));
        else setHistory((h) => undoHistory(h));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        setHistory((h) => redoHistory(h));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const saved = onSaveLevel(levelRef.current);
        setHistory((h) => ({ ...h, present: cloneLevel(saved) }));
        flashNotice('Saved to local library');
        return;
      }

      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) return;
      if (k === 's') setTool('select');
      else if (k === 'b') setTool('brush');
      else if (k === 'x') setTool('erase');
      else if (k === 'u') setTool('rect');
      else if (k === 'g') setTool('fill');
      else if (k === 'i') setTool('eyedropper');
      else if (k === 't') setTool('rotate');
      else if (k === 'r') {
        audioEngine.init();
        audioEngine.tubeRotate();
        setBrushRotation((r) => (((r + 1) & 3) as Rotation));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeldRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onSaveLevel]);

  const screenToTile = (clientX: number, clientY: number): { col: number; row: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { col: -1, row: -1 };
    const rect = canvas.getBoundingClientRect();
    const wx = (clientX - rect.left) / zoomRef.current + camRef.current.x;
    const wy = (clientY - rect.top) / zoomRef.current + camRef.current.y;
    return { col: Math.floor(wx / TILE_SIZE), row: Math.floor(wy / TILE_SIZE) };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    audioEngine.init();
    e.currentTarget.setPointerCapture(e.pointerId);
    const cell = screenToTile(e.clientX, e.clientY);
    updateHoverCell(cell);

    // Middle click or Space+LeftClick => Pan camera
    if (e.button === 1 || (e.button === 0 && spaceHeldRef.current)) {
      if (e.button === 1) e.preventDefault();
      dragStateRef.current = {
        active: true,
        mode: 'pan',
        lastCol: cell.col,
        lastRow: cell.row,
        panStartX: e.clientX,
        panStartY: e.clientY,
        camStartX: camRef.current.x,
        camStartY: camRef.current.y,
        workingLevel: null,
        dirty: false,
      };
      return;
    }

    const allowBorder = Boolean(workingWorldRef.current);

    // Right click => Quick Erase
    if (e.button === 2 || tool === 'erase') {
      const next = eraseCellAt(levelRef.current, cell.col, cell.row, allowBorder);
      cacheVersionRef.current += 1;
      audioEngine.editorErase();
      dragStateRef.current = {
        active: true,
        mode: 'erase',
        lastCol: cell.col,
        lastRow: cell.row,
        panStartX: 0,
        panStartY: 0,
        camStartX: 0,
        camStartY: 0,
        workingLevel: next,
        dirty: true,
      };
      return;
    }

    // Select / Inspector tool (never overwrites or modifies existing blocks on click)
    if (e.button === 0 && tool === 'select') {
      if (cell.col >= 0 && cell.col < levelRef.current.cols && cell.row >= 0 && cell.row < levelRef.current.rows) {
        setSelectedCell(cell);
      } else {
        setSelectedCell(null);
      }
      return;
    }

    if (tool === 'rotate') {
      const res = rotateCellAt(levelRef.current, cell.col, cell.row, allowBorder);
      if (res.rotated) {
        commitLevel(res.level);
        cacheVersionRef.current += 1;
        audioEngine.tubeRotate();
        flashNotice(`Rotated ${res.label}`);
      } else {
        flashNotice('Select a rotatable tile, electric tube, or entity');
      }
      return;
    }

    if (tool === 'eyedropper') {
      const picked = pickPaletteIdAt(levelRef.current, cell.col, cell.row, PALETTE_ITEMS);
      if (picked) {
        setSelectedId(picked);
        const item = PALETTE_ITEMS.find((p) => p.id === picked);
        if (item) setCategory(item.category);
        const pickedEnt = levelRef.current.entities.find((ent) => ent.col === cell.col && ent.row === cell.row);
        if (pickedEnt) {
          if (pickedEnt.rotation !== undefined) setBrushRotation(pickedEnt.rotation);
          if (pickedEnt.moveDist !== undefined) setBrushMoveDist(pickedEnt.moveDist);
          if (pickedEnt.moveSpeed !== undefined) setBrushMoveSpeed(pickedEnt.moveSpeed);
          if (pickedEnt.arcDeg !== undefined) setBrushArcDeg(pickedEnt.arcDeg);
          if (pickedEnt.arcRadius !== undefined) setBrushArcRadius(pickedEnt.arcRadius);
        } else if (item?.rotatable) {
          const rot = ((levelRef.current.rotations?.[cell.row]?.[cell.col] ?? 0) & 3) as Rotation;
          setBrushRotation(rot);
        }
        setSelectedCell(null);
        setBrushPanelDismissed(false);
        setTool('brush');
        flashNotice(`Picked ${item?.label ?? picked}`);
      }
      return;
    }

    if (tool === 'fill') {
      const filled = applyFloodFill(levelRef.current, cell.col, cell.row, selectedItem, brushRotation, allowBorder);
      commitLevel(filled);
      audioEngine.editorPlace();
      return;
    }

    if (tool === 'rect') {
      rectDragRef.current = { c0: cell.col, r0: cell.row, c1: cell.col, r1: cell.row };
      dragStateRef.current = {
        active: true,
        mode: 'rect',
        lastCol: cell.col,
        lastRow: cell.row,
        panStartX: 0,
        panStartY: 0,
        camStartX: 0,
        camStartY: 0,
        workingLevel: null,
        dirty: false,
      };
      return;
    }

    // Default: Brush stroke
    const next = applyBrushAt(
      levelRef.current,
      cell.col,
      cell.row,
      selectedItem,
      brushRotation,
      allowBorder,
      getBrushEntityOverrides(selectedItem)
    );
    cacheVersionRef.current += 1;
    audioEngine.editorPlace();
    dragStateRef.current = {
      active: true,
      mode: 'paint',
      lastCol: cell.col,
      lastRow: cell.row,
      panStartX: 0,
      panStartY: 0,
      camStartX: 0,
      camStartY: 0,
      workingLevel: next,
      dirty: true,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = screenToTile(e.clientX, e.clientY);
    updateHoverCell(cell);

    const drag = dragStateRef.current;
    if (!drag.active) return;

    if (drag.mode === 'pan') {
      camRef.current.x = drag.camStartX - (e.clientX - drag.panStartX) / zoomRef.current;
      camRef.current.y = drag.camStartY - (e.clientY - drag.panStartY) / zoomRef.current;
      return;
    }

    if (drag.mode === 'rect' && rectDragRef.current) {
      rectDragRef.current = { ...rectDragRef.current, c1: cell.col, r1: cell.row };
      return;
    }

    if (cell.col === drag.lastCol && cell.row === drag.lastRow) return;
    drag.lastCol = cell.col;
    drag.lastRow = cell.row;

    const allowBorder = Boolean(workingWorldRef.current);
    if (drag.mode === 'paint' && drag.workingLevel) {
      applyBrushInPlace(
        drag.workingLevel,
        cell.col,
        cell.row,
        selectedItem,
        brushRotation,
        allowBorder,
        getBrushEntityOverrides(selectedItem)
      );
      cacheVersionRef.current += 1;
      drag.dirty = true;
    } else if (drag.mode === 'erase' && drag.workingLevel) {
      eraseCellInPlace(drag.workingLevel, cell.col, cell.row, allowBorder);
      cacheVersionRef.current += 1;
      drag.dirty = true;
    }
  };

  const handlePointerUp = () => {
    const drag = dragStateRef.current;
    if (!drag.active) return;
    drag.active = false;
    const allowBorder = Boolean(workingWorldRef.current);

    if (drag.mode === 'rect' && rectDragRef.current) {
      const { c0, r0, c1, r1 } = rectDragRef.current;
      rectDragRef.current = null;
      const next = applyRectFill(
        levelRef.current,
        c0,
        r0,
        c1,
        r1,
        selectedItem,
        brushRotation,
        allowBorder,
        getBrushEntityOverrides(selectedItem)
      );
      commitLevel(next);
      audioEngine.editorPlace();
      return;
    }

    if ((drag.mode === 'paint' || drag.mode === 'erase') && drag.workingLevel && drag.dirty) {
      const committed = drag.workingLevel;
      drag.workingLevel = null;
      drag.dirty = false;
      commitLevel(committed);
      if (drag.mode === 'paint') {
        const stampedSpecial = committed.entities.find(
          (ent) => ent.col === drag.lastCol && ent.row === drag.lastRow && ent.kind === 'story_trigger'
        );
        if (stampedSpecial) setSelectedLinkEntId(stampedSpecial.id);
        if (
          itemHasParams(selectedItem) &&
          drag.lastCol >= 0 &&
          drag.lastCol < committed.cols &&
          drag.lastRow >= 0 &&
          drag.lastRow < committed.rows
        ) {
          setSelectedCell({ col: drag.lastCol, row: drag.lastRow });
        }
      }
    }
  };

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      setZoom((z) => Number(Math.max(0.45, Math.min(1.5, z + delta)).toFixed(2)));
    };
    cv.addEventListener('wheel', onWheelNative, { passive: false });
    return () => cv.removeEventListener('wheel', onWheelNative);
  }, []);

  const handleSave = () => {
    if (workingWorld && onSaveWorld) {
      const savedW = onSaveWorld(workingWorld);
      setWorkingWorld(savedW);
      flashNotice(`Saved World "${savedW.name}"`);
      return;
    }
    const saved = onSaveLevel(level);
    setHistory((h) => ({ ...h, present: cloneLevel(saved) }));
    flashNotice(`Saved "${saved.name}" to Local Library`);
  };

  const handlePlayTestClick = () => {
    if (hasErrors) {
      const firstErr = validationIssues.find((i) => i.severity === 'error');
      flashNotice(`Cannot Play Test: ${firstErr?.message ?? 'Fix level errors first.'}`);
      return;
    }
    onPlayTest(level);
  };

  const specialLinks = useMemo(
    () => level.entities.filter((e) => e.kind === 'story_trigger'),
    [level.entities]
  );
  const selectedSpecial = specialLinks.find((e) => e.id === selectedLinkEntId) ?? null;
  const currentNeighbors = useMemo(
    () => (workingWorld ? getRoomEdgeNeighbors(workingWorld, level.id) : []),
    [workingWorld, level.id]
  );

  const openJsonModal = () => {
    setJsonText(serializeLevelJson(level));
    setJsonError(null);
    setJsonModalOpen(true);
  };

  const handleImportJson = () => {
    const parsed = parseLevelJson(jsonText);
    if (!parsed.ok) {
      setJsonError(parsed.error);
      return;
    }
    commitLevel(parsed.level);
    setJsonModalOpen(false);
    flashNotice(`Imported "${parsed.level.name}"`);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([serializeLevelJson(level)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${level.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'sector'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializeLevelJson(level));
      flashNotice('Level JSON copied to clipboard');
    } catch {
      flashNotice('Select and copy JSON from the text box');
    }
  };

  const filteredItems = useMemo(
    () => PALETTE_ITEMS.filter((i) => i.category === category),
    [category]
  );

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#080c1c] text-[#edf6ff]">
      {/* UNIFIED TOP EDITOR TOOLBAR */}
      <header className="h-13 shrink-0 px-2.5 bg-[#0c1228] border-b border-[#26305c] flex items-center justify-between gap-2 overflow-hidden">
        {/* Left: Back + Name + Undo/Redo */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onExitEditor}
            className="inline-flex items-center gap-1 px-2 h-8 rounded-md bg-[#141c3b] border border-[#324078] text-[11px] font-display font-semibold uppercase tracking-wider text-[#c9d8f8] hover:border-[#8affc8] hover:text-white cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Accueil</span>
          </button>

          <input
            type="text"
            aria-label="Nom du niveau"
            value={level.name}
            maxLength={40}
            onChange={(e) => {
              const val = e.target.value;
              setHistory((h) => ({ ...h, present: { ...h.present, name: val } }));
            }}
            className="w-28 xl:w-44 h-8 px-2 rounded-md bg-[#080c1d] border border-[#2d3869] text-xs font-display font-bold text-white focus:outline-none focus:border-[#8affc8]"
          />

          {studioView === 'room' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Annuler"
                title="Annuler [Ctrl+Z]"
                disabled={history.past.length === 0}
                onClick={() => setHistory((h) => undoHistory(h))}
                className="w-7 h-8 flex items-center justify-center rounded-md bg-[#121936] border border-[#2c3769] text-[#d6e4ff] hover:border-[#8affc8] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Rétablir"
                title="Rétablir [Ctrl+Y]"
                disabled={history.future.length === 0}
                onClick={() => setHistory((h) => redoHistory(h))}
                className="w-7 h-8 flex items-center justify-center rounded-md bg-[#121936] border border-[#2c3769] text-[#d6e4ff] hover:border-[#8affc8] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Center: 6 Drawing Tools + Brush Rotation + Overlays (Room mode only) */}
        {studioView === 'room' ? (
        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center p-0.5 rounded-md bg-[#080c1d] border border-[#2a3463]">
            {(
              [
                ['select', 'Sélection / Paramètres [S]', MousePointer],
                ['brush', 'Pinceau [B]', Brush],
                ['erase', 'Gomme [X]', Eraser],
                ['rotate', 'Pivoter [T]', RotateCw],
                ['rect', 'Rectangle [U]', Square],
                ['fill', 'Remplir [G]', PaintBucket],
                ['eyedropper', 'Pipette [I]', Pipette],
              ] as Array<[EditorTool, string, React.FC<{ className?: string }>]>
            ).map(([tId, title, Icon]) => (
              <button
                key={tId}
                type="button"
                aria-label={title}
                title={title}
                onClick={() => setTool(tId)}
                className={`h-7 px-1.5 flex items-center gap-1 rounded text-xs font-mono-tabular transition-colors cursor-pointer whitespace-nowrap ${
                  tool === tId
                    ? 'bg-[#8affc8] text-[#07131e] font-bold'
                    : 'text-[#9bb0dc] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">
                  {tId === 'select'
                    ? 'Sélect.'
                    : tId === 'eyedropper'
                    ? 'Pipette'
                    : tId[0].toUpperCase() + tId.slice(1)}
                </span>
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-label="Pivoter pinceau 90 degrés"
            title="Angle de pose [R]"
            onClick={() => {
              audioEngine.init();
              audioEngine.tubeRotate();
              setBrushRotation((r) => (((r + 1) & 3) as Rotation));
            }}
            className={`h-8 px-1.5 flex items-center gap-1 rounded-md border text-[11px] font-mono-tabular cursor-pointer whitespace-nowrap ${
              brushRotation !== 0
                ? 'bg-[#172840] border-[#8affc8]/80 text-[#8affc8] font-bold'
                : 'bg-[#121936] border-[#2c3769] text-[#c5d4f5] hover:border-[#8affc8]'
            }`}
          >
            <RotateCw className="w-3 h-3" />
            <span>
              {brushRotation * 90}°{['↑', '→', '↓', '←'][brushRotation]}
            </span>
          </button>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="Afficher la grille"
              title="Grille"
              onClick={() => setShowGrid((v) => !v)}
              className={`h-8 px-1.5 flex items-center justify-center rounded-md border text-xs cursor-pointer ${
                showGrid ? 'bg-[#172840] border-[#8affc8]/70 text-[#8affc8]' : 'bg-[#121936] border-[#2c3769] text-[#8d9ec9]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Câblage électrique"
              title="Prévisualisation circuits"
              onClick={() => setShowWiring((v) => !v)}
              className={`h-8 px-1.5 flex items-center justify-center rounded-md border text-xs cursor-pointer ${
                showWiring ? 'bg-[#172840] border-[#8affc8]/70 text-[#8affc8]' : 'bg-[#121936] border-[#2c3769] text-[#8d9ec9]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Éclairage 2D"
              title="Aperçu lumières 2D"
              onClick={() => setShowLighting((v) => !v)}
              className={`h-8 px-1.5 flex items-center justify-center rounded-md border text-xs cursor-pointer ${
                showLighting ? 'bg-[#172840] border-[#8affc8]/70 text-[#8affc8]' : 'bg-[#121936] border-[#2c3769] text-[#8d9ec9]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="hidden 2xl:flex items-center gap-1">
            <button
              type="button"
              aria-label="Dézoomer"
              onClick={() => setZoom((z) => Number(Math.max(0.45, z - 0.1).toFixed(2)))}
              className="w-7 h-8 flex items-center justify-center rounded-md bg-[#121936] border border-[#2c3769] text-[#c5d4f5] hover:border-[#8affc8] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="w-10 text-center text-xs font-mono-tabular text-[#b0c0e6]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoomer"
              onClick={() => setZoom((z) => Number(Math.min(1.5, z + 0.1).toFixed(2)))}
              className="w-7 h-8 flex items-center justify-center rounded-md bg-[#121936] border border-[#2c3769] text-[#c5d4f5] hover:border-[#8affc8] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Ajuster à l’écran"
              title="Cadrer"
              onClick={fitView}
              className="w-7 h-8 flex items-center justify-center rounded-md bg-[#121936] border border-[#2c3769] text-[#c5d4f5] hover:border-[#8affc8] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        ) : (
          <div className="text-xs font-mono-tabular text-[#8d9ec9] truncate">
            Atelier Monde — Atlas &amp; Cinématiques
          </div>
        )}

        {/* Right: World Atlas toggle, Save, JSON, Play */}
        <div className="flex items-center gap-1 shrink-0">
          {workingWorld && (
            <button
              type="button"
              onClick={() => setStudioView((v) => (v === 'atlas' ? 'room' : 'atlas'))}
              className={`inline-flex items-center gap-1 px-2 h-8 rounded-md border text-[11px] font-display font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap ${
                studioView === 'atlas'
                  ? 'bg-[#8affc8] border-[#8affc8] text-[#07131e]'
                  : 'bg-[#132245] border-[#38f9d7]/70 text-[#38f9d7] hover:bg-[#193060]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              {studioView === 'atlas' ? 'Éditer Salle' : 'Atlas'}
            </button>
          )}

          {studioView === 'room' && (
            <>
              <button
                type="button"
                onClick={openJsonModal}
                title="Exporter / Importer JSON"
                className="inline-flex items-center gap-1 px-2 h-8 rounded-md bg-[#141c3b] border border-[#324078] text-[11px] font-display font-semibold uppercase tracking-wider text-[#c9d8f8] hover:border-[#8affc8] hover:text-white cursor-pointer whitespace-nowrap"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">JSON</span>
              </button>

              <button
                type="button"
                onClick={handleSave}
                title="Sauvegarder"
                className="inline-flex items-center gap-1 px-2 h-8 rounded-md bg-[#172447] border border-[#4b59a5] text-[11px] font-display font-semibold uppercase tracking-wider text-white hover:border-[#8affc8] hover:text-[#8affc8] cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Sauver</span>
              </button>
            </>
          )}

          {workingWorld && onPlayWorldFromRoom && studioView === 'room' && (
            <button
              type="button"
              onClick={() => onPlayWorldFromRoom(workingWorld, level.id)}
              title="Tester le Monde continu depuis cette salle"
              className="inline-flex items-center gap-1 px-2 h-8 rounded-md bg-[#142947] border border-[#38f9d7] text-[11px] font-display font-bold uppercase tracking-wider text-[#38f9d7] hover:bg-[#1a3963] cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" />
              Monde
            </button>
          )}

          {studioView === 'room' && (
            <button
              type="button"
              onClick={handlePlayTestClick}
              title="Tester cette salle seule"
              className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-md text-[11px] font-display font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap ${
                hasErrors
                  ? 'bg-[#3d1b2c] border border-[#ff3e7f] text-[#ffb8ce]'
                  : 'bg-[#8affc8] text-[#07131e] hover:bg-[#a6ffd6]'
              }`}
            >
              <Play className="w-3 h-3 fill-current" />
              Salle
            </button>
          )}
        </div>
      </header>

      {/* WORLD ATLAS STUDIO VIEW */}
      {workingWorld && studioView === 'atlas' && (
        <WorldAtlasPanel
          world={workingWorld}
          currentRoomId={level.id}
          customLevels={customLevels}
          onChangeWorld={handleApplyWorldChange}
          onSelectRoom={(roomId, openRoom) => loadRoomIntoEditor(workingWorld, roomId, Boolean(openRoom))}
          onSaveWorld={handleSave}
          onPlayWorldFrom={(roomId) => onPlayWorldFromRoom?.(workingWorld, roomId)}
        />
      )}

      {/* MAIN WORKSPACE: LEFT PALETTE / SETTINGS + LIVE CANVAS */}
      <div className={studioView === 'room' ? 'flex-1 flex min-h-0' : 'hidden'}>
        {/* LEFT SIDEBAR */}
        <aside className="w-72 shrink-0 bg-[#0b1024] border-r border-[#26305c] flex flex-col min-h-0">
          {/* Palette vs Settings segmented switch */}
          <div className="p-2.5 border-b border-[#222c56] grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setSidebarTab('palette')}
              className={`h-8 flex items-center justify-center gap-1.5 rounded-md text-xs font-display font-bold uppercase tracking-wider cursor-pointer ${
                sidebarTab === 'palette'
                  ? 'bg-[#1b2752] text-[#8affc8] border border-[#4b59a5]'
                  : 'text-[#8e9fca] hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Palette
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('settings')}
              className={`h-8 flex items-center justify-center gap-1.5 rounded-md text-xs font-display font-bold uppercase tracking-wider cursor-pointer ${
                sidebarTab === 'settings'
                  ? 'bg-[#1b2752] text-[#8affc8] border border-[#4b59a5]'
                  : 'text-[#8e9fca] hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Settings
            </button>
          </div>

          {sidebarTab === 'palette' ? (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Category tabs */}
              <div className="p-2 border-b border-[#202950] flex flex-wrap gap-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular cursor-pointer transition-colors ${
                      category === cat.id
                        ? 'bg-[#8affc8] text-[#07131e] font-bold'
                        : 'bg-[#131a38] text-[#98abd6] hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Palette items list */}
              <div className="flex-1 overflow-y-auto gp-scroll p-2.5 space-y-1.5">
                {filteredItems.map((item) => {
                  const active = selectedId === item.id && tool !== 'select' && tool !== 'erase' && tool !== 'rotate';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectPaletteItem(item)}
                      className={`w-full flex items-center gap-2.5 p-2 rounded-lg border text-left transition-all duration-150 cursor-pointer ${
                        active
                          ? 'bg-[#18244d] border-[#8affc8] text-white'
                          : 'bg-[#101630] border-[#232d59] text-[#c7d6f7] hover:border-[#4b59a5]'
                      }`}
                    >
                      <PaletteIcon item={item} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold truncate">{item.label}</span>
                          {item.rotatable && (
                            <span
                              title="Rotatable [R]"
                              className="text-[10px] font-mono-tabular text-[#8affc8]/90 shrink-0"
                            >
                              ↻
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#8d9ec9] truncate">{item.shortDesc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* SETTINGS & TEMPLATES TAB */
            <div className="flex-1 overflow-y-auto gp-scroll p-3.5 space-y-5">
              {/* Zone Theme Picker */}
              <div>
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#90a3d1] mb-2">
                  Zone Theme
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {ZONE_LIST.map((z) => {
                    const active = level.zone === z.id;
                    return (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => commitLevel({ ...level, zone: z.id as ZoneId })}
                        className={`flex items-center justify-between px-3 py-2 rounded-md border text-left cursor-pointer ${
                          active
                            ? 'bg-[#18244d] border-[#8affc8] text-white'
                            : 'bg-[#101630] border-[#26305c] text-[#b4c4eb] hover:border-[#4b59a5]'
                        }`}
                      >
                        <span className="text-xs font-display font-semibold">{z.name}</span>
                        <span className="flex items-center gap-1">
                          <span className="w-3.5 h-3.5 rounded-sm" style={{ backgroundColor: z.wall }} />
                          <span className="w-3.5 h-3.5 rounded-sm" style={{ backgroundColor: z.accent }} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Grid Dimensions */}
              <div className="pt-3 border-t border-[#222c56]">
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#90a3d1] mb-2">
                  Grid Dimensions
                </div>
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <label className="text-[11px] text-[#9bb0dc] flex flex-col gap-1">
                    Width ({MIN_COLS}-{MAX_COLS})
                    <input
                      type="number"
                      min={MIN_COLS}
                      max={MAX_COLS}
                      value={resizeCols}
                      onChange={(e) => setResizeCols(Number(e.target.value))}
                      className="h-8 px-2 rounded bg-[#080c1d] border border-[#2d3869] text-xs font-mono-tabular text-white"
                    />
                  </label>
                  <label className="text-[11px] text-[#9bb0dc] flex flex-col gap-1">
                    Height ({MIN_ROWS}-{MAX_ROWS})
                    <input
                      type="number"
                      min={MIN_ROWS}
                      max={MAX_ROWS}
                      value={resizeRows}
                      onChange={(e) => setResizeRows(Number(e.target.value))}
                      className="h-8 px-2 rounded bg-[#080c1d] border border-[#2d3869] text-xs font-mono-tabular text-white"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (workingWorld) {
                      handleApplyWorldChange(resizeWorldRoom(workingWorld, level.id, resizeCols, resizeRows));
                      flashNotice(`Zone redimensionnée (${resizeCols}×${resizeRows}) — passages préservés & voisins décalés`);
                    } else {
                      commitLevel(resizeLevel(level, resizeCols, resizeRows));
                      flashNotice(`Resized grid to ${resizeCols}×${resizeRows}`);
                    }
                  }}
                  className="w-full py-1.5 rounded-md bg-[#18234a] border border-[#3f4e8c] text-xs font-display font-semibold uppercase tracking-wider text-white hover:border-[#8affc8] cursor-pointer"
                >
                  Apply Resize
                </button>
              </div>

              {/* Abilities */}
              <div className="pt-3 border-t border-[#222c56]">
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#90a3d1] mb-2">
                  Enabled Abilities
                </div>
                <div className="space-y-1.5 text-xs">
                  {(
                    [
                      ['gravityFlip', 'Gravity Flip [F]'],
                      ['dash', 'Dash [Shift]'],
                      ['freeze', 'Cryo Freeze [E]'],
                      ['slowTime', 'Slow Time [Q]'],
                      ['magnet', 'Magnet Beam [X / V]'],
                      ['doubleJump', 'Air Boost [Space]'],
                      ['hacking', 'Neural Hack [H]'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 cursor-pointer text-[#d2dffb]">
                      <input
                        type="checkbox"
                        checked={Boolean(level.abilities[key])}
                        onChange={(e) =>
                          commitLevel({
                            ...level,
                            abilities: { ...level.abilities, [key]: e.target.checked },
                          })
                        }
                        className="accent-[#8affc8]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Level Hint */}
              <div className="pt-3 border-t border-[#222c56]">
                <label className="block text-[11px] font-mono-tabular uppercase tracking-wider text-[#90a3d1] mb-1.5">
                  Player Hint
                  <textarea
                    rows={2}
                    value={level.hint}
                    onChange={(e) =>
                      setHistory((h) => ({ ...h, present: { ...h.present, hint: e.target.value } }))
                    }
                    className="mt-1.5 w-full p-2 rounded bg-[#080c1d] border border-[#2d3869] text-xs text-white font-sans focus:outline-none focus:border-[#8affc8]"
                  />
                </label>
              </div>

              {/* Templates & Saved Levels */}
              <div className="pt-3 border-t border-[#222c56] space-y-2">
                <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#90a3d1]">
                  Templates &amp; Load
                </div>
                <button
                  type="button"
                  onClick={() => {
                    commitLevel(createEmptyLevel('New Orbital Sector', level.zone, 34, 14));
                    flashNotice('Created blank room template');
                  }}
                  className="w-full py-1.5 px-3 rounded-md bg-[#121936] border border-[#2d3869] text-xs text-left text-[#d5e3ff] hover:border-[#8affc8] cursor-pointer"
                >
                  + New Blank Room (34×14)
                </button>
                {[...CAMPAIGN_LEVELS]
                  .sort((a, b) => a.id.localeCompare(b.id))
                  .map((cl) => (
                  <button
                    key={cl.id}
                    type="button"
                    onClick={() => {
                      const remix = cloneLevel(cl);
                      remix.id = `custom_${Date.now().toString(36)}`;
                      remix.name = `${cl.name.split('—')[1]?.trim() || cl.name} Remix`;
                      remix.isBuiltIn = false;
                      commitLevel(remix);
                      flashNotice(`Loaded template: ${cl.name}`);
                    }}
                    className="w-full py-1.5 px-3 rounded-md bg-[#121936] border border-[#26305c] text-xs text-left text-[#a9bce6] hover:border-[#8affc8] hover:text-white cursor-pointer truncate"
                  >
                    Remix: {cl.name}
                  </button>
                ))}
                {customLevels.length > 0 && (
                  <div className="pt-2 space-y-1.5">
                    <div className="text-[10px] font-mono-tabular uppercase text-[#57d2ff]">
                      Saved Custom Levels
                    </div>
                    {customLevels.map((cl) => (
                      <button
                        key={cl.id}
                        type="button"
                        onClick={() => {
                          commitLevel(cloneLevel(cl));
                          flashNotice(`Loaded "${cl.name}"`);
                        }}
                        className="w-full py-1.5 px-3 rounded-md bg-[#13203b] border border-[#2f4575] text-xs text-left text-[#d7ebff] hover:border-[#57d2ff] cursor-pointer truncate"
                      >
                        Load: {cl.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* LIVE 6-PASS INTERACTIVE CANVAS VIEWPORT */}
        <div ref={viewportRef} className="relative flex-1 min-w-0 overflow-hidden bg-[#070a18]">
          <canvas
            ref={canvasRef}
            data-testid="editor-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => updateHoverCell({ col: -1, row: -1 })}
            onAuxClick={(e) => { if (e.button === 1) e.preventDefault(); }}
            onContextMenu={(e) => e.preventDefault()}
            className={`block w-full h-full ${tool === 'select' ? 'cursor-pointer' : 'cursor-crosshair'}`}
          />

          {statusNotice && (
            <div className="absolute top-3 left-1/2 px-4 py-1.5 rounded-md bg-[#0b1024]/95 border border-[#8affc8] text-xs font-mono-tabular text-[#effff8] pointer-events-none shadow-lg animate-gp-toast-in">
              {statusNotice}
            </div>
          )}

          {/* CELL / BLOCK INSPECTOR PANEL (opened via Select [S]) */}
          {selectedCell && selectedCell.col >= 0 && selectedCell.col < level.cols && selectedCell.row >= 0 && selectedCell.row < level.rows && (() => {
            const sc = selectedCell.col;
            const sr = selectedCell.row;
            const allowBorder = Boolean(workingWorldRef.current);
            const isLockedCorner = (sc <= 0 || sc >= level.cols - 1) && (sr <= 0 || sr >= level.rows - 1);
            const isLockedCell = isLockedCorner || (!allowBorder && (sc === 0 || sc === level.cols - 1 || sr === 0 || sr === level.rows - 1));
            const ent = level.entities.find((e) => e.col === sc && e.row === sr) ?? null;
            const wire = (level.wires[sr]?.[sc] ?? WireType.NONE) as WireType;
            const tile = (level.tiles[sr]?.[sc] ?? TileType.AIR) as TileType;
            const tileRot = ((level.rotations?.[sr]?.[sc] ?? 0) & 3) as Rotation;

            const entMeta = ent
              ? PALETTE_ITEMS.find((p) => p.layer === 'entity' && p.entityKind === ent.kind && (!ent.abilityKey || p.abilityKey === ent.abilityKey))
              : undefined;
            const wireMeta =
              wire !== WireType.NONE && wire !== WireType.GATE_NODE && wire !== WireType.BRIDGE_NODE
                ? PALETTE_ITEMS.find((p) => p.layer === 'wire' && p.wireType === wire)
                : undefined;
            const tileMeta =
              tile !== TileType.AIR
                ? PALETTE_ITEMS.find((p) => p.layer === 'tile' && p.tileType === tile)
                : undefined;

            const title = entMeta?.label ?? wireMeta?.label ?? tileMeta?.label ?? 'Case vide';
            const isHoverHV = ent && (ent.kind === 'plat_h' || ent.kind === 'plat_v');
            const isZipTrack = ent && ent.kind === 'zip_track';
            const isHoverArc = ent && ent.kind === 'plat_arc';
            const isTube =
              wire === WireType.TUBE_STRAIGHT || wire === WireType.TUBE_ELBOW || wire === WireType.TUBE_TEE;
            const isRotatableEnt =
              ent &&
              (ent.kind === 'turret' ||
                ent.kind === 'shield' ||
                ent.kind === 'sentinel' ||
                ent.kind === 'shooter' ||
                ent.kind === 'plate' ||
                ent.kind === 'glaive' ||
                ent.kind === 'dredge' ||
                ent.kind === 'plat_arc' ||
                ent.kind === 'zip_track' ||
                ent.kind === 'room_door');
            const hasRotatableTile = isRotatableTile(tile);
            const isEmpty = !ent && !wireMeta && tile === TileType.AIR;

            const patchEntityCommit = (entId: string, patch: Partial<PlacedEntity>) => {
              commitLevel({
                ...level,
                entities: level.entities.map((item) => (item.id === entId ? { ...item, ...patch } : item)),
                updatedAt: Date.now(),
              });
            };

            const setCellRotation = (nextRot: Rotation) => {
              if (isLockedCell) return;
              const next = cloneLevel(level);
              if (ent && isRotatableEnt) {
                const target = next.entities.find((item) => item.id === ent.id);
                if (target) target.rotation = nextRot;
              } else if (isTube || hasRotatableTile) {
                if (!next.rotations) {
                  next.rotations = Array.from({ length: next.rows }, () => Array(next.cols).fill(0));
                }
                next.rotations[sr][sc] = nextRot;
              }
              next.updatedAt = Date.now();
              audioEngine.tubeRotate();
              commitLevel(next);
            };

            return (
              <div
                data-testid="editor-inspector-panel"
                className="absolute top-3 right-3 z-20 w-76 max-h-[calc(100%-6rem)] overflow-y-auto gp-scroll p-3.5 rounded-xl bg-[#0c132b]/95 border border-[#38f9d7]/65 shadow-2xl space-y-3 text-xs animate-gp-modal-in"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#38f9d7]">
                      Inspecteur ({sc}, {sr})
                    </div>
                    <div className="font-display font-bold text-sm text-white truncate">{title}</div>
                  </div>
                  <button
                    type="button"
                    aria-label="Fermer l'inspecteur"
                    onClick={() => setSelectedCell(null)}
                    className="w-6 h-6 flex items-center justify-center rounded bg-[#141d3d] border border-[#2d3b70] text-[#9bb0dc] hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isEmpty && (
                  <p className="text-[11px] text-[#8d9ec9] leading-snug">
                    Case vide. Cliquez sur un bloc, un câble ou une plateforme pour régler ses paramètres sans rien écraser.
                  </p>
                )}

                {isHoverHV && ent && (
                  <div className="space-y-2.5 pt-2 border-t border-[#222e5c]">
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Distance ({ent.kind === 'plat_h' ? 'Horiz.' : 'Vert.'})</span>
                        <span className="text-[#8affc8] font-bold">
                          {(ent.moveDist ?? (ent.kind === 'plat_h' ? 1.3 : 1.85)).toFixed(2)} cases
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Distance Hover"
                        min={0.2}
                        max={12}
                        step={0.1}
                        value={ent.moveDist ?? (ent.kind === 'plat_h' ? 1.3 : 1.85)}
                        onPointerDown={beginSliderEdit}
                        onChange={(e) => previewEntityPatch(ent.id, { moveDist: Number(e.target.value) })}
                        onPointerUp={commitSliderEdit}
                        onBlur={commitSliderEdit}
                        className="w-full accent-[#8affc8] cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Vitesse</span>
                        <span className="text-[#8affc8] font-bold">
                          {(ent.moveSpeed ?? (ent.kind === 'plat_h' ? 1.15 : 1.05)).toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Vitesse Hover"
                        min={0.1}
                        max={6}
                        step={0.05}
                        value={ent.moveSpeed ?? (ent.kind === 'plat_h' ? 1.15 : 1.05)}
                        onPointerDown={beginSliderEdit}
                        onChange={(e) => previewEntityPatch(ent.id, { moveSpeed: Number(e.target.value) })}
                        onPointerUp={commitSliderEdit}
                        onBlur={commitSliderEdit}
                        className="w-full accent-[#38f9d7] cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {isZipTrack && ent && (
                  <div className="space-y-2.5 pt-2 border-t border-[#222e5c]">
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Longueur du rail Zip</span>
                        <span className="text-[#ffd166] font-bold">
                          {Math.round(ent.moveDist ?? 5)} cases
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Longueur rail Zip-Track"
                        min={1}
                        max={12}
                        step={1}
                        value={Math.round(ent.moveDist ?? 5)}
                        onPointerDown={beginSliderEdit}
                        onChange={(e) => previewEntityPatch(ent.id, { moveDist: Number(e.target.value) })}
                        onPointerUp={commitSliderEdit}
                        onBlur={commitSliderEdit}
                        className="w-full accent-[#ffd166] cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {isHoverArc && ent && (
                  <div className="space-y-2.5 pt-2 border-t border-[#222e5c]">
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Angle d’Arc</span>
                        <span className="text-[#38f9d7] font-bold">
                          {Math.round(ent.arcDeg ?? 150)}°{(ent.arcDeg ?? 150) >= 360 ? ' (Orbite)' : ''}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Angle d'Arc Hover"
                        min={15}
                        max={360}
                        step={5}
                        value={ent.arcDeg ?? 150}
                        onPointerDown={beginSliderEdit}
                        onChange={(e) => previewEntityPatch(ent.id, { arcDeg: Number(e.target.value) })}
                        onPointerUp={commitSliderEdit}
                        onBlur={commitSliderEdit}
                        className="w-full accent-[#38f9d7] cursor-pointer"
                      />
                      <div className="grid grid-cols-4 gap-1 mt-1.5">
                        {[90, 150, 180, 360].map((degPreset) => (
                          <button
                            key={degPreset}
                            type="button"
                            onClick={() => patchEntityCommit(ent.id, { arcDeg: degPreset })}
                            className={`py-1 rounded text-[10px] font-mono-tabular border cursor-pointer ${
                              Math.round(ent.arcDeg ?? 150) === degPreset
                                ? 'bg-[#38f9d7] border-[#38f9d7] text-[#07131e] font-bold'
                                : 'bg-[#121a38] border-[#2c386e] text-[#a9bce6] hover:text-white'
                            }`}
                          >
                            {degPreset === 360 ? '360° ↻' : `${degPreset}°`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Rayon</span>
                        <span className="text-[#8affc8] font-bold">
                          {(ent.arcRadius ?? 2.2).toFixed(2)} cases
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Rayon Hover Arc"
                        min={0.4}
                        max={10}
                        step={0.1}
                        value={ent.arcRadius ?? 2.2}
                        onPointerDown={beginSliderEdit}
                        onChange={(e) => previewEntityPatch(ent.id, { arcRadius: Number(e.target.value) })}
                        onPointerUp={commitSliderEdit}
                        onBlur={commitSliderEdit}
                        className="w-full accent-[#8affc8] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Vitesse</span>
                        <span className="text-[#8affc8] font-bold">
                          {(ent.moveSpeed ?? 1.2).toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Vitesse Hover Arc"
                        min={0.1}
                        max={6}
                        step={0.05}
                        value={ent.moveSpeed ?? 1.2}
                        onPointerDown={beginSliderEdit}
                        onChange={(e) => previewEntityPatch(ent.id, { moveSpeed: Number(e.target.value) })}
                        onPointerUp={commitSliderEdit}
                        onBlur={commitSliderEdit}
                        className="w-full accent-[#38f9d7] cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {(isRotatableEnt || isTube || hasRotatableTile) && !isLockedCell && (
                  <div className="pt-2 border-t border-[#222e5c]">
                    <div className="text-[11px] font-mono-tabular text-[#c9d8f8] mb-1.5">
                      {isHoverArc ? 'Direction de l’arc' : 'Orientation'}
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {([0, 1, 2, 3] as Rotation[]).map((rotVal) => {
                        const curRot = ent && isRotatableEnt ? ((ent.rotation ?? 0) as Rotation) : tileRot;
                        const active = curRot === rotVal;
                        const labels = isHoverArc ? ['↓ 0°', '← 90°', '↑ 180°', '→ 270°'] : ['↑ 0°', '→ 90°', '↓ 180°', '← 270°'];
                        return (
                          <button
                            key={rotVal}
                            type="button"
                            onClick={() => setCellRotation(rotVal)}
                            className={`py-1 rounded text-[10px] font-mono-tabular border cursor-pointer ${
                              active
                                ? 'bg-[#8affc8] border-[#8affc8] text-[#07131e] font-bold'
                                : 'bg-[#121a38] border-[#2c386e] text-[#a9bce6] hover:text-white'
                            }`}
                          >
                            {labels[rotVal]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(tile === TileType.CONVEY_L || tile === TileType.CONVEY_R) && !isLockedCell && (
                  <div className="pt-2 border-t border-[#222e5c]">
                    <div className="text-[11px] font-mono-tabular text-[#c9d8f8] mb-1.5">Sens du convoyeur</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const next = cloneLevel(level);
                          next.tiles[sr][sc] = TileType.CONVEY_L;
                          commitLevel(next);
                        }}
                        className={`py-1 rounded text-[11px] font-mono-tabular border cursor-pointer ${
                          tile === TileType.CONVEY_L
                            ? 'bg-[#ff9f43] border-[#ff9f43] text-[#07131e] font-bold'
                            : 'bg-[#121a38] border-[#2c386e] text-[#a9bce6]'
                        }`}
                      >
                        ← Gauche
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = cloneLevel(level);
                          next.tiles[sr][sc] = TileType.CONVEY_R;
                          commitLevel(next);
                        }}
                        className={`py-1 rounded text-[11px] font-mono-tabular border cursor-pointer ${
                          tile === TileType.CONVEY_R
                            ? 'bg-[#ff9f43] border-[#ff9f43] text-[#07131e] font-bold'
                            : 'bg-[#121a38] border-[#2c386e] text-[#a9bce6]'
                        }`}
                      >
                        Droite →
                      </button>
                    </div>
                  </div>
                )}

                {ent && ent.kind === 'ability_pickup' && (
                  <div className="pt-2 border-t border-[#222e5c]">
                    <label className="block text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                      Module débloqué
                      <select
                        value={ent.abilityKey ?? 'gravityFlip'}
                        onChange={(e) => patchEntityCommit(ent.id, { abilityKey: e.target.value as AbilityKey })}
                        className="mt-1 w-full h-8 px-2 rounded bg-[#070b18] border border-[#2d3869] text-[11px] text-white"
                      >
                        <option value="gravityFlip">Gravity Flip [F]</option>
                        <option value="dash">Phase Dash [Shift]</option>
                        <option value="doubleJump">Air Boost [Space]</option>
                        <option value="magnet">Magnet Beam [X/V]</option>
                        <option value="freeze">Cryo Freeze [E]</option>
                        <option value="slowTime">Slow Time [Q/A]</option>
                        <option value="hacking">Neural Hack [H]</option>
                      </select>
                    </label>
                  </div>
                )}

                {ent && ent.kind === 'story_trigger' && workingWorld && (
                  <div className="pt-2 border-t border-[#222e5c] space-y-2">
                    <label className="block text-[11px] font-mono-tabular text-[#c9d8f8]">
                      Cinématique liée
                      <select
                        value={ent.cutsceneId ?? ''}
                        onChange={(e) => patchEntityCommit(ent.id, { cutsceneId: e.target.value || undefined })}
                        className="mt-1 w-full h-8 px-2 rounded bg-[#070b18] border border-[#2d3869] text-[11px] text-white"
                      >
                        <option value="">-- Choisir une Cutscene --</option>
                        {workingWorld.cutscenes.map((cs) => (
                          <option key={cs.id} value={cs.id}>{cs.title}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {!isEmpty && !isLockedCell && (
                  <div className="pt-2 border-t border-[#222e5c] flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const next = eraseCellAt(level, sc, sr, allowBorder);
                        commitLevel(next);
                        audioEngine.editorErase();
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded bg-[#2a1324] border border-[#ff3e7f]/60 text-[#ffb0ca] hover:bg-[#3b1932] text-[11px] font-mono-tabular cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Effacer la case
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* AUTO-SHOWN BRUSH PARAMETER PANEL (immediately when selecting a parameterized palette item) */}
          {!selectedCell &&
            !brushPanelDismissed &&
            tool !== 'select' &&
            tool !== 'erase' &&
            tool !== 'rotate' &&
            itemHasParams(selectedItem) && (
              <div
                data-testid="editor-brush-params-panel"
                className="absolute top-3 right-3 z-20 w-76 max-h-[calc(100%-6rem)] overflow-y-auto gp-scroll p-3.5 rounded-xl bg-[#0c132b]/95 border border-[#8affc8]/65 shadow-2xl space-y-3 text-xs animate-gp-modal-in"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#8affc8]">
                      Paramètres pinceau
                    </div>
                    <div className="font-display font-bold text-sm text-white truncate">{selectedItem.label}</div>
                  </div>
                  <button
                    type="button"
                    aria-label="Fermer les paramètres"
                    onClick={() => setBrushPanelDismissed(true)}
                    className="w-6 h-6 flex items-center justify-center rounded bg-[#141d3d] border border-[#2d3b70] text-[#9bb0dc] hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {(selectedItem.entityKind === 'plat_h' || selectedItem.entityKind === 'plat_v') && (
                  <div className="space-y-2.5 pt-2 border-t border-[#222e5c]">
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Distance ({selectedItem.entityKind === 'plat_h' ? 'Horiz.' : 'Vert.'})</span>
                        <span className="text-[#8affc8] font-bold">{brushMoveDist.toFixed(2)} cases</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Distance pinceau Hover"
                        min={0.2}
                        max={12}
                        step={0.1}
                        value={brushMoveDist}
                        onChange={(e) => setBrushMoveDist(Number(e.target.value))}
                        className="w-full accent-[#8affc8] cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Vitesse</span>
                        <span className="text-[#8affc8] font-bold">{brushMoveSpeed.toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Vitesse pinceau Hover"
                        min={0.1}
                        max={6}
                        step={0.05}
                        value={brushMoveSpeed}
                        onChange={(e) => setBrushMoveSpeed(Number(e.target.value))}
                        className="w-full accent-[#38f9d7] cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {selectedItem.entityKind === 'zip_track' && (
                  <div className="space-y-2.5 pt-2 border-t border-[#222e5c]">
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Longueur du rail Zip</span>
                        <span className="text-[#ffd166] font-bold">{Math.round(brushMoveDist)} cases</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Longueur rail pinceau Zip-Track"
                        min={1}
                        max={12}
                        step={1}
                        value={Math.max(1, Math.round(brushMoveDist))}
                        onChange={(e) => setBrushMoveDist(Number(e.target.value))}
                        className="w-full accent-[#ffd166] cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {selectedItem.entityKind === 'plat_arc' && (
                  <div className="space-y-2.5 pt-2 border-t border-[#222e5c]">
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Angle d’Arc</span>
                        <span className="text-[#38f9d7] font-bold">
                          {Math.round(brushArcDeg)}°{brushArcDeg >= 360 ? ' (Orbite)' : ''}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Angle d'Arc pinceau"
                        min={15}
                        max={360}
                        step={5}
                        value={brushArcDeg}
                        onChange={(e) => setBrushArcDeg(Number(e.target.value))}
                        className="w-full accent-[#38f9d7] cursor-pointer"
                      />
                      <div className="grid grid-cols-4 gap-1 mt-1.5">
                        {[90, 150, 180, 360].map((degPreset) => (
                          <button
                            key={degPreset}
                            type="button"
                            onClick={() => setBrushArcDeg(degPreset)}
                            className={`py-1 rounded text-[10px] font-mono-tabular border cursor-pointer ${
                              Math.round(brushArcDeg) === degPreset
                                ? 'bg-[#38f9d7] border-[#38f9d7] text-[#07131e] font-bold'
                                : 'bg-[#121a38] border-[#2c386e] text-[#a9bce6] hover:text-white'
                            }`}
                          >
                            {degPreset === 360 ? '360° ↻' : `${degPreset}°`}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Rayon</span>
                        <span className="text-[#8affc8] font-bold">{brushArcRadius.toFixed(2)} cases</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Rayon pinceau Hover Arc"
                        min={0.4}
                        max={10}
                        step={0.1}
                        value={brushArcRadius}
                        onChange={(e) => setBrushArcRadius(Number(e.target.value))}
                        className="w-full accent-[#8affc8] cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#c9d8f8] mb-1">
                        <span>Vitesse</span>
                        <span className="text-[#8affc8] font-bold">{brushMoveSpeed.toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Vitesse pinceau Hover Arc"
                        min={0.1}
                        max={6}
                        step={0.05}
                        value={brushMoveSpeed}
                        onChange={(e) => setBrushMoveSpeed(Number(e.target.value))}
                        className="w-full accent-[#38f9d7] cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {selectedItem.rotatable &&
                  selectedItem.tileType !== TileType.CONVEY_L &&
                  selectedItem.tileType !== TileType.CONVEY_R && (
                    <div className="pt-2 border-t border-[#222e5c]">
                      <div className="text-[11px] font-mono-tabular text-[#c9d8f8] mb-1.5">
                        {selectedItem.entityKind === 'plat_arc' ? 'Direction de l’arc [R]' : 'Orientation [R]'}
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {([0, 1, 2, 3] as Rotation[]).map((rotVal) => {
                          const active = brushRotation === rotVal;
                          const labels =
                            selectedItem.entityKind === 'plat_arc'
                              ? ['↓ 0°', '← 90°', '↑ 180°', '→ 270°']
                              : ['↑ 0°', '→ 90°', '↓ 180°', '← 270°'];
                          return (
                            <button
                              key={rotVal}
                              type="button"
                              onClick={() => {
                                audioEngine.init();
                                audioEngine.tubeRotate();
                                setBrushRotation(rotVal);
                              }}
                              className={`py-1 rounded text-[10px] font-mono-tabular border cursor-pointer ${
                                active
                                  ? 'bg-[#8affc8] border-[#8affc8] text-[#07131e] font-bold'
                                  : 'bg-[#121a38] border-[#2c386e] text-[#a9bce6] hover:text-white'
                              }`}
                            >
                              {labels[rotVal]}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {(selectedItem.tileType === TileType.CONVEY_L || selectedItem.tileType === TileType.CONVEY_R) && (
                  <div className="pt-2 border-t border-[#222e5c]">
                    <div className="text-[11px] font-mono-tabular text-[#c9d8f8] mb-1.5">Sens du convoyeur</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedId('tile_convey_l')}
                        className={`py-1 rounded text-[11px] font-mono-tabular border cursor-pointer ${
                          selectedItem.tileType === TileType.CONVEY_L
                            ? 'bg-[#ff9f43] border-[#ff9f43] text-[#07131e] font-bold'
                            : 'bg-[#121a38] border-[#2c386e] text-[#a9bce6]'
                        }`}
                      >
                        ← Gauche
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedId('tile_convey_r')}
                        className={`py-1 rounded text-[11px] font-mono-tabular border cursor-pointer ${
                          selectedItem.tileType === TileType.CONVEY_R
                            ? 'bg-[#ff9f43] border-[#ff9f43] text-[#07131e] font-bold'
                            : 'bg-[#121a38] border-[#2c386e] text-[#a9bce6]'
                        }`}
                      >
                        Droite →
                      </button>
                    </div>
                  </div>
                )}

                <p className="text-[10px] text-[#8d9ec9] leading-snug pt-1 border-t border-[#222e5c]">
                  Réglez avant de poser, ou cliquez molette sur la carte pour inspecter un bloc existant.
                </p>
              </div>
            )}

          {/* SMART SEAMLESS NEIGHBORS & STORY TRIGGERS STRIP */}
          {workingWorld && (currentNeighbors.length > 0 || specialLinks.length > 0) && (
            <div className="absolute bottom-10 right-3 z-20 flex flex-col items-end gap-2 max-w-lg pointer-events-auto">
              {selectedSpecial && selectedSpecial.kind === 'story_trigger' && (
                <div className="w-80 p-3 rounded-xl bg-[#0c132b]/95 border border-[#c08bff]/80 shadow-2xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-[#c08bff] flex items-center gap-1.5">
                      <Film className="w-3.5 h-3.5" />
                      Story Trigger ({selectedSpecial.col}, {selectedSpecial.row})
                    </span>
                    <button type="button" onClick={() => setSelectedLinkEntId(null)} className="text-[#8d9ec9] hover:text-white cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <select
                    value={selectedSpecial.cutsceneId ?? ''}
                    onChange={(e) => {
                      const csId = e.target.value;
                      commitLevel({
                        ...level,
                        entities: level.entities.map((ent) =>
                          ent.id === selectedSpecial.id ? { ...ent, cutsceneId: csId || undefined } : ent
                        ),
                      });
                    }}
                    className="w-full h-8 px-2 rounded bg-[#070b18] border border-[#2d3869] text-[11px] text-white"
                  >
                    <option value="">-- Choisir une Cutscene --</option>
                    {workingWorld.cutscenes.map((cs) => (
                      <option key={cs.id} value={cs.id}>{cs.title}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setStudioView('atlas')}
                    className="w-full py-1.5 rounded bg-[#231942] border border-[#c08bff] text-[#e7d1ff] font-display font-semibold text-[11px] hover:bg-[#31225d] cursor-pointer"
                  >
                    Éditer les répliques dans World Studio →
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-1.5 bg-[#0b1024]/92 border border-[#2c386e] px-2.5 py-1.5 rounded-lg shadow-lg">
                {currentNeighbors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      handleApplyWorldChange(autoAlignNeighborBorders(workingWorld, level.id));
                      flashNotice('Synchronized open walls with neighbors!');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#112936] border border-[#38f9d7]/60 text-[10px] font-mono-tabular text-[#38f9d7] hover:bg-[#193b4d] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    Sync Borders
                  </button>
                )}
                {currentNeighbors.map((nb) => {
                  const shortNb = nb.roomName.includes('—') ? nb.roomName.split('—').slice(1).join('—').trim() : nb.roomName;
                  return (
                    <button
                      key={nb.roomId}
                      type="button"
                      title={nb.roomName}
                      onClick={() => loadRoomIntoEditor(workingWorld, nb.roomId, true)}
                      className="px-2 py-0.5 rounded bg-[#142042] border border-[#57d2ff]/50 text-[10px] font-mono-tabular text-[#c8eaff] hover:border-[#8affc8] cursor-pointer max-w-[140px] truncate"
                    >
                      → {shortNb}
                    </button>
                  );
                })}
                {specialLinks.map((ent) => {
                  const active = selectedLinkEntId === ent.id;
                  return (
                    <button
                      key={ent.id}
                      type="button"
                      onClick={() => setSelectedLinkEntId(active ? null : ent.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono-tabular border cursor-pointer ${
                        active
                          ? 'bg-[#8affc8] border-[#8affc8] text-[#07131e] font-bold'
                          : 'bg-[#1c1336] border-[#c08bff]/60 text-[#e7d1ff]'
                      }`}
                    >
                      Story ({ent.col},{ent.row})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* BOTTOM STATUS & VALIDATION BAR */}
          <div className="absolute bottom-0 inset-x-0 h-8 px-3 bg-[#0b1024]/95 border-t border-[#26305c] flex items-center justify-between gap-3 text-[11px] font-mono-tabular text-[#95a8d4]">
            <div className="flex items-center gap-2.5 min-w-0 truncate">
              <span ref={hoverCoordElRef} className="shrink-0">Cell: --, --</span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="shrink-0">
                {level.cols}×{level.rows}
              </span>
              <span className="hidden xl:inline text-[#6e82b5] truncate">
                · [S] Sélection / Paramètres · [R] Pivoter · Clic droit Gomme · Clic molette / Espace+Glisser Caméra · Molette Zoom
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {validationIssues.length === 0 ? (
                <span className="inline-flex items-center gap-1 text-[#8affc8]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Valide
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1 ${
                    hasErrors ? 'text-[#ff6a98]' : 'text-[#ffd166]'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {validationIssues[0].message}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* JSON IMPORT / EXPORT MODAL */}
      {jsonModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060916]/86 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Level JSON Export and Import"
            className="w-full max-w-2xl rounded-xl bg-[#0e142d] border border-[#4b59a5] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-lg font-bold text-white">Level JSON Export &amp; Import</h2>
              <button
                type="button"
                aria-label="Close JSON modal"
                onClick={() => setJsonModalOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-md bg-[#161e40] border border-[#34427a] text-[#c5d4f5] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#9bb0dc] mb-3">
              Copy or download this sector JSON to share it, or paste a sector JSON below and click Import.
            </p>

            <textarea
              aria-label="Level JSON payload"
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                setJsonError(null);
              }}
              rows={12}
              className="w-full p-3 rounded-lg bg-[#070b1a] border border-[#2d3869] text-xs font-mono-tabular text-[#d9e8ff] focus:outline-none focus:border-[#8affc8]"
            />

            {jsonError && (
              <div className="mt-2 text-xs text-[#ff6a98] font-mono-tabular">
                Import error: {jsonError}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#162044] border border-[#3d4c8a] text-xs font-display font-semibold uppercase text-white hover:border-[#8affc8] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy JSON
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#162044] border border-[#3d4c8a] text-xs font-display font-semibold uppercase text-white hover:border-[#8affc8] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .json
                </button>
              </div>
              <button
                type="button"
                onClick={handleImportJson}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#8affc8] text-[#07131e] text-xs font-display font-bold uppercase hover:bg-[#a6ffd6] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
