import React, { useState } from 'react';
import { X, Navigation, GitFork, Combine, Star, Lock, CornerUpLeft, MapPin, AlertTriangle } from 'lucide-react';
import type { ClientAction, GameState, LandUnitType, MapDataStatic } from '../../shared/types.ts';
import { COUNTRIES } from '../../shared/data/countries.ts';
import { LAND_UNITS } from '../../shared/data/units.ts';
import { COMMANDER_TRAIT_META, getCommandersForCountry } from '../../shared/data/commanders.ts';
import {
  getArmyTotal,
  getCommanderEffectiveTraits,
  getCountryDisplay,
} from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';
import { CommanderPortrait } from './CommanderPortrait.tsx';
import { LandUnitSvg } from './UnitIcons.tsx';

interface ArmyDetailModalProps {
  armyId: string;
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string | null;
  isTargeting: boolean;
  onStartTargeting: (armyId: string) => void;
  onCancelTargeting: () => void;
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

export const ArmyDetailModal: React.FC<ArmyDetailModalProps> = ({
  armyId,
  state,
  mapData,
  playerCountryId,
  isTargeting,
  onStartTargeting,
  onCancelTargeting,
  onAction,
  onClose,
}) => {
  const [tab, setTab] = useState<'info' | 'commanders'>('info');
  const army = state.armies[armyId];
  if (!army) return null;

  const isMine = army.countryId === playerCountryId;
  const provStatic = mapData.provinces.find((p) => p.id === army.provinceId);
  const provName = provStatic?.name || army.provinceId;
  const destName =
    army.path.length > 0
      ? mapData.provinces.find((p) => p.id === army.path[army.path.length - 1])?.name ||
        army.path[army.path.length - 1]
      : null;

  const total = getArmyTotal(army.units);
  const country = state.countries[army.countryId];
  const ownerDisp = getCountryDisplay(state, army.countryId);
  const cmdPool = getCommandersForCountry(army.countryId, COUNTRIES[army.countryId]?.region);
  const currentCmd = army.commanderId ? cmdPool.find((c) => c.id === army.commanderId) : null;
  const currentCmdState = army.commanderId ? country?.commanders[army.commanderId] : null;

  const sameProvOwnArmies = Object.values(state.armies).filter(
    (a) => a.countryId === army.countryId && a.provinceId === army.provinceId && !a.inBattleId
  ).length;

  return (
    <div className="animate-panel-in fixed right-3 sm:right-15 top-13 z-35 w-[380px] sm:w-[410px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100vh-9.5rem)] flex flex-col cmd-panel rounded-[2px] overflow-hidden text-slate-100">
      <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/85 via-[#c59b43]/25 to-transparent shrink-0" />

      {/* Dispatch Header */}
      <div className="px-4 py-2.5 bg-[#090d14]/95 border-b border-white/10 flex items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <CountryFlag countryId={army.countryId} state={state} className="w-8 h-5 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <h3 className="font-display text-lg font-bold text-white leading-none truncate">
                {army.name}
              </h3>
              <span className="font-mono-num text-xs font-bold text-[#c59b43] shrink-0">
                {total}K
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 truncate">
              <span>{ownerDisp.name}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-0.5 text-slate-300">
                <MapPin className="w-3 h-3 text-[#c59b43]" />
                {provName}
              </span>
              {destName && <span className="text-sky-300 truncate">→ {destName}</span>}
              {army.isRetreating && <span className="text-amber-300">· Çekiliyor</span>}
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

      {/* Underline Tab Switch */}
      {isMine && (
        <div className="px-4 bg-[#0b1019] border-b border-white/10 flex gap-6 shrink-0">
          <button
            type="button"
            onClick={() => setTab('info')}
            className={`py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'info'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Birlik & Harekat
          </button>
          <button
            type="button"
            onClick={() => setTab('commanders')}
            className={`py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
              tab === 'commanders'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Star className="w-3.5 h-3.5" />
            <span>Komutan Atama</span>
          </button>
        </div>
      )}

      {/* Content */}
      <div className="p-4 overflow-y-auto space-y-4 text-xs">
        {(!isMine || tab === 'info') && (
          <>
            {isMine && !army.inBattleId && (
              <p className="text-[11px] text-slate-400 leading-snug border-b border-white/[0.07] pb-2.5">
                Bu birlik şu an emir bekliyor; haritada kendi şehirlerinize, müttefik topraklara veya düşmana tıklayarak yürütebilirsiniz.
              </p>
            )}

            {/* Unit Ledger Table */}
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-1.5">
                Kuvvet Mevcudu
              </div>
              <div className="grid grid-cols-2 divide-x divide-white/[0.07] border-y border-white/10">
                <div className="divide-y divide-white/[0.06] pr-3">
                  {UNIT_ORDER.slice(0, 3).map((ut) => {
                    const cnt = army.units[ut];
                    if (cnt === 0 && ut !== 'infantry') return null;
                    return (
                      <div key={ut} className="py-1.5 flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5 text-slate-200 truncate">
                          <LandUnitSvg type={ut} className="w-3.5 h-3.5 shrink-0" />
                          {LAND_UNITS[ut].name.replace(' (1K)', '')}
                        </span>
                        <span className="font-mono-num font-bold text-[#e8c468]">{cnt}K</span>
                      </div>
                    );
                  })}
                </div>
                <div className="divide-y divide-white/[0.06] pl-3">
                  {UNIT_ORDER.slice(3).map((ut) => {
                    const cnt = army.units[ut];
                    if (cnt === 0) return null;
                    return (
                      <div key={ut} className="py-1.5 flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5 text-slate-200 truncate">
                          <LandUnitSvg type={ut} className="w-3.5 h-3.5 shrink-0" />
                          {LAND_UNITS[ut].name.replace(' (1K)', '')}
                        </span>
                        <span className="font-mono-num font-bold text-[#e8c468]">{cnt}K</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {army.encircled && (
              <div className="px-3 py-2 rounded-[2px] bg-[#3b0d16]/85 border border-rose-500/50 text-rose-200 text-[11px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-rose-300">KUŞATILMIŞ BİRLİK</div>
                  <div>İkmal hattı kesik — günlük insan gücü erimesi, moral ve cephane kaybı yaşanıyor.</div>
                </div>
              </div>
            )}

            {/* Readiness Gauges */}
            <div className="space-y-2 border-b border-white/10 pb-3.5">
              {[
                { label: 'Moral', val: army.morale, bar: army.morale >= 60 ? 'bg-emerald-500' : 'bg-rose-500', text: 'text-emerald-400' },
                { label: 'İkmal', val: army.supply, bar: army.supply >= 50 ? 'bg-sky-400' : 'bg-rose-500', text: army.supply >= 50 ? 'text-sky-300' : 'text-rose-400' },
                { label: 'Cephane', val: army.ammo ?? 100, bar: (army.ammo ?? 100) >= 40 ? 'bg-amber-400' : 'bg-rose-500', text: (army.ammo ?? 100) >= 40 ? 'text-amber-300' : 'text-rose-400' },
                { label: 'Tahkimat (Siper)', val: Math.round(((army.entrenchment ?? 0) / 40) * 100), displayText: `+${Math.round(army.entrenchment ?? 0)}%`, bar: 'bg-teal-400', text: 'text-teal-300' },
                { label: 'Harbe Hazırlık', val: army.readiness ?? 85, bar: 'bg-[#c59b43]', text: 'text-[#e8c468]' },
                { label: 'Tecrübe', val: army.experience, bar: 'bg-amber-300', text: 'text-amber-200' },
              ].map((g) => (
                <div key={g.label}>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">{g.label}</span>
                    <span className={`font-mono-num font-semibold ${g.text}`}>
                      {g.displayText || `%${Math.round(g.val)}`}
                    </span>
                  </div>
                  <div className="h-[3px] bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full transition-all ${g.bar}`}
                      style={{ width: `${Math.min(100, Math.max(0, g.val))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Frontline Assignment */}
            {isMine && Object.values(state.frontlines || {}).some((f) => f.countryId === playerCountryId) && (
              <div className="border-b border-white/10 pb-3.5 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                  Cephe Hattı Görevlendirmesi
                </div>
                <select
                  value={army.frontlineId || ''}
                  onChange={(e) =>
                    onAction({
                      type: 'ASSIGN_ARMY_FRONTLINE',
                      armyId: army.id,
                      frontlineId: e.target.value || null,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100 focus:outline-none focus:border-[#c59b43]"
                >
                  <option value="">Serbest Ordu (Cephe Dışı)</option>
                  {Object.values(state.frontlines || {})
                    .filter((f) => f.countryId === playerCountryId)
                    .map((fl) => (
                      <option key={fl.id} value={fl.id}>
                        {getCountryDisplay(state, fl.enemyCountryId).name} Cephesi ({fl.order.toUpperCase()})
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* Assigned Commander Row */}
            <div className="border-b border-white/10 pb-3.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                  Komutanlık
                </span>
                {isMine && (
                  <button
                    type="button"
                    onClick={() => setTab('commanders')}
                    className="text-[11px] font-semibold text-[#c59b43] hover:text-[#e8c468] transition-colors"
                  >
                    {currentCmd ? 'Komutan Değiştir →' : 'Komutan Ata →'}
                  </button>
                )}
              </div>
              {currentCmd ? (
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CommanderPortrait commander={currentCmd} className="w-10 h-10 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {currentCmd.name}{' '}
                        <span className="text-[10px] font-mono-num text-[#c59b43]">
                          Sv.{currentCmdState?.level || 1}
                        </span>
                        {((currentCmdState?.battlesWon || 0) > 0 || (currentCmdState?.battlesLost || 0) > 0) && (
                          <span className="text-[10px] font-mono-num text-slate-400 ml-1.5">
                            {currentCmdState?.battlesWon || 0}G/{currentCmdState?.battlesLost || 0}M
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                        +{Math.round(currentCmd.attackBonus * 100)}% Saldırı · +
                        {Math.round(currentCmd.defenseBonus * 100)}% Savunma · +
                        {Math.round(currentCmd.tankBonus * 100)}% Zırhlı
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {getCommanderEffectiveTraits(currentCmd, currentCmdState).map((tid) => {
                          const meta = COMMANDER_TRAIT_META[tid];
                          if (!meta) return null;
                          const toneCls =
                            meta.tone === 'positive'
                              ? 'border-emerald-400/35 text-emerald-300'
                              : meta.tone === 'negative'
                              ? 'border-rose-400/35 text-rose-300'
                              : 'border-amber-400/35 text-amber-300';
                          return (
                            <span
                              key={tid}
                              title={meta.description}
                              className={`px-1 py-0.5 rounded-[2px] border text-[9px] font-semibold cursor-help ${toneCls}`}
                            >
                              {meta.name}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  {isMine && (
                    <button
                      type="button"
                      onClick={() =>
                        onAction({
                          type: 'ASSIGN_COMMANDER',
                          commanderId: currentCmd.id,
                          armyId: null,
                        })
                      }
                      className="px-2 py-1 rounded-[2px] border border-white/15 hover:bg-[#7f232c] text-[10px] font-semibold text-slate-300 hover:text-white shrink-0 transition-colors"
                    >
                      Geri Al
                    </button>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500">
                  {isMine
                    ? 'Bu orduya henüz komutan atanmamış.'
                    : 'Tespit edilen komutan yok.'}
                </div>
              )}
            </div>

            {/* Command Actions */}
            {isMine && (
              <div className="space-y-2">
                {army.inBattleId ? (
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'RETREAT_ARMY', armyId: army.id })}
                    className="w-full py-2 rounded-[2px] bg-[#7f232c] hover:bg-[#962a34] border border-rose-400/35 text-rose-50 font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <CornerUpLeft className="w-3.5 h-3.5" />
                    Taktik Geri Çekilme Emri
                  </button>
                ) : isTargeting ? (
                  <button
                    type="button"
                    onClick={onCancelTargeting}
                    className="w-full py-2 rounded-[2px] bg-[#2a2112] border border-[#c59b43] text-[#f0d18a] font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    Haritada Hedef Seçiliyor · İptal Et
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onStartTargeting(army.id)}
                    className="w-full py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[#080c13] font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    Haritada Hedef Bölge Belirle
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={total < 2 || Boolean(army.inBattleId)}
                    onClick={() => onAction({ type: 'SPLIT_ARMY', armyId: army.id })}
                    className="py-1.5 rounded-[2px] border border-white/15 bg-white/[0.03] hover:border-[#c59b43]/60 disabled:opacity-35 font-semibold text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <GitFork className="w-3.5 h-3.5 text-slate-300" />
                    İkiye Böl
                  </button>
                  <button
                    type="button"
                    disabled={sameProvOwnArmies < 2 || Boolean(army.inBattleId)}
                    onClick={() => onAction({ type: 'MERGE_ARMIES', provinceId: army.provinceId })}
                    className="py-1.5 rounded-[2px] border border-white/15 bg-white/[0.03] hover:border-[#c59b43]/60 disabled:opacity-35 font-semibold text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Combine className="w-3.5 h-3.5 text-[#c59b43]" />
                    Birleştir ({sameProvOwnArmies})
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Commanders Ledger */}
        {isMine && country && tab === 'commanders' && (
          <div>
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                Subay ve Mareşal Kadrosu
              </span>
              <span className="font-mono-num text-[11px] font-bold text-[#c59b43]">
                {Math.floor(country.diplomacyPoints)} DP Mevcut
              </span>
            </div>

            <div className="divide-y divide-white/[0.07]">
              {cmdPool.map((cmd) => {
                const cs = country.commanders[cmd.id] || {
                  id: cmd.id,
                  unlocked: false,
                  assignedArmyId: null,
                  level: 1,
                  xp: 0,
                };
                const isAssignedHere = army.commanderId === cmd.id;
                const assignedElsewhere =
                  cs.assignedArmyId && cs.assignedArmyId !== army.id
                    ? state.armies[cs.assignedArmyId]
                    : null;
                const canUnlock = country.diplomacyPoints >= cmd.unlockCost;

                const traits = getCommanderEffectiveTraits(cmd, cs);

                return (
                  <div
                    key={cmd.id}
                    className={`py-2.5 flex items-center justify-between gap-2.5 ${
                      isAssignedHere ? 'bg-[#1c170d]/70 px-2 -mx-2' : ''
                    } ${!cs.unlocked ? 'opacity-80' : ''}`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <CommanderPortrait commander={cmd} className="w-10 h-10 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">{cmd.name}</span>
                          {cs.unlocked && (
                            <span className="text-[10px] font-mono-num text-[#c59b43] shrink-0">
                              Sv.{cs.level}
                            </span>
                          )}
                          {((cs.battlesWon || 0) > 0 || (cs.battlesLost || 0) > 0) && (
                            <span className="text-[9px] font-mono-num text-slate-400 shrink-0">
                              {cs.battlesWon || 0}G/{cs.battlesLost || 0}M
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">{cmd.title}</div>
                        <div className="text-[10px] font-mono-num text-slate-300 mt-0.5">
                          +{Math.round(cmd.attackBonus * 100)}% Sal · +{Math.round(cmd.defenseBonus * 100)}% Sav · +{Math.round(cmd.tankBonus * 100)}% Tank
                        </div>
                        {traits.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {traits.map((tid) => {
                              const meta = COMMANDER_TRAIT_META[tid];
                              if (!meta) return null;
                              const toneCls =
                                meta.tone === 'positive'
                                  ? 'border-emerald-400/35 text-emerald-300'
                                  : meta.tone === 'negative'
                                  ? 'border-rose-400/35 text-rose-300'
                                  : 'border-amber-400/35 text-amber-300';
                              return (
                                <span
                                  key={tid}
                                  title={meta.description}
                                  className={`px-1 py-0.5 rounded-[2px] border text-[9px] font-semibold cursor-help ${toneCls}`}
                                >
                                  {meta.name}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        {assignedElsewhere && (
                          <div className="text-[10px] text-amber-300/90 mt-0.5 truncate">
                            Görevli: {assignedElsewhere.name}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {!cs.unlocked ? (
                        <button
                          type="button"
                          disabled={!canUnlock}
                          onClick={() => onAction({ type: 'UNLOCK_COMMANDER', commanderId: cmd.id })}
                          className="px-2.5 py-1.5 rounded-[2px] border border-white/15 bg-white/[0.04] hover:border-[#c59b43]/70 disabled:opacity-35 text-[11px] font-mono-num font-semibold text-slate-200 flex items-center gap-1 transition-colors"
                        >
                          <Lock className="w-3 h-3 text-[#c59b43]" />
                          <span>{cmd.unlockCost} DP</span>
                        </button>
                      ) : isAssignedHere ? (
                        <button
                          type="button"
                          onClick={() =>
                            onAction({
                              type: 'ASSIGN_COMMANDER',
                              commanderId: cmd.id,
                              armyId: null,
                            })
                          }
                          className="px-2.5 py-1.5 rounded-[2px] bg-[#7f232c]/80 hover:bg-[#962a34] border border-rose-400/35 text-[11px] font-semibold text-white transition-colors"
                        >
                          Geri Al
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onAction({
                              type: 'ASSIGN_COMMANDER',
                              commanderId: cmd.id,
                              armyId: army.id,
                            })
                          }
                          className="px-3 py-1.5 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[11px] font-bold text-[#080c13] transition-colors"
                        >
                          {assignedElsewhere ? 'Aktar' : 'Ata'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
