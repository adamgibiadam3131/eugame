import React from 'react';
import { X, Award, CheckCircle2, Swords } from 'lucide-react';
import type { BattleHistoryEntry, GameState, LandUnitType } from '../../shared/types.ts';
import { LAND_UNITS } from '../../shared/data/units.ts';
import { formatGameDate, getCountryDisplay } from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface BattleReportModalProps {
  entry: BattleHistoryEntry;
  state: GameState;
  onClose: () => void;
}

const UNIT_ORDER: LandUnitType[] = [
  'infantry',
  'tank',
  'antitank',
  'artillery',
  'motorized',
  'antiair',
];

export const BattleReportModal: React.FC<BattleReportModalProps> = ({
  entry,
  state,
  onClose,
}) => {
  const atkDisp = getCountryDisplay(state, entry.attackerCountryId);
  const defDisp = getCountryDisplay(state, entry.defenderCountryId);
  const winDisp = getCountryDisplay(state, entry.winnerCountryId);
  const attackerWon = entry.winnerCountryId === entry.attackerCountryId;
  const reasons = entry.reasons && entry.reasons.length > 0
    ? entry.reasons
    : ['Bölgedeki sayısal ve lojistik üstünlük muharebe sonucunu belirledi.'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/55 backdrop-blur-[1px]">
      <div className="animate-panel-in w-full max-w-[600px] cmd-panel rounded-[2px] overflow-hidden text-slate-100">
        <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/85 via-white/30 to-[#c59b43]/85" />

        {/* Header */}
        <div className="px-5 py-3 bg-[#090d14]/95 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Swords className="w-4 h-4 text-[#c59b43] shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-lg font-bold text-white leading-none uppercase tracking-wider truncate">
                {entry.provinceName} Muharebe Raporu
              </h3>
              <div className="text-[11px] text-slate-400 font-mono-num mt-1">
                {formatGameDate(entry.day, state.scenarioId)} · Süre: {entry.durationDays ?? 1} gün
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-[2px] border border-white/12 hover:bg-[#7f232c] hover:border-rose-400/50 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Winner Banner */}
          <div className="px-4 py-2.5 rounded-[2px] bg-[#161209] border border-[#c59b43]/40 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Award className="w-4 h-4 text-[#e8c468] shrink-0" />
              <CountryFlag countryId={entry.winnerCountryId} state={state} className="w-7 h-4.5" />
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Muharebe Galibi
                </div>
                <div className="text-sm font-bold text-[#f5dfa0]">{winDisp.name}</div>
              </div>
            </div>
            <div className="text-right font-mono-num text-[11px] text-slate-300">
              {attackerWon ? 'Taarruz Başarılı' : 'Savunma Hattı Tutuldu'}
            </div>
          </div>

          {/* Side Casualties Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-white/10 gap-4 sm:gap-0 border-y border-white/10 py-3">
            {[
              {
                cid: entry.attackerCountryId,
                name: atkDisp.name,
                role: 'Taarruz',
                initial: entry.attackerInitial,
                totalLoss: entry.attackerLosses,
                byUnit: entry.attackerCasualtiesByUnit,
                pad: 'sm:pr-4',
                won: attackerWon,
              },
              {
                cid: entry.defenderCountryId,
                name: defDisp.name,
                role: 'Savunma',
                initial: entry.defenderInitial,
                totalLoss: entry.defenderLosses,
                byUnit: entry.defenderCasualtiesByUnit,
                pad: 'sm:pl-4',
                won: !attackerWon,
              },
            ].map((side) => (
              <div key={side.cid} className={`${side.pad} space-y-2`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CountryFlag countryId={side.cid} state={state} className="w-6 h-4 shrink-0" />
                    <span className="font-bold text-white truncate">
                      {side.name}{' '}
                      <span className="text-[10px] font-normal text-slate-400">· {side.role}</span>
                    </span>
                  </div>
                  <span
                    className={`font-mono-num font-bold ${
                      side.won ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    -{side.totalLoss}K
                  </span>
                </div>

                {side.initial !== undefined && (
                  <div className="text-[11px] font-mono-num text-slate-400">
                    Başlangıç Mevcudu: <strong className="text-slate-200">{side.initial}K</strong>
                  </div>
                )}

                {side.byUnit && (
                  <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] font-mono-num pt-1">
                    {UNIT_ORDER.map((ut) => {
                      const loss = side.byUnit?.[ut] || 0;
                      if (loss === 0) return null;
                      return (
                        <div key={ut} className="text-slate-300">
                          {LAND_UNITS[ut].name.replace(' (1K)', '')}:{' '}
                          <span className="text-rose-400">-{loss}K</span>
                        </div>
                      );
                    })}
                    {UNIT_ORDER.every((ut) => (side.byUnit?.[ut] || 0) === 0) && (
                      <div className="col-span-2 text-slate-500">Birim kaybı yok</div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Why Won / Lost Breakdown */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-[#c59b43]">
              Sonucu Belirleyen Etkenler
            </div>
            <div className="space-y-1">
              {reasons.map((r, i) => (
                <div key={i} className="flex items-start gap-2 text-[11px] text-slate-200">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#c59b43] shrink-0 mt-0.5" />
                  <span>{r}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[#080c13] font-bold transition-colors"
            >
              Raporu Kapat
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
