import React from 'react';
import {
  Pause,
  Play,
  Save,
  Volume2,
  VolumeX,
  HelpCircle,
  Wifi,
  WifiOff,
  Trophy,
  Bell,
} from 'lucide-react';
import type { GameSpeed, GameState } from '../../shared/types.ts';
import {
  formatCompact,
  formatGameDate,
  getCountryDisplay,
  getPoliticalPowerStats,
} from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';
import type { ActivePanelId } from './SideMenus.tsx';
import {
  IconCoins,
  IconFactoryBadge,
  IconManpowerBadge,
  IconDiplomacyTemple,
  IconUraniumAtom,
  IconCrown,
  IconPoliticalPower,
} from './GameIcons.tsx';

interface TopBarProps {
  state: GameState;
  playerCountryId: string | null;
  isHost: boolean;
  connected: boolean;
  muted: boolean;
  unreadNotifications?: number;
  notificationsOpen?: boolean;
  onToggleNotifications?: () => void;
  onOpenPanel: (panel: ActivePanelId) => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: GameSpeed) => void;
  onSaveGame: () => void;
  onToggleMute: () => void;
  onOpenTutorial: () => void;
  onOpenLeaderboard: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  state,
  playerCountryId,
  isHost,
  connected,
  muted,
  unreadNotifications = 0,
  notificationsOpen = false,
  onToggleNotifications,
  onOpenPanel,
  onTogglePause,
  onSetSpeed,
  onSaveGame,
  onToggleMute,
  onOpenTutorial,
  onOpenLeaderboard,
}) => {
  const country = playerCountryId ? state.countries[playerCountryId] : null;
  const countryDisplay = playerCountryId ? getCountryDisplay(state, playerCountryId) : null;
  const canControlClock = state.mode === 'singleplayer' || isHost;
  const netIncome = country?.economy.netIncome ?? 0;
  const hasEconomicAlert = Boolean(country?.macro?.bankrupt || (country?.activeCrises?.length ?? 0) > 0);
  const ppStats = playerCountryId ? getPoliticalPowerStats(state, playerCountryId) : null;

  return (
    <header className="fixed top-2.5 left-3 right-3 z-30 pointer-events-none flex items-center justify-between gap-2">
      {/* Left System Controls */}
      <div className="pointer-events-auto cmd-bar h-9 rounded-[2px] flex items-center divide-x divide-white/10 shrink-0">
        {state.mode === 'multiplayer' && (
          <div
            className={`px-2.5 h-full flex items-center ${
              connected ? 'text-emerald-400' : 'text-rose-400'
            }`}
            title={connected ? 'Çok Oyunculu Bağlı' : 'Yeniden Bağlanıyor...'}
          >
            {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          </div>
        )}

        <button
          onClick={onSaveGame}
          title="Oyunu Kaydet"
          className="px-3 h-full flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.05] hover:text-[#e8c468] transition-colors"
        >
          <Save className="w-3.5 h-3.5 text-[#c59b43]" />
          <span className="hidden xl:inline">Kaydet</span>
        </button>

        <button
          onClick={onToggleMute}
          title={muted ? 'Sesi Aç' : 'Sesi Kapat'}
          className="w-9 h-full flex items-center justify-center text-slate-300 hover:bg-white/[0.05] hover:text-white transition-colors"
        >
          {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>

        <button
          onClick={onOpenTutorial}
          title="Oyun Rehberi"
          className="w-9 h-full flex items-center justify-center text-slate-300 hover:bg-white/[0.05] hover:text-[#e8c468] transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Unified Center Resource, Nation & Date Command Ledger */}
      <div className="pointer-events-auto cmd-bar h-9 rounded-[2px] flex items-center divide-x divide-white/10 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => playerCountryId && onOpenPanel('government')}
          title="Hükümet, Politikalar ve Ülke Dönüşümleri"
          className="px-3 h-full flex items-center gap-2.5 shrink-0 bg-white/[0.02] hover:bg-white/[0.06] transition-colors"
        >
          {playerCountryId && (
            <CountryFlag countryId={playerCountryId} state={state} className="w-6.5 h-4" />
          )}
          <span className="font-display text-sm font-bold tracking-wider uppercase text-slate-100 whitespace-nowrap">
            {countryDisplay?.name || 'Gözlemci'}
          </span>
        </button>

        {country && (
          <>
            <button
              type="button"
              onClick={() => onOpenPanel('economy')}
              className={`relative px-3 h-full flex items-center gap-1.5 shrink-0 hover:bg-white/[0.06] transition-colors ${
                hasEconomicAlert ? 'bg-rose-950/35' : ''
              }`}
              title={`Hazine: ${Math.round(country.money)} · Günlük Net: ${netIncome >= 0 ? '+' : ''}${Math.round(netIncome)} (Ekonomi Panelini Aç)`}
            >
              <IconCoins className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono-num text-xs font-semibold text-amber-200">
                {formatCompact(country.money)}
              </span>
              <span
                className={`font-mono-num text-[10px] ${
                  netIncome >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {netIncome >= 0 ? `+${formatCompact(netIncome)}` : formatCompact(netIncome)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPanel('production')}
              className="px-2.5 h-full flex items-center gap-1.5 shrink-0 hover:bg-white/[0.06] transition-colors"
              title={`Toplam Fabrika: ${country.totalFactories} · Verimlilik: %${Math.round(country.economy.factoryEfficiency)} (Üretim Panelini Aç)`}
            >
              <IconFactoryBadge className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono-num text-xs font-semibold text-slate-100">
                {country.totalFactories}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPanel('army')}
              className="px-2.5 h-full flex items-center gap-1.5 shrink-0 hover:bg-white/[0.06] transition-colors"
              title={`İnsan Gücü: ${formatCompact(country.manpower)} / ${formatCompact(country.maxManpower)} (Ordu Panelini Aç)`}
            >
              <IconManpowerBadge className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono-num text-xs font-semibold text-slate-100">
                {formatCompact(country.manpower)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPanel('diplomacy')}
              className="px-2.5 h-full flex items-center gap-1.5 shrink-0 hover:bg-white/[0.06] transition-colors"
              title={`Diplomasi Puanı: ${Math.floor(country.diplomacyPoints)}/${country.maxDiplomacyPoints || 200} · Kapasite: ${country.diplomaticCapacityUsed}/${country.diplomaticCapacityMax} (Diplomasi Panelini Aç)`}
            >
              <IconDiplomacyTemple className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono-num text-xs font-semibold text-slate-100">
                {Math.floor(country.diplomacyPoints)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenPanel('government')}
              className="px-2.5 h-full flex items-center gap-1.5 shrink-0 hover:bg-white/[0.06] transition-colors"
              title={`Siyasi Güç: ${Math.floor(ppStats?.current ?? 60)}/${ppStats?.max ?? 200} · Günlük +${ppStats?.daily ?? 1.5} (Haftalık +${ppStats?.weekly ?? 10.5}) (Hükümet Panelini Aç)`}
            >
              <IconPoliticalPower className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono-num text-xs font-semibold text-[#f0d18a]">
                {Math.floor(ppStats?.current ?? 60)}
              </span>
            </button>

            {(country.uranium > 0 || country.nukes > 0) && (
              <button
                type="button"
                onClick={() => onOpenPanel('research')}
                className="px-2.5 h-full flex items-center gap-1.5 shrink-0 hover:bg-white/[0.06] transition-colors"
                title={`Uranyum: ${Math.floor(country.uranium)} · Nükleer Bomba: ${country.nukes}`}
              >
                <IconUraniumAtom className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono-num text-xs font-semibold text-lime-300">
                  {Math.floor(country.uranium)}
                  {country.nukes > 0 ? ` · ☢${country.nukes}` : ''}
                </span>
              </button>
            )}
          </>
        )}

        {/* Game Clock & Speed Controls */}
        <div className="pl-3 pr-2 h-full flex items-center gap-2 shrink-0">
          <div className="flex flex-col leading-none min-w-[88px]">
            <span className="font-display text-sm font-bold tracking-wide text-slate-100 whitespace-nowrap">
              {formatGameDate(state.day, state.scenarioId)}
            </span>
            <div className="mt-1 h-[2px] w-full bg-white/10 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  state.paused ? 'bg-[#c59b43]' : 'bg-emerald-400/90'
                }`}
                style={{
                  width: state.paused ? '35%' : `${((state.day % 30) / 30) * 100}%`,
                }}
              />
            </div>
          </div>

          <button
            onClick={onTogglePause}
            disabled={!canControlClock}
            title={canControlClock ? 'Duraklat / Devam Et (Space)' : 'Sadece oda sahibi hızı yönetebilir'}
            className={`w-6 h-6 rounded-[2px] border flex items-center justify-center transition-colors ${
              state.paused
                ? 'bg-[#c59b43] border-[#e8c468] text-slate-950'
                : 'bg-white/[0.04] border-white/15 text-slate-200 hover:border-[#c59b43]/50'
            } disabled:opacity-40`}
          >
            {state.paused ? <Play className="w-3 h-3 fill-current" /> : <Pause className="w-3 h-3 fill-current" />}
          </button>

          <div className="flex items-center gap-0.5">
            {([1, 2, 4] as GameSpeed[]).map((spd) => (
              <button
                key={spd}
                onClick={() => onSetSpeed(spd)}
                disabled={!canControlClock}
                className={`px-1.5 py-0.5 text-[11px] font-mono-num font-semibold rounded-[2px] transition-colors ${
                  state.speed === spd
                    ? 'bg-[#c59b43] text-slate-950'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
                } disabled:opacity-40`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Top Right Notifications & Victory Standings */}
      <div className="pointer-events-auto cmd-bar h-9 rounded-[2px] flex items-center divide-x divide-white/10 shrink-0">
        {onToggleNotifications && (
          <button
            type="button"
            onClick={onToggleNotifications}
            title="Bildirim Geçmişi"
            className={`relative w-9 h-full flex items-center justify-center transition-colors ${
              notificationsOpen
                ? 'bg-[#2a2112] text-[#f0d18a]'
                : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            {unreadNotifications > 0 && (
              <span className="absolute top-1 right-1 min-w-[13px] h-[13px] px-0.5 rounded-[2px] bg-[#c59b43] text-slate-950 font-mono-num text-[9px] font-bold flex items-center justify-center">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>
        )}
        <button
          onClick={onOpenLeaderboard}
          title="Zafer İlerlemesi ve Sıralama"
          className="w-9 h-full flex items-center justify-center hover:bg-white/[0.05] transition-colors"
        >
          <IconCrown className="w-4 h-4" />
          <span className="sr-only">
            <Trophy />
          </span>
        </button>
      </div>
    </header>
  );
};
