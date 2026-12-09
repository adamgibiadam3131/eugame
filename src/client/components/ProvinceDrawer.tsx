import React from 'react';
import { X, Crosshair, Navigation, Swords, Flag, CheckCircle2, ShieldAlert, Crown, Wrench, Anchor } from 'lucide-react';
import type { BuildingType, ClientAction, GameState, MapDataStatic } from '../../shared/types.ts';
import { BUILDINGS, TERRAIN_MODIFIERS } from '../../shared/data/units.ts';
import {
  canEnterProvince,
  canPlayerSeeArmy,
  formatCompact,
  getArmyTotal,
  getCountryDisplay,
  getEffectiveBuildingLevel,
  getProvinceDisplayName,
  getProvinceRepairCost,
  getProvinceResistanceSummary,
  getProvinceTotalDamagedCount,
  getRelation,
} from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface ProvinceDrawerProps {
  provinceId: string;
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string | null;
  selectedArmyId: string | null;
  onMarchSelectedArmy: (targetProvinceId: string) => void;
  onAction: (action: ClientAction) => void;
  onSelectArmy: (armyId: string) => void;
  onClose: () => void;
}

const BUILDING_LIST: BuildingType[] = [
  'factory',
  'housing',
  'road',
  'railway',
  'military_base',
  'airbase',
  'port',
  'radar',
  'nuclear_facility',
];

