import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, RotateCcw, Pause, ArrowLeft, Play, Wrench, SkipForward, Keyboard, Gamepad2 } from 'lucide-react';
import { WorldMinimap } from './WorldMapModal';
import { KeyboardLayout } from '../game/controls';
import { ABILITY_LABELS } from '../game/simulation';
import { AppMode, HudSnapshot, MetroidvaniaSaveState, RenderPipelineFlags, WireType, WorldData } from '../game/types';

interface GameHUDProps {
  mode: AppMode;
  hud: HudSnapshot;
  toast: string | null;
  muted: boolean;
  isPlaytest: boolean;
  hasNextLevel: boolean;
  pipeline: RenderPipelineFlags;
  cutsceneActive?: boolean;
  keyboardLayout: KeyboardLayout;
  gamepadName: string | null;
  onChangeKeyboardLayout: (layout: KeyboardLayout) => void;
  musicVolume: number;
  sfxVolume: number;
  onChangeMusicVolume: (v: number) => void;
  onChangeSfxVolume: (v: number) => void;
  onTestSfx: () => void;
  worldMapContext?: {
    world: WorldData;
    save: MetroidvaniaSaveState;
    minimapCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
    onOpenMap: () => void;
  } | null;
  onToggleMute: () => void;
  onRestart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReturnTitle: () => void;
  onReturnEditor: () => void;
  onEditSector: () => void;
  onNextLevel: () => void;
  onTogglePipeline: (key: keyof RenderPipelineFlags) => void;
}

/** Code-authored inline SVG vitality socket with full & hollow states */
const VitalitySocket: React.FC<{ filled: boolean; dangerPulse?: boolean; healPop?: boolean }> = ({
  filled,
  dangerPulse = false,
  healPop = false,
}) => (
  <svg
    viewBox="0 0 24 24"
    className={`w-5 h-5 transition-transform duration-150 ${
      healPop ? 'animate-gp-heart-heal' : dangerPulse ? 'animate-gp-heart-danger' : ''
    }`}
    aria-hidden="true"
  >
    <polygon
      points="12,2 21,7 21,17 12,22 3,17 3,7"
      fill={filled ? '#ff3e7f' : '#12172f'}
      stroke={filled ? '#ffd1e2' : '#434f82'}
      strokeWidth="1.8"
    />
    {filled && <polygon points="12,5 17,8 17,12 12,15 7,12 7,8" fill="#ff8db5" opacity="0.55" />}
  </svg>
);

const MiniCooldownBar: React.FC<{ ratio: number; color: string }> = ({ ratio, color }) => (
  <span className="block w-full h-[2px] bg-[#162044] rounded-full overflow-hidden mt-0.5">
    <span
      className="block w-full h-full origin-left transition-transform duration-75"
      style={{
        transform: `scaleX(${Math.max(0, Math.min(1, ratio))})`,
        backgroundColor: color,
      }}
    />
  </span>
);

