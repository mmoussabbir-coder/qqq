import React from 'react';
import { X, Play, Wrench, Trash2, Plus } from 'lucide-react';
import { LevelData, ZONES } from '../game/types';
import { LevelRecord } from '../game/storage';

interface SectorBrowserModalProps {
  campaignLevels: LevelData[];
  customLevels: LevelData[];
  bestScores: Record<string, LevelRecord>;
  onClose: () => void;
  onPlayLevel: (level: LevelData, customDescent?: boolean) => void;
  onEditLevel: (level: LevelData) => void;
  onCreateNewLevel: () => void;
  onDeleteCustomLevel: (id: string) => void;
}

export const SectorBrowserModal: React.FC<SectorBrowserModalProps> = ({
  campaignLevels,
  customLevels,
  bestScores,
  onClose,
  onPlayLevel,
  onEditLevel,
  onCreateNewLevel,
  onDeleteCustomLevel,
}) => {
  const orderedCampaign = [...campaignLevels].sort((a, b) => a.id.localeCompare(b.id));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060916]/86 p-4 animate-gp-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Secteurs et Niveaux Personnalisés"
        className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-xl bg-[#0e142d] border border-[#4b59a5] shadow-[0_24px_64px_rgba(2,4,12,0.9)] overflow-hidden animate-gp-modal-in"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#26305c]">
          <div>
            <h2 className="font-display text-xl font-bold text-white tracking-wide">
              Secteurs &amp; Niveaux Libres
            </h2>
            <p className="text-xs text-[#90a3d1] mt-0.5">
              Jouez les secteurs autonomes, remixez n’importe quel niveau dans l’éditeur ou lancez vos créations.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fermer le navigateur de secteurs"
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#161e40] border border-[#34427a] text-[#c5d4f5] hover:border-[#8affc8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto gp-scroll space-y-6">
          {/* Built-in Campaign */}
          <section>
            <h3 className="text-xs font-mono-tabular uppercase tracking-widest text-[#8affc8] mb-3">
              Secteurs Campagne
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {orderedCampaign.map((lvl) => {
                const theme = ZONES[lvl.zone];
                const rec = bestScores[lvl.id];
                return (
                  <div
                    key={lvl.id}
                    className="p-4 rounded-lg bg-[#121936] border border-[#2d386b] hover:border-[#4b59a5] hover:-translate-y-0.5 transition-all duration-150 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs font-mono-tabular text-[#95a7d4] mb-1">
                        <span style={{ color: theme.accent }}>{theme.name}</span>
                        <span>
                          {lvl.cols}×{lvl.rows} {rec?.cleared ? `· Record ${rec.bestScore}` : ''}
                        </span>
                      </div>
                      <div className="font-display text-base font-bold text-white">{lvl.name}</div>
                      <p className="text-xs text-[#95a7d4] mt-1 line-clamp-2">{lvl.hint}</p>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-[#232d59]">
                      <button
                        type="button"
                        onClick={() => onPlayLevel(lvl)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#8affc8] text-[#07131e] text-xs font-display font-bold uppercase tracking-wider hover:bg-[#a6ffd6] cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Jouer
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditLevel(lvl)}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#19224a] border border-[#3d4c8a] text-[#dce7ff] text-xs font-display font-semibold uppercase tracking-wider hover:border-[#8affc8] hover:text-[#8affc8] cursor-pointer whitespace-nowrap"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Remixer
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Saved Custom Levels */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-mono-tabular uppercase tracking-widest text-[#57d2ff]">
                Niveaux Personnalisés ({customLevels.length})
              </h3>
              <div className="flex items-center gap-2">
                {customLevels.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onPlayLevel(customLevels[0], true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#192940] border border-[#57d2ff] text-[#57d2ff] text-xs font-display font-bold uppercase tracking-wider hover:bg-[#223857] cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Jouer Suite Perso
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCreateNewLevel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#19224a] border border-[#4b59a5] text-white text-xs font-display font-semibold uppercase tracking-wider hover:border-[#8affc8] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nouveau Niveau
                </button>
              </div>
            </div>

            {customLevels.length === 0 ? (
              <div className="p-6 rounded-lg bg-[#0b1024] border border-dashed border-[#303c70] text-center">
                <p className="text-sm text-[#9bb0dc] mb-3">
                  Aucun niveau personnalisé sauvegardé. Créez-en un dans l’Éditeur ou remixez un secteur existant.
                </p>
                <button
                  type="button"
                  onClick={onCreateNewLevel}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#8affc8] text-[#07131e] text-xs font-display font-bold uppercase tracking-wider hover:bg-[#a6ffd6] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Ouvrir l’Éditeur
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {customLevels.map((lvl) => {
                  const theme = ZONES[lvl.zone];
                  return (
                    <div
                      key={lvl.id}
                      className="p-4 rounded-lg bg-[#121936] border border-[#2d386b] hover:border-[#4b59a5] hover:-translate-y-0.5 transition-all duration-150 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs font-mono-tabular text-[#95a7d4] mb-1">
                          <span style={{ color: theme.accent }}>{theme.name}</span>
                          <span>{lvl.cols}×{lvl.rows}</span>
                        </div>
                        <div className="font-display text-base font-bold text-white">{lvl.name}</div>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-[#232d59]">
                        <button
                          type="button"
                          onClick={() => onPlayLevel(lvl)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#8affc8] text-[#07131e] text-xs font-display font-bold uppercase tracking-wider hover:bg-[#a6ffd6] cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Jouer
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditLevel(lvl)}
                          className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#19224a] border border-[#3d4c8a] text-white text-xs font-display font-semibold uppercase tracking-wider hover:border-[#8affc8] cursor-pointer"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          Éditer
                        </button>
                        <button
                          type="button"
                          aria-label={`Supprimer ${lvl.name}`}
                          onClick={() => onDeleteCustomLevel(lvl.id)}
                          className="p-2 rounded-md bg-[#261425] border border-[#5c2640] text-[#ff709b] hover:border-[#ff3e7f] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
