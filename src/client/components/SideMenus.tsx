import React, { useState } from 'react';
import {
  Trophy,
  Globe,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  LogOut,
  HelpCircle,
  Eye,
  TrendingUp,
  Award,
} from 'lucide-react';
import type { MapMode } from '../../shared/types.ts';
import {
  IconHandshake,
  IconDiplomacyTemple,
  IconResearchFlask,
  IconGear,
  IconArmyHelmet,
  IconNavyAnchor,
  IconAirWing,
  IconBattlesTarget,
} from './GameIcons.tsx';

export type ActivePanelId =
  | 'army'
  | 'research'
  | 'government'
  | 'economy'
  | 'diplomacy'
  | 'production'
  | 'air'
  | 'navy'
  | 'intel'
  | 'battles'
  | 'leaderboard'
  | 'objectives'
  | null;

interface SideMenusProps {
  activePanel: ActivePanelId;
  onSelectPanel: (panel: ActivePanelId) => void;
  mapMode: MapMode;
  onChangeMapMode: (mode: MapMode) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetCam: () => void;
  onOpenTutorial: () => void;
  onExitGame: () => void;
  activeBattleCount: number;
  hasAvailableResearch: boolean;
}

const RIGHT_STRATEGY_ITEMS: {
  id: Exclude<ActivePanelId, 'battles' | 'leaderboard' | 'objectives' | 'intel' | null>;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'diplomacy', label: 'Diplomasi', Icon: IconHandshake },
  { id: 'economy', label: 'Ekonomi & Maliye', Icon: TrendingUp },
  { id: 'government', label: 'Hükümet & Dönüşümler', Icon: IconDiplomacyTemple },
  { id: 'research', label: 'Araştırma', Icon: IconResearchFlask },
  { id: 'production', label: 'Üretim', Icon: IconGear },
  { id: 'army', label: 'Ordu', Icon: IconArmyHelmet },
  { id: 'navy', label: 'Deniz Kuvvetleri', Icon: IconNavyAnchor },
  { id: 'air', label: 'Hava Kuvvetleri', Icon: IconAirWing },
];

const MAP_MODES: { id: MapMode; label: string }[] = [
  { id: 'political', label: 'Siyasi' },
  { id: 'military', label: 'Askerî' },
  { id: 'economic', label: 'Ekonomi' },
  { id: 'transport', label: 'Ulaşım' },
  { id: 'diplomacy', label: 'Diplomasi' },
  { id: 'supply', label: 'İkmal' },
  { id: 'terrain', label: 'Arazi' },
];

