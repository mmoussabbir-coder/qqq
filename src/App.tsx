import { useCallback, useEffect, useRef, useState } from 'react';
import { CutsceneOverlay } from './components/CutsceneOverlay';
import { GameHUD } from './components/GameHUD';
import { LevelEditor } from './components/LevelEditor';
import { SectorBrowserModal } from './components/SectorBrowserModal';
import { TitleScreen } from './components/TitleScreen';
import { drawLiveMinimap, WorldMapModal } from './components/WorldMapModal';
import { audioEngine } from './game/audio';
import {
  KeyboardLayout,
  loadKeyboardLayout,
  mergeControlInputs,
  pollBrowserGamepad,
  resolveKeyboardAction,
  saveKeyboardLayout,
} from './game/controls';
import { CAMPAIGN_LEVELS, cloneLevel, createEmptyLevel } from './game/levelSchema';
import { GravityRenderer } from './game/renderer';
import { GameSimulation, InputState } from './game/simulation';
import {
  clearMetroidvaniaSave,
  deleteCustomLevel,
  getActiveWorldForPlay,
  LevelRecord,
  loadBestScores,
  loadCustomLevels,
  loadMetroidvaniaSave,
  loadWorlds,
  recordLevelClear,
  saveCustomLevel,
  saveMetroidvaniaSave,
  saveWorld,
} from './game/storage';
import {
  AppMode,
  CutsceneSequence,
  EdgeDirection,
  HudSnapshot,
  LevelData,
  MetroidvaniaSaveState,
  RenderPipelineFlags,
  WorldData,
} from './game/types';
import {
  cloneAbilities,
  cloneWorld,
  compileWorldToContinuousPlayfield,
  createChapterFiveWorld,
  createChapterFourWorld,
  createChapterThreeWorld,
  createChapterTwoWorld,
  createGrandWorld,
  getRoomEdgeNeighbors,
} from './game/worldSchema';

const oppositeEdge = (edge: EdgeDirection): EdgeDirection => {
  if (edge === 'left') return 'right';
  if (edge === 'right') return 'left';
  if (edge === 'top') return 'bottom';
  return 'top';
};

const IDLE_INPUT: InputState = {
  left: false,
  right: false,
  up: false,
  down: false,
  jumpHeld: false,
  dashHeld: false,
  magnetAttract: false,
  magnetRepel: false,
};

function makeFreshWorldSave(world: WorldData, overrideRoomId?: string): MetroidvaniaSaveState {
  const roomId = overrideRoomId && world.rooms.some((r) => r.level.id === overrideRoomId) ? overrideRoomId : world.startRoomId;
  const room = world.rooms.find((r) => r.level.id === roomId) ?? world.rooms[0];
  const sp = room?.level.entities.find((e) => e.kind === 'spawn');
  return {
    worldId: world.id,
    currentRoomId: roomId,
    saveRoomId: roomId,
    saveSpawnX: sp ? (sp.col + 0.5) * 64 : 2.5 * 64,
    saveSpawnY: sp ? (sp.row + 1) * 64 - 24 : 11 * 64,
    unlockedAbilities: cloneAbilities(world.startAbilities),
    hp: 5,
    maxHp: 5,
    keysHeld: 0,
    score: 0,
    elapsedTime: 0,
    visitedRoomIds: [roomId],
    activatedCheckpoints: [],
    playedCutscenes: [],
    roomDeltas: {},
    updatedAt: Date.now(),
  };
}

