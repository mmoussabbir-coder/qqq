import React from 'react';
import { Play, Compass, Layers, Keyboard, Gamepad2 } from 'lucide-react';
import { KeyboardLayout } from '../game/controls';
import { CAMPAIGN_LEVELS } from '../game/levelSchema';

interface TitleScreenProps {
  activeLevelName: string;
  activeWorldName: string;
  activeWorldId: string;
  hasWorldSave: boolean;
  customCount: number;
  keyboardLayout: KeyboardLayout;
  gamepadName: string | null;
  onChangeKeyboardLayout: (layout: KeyboardLayout) => void;
  onSelectChapter: (chapter: 'ch1' | 'ch2' | 'ch3' | 'ch4' | 'ch5') => void;
  onStartWorld: () => void;
  onNewWorld: () => void;
  onOpenWorldStudio: () => void;
  onOpenSectors: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  activeLevelName,
  activeWorldName,
  activeWorldId,
  hasWorldSave,
  customCount,
  keyboardLayout,
  gamepadName,
  onChangeKeyboardLayout,
  onSelectChapter,
  onStartWorld,
  onNewWorld,
  onOpenWorldStudio,
  onOpenSectors,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-8 md:p-14 pointer-events-none">
      {/* Subtle directional left scrim so typography sits over calm negative space */}
      <div
        className="fixed inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(6, 9, 22, 0.88) 0%, rgba(6, 9, 22, 0.62) 42%, rgba(6, 9, 22, 0.12) 100%)',
        }}
      />

      {/* Top safe margin spacer */}
      <div className="flex items-center justify-between text-xs tracking-wider text-[#93a4d1] font-mono-tabular">
        <span>{activeWorldName} · {activeLevelName}</span>
        <span>{customCount > 0 ? `${customCount} Secteur${customCount > 1 ? 's' : ''} Perso` : `${CAMPAIGN_LEVELS.length} Secteurs Campagne`}</span>
      </div>

      {/* Main focal lockup anchored in upper-left third so the standing robot below stays cleanly visible */}
      <div className="max-w-2xl pointer-events-auto mt-[6vh] mb-auto">
        {/* Bespoke inline SVG Title Emblem */}
        <svg
          viewBox="0 0 460 116"
          className="w-full max-w-[440px] h-auto mb-4 overflow-visible animate-gp-title-reveal"
          role="img"
          aria-label="Gravity Protocol"
        >
          {/* Architectural orbital crest left */}
          <g transform="translate(8, 12)">
            <g className="animate-gp-crest-pulse">
              <polygon
                points="36,0 72,20 72,62 36,82 0,62 0,20"
                fill="#131936"
                stroke="#8affc8"
                strokeWidth="2.5"
              />
              <polygon
                points="36,12 58,25 58,57 36,70 14,57 14,25"
                fill="none"
                stroke="#4b59a5"
                strokeWidth="1.5"
              />
              {/* Inverted gravity chevrons */}
              <path d="M24 34 L36 22 L48 34" fill="none" stroke="#8affc8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M24 48 L36 60 L48 48" fill="none" stroke="#57d2ff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="36" cy="41" r="3.5" fill="#ffffff" />
            </g>
          </g>

          {/* Display Wordmark */}
          <text
            x="96"
            y="54"
            fill="#f2f8ff"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontSize="44"
            letterSpacing="4"
          >
            GRAVITY
          </text>
          <text
            x="98"
            y="92"
            fill="#8affc8"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontSize="32"
            letterSpacing="8"
          >
            PROTOCOL
          </text>
          <line x1="98" y1="104" x2="430" y2="104" stroke="#4b59a5" strokeWidth="1.5" />
          <rect x="98" y="102" width="64" height="4" fill="#8affc8" />
        </svg>

        <p
          className="text-base text-[#b8c7ea] mb-5 max-w-lg leading-relaxed animate-gp-title-reveal"
          style={{ animationDelay: '70ms' }}
        >
          Maîtrisez la gravité, pilotez en apesanteur, recâblez les circuits électriques et créez vos propres secteurs dans l’Atelier intégré.
        </p>

        {/* Chapter Switcher (Chapitre I à V) */}
        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 mb-5 rounded-lg bg-[#0b1024]/90 border border-[#2c386e] animate-gp-title-reveal"
          style={{ animationDelay: '105ms' }}
          role="group"
          aria-label="Sélection du chapitre"
        >
          <button
            type="button"
            onClick={() => onSelectChapter('ch1')}
            className={`h-8 px-3 rounded-md text-xs font-display font-bold tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap ${
              activeWorldId !== 'world_starter_chapter2_obsidian' &&
              activeWorldId !== 'world_starter_chapter3_titanium' &&
              activeWorldId !== 'world_starter_chapter4_tesla' &&
              activeWorldId !== 'world_starter_chapter5_cryo'
                ? 'bg-[#17304d] text-[#8affc8] border border-[#38f9d7]/60'
                : 'text-[#93a4d1] hover:text-white border border-transparent'
            }`}
          >
            Chap. I · Citadelle (16)
          </button>
          <button
            type="button"
            onClick={() => onSelectChapter('ch2')}
            className={`h-8 px-3 rounded-md text-xs font-display font-bold tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap ${
              activeWorldId === 'world_starter_chapter2_obsidian'
                ? 'bg-[#2a1a42] text-[#e2c6ff] border border-[#c08bff]/70'
                : 'text-[#93a4d1] hover:text-white border border-transparent'
            }`}
          >
            Chap. II · Obsidienne (36)
          </button>
          <button
            type="button"
            onClick={() => onSelectChapter('ch3')}
            className={`h-8 px-3 rounded-md text-xs font-display font-bold tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap ${
              activeWorldId === 'world_starter_chapter3_titanium'
                ? 'bg-[#382112] text-[#ffd166] border border-[#ff9f43]/70'
                : 'text-[#93a4d1] hover:text-white border border-transparent'
            }`}
          >
            Chap. III · Titane (16)
          </button>
          <button
            type="button"
            onClick={() => onSelectChapter('ch4')}
            className={`h-8 px-3 rounded-md text-xs font-display font-bold tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap ${
              activeWorldId === 'world_starter_chapter4_tesla'
                ? 'bg-[#0b2d3c] text-[#5cebff] border border-[#38f9d7]/80'
                : 'text-[#93a4d1] hover:text-white border border-transparent'
            }`}
          >
            Chap. IV · Tesla (12)
          </button>
          <button
            type="button"
            onClick={() => onSelectChapter('ch5')}
            className={`h-8 px-3 rounded-md text-xs font-display font-bold tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap ${
              activeWorldId === 'world_starter_chapter5_cryo'
                ? 'bg-[#102446] text-[#93c5fd] border border-[#60a5fa]/85'
                : 'text-[#93a4d1] hover:text-white border border-transparent'
            }`}
          >
            Chap. V · Cryo (24)
          </button>
        </div>

        <div
          className="flex flex-wrap items-center gap-2.5 animate-gp-title-reveal"
          style={{ animationDelay: '140ms' }}
        >
          <button
            type="button"
            data-start="true"
            onClick={onStartWorld}
            className="h-11 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-[#8affc8] text-[#07131e] font-display font-bold text-sm tracking-wider uppercase hover:bg-[#a6ffd6] hover:-translate-y-0.5 active:scale-[0.98] transition-all duration-150 cursor-pointer shadow-[0_8px_28px_rgba(138,255,200,0.28)] whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            {hasWorldSave ? 'Continuer' : 'Jouer'}
          </button>

          {hasWorldSave && (
            <button
              type="button"
              onClick={onNewWorld}
              className="h-11 inline-flex items-center justify-center px-4 rounded-lg bg-[#111936] border border-[#323e73] text-[#c2d2f4] font-display font-semibold text-xs tracking-wider uppercase hover:border-[#8affc8] hover:text-white hover:-translate-y-0.5 transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
            >
              Nouvelle Partie
            </button>
          )}

          <button
            type="button"
            onClick={onOpenWorldStudio}
            className="h-11 inline-flex items-center justify-center gap-2 px-4 rounded-lg bg-[#161e3d] border border-[#4b59a5] text-[#edf6ff] font-display font-semibold text-sm tracking-wider uppercase hover:border-[#38f9d7] hover:text-[#38f9d7] hover:-translate-y-0.5 transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Compass className="w-4 h-4" />
            Atelier Monde
          </button>

          <button
            type="button"
            onClick={onOpenSectors}
            className="h-11 inline-flex items-center justify-center gap-2 px-4 rounded-lg bg-[#111730] border border-[#323e73] text-[#c2d2f4] font-display font-semibold text-sm tracking-wider uppercase hover:border-[#798ce0] hover:text-white hover:-translate-y-0.5 transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Layers className="w-4 h-4" />
            Secteurs
          </button>
        </div>
      </div>

      {/* Flat borderless inline control hint + AZERTY/QWERTY & Gamepad bar at bottom safe margin */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 text-[11px] text-[#93a4d1] font-mono-tabular tracking-wide">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 leading-snug">
          <span>
            {keyboardLayout === 'azerty'
              ? 'ZQSD / Flèches : Bouger · Espace : Saut · F : Gravité · Shift : Dash'
              : 'WASD / Arrows : Move · Space : Jump · F : Gravity · Shift : Dash'}
          </span>
          <span>
            {keyboardLayout === 'azerty'
              ? 'H : Hack · G/C : Tubes · E : Cryo · A : Slow · T : Chrono-Snap · X/V : Magnet · Tab : Carte · Esc : Pause'
              : 'H : Hack · G/C : Tubes · E : Cryo · Q : Slow · T : Chrono-Snap · X/V : Magnet · Tab : Map · Esc : Pause'}
          </span>
        </div>
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-[#0b1024]/92 p-0.5 rounded-md border border-[#2c386e]">
            <Keyboard className="w-3.5 h-3.5 text-[#8affc8] ml-1.5 mr-0.5" />
            <button
              type="button"
              onClick={() => onChangeKeyboardLayout('azerty')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer transition-colors ${
                keyboardLayout === 'azerty'
                  ? 'bg-[#8affc8] text-[#07131e]'
                  : 'text-[#93a4d1] hover:text-white'
              }`}
            >
              AZERTY
            </button>
            <button
              type="button"
              onClick={() => onChangeKeyboardLayout('qwerty')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer transition-colors ${
                keyboardLayout === 'qwerty'
                  ? 'bg-[#8affc8] text-[#07131e]'
                  : 'text-[#93a4d1] hover:text-white'
              }`}
            >
              QWERTY
            </button>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] ${
              gamepadName
                ? 'bg-[#0b232a]/92 border-[#38f9d7]/75 text-[#38f9d7]'
                : 'bg-[#0b1024]/85 border-[#2c386e] text-[#7c8cb8]'
            }`}
            title={gamepadName ?? 'Branche une manette Xbox / PlayStation / Switch et appuie sur un bouton'}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            {gamepadName ? 'Manette Connectée' : 'Manette prête'}
          </span>
        </div>
      </div>
    </div>
  );
};
