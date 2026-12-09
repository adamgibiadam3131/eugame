import React from 'react';
import { Trophy, RotateCcw } from 'lucide-react';
import type { ScenarioId, VictorySummary } from '../../shared/types.ts';
import { formatCompact, formatGameDate } from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface VictoryModalProps {
  victory: VictorySummary;
  scenarioId?: ScenarioId;
  onReturnToMenu: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({ victory, scenarioId, onReturnToMenu }) => {
  return (
    <div className="fixed inset-0 z-50 bg-[#05080f]/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="animate-panel-in w-full max-w-[680px] cmd-panel rounded-[2px] overflow-hidden">
        <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-[#c59b43] to-transparent" />
        <div className="px-6 py-5 bg-[#090d14]/95 border-b border-white/10 text-center">
          <Trophy className="w-9 h-9 text-[#c59b43] mx-auto mb-2" />
          <h2 className="font-display text-3xl font-bold tracking-wider text-white">
            {victory.winnerType === 'coalition' ? 'MÜTTEFİK KOALİSYON ZAFERİ' : 'MUTLAK ZAFER'}
          </h2>
          <p className="text-sm text-[#e8c468] mt-1">
            {victory.winnerNames.join(' & ')} — Kara Bölgelerinin %{victory.controlPercent}’ini
            Kontrol Etti
          </p>
          <p className="text-xs text-slate-400 mt-1 font-mono-num">
            {formatGameDate(victory.day, scenarioId)} · Gün {victory.day} · Eşik %{victory.thresholdPercent}
          </p>
        </div>

        <div className="p-5 space-y-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 border-b border-white/10 pb-1.5">
            Savaş İstatistikleri ve Sıralama
          </div>
          <div className="divide-y divide-white/[0.07] max-h-64 overflow-y-auto">
            {victory.rankings.map((r, i) => (
              <div
                key={r.countryId}
                className="py-2.5 flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-num w-5 text-slate-500 font-bold">#{i + 1}</span>
                  <CountryFlag countryId={r.countryId} className="w-6 h-4" />
                  <span className="font-semibold text-white">
                    {r.name} {r.isHuman && <span className="text-[#c59b43]">· Oyuncu</span>}
                  </span>
                </div>
                <div className="font-mono-num text-right text-slate-300">
                  <span className="text-[#e8c468] font-bold">%{r.controlPercent}</span> ·{' '}
                  <span className="text-emerald-400">+{r.provinces} Bölge</span> ·{' '}
                  <span className="text-rose-400">
                    Kayıp: {formatCompact(r.casualtiesTaken * 1000)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={onReturnToMenu}
            className="w-full py-2.5 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[#080c13] font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Ana Menüye Dön ve Yeni Sefer Başlat
          </button>
        </div>
      </div>
    </div>
  );
};
