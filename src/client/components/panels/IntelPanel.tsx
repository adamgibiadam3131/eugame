import React, { useState } from 'react';
import { Eye, Radio, Search, ShieldAlert } from 'lucide-react';
import type { ClientAction, GameState, MapDataStatic } from '../../../shared/types.ts';
import { COUNTRIES, COUNTRY_LIST } from '../../../shared/data/countries.ts';
import { IDEOLOGY_DETAILS } from '../../../shared/data/focusTree.ts';
import { formatCompact, getArmyTotal, getCountryDisplay, getRelation } from '../../../shared/utils/gameHelpers.ts';
import { CountryFlag } from '../CountryFlag.tsx';
import { PanelShell } from './PanelShell.tsx';

interface IntelPanelProps {
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string;
  onAction: (action: ClientAction) => void;
  onClose: () => void;
}

export const IntelPanel: React.FC<IntelPanelProps> = ({
  state,
  playerCountryId,
  onAction,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(() => {
    const first = COUNTRY_LIST.find((c) => c.id !== playerCountryId && !state.countries[c.id]?.eliminated);
    return first?.id || 'GER';
  });

  const myCountry = state.countries[playerCountryId];
  const targetState = state.countries[selectedId];
  const targetStatic = COUNTRIES[selectedId];
  const targetDisplay = getCountryDisplay(state, selectedId);
  if (!myCountry) return null;

  const list = COUNTRY_LIST.filter((c) => {
    if (c.id === playerCountryId) return false;
    const cs = state.countries[c.id];
    if (!cs || cs.eliminated) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      getCountryDisplay(state, c.id).name.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q)
    );
  });

  const report = myCountry.intelReports?.[selectedId];
  const isRevealed = Boolean(report && report.revealedUntilDay >= state.day);
  const daysLeft = isRevealed && report ? Math.max(0, report.revealedUntilDay - state.day) : 0;

  const targetArmies = Object.values(state.armies).filter(
    (a) => a.countryId === selectedId && getArmyTotal(a.units) > 0
  );
  const totalStrength = targetArmies.reduce((s, a) => s + getArmyTotal(a.units), 0);
  const targetProvs = Object.values(state.provinces).filter((p) => p.controllerId === selectedId).length;
  const rel = targetState ? getRelation(state.relations, playerCountryId, selectedId) : null;

  const canLaunchIntel = myCountry.diplomacyPoints >= 12 && myCountry.money >= 4000;

  return (
    <PanelShell
      title="Askerî İstihbarat ve Keşif Dairesi"
      helpText="Sınır komşunuz olmayan ülkelerin orduları haritada savaş sisi altında gizlenir. İstihbarat operasyonu düzenleyerek 45 oyun günü boyunca hedef ülkenin tüm birlik hareketlerini, hazinesini ve araştırmalarını açığa çıkarabilirsiniz."
      onClose={onClose}
      widthClass="max-w-[980px]"
    >
      <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px]">
        {/* Left Target Index */}
        <div className="md:col-span-5 flex flex-col">
          <div className="p-2.5 border-b border-white/10 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-5 top-5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Hedef ülke ara..."
              className="w-full pl-8 pr-3 py-1.5 rounded-[2px] bg-[#0d1420] border border-white/12 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#c59b43]/75"
            />
          </div>

          <div className="divide-y divide-white/[0.06] max-h-[54vh] overflow-y-auto">
            {list.map((c) => {
              const rep = myCountry.intelReports?.[c.id];
              const activeIntel = Boolean(rep && rep.revealedUntilDay >= state.day);
              const isSelected = c.id === selectedId;
              const disp = getCountryDisplay(state, c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#21190c]/85 text-white border-l-2 border-l-[#c59b43]'
                      : 'text-slate-200 hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CountryFlag countryId={c.id} state={state} className="w-6 h-4" />
                    <span className="text-xs font-semibold truncate">{disp.name}</span>
                  </div>
                  <span
                    className={`text-[10px] font-mono-num font-bold ${
                      activeIntel ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {activeIntel ? `${rep!.revealedUntilDay - state.day}g Açık` : 'Gizli'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Intelligence Dossier */}
        {targetState && targetStatic && rel && (
          <div className="md:col-span-7 p-4 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <CountryFlag countryId={targetStatic.id} state={state} className="w-12 h-8" />
                  <div className="min-w-0">
                    <h3 className="font-display text-2xl font-bold text-white leading-none truncate">
                      {targetDisplay.name}
                    </h3>
                    <div className="text-xs text-slate-400 mt-1">
                      {targetStatic.leader} · {IDEOLOGY_DETAILS[targetState.ideology].name}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-xs font-bold flex items-center justify-end gap-1 ${isRevealed ? 'text-emerald-400' : 'text-[#e2bd6b]'}`}>
                    {isRevealed ? <Eye className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                    {isRevealed ? 'Ağ Aktif' : 'Savaş Sisi'}
                  </div>
                  <div className="font-mono-num text-[11px] text-slate-400">
                    {isRevealed ? `${daysLeft} gün geçerli` : 'Veriler kısıtlı'}
                  </div>
                </div>
              </div>

              {isRevealed ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 border border-white/10 bg-[#0b1019] rounded-[2px] text-xs">
                    <div className="px-3 py-2">
                      <div className="text-slate-400 text-[10px] uppercase">Toplam Ordu</div>
                      <div className="font-mono-num font-bold text-emerald-300 mt-0.5">
                        {totalStrength}K ({targetArmies.length})
                      </div>
                    </div>
                    <div className="px-3 py-2">
                      <div className="text-slate-400 text-[10px] uppercase">Sanayi / Bölge</div>
                      <div className="font-mono-num font-bold text-slate-100 mt-0.5">
                        {targetState.totalFactories} Fab · {targetProvs} B.
                      </div>
                    </div>
                    <div className="px-3 py-2">
                      <div className="text-slate-400 text-[10px] uppercase">Hazine / Güç</div>
                      <div className="font-mono-num font-bold text-[#e2bd6b] mt-0.5">
                        {formatCompact(targetState.money)} · {formatCompact(targetState.manpower)}
                      </div>
                    </div>
                    <div className="px-3 py-2">
                      <div className="text-slate-400 text-[10px] uppercase">Teknoloji / Nükleer</div>
                      <div className="font-mono-num font-bold text-lime-300 mt-0.5">
                        {targetState.researchedTechs.length} Tek · {targetState.nukes} ☢
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                      Tespit Edilen Birlikler
                    </div>
                    <div className="max-h-36 overflow-y-auto divide-y divide-white/[0.06] border border-white/10 rounded-[2px] text-xs">
                      {targetArmies.length === 0 ? (
                        <div className="px-3 py-2 text-slate-500">Aktif kara birliği bulunamadı.</div>
                      ) : (
                        targetArmies.map((a) => (
                          <div
                            key={a.id}
                            className="flex items-center justify-between px-3 py-1.5"
                          >
                            <span className="text-slate-200 font-medium">{a.name}</span>
                            <span className="font-mono-num font-bold text-[#e2bd6b]">
                              {getArmyTotal(a.units)}K · Moral %{Math.round(a.morale)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-6 border border-dashed border-white/10 rounded-[2px] text-center space-y-2">
                  <Radio className="w-7 h-7 text-[#c59b43] mx-auto" />
                  <div className="text-sm font-bold text-slate-100">
                    Sinyal İstihbaratı Kurulmadı
                  </div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                    Bu ülkenin iç bölgelerindeki orduları haritada görebilmek, hazinesini ve teknoloji seviyesini izlemek için istihbarat operasyonu başlatın.
                  </p>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
              <div className="text-xs text-slate-400 font-mono-num">
                Mevcut: {Math.floor(myCountry.diplomacyPoints)} DP · {formatCompact(myCountry.money)} Para
              </div>
              <button
                type="button"
                disabled={!canLaunchIntel}
                onClick={() => onAction({ type: 'GATHER_INTEL', targetCountryId: selectedId })}
                className="px-4 py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac52] disabled:bg-white/[0.04] disabled:text-slate-500 text-[#080c13] text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Eye className="w-4 h-4" />
                {isRevealed ? 'Ağı Yenile (+45 Gün)' : 'İstihbarat Başlat (12 DP · 4K)'}
              </button>
            </div>
          </div>
        )}
      </div>
    </PanelShell>
  );
};
