import React from 'react';
import { Swords, Trophy } from 'lucide-react';
import type { BattleHistoryEntry, GameState, MapDataStatic } from '../../../shared/types.ts';
import { getCountryDisplay } from '../../../shared/utils/gameHelpers.ts';
import { CountryFlag } from '../CountryFlag.tsx';
import { PanelShell } from './PanelShell.tsx';

export const BattlesPanel: React.FC<{
  state: GameState;
  mapData: MapDataStatic;
  onSelectBattle: (battleId: string) => void;
  onSelectReport?: (entry: BattleHistoryEntry) => void;
  onClose: () => void;
}> = ({ state, mapData, onSelectBattle, onSelectReport, onClose }) => {
  const activeBattles = Object.values(state.battles);

  return (
    <PanelShell
      title="Aktif Muharebeler ve Savaş Kayıtları"
      helpText="Cephelerde devam eden aktif çatışmaları ve tamamlanan muharebe kayıtlarını buradan takip edebilirsiniz."
      onClose={onClose}
      widthClass="max-w-[780px]"
    >
      <div className="space-y-4">
        <div>
          <div className="text-[11px] uppercase tracking-wider font-bold text-rose-400 mb-2 flex items-center gap-1.5">
            <Swords className="w-3.5 h-3.5" /> Aktif Cepheler ({activeBattles.length})
          </div>
          {activeBattles.length === 0 ? (
            <div className="px-4 py-3 rounded-[2px] bg-[#080c13] border border-white/10 text-xs text-slate-400">
              Şu anda aktif bir kara muharebesi yok.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.07] border border-rose-400/35 bg-[#080c13] rounded-[2px]">
              {activeBattles.map((b) => {
                const provName = mapData.provinces.find((p) => p.id === b.provinceId)?.name || b.provinceId;
                const atkDisp = getCountryDisplay(state, b.attackerCountryId);
                const defDisp = getCountryDisplay(state, b.defenderCountryId);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onSelectBattle(b.id)}
                    className="w-full px-4 py-2.5 hover:bg-white/[0.03] flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CountryFlag countryId={b.attackerCountryId} state={state} className="w-6 h-4" />
                      <span className="text-xs font-bold text-white truncate">
                        {atkDisp.name}{' '}
                        <span className="font-mono-num text-sky-300">({b.attacker.currentStrength}K)</span>
                      </span>
                      <span className="text-rose-400 text-xs font-bold">vs</span>
                      <CountryFlag countryId={b.defenderCountryId} state={state} className="w-6 h-4" />
                      <span className="text-xs font-bold text-white truncate">
                        {defDisp.name}{' '}
                        <span className="font-mono-num text-rose-300">({b.defender.currentStrength}K)</span>
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold text-[#e2bd6b]">{provName}</div>
                      <div className="font-mono-num text-[11px] text-slate-400">
                        İlerleme: %{Math.round(b.progress)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="text-[11px] uppercase tracking-wider font-bold text-slate-300 mb-2">
            Savaş Geçmişi
          </div>
          {state.battleHistory.length === 0 ? (
            <div className="px-4 py-3 rounded-[2px] bg-[#080c13] border border-white/10 text-xs text-slate-400">
              Henüz tamamlanmış muharebe kaydı yok.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] border border-white/12 bg-[#080c13] rounded-[2px] max-h-60 overflow-y-auto">
              {state.battleHistory.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectReport?.(h)}
                  className="w-full px-4 py-2 text-left hover:bg-white/[0.03] transition-colors space-y-0.5"
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <div>
                      <span className="font-semibold text-white">{h.provinceName}</span> ·{' '}
                      <span className="text-emerald-400">
                        Kazanan: {getCountryDisplay(state, h.winnerCountryId).name}
                      </span>
                    </div>
                    <div className="font-mono-num text-slate-400 shrink-0">
                      Kayıp: {h.attackerLosses}K / {h.defenderLosses}K · Gün {h.day}
                    </div>
                  </div>
                  {h.reasons && h.reasons.length > 0 && (
                    <div className="text-[11px] text-slate-400 truncate">
                      {h.reasons[0]}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </PanelShell>
  );
};

export const LeaderboardPanel: React.FC<{
  state: GameState;
  mapData: MapDataStatic;
  onClose: () => void;
}> = ({ state, mapData, onClose }) => {
  const totalLand = mapData.provinces.length;
  const counts: Record<string, number> = {};
  for (const p of Object.values(state.provinces)) {
    counts[p.controllerId] = (counts[p.controllerId] || 0) + 1;
  }

  const rows = Object.values(state.countries)
    .filter((c) => !c.eliminated)
    .map((c) => {
      const provs = counts[c.id] || 0;
      const disp = getCountryDisplay(state, c.id);
      return {
        id: c.id,
        name: disp.name,
        provs,
        pct: +((provs / totalLand) * 100).toFixed(1),
        isHuman: c.isHuman,
        casualtiesInflicted: c.totalCasualtiesInflicted,
      };
    })
    .sort((a, b) => b.provs - a.provs)
    .slice(0, 15);

  return (
    <PanelShell
      title={`Küresel Hâkimiyet Sıralaması (Hedef: %${state.victoryThreshold})`}
      helpText="Haritadaki toplam kara bölgelerinin belirlenen yüzdesini tek başınıza veya resmî müttefiklerinizle birlikte kontrol ettiğinizde zafer kazanırsınız. Deniz bölgeleri hesaba katılmaz."
      onClose={onClose}
      widthClass="max-w-[760px]"
    >
      <div className="divide-y divide-white/[0.07] border border-white/12 bg-[#080c13] rounded-[2px]">
        {rows.map((r, idx) => (
          <div
            key={r.id}
            className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-mono-num w-6 text-slate-500 font-bold">#{idx + 1}</span>
              <CountryFlag countryId={r.id} state={state} className="w-6 h-4" />
              <span className="font-semibold text-white truncate">
                {r.name} {r.isHuman && <span className="text-[#e2bd6b]">· Oyuncu</span>}
              </span>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div className="w-28 h-1 bg-white/[0.06] overflow-hidden hidden sm:block">
                <div
                  className="h-full bg-[#c59b43]"
                  style={{ width: `${Math.min(100, (r.pct / state.victoryThreshold) * 100)}%` }}
                />
              </div>
              <div className="font-mono-num text-right min-w-[90px]">
                <span className="font-bold text-[#e2bd6b]">%{r.pct}</span>{' '}
                <span className="text-slate-400">({r.provs})</span>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 px-4 py-2.5 rounded-[2px] bg-[#161209] border border-[#c59b43]/30 text-xs text-amber-200/90 flex items-center gap-2">
        <Trophy className="w-4 h-4 text-[#c59b43] shrink-0" />
        Resmî müttefik ülkelerin toprak yüzdeleri zafer hesaplamasında toplanır.
      </div>
    </PanelShell>
  );
};