export const ProvinceDrawer: React.FC<ProvinceDrawerProps> = ({
  provinceId,
  state,
  mapData,
  playerCountryId,
  selectedArmyId,
  onMarchSelectedArmy,
  onAction,
  onSelectArmy,
  onClose,
}) => {
  const [tab, setTab] = React.useState<'general' | 'build'>('general');
  const mp = mapData.provinces.find((p) => p.id === provinceId);
  const ps = state.provinces[provinceId];
  if (!mp || !ps) return null;

  const ownerDisp = getCountryDisplay(state, ps.controllerId);
  const legalOwnerDisp = getCountryDisplay(state, ps.ownerId);
  const isOccupied = ps.controllerId !== ps.ownerId;
  const resSummary = getProvinceResistanceSummary(state, mapData, provinceId);
  const isMine = playerCountryId === ps.controllerId;
  const myCountry = playerCountryId ? state.countries[playerCountryId] : null;
  const myDisplay = playerCountryId ? getCountryDisplay(state, playerCountryId) : null;

  const allArmiesHere = Object.values(state.armies).filter(
    (a) => a.provinceId === provinceId && getArmyTotal(a.units) > 0
  );
  const armiesHere = allArmiesHere.filter((a) =>
    canPlayerSeeArmy(state, mapData, playerCountryId, a)
  );
  const hasHiddenArmies = allArmiesHere.length > armiesHere.length;
  const rel =
    playerCountryId && !isMine
      ? getRelation(state.relations, playerCountryId, ps.controllerId)
      : null;
  const truceLeft =
    rel?.truceUntilDay && state.day < rel.truceUntilDay ? rel.truceUntilDay - state.day : 0;
  const armedArmy = selectedArmyId ? state.armies[selectedArmyId] : null;
  const effectiveRecruitId =
    myCountry?.recruitProvinceId &&
    state.provinces[myCountry.recruitProvinceId]?.controllerId === playerCountryId
      ? myCountry.recruitProvinceId
      : playerCountryId &&
        myDisplay?.capitalProvinceId &&
        state.provinces[myDisplay.capitalProvinceId]?.controllerId === playerCountryId
      ? myDisplay.capitalProvinceId
      : null;
  const isRecruitHub = Boolean(isMine && effectiveRecruitId === provinceId);
  const canMarchHere = Boolean(
    armedArmy &&
      armedArmy.countryId === playerCountryId &&
      armedArmy.provinceId !== provinceId &&
      playerCountryId &&
      canEnterProvince(state, playerCountryId, provinceId)
  );

  const occPct = Math.round(ps.occupationProgress || 0);
  const occDisplay = ps.occupationTargetId ? getCountryDisplay(state, ps.occupationTargetId) : null;
  const activeTab = isMine ? tab : 'general';
  const totalDamaged = getProvinceTotalDamagedCount(ps);
  const repairCost = getProvinceRepairCost(ps);
  const isBlockaded = Object.values(state.seaStates || {}).some((s) =>
    s.blockadedPorts.includes(provinceId)
  );
  const supplySrcName = ps.supplySourceId
    ? mapData.provinces.find((p) => p.id === ps.supplySourceId)?.name || ps.supplySourceId
    : null;

  const terrainResLabel =
    mp.terrain === 'desert'
      ? 'Petrol'
      : mp.terrain === 'mountain' || mp.terrain === 'hills'
      ? 'Demir & Cevher'
      : 'Tahıl & Gıda';

  return (
    <div className="animate-drawer-in fixed left-15 bottom-3 z-25 w-[364px] max-w-[calc(100vw-5.5rem)] max-h-[70vh] flex flex-col cmd-panel rounded-[2px] overflow-hidden">
      <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/85 via-[#c59b43]/25 to-transparent shrink-0" />

      {/* Header */}
      <div className="px-4 py-2.5 border-b border-white/10 bg-[#090d14]/95 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <CountryFlag countryId={ps.controllerId} state={state} className="w-8 h-5" />
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-white leading-none truncate">
              {getProvinceDisplayName(state, mp)}{' '}
              {provinceId === ownerDisp.capitalProvinceId || mp.isCapital ? '★' : ''}
            </h3>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
              {isOccupied
                ? `İşgalci: ${ownerDisp.name} · Sahip: ${legalOwnerDisp.name}`
                : `${ownerDisp.name} · ${TERRAIN_MODIFIERS[mp.terrain].label} (${terrainResLabel})`}
              {mp.isPort ? ' · Liman' : ''}
            </div>
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-[2px] border border-white/12 hover:bg-[#7f232c] hover:border-rose-400/50 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tab Underline Bar */}
      {isMine && (
        <div className="px-4 bg-[#0b1019] border-b border-white/10 flex gap-5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`py-2 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'general'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Bölge Kaydı
          </button>
          <button
            type="button"
            onClick={() => setTab('build')}
            className={`py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
              activeTab === 'build'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>İnşaat Defteri</span>
            {ps.constructions.length > 0 && (
              <span className="font-mono-num text-[10px] text-[#c59b43]">
                ({ps.constructions.length})
              </span>
            )}
          </button>
        </div>
      )}

      <div className="p-4 overflow-y-auto space-y-3 text-xs">
        {activeTab === 'general' && (
          <>
            {/* Siege / Occupation Indicator */}
            {occDisplay && occPct > 0 && (
              <div className="pb-2.5 border-b border-rose-500/30 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-rose-300">
                    Kuşatma Altında · {occDisplay.name}
                  </span>
                  <span className="font-mono-num font-bold text-[#e8c468]">%{occPct}</span>
                </div>
                <div className="h-1 w-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#c59b43] transition-all duration-200"
                    style={{ width: `${Math.min(100, occPct)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Archival Two-Column Ledger Metrics (Zero Inner Box Borders) */}
            <div className="grid grid-cols-2 divide-x divide-white/10 border-y border-white/10">
              <div className="py-2 pr-3 space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-slate-400">Nüfus</span>
                  <span className="font-mono-num font-semibold text-slate-100">
                    {formatCompact(ps.population)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-slate-400">Savunma</span>
                  <span className="font-mono-num font-semibold text-emerald-400">
                    +{ps.defenseLevel}%
                  </span>
                </div>
              </div>
              <div className="py-2 pl-3 space-y-1.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-slate-400">Fabrika</span>
                  <span className="font-mono-num font-semibold text-[#e8c468]">
                    {ps.buildings.factory}
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-[11px] text-slate-400">İkmal</span>
                  <span className="font-mono-num font-semibold text-sky-300">%{ps.supplyLevel}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 pb-2 border-b border-white/10 font-mono-num">
              <span>Askerî Üs: <strong className="text-slate-200">{getEffectiveBuildingLevel(ps, 'military_base')}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Hava Üssü: <strong className="text-slate-200">{getEffectiveBuildingLevel(ps, 'airbase')}</strong></span>
              {mp.isPort && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Liman: <strong className="text-sky-300">{getEffectiveBuildingLevel(ps, 'port')}</strong></span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Ulaşım: <strong className="text-slate-200">{getEffectiveBuildingLevel(ps, 'road') + getEffectiveBuildingLevel(ps, 'railway')}</strong></span>
            </div>

            {/* Supply Line, Naval Blockade & Bombing Damage Summary */}
            <div className="pb-2 border-b border-white/10 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className={ps.supplyCut || ps.inSupply === false ? 'text-rose-400 font-semibold' : 'text-emerald-300'}>
                  {ps.supplyCut || ps.inSupply === false
                    ? '⚠ İkmal Hattı Kesik (Kuşatma)'
                    : `✓ İkmal Ağı Bağlı${supplySrcName ? ` (${supplySrcName})` : ''}`}
                </span>
                {isBlockaded && (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                    <Anchor className="w-3 h-3" /> Abluka
                  </span>
                )}
              </div>

              {totalDamaged > 0 && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-amber-300">
                    Bombardıman Hasarı: <strong className="font-mono-num">{totalDamaged}</strong> yapı hasarlı
                  </span>
                  {isMine && myCountry && (
                    <button
                      type="button"
                      disabled={myCountry.money < repairCost}
                      onClick={() => onAction({ type: 'REPAIR_INFRASTRUCTURE', provinceId })}
                      className="px-2.5 py-1 rounded-[2px] bg-[#2a2112] hover:bg-[#3a2d18] border border-[#c59b43]/60 disabled:opacity-40 text-[#f5dfa0] font-mono-num text-[10px] font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      <Wrench className="w-3 h-3" />
                      Onar ({formatCompact(repairCost)})
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Occupied Resistance & Garrison Section */}
            {isOccupied && (
              <div className="pb-2.5 border-b border-amber-500/25 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    İşgal Direnişi · Sahip: {legalOwnerDisp.name}
                  </span>
                  <span className="font-mono-num font-bold text-rose-300">
                    %{Math.round(resSummary.resistance)}{' '}
                    <span className="text-[10px] text-slate-400">
                      ({resSummary.dailyDelta >= 0 ? `+${resSummary.dailyDelta}` : resSummary.dailyDelta}/g)
                    </span>
                  </span>
                </div>

                <div className="h-1 w-full bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      resSummary.resistance >= 70
                        ? 'bg-rose-500'
                        : resSummary.resistance >= 40
                        ? 'bg-amber-400'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, resSummary.resistance)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-300">
                  <span>
                    Garnizon:{' '}
                    <strong className={resSummary.garrisonStrength < resSummary.recommendedGarrison ? 'text-rose-300' : 'text-emerald-300'}>
                      {resSummary.garrisonStrength}K
                    </strong>{' '}
                    / Önerilen {resSummary.recommendedGarrison}K
                  </span>
                  <span className="text-slate-400">
                    Verim %{Math.round(resSummary.productionFactor * 100)}
                  </span>
                </div>

                {resSummary.garrisonStrength === 0 && resSummary.resistance >= 25 && (
                  <div className="text-[11px] font-semibold text-rose-400">
                    Garnizon Yok — İsyan Riski!
                  </div>
                )}

                {resSummary.factors.length > 0 && (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 pt-1 border-t border-white/[0.06] text-[10px]">
                    {resSummary.factors.map((f) => (
                      <div key={f.label} className="flex justify-between gap-1 text-slate-400">
                        <span className="truncate">{f.label}</span>
                        <span
                          className={`font-mono-num shrink-0 ${
                            f.delta <= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {f.delta > 0 ? `+${f.delta}` : f.delta}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {isMine && myCountry && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      İşgal Yönetim Politikası
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-white/10 border border-white/15 rounded-[2px] overflow-hidden text-[10px] font-semibold">
                      {(
                        [
                          { id: 'lenient' as const, label: 'Yumuşak' },
                          { id: 'standard' as const, label: 'Standart' },
                          { id: 'exploit' as const, label: 'Sömürü' },
                        ] as const
                      ).map((pol) => {
                        const active = (ps.occupationPolicy || 'standard') === pol.id;
                        return (
                          <button
                            key={pol.id}
                            type="button"
                            onClick={() =>
                              onAction({
                                type: 'SET_OCCUPATION_POLICY',
                                provinceId,
                                policy: pol.id,
                              })
                            }
                            className={`py-1.5 px-1 transition-colors ${
                              active
                                ? pol.id === 'exploit'
                                  ? 'bg-[#7f232c] text-white'
                                  : pol.id === 'lenient'
                                    ? 'bg-emerald-800/80 text-white'
                                    : 'bg-[#c59b43] text-[#080c13]'
                                : 'bg-[#0b1019] text-slate-300 hover:bg-white/[0.05]'
                            }`}
                          >
                            {pol.label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={
                        (myCountry.politics?.politicalPower ?? 0) < 10 || myCountry.money < 2500
                      }
                      onClick={() => onAction({ type: 'SUPPRESS_RESISTANCE', provinceId })}
                      className="w-full py-1.5 px-3 rounded-[2px] bg-[#2a1d0f] hover:bg-[#3b2915] border border-[#c59b43]/50 disabled:opacity-40 text-[#f5dfa0] text-[11px] font-semibold transition-colors font-mono-num"
                    >
                      Partizan Bastır (10 SG · 2.5K)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Recruit Hub & Capital Relocation Actions */}
            {isMine && myCountry && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={isRecruitHub}
                  onClick={() => onAction({ type: 'SET_RECRUIT_PROVINCE', provinceId })}
                  className={`w-full px-3 py-2 rounded-[2px] border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                    isRecruitHub
                      ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-300 cursor-default'
                      : 'bg-[#c59b43] hover:bg-[#d6ac53] border-transparent text-[#080c13]'
                  }`}
                >
                  {isRecruitHub ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Aktif Ordu Çıkış Merkezi</span>
                    </>
                  ) : (
                    <>
                      <Flag className="w-3.5 h-3.5 shrink-0" />
                      <span>Ordu Oluşturma Şehri Seç</span>
                    </>
                  )}
                </button>

                {myCountry.capitalFallen &&
                  !myCountry.capitalRelocation &&
                  provinceId !== ownerDisp.capitalProvinceId && (
                    <button
                      type="button"
                      disabled={
                        (myCountry.politics?.politicalPower ?? 0) < 20 || myCountry.money < 6000
                      }
                      onClick={() => onAction({ type: 'RELOCATE_CAPITAL', provinceId })}
                      className="w-full px-3 py-2 rounded-[2px] bg-[#16273c] hover:bg-[#1f3654] border border-sky-400/40 disabled:opacity-40 text-sky-100 text-xs font-semibold flex items-center justify-center gap-2 transition-colors font-mono-num"
                    >
                      <Crown className="w-3.5 h-3.5 text-[#e8c468] shrink-0" />
                      <span>Yeni Başkent Seç (20 SG · 6K · 5g)</span>
                    </button>
                  )}
              </div>
            )}

            {/* Stationed Armies List */}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold pb-1.5 border-b border-white/10">
                Konuşlu Birlikler ({armiesHere.length})
              </div>
              {armiesHere.length === 0 ? (
                <div className="text-[11px] text-slate-500 py-2">
                  {hasHiddenArmies
                    ? 'Bölgedeki yabancı birlikler savaş sisi altında.'
                    : 'Bu bölgede konuşlu ordu yok.'}
                </div>
              ) : (
                <div className="divide-y divide-white/[0.07]">
                  {armiesHere.map((army) => (
                    <button
                      key={army.id}
                      onClick={() => onSelectArmy(army.id)}
                      className="w-full py-2 px-1 hover:bg-white/[0.04] flex items-center justify-between text-left transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CountryFlag countryId={army.countryId} state={state} className="w-5 h-3.5" />
                        <span className="font-medium text-slate-100 truncate">{army.name}</span>
                      </div>
                      <span className="font-mono-num font-bold text-[#c59b43] shrink-0">
                        {getArmyTotal(army.units)}K
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {/* Construction Ledger Tab */}
        {activeTab === 'build' && isMine && myCountry && (
          <div className="space-y-3">
            {ps.constructions.length > 0 && (
              <div className="pb-2 border-b border-[#c59b43]/30 space-y-1">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-[#c59b43]">
                  Süren İnşaatlar
                </div>
                {ps.constructions.map((c) => (
                  <div key={c.id} className="flex justify-between text-[11px] text-amber-100 font-mono-num">
                    <span>{BUILDINGS[c.buildingType].name}</span>
                    <span>{c.daysRemaining}g</span>
                  </div>
                ))}
              </div>
            )}

            <div className="divide-y divide-white/[0.07] border-t border-white/10">
              {BUILDING_LIST.map((id) => {
                const spec = BUILDINGS[id];
                if (spec.requiresPort && !mp.isPort) return null;
                const techLocked = Boolean(
                  spec.requiredTech && !myCountry.researchedTechs.includes(spec.requiredTech)
                );
                const count = ps.buildings[id];
                const dmgCount = Math.min(count, ps.damagedBuildings?.[id] || 0);
                const oneRepairCost = dmgCount > 0 ? getProvinceRepairCost(ps, id) : 0;
                const queued = ps.constructions.filter((c) => c.buildingType === id).length;
                const maxed = count + queued >= spec.maxPerProvince;
                const canAfford = myCountry.money >= spec.cost;

                return (
                  <div
                    key={id}
                    className="py-2 flex items-center justify-between gap-2"
                    title={spec.description}
                  >
                    <div className="min-w-0">
                      <div className="text-slate-100 font-medium truncate">
                        {spec.name}{' '}
                        {dmgCount > 0 && (
                          <span className="text-[10px] font-mono-num text-amber-400">
                            ({dmgCount} hasarlı)
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-num">
                        Seviye {count}/{spec.maxPerProvince} · {spec.buildDays} gün
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {dmgCount > 0 && (
                        <button
                          type="button"
                          disabled={myCountry.money < oneRepairCost}
                          onClick={() =>
                            onAction({
                              type: 'REPAIR_INFRASTRUCTURE',
                              provinceId,
                              buildingType: id,
                            })
                          }
                          className="px-2 py-1 rounded-[2px] border border-[#c59b43]/60 bg-[#2a2112] hover:bg-[#3a2d18] disabled:opacity-35 font-mono-num text-[10px] text-[#f5dfa0] transition-colors"
                        >
                          Onar {formatCompact(oneRepairCost)}
                        </button>
                      )}
                      <button
                        disabled={techLocked || maxed || !canAfford}
                        onClick={() =>
                          onAction({
                            type: 'BUILD_STRUCTURE',
                            provinceId,
                            buildingType: id,
                          })
                        }
                        className="px-2.5 py-1 rounded-[2px] border border-white/15 bg-white/[0.04] hover:border-[#c59b43]/70 hover:text-[#f0d18a] disabled:opacity-35 font-mono-num text-[11px] text-slate-200 transition-colors shrink-0"
                      >
                        {maxed ? 'AZAMİ' : techLocked ? 'KİLİTLİ' : formatCompact(spec.cost)}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Direct March Shortcut */}
        {canMarchHere && armedArmy && (
          <button
            onClick={() => onMarchSelectedArmy(provinceId)}
            className={`w-full py-2 rounded-[2px] font-semibold text-xs flex items-center justify-center gap-2 transition-colors border ${
              rel?.atWar
                ? 'bg-[#7f232c] hover:bg-[#962a34] text-rose-50 border-rose-400/35'
                : 'bg-[#16273c] hover:bg-[#1e3552] text-sky-100 border-sky-400/35'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            {armedArmy.name} ({getArmyTotal(armedArmy.units)}K) Buraya Yürüt
          </button>
        )}

        {/* Quick Declare War */}
        {!isMine && rel && !rel.atWar && myCountry && (
          <button
            disabled={myCountry.diplomacyPoints < 20 || truceLeft > 0}
            onClick={() =>
              onAction({
                type: 'DIPLOMACY_ACTION',
                targetCountryId: ps.controllerId,
                action: 'declare_war',
              })
            }
            className="w-full py-2 rounded-[2px] bg-[#7f232c] hover:bg-[#962a34] disabled:opacity-40 border border-rose-400/35 text-rose-50 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <Swords className="w-3.5 h-3.5" />
            {truceLeft > 0
              ? `Ateşkes Sürüyor (${truceLeft} gün)`
              : `${ownerDisp.name} Ülkesine Savaş İlan Et (20 DP)`}
          </button>
        )}

        {/* Nuke Launch */}
        {!isMine && rel?.atWar && myCountry && myCountry.nukes > 0 && (
          <button
            onClick={() => onAction({ type: 'LAUNCH_NUKE', targetProvinceId: provinceId })}
            className="w-full py-2 rounded-[2px] bg-[#556d1c] hover:bg-[#678522] border border-lime-400/40 text-lime-50 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <Crosshair className="w-3.5 h-3.5" />
            NÜKLEER SALDIRI ({myCountry.nukes} Bomba)
          </button>
        )}
      </div>
    </div>
  );
};
