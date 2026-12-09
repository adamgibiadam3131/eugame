import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowRightLeft,
  Crown,
  FileWarning,
  Flag,
  Gift,
  Handshake,
  HeartHandshake,
  Route,
  Search,
  Shield,
  ShieldCheck,
  Skull,
  Swords,
} from 'lucide-react';
import type { ClientAction, DiplomacyActionType, GameState } from '../../../shared/types.ts';
import { COUNTRIES, COUNTRY_LIST } from '../../../shared/data/countries.ts';
import { IDEOLOGY_DETAILS } from '../../../shared/data/focusTree.ts';
import {
  calculateWarScoreBreakdown,
  evaluateDiplomaticProposal,
  formatCompact,
  getArmyTotal,
  getCountryDisplay,
  getDiplomacyActionCost,
  getRelation,
} from '../../../shared/utils/gameHelpers.ts';
import { CountryFlag } from '../CountryFlag.tsx';
import { PanelShell } from './PanelShell.tsx';

interface DiplomacyPanelProps {
  state: GameState;
  playerCountryId: string;
  onAction: (action: ClientAction) => void;
  onOpenPeaceModal: (targetCountryId: string) => void;
  onClose: () => void;
}

export const DiplomacyPanel: React.FC<DiplomacyPanelProps> = ({
  state,
  playerCountryId,
  onAction,
  onOpenPeaceModal,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [hoveredAction, setHoveredAction] = useState<DiplomacyActionType | null>(null);
  const [confirmSurrenderId, setConfirmSurrenderId] = useState<string | null>(null);

  const availableCountries = useMemo(
    () =>
      COUNTRY_LIST.filter(
        (c) =>
          c.id !== playerCountryId &&
          state.countries[c.id] &&
          !state.countries[c.id].eliminated
      ),
    [playerCountryId, state.countries]
  );

  const [selectedId, setSelectedId] = useState<string>(
    () => availableCountries[0]?.id || 'GER'
  );

  const myCountry = state.countries[playerCountryId];
  const targetState = state.countries[selectedId];
  const targetStatic = COUNTRIES[selectedId];
  const targetDisplay = getCountryDisplay(state, selectedId);

  const list = availableCountries.filter((c) => {
    if (!search.trim()) return true;
    const disp = getCountryDisplay(state, c.id);
    const q = search.toLowerCase();
    return disp.name.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
  });

  const rel = targetState ? getRelation(state.relations, playerCountryId, selectedId) : null;
  const isCountryA = rel ? rel.countryA === playerCountryId : false;
  const iGuaranteedTarget = rel ? (isCountryA ? rel.guaranteedByA : rel.guaranteedByB) : false;
  const iHaveClaim = rel ? (isCountryA ? rel.claimAB : rel.claimBA) : false;
  const hasMilitaryAccess = rel
    ? Boolean(rel.militaryAccessAB || rel.militaryAccessBA)
    : false;
  const truceLeft =
    rel?.truceUntilDay && state.day < rel.truceUntilDay ? rel.truceUntilDay - state.day : 0;

  const warBreakdown = useMemo(() => {
    if (!rel?.atWar) return null;
    return calculateWarScoreBreakdown(state, undefined, playerCountryId, selectedId);
  }, [rel?.atWar, state, playerCountryId, selectedId]);

  const capUsed = myCountry?.diplomaticCapacityUsed ?? 0;
  const capMax = myCountry?.diplomaticCapacityMax ?? 6;
  const capFull = capUsed >= capMax;

  const targetStrength = Object.values(state.armies)
    .filter((a) => a.countryId === selectedId)
    .reduce((s, a) => s + getArmyTotal(a.units), 0);
  const targetProvinces = Object.values(state.provinces).filter(
    (p) => p.controllerId === selectedId
  ).length;

  const targetAllies = availableCountries.filter(
    (c) =>
      c.id !== selectedId && getRelation(state.relations, selectedId, c.id).allied
  );
  const targetEnemies = availableCountries.filter(
    (c) =>
      c.id !== selectedId && getRelation(state.relations, selectedId, c.id).atWar
  );

  const cooldownLeft = (action: DiplomacyActionType) =>
    myCountry?.diplomacyCooldowns?.[`${action}_${selectedId}`] || 0;

  const proposalPreview = useMemo(() => {
    if (!hoveredAction || !targetState || targetState.isHuman) return null;
    if (
      ![
        'form_alliance',
        'defensive_pact',
        'non_aggression',
        'trade_agreement',
        'military_access',
        'ultimatum',
      ].includes(hoveredAction)
    ) {
      return null;
    }
    return evaluateDiplomaticProposal(state, playerCountryId, selectedId, hoveredAction);
  }, [hoveredAction, targetState, state, playerCountryId, selectedId]);

  const warCost = iHaveClaim
    ? Math.round(getDiplomacyActionCost('declare_war') * 0.5)
    : getDiplomacyActionCost('declare_war');

  const activeTreatyList: string[] = [];
  if (rel?.allied) activeTreatyList.push('İttifak');
  if (rel?.defensivePact) activeTreatyList.push('Savunma Paktı');
  if (rel?.nonAggression) activeTreatyList.push('Saldırmazlık');
  if (rel?.tradeAgreement) activeTreatyList.push('Ticaret');
  if (rel?.embargoedByA || rel?.embargoedByB) activeTreatyList.push('Ambargo Aktif');
  if (hasMilitaryAccess) activeTreatyList.push('Askerî Geçiş');
  if (iGuaranteedTarget) activeTreatyList.push('Garantimiz Altında');
  if (iHaveClaim) activeTreatyList.push('Savaş Gerekçesi (-%50 DP)');
  if (truceLeft > 0) activeTreatyList.push(`Ateşkes (${truceLeft}g)`);
  if (rel?.reparationsUntilDay && state.day <= rel.reparationsUntilDay && rel.reparationsPct) {
    activeTreatyList.push(
      `Tazminat %${rel.reparationsPct} (${rel.reparationsPayerId === playerCountryId ? 'Ödüyoruz' : 'Alıyoruz'} · ${rel.reparationsUntilDay - state.day + 1}g)`
    );
  }
  if (rel?.forcedTradeUntilDay && state.day <= rel.forcedTradeUntilDay) {
    activeTreatyList.push(`Zorunlu Ticaret (${rel.forcedTradeUntilDay - state.day + 1}g)`);
  }
  if (
    (rel?.baseRightsAUntilDay && state.day <= rel.baseRightsAUntilDay) ||
    (rel?.baseRightsBUntilDay && state.day <= rel.baseRightsBUntilDay)
  ) {
    activeTreatyList.push('Üs Hakkı');
  }
  const iEmbargoedTarget = rel ? Boolean(isCountryA ? rel.embargoedByA : rel.embargoedByB) : false;
  const anyEmbargoBetween = rel ? Boolean(rel.embargoedByA || rel.embargoedByB) : false;
  const canTransferResources =
    rel &&
    !rel.atWar &&
    !anyEmbargoBetween &&
    (rel.allied || rel.defensivePact || targetState?.vassalOfId === playerCountryId || myCountry?.vassalOfId === selectedId);

  return (
    <PanelShell
      title="Dışişleri ve Diplomasi Şubesi"
      helpText="İttifaklar, savunma paktları, ticaret anlaşmaları, askerî geçiş izinleri, bağımsızlık garantileri, savaş skoru ve barış antlaşmaları buradan yönetilir. Ateşkes süresi dolmadan tekrar savaş açılamaz."
      onClose={onClose}
      widthClass="max-w-[1040px]"
    >
      <div className="space-y-3">
        {/* Top Diplomatic Telemetry Strip */}
        {myCountry && (
          <div className="px-4 py-2 border border-white/12 bg-[#080c13] rounded-[2px] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-5">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-1.5">
                  Diplomasi Puanı
                </span>
                <span className="font-mono-num font-bold text-[#e2bd6b]">
                  {Math.floor(myCountry.diplomacyPoints)} / {myCountry.maxDiplomacyPoints || 200}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-1.5">
                  Diplomatik Kapasite
                </span>
                <span
                  className={`font-mono-num font-bold ${
                    capFull ? 'text-rose-400' : 'text-slate-100'
                  }`}
                >
                  {capUsed} / {capMax}
                </span>
              </div>
            </div>
            <div className="text-[11px] text-slate-400 font-mono-num">
              Aktif Devlet: {availableCountries.length + 1}
            </div>
          </div>
        )}

        {/* Two-Pane Diplomatic Ledger */}
        <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px]">
          {/* Left Country Index */}
          <div className="md:col-span-5 flex flex-col">
            <div className="p-2.5 border-b border-white/10 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-5 top-5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ülke ara..."
                className="w-full pl-8 pr-3 py-1.5 rounded-[2px] bg-[#0d1420] border border-white/12 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#c59b43]/75"
              />
            </div>

            <div className="divide-y divide-white/[0.06] max-h-[54vh] overflow-y-auto">
              {list.map((c) => {
                const r = getRelation(state.relations, playerCountryId, c.id);
                const disp = getCountryDisplay(state, c.id);
                const active = c.id === selectedId;
                const rowTruce = r.truceUntilDay && state.day < r.truceUntilDay ? r.truceUntilDay - state.day : 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(c.id);
                      setConfirmSurrenderId(null);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2 text-left transition-colors ${
                      active
                        ? 'bg-[#21190c]/85 text-white border-l-2 border-l-[#c59b43]'
                        : 'text-slate-200 hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CountryFlag countryId={c.id} state={state} className="w-6 h-4" />
                      <span className="text-xs font-semibold truncate">{disp.name}</span>
                    </div>
                    <div className="text-[11px] font-medium shrink-0 flex items-center gap-2.5">
                      <span className="font-mono-num text-[10px] text-slate-400">
                        {r.opinion > 0 ? `+${r.opinion}` : r.opinion}
                      </span>
                      {state.countries[c.id]?.vassalOfId === playerCountryId ? (
                        <span className="text-[#e2bd6b]">Vasalımız</span>
                      ) : myCountry?.vassalOfId === c.id ? (
                        <span className="text-indigo-300">Efendimiz</span>
                      ) : r.atWar ? (
                        <span className="text-rose-400 font-semibold">Savaşta</span>
                      ) : rowTruce > 0 ? (
                        <span className="text-amber-300 font-mono-num">Ateşkes {rowTruce}g</span>
                      ) : r.allied ? (
                        <span className="text-emerald-400">Müttefik</span>
                      ) : r.defensivePact ? (
                        <span className="text-sky-300">Savunma</span>
                      ) : r.tradeAgreement ? (
                        <span className="text-[#d4b062]">Ticaret</span>
                      ) : r.nonAggression ? (
                        <span className="text-slate-300">Pakt</span>
                      ) : (
                        <span className="text-slate-500">Barış</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Diplomatic Dossier */}
          {targetState && targetStatic && rel && myCountry && (
            <div className="md:col-span-7 p-4 flex flex-col justify-between gap-4">
              <div className="space-y-3.5">
                {/* Country Header */}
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
                  <div className="text-right text-xs shrink-0">
                    <div className={`font-semibold ${rel.atWar ? 'text-rose-400' : rel.allied ? 'text-emerald-400' : 'text-slate-200'}`}>
                      {rel.atWar ? 'Savaş Hâli' : rel.allied ? 'Resmî Müttefik' : 'Barış Hâli'}
                    </div>
                    <div
                      className={`font-mono-num text-[11px] ${
                        rel.opinion >= 20 ? 'text-emerald-400' : rel.opinion <= -20 ? 'text-rose-400' : 'text-slate-400'
                      }`}
                    >
                      İlişki Skoru: {rel.opinion > 0 ? `+${rel.opinion}` : rel.opinion}
                    </div>
                  </div>
                </div>

                {/* Active Treaties Inline Line */}
                {activeTreatyList.length > 0 && (
                  <div className="text-[11px] text-slate-300 py-1.5 border-b border-white/[0.07]">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-2">
                      Yürürlükteki Anlaşmalar:
                    </span>
                    <span className="font-semibold text-[#e2bd6b]">
                      {activeTreatyList.join(' · ')}
                    </span>
                  </div>
                )}

                {/* Active Warscore Ledger when at war */}
                {rel.atWar && warBreakdown && (
                  <div className="p-3 border border-rose-500/30 bg-[#170c10] rounded-[2px] space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                      <span className="text-[10px] uppercase tracking-wider text-rose-300 font-semibold">
                        Savaş Skoru ve Teslimiyet Dengesi
                      </span>
                      <span
                        className={`font-mono-num text-sm font-bold ${
                          warBreakdown.scoreForA >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        Skor: {warBreakdown.scoreForA > 0 ? `+${warBreakdown.scoreForA}` : warBreakdown.scoreForA}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-num">
                      <div>
                        <span className="text-slate-400 block text-[10px]">İşgal Farkı</span>
                        <span className={warBreakdown.occupationScoreA >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                          {warBreakdown.occupationScoreA >= 0 ? `+${warBreakdown.occupationScoreA}` : warBreakdown.occupationScoreA}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Başkent / Muharebe</span>
                        <span className="text-slate-200">
                          {warBreakdown.capitalScoreA >= 0 ? `+${warBreakdown.capitalScoreA}` : warBreakdown.capitalScoreA} /{' '}
                          {warBreakdown.battleScoreA >= 0 ? `+${warBreakdown.battleScoreA}` : warBreakdown.battleScoreA}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Kayıp Dengesi</span>
                        <span className={warBreakdown.casualtyScoreA >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                          {warBreakdown.casualtyScoreA >= 0 ? `+${warBreakdown.casualtyScoreA}` : warBreakdown.casualtyScoreA}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Teslimiyet (Biz / Rakip)</span>
                        <span className="text-[#e2bd6b]">
                          %{warBreakdown.surrenderProgressA} / %{warBreakdown.surrenderProgressB}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Key Stats Ledger */}
                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 border border-white/10 bg-[#0b1019] text-xs rounded-[2px]">
                  <div className="px-3 py-2">
                    <div className="text-slate-400 text-[10px] uppercase">Bölge / Sanayi</div>
                    <div className="font-mono-num font-bold text-slate-100 mt-0.5">
                      {targetProvinces} · {targetState.totalFactories} Fab.
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="text-slate-400 text-[10px] uppercase">Askerî Güç</div>
                    <div className="font-mono-num font-bold text-emerald-300 mt-0.5">
                      {targetStrength}K
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="text-slate-400 text-[10px] uppercase">Hazine / Nükleer</div>
                    <div className="font-mono-num font-bold text-[#e2bd6b] mt-0.5">
                      {formatCompact(targetState.money)} · ☢{targetState.nukes}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="text-slate-400 text-[10px] uppercase">Yorgunluk</div>
                    <div className="font-mono-num font-bold text-rose-300 mt-0.5">
                      %{Math.round(targetState.society?.warWeariness || 0)}
                    </div>
                  </div>
                </div>

                {/* Relations Ledger (Text & Hairlines, No Nested Boxes) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold mb-0.5">
                      Müttefikler
                    </div>
                    <div className="text-slate-300 leading-snug text-[11px]">
                      {targetAllies.length > 0
                        ? targetAllies.map((a) => getCountryDisplay(state, a.id).name).join(', ')
                        : 'Yok'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-rose-400 font-semibold mb-0.5">
                      Düşmanlar
                    </div>
                    <div className="text-slate-300 leading-snug text-[11px]">
                      {targetEnemies.length > 0
                        ? targetEnemies.map((e) => getCountryDisplay(state, e.id).name).join(', ')
                        : 'Yok'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#e2bd6b] font-semibold mb-0.5">
                      Statü / Bağlılık
                    </div>
                    <div className="text-slate-300 leading-snug text-[11px]">
                      {targetState.vassalOfId
                        ? `Efendi: ${getCountryDisplay(state, targetState.vassalOfId).name}`
                        : availableCountries
                            .filter((c) => state.countries[c.id]?.vassalOfId === selectedId)
                            .map((c) => getCountryDisplay(state, c.id).name)
                            .join(', ') || 'Bağımsız'}
                    </div>
                  </div>
                </div>

                {/* Live AI Acceptance Evaluation */}
                {proposalPreview && (
                  <div
                    className={`px-3 py-2 border rounded-[2px] text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                      proposalPreview.accept
                        ? 'bg-[#0f2119]/75 border-emerald-400/35 text-emerald-200'
                        : 'bg-[#241013]/75 border-rose-400/35 text-rose-200'
                    }`}
                  >
                    <span className="font-bold">
                      {proposalPreview.accept ? '✔ Kabul Bekleniyor' : '✖ Red Bekleniyor'} (Skor: {proposalPreview.score})
                    </span>
                    <span className="text-[10px] text-slate-300">
                      {proposalPreview.reasons.map((r) => `${r.label} (${r.delta >= 0 ? '+' : ''}${r.delta})`).join(' · ')}
                    </span>
                  </div>
                )}
              </div>

              {/* Grouped Diplomatic Command Controls */}
              <div className="space-y-2.5 pt-3 border-t border-white/10">
                {!rel.atWar ? (
                  <>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Anlaşmalar ve İş Birliği
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        disabled={myCountry.diplomacyPoints < 8 || cooldownLeft('improve_relations') > 0}
                        onClick={() =>
                          onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'improve_relations' })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-slate-100 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <HeartHandshake className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                        {cooldownLeft('improve_relations') > 0
                          ? `İlişki (${cooldownLeft('improve_relations')}g)`
                          : 'İlişki (8)'}
                      </button>

                      <button
                        type="button"
                        onMouseEnter={() => setHoveredAction('trade_agreement')}
                        onMouseLeave={() => setHoveredAction(null)}
                        disabled={
                          rel.tradeAgreement ||
                          capFull ||
                          myCountry.diplomacyPoints < 8 ||
                          cooldownLeft('trade_agreement') > 0
                        }
                        onClick={() =>
                          onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'trade_agreement' })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-slate-100 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5 text-[#c59b43] shrink-0" />
                        {rel.tradeAgreement ? 'Ticaret Var' : 'Ticaret (8)'}
                      </button>

                      <button
                        type="button"
                        onMouseEnter={() => setHoveredAction('non_aggression')}
                        onMouseLeave={() => setHoveredAction(null)}
                        disabled={
                          rel.nonAggression ||
                          myCountry.diplomacyPoints < 10 ||
                          cooldownLeft('non_aggression') > 0
                        }
                        onClick={() =>
                          onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'non_aggression' })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-slate-100 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                        {rel.nonAggression ? 'Pakt Var' : 'Saldırmazlık (10)'}
                      </button>

                      <button
                        type="button"
                        onMouseEnter={() => setHoveredAction('defensive_pact')}
                        onMouseLeave={() => setHoveredAction(null)}
                        disabled={
                          rel.defensivePact ||
                          capFull ||
                          myCountry.diplomacyPoints < 12 ||
                          cooldownLeft('defensive_pact') > 0
                        }
                        onClick={() =>
                          onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'defensive_pact' })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-slate-100 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Shield className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                        {rel.defensivePact ? 'Savunma Var' : 'Savunma (12)'}
                      </button>

                      <button
                        type="button"
                        onMouseEnter={() => setHoveredAction('military_access')}
                        onMouseLeave={() => setHoveredAction(null)}
                        disabled={
                          hasMilitaryAccess ||
                          myCountry.diplomacyPoints < 8 ||
                          cooldownLeft('military_access') > 0
                        }
                        onClick={() =>
                          onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'military_access' })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-slate-100 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Route className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                        {hasMilitaryAccess ? 'Geçiş Var' : 'Geçiş İzni (8)'}
                      </button>

                      <button
                        type="button"
                        disabled={!iGuaranteedTarget && (capFull || myCountry.diplomacyPoints < 10)}
                        onClick={() =>
                          onAction({
                            type: 'DIPLOMACY_ACTION',
                            targetCountryId: selectedId,
                            action: iGuaranteedTarget ? 'revoke_guarantee' : 'guarantee',
                          })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-slate-100 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                        {iGuaranteedTarget ? 'Garantiyi Kaldır' : 'Garanti (10)'}
                      </button>

                      <button
                        type="button"
                        disabled={myCountry.money < 5000}
                        onClick={() =>
                          onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'send_aid' })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-slate-100 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Gift className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        Yardım (5K)
                      </button>

                      {!rel.allied ? (
                        <button
                          type="button"
                          onMouseEnter={() => setHoveredAction('form_alliance')}
                          onMouseLeave={() => setHoveredAction(null)}
                          disabled={
                            capFull ||
                            myCountry.diplomacyPoints < 15 ||
                            cooldownLeft('form_alliance') > 0
                          }
                          onClick={() =>
                            onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'form_alliance' })
                          }
                          className="py-1.5 px-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac52] disabled:bg-white/[0.04] disabled:text-slate-500 text-[#080c13] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Handshake className="w-3.5 h-3.5 shrink-0" />
                          İttifak (15)
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'break_alliance' })
                          }
                          className="py-1.5 px-2 rounded-[2px] bg-[#162030] hover:bg-[#7f232c] border border-white/15 text-slate-200 text-[11px] font-semibold transition-colors"
                        >
                          İttifakı Boz
                        </button>
                      )}
                    </div>

                    <div className="text-[10px] uppercase tracking-wider text-slate-400 pt-1">
                      Baskı, Ambargo, Hak İddiası ve Savaş
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      <button
                        type="button"
                        disabled={
                          iEmbargoedTarget
                            ? myCountry.diplomacyPoints < 2
                            : myCountry.diplomacyPoints < 8
                        }
                        onClick={() =>
                          onAction({
                            type: 'DIPLOMACY_ACTION',
                            targetCountryId: selectedId,
                            action: iEmbargoedTarget ? 'lift_embargo' : 'embargo',
                          })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#211517] hover:bg-[#311f22] border border-amber-400/25 disabled:opacity-40 text-amber-200 text-[11px] font-medium flex items-center justify-center gap-1 transition-colors"
                      >
                        {iEmbargoedTarget ? 'Ambargo Kaldır (2)' : 'Ambargo (8)'}
                      </button>
                      <button
                        type="button"
                        disabled={iHaveClaim || myCountry.diplomacyPoints < 14 || cooldownLeft('justify_war') > 0}
                        onClick={() =>
                          onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'justify_war' })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#161c28] hover:bg-[#232c3d] border border-white/12 disabled:opacity-40 text-slate-200 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <FileWarning className="w-3.5 h-3.5 text-[#c59b43] shrink-0" />
                        {iHaveClaim ? 'Hak İddiası Hazır' : 'Savaş Gerekçesi (14)'}
                      </button>

                      <button
                        type="button"
                        onMouseEnter={() => setHoveredAction('ultimatum')}
                        onMouseLeave={() => setHoveredAction(null)}
                        disabled={
                          truceLeft > 0 ||
                          myCountry.diplomacyPoints < 24 ||
                          cooldownLeft('ultimatum') > 0 ||
                          targetState.vassalOfId === playerCountryId ||
                          myCountry.vassalOfId === selectedId
                        }
                        onClick={() =>
                          onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'ultimatum' })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#361b18] hover:bg-[#4d2521] border border-rose-400/25 disabled:opacity-40 text-rose-100 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                        {truceLeft > 0 ? `Ateşkes (${truceLeft}g)` : 'Ültimatom (24)'}
                      </button>

                      {targetState.vassalOfId === playerCountryId ? (
                        <button
                          type="button"
                          onClick={() =>
                            onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'release_vassal' })
                          }
                          className="col-span-2 py-1.5 px-3 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac52] text-[#080c13] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Crown className="w-3.5 h-3.5 shrink-0" />
                          Vasal’ı Özgür Bırak
                        </button>
                      ) : myCountry.vassalOfId === selectedId ? (
                        <button
                          type="button"
                          onClick={() =>
                            onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'declare_independence' })
                          }
                          className="col-span-2 py-1.5 px-3 rounded-[2px] bg-[#7f232c] hover:bg-[#962b35] border border-rose-400/35 text-rose-50 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Swords className="w-3.5 h-3.5 shrink-0" />
                          Bağımsızlık İlan Et (Savaş)
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={truceLeft > 0 || myCountry.diplomacyPoints < warCost}
                          onClick={() =>
                            onAction({ type: 'DIPLOMACY_ACTION', targetCountryId: selectedId, action: 'declare_war' })
                          }
                          className="col-span-2 py-1.5 px-3 rounded-[2px] bg-[#7f232c] hover:bg-[#962b35] border border-rose-400/35 disabled:opacity-40 text-rose-50 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Swords className="w-3.5 h-3.5 shrink-0" />
                          {truceLeft > 0 ? `Ateşkes Sürüyor (${truceLeft} gün)` : `Savaş İlan Et (${warCost} DP)`}
                        </button>
                      )}
                    </div>
                    {canTransferResources && (
                      <div className="pt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06]">
                        <span className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
                          Müttefik İkmal Sevkiyatı
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={(myCountry.resources?.iron ?? 0) < 25}
                            onClick={() =>
                              onAction({ type: 'TRANSFER_RESOURCES', targetCountryId: selectedId, iron: 25 })
                            }
                            className="px-2 py-1 rounded-[2px] bg-[#131b29] hover:bg-[#1c283c] border border-white/12 disabled:opacity-40 text-[10px] font-mono-num text-slate-200"
                          >
                            +25 Demir
                          </button>
                          <button
                            type="button"
                            disabled={(myCountry.resources?.oil ?? 0) < 25}
                            onClick={() =>
                              onAction({ type: 'TRANSFER_RESOURCES', targetCountryId: selectedId, oil: 25 })
                            }
                            className="px-2 py-1 rounded-[2px] bg-[#131b29] hover:bg-[#1c283c] border border-white/12 disabled:opacity-40 text-[10px] font-mono-num text-[#e2bd6b]"
                          >
                            +25 Petrol
                          </button>
                          <button
                            type="button"
                            disabled={(myCountry.resources?.food ?? 0) < 25}
                            onClick={() =>
                              onAction({ type: 'TRANSFER_RESOURCES', targetCountryId: selectedId, food: 25 })
                            }
                            className="px-2 py-1 rounded-[2px] bg-[#131b29] hover:bg-[#1c283c] border border-white/12 disabled:opacity-40 text-[10px] font-mono-num text-emerald-300"
                          >
                            +25 Gıda
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenPeaceModal(selectedId)}
                      className="py-2 px-3 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac52] text-[#080c13] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                    >
                      <Flag className="w-4 h-4" />
                      Barış Konferansı
                    </button>
                    <button
                      type="button"
                      disabled={myCountry.diplomacyPoints < 15}
                      onClick={() =>
                        onAction({
                          type: 'DIPLOMACY_ACTION',
                          targetCountryId: selectedId,
                          action: 'propose_peace',
                          demandProvinces: false,
                        })
                      }
                      className="py-2 px-3 rounded-[2px] bg-[#162030] hover:bg-[#1e2d44] border border-white/15 disabled:opacity-45 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                    >
                      Beyaz Barış (15 DP)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmSurrenderId === selectedId) {
                          onAction({ type: 'SURRENDER_WAR', targetCountryId: selectedId });
                          setConfirmSurrenderId(null);
                        } else {
                          setConfirmSurrenderId(selectedId);
                        }
                      }}
                      className={`py-2 px-3 rounded-[2px] border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        confirmSurrenderId === selectedId
                          ? 'bg-rose-700 hover:bg-rose-600 border-rose-300 text-white'
                          : 'bg-[#2a1216] hover:bg-[#3d1920] border-rose-400/30 text-rose-200'
                      }`}
                    >
                      <Skull className="w-3.5 h-3.5 shrink-0" />
                      {confirmSurrenderId === selectedId ? 'Onayla: Teslim Ol' : 'Teslim Ol'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </PanelShell>
  );
};
