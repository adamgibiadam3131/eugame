import React from 'react';
import { X, CornerUpLeft, Swords, Shield, AlertTriangle } from 'lucide-react';
import type {
  BattleTacticalChoice,
  ClientAction,
  GameState,
  LandUnitType,
  MapDataStatic,
} from '../../shared/types.ts';
import { LAND_UNITS, TERRAIN_MODIFIERS } from '../../shared/data/units.ts';
import { getCountryDisplay } from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface BattleModalProps {
  battleId: string;
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId?: string | null;
  onAction?: (action: ClientAction) => void;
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

const TACTICAL_OPTIONS: {
  id: BattleTacticalChoice;
  label: string;
  effect: string;
  cls: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'counterattack',
    label: 'Karşı Saldırı',
    effect: '+%26 Güç · +%18 Kayıp Riski',
    cls: 'bg-[#7f232c]/85 hover:bg-[#962a34] border-rose-400/45 text-rose-50',
    icon: Swords,
  },
  {
    id: 'hold_line',
    label: 'Mevzi Tut',
    effect: '+%26 Savunma · -%25 Kayıp',
    cls: 'bg-[#162b44] hover:bg-[#1e3a5c] border-sky-400/45 text-sky-100',
    icon: Shield,
  },
  {
    id: 'tactical_retreat',
    label: 'Kontrollü Çekilme',
    effect: '-%42 Kayıp · Güvenli Çekiliş',
    cls: 'bg-[#2a2112] hover:bg-[#3a2d18] border-[#c59b43]/55 text-[#f5dfa0]',
    icon: CornerUpLeft,
  },
];

