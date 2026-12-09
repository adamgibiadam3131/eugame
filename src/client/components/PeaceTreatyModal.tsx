import React, { useMemo, useState } from 'react';
import { X, Check, AlertTriangle, RefreshCw } from 'lucide-react';
import type {
  GameState,
  MapDataStatic,
  PeaceTreatyTerms,
  PeaceTreatyType,
} from '../../shared/types.ts';
import {
  calculatePeaceEvaluation,
  formatCompact,
  getCountryDisplay,
  getProvinceWarscoreCost,
  getWarAllies,
} from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface PeaceTreatyModalProps {
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string;
  targetCountryId: string;
  onSubmit: (terms: PeaceTreatyTerms) => void;
  onClose: () => void;
}

const TREATY_TYPES: Array<{ id: PeaceTreatyType; label: string }> = [
  { id: 'negotiated', label: 'Anlaşmalı Barış' },
  { id: 'white_peace', label: 'Beyaz Barış' },
  { id: 'ceasefire', label: 'Ateşkes (30g)' },
  { id: 'surrender', label: 'Teslimiyet' },
];

export const PeaceTreatyModal: React.FC<PeaceTreatyModalProps> = ({
  state,
  mapData,
  playerCountryId,
  targetCountryId,
  onSubmit,
  onClose,
}) => {
  const warAllies = useMemo(
    () => getWarAllies(state, playerCountryId, targetCountryId),
    [state, playerCountryId, targetCountryId]
  );

  const [treatyType, setTreatyType] = useState<PeaceTreatyType>('negotiated');
  const [provTab, setProvTab] = useState<'demand' | 'cede'>('demand');
  const [demandProvinceIds, setDemandProvinceIds] = useState<string[]>([]);
  const [cedeProvinceIds, setCedeProvinceIds] = useState<string[]>([]);
  const [vassalizeTarget, setVassalizeTarget] = useState(false);
  const [becomeVassal, setBecomeVassal] = useState(false);
  const [demandMoney, setDemandMoney] = useState(0);
  const [demandManpower, setDemandManpower] = useState(0);
  const [reparationsPct, setReparationsPct] = useState<0 | 10 | 20 | 30>(0);
  const [demilitarizeTarget, setDemilitarizeTarget] = useState(false);
  const [changeRegime, setChangeRegime] = useState(false);
  const [baseRights, setBaseRights] = useState(false);
  const [tradeTerms, setTradeTerms] = useState(false);
  const [includeAllies, setIncludeAllies] = useState(
    () => warAllies.sideAAllies.length > 0 || warAllies.sideBAllies.length > 0
  );

  const myCountry = state.countries[playerCountryId];
  const targetCountry = state.countries[targetCountryId];
  const targetDisp = getCountryDisplay(state, targetCountryId);
  const myDisp = getCountryDisplay(state, playerCountryId);

  const staticById = useMemo(() => new Map(mapData.provinces.map((p) => [p.id, p])), [mapData]);
  const ourCoalition = useMemo(
    () => new Set([playerCountryId, ...warAllies.sideAAllies]),
    [playerCountryId, warAllies.sideAAllies]
  );

  if (!myCountry || !targetCountry) return null;

  // Faz 1: Peace conference selects provinces by LEGAL OWNER (ownerId), prioritizing lands we occupy!
  const targetProvinces = Object.values(state.provinces)
    .filter((p) => p.ownerId === targetCountryId)
    .sort((a, b) => {
      const occA = ourCoalition.has(a.controllerId) ? 0 : 1;
      const occB = ourCoalition.has(b.controllerId) ? 0 : 1;
      if (occA !== occB) return occA - occB;
      const sa = staticById.get(a.id);
      const sb = staticById.get(b.id);
      if (sa?.isCapital !== sb?.isCapital) return sa?.isCapital ? 1 : -1;
      return (sa?.name || a.id).localeCompare(sb?.name || b.id, 'tr');
    });

  const myProvinces = Object.values(state.provinces)
    .filter((p) => p.ownerId === playerCountryId)
    .sort((a, b) =>
      (staticById.get(a.id)?.name || a.id).localeCompare(staticById.get(b.id)?.name || b.id, 'tr')
    );

  const isStatusQuoOnly = treatyType === 'white_peace' || treatyType === 'ceasefire';
  const terms: PeaceTreatyTerms = {
    treatyType,
    demandProvinceIds: isStatusQuoOnly ? [] : demandProvinceIds,
    cedeProvinceIds: isStatusQuoOnly ? [] : cedeProvinceIds,
    vassalizeTarget: isStatusQuoOnly ? false : vassalizeTarget,
    becomeVassal: isStatusQuoOnly ? false : becomeVassal,
    demandMoney: isStatusQuoOnly ? 0 : demandMoney,
    demandManpower: isStatusQuoOnly ? 0 : demandManpower,
    reparationsPct: isStatusQuoOnly ? 0 : reparationsPct,
    demilitarizeTarget: isStatusQuoOnly ? false : demilitarizeTarget,
    changeRegime: isStatusQuoOnly ? false : changeRegime,
    baseRights: isStatusQuoOnly ? false : baseRights,
    tradeTerms: isStatusQuoOnly ? false : tradeTerms,
    truceDays: treatyType === 'ceasefire' ? 30 : treatyType === 'white_peace' ? 35 : 50,
    includeAllies,
  };

  const evalRes = calculatePeaceEvaluation(
    state,
    playerCountryId,
    targetCountryId,
    terms,
    mapData
  );
  const maxMoneyDemand = Math.max(0, Math.min(120000, Math.floor(targetCountry.money / 1000) * 1000));
  const maxManpowerDemand = Math.max(
    0,
    Math.min(35000, Math.floor(targetCountry.manpower / 1000) * 1000)
  );

  const toggleDemandProv = (pid: string) => {
    setDemandProvinceIds((prev) => {
      if (prev.includes(pid)) return prev.filter((id) => id !== pid);
      if (vassalizeTarget && prev.length + 1 >= targetProvinces.length) return prev;
      return [...prev, pid];
    });
  };

  const toggleCedeProv = (pid: string) => {
    setCedeProvinceIds((prev) => {
      if (prev.includes(pid)) return prev.filter((id) => id !== pid);
      if (prev.length + 1 >= myProvinces.length) return prev;
      return [...prev, pid];
    });
  };

  const selectOccupiedTargetProvs = () => {
    const occIds = targetProvinces
      .filter((tp) => ourCoalition.has(tp.controllerId))
      .map((p) => p.id);
    if (vassalizeTarget && occIds.length >= targetProvinces.length) {
      setDemandProvinceIds(occIds.slice(0, Math.max(0, targetProvinces.length - 1)));
    } else {
      setDemandProvinceIds(occIds);
    }
  };

  const selectAllBorderTargetProvs = () => {
    const borders = targetProvinces
      .filter((tp) => {
        const sp = staticById.get(tp.id);
        return sp?.neighbors.some((nb) => state.provinces[nb]?.controllerId === playerCountryId);
      })
      .map((p) => p.id);
    if (vassalizeTarget && borders.length >= targetProvinces.length) {
      setDemandProvinceIds(borders.slice(0, Math.max(0, targetProvinces.length - 1)));
    } else {
      setDemandProvinceIds(borders);
    }
  };

  const canAffordDip = myCountry.diplomacyPoints >= 15;
  const totalAlliesCount = warAllies.sideAAllies.length + warAllies.sideBAllies.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#05080f]/78 backdrop-blur-sm">
      <div className="animate-panel-in w-full max-w-[880px] max-h-[92vh] flex flex-col cmd-panel rounded-[2px] overflow-hidden text-slate-100">
        <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/85 via-[#c59b43]/25 to-transparent shrink-0" />

        {/* Header */}
        <div className="px-5 py-3 bg-[#090d14]/95 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CountryFlag countryId={playerCountryId} state={state} className="w-7 h-4.5" />
            <span className="text-[#c59b43] font-mono-num text-[11px] uppercase tracking-widest">
              Barış Konferansı
            </span>
            <CountryFlag countryId={targetCountryId} state={state} className="w-7 h-4.5" />
            <div className="min-w-0">
              <h3 className="font-display text-xl font-bold text-white leading-none truncate">
                {myDisp.name} – {targetDisp.name} Antlaşması
              </h3>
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

        {/* Treaty Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Treaty Type Selector + Allies Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#080c13] border border-white/10 rounded-[2px]">
              {TREATY_TYPES.map((tt) => (
                <button
                  key={tt.id}
                  type="button"
                  onClick={() => setTreatyType(tt.id)}
                  className={`px-3 py-1 text-[11px] font-semibold rounded-[2px] transition-colors whitespace-nowrap ${
                    treatyType === tt.id
                      ? 'bg-[#2a2112] text-[#f0d18a] border border-[#c59b43]/60'
                      : 'text-slate-400 hover:text-slate-100 border border-transparent'
                  }`}
                >
                  {tt.label}
                </button>
              ))}
            </div>

            {totalAlliesCount > 0 && (
              <button
                type="button"
                onClick={() => setIncludeAllies((v) => !v)}
                className={`px-3 py-1.5 rounded-[2px] border text-[11px] font-semibold transition-colors ${
                  includeAllies
                    ? 'bg-[#0f221a] border-emerald-400/45 text-emerald-200'
                    : 'bg-white/[0.02] border-white/15 text-slate-300'
                }`}
              >
                Müttefikleri Dahil Et ({totalAlliesCount}): {includeAllies ? 'Açık' : 'Kapalı'}
              </button>
            )}
          </div>

          {/* Score vs Treaty Cost + Breakdown */}
          <div className="p-3 border border-white/10 bg-[#080c13] rounded-[2px] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-6">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Savaş Skoru</div>
                  <div
                    className={`font-mono-num text-xl font-bold ${
                      evalRes.warScore >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {evalRes.warScore > 0 ? `+${evalRes.warScore}` : evalRes.warScore}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Antlaşma Maliyeti
                  </div>
                  <div className="font-mono-num text-xl font-bold text-[#c59b43]">
                    {evalRes.treatyCost}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Hedef Teslimiyeti
                  </div>
                  <div className="font-mono-num text-xl font-bold text-slate-100">
                    %{evalRes.breakdown.surrenderProgressB}
                  </div>
                </div>
              </div>

              <div className="text-xs font-semibold">
                {targetCountry.isHuman ? (
                  <span className="text-sky-300">İnsan Oyuncu · Teklif diplomatik kanala düşer</span>
                ) : evalRes.decision === 'accept' ? (
                  <span className="text-emerald-300 flex items-center gap-1.5">
                    <Check className="w-4 h-4" />
                    Kabul Bekleniyor
                  </span>
                ) : evalRes.decision === 'counter_offer' ? (
                  <span className="text-amber-300 flex items-center gap-1.5">
                    <RefreshCw className="w-4 h-4" />
                    Karşı Teklif Bekleniyor
                  </span>
                ) : (
                  <span className="text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Skor Yetersiz · Reddedilebilir
                  </span>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-num">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>İşgal: {evalRes.breakdown.occupationScoreA >= 0 ? `+${evalRes.breakdown.occupationScoreA}` : evalRes.breakdown.occupationScoreA}</span>
                <span>Başkent: {evalRes.breakdown.capitalScoreA >= 0 ? `+${evalRes.breakdown.capitalScoreA}` : evalRes.breakdown.capitalScoreA}</span>
                <span>Muharebe: {evalRes.breakdown.battleScoreA >= 0 ? `+${evalRes.breakdown.battleScoreA}` : evalRes.breakdown.battleScoreA}</span>
                <span>Kayıp: {evalRes.breakdown.casualtyScoreA >= 0 ? `+${evalRes.breakdown.casualtyScoreA}` : evalRes.breakdown.casualtyScoreA}</span>
              </div>
              <span className="font-sans text-slate-300">{evalRes.summaryText}</span>
            </div>
          </div>

          {isStatusQuoOnly ? (
            <div className="p-4 border border-white/10 bg-[#080c13] rounded-[2px] text-xs text-slate-300 leading-relaxed">
              {treatyType === 'white_peace'
                ? 'Beyaz Barış ile karşılıklı işgal edilen tüm eyaletler hukukî sahiplerine iade edilir ve 35 günlük ateşkes ilan edilir.'
                : 'Ateşkes ile cephe hattındaki çarpışmalar durur, işgal toprakları hukukî sahiplerine döner ve 30 günlük geçici mütareke başlar.'}
            </div>
          ) : (
            <>
              {/* Political Subordination + Strategic Clauses */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = !vassalizeTarget;
                    setVassalizeTarget(next);
                    if (next) {
                      setBecomeVassal(false);
                      if (demandProvinceIds.length >= targetProvinces.length) {
                        setDemandProvinceIds((prev) =>
                          prev.slice(0, Math.max(0, targetProvinces.length - 1))
                        );
                      }
                    }
                  }}
                  className={`p-3 rounded-[2px] border text-left transition-colors flex items-center justify-between gap-2 ${
                    vassalizeTarget
                      ? 'bg-[#2a2112]/90 border-[#c59b43]'
                      : 'bg-white/[0.02] border-white/12 hover:border-white/25'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-white">Hedefi Vasallaştır</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {targetDisp.name} himayenize girer (+%20 vergi & geçiş)
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] font-bold text-[#c59b43] shrink-0">
                    +38
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !becomeVassal;
                    setBecomeVassal(next);
                    if (next) setVassalizeTarget(false);
                  }}
                  className={`p-3 rounded-[2px] border text-left transition-colors flex items-center justify-between gap-2 ${
                    becomeVassal
                      ? 'bg-[#16273c]/90 border-sky-400/75'
                      : 'bg-white/[0.02] border-white/12 hover:border-white/25'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold text-white">Vasal Olmayı Kabul Et</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Savaşı sonlandırmak için {targetDisp.name} himayesine girin
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] font-bold text-emerald-300 shrink-0">
                    -55
                  </span>
                </button>
              </div>

              {/* Post-War Clauses Strip */}
              <div className="space-y-2 pb-3 border-b border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-300">
                    Savaş Tazminatı (Günlük Gelirden 60 Gün)
                  </span>
                  <div className="flex items-center gap-1">
                    {([0, 10, 20, 30] as const).map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setReparationsPct(pct)}
                        className={`px-2.5 py-1 rounded-[2px] border text-[11px] font-mono-num font-semibold transition-colors ${
                          reparationsPct === pct
                            ? 'bg-[#2a2112] border-[#c59b43] text-[#f0d18a]'
                            : 'bg-white/[0.02] border-white/12 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        %{pct}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    {
                      active: demilitarizeTarget,
                      onToggle: () => setDemilitarizeTarget((v) => !v),
                      title: 'Silahsızlanma (45g)',
                      sub: 'Ordu %50 terhis + asker yasak',
                      cost: '+18',
                    },
                    {
                      active: changeRegime,
                      onToggle: () => setChangeRegime((v) => !v),
                      title: 'Rejim Değiştirme',
                      sub: 'Yönetim ideolojisini hizala',
                      cost: '+22',
                    },
                    {
                      active: baseRights,
                      onToggle: () => setBaseRights((v) => !v),
                      title: 'Üs Hakkı (60g)',
                      sub: 'Askerî geçiş ve ikmal izni',
                      cost: '+12',
                    },
                    {
                      active: tradeTerms,
                      onToggle: () => setTradeTerms((v) => !v),
                      title: 'Ticaret Şartları (60g)',
                      sub: 'Günlük zorunlu ticaret payı',
                      cost: '+12',
                    },
                  ].map((clause) => (
                    <button
                      key={clause.title}
                      type="button"
                      onClick={clause.onToggle}
                      className={`p-2.5 rounded-[2px] border text-left transition-colors ${
                        clause.active
                          ? 'bg-[#2a2112]/85 border-[#c59b43] text-white'
                          : 'bg-white/[0.02] border-white/12 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                        <span>{clause.title}</span>
                        <span className="font-mono-num text-[#c59b43]">{clause.cost}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{clause.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Lump-Sum Reparations */}
              <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-white/10 gap-4 sm:gap-0 pb-3.5 border-b border-white/10">
                <div className="sm:pr-5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">Peşin Hazine Tazminatı</span>
                    <span className="font-mono-num font-bold text-[#c59b43]">
                      {formatCompact(demandMoney)} / {formatCompact(maxMoneyDemand)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={maxMoneyDemand}
                    step={1000}
                    value={demandMoney}
                    onChange={(e) => setDemandMoney(Number(e.target.value))}
                    className="w-full ec-slider"
                  />
                </div>

                <div className="sm:pl-5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">İnsangücü Tazminatı</span>
                    <span className="font-mono-num font-bold text-emerald-300">
                      {formatCompact(demandManpower)} / {formatCompact(maxManpowerDemand)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={maxManpowerDemand}
                    step={1000}
                    value={demandManpower}
                    onChange={(e) => setDemandManpower(Number(e.target.value))}
                    className="w-full ec-slider"
                  />
                </div>
              </div>

              {/* Territorial Transfers */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10">
                  <div className="flex gap-5">
                    <button
                      type="button"
                      onClick={() => setProvTab('demand')}
                      className={`py-2 text-xs font-semibold border-b-2 transition-colors ${
                        provTab === 'demand'
                          ? 'border-[#c59b43] text-[#f0d18a]'
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Toprak İlhak Et ({demandProvinceIds.length}/{targetProvinces.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setProvTab('cede')}
                      className={`py-2 text-xs font-semibold border-b-2 transition-colors ${
                        provTab === 'cede'
                          ? 'border-[#c59b43] text-[#f0d18a]'
                          : 'border-transparent text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Toprak Ver ({cedeProvinceIds.length}/{myProvinces.length})
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] pb-1">
                    {provTab === 'demand' && (
                      <>
                        <button
                          type="button"
                          onClick={selectOccupiedTargetProvs}
                          className="font-semibold text-emerald-300 hover:text-emerald-200 transition-colors"
                        >
                          İşgal Ettiklerimizi Seç
                        </button>
                        <button
                          type="button"
                          onClick={selectAllBorderTargetProvs}
                          className="font-semibold text-[#c59b43] hover:text-[#f0d18a] transition-colors"
                        >
                          Sınırları Seç
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        provTab === 'demand' ? setDemandProvinceIds([]) : setCedeProvinceIds([])
                      }
                      className="font-semibold text-slate-400 hover:text-slate-200 transition-colors"
                    >
                      Seçimi Temizle
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-[195px] overflow-y-auto pr-1">
                  {(provTab === 'demand' ? targetProvinces : myProvinces).map((prov) => {
                    const sp = staticById.get(prov.id);
                    const occupiedByUs = provTab === 'demand' && ourCoalition.has(prov.controllerId);
                    const cost =
                      provTab === 'demand'
                        ? getProvinceWarscoreCost(state, prov.id, occupiedByUs, mapData)
                        : 14;
                    const selected =
                      provTab === 'demand'
                        ? demandProvinceIds.includes(prov.id)
                        : cedeProvinceIds.includes(prov.id);
                    return (
                      <button
                        key={prov.id}
                        type="button"
                        onClick={() =>
                          provTab === 'demand' ? toggleDemandProv(prov.id) : toggleCedeProv(prov.id)
                        }
                        className={`px-2.5 py-1.5 rounded-[2px] border text-left transition-colors text-xs ${
                          selected
                            ? provTab === 'demand'
                              ? 'bg-[#2a2112]/90 border-[#c59b43] text-white'
                              : 'bg-[#16273c]/90 border-sky-400/70 text-white'
                            : 'bg-white/[0.02] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold truncate">{sp?.name || prov.id}</span>
                          <span className="font-mono-num text-[10px] text-[#e2bd6b] shrink-0">
                            {cost}p{sp?.isCapital ? ' ★' : ''}
                          </span>
                        </div>
                        <div className="text-[10px] mt-0.5 font-mono-num flex items-center justify-between">
                          <span className="text-slate-400">{prov.buildings.factory} Fabrika</span>
                          {provTab === 'demand' && (
                            <span className={occupiedByUs ? 'text-emerald-300' : 'text-slate-500'}>
                              {occupiedByUs ? 'İşgal -%48' : 'Sahip'}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#090d14]/95 border-t border-white/10 flex items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            Diplomasi Puanı:{' '}
            <span className="font-mono-num font-bold text-[#c59b43]">
              {Math.floor(myCountry.diplomacyPoints)} DP
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-[2px] border border-white/15 hover:border-white/30 text-xs font-semibold text-slate-300 transition-colors"
            >
              Vazgeç
            </button>
            <button
              type="button"
              disabled={!canAffordDip}
              onClick={() => {
                onSubmit(terms);
                onClose();
              }}
              className="px-5 py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] disabled:opacity-35 text-xs font-bold text-[#080c13] transition-colors"
            >
              Teklifi İlet (15 DP)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