export const SideMenus: React.FC<SideMenusProps> = ({
  activePanel,
  onSelectPanel,
  mapMode,
  onChangeMapMode,
  onZoomIn,
  onZoomOut,
  onResetCam,
  onOpenTutorial,
  onExitGame,
  activeBattleCount,
  hasAvailableResearch,
}) => {
  const [mapLayerOpen, setMapLayerOpen] = useState(false);
  const currentMapLabel = MAP_MODES.find((m) => m.id === mapMode)?.label || 'Siyasi';

  return (
    <>
      {/* Right Primary Strategy Command Dock + Map Layer Selector */}
      <aside className="fixed right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2">
        <div className="relative cmd-bar rounded-[2px]">
          <button
            type="button"
            onClick={() => setMapLayerOpen((v) => !v)}
            title={`Harita Katmanı: ${currentMapLabel}`}
            className={`w-10 h-10.5 flex flex-col items-center justify-center transition-colors duration-150 ${
              mapLayerOpen ? 'bg-[#2a2112] text-[#f0d18a]' : 'text-sky-300 hover:bg-white/[0.06]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="text-[9px] font-medium text-slate-200 leading-none mt-1 truncate max-w-[36px]">
              {currentMapLabel}
            </span>
          </button>

          {mapLayerOpen && (
            <div className="absolute right-11.5 top-0 cmd-panel rounded-[2px] py-1 flex flex-col divide-y divide-white/[0.06] min-w-[126px] z-30">
              <div className="text-[10px] font-mono-num text-slate-400 px-2.5 py-1">
                Harita Katmanı
              </div>
              {MAP_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onChangeMapMode(m.id);
                    setMapLayerOpen(false);
                  }}
                  className={`px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors whitespace-nowrap ${
                    mapMode === m.id
                      ? 'bg-[#2a2112] text-[#f0d18a]'
                      : 'text-slate-300 hover:bg-white/[0.05]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="cmd-bar rounded-[2px] flex flex-col divide-y divide-white/10">
          {RIGHT_STRATEGY_ITEMS.map(({ id, label, Icon }) => {
            const active = activePanel === id;
            return (
              <button
                key={id}
                onClick={() => onSelectPanel(active ? null : id)}
                title={label}
                className={`group relative w-10 h-9.5 flex items-center justify-center transition-colors duration-150 ${
                  active
                    ? 'bg-[#2a2112] text-[#f0d18a]'
                    : id === 'research' && hasAvailableResearch
                    ? 'text-amber-200 hover:bg-white/[0.06]'
                    : 'text-slate-200 hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-4.5 h-4.5 transition-transform duration-150 group-hover:scale-105" />
                {id === 'research' && hasAvailableResearch && (
                  <span className="absolute right-0 top-1 bottom-1 w-[2px] bg-[#c59b43]" />
                )}
                <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute right-12 px-2.5 py-1 rounded-[2px] cmd-bar text-[11px] font-medium text-slate-100 whitespace-nowrap">
                  {label}
                </span>
              </button>
            );
          })}

          <button
            onClick={() => onSelectPanel(activePanel === 'intel' ? null : 'intel')}
            title="Askerî İstihbarat"
            className={`group relative w-10 h-9.5 flex items-center justify-center transition-colors duration-150 ${
              activePanel === 'intel'
                ? 'bg-[#2a2112] text-[#f0d18a]'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <Eye className="w-4.5 h-4.5 text-[#c59b43] transition-transform duration-150 group-hover:scale-105" />
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute right-12 px-2.5 py-1 rounded-[2px] cmd-bar text-[11px] font-medium text-slate-100 whitespace-nowrap">
              İstihbarat
            </span>
          </button>
        </div>
      </aside>

      {/* Left Operations & Battles Dock */}
      <aside className="fixed left-3 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-2">
        <div className="cmd-bar rounded-[2px] flex flex-col divide-y divide-white/10">
          <button
            onClick={() => onSelectPanel(activePanel === 'battles' ? null : 'battles')}
            title="Aktif Muharebeler ve Savaş Geçmişi"
            className={`group relative w-10 h-9.5 flex items-center justify-center transition-colors duration-150 ${
              activePanel === 'battles'
                ? 'bg-[#2a2112] text-[#f0d18a]'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <IconBattlesTarget className="w-4.5 h-4.5" />
            {activeBattleCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-[2px] bg-[#7f232c] text-white font-mono-num text-[10px] font-bold flex items-center justify-center border border-[#080c13]">
                {activeBattleCount}
              </span>
            )}
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-12 px-2.5 py-1 rounded-[2px] cmd-bar text-[11px] font-medium text-slate-100 whitespace-nowrap">
              Muharebeler ({activeBattleCount})
            </span>
          </button>

          <button
            onClick={() => onSelectPanel(activePanel === 'leaderboard' ? null : 'leaderboard')}
            title="Zafer İlerlemesi ve Sıralama"
            className={`group relative w-10 h-9.5 flex items-center justify-center transition-colors duration-150 ${
              activePanel === 'leaderboard'
                ? 'bg-[#2a2112] text-[#f0d18a]'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <Trophy className="w-4 h-4 text-[#c59b43]" />
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-12 px-2.5 py-1 rounded-[2px] cmd-bar text-[11px] font-medium text-slate-100 whitespace-nowrap">
              Zafer Sıralaması
            </span>
          </button>

          <button
            onClick={() => onSelectPanel(activePanel === 'objectives' ? null : 'objectives')}
            title="Senaryo Görevleri ve Başarımlar"
            className={`group relative w-10 h-9.5 flex items-center justify-center transition-colors duration-150 ${
              activePanel === 'objectives'
                ? 'bg-[#2a2112] text-[#f0d18a]'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <Award className="w-4 h-4 text-[#e2bd6b]" />
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-12 px-2.5 py-1 rounded-[2px] cmd-bar text-[11px] font-medium text-slate-100 whitespace-nowrap">
              Görevler ve Başarımlar
            </span>
          </button>
        </div>

        {/* Camera Zoom & Utility Strip */}
        <div className="cmd-bar rounded-[2px] flex flex-col divide-y divide-white/10">
          <button
            onClick={onZoomIn}
            title="Yakınlaştır"
            className="w-10 h-8 flex items-center justify-center text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onZoomOut}
            title="Uzaklaştır"
            className="w-10 h-8 flex items-center justify-center text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onResetCam}
            title="Haritayı Ortala"
            className="w-10 h-8 flex items-center justify-center text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onOpenTutorial}
            title="Öğretici / Yardım"
            className="w-10 h-8 flex items-center justify-center text-[#c59b43] hover:bg-white/[0.06] transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onExitGame}
            title="Ana Menüye Dön"
            className="w-10 h-8 flex items-center justify-center text-rose-400 hover:bg-[#7f232c]/60 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </aside>
    </>
  );
};