export default function App() {
  const [customLevels, setCustomLevels] = useState<LevelData[]>(() => loadCustomLevels());
  const [bestScores, setBestScores] = useState<Record<string, LevelRecord>>(() => loadBestScores());
  const [savedWorlds, setSavedWorlds] = useState<WorldData[]>(() => loadWorlds());
  const [activeWorld, setActiveWorld] = useState<WorldData>(() => getActiveWorldForPlay(loadWorlds()));
  const [worldSave, setWorldSave] = useState<MetroidvaniaSaveState | null>(() => {
    const w = getActiveWorldForPlay(loadWorlds());
    return loadMetroidvaniaSave(w.id);
  });

  const [mode, setMode] = useState<AppMode>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      return 'playing';
    }
    return 'title';
  });

  const [playKind, setPlayKind] = useState<'standalone' | 'world' | 'world_playtest'>('standalone');
  const [worldMapOpen, setWorldMapOpen] = useState(false);
  const [activeCutscene, setActiveCutscene] = useState<CutsceneSequence | null>(null);
  const [editorWorldMode, setEditorWorldMode] = useState(false);
  const [editorInitialTab, setEditorInitialTab] = useState<'room' | 'atlas'>('room');

  const [activePlaylist, setActivePlaylist] = useState<LevelData[]>(CAMPAIGN_LEVELS);
  const [playlistIndex, setPlaylistIndex] = useState(0);
  const [activeLevel, setActiveLevel] = useState<LevelData>(() => cloneLevel(CAMPAIGN_LEVELS[0]));
  const [editorLevel, setEditorLevel] = useState<LevelData>(() => cloneLevel(CAMPAIGN_LEVELS[0]));
  const [isPlaytest, setIsPlaytest] = useState(false);
  const [sectorModalOpen, setSectorModalOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [musicVolume, setMusicVolume] = useState(() => audioEngine.musicVolume);
  const [sfxVolume, setSfxVolume] = useState(() => audioEngine.sfxVolume);
  const [keyboardLayout, setKeyboardLayout] = useState<KeyboardLayout>(() => loadKeyboardLayout());
  const [gamepadName, setGamepadName] = useState<string | null>(null);

  const [pipeline, setPipeline] = useState<RenderPipelineFlags>({
    parallax: true,
    autoTile: true,
    lightmap: true,
    emissive: true,
    foreground: true,
    grayscale: false,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<GameSimulation | null>(null);
  const rendererRef = useRef<GravityRenderer | null>(null);
  const activeLevelRef = useRef<LevelData>(activeLevel);
  const deferredSaveTimerRef = useRef<number>(0);

  const modeRef = useRef<AppMode>(mode);
  const pipelineRef = useRef<RenderPipelineFlags>(pipeline);
  const playKindRef = useRef(playKind);
  const activeWorldRef = useRef(activeWorld);
  const worldSaveRef = useRef(worldSave);
  const activeCutsceneRef = useRef(activeCutscene);
  const worldMapOpenRef = useRef(worldMapOpen);
  const keyboardLayoutRef = useRef(keyboardLayout);
  const gamepadNameRef = useRef<string | null>(gamepadName);
  const padButtonsRef = useRef<boolean[]>([]);
  const inputRef = useRef<InputState>({ ...IDLE_INPUT });
  const recordedOutcomeRef = useRef<string | null>(null);

  useEffect(() => { playKindRef.current = playKind; }, [playKind]);
  useEffect(() => { activeWorldRef.current = activeWorld; }, [activeWorld]);
  useEffect(() => { worldSaveRef.current = worldSave; }, [worldSave]);
  useEffect(() => { activeCutsceneRef.current = activeCutscene; }, [activeCutscene]);
  useEffect(() => { worldMapOpenRef.current = worldMapOpen; }, [worldMapOpen]);
  useEffect(() => { keyboardLayoutRef.current = keyboardLayout; }, [keyboardLayout]);
  useEffect(() => { gamepadNameRef.current = gamepadName; }, [gamepadName]);

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const tmp = new GameSimulation(CAMPAIGN_LEVELS[0]);
    return tmp.getHudSnapshot();
  });
  const [toast, setToast] = useState<string | null>(null);

  // Keep body data-state mirrored to state machine + reset music mode cleanly on Title / GameOver
  useEffect(() => {
    modeRef.current = mode;
    document.body.dataset.state = mode;
    audioEngine.setMusicPaused(mode === 'paused' || mode === 'editor' || mode === 'gameover');
    if (mode === 'paused') {
      flushCampaignSave();
    } else if (mode === 'title') {
      audioEngine.setGameplayState(false, false, false);
      audioEngine.setZone(0);
    } else if (mode === 'gameover') {
      audioEngine.setGameplayState(false, false, false);
    }
    if (mode === 'playing') {
      inputRef.current = {
        left: false,
        right: false,
        up: false,
        down: false,
        jumpHeld: false,
        dashHeld: false,
        magnetAttract: false,
        magnetRepel: false,
      };
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
  }, [mode]);

  useEffect(() => {
    pipelineRef.current = pipeline;
  }, [pipeline]);

  // Mount Canvas2D 6-pass simulation loop ONCE (decoupled from React reconciliation!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    if (!simRef.current) simRef.current = new GameSimulation(activeLevel, audioEngine);
    if (!rendererRef.current) rendererRef.current = new GravityRenderer();

    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (simRef.current) {
        simRef.current.camera.w = viewW;
        simRef.current.camera.h = viewH;
      }
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let timer = 0;
    let disposed = false;
    let lastNow = performance.now();
    let hudTick = 0;
    let lastHudKey = '';
    let lastToast: string | null = null;

    let lastStaticKey = '';

    const hudKeyOf = (s: HudSnapshot) =>
      `${s.hp}|${s.maxHp}|${s.score}|${s.shardsCollected}/${s.shardsTotal}|${s.keys}|${s.dashReady ? 1 : s.dashCooldown.toFixed(1)}|${s.inZeroG ? 1 : 0}|${s.gravDir}|${s.freezeActive > 0 ? s.freezeActive.toFixed(1) : s.freezeReady ? 'R' : s.freezeCooldown.toFixed(1)}|${s.slowActive > 0 ? s.slowActive.toFixed(1) : s.slowReady ? 'R' : s.slowCooldown.toFixed(1)}|${s.magnetMode}|${s.airJumpReady ? 1 : 0}|${s.carryingTube ?? 0}|${s.hackingActive ? `H:${s.hackingUnitName}:${s.hackingBattery.toFixed(1)}:${s.hackingBodyInDanger ? 1 : 0}` : s.hackingReady ? 'HR' : s.hackingCooldown.toFixed(1)}|${s.boss ? `${s.boss.hp}/${s.boss.overdrive ? 1 : 0}/${s.boss.vulnerable ? 1 : 0}` : 'none'}|${s.levelName}|${s.outcome}`;

    const scheduleNext = (delayMs: number) => {
      if (disposed) return;
      if (delayMs > 0) {
        timer = window.setTimeout(() => {
          if (disposed) return;
          raf = requestAnimationFrame(frame);
        }, delayMs);
      } else {
        raf = requestAnimationFrame(frame);
      }
    };

    const frame = (now: number) => {
      if (disposed) return;
      const rawDt = (now - lastNow) / 1000;
      lastNow = now;
      const curMode = modeRef.current;
      const sim = simRef.current!;

      if (curMode === 'editor') {
        lastStaticKey = '';
        scheduleNext(140);
        return;
      }

      // Poll W3C Gamepad API smoothly (supports Xbox / PlayStation / Switch / 8BitDo controllers)
      const pad = pollBrowserGamepad(padButtonsRef.current);
      padButtonsRef.current = pad.nextButtons;
      if (pad.connectedName !== gamepadNameRef.current) {
        gamepadNameRef.current = pad.connectedName;
        setGamepadName(pad.connectedName);
      }

      if (curMode === 'paused') {
        if (pad.edges.pause || pad.edges.interact) {
          setMode('playing');
          scheduleNext(0);
          return;
        }
      } else if (curMode === 'title') {
        if (pad.edges.jump || pad.edges.pause) {
          audioEngine.init();
          const btn = document.querySelector<HTMLButtonElement>('[data-start="true"]');
          if (btn) btn.click();
        }
      }

      if (curMode === 'paused' || curMode === 'gameover') {
        const pf = pipelineRef.current;
        const staticKey = `${curMode}|${viewW}x${viewH}|${pf.parallax}|${pf.autoTile}|${pf.lightmap}|${pf.emissive}|${pf.foreground}|${pf.grayscale}`;
        if (staticKey !== lastStaticKey) {
          lastStaticKey = staticKey;
          rendererRef.current!.renderSimulation(ctx, sim, viewW, viewH, pf);
        }
        scheduleNext(pad.connectedName ? 16 : 160);
        return;
      }
      lastStaticKey = '';

      if (curMode === 'title') {
        sim.step(rawDt, inputRef.current, true);
      } else if (curMode === 'playing') {
        if (activeCutsceneRef.current) {
          if (pad.edges.jump) {
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
          } else if (pad.edges.pause) {
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
          }
          sim.step(rawDt, IDLE_INPUT, false);
        } else if (worldMapOpenRef.current) {
          if (pad.edges.map || pad.edges.pause || pad.edges.interact) {
            setWorldMapOpen(false);
          }
        } else {
          if (pad.edges.map && (playKindRef.current === 'world' || playKindRef.current === 'world_playtest')) {
            setWorldMapOpen(true);
          } else if (pad.edges.pause) {
            setMode('paused');
          } else {
            const merged = mergeControlInputs(inputRef.current, pad.held);
            if (pad.edges.jump) {
              audioEngine.init();
              sim.triggerJump(merged);
            }
            if (pad.edges.flip) {
              audioEngine.init();
              sim.triggerFlip();
            }
            if (pad.edges.dash) {
              audioEngine.init();
              sim.triggerDash(merged);
            }
            if (pad.edges.hack) {
              audioEngine.init();
              sim.triggerHack(merged);
            }
            if (pad.edges.interact) {
              audioEngine.init();
              sim.triggerInteract();
            }
            if (pad.edges.tube) {
              audioEngine.init();
              sim.triggerGrabOrPlaceTube();
            }
            if (pad.edges.freeze) {
              audioEngine.init();
              sim.triggerFreeze();
            }
            if (pad.edges.slowTime) {
              audioEngine.init();
              sim.triggerSlowTime();
            }
            if (pad.edges.chronoSnap) {
              audioEngine.init();
              sim.triggerChronoSnap();
            }
            if (pad.edges.respawn) {
              audioEngine.init();
              sim.smartRespawn();
            }
            sim.step(rawDt, merged, false);
          }
        }

        // Sync Metroidvania events ONLY when an event occurred (zero allocations on steady frames!)
        const curPlayKind = playKindRef.current;
        if (
          (curPlayKind === 'world' || curPlayKind === 'world_playtest') &&
          worldSaveRef.current &&
          (sim.pendingAbilityUnlock ||
            sim.lastCheckpointSaved ||
            sim.pendingRoomChange ||
            sim.pendingCutsceneTrigger ||
            sim.pendingTransition)
        ) {
          const curWorld = activeWorldRef.current;
          let saveDirty = false;
          let reactSaveNeedsSync = false;
          const nextSave: MetroidvaniaSaveState = {
            ...worldSaveRef.current,
            unlockedAbilities: { ...worldSaveRef.current.unlockedAbilities },
            visitedRoomIds: [...worldSaveRef.current.visitedRoomIds],
            activatedCheckpoints: [...(worldSaveRef.current.activatedCheckpoints ?? [])],
            playedCutscenes: [...worldSaveRef.current.playedCutscenes],
            roomDeltas: { ...worldSaveRef.current.roomDeltas },
          };

          if (sim.pendingAbilityUnlock) {
            nextSave.unlockedAbilities[sim.pendingAbilityUnlock] = true;
            nextSave.roomDeltas = sim.exportContinuousWorldDeltas(nextSave.roomDeltas);
            sim.pendingAbilityUnlock = null;
            saveDirty = true;
            reactSaveNeedsSync = true;
          }

          if (sim.lastCheckpointSaved) {
            const cpRoomId = sim.currentRegionId ?? nextSave.currentRoomId;
            const cpRoom = curWorld.rooms.find((r) => r.level.id === cpRoomId);
            const cpId = sim.lastCheckpointSaved.id;
            if (!nextSave.activatedCheckpoints!.includes(cpId)) {
              nextSave.activatedCheckpoints!.push(cpId);
            }
            nextSave.saveRoomId = cpRoomId;
            nextSave.saveSpawnX = sim.lastCheckpointSaved.x - (cpRoom ? (cpRoom.worldCol - sim.worldCol) * 64 : 0);
            nextSave.saveSpawnY = sim.lastCheckpointSaved.y - (cpRoom ? (cpRoom.worldRow - sim.worldRow) * 64 : 0);
            nextSave.hp = sim.player.hp;
            nextSave.keysHeld = sim.keysHeld;
            nextSave.score = sim.score;
            nextSave.elapsedTime = sim.elapsedTime;
            nextSave.roomDeltas = sim.exportContinuousWorldDeltas(nextSave.roomDeltas);
            sim.lastCheckpointSaved = null;
            saveDirty = true;
            reactSaveNeedsSync = true;
          }

          if (sim.pendingRoomChange) {
            const newRoomId = sim.pendingRoomChange;
            sim.pendingRoomChange = null;
            nextSave.currentRoomId = newRoomId;
            if (!nextSave.visitedRoomIds.includes(newRoomId)) {
              nextSave.visitedRoomIds.push(newRoomId);
            }
            nextSave.roomDeltas = sim.exportContinuousWorldDeltas(nextSave.roomDeltas);
            nextSave.hp = sim.player.hp;
            nextSave.maxHp = sim.player.maxHp;
            nextSave.keysHeld = sim.keysHeld;
            nextSave.score = sim.score;
            nextSave.elapsedTime = sim.elapsedTime;
            const regRoom = curWorld.rooms.find((r) => r.level.id === newRoomId);
            if (regRoom) activeLevelRef.current = regRoom.level;
            saveDirty = true;
            reactSaveNeedsSync = true;
          }

          if (sim.pendingCutsceneTrigger) {
            const csId = sim.pendingCutsceneTrigger;
            sim.pendingCutsceneTrigger = null;
            if (!nextSave.playedCutscenes.includes(csId)) {
              nextSave.playedCutscenes.push(csId);
              saveDirty = true;
              reactSaveNeedsSync = true;
            }
            const seq = curWorld.cutscenes.find((c) => c.id === csId);
            if (seq) {
              inputRef.current = { ...IDLE_INPUT };
              setActiveCutscene(seq);
            }
          }

          if (sim.pendingTransition) {
            const tr = sim.pendingTransition;
            sim.pendingTransition = null;
            nextSave.roomDeltas[tr.fromRoomId] = sim.exportRoomDelta();
            nextSave.currentRoomId = tr.targetRoomId;
            if (!nextSave.visitedRoomIds.includes(tr.targetRoomId)) {
              nextSave.visitedRoomIds.push(tr.targetRoomId);
            }
            nextSave.hp = sim.player.hp;
            nextSave.maxHp = sim.player.maxHp;
            nextSave.keysHeld = sim.keysHeld;
            nextSave.score = sim.score;
            nextSave.elapsedTime = sim.elapsedTime;
            saveDirty = true;
            reactSaveNeedsSync = true;

            const nextRoom = curWorld.rooms.find((r) => r.level.id === tr.targetRoomId);
            if (nextRoom) {
              activeLevelRef.current = nextRoom.level;
              const nextNeighbors = getRoomEdgeNeighbors(curWorld, nextRoom.level.id);
              sim.loadLevel(nextRoom.level, false, {
                worldMode: true,
                worldCol: nextRoom.worldCol,
                worldRow: nextRoom.worldRow,
                edgeNeighbors: nextNeighbors,
                unlockedAbilities: nextSave.unlockedAbilities,
                roomDelta: nextSave.roomDeltas[nextRoom.level.id],
                neighborDeltas: nextSave.roomDeltas,
                playedCutscenes: nextSave.playedCutscenes,
                entryEdge: oppositeEdge(tr.exitEdge),
                entryGlobalX: tr.globalX,
                entryGlobalY: tr.globalY,
                entryCameraGlobalX: tr.cameraGlobalX,
                entryCameraGlobalY: tr.cameraGlobalY,
                entryCameraZoom: sim.cameraZoom,
                prevZone: tr.zoneBlendFrom,
                carryOver: {
                  hp: nextSave.hp,
                  maxHp: nextSave.maxHp,
                  keysHeld: nextSave.keysHeld,
                  score: nextSave.score,
                  elapsedTime: nextSave.elapsedTime,
                  vx: tr.enterVx,
                  vy: tr.enterVy,
                  gravDir: tr.enterGravDir,
                  facing: tr.enterFacing,
                  visualFlip: sim.player.visualFlip,
                  tiltAngle: sim.player.tiltAngle,
                },
              });
              lastHudKey = '';
              lastToast = null;

              // Pre-warm next room's further neighbors asynchronously off the hot transition frame
              window.setTimeout(() => {
                if (disposed || !rendererRef.current) return;
                for (const nb of nextNeighbors) {
                  const full = curWorld.rooms.find((r) => r.level.id === nb.roomId);
                  if (full) rendererRef.current.prewarmWorldRoom(full.level.id, full.level, pipelineRef.current.autoTile);
                }
              }, 35);
            }
          }

          if (saveDirty) {
            nextSave.updatedAt = Date.now();
            worldSaveRef.current = nextSave;
            if (reactSaveNeedsSync) setWorldSave(nextSave);
            if (curPlayKind === 'world') {
              if (deferredSaveTimerRef.current) window.clearTimeout(deferredSaveTimerRef.current);
              deferredSaveTimerRef.current = window.setTimeout(() => {
                if (worldSaveRef.current) saveMetroidvaniaSave(worldSaveRef.current);
              }, 90);
            }
          }
        }

        if (sim.outcome !== 'none' && recordedOutcomeRef.current !== sim.outcome) {
          recordedOutcomeRef.current = sim.outcome;
          const snap = sim.getHudSnapshot();
          lastHudKey = hudKeyOf(snap);
          setHud(snap);
          if (sim.outcome === 'victory') {
            setBestScores(
              recordLevelClear(
                sim.level.id,
                snap.score,
                snap.elapsedTime,
                snap.shardsCollected,
                snap.shardsTotal
              )
            );
          }
          setMode('gameover');
        }
      }

      rendererRef.current!.renderSimulation(ctx, sim, viewW, viewH, pipelineRef.current);

      // Update live carved Minimap directly at 60 FPS (zero React re-renders, zero GC!)
      if (
        curMode === 'playing' &&
        (playKindRef.current === 'world' || playKindRef.current === 'world_playtest') &&
        minimapCanvasRef.current &&
        worldSaveRef.current &&
        !activeCutsceneRef.current &&
        !worldMapOpenRef.current
      ) {
        drawLiveMinimap(
          minimapCanvasRef.current,
          activeWorldRef.current,
          worldSaveRef.current,
          sim.worldCol + sim.player.x / 64,
          sim.worldRow + sim.player.y / 64
        );
      }

      // Sync React HUD only when displayed values actually change (zero idle React churn)
      hudTick += rawDt;
      if (hudTick >= 0.1 && curMode === 'playing') {
        hudTick = 0;
        const snap = sim.getHudSnapshot();
        const key = hudKeyOf(snap);
        if (key !== lastHudKey) {
          lastHudKey = key;
          setHud(snap);
          audioEngine.setGameplayState(
            snap.slowActive > 0,
            Boolean(snap.boss),
            Boolean(snap.boss?.overdrive)
          );
        }
        if (sim.toastMessage !== lastToast) {
          lastToast = sim.toastMessage;
          setToast(sim.toastMessage);
        }
      }

      scheduleNext(0);
    };
    scheduleNext(0);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      if (deferredSaveTimerRef.current) window.clearTimeout(deferredSaveTimerRef.current);
      window.removeEventListener('resize', resize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadIntoSimulation = useCallback((lvl: LevelData, nextMode: AppMode) => {
    setActiveLevel(cloneLevel(lvl));
    activeLevelRef.current = lvl;
    recordedOutcomeRef.current = null;
    setActiveCutscene(null);
    setWorldMapOpen(false);
    if (simRef.current) {
      simRef.current.loadLevel(lvl, true);
      setHud(simRef.current.getHudSnapshot());
      setToast(null);
    }
    setMode(nextMode);
  }, []);

  const launchWorldSession = useCallback(
    (world: WorldData, saveState: MetroidvaniaSaveState, kind: 'world' | 'world_playtest') => {
      audioEngine.init();
      const room = world.rooms.find((r) => r.level.id === saveState.currentRoomId) ?? world.rooms[0];
      if (!room) return;
      setActiveWorld(cloneWorld(world));
      setWorldSave(saveState);
      worldSaveRef.current = saveState;
      setPlayKind(kind);
      setIsPlaytest(kind === 'world_playtest');
      setSectorModalOpen(false);
      setWorldMapOpen(false);
      setActiveCutscene(null);
      recordedOutcomeRef.current = null;
      setActiveLevel(cloneLevel(room.level));
      activeLevelRef.current = room.level;
      rendererRef.current?.invalidateWorldCaches();
      if (simRef.current) {
        const compiled = compileWorldToContinuousPlayfield(
          world,
          saveState,
          kind === 'world_playtest' ? room.level.id : undefined
        );
        // Prewarm distinct biome backdrops once so crossing between biomes never stutters
        const seenZones = new Set<number>();
        for (const wr of world.rooms) {
          if (!seenZones.has(wr.level.zone)) {
            seenZones.add(wr.level.zone);
            rendererRef.current?.prewarmZoneBackdrop(wr.level.zone);
          }
        }
        simRef.current.loadLevel(compiled.level, true, {
          worldMode: true,
          continuousWorld: compiled,
          unlockedAbilities: saveState.unlockedAbilities,
          playedCutscenes: saveState.playedCutscenes,
          activatedCheckpoints: saveState.activatedCheckpoints,
          carryOver: {
            hp: saveState.hp,
            maxHp: saveState.maxHp,
            keysHeld: saveState.keysHeld,
            score: saveState.score,
            elapsedTime: saveState.elapsedTime,
          },
        });
        setHud(simRef.current.getHudSnapshot());
        setToast(null);
      }
      setMode('playing');
    },
    []
  );

  const handleSelectChapter = useCallback((chapter: 'ch1' | 'ch2' | 'ch3' | 'ch4' | 'ch5') => {
    const nextWorld =
      chapter === 'ch5'
        ? createChapterFiveWorld()
        : chapter === 'ch4'
          ? createChapterFourWorld()
          : chapter === 'ch3'
            ? createChapterThreeWorld()
            : chapter === 'ch2'
              ? createChapterTwoWorld()
              : createGrandWorld();
    setActiveWorld(nextWorld);
    const existing = loadMetroidvaniaSave(nextWorld.id);
    setWorldSave(existing);
    const startRoom = nextWorld.rooms.find((r) => r.level.id === nextWorld.startRoomId) ?? nextWorld.rooms[0];
    if (startRoom) {
      setActiveLevel(cloneLevel(startRoom.level));
    }
  }, []);

  const handleStartOrContinueWorld = useCallback(() => {
    const existing = loadMetroidvaniaSave(activeWorld.id);
    const saveToUse = existing ?? makeFreshWorldSave(activeWorld);
    if (!existing) saveMetroidvaniaSave(saveToUse);
    launchWorldSession(activeWorld, saveToUse, 'world');
  }, [activeWorld, launchWorldSession]);

  const handleStartNewWorld = useCallback(() => {
    clearMetroidvaniaSave(activeWorld.id);
    const fresh = makeFreshWorldSave(activeWorld);
    saveMetroidvaniaSave(fresh);
    launchWorldSession(activeWorld, fresh, 'world');
  }, [activeWorld, launchWorldSession]);

  const flushCampaignSave = useCallback(() => {
    if (playKindRef.current !== 'world') return;
    const sim = simRef.current;
    const curSave = worldSaveRef.current;
    const curWorld = activeWorldRef.current;
    if (!sim || !curSave) return;
    const curRoomId = sim.currentRegionId ?? curSave.currentRoomId;
    const regRoom = curWorld.rooms.find((r) => r.level.id === curRoomId);
    const safePt = sim.safeRespawnPoint ?? { x: sim.player.x, y: sim.player.y };
    const localSaveX = regRoom ? safePt.x - (regRoom.worldCol - sim.worldCol) * 64 : curSave.saveSpawnX;
    const localSaveY = regRoom ? safePt.y - (regRoom.worldRow - sim.worldRow) * 64 : curSave.saveSpawnY;
    const visited = curSave.visitedRoomIds.includes(curRoomId)
      ? [...curSave.visitedRoomIds]
      : [...curSave.visitedRoomIds, curRoomId];
    const nextSave: MetroidvaniaSaveState = {
      ...curSave,
      currentRoomId: curRoomId,
      saveRoomId: curRoomId,
      saveSpawnX: Number.isFinite(localSaveX) ? localSaveX : curSave.saveSpawnX,
      saveSpawnY: Number.isFinite(localSaveY) ? localSaveY : curSave.saveSpawnY,
      visitedRoomIds: visited,
      activatedCheckpoints: Array.from(
        new Set([...(curSave.activatedCheckpoints ?? []), ...sim.activatedCheckpointIds])
      ),
      playedCutscenes: Array.from(
        new Set([...(curSave.playedCutscenes ?? []), ...sim.playedCutsceneIds])
      ),
      unlockedAbilities: {
        ...curSave.unlockedAbilities,
        ...sim.level.abilities,
      },
      hp: Math.max(1, sim.player.hp),
      maxHp: sim.player.maxHp,
      keysHeld: sim.keysHeld,
      score: sim.score,
      elapsedTime: sim.elapsedTime,
      roomDeltas: sim.exportContinuousWorldDeltas(curSave.roomDeltas),
      updatedAt: Date.now(),
    };
    if (regRoom) activeLevelRef.current = regRoom.level;
    worldSaveRef.current = nextSave;
    setWorldSave(nextSave);
    saveMetroidvaniaSave(nextSave);
  }, []);

  const handleOpenWorldStudio = useCallback(() => {
    flushCampaignSave();
    const firstRoom = activeWorld.rooms.find((r) => r.level.id === activeWorld.startRoomId) ?? activeWorld.rooms[0];
    if (firstRoom) setEditorLevel(cloneLevel(firstRoom.level));
    setEditorWorldMode(true);
    setEditorInitialTab('atlas');
    setMode('editor');
  }, [activeWorld, flushCampaignSave]);

  const startPlay = useCallback(() => {
    setPlayKind('standalone');
    audioEngine.init();
    setIsPlaytest(false);
    setSectorModalOpen(false);
    loadIntoSimulation(activeLevel, 'playing');
  }, [activeLevel, loadIntoSimulation]);

  // Unified keyboard listener & focus-loss input hygiene
  useEffect(() => {
    const clearHeld = () => {
      inputRef.current = {
        left: false,
        right: false,
        up: false,
        down: false,
        jumpHeld: false,
        dashHeld: false,
        magnetAttract: false,
        magnetRepel: false,
      };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const curMode = modeRef.current;
      if (curMode === 'editor') return;

      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) {
        e.preventDefault();
      }

      if (curMode === 'title' && !sectorModalOpen) {
        if (e.code === 'Enter' || e.code === 'Space') {
          handleStartOrContinueWorld();
        }
        return;
      }

      if (curMode === 'paused') {
        if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) {
          setMode('playing');
        }
        return;
      }

      if (curMode !== 'playing') return;
      if (activeCutsceneRef.current) return;

      if (!e.repeat && e.code === 'Tab' && (playKindRef.current === 'world' || playKindRef.current === 'world_playtest')) {
        clearHeld();
        setWorldMapOpen((v) => !v);
        return;
      }
      if (worldMapOpenRef.current) {
        if (!e.repeat && e.code === 'Escape') setWorldMapOpen(false);
        return;
      }

      audioEngine.init();
      const sim = simRef.current;
      if (!sim) return;

      const action = resolveKeyboardAction(e.code, e.key, keyboardLayoutRef.current);
      if (!action) return;

      if (action === 'left') inputRef.current.left = true;
      else if (action === 'right') inputRef.current.right = true;
      else if (action === 'up') inputRef.current.up = true;
      else if (action === 'down') inputRef.current.down = true;
      else if (action === 'magnetAttract') inputRef.current.magnetAttract = true;
      else if (action === 'magnetRepel') inputRef.current.magnetRepel = true;

      if (!e.repeat) {
        if (action === 'jump' || (action === 'up' && sim.hackedEnemyId === null)) {
          inputRef.current.jumpHeld = true;
          sim.triggerJump(inputRef.current);
        } else if (action === 'flip') {
          sim.triggerFlip();
        } else if (action === 'dash') {
          inputRef.current.dashHeld = true;
          sim.triggerDash(inputRef.current);
        } else if (action === 'hack') {
          sim.triggerHack(inputRef.current);
        } else if (action === 'interact') {
          sim.triggerInteract();
        } else if (action === 'tube') {
          sim.triggerGrabOrPlaceTube();
        } else if (action === 'freeze') {
          sim.triggerFreeze();
        } else if (action === 'slowTime') {
          sim.triggerSlowTime();
        } else if (action === 'chronoSnap') {
          sim.triggerChronoSnap();
        } else if (action === 'respawn') {
          sim.smartRespawn();
        } else if (action === 'mute') {
          setMuted((m) => {
            audioEngine.setMuted(!m);
            return !m;
          });
        } else if (action === 'pause') {
          clearHeld();
          setMode('paused');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const action = resolveKeyboardAction(e.code, e.key, keyboardLayoutRef.current);
      if (action === 'left') inputRef.current.left = false;
      else if (action === 'right') inputRef.current.right = false;
      else if (action === 'up') {
        inputRef.current.up = false;
        inputRef.current.jumpHeld = false;
      } else if (action === 'down') inputRef.current.down = false;
      else if (action === 'magnetAttract') inputRef.current.magnetAttract = false;
      else if (action === 'magnetRepel') inputRef.current.magnetRepel = false;
      else if (action === 'jump') inputRef.current.jumpHeld = false;
      else if (action === 'dash') inputRef.current.dashHeld = false;
    };

    const onGamepadChange = () => {
      const pad = pollBrowserGamepad(padButtonsRef.current);
      if (pad.connectedName !== gamepadNameRef.current) {
        gamepadNameRef.current = pad.connectedName;
        setGamepadName(pad.connectedName);
      }
    };

    const onVisibility = () => {
      if (document.hidden) clearHeld();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('gamepadconnected', onGamepadChange);
    window.addEventListener('gamepaddisconnected', onGamepadChange);
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('gamepadconnected', onGamepadChange);
      window.removeEventListener('gamepaddisconnected', onGamepadChange);
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sectorModalOpen, startPlay, handleStartOrContinueWorld]);

  const handleSelectPlayLevel = (lvl: LevelData, customDescent = false) => {
    setPlayKind('standalone');
    audioEngine.init();
    setSectorModalOpen(false);
    setIsPlaytest(false);
    if (customDescent) {
      setActivePlaylist(customLevels);
      setPlaylistIndex(0);
    } else {
      const idx = CAMPAIGN_LEVELS.findIndex((c) => c.id === lvl.id);
      if (idx >= 0) {
        setActivePlaylist(CAMPAIGN_LEVELS);
        setPlaylistIndex(idx);
      } else {
        setActivePlaylist([lvl]);
        setPlaylistIndex(0);
      }
    }
    loadIntoSimulation(lvl, 'playing');
  };

  const handleOpenEditorWith = (lvl: LevelData) => {
    setSectorModalOpen(false);
    setEditorWorldMode(false);
    setEditorInitialTab('room');
    const copy = cloneLevel(lvl);
    if (copy.isBuiltIn) {
      copy.id = `custom_${Date.now().toString(36)}`;
      copy.name = `${copy.name.split('—')[1]?.trim() || copy.name} Remix`;
      copy.isBuiltIn = false;
    }
    setEditorLevel(copy);
    setMode('editor');
  };

  const handleSaveWorldData = useCallback((w: WorldData): WorldData => {
    const nextList = saveWorld(w);
    setSavedWorlds(nextList);
    const saved = nextList.find((x) => x.name === w.name && x.rooms.length === w.rooms.length) ?? nextList[0] ?? w;
    setActiveWorld(cloneWorld(saved));
    return saved;
  }, []);

  const handleReturnTitle = useCallback(() => {
    flushCampaignSave();
    setIsPlaytest(false);
    setPlayKind('standalone');
    setWorldMapOpen(false);
    setActiveCutscene(null);
    const latestWorld = getActiveWorldForPlay(loadWorlds());
    setActiveWorld(latestWorld);
    const savedMv = loadMetroidvaniaSave(latestWorld.id);
    setWorldSave(savedMv);
    worldSaveRef.current = savedMv;
    const resumeRoom =
      (savedMv && latestWorld.rooms.find((r) => r.level.id === savedMv.currentRoomId)) ||
      latestWorld.rooms.find((r) => r.level.id === latestWorld.startRoomId) ||
      latestWorld.rooms[0];
    const titleLvl = resumeRoom ? cloneLevel(resumeRoom.level) : activeLevelRef.current;
    loadIntoSimulation(titleLvl, 'title');
  }, [flushCampaignSave, loadIntoSimulation]);

  const handlePlayWorldFromRoom = useCallback(
    (w: WorldData, roomId: string) => {
      const cloned = cloneWorld(w);
      setActiveWorld(cloned);
      const room = cloned.rooms.find((r) => r.level.id === roomId) ?? cloned.rooms[0];
      if (room) setEditorLevel(cloneLevel(room.level));
      setEditorWorldMode(true);
      setEditorInitialTab('room');
      const testSave = makeFreshWorldSave(cloned, roomId);
      launchWorldSession(cloned, testSave, 'world_playtest');
    },
    [launchWorldSession]
  );

  const handleSaveCustomLevel = useCallback((lvl: LevelData): LevelData => {
    const nextList = saveCustomLevel(lvl);
    setCustomLevels(nextList);
    const saved = nextList.find((x) => x.name === lvl.name && x.cols === lvl.cols) ?? nextList[0] ?? lvl;
    return saved;
  }, []);

  const handleDeleteCustomLevel = (id: string) => {
    setCustomLevels(deleteCustomLevel(id));
  };

  const handlePlayTestFromEditor = useCallback(
    (lvl: LevelData) => {
      audioEngine.init();
      setEditorLevel(cloneLevel(lvl));
      setPlayKind('standalone');
      setIsPlaytest(true);
      loadIntoSimulation(lvl, 'playing');
    },
    [loadIntoSimulation]
  );

  const handleReturnEditor = () => {
    setWorldMapOpen(false);
    setActiveCutscene(null);
    if (playKind === 'world' || playKind === 'world_playtest') {
      const curId = simRef.current?.currentRegionId;
      const curRoom = activeWorld.rooms.find((r) => r.level.id === curId);
      if (curRoom) setEditorLevel(cloneLevel(curRoom.level));
    }
    setMode('editor');
  };

  const handleFastTravelCheckpoint = useCallback(
    (cp: { id: string; roomId: string; globalCol: number; globalRow: number; label: string }) => {
      const sim = simRef.current;
      if (!sim || !worldSaveRef.current) return;
      audioEngine.init();
      const localX = (cp.globalCol - sim.worldCol + 0.5) * 64;
      const localY = (cp.globalRow - sim.worldRow + 1) * 64 - 25;
      sim.fastTravelToPoint(localX, localY, cp.label);
      const nextSave: MetroidvaniaSaveState = {
        ...worldSaveRef.current,
        currentRoomId: cp.roomId,
        visitedRoomIds: worldSaveRef.current.visitedRoomIds.includes(cp.roomId)
          ? [...worldSaveRef.current.visitedRoomIds]
          : [...worldSaveRef.current.visitedRoomIds, cp.roomId],
        activatedCheckpoints: [...(worldSaveRef.current.activatedCheckpoints ?? [])],
        hp: sim.player.hp,
        maxHp: sim.player.maxHp,
        keysHeld: sim.keysHeld,
        score: sim.score,
        elapsedTime: sim.elapsedTime,
        roomDeltas: sim.exportContinuousWorldDeltas(worldSaveRef.current.roomDeltas),
        updatedAt: Date.now(),
      };
      worldSaveRef.current = nextSave;
      setWorldSave(nextSave);
      if (playKindRef.current === 'world') saveMetroidvaniaSave(nextSave);
      setHud(sim.getHudSnapshot());
      setWorldMapOpen(false);
    },
    []
  );

  const handleNextLevel = () => {
    const nextIdx = playlistIndex + 1;
    if (nextIdx < activePlaylist.length) {
      setPlaylistIndex(nextIdx);
      loadIntoSimulation(activePlaylist[nextIdx], 'playing');
    }
  };

  const handleRestart = () => {
    if (mode === 'playing' && simRef.current && simRef.current.outcome === 'none') {
      simRef.current.smartRespawn();
      setHud(simRef.current.getHudSnapshot());
    } else if ((playKind === 'world' || playKind === 'world_playtest') && worldSave) {
      const respawnSave: MetroidvaniaSaveState = {
        ...worldSave,
        currentRoomId: worldSave.saveRoomId,
        hp: worldSave.maxHp,
      };
      launchWorldSession(activeWorld, respawnSave, playKind);
    } else {
      loadIntoSimulation(activeLevel, 'playing');
    }
  };

  const handleToggleKeyboardLayout = (layout?: KeyboardLayout) => {
    setKeyboardLayout((prev) => {
      const next = layout ?? (prev === 'azerty' ? 'qwerty' : 'azerty');
      saveKeyboardLayout(next);
      return next;
    });
  };

  const handleChangeMusicVolume = (v: number) => {
    audioEngine.init();
    audioEngine.setMusicVolume(v);
    setMusicVolume(audioEngine.musicVolume);
  };

  const handleChangeSfxVolume = (v: number) => {
    audioEngine.init();
    audioEngine.setSfxVolume(v);
    setSfxVolume(audioEngine.sfxVolume);
  };

  const handleToggleMute = () => {
    audioEngine.init();
    setMuted((m) => {
      audioEngine.setMuted(!m);
      return !m;
    });
  };

  const handleTogglePipeline = (key: keyof RenderPipelineFlags) => {
    setPipeline((p) => {
      const next = { ...p, [key]: !p[key] };
      if (key === 'autoTile' && simRef.current) simRef.current.autoTileDirty = true;
      return next;
    });
  };

  const handleUpdateWorkingLevel = useCallback((lvl: LevelData) => {
    setEditorLevel(lvl);
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#090c1c]">
      {/* Isolated full-bleed Canvas 2D surface */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className={`block w-full h-full ${pipeline.grayscale ? 'grayscale contrast-105' : ''}`}
        onPointerDown={(e) => {
          if (modeRef.current !== 'playing' || !simRef.current) return;
          if (e.button !== 0) return;
          audioEngine.init();
          const rect = e.currentTarget.getBoundingClientRect();
          const cell = simRef.current.screenToCell(e.clientX - rect.left, e.clientY - rect.top);
          if (simRef.current.startMouseTubeDrag(cell.col, cell.row)) {
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          if (modeRef.current !== 'playing' || !simRef.current) return;
          if (!simRef.current.player.carriedTube?.viaMouse) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const cell = simRef.current.screenToCell(e.clientX - rect.left, e.clientY - rect.top);
          simRef.current.updateMouseTubeDrag(cell.col, cell.row);
        }}
        onPointerUp={(e) => {
          if (modeRef.current !== 'playing' || !simRef.current) return;
          if (!simRef.current.player.carriedTube?.viaMouse) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const cell = simRef.current.screenToCell(e.clientX - rect.left, e.clientY - rect.top);
          simRef.current.endMouseTubeDrag(cell.col, cell.row);
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onContextMenu={(e) => {
          if (modeRef.current !== 'playing' || !simRef.current) return;
          e.preventDefault();
          audioEngine.init();
          const rect = e.currentTarget.getBoundingClientRect();
          const cell = simRef.current.screenToCell(e.clientX - rect.left, e.clientY - rect.top);
          simRef.current.rotateTubeAtWorldCell(cell.col, cell.row);
        }}
      />

      {/* TITLE SCREEN OVERLAY */}
      {mode === 'title' && (() => {
        const persistedSave = loadMetroidvaniaSave(activeWorld.id);
        const savedRoom = persistedSave
          ? activeWorld.rooms.find((r) => r.level.id === persistedSave.currentRoomId)
          : null;
        return (
          <TitleScreen
            activeLevelName={savedRoom ? savedRoom.level.name : activeLevel.name}
            activeWorldName={activeWorld.name}
            activeWorldId={activeWorld.id}
            hasWorldSave={Boolean(persistedSave)}
            customCount={customLevels.length}
            keyboardLayout={keyboardLayout}
            gamepadName={gamepadName}
            onChangeKeyboardLayout={handleToggleKeyboardLayout}
            onSelectChapter={handleSelectChapter}
            onStartWorld={handleStartOrContinueWorld}
            onNewWorld={handleStartNewWorld}
            onOpenWorldStudio={handleOpenWorldStudio}
            onOpenSectors={() => setSectorModalOpen(true)}
          />
        );
      })()}

      {/* GAMEPLAY HUD + PAUSE / VICTORY / DEFEAT MODALS */}
      {(mode === 'playing' || mode === 'paused' || mode === 'gameover') && (
        <GameHUD
          mode={mode}
          hud={hud}
          toast={toast}
          muted={muted}
          isPlaytest={isPlaytest}
          hasNextLevel={playKind === 'standalone' && playlistIndex + 1 < activePlaylist.length}
          pipeline={pipeline}
          cutsceneActive={Boolean(activeCutscene)}
          keyboardLayout={keyboardLayout}
          gamepadName={gamepadName}
          onChangeKeyboardLayout={handleToggleKeyboardLayout}
          musicVolume={musicVolume}
          sfxVolume={sfxVolume}
          onChangeMusicVolume={handleChangeMusicVolume}
          onChangeSfxVolume={handleChangeSfxVolume}
          onTestSfx={() => {
            audioEngine.init();
            audioEngine.shard(true);
          }}
          worldMapContext={
            (playKind === 'world' || playKind === 'world_playtest') && worldSave
              ? { world: activeWorld, save: worldSave, minimapCanvasRef, onOpenMap: () => setWorldMapOpen(true) }
              : null
          }
          onToggleMute={handleToggleMute}
          onRestart={handleRestart}
          onPause={() => {
            flushCampaignSave();
            setMode('paused');
          }}
          onResume={() => setMode('playing')}
          onReturnTitle={handleReturnTitle}
          onReturnEditor={handleReturnEditor}
          onEditSector={() => {
            flushCampaignSave();
            if (playKind === 'world' || playKind === 'world_playtest') {
              const curId = simRef.current?.currentRegionId;
              const curRoom = activeWorld.rooms.find((r) => r.level.id === curId) ?? activeWorld.rooms[0];
              setEditorWorldMode(true);
              setEditorInitialTab('room');
              setEditorLevel(cloneLevel(curRoom ? curRoom.level : activeLevelRef.current));
              setMode('editor');
            } else {
              const latest = simRef.current?.level ?? activeLevelRef.current;
              handleOpenEditorWith(latest);
            }
          }}
          onNextLevel={handleNextLevel}
          onTogglePipeline={handleTogglePipeline}
        />
      )}

      {/* METROIDVANIA FULL WORLD MAP MODAL [Tab] */}
      {worldMapOpen && (playKind === 'world' || playKind === 'world_playtest') && worldSave && (
        <WorldMapModal
          world={activeWorld}
          save={worldSave}
          playerPos={
            simRef.current
              ? {
                  globalCol: simRef.current.worldCol + simRef.current.player.x / 64,
                  globalRow: simRef.current.worldRow + simRef.current.player.y / 64,
                }
              : undefined
          }
          onTeleportCheckpoint={handleFastTravelCheckpoint}
          onClose={() => setWorldMapOpen(false)}
        />
      )}

      {/* IN-ENGINE CUTSCENE OVERLAY */}
      {activeCutscene && mode === 'playing' && (
        <CutsceneOverlay
          sequence={activeCutscene}
          sim={simRef.current}
          muted={muted}
          onToggleMute={handleToggleMute}
          onComplete={() => setActiveCutscene(null)}
        />
      )}

      {/* FULL INTERACTIVE LEVEL & METROIDVANIA WORLD STUDIO */}
      {mode === 'editor' && (
        <LevelEditor
          initialLevel={editorLevel}
          customLevels={customLevels}
          onSaveLevel={handleSaveCustomLevel}
          onPlayTest={handlePlayTestFromEditor}
          onExitEditor={handleReturnTitle}
          onUpdateWorkingLevel={handleUpdateWorkingLevel}
          initialWorld={editorWorldMode ? activeWorld : undefined}
          initialStudioTab={editorInitialTab}
          onSaveWorld={handleSaveWorldData}
          onUpdateWorkingWorld={(w) => setActiveWorld(w)}
          onPlayWorldFromRoom={handlePlayWorldFromRoom}
        />
      )}

      {/* SECTOR & CUSTOM DESCENT BROWSER MODAL */}
      {sectorModalOpen && (
        <SectorBrowserModal
          campaignLevels={CAMPAIGN_LEVELS}
          customLevels={customLevels}
          bestScores={bestScores}
          onClose={() => setSectorModalOpen(false)}
          onPlayLevel={handleSelectPlayLevel}
          onEditLevel={handleOpenEditorWith}
          onCreateNewLevel={() => {
            setSectorModalOpen(false);
            setEditorLevel(createEmptyLevel('Custom Sector', 4, 34, 14));
            setMode('editor');
          }}
          onDeleteCustomLevel={handleDeleteCustomLevel}
        />
      )}
    </main>
  );
}