export const GameHUD: React.FC<GameHUDProps> = ({
  mode,
  hud,
  toast,
  muted,
  isPlaytest,
  hasNextLevel,
  pipeline,
  cutsceneActive = false,
  keyboardLayout,
  gamepadName,
  onChangeKeyboardLayout,
  musicVolume,
  sfxVolume,
  onChangeMusicVolume,
  onChangeSfxVolume,
  onTestSfx,
  worldMapContext,
  onToggleMute,
  onRestart,
  onPause,
  onResume,
  onReturnTitle,
  onReturnEditor,
  onEditSector,
  onNextLevel,
  onTogglePipeline,
}) => {
  const isVictory = mode === 'gameover' && hud.outcome === 'victory';
  const isDefeat = mode === 'gameover' && hud.outcome === 'defeat';

  const [displayScore, setDisplayScore] = useState(hud.score);
  const displayScoreRef = useRef(hud.score);
  const [scorePop, setScorePop] = useState(false);
  const [shardPop, setShardPop] = useState(false);
  const [keyPop, setKeyPop] = useState(false);
  const [healedIdx, setHealedIdx] = useState<number | null>(null);
  const [bossTrailHp, setBossTrailHp] = useState<number>(hud.boss?.hp ?? 0);

  const prevScoreRef = useRef(hud.score);
  const prevShardsRef = useRef(hud.shardsCollected);
  const prevKeysRef = useRef(hud.keys);
  const prevHpRef = useRef(hud.hp);
  const prevBossHpRef = useRef(hud.boss?.hp ?? 0);

  useEffect(() => {
    if (hud.score === 0 || hud.score < displayScoreRef.current) {
      displayScoreRef.current = hud.score;
      setDisplayScore(hud.score);
      return;
    }
    if (hud.score === displayScoreRef.current) return;
    let raf = 0;
    const startVal = displayScoreRef.current;
    const targetVal = hud.score;
    const startTs = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - startTs) / 240);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = Math.round(startVal + (targetVal - startVal) * eased);
      displayScoreRef.current = next;
      setDisplayScore(next);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [hud.score]);

  useEffect(() => {
    if (hud.score > prevScoreRef.current) {
      setScorePop(true);
      const t = window.setTimeout(() => setScorePop(false), 280);
      prevScoreRef.current = hud.score;
      return () => window.clearTimeout(t);
    }
    prevScoreRef.current = hud.score;
  }, [hud.score]);

  useEffect(() => {
    if (hud.shardsCollected > prevShardsRef.current) {
      setShardPop(true);
      const t = window.setTimeout(() => setShardPop(false), 280);
      prevShardsRef.current = hud.shardsCollected;
      return () => window.clearTimeout(t);
    }
    prevShardsRef.current = hud.shardsCollected;
  }, [hud.shardsCollected]);

  useEffect(() => {
    if (hud.keys > prevKeysRef.current) {
      setKeyPop(true);
      const t = window.setTimeout(() => setKeyPop(false), 280);
      prevKeysRef.current = hud.keys;
      return () => window.clearTimeout(t);
    }
    prevKeysRef.current = hud.keys;
  }, [hud.keys]);

  useEffect(() => {
    if (hud.hp > prevHpRef.current) {
      setHealedIdx(hud.hp - 1);
      const t = window.setTimeout(() => setHealedIdx(null), 400);
      prevHpRef.current = hud.hp;
      return () => window.clearTimeout(t);
    }
    prevHpRef.current = hud.hp;
  }, [hud.hp]);

  useEffect(() => {
    const curBossHp = hud.boss?.hp ?? 0;
    if (!hud.boss || curBossHp > prevBossHpRef.current) {
      setBossTrailHp(curBossHp);
    } else if (curBossHp < prevBossHpRef.current) {
      const t = window.setTimeout(() => setBossTrailHp(curBossHp), 280);
      prevBossHpRef.current = curBossHp;
      return () => window.clearTimeout(t);
    }
    prevBossHpRef.current = curBossHp;
  }, [hud.boss]);

  const unlockMeta = hud.unlockBannerKey ? ABILITY_LABELS[hud.unlockBannerKey] : null;
  const dashBarRatio = hud.dashReady ? 1 : Math.max(0, 1 - hud.dashCooldown / 0.85);
  const cryoBarRatio = hud.freezeActive > 0 ? hud.freezeActive / 3.5 : hud.freezeReady ? 1 : Math.max(0, 1 - hud.freezeCooldown / 5.5);
  const slowBarRatio = hud.slowActive > 0 ? hud.slowActive / 3.0 : hud.slowReady ? 1 : Math.max(0, 1 - hud.slowCooldown / 6.0);
  const hackBarRatio = hud.hackingActive
    ? hud.hackingBattery / Math.max(0.01, hud.hackingMaxBattery)
    : hud.hackingCooldown > 0
    ? Math.max(0, 1 - hud.hackingCooldown / 4.0)
    : 1;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* TOP-LEFT PERIMETER CLUSTER: Vitality, Score, Shards & Abilities */}
      {!cutsceneActive && (
      <div className="fixed top-4 left-4 flex flex-col items-start gap-2 pointer-events-none">
        <div className="flex items-center gap-5 px-4 py-2.5 rounded-lg bg-[#0b1024]/92 border border-[#3a4780] shadow-[0_8px_24px_rgba(3,5,14,0.72)]">
          {/* Vitality sockets */}
          <div className="flex flex-col gap-0.5" aria-label={`Coque ${hud.hp} sur ${hud.maxHp}`}>
            <span className="text-[10px] font-mono-tabular uppercase tracking-widest text-[#8d9ec9]">Coque</span>
            <div className="flex items-center gap-1">
              {Array.from({ length: hud.maxHp }).map((_, i) => (
                <VitalitySocket
                  key={i}
                  filled={i < hud.hp}
                  dangerPulse={hud.hp === 1 && i === 0}
                  healPop={healedIdx === i}
                />
              ))}
            </div>
          </div>

          <div className="w-px h-8 bg-[#2a3463]" />

          {/* Score hero numeral */}
          <div className="flex flex-col">
            <span className="text-[10px] font-mono-tabular uppercase tracking-widest text-[#8d9ec9]">Score</span>
            <span
              className={`inline-block text-xl font-bold font-mono-tabular text-white leading-none hud-text-stroke ${
                scorePop ? 'animate-gp-pop-bump text-[#8affc8]' : ''
              }`}
            >
              {String(displayScore).padStart(6, '0')}
            </span>
          </div>

          <div className="w-px h-8 bg-[#2a3463]" />

          {/* Shards & Keys */}
          <div className="flex items-center gap-4">
            <div className="flex flex-col">
              <span className="text-[10px] font-mono-tabular uppercase tracking-widest text-[#8d9ec9]">Éclats</span>
              <span
                className={`inline-block text-base font-bold font-mono-tabular text-[#8affc8] leading-none ${
                  shardPop ? 'animate-gp-pop-bump' : ''
                }`}
              >
                {hud.shardsCollected}/{hud.shardsTotal}
              </span>
            </div>
            {hud.keys > 0 && (
              <div className="flex flex-col">
                <span className="text-[10px] font-mono-tabular uppercase tracking-widest text-[#ffd166]">Clés</span>
                <span
                  className={`inline-block text-base font-bold font-mono-tabular text-[#ffd166] leading-none ${
                    keyPop ? 'animate-gp-pop-bump' : ''
                  }`}
                >
                  {hud.keys}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Live Gravity / Abilities inline readout (constrained to left column to never collide with center Boss Bar / Toast) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-w-[min(44vw,450px)] px-3.5 py-1.5 rounded-md bg-[#0b1024]/88 border border-[#2d3869] text-xs font-mono-tabular">
          <span className={hud.inZeroG ? 'text-[#8affc8] font-bold' : 'text-[#c9d8ff] font-semibold'}>
            {hud.inZeroG
              ? 'PROPULSEUR ZERO-G'
              : `${hud.abilities.gravityFlip ? 'GRAVITÉ [F]' : 'GRAVITÉ'} ${hud.gravDir === 1 ? 'BAS' : 'HAUT'}`}
          </span>
          {hud.abilities.dash && (
            <>
              <span className="text-[#4a588f]" aria-hidden="true">·</span>
              <span className={`inline-flex flex-col ${hud.dashReady ? 'text-[#8affc8]' : 'text-[#7c8cb8]'}`}>
                <span>DASH [SHIFT] {hud.dashReady ? 'PRÊT' : `${hud.dashCooldown.toFixed(1)}s`}</span>
                <MiniCooldownBar ratio={dashBarRatio} color={hud.dashReady ? '#8affc8' : '#4a6880'} />
              </span>
            </>
          )}
          {hud.abilities.freeze && (
            <>
              <span className="text-[#4a588f]" aria-hidden="true">·</span>
              <span className={`inline-flex flex-col ${hud.freezeActive > 0 ? 'text-[#7ff0ff] font-bold' : hud.freezeReady ? 'text-[#7ff0ff]' : 'text-[#7c8cb8]'}`}>
                <span>CRYO [E] {hud.freezeActive > 0 ? `${hud.freezeActive.toFixed(1)}s` : hud.freezeReady ? 'PRÊT' : `${hud.freezeCooldown.toFixed(1)}s`}</span>
                <MiniCooldownBar ratio={cryoBarRatio} color={hud.freezeActive > 0 || hud.freezeReady ? '#7ff0ff' : '#426a7a'} />
              </span>
            </>
          )}
          {hud.abilities.slowTime && (
            <>
              <span className="text-[#4a588f]" aria-hidden="true">·</span>
              <span className={`inline-flex flex-col ${hud.slowActive > 0 ? 'text-[#c4b5fd] font-bold' : hud.slowReady ? 'text-[#a78bfa]' : 'text-[#7c8cb8]'}`}>
                <span>SLOW [{keyboardLayout === 'azerty' ? 'A' : 'Q'}] {hud.slowActive > 0 ? `${hud.slowActive.toFixed(1)}s` : hud.slowReady ? 'PRÊT' : `${hud.slowCooldown.toFixed(1)}s`}</span>
                <MiniCooldownBar ratio={slowBarRatio} color={hud.slowActive > 0 || hud.slowReady ? '#a78bfa' : '#564785'} />
              </span>
            </>
          )}
          {hud.abilities.magnet && (
            <>
              <span className="text-[#4a588f]" aria-hidden="true">·</span>
              <span
                className={
                  hud.magnetMode === 'attract'
                    ? 'text-[#57d2ff] font-bold'
                    : hud.magnetMode === 'repel'
                    ? 'text-[#f472b6] font-bold'
                    : 'text-[#57d2ff]'
                }
              >
                MAGNET [X/V] {hud.magnetMode === 'attract' ? 'ATTIRER' : hud.magnetMode === 'repel' ? 'REPOUSSER' : 'PRÊT'}
              </span>
            </>
          )}
          {hud.abilities.doubleJump && (
            <>
              <span className="text-[#4a588f]" aria-hidden="true">·</span>
              <span className={hud.airJumpReady ? 'text-[#8affc8]' : 'text-[#7c8cb8]'}>
                DOUBLE SAUT {hud.airJumpReady ? 'PRÊT' : 'UTILISÉ'}
              </span>
            </>
          )}
          {hud.abilities.hacking && (
            <>
              <span className="text-[#4a588f]" aria-hidden="true">·</span>
              <span
                className={`inline-flex flex-col ${
                  hud.hackingActive
                    ? 'text-[#38f9d7] font-bold'
                    : hud.hackingReady
                    ? 'text-[#38f9d7] font-bold'
                    : hud.hackingCooldown > 0
                    ? 'text-[#7c8cb8]'
                    : 'text-[#67e8f9]'
                }`}
              >
                <span>
                  HACK [H]{' '}
                  {hud.hackingActive
                    ? `${hud.hackingBattery.toFixed(1)}s`
                    : hud.hackingReady
                    ? 'VERROUILLÉ'
                    : hud.hackingCooldown > 0
                    ? `${hud.hackingCooldown.toFixed(1)}s`
                    : 'PRÊT'}
                </span>
                <MiniCooldownBar ratio={hackBarRatio} color={hud.hackingCooldown > 0 && !hud.hackingActive ? '#3d6970' : '#38f9d7'} />
              </span>
            </>
          )}
        </div>
      </div>
      )}

      {/* TOP-RIGHT COMPACT UTILITY ICON BUTTONS */}
      {!cutsceneActive && (
      <div className="fixed top-4 right-4 flex items-center gap-2 pointer-events-auto">
        {isPlaytest && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnEditor();
            }}
            className="inline-flex items-center gap-2 px-3.5 h-10 rounded-lg bg-[#192347] border border-[#8affc8] text-[#8affc8] text-xs font-display font-bold tracking-wider uppercase hover:bg-[#223060] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Retour Éditeur
          </button>
        )}

        <button
          type="button"
          tabIndex={-1}
          aria-label={muted ? 'Réactiver le son' : 'Couper le son'}
          title="Son / Muet [M]"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#0b1024]/92 border border-[#3a4780] text-[#d6e4ff] hover:border-[#8affc8] hover:text-[#8affc8] transition-colors cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Réinitialiser la position sûre"
          title="Position sûre [R]"
          onClick={(e) => {
            e.currentTarget.blur();
            onRestart();
          }}
          className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#0b1024]/92 border border-[#3a4780] text-[#d6e4ff] hover:border-[#8affc8] hover:text-[#8affc8] transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Mettre en pause"
          title="Pause [Esc]"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          className="w-10 h-10 flex items-center justify-center rounded-lg bg-[#0b1024]/92 border border-[#3a4780] text-[#d6e4ff] hover:border-[#8affc8] hover:text-[#8affc8] transition-colors cursor-pointer"
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>
      )}

      {/* METROIDVANIA LIVE MINIMAP (top-right below utility buttons) */}
      {mode === 'playing' && !cutsceneActive && worldMapContext && (
        <div className="fixed top-16 right-4 pointer-events-none">
          <WorldMinimap
            world={worldMapContext.world}
            save={worldMapContext.save}
            canvasRef={worldMapContext.minimapCanvasRef}
            onOpenFullMap={worldMapContext.onOpenMap}
          />
        </div>
      )}

      {/* BOSS INTEGRITY BAR (top-center when Sentinel Prime Ω-01 is active) */}
      {mode === 'playing' && hud.boss && (
        <div
          data-testid="boss-hud-bar"
          className={`fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#0b1024]/94 border shadow-[0_10px_28px_rgba(3,5,16,0.82)] min-w-[300px] ${
            hud.boss.overdrive ? 'animate-gp-boss-overdrive' : ''
          }`}
          style={{
            borderColor: hud.boss.vulnerable
              ? '#38f9d7'
              : hud.boss.overdrive
              ? '#ff2a78'
              : '#c084fc',
          }}
        >
          <div className="w-full flex items-center justify-between gap-4 font-mono-tabular">
            <span className="text-[11px] font-bold tracking-widest uppercase text-white">
              {hud.boss.name}
            </span>
            <span
              className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded"
              style={{
                color: hud.boss.vulnerable
                  ? '#051a17'
                  : hud.boss.overdrive
                  ? '#fff0f6'
                  : '#f5d0fe',
                backgroundColor: hud.boss.vulnerable
                  ? '#38f9d7'
                  : hud.boss.overdrive
                  ? 'rgba(255, 42, 120, 0.35)'
                  : 'rgba(192, 132, 252, 0.22)',
              }}
            >
              {hud.boss.vulnerable
                ? 'CORE VULNERABLE'
                : hud.boss.overdrive
                ? 'PHASE 2 OVERDRIVE'
                : 'ARMORED'}
            </span>
          </div>
          <div className="w-full grid grid-cols-6 gap-1.5">
            {Array.from({ length: hud.boss.maxHp }).map((_, i) => {
              const filled = i < hud.boss!.hp;
              const trailing = !filled && i < bossTrailHp;
              const segCol = hud.boss!.overdrive ? '#ff2a78' : '#e879f9';
              return (
                <div
                  key={i}
                  className="h-2.5 rounded-xs border transition-colors duration-200"
                  style={{
                    backgroundColor: filled ? segCol : trailing ? '#fff3d6' : '#131a33',
                    borderColor: filled ? '#ffffffaa' : trailing ? '#ffd166' : '#2f3b6e',
                    boxShadow: filled ? `0 0 8px ${segCol}88` : trailing ? '0 0 8px rgba(255, 224, 130, 0.7)' : 'none',
                  }}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* ABILITY UNLOCK BANNER (upper-center cinematic unlock card) */}
      {mode === 'playing' && !cutsceneActive && unlockMeta && (
        <div
          data-testid="ability-unlock-banner"
          className={`fixed ${
            hud.boss ? 'top-[92px]' : 'top-[76px]'
          } left-1/2 px-6 py-3 rounded-xl bg-[#091026]/96 border-2 shadow-[0_14px_40px_rgba(3,6,18,0.88)] max-w-md text-center animate-gp-unlock-slide`}
          style={{
            borderColor: unlockMeta.color,
            boxShadow: `0 12px 36px rgba(3, 6, 18, 0.88), 0 0 22px ${unlockMeta.color}33`,
          }}
        >
          <div
            className="text-[10px] font-mono-tabular uppercase tracking-[0.26em] font-bold mb-0.5"
            style={{ color: unlockMeta.color }}
          >
            Module Débloqué
          </div>
          <div className="font-display text-lg font-bold text-white tracking-wide">
            {unlockMeta.title}
          </div>
          <div className="text-xs text-[#c7d6f7] mt-0.5">
            {unlockMeta.subtitle}
          </div>
        </div>
      )}

      {/* TRANSIENT EVENT TOAST (cleared during cutscenes & positioned below top HUD strip / unlock banner to avoid overlap) */}
      {toast && mode === 'playing' && !cutsceneActive && (
        <div
          key={toast}
          className={`fixed ${
            unlockMeta
              ? hud.boss
                ? 'top-[176px]'
                : 'top-[160px]'
              : hud.boss
              ? 'top-[92px]'
              : 'top-[76px]'
          } left-1/2 px-4 py-2 rounded-lg bg-[#0b1024]/95 border border-[#8affc8]/60 text-xs font-mono-tabular text-[#effff8] shadow-[0_6px_20px_rgba(4,7,18,0.75)] max-w-md text-center animate-gp-toast-in`}
        >
          {toast}
        </div>
      )}

      {/* COMPACT CONDUIT / CAPACITOR CARRY CHIP (bottom-center while carrying an Electric Tube or Portable Capacitor) */}
      {mode === 'playing' && hud.carryingTube !== null && !hud.hackingActive && (
        <div
          data-testid="tube-carry-chip"
          className="fixed bottom-4 left-1/2 px-4 py-1.5 rounded-lg bg-[#0b132b]/94 border border-[#38f9d7]/80 text-[11px] font-mono-tabular text-[#e6fffb] shadow-[0_6px_20px_rgba(3,7,18,0.78)] animate-gp-toast-in"
        >
          {hud.carryingTube === WireType.CAPACITOR ? (
            <>
              <span className="text-[#8affc8] font-bold">
                CONDENSATEUR PORTABLE ({Math.round((hud.carryingTubeCharge ?? 0) * 100)}%)
              </span>
              <span className="text-[#56699e] mx-2">·</span>
              <span>[G] FIXER</span>
              <span className="text-[#56699e] mx-2">·</span>
              <span className="text-[#94b8e8]">GLISSER-DÉPOSER</span>
            </>
          ) : (
            <>
              <span className="text-[#38f9d7] font-bold">CONDUIT MAGNÉTISÉ</span>
              <span className="text-[#56699e] mx-2">·</span>
              <span>[G] FIXER</span>
              <span className="text-[#56699e] mx-2">·</span>
              <span>[C] PIVOTER 90°</span>
              <span className="text-[#56699e] mx-2">·</span>
              <span className="text-[#94b8e8]">GLISSER-DÉPOSER</span>
            </>
          )}
        </div>
      )}

      {/* NEURAL LINK ACTIVE BANNER (bottom-center while controlling a hacked enemy) */}
      {mode === 'playing' && hud.hackingActive && (
        <div
          data-testid="neural-hack-banner"
          className={`fixed bottom-4 left-1/2 flex flex-col gap-1.5 min-w-[340px] max-w-[92vw] px-4 py-2.5 rounded-lg bg-[#091229]/95 border shadow-[0_10px_28px_rgba(2,5,14,0.84)] animate-gp-toast-in ${
            hud.hackingBodyInDanger ? 'border-[#ff3e7f]' : 'border-[#38f9d7]/80'
          }`}
        >
          <div className="flex items-center justify-between gap-4 text-xs font-mono-tabular">
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span className="font-bold text-[#38f9d7]">LIEN NEURAL</span>
              <span className="text-[#4a588f]" aria-hidden="true">·</span>
              <span className="font-bold text-white">{hud.hackingUnitName}</span>
            </div>
            <div className="flex items-center gap-2.5 whitespace-nowrap">
              {hud.hackingBodyInDanger && (
                <span className="font-bold text-[#ff3e7f]">CORPS EN DANGER !</span>
              )}
              <span
                className={`font-bold tabular-nums ${
                  hud.hackingBattery / Math.max(0.01, hud.hackingMaxBattery) < 0.2
                    ? 'text-[#ff3e7f]'
                    : hud.hackingBattery / Math.max(0.01, hud.hackingMaxBattery) < 0.35
                    ? 'text-[#ffb703]'
                    : 'text-[#8affc8]'
                }`}
              >
                {hud.hackingBattery.toFixed(1)}s
              </span>
              <span className="text-[#4a588f]" aria-hidden="true">·</span>
              <span className="text-[#c9d8ff]">[H] ÉJECTER</span>
            </div>
          </div>

          <div className="w-full h-1.5 rounded-xs bg-[#121d3b] overflow-hidden">
            <div
              className="h-full transition-[width] duration-75"
              style={{
                width: `${Math.max(0, Math.min(100, (hud.hackingBattery / Math.max(0.01, hud.hackingMaxBattery)) * 100))}%`,
                backgroundColor:
                  hud.hackingBattery / Math.max(0.01, hud.hackingMaxBattery) < 0.2
                    ? '#ff3e7f'
                    : hud.hackingBattery / Math.max(0.01, hud.hackingMaxBattery) < 0.35
                    ? '#ffb703'
                    : '#38f9d7',
              }}
            />
          </div>

          {hud.hackingUnitHint && (
            <div className="text-[11px] font-mono-tabular text-[#9db4e2] truncate">
              {hud.hackingUnitHint}
            </div>
          )}
        </div>
      )}

      {/* QUIET BOTTOM-LEFT SECTOR LABEL (deduplicated zone prefix) */}
      {mode === 'playing' && !cutsceneActive && (
        <div className="fixed bottom-3 left-4 text-xs font-mono-tabular text-[#9db0de] hud-text-stroke">
          {(hud.levelName.includes('—') ? hud.levelName.split('—').slice(1).join('—').trim() : hud.levelName)} &nbsp;·&nbsp; {hud.zoneName}
        </div>
      )}

      {/* PAUSE MODAL */}
      {mode === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060916]/82 p-4 pointer-events-auto animate-gp-backdrop-in">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Jeu en pause"
            className="w-full max-w-md max-h-[92vh] overflow-y-auto gp-scroll rounded-xl bg-[#0e142d] border border-[#4b59a5] p-6 shadow-[0_24px_64px_rgba(2,4,12,0.85)] animate-gp-modal-in"
          >
            <div className="text-xs font-mono-tabular text-[#8affc8] uppercase tracking-widest mb-1">
              {hud.zoneName}
            </div>
            <h2 className="font-display text-2xl font-bold text-white tracking-wide mb-1">
              Pause
            </h2>
            <p className="text-xs text-[#9cb0dc] mb-4 leading-relaxed">{hud.hint}</p>

            {/* Controls: AZERTY / QWERTY Keyboard + Plug & Play Gamepad Mapping */}
            <div className="mb-4 pt-3 border-t border-[#26305c]">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#90a3d1] inline-flex items-center gap-1.5">
                  <Keyboard className="w-3.5 h-3.5 text-[#8affc8]" /> Disposition Clavier
                </span>
                <div className="flex items-center gap-1 bg-[#090d1f] p-0.5 rounded-md border border-[#2a3463]">
                  <button
                    type="button"
                    onClick={() => onChangeKeyboardLayout('azerty')}
                    className={`px-2.5 py-0.5 rounded text-[11px] font-mono-tabular font-bold cursor-pointer ${
                      keyboardLayout === 'azerty'
                        ? 'bg-[#8affc8] text-[#07131e]'
                        : 'text-[#8ea1cf] hover:text-white'
                    }`}
                  >
                    AZERTY (ZQSD)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeKeyboardLayout('qwerty')}
                    className={`px-2.5 py-0.5 rounded text-[11px] font-mono-tabular font-bold cursor-pointer ${
                      keyboardLayout === 'qwerty'
                        ? 'bg-[#8affc8] text-[#07131e]'
                        : 'text-[#8ea1cf] hover:text-white'
                    }`}
                  >
                    QWERTY (WASD)
                  </button>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#090d1f] border border-[#242e57] text-[10.5px] font-mono-tabular text-[#9db0dc] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                    <Gamepad2 className="w-3.5 h-3.5 text-[#38f9d7]" />
                    {gamepadName ? gamepadName.split('(')[0].trim() : 'Manette Xbox / PS / Switch'}
                  </span>
                  <span className={gamepadName ? 'text-[#38f9d7] font-bold' : 'text-[#6c7fae]'}>
                    {gamepadName ? 'CONNECTÉE' : 'Prête (Plug & Play)'}
                  </span>
                </div>
                <div className="text-[#7c90be] leading-snug">
                  Stick G/D-Pad : Bouger · A/✕ : Saut · RT/R2 : Dash · X/□ : Gravité · B/○ : Switch · Y/△ : Tube · LB : Cryo · RB : Slow · LT : Hack · Stick D : Magnet · Select : Carte
                </div>
              </div>

              {/* Mix Audio: Sliders Musique & SFX */}
              <div className="grid grid-cols-2 gap-2.5 mt-2.5 p-2.5 rounded-lg bg-[#090d1f] border border-[#242e57] text-[10.5px] font-mono-tabular">
                <label className="flex flex-col gap-1 text-[#9db0dc]">
                  <div className="flex items-center justify-between">
                    <span>Musique</span>
                    <span className="text-[#8affc8] font-bold">{Math.round(musicVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(musicVolume * 100)}
                    onChange={(e) => onChangeMusicVolume(Number(e.target.value) / 100)}
                    aria-label="Volume Musique"
                    className="w-full accent-[#8affc8] cursor-pointer"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[#9db0dc]">
                  <div className="flex items-center justify-between">
                    <span>Effets (SFX)</span>
                    <button
                      type="button"
                      onClick={onTestSfx}
                      className="text-[#38f9d7] hover:text-white underline cursor-pointer"
                      title="Tester un son"
                    >
                      {Math.round(sfxVolume * 100)}% · Test
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(sfxVolume * 100)}
                    onChange={(e) => onChangeSfxVolume(Number(e.target.value) / 100)}
                    aria-label="Volume Effets"
                    className="w-full accent-[#38f9d7] cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Options Graphiques */}
            <div className="mb-5 pt-4 border-t border-[#26305c]">
              <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#90a3d1] mb-2.5">
                Qualité Visuelle
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['parallax', 'Profondeur & Brume'],
                    ['autoTile', 'Textures Murs'],
                    ['lightmap', 'Éclairage 2D'],
                    ['emissive', 'Halo Lumineux'],
                    ['foreground', 'Effets Avant-Plan'],
                    ['grayscale', 'Mode Monochrome'],
                  ] as Array<[keyof RenderPipelineFlags, string]>
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => onTogglePipeline(k)}
                    className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono-tabular text-left border transition-colors cursor-pointer whitespace-nowrap truncate ${
                      pipeline[k]
                        ? 'bg-[#172840] border-[#8affc8]/70 text-[#effff8]'
                        : 'bg-[#11162e] border-[#2a3463] text-[#7c8eb8]'
                    }`}
                  >
                    {pipeline[k] ? 'ON' : 'OFF'} · {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onResume}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg bg-[#8affc8] text-[#07131e] font-display font-bold text-sm uppercase tracking-wider hover:bg-[#a6ffd6] cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Reprendre
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onRestart}
                  className="inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#172044] border border-[#3e4c8a] text-white text-xs font-display font-semibold uppercase tracking-wider hover:border-[#8affc8] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Recommencer
                </button>
                <button
                  type="button"
                  onClick={isPlaytest ? onReturnEditor : onReturnTitle}
                  className="inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#141a36] border border-[#323e73] text-[#c5d4f5] text-xs font-display font-semibold uppercase tracking-wider hover:border-[#798ce0] hover:text-white cursor-pointer"
                >
                  {isPlaytest ? <Wrench className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                  {isPlaytest ? 'Éditeur' : 'Menu Titre'}
                </button>
              </div>
              {!isPlaytest && (
                <button
                  type="button"
                  onClick={onEditSector}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#111936] border border-[#384682] text-[#8affc8] text-xs font-display font-semibold uppercase tracking-wider hover:bg-[#19264d] hover:border-[#8affc8] transition-colors cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Éditer ce Secteur
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / GAME OVER MODAL */}
      {(isVictory || isDefeat) && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060916]/84 p-4 pointer-events-auto animate-gp-backdrop-in">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isVictory ? 'Secteur Terminé' : 'Coque Détruite'}
            className="w-full max-w-md rounded-xl bg-[#0e142d] border p-7 shadow-[0_24px_64px_rgba(2,4,12,0.88)] text-center animate-gp-modal-in"
            style={{ borderColor: isVictory ? '#8affc8' : '#ff3e7f' }}
          >
            <div
              className="text-xs font-mono-tabular uppercase tracking-widest mb-1.5"
              style={{ color: isVictory ? '#8affc8' : '#ff3e7f' }}
            >
              {isVictory ? 'Secteur Terminé' : 'Défaillance Système'}
            </div>
            <h2 className="font-display text-3xl font-bold text-white tracking-wide mb-2">
              {isVictory ? hud.levelName : 'Coque Endommagée'}
            </h2>
            <p className="text-xs text-[#9eb1dc] mb-6">
              {isVictory
                ? 'Extraction orbitale confirmée. Toutes les données sont enregistrées.'
                : 'Votre automate a perdu son intégrité structurelle. Relancez le secteur.'}
            </p>

            {/* 3 Tabular Stat Tiles */}
            <div className="grid grid-cols-3 gap-2.5 mb-6 font-mono-tabular">
              <div className="p-3 rounded-lg bg-[#090d1f] border border-[#2a3463]">
                <div className="text-[10px] text-[#8d9ec9] uppercase">Score</div>
                <div className="text-lg font-bold text-[#8affc8] mt-1">{hud.score}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#090d1f] border border-[#2a3463]">
                <div className="text-[10px] text-[#8d9ec9] uppercase">Éclats</div>
                <div className="text-lg font-bold text-white mt-1">
                  {hud.shardsCollected}/{hud.shardsTotal}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#090d1f] border border-[#2a3463]">
                <div className="text-[10px] text-[#8d9ec9] uppercase">Temps</div>
                <div className="text-lg font-bold text-white mt-1">{Math.round(hud.elapsedTime)}s</div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              {isVictory && hasNextLevel && !isPlaytest && (
                <button
                  type="button"
                  data-start="true"
                  onClick={onNextLevel}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg bg-[#8affc8] text-[#07131e] font-display font-bold text-sm uppercase tracking-wider hover:bg-[#a6ffd6] cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                  Secteur Suivant
                </button>
              )}

              <button
                type="button"
                data-start={!isVictory || !hasNextLevel || isPlaytest ? 'true' : undefined}
                onClick={onRestart}
                className={`w-full inline-flex items-center justify-center gap-2 py-3 rounded-lg font-display font-bold text-sm uppercase tracking-wider cursor-pointer ${
                  isVictory && hasNextLevel && !isPlaytest
                    ? 'bg-[#172044] border border-[#3e4c8a] text-white hover:border-[#8affc8]'
                    : 'bg-[#8affc8] text-[#07131e] hover:bg-[#a6ffd6]'
                }`}
              >
                <RotateCcw className="w-4 h-4" />
                {isVictory ? 'Rejouer' : worldMapContext ? 'Reprendre à la Balise' : 'Réessayer'}
              </button>

              <button
                type="button"
                onClick={isPlaytest ? onReturnEditor : onReturnTitle}
                className="w-full py-2.5 rounded-lg bg-[#111730] border border-[#2c3769] text-[#c2d2f4] font-display font-semibold text-xs uppercase tracking-wider hover:text-white cursor-pointer"
              >
                {isPlaytest ? 'Retour à l’Éditeur' : 'Menu Titre'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