export const BattleModal: React.FC<BattleModalProps> = ({
  battleId,
  state,
  mapData,
  playerCountryId,
  onAction,
  onClose,
}) => {
  const battle = state.battles[battleId];
  if (!battle) return null;

  const provStatic = mapData.provinces.find((p) => p.id === battle.provinceId);
  const provName = provStatic?.name || battle.provinceId;
  const provState = state.provinces[battle.provinceId];
  const terrainLabel = provStatic ? TERRAIN_MODIFIERS[provStatic.terrain].label : 'Bölge';

  const atkDisp = getCountryDisplay(state, battle.attackerCountryId);
  const defDisp = getCountryDisplay(state, battle.defenderCountryId);

  const isPlayerAttacker = playerCountryId === battle.attackerCountryId;
  const isPlayerDefender = playerCountryId === battle.defenderCountryId;
  const isParticipant = isPlayerAttacker || isPlayerDefender;

  const currentTactical = isPlayerAttacker
    ? battle.tacticalDecision?.attackerChoice
    : isPlayerDefender
    ? battle.tacticalDecision?.defenderChoice
    : undefined;
  const lastDecisionDay = isPlayerAttacker
    ? battle.tacticalDecision?.attackerDay
    : isPlayerDefender
    ? battle.tacticalDecision?.defenderDay
    : undefined;
  const cooldownLeft =
    lastDecisionDay !== undefined ? Math.max(0, 3 - (state.day - lastDecisionDay)) : 0;

  const playerArmiesInBattle = playerCountryId
    ? [...battle.attacker.armyIds, ...battle.defender.armyIds]
        .map((id) => state.armies[id])
        .filter((a) => a && a.countryId === playerCountryId)
    : [];

  return (
    <div className="fixed inset-x-0 top-13 z-35 flex justify-center px-4 pointer-events-none">
      <div className="animate-panel-in pointer-events-auto w-full max-w-[700px] max-h-[calc(100vh-8rem)] overflow-y-auto cmd-panel rounded-[2px]">
        <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/85 via-white/25 to-[#c59b43]/85" />
        <div className="px-5 py-2.5 bg-[#090d14]/95 border-b border-white/10 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-white leading-none uppercase tracking-wider">
              {provName} Muharebesi
            </h3>
            <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
              Arazi: {terrainLabel}
              {provState ? ` · İstihkam: +${provState.defenseLevel}% · İkmal: %${provState.supplyLevel}` : ''}
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-[2px] border border-white/12 hover:bg-[#7f232c] hover:border-rose-400/50 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Tug-of-War Balance Strip */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <CountryFlag countryId={battle.attackerCountryId} state={state} className="w-9 h-6" />
              <div>
                <div className="text-xs font-bold text-white">{atkDisp.name} · Taarruz</div>
                <div className="font-mono-num text-sm font-bold text-sky-400">
                  {battle.attacker.currentStrength}K{' '}
                  <span className="text-[11px] text-slate-500">
                    / {battle.attacker.initialStrength}K
                  </span>
                </div>
              </div>
            </div>

            <div className="flex-1 max-w-[210px]">
              <div className="h-1.5 bg-[#7f232c]/70 overflow-hidden border border-white/15">
                <div
                  className="h-full bg-[#c59b43] transition-all duration-200"
                  style={{ width: `${Math.round(battle.progress)}%` }}
                />
              </div>
              <div className="text-center font-mono-num text-[11px] text-[#e8c468] mt-1">
                Cephe Dengesi · %{Math.round(battle.progress)}
              </div>
            </div>

            <div className="flex items-center gap-2.5 text-right">
              <div>
                <div className="text-xs font-bold text-white">{defDisp.name} · Savunma</div>
                <div className="font-mono-num text-sm font-bold text-rose-400">
                  {battle.defender.currentStrength}K{' '}
                  <span className="text-[11px] text-slate-500">
                    / {battle.defender.initialStrength}K
                  </span>
                </div>
              </div>
              <CountryFlag countryId={battle.defenderCountryId} state={state} className="w-9 h-6" />
            </div>
          </div>

          {/* Live Mid-Battle Tactical Decision Bar */}
          {onAction && isParticipant && (
            <div className="pb-3 border-b border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-[#c59b43]">
                  Muharebe Taktik Kararı
                </span>
                <span className="font-mono-num text-slate-400">
                  {cooldownLeft > 0
                    ? `Sonraki karar: ${cooldownLeft} gün`
                    : currentTactical
                    ? `Aktif Taktik: ${
                        TACTICAL_OPTIONS.find((t) => t.id === currentTactical)?.label
                      }`
                    : 'Risk ve ödül seçin'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {TACTICAL_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const isActive = currentTactical === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={cooldownLeft > 0}
                      onClick={() =>
                        onAction({
                          type: 'BATTLE_TACTICAL_CHOICE',
                          battleId: battle.id,
                          choice: opt.id,
                        })
                      }
                      className={`px-2.5 py-2 rounded-[2px] border text-left transition-colors disabled:opacity-45 ${
                        isActive ? 'ring-1 ring-[#e8c468] ' : ''
                      }${opt.cls}`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </div>
                      <div className="text-[10px] opacity-85 font-mono-num mt-0.5">{opt.effect}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Comparative Report Table */}
          <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x divide-white/10 gap-4 sm:gap-0 text-xs">
            {[
              { side: battle.attacker, label: 'Taarruz Etkenleri & Zayiat', pad: 'sm:pr-5' },
              { side: battle.defender, label: 'Savunma Etkenleri & Zayiat', pad: 'sm:pl-5' },
            ].map(({ side, label, pad }, idx) => (
              <div key={idx} className={`${pad} space-y-2.5`}>
                <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 border-b border-white/10 pb-1 flex items-center justify-between">
                  <span>{label}</span>
                  {side.tacticalLabel && (
                    <span className="text-[#e8c468] normal-case tracking-normal">
                      {side.tacticalLabel}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-400 space-y-1">
                  <div className="flex justify-between">
                    <span>Komutan</span>
                    <span className="text-[#e8c468] font-medium">{side.commanderName || 'Yok'}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono-num pt-1 text-slate-300">
                    <span>Teknoloji: +{side.modifiers.techBonus}%</span>
                    <span>Komutan: +{side.modifiers.commanderBonus}%</span>
                    <span>
                      Arazi:{' '}
                      {side.modifiers.terrainBonus >= 0
                        ? `+${side.modifiers.terrainBonus}%`
                        : `${side.modifiers.terrainBonus}%`}
                    </span>
                    <span>Hava: +{side.modifiers.airSupport}%</span>
                    <span>İkmal: %{side.modifiers.supplyPenalty}</span>
                    {side.entrenchmentBonus ? (
                      <span className="text-emerald-300">Siper: +{side.entrenchmentBonus}%</span>
                    ) : null}
                  </div>

                  {side.counterBreakdown && (
                    <div className="pt-1.5 border-t border-white/[0.06] grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono-num text-[10px] text-sky-300">
                      {side.counterBreakdown.antitankBonus > 0 && (
                        <span>Anti-Tank: +{side.counterBreakdown.antitankBonus}%</span>
                      )}
                      {side.counterBreakdown.artilleryBonus > 0 && (
                        <span>Topçu Desteği: +{side.counterBreakdown.artilleryBonus}%</span>
                      )}
                      {side.counterBreakdown.armorBreakthrough > 0 && (
                        <span>Zırhlı Yarma: +{side.counterBreakdown.armorBreakthrough}%</span>
                      )}
                      {side.counterBreakdown.aaIntercept > 0 && (
                        <span>Uçaksavar: -{side.counterBreakdown.aaIntercept}% Hava</span>
                      )}
                    </div>
                  )}

                  {((side.encirclementPenalty || 0) > 0 || (side.ammoPenalty || 0) > 0) && (
                    <div className="pt-1 flex flex-wrap gap-x-3 text-[10px] font-mono-num text-rose-400">
                      {(side.encirclementPenalty || 0) > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Kuşatma: -{side.encirclementPenalty}%
                        </span>
                      )}
                      {(side.ammoPenalty || 0) > 0 && (
                        <span>Cephane Kıtlığı: -{side.ammoPenalty}%</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="pt-2 border-t border-white/[0.07]">
                  <div className="text-[10px] text-rose-300 font-semibold uppercase tracking-wider mb-1">
                    Verilen Zayiat
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-mono-num text-[11px]">
                    {UNIT_ORDER.map((ut) => {
                      const loss = side.casualties[ut];
                      if (loss === 0) return null;
                      return (
                        <div key={ut} className="text-slate-300">
                          {LAND_UNITS[ut].name.replace(' (1K)', '')}:{' '}
                          <span className="text-rose-400">-{loss}K</span>
                        </div>
                      );
                    })}
                    {UNIT_ORDER.every((ut) => side.casualties[ut] === 0) && (
                      <div className="col-span-2 text-slate-500">Henüz zayiat raporlanmadı</div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Retreat Action Bar */}
          {onAction && playerArmiesInBattle.length > 0 && (
            <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                Cephede {playerArmiesInBattle.length} birliğiniz çarpışıyor
              </span>
              <div className="flex flex-wrap gap-2">
                {playerArmiesInBattle.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => onAction({ type: 'RETREAT_ARMY', armyId: a.id })}
                    className="px-3 py-1.5 rounded-[2px] bg-[#7f232c] hover:bg-[#962a34] border border-rose-400/35 text-rose-50 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <CornerUpLeft className="w-3.5 h-3.5" />
                    {a.name} Geri Çek
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

