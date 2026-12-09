import React, { useState } from 'react';
import { CheckCircle2, Flag, Lock, Plus, Star, Users } from 'lucide-react';
import type { ClientAction, GameState, LandUnitType, MapDataStatic } from '../../../shared/types.ts';
import { LAND_UNITS } from '../../../shared/data/units.ts';
import { COUNTRIES } from '../../../shared/data/countries.ts';
import { COMMANDER_TRAIT_META, getCommandersForCountry } from '../../../shared/data/commanders.ts';
import {
  formatCompact,
  getArmyTotal,
  getCommanderEffectiveTraits,
  getCountryDisplay,
} from '../../../shared/utils/gameHelpers.ts';
import { LandUnitSvg } from '../UnitIcons.tsx';
import { CommanderPortrait } from '../CommanderPortrait.tsx';
import { PanelShell } from './PanelShell.tsx';

interface ArmyPanelProps {
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string;
  onAction: (action: ClientAction) => void;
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

export const ArmyPanel: React.FC<ArmyPanelProps> = ({
  state,
  mapData,
  playerCountryId,
  onAction,
  onClose,
}) => {
  const [tab, setTab] = useState<'units' | 'commanders'>('units');
  const country = state.countries[playerCountryId];
  const staticCountry = COUNTRIES[playerCountryId];
  if (!country) return null;

  const display = getCountryDisplay(state, playerCountryId);
  const ownedProvs = Object.values(state.provinces)
    .filter((p) => p.controllerId === playerCountryId)
    .map((p) => ({
      id: p.id,
      name: mapData.provinces.find((mp) => mp.id === p.id)?.name || p.id,
      isCapital: p.id === display.capitalProvinceId,
    }))
    .sort((a, b) => (a.isCapital ? -1 : b.isCapital ? 1 : a.name.localeCompare(b.name)));

  const effectiveRecruitId =
    country.recruitProvinceId && state.provinces[country.recruitProvinceId]?.controllerId === playerCountryId
      ? country.recruitProvinceId
      : ownedProvs[0]?.id || '';

  const myArmies = Object.values(state.armies).filter((a) => a.countryId === playerCountryId);
  const counts: Record<LandUnitType, number> = {
    infantry: 0,
    tank: 0,
    antitank: 0,
    artillery: 0,
    motorized: 0,
    antiair: 0,
  };
  for (const a of myArmies) {
    for (const ut of UNIT_ORDER) counts[ut] += a.units[ut];
  }
  const queuedCounts: Record<LandUnitType, number> = {
    infantry: 0,
    tank: 0,
    antitank: 0,
    artillery: 0,
    motorized: 0,
    antiair: 0,
  };
  for (const q of country.trainingQueue) {
    queuedCounts[q.unitType] += Math.max(1, q.amount || 1);
  }
  const totalQueuedK = country.trainingQueue.reduce((s, q) => s + Math.max(1, q.amount || 1), 0);

  const commanders = getCommandersForCountry(playerCountryId, staticCountry?.region);
  const demilLeft =
    country.demilitarizedUntilDay && state.day < country.demilitarizedUntilDay
      ? country.demilitarizedUntilDay - state.day
      : 0;
  const isDemilitarized = demilLeft > 0;

  return (
    <PanelShell
      title="Kara Kuvvetleri ve Komuta Heyeti"
      helpText="1K (1.000 asker) gruplar halinde birlik eğitebilir, çıkış şehrini belirleyebilir, seferberlik ilan edebilir ve komutanların kilidini açarak ordularınıza atayabilirsiniz."
      onClose={onClose}
    >
      {/* Underline Tabs */}
      <div className="flex items-center gap-1 mb-4 border-b border-white/12">
        <button
          type="button"
          onClick={() => setTab('units')}
          className={`px-4 py-2 text-xs font-bold uppercase tracking-wide border-b-2 transition-colors whitespace-nowrap ${
            tab === 'units'
              ? 'border-[#c59b43] text-[#f0d18a]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Kara Birimleri ({Object.values(counts).reduce((a, b) => a + b, 0)}K)
        </button>
        <button
          type="button"
          onClick={() => setTab('commanders')}
          className={`px-4 py-2 text-xs font-bold uppercase tracking-wide border-b-2 transition-colors whitespace-nowrap ${
            tab === 'commanders'
              ? 'border-[#c59b43] text-[#f0d18a]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Komutanlar ({Object.values(country.commanders).filter((c) => c.unlocked).length}/
          {commanders.length})
        </button>
      </div>

      {tab === 'units' ? (
        <div className="space-y-4">
          {/* Rally / Recruit Spawn City Bar */}
          <div className="px-4 py-2.5 rounded-[2px] bg-[#080c13] border border-white/12 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Flag className="w-4 h-4 text-[#c59b43] shrink-0" />
              <div>
                <div className="text-xs font-bold text-slate-100">
                  Ordu Oluşturma Merkezi
                </div>
                <div className="text-[11px] text-slate-400">
                  Yeni eğitilen tüm birlikler bu şehirde toplanır.
                </div>
              </div>
            </div>
            <select
              value={effectiveRecruitId}
              onChange={(e) =>
                onAction({ type: 'SET_RECRUIT_PROVINCE', provinceId: e.target.value })
              }
              className="px-3 py-1.5 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs font-semibold text-white focus:outline-none focus:border-[#c59b43]"
            >
              {ownedProvs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.isCapital ? '★' : ''}
                </option>
              ))}
            </select>
          </div>

          {isDemilitarized && (
            <div className="px-4 py-2 rounded-[2px] border border-amber-400/35 bg-[#1b1408] text-xs text-amber-200 font-mono-num">
              Silahsızlanma Şartı Aktif: Barış antlaşması gereği {demilLeft} gün boyunca yeni birlik eğitilemez.
            </div>
          )}

          {/* Unit Recruitment Ledger */}
          <div className="divide-y divide-white/[0.07] border border-white/12 bg-[#080c13] rounded-[2px]">
            {UNIT_ORDER.map((ut) => {
              const spec = LAND_UNITS[ut];
              const unlocked = !spec.requiredTech || country.researchedTechs.includes(spec.requiredTech);
              const canAfford = country.money >= spec.moneyCost && country.manpower >= spec.manpowerCost;
              const qCount = queuedCounts[ut];

              return (
                <div
                  key={ut}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-2.5 ${
                    !unlocked ? 'opacity-50' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-[200px]">
                    <div className="w-9 h-9 rounded-[2px] bg-white/[0.03] border border-white/10 flex items-center justify-center shrink-0">
                      <LandUnitSvg type={ut} className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-100">{spec.name}</div>
                      <div className="text-[11px] text-slate-400">{spec.description}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="font-mono-num text-xs font-bold text-slate-100">
                        {counts[ut]}K{' '}
                        {qCount > 0 && (
                          <span className="text-[#e2bd6b]">+{qCount}K eğitimde</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-num">
                        Bakım: -{spec.dailyUpkeep}/g · {spec.trainDays}g
                      </div>
                    </div>

                    {unlocked ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {([1, 5, 10] as const).map((amt) => {
                          const canAffordAmt =
                            country.money >= spec.moneyCost * amt &&
                            country.manpower >= spec.manpowerCost * amt;
                          return (
                            <button
                              key={amt}
                              type="button"
                              disabled={!canAffordAmt || isDemilitarized}
                              title={`${amt}K ${spec.name} eğit (${formatCompact(spec.moneyCost * amt)} · ${amt}K İnsangücü)`}
                              onClick={() =>
                                onAction({
                                  type: 'RECRUIT_UNIT',
                                  unitType: ut,
                                  provinceId: effectiveRecruitId || undefined,
                                  amount: amt,
                                })
                              }
                              className={`px-2.5 py-1.5 rounded-[2px] text-xs font-bold font-mono-num transition-colors whitespace-nowrap ${
                                amt === 1
                                  ? 'bg-[#c59b43] hover:bg-[#d6ac52] disabled:bg-white/[0.04] disabled:text-slate-500 text-[#080c13] flex items-center gap-1'
                                  : 'bg-[#162030] hover:bg-[#1e2d44] border border-white/15 hover:border-[#c59b43]/60 disabled:opacity-35 text-[#f0d18a]'
                              }`}
                            >
                              {amt === 1 ? (
                                <>
                                  <Plus className="w-3 h-3" />
                                  <span>1K</span>
                                  <span className="text-[10px] opacity-80">
                                    ({formatCompact(spec.moneyCost)})
                                  </span>
                                </>
                              ) : (
                                `+${amt}K`
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="px-3 py-1.5 rounded-[2px] border border-white/10 text-[11px] text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
                        <Lock className="w-3.5 h-3.5" />
                        Araştırma Gerekli
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mobilization & Upkeep Strip */}
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px]">
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#c59b43]" />
                  Seferberlik Takviyesi
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  İnsan gücü havuzuna +10K yedek asker ekler.
                </div>
              </div>
              <button
                type="button"
                disabled={country.money < 12000}
                onClick={() => onAction({ type: 'BUY_MANPOWER_CAMPAIGN' })}
                className="px-3.5 py-1.5 rounded-[2px] bg-[#162030] hover:bg-[#1e2d44] border border-white/15 disabled:opacity-40 text-slate-100 text-xs font-semibold whitespace-nowrap transition-colors font-mono-num"
              >
                +10K Kazan (12K)
              </button>
            </div>

            <div className="p-3.5 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-200">Askerî Bakım Yükü</div>
                <div className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
                  Aktif Ordu: {myArmies.length} · Eğitim Sırası: {totalQueuedK}K ({country.trainingQueue.length})
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono-num text-sm font-bold text-rose-400">
                  -{formatCompact(country.economy.armyUpkeep)} / gün
                </div>
                <div className="text-[10px] text-slate-400">Toplam Kara Gideri</div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.07] border border-white/12 bg-[#080c13] rounded-[2px]">
          {commanders.map((cmd) => {
            const cState = country.commanders[cmd.id] || {
              id: cmd.id,
              unlocked: false,
              assignedArmyId: null,
              level: 1,
              xp: 0,
            };
            const assignedArmy = cState.assignedArmyId ? state.armies[cState.assignedArmyId] : null;
            const canUnlock = country.diplomacyPoints >= cmd.unlockCost;
            const traits = getCommanderEffectiveTraits(cmd, cState);
            const wins = cState.battlesWon || 0;
            const losses = cState.battlesLost || 0;

            return (
              <div
                key={cmd.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 px-4 py-3"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <CommanderPortrait commander={cmd} className="w-14 h-14 shrink-0" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-lg font-bold text-white">{cmd.name}</span>
                      {cmd.isLegacy && (
                        <span className="text-[10px] font-medium text-[#e2bd6b]">· Tarihî</span>
                      )}
                      {cState.unlocked && (
                        <span className="text-[11px] text-slate-300 font-mono-num flex items-center gap-0.5">
                          <Star className="w-3 h-3 text-[#c59b43]" /> Sv.{cState.level}
                        </span>
                      )}
                      {(wins > 0 || losses > 0) && (
                        <span className="text-[10px] font-mono-num text-slate-400">
                          · {wins}G / {losses}M
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">{cmd.title}</div>
                    {cmd.bio && (
                      <div className="text-[11px] text-slate-400/90 mt-0.5 leading-snug max-w-xl">
                        {cmd.bio}
                      </div>
                    )}
                    {traits.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {traits.map((tid) => {
                          const meta = COMMANDER_TRAIT_META[tid];
                          if (!meta) return null;
                          const toneCls =
                            meta.tone === 'positive'
                              ? 'border-emerald-400/35 bg-emerald-950/30 text-emerald-300'
                              : meta.tone === 'negative'
                              ? 'border-rose-400/35 bg-rose-950/30 text-rose-300'
                              : 'border-amber-400/35 bg-amber-950/25 text-amber-300';
                          return (
                            <span
                              key={tid}
                              title={meta.description}
                              className={`px-1.5 py-0.5 rounded-[2px] border text-[10px] font-semibold cursor-help ${toneCls}`}
                            >
                              {meta.name}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono-num mt-1.5">
                      <span className="text-emerald-400">+{Math.round(cmd.attackBonus * 100)}% Saldırı</span>
                      <span className="text-sky-400">+{Math.round(cmd.defenseBonus * 100)}% Savunma</span>
                      <span className="text-[#e2bd6b]">+{Math.round(cmd.tankBonus * 100)}% Tank</span>
                      <span className="text-slate-300">+{Math.round(cmd.infantryBonus * 100)}% Piyade</span>
                      <span className="text-slate-400">+{Math.round(cmd.xpBonus * 100)}% XP</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!cState.unlocked ? (
                    <button
                      type="button"
                      disabled={!canUnlock}
                      onClick={() => onAction({ type: 'UNLOCK_COMMANDER', commanderId: cmd.id })}
                      className="px-3.5 py-1.5 rounded-[2px] bg-[#162030] hover:bg-[#1e2d44] border border-white/15 disabled:opacity-40 text-slate-100 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Kilidi Aç</span>
                      <span className="font-mono-num text-[#e2bd6b]">{cmd.unlockCost} DP</span>
                    </button>
                  ) : (
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="text-[11px] text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {assignedArmy
                          ? `Görevli: ${assignedArmy.name} (${getArmyTotal(assignedArmy.units)}K)`
                          : 'Atanmaya Hazır'}
                      </div>
                      <select
                        value={cState.assignedArmyId || ''}
                        onChange={(e) =>
                          onAction({
                            type: 'ASSIGN_COMMANDER',
                            commanderId: cmd.id,
                            armyId: e.target.value || null,
                          })
                        }
                        className="px-2.5 py-1 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100 focus:outline-none focus:border-[#c59b43]"
                      >
                        <option value="">Orduya Ata (Boşta)</option>
                        {myArmies.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({getArmyTotal(a.units)}K)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PanelShell>
  );
};
