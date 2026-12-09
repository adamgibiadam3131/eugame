import React, { useState } from 'react';
import { ArrowUpCircle, Lock, Plane } from 'lucide-react';
import type { AirMissionType, AirUnitType, ClientAction, GameState, MapDataStatic } from '../../../shared/types.ts';
import { AIR_UNITS } from '../../../shared/data/units.ts';
import { formatCompact, getRelation } from '../../../shared/utils/gameHelpers.ts';
import { AirUnitSvg } from '../UnitIcons.tsx';
import { PanelShell } from './PanelShell.tsx';

interface AirForcePanelProps {
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string;
  onAction: (action: ClientAction) => void;
  onClose: () => void;
}

const AIR_TYPES: AirUnitType[] = ['fighter', 'cas', 'bomber', 'recon'];

export const AirForcePanel: React.FC<AirForcePanelProps> = ({
  state,
  mapData,
  playerCountryId,
  onAction,
  onClose,
}) => {
  const country = state.countries[playerCountryId];
  const ownedAirbases = Object.values(state.provinces).filter(
    (p) => p.controllerId === playerCountryId && p.buildings.airbase > 0
  );
  const [selectedBaseId, setSelectedBaseId] = useState<string>(ownedAirbases[0]?.id || '');
  if (!country) return null;

  const activeBase = ownedAirbases.find((b) => b.id === selectedBaseId) || ownedAirbases[0];
  const baseWings = activeBase
    ? Object.values(state.airWings).filter((w) => w.provinceId === activeBase.id)
    : [];
  const basePlanes = baseWings.reduce((s, w) => s + w.count, 0);
  const baseCap = activeBase ? activeBase.buildings.airbase * 30 : 0;

  const targetOptions = mapData.provinces.filter((mp) => {
    const ps = state.provinces[mp.id];
    if (!ps) return false;
    const isWarEnemy = getRelation(state.relations, playerCountryId, ps.controllerId).atWar;
    return (
      ps.controllerId === playerCountryId ||
      isWarEnemy ||
      Object.values(state.battles).some((b) => b.provinceId === mp.id)
    );
  });

  return (
    <PanelShell
      title="Hava Kuvvetleri Komutanlığı"
      helpText="Önce Araştırma menüsünden uçak teknolojilerini açın. Hava üssü bulunan şehirlerinize Avcı, CAS, Bombardıman ve Keşif filoları konuşlandırıp kara savaşlarına hava desteği sağlayabilirsiniz."
      onClose={onClose}
      widthClass="max-w-[1000px]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px]">
        {/* Left: Air Wings Deployment & Mission Controls */}
        <div className="lg:col-span-7 divide-y divide-white/10">
          <div className="divide-y divide-white/[0.07]">
            {AIR_TYPES.map((at) => {
              const spec = AIR_UNITS[at];
              const unlocked = !spec.requiredTech || country.researchedTechs.includes(spec.requiredTech);
              const totalOwned = Object.values(state.airWings)
                .filter((w) => w.countryId === playerCountryId && w.type === at)
                .reduce((s, w) => s + w.count, 0);
              const canDeploy =
                unlocked && activeBase && basePlanes + 10 <= baseCap && country.money >= spec.moneyCost;

              return (
                <div
                  key={at}
                  className={`px-4 py-3 flex items-center justify-between gap-3 ${
                    !unlocked ? 'opacity-45' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-[2px] bg-white/[0.03] border border-white/10 flex items-center justify-center shrink-0">
                      <AirUnitSvg type={at} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">
                        {spec.name} <span className="font-mono-num text-sky-300">({totalOwned})</span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{spec.description}</div>
                    </div>
                  </div>

                  {unlocked ? (
                    <button
                      type="button"
                      disabled={!canDeploy}
                      onClick={() =>
                        activeBase &&
                        onAction({
                          type: 'BUILD_AIR_WING',
                          provinceId: activeBase.id,
                          airType: at,
                        })
                      }
                      className="px-3 py-1.5 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac52] disabled:bg-white/[0.04] disabled:text-slate-500 text-[#080c13] text-xs font-bold whitespace-nowrap font-mono-num transition-colors"
                    >
                      +10 Uçak ({formatCompact(spec.moneyCost)})
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400 flex items-center gap-1 whitespace-nowrap">
                      <Lock className="w-3.5 h-3.5" /> Araştırma Gerekli
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Stationed Wings & Mission Selector */}
          <div className="p-4 space-y-2.5">
            <div className="text-[11px] uppercase tracking-wider font-bold text-slate-300 flex items-center gap-1.5">
              <Plane className="w-3.5 h-3.5 text-[#c59b43]" />
              Üsteki Filolar ve Görev Emri
            </div>
            {baseWings.length === 0 ? (
              <div className="text-xs text-slate-400">Seçili havaalanında henüz filo bulunmuyor.</div>
            ) : (
              <div className="divide-y divide-white/[0.07] border border-white/10 rounded-[2px]">
                {baseWings.map((w) => {
                  const airSt = w.targetProvinceId ? state.airStates?.[w.targetProvinceId] : undefined;
                  return (
                    <div key={w.id} className="px-3 py-2 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-slate-100">
                          {AIR_UNITS[w.type].name} ({w.count}x)
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={w.mission}
                            onChange={(e) =>
                              onAction({
                                type: 'SET_AIR_MISSION',
                                wingId: w.id,
                                mission: e.target.value as AirMissionType,
                                targetProvinceId: w.targetProvinceId || activeBase?.id || null,
                              })
                            }
                            className="px-2 py-1 rounded-[2px] bg-[#0d1420] border border-white/15 text-slate-200 text-xs focus:outline-none focus:border-[#c59b43]"
                          >
                            <option value="air_superiority">Hava Üstünlüğü</option>
                            <option value="cas">Kara Desteği (CAS)</option>
                            <option value="bombing">Stratejik Bombardıman</option>
                            <option value="recon">Keşif</option>
                            <option value="idle">Beklemede</option>
                          </select>
                          <select
                            value={w.targetProvinceId || ''}
                            onChange={(e) =>
                              onAction({
                                type: 'SET_AIR_MISSION',
                                wingId: w.id,
                                mission: w.mission,
                                targetProvinceId: e.target.value || null,
                              })
                            }
                            className="px-2 py-1 rounded-[2px] bg-[#0d1420] border border-white/15 text-slate-200 text-xs max-w-[155px] focus:outline-none focus:border-[#c59b43]"
                          >
                            {targetOptions.map((tp) => {
                              const ps = state.provinces[tp.id];
                              const isEnemy =
                                ps && getRelation(state.relations, playerCountryId, ps.controllerId).atWar;
                              return (
                                <option key={tp.id} value={tp.id}>
                                  {isEnemy ? `⚔ ${tp.name}` : tp.name}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      </div>
                      {airSt && (
                        <div className="text-[10px] font-mono-num text-slate-400 flex items-center justify-between">
                          <span>
                            Hava Üstünlüğü:{' '}
                            <strong
                              className={
                                airSt.superiorityCountryId === playerCountryId
                                  ? 'text-emerald-300'
                                  : 'text-amber-300'
                              }
                            >
                              {airSt.superiorityCountryId || 'Çekişmeli'}
                            </strong>
                          </span>
                          {(airSt.bombedDamageToday || 0) > 0 && (
                            <span className="text-rose-300">
                              Bugünkü Hasar: {airSt.bombedDamageToday} yapı
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Airbases List & Upgrade */}
        <div className="lg:col-span-5 divide-y divide-white/10">
          <div>
            <div className="px-4 py-2.5 border-b border-white/10 text-[11px] uppercase tracking-wider font-bold text-slate-300">
              Hava Üsleri
            </div>
            {ownedAirbases.length === 0 ? (
              <div className="p-4 text-xs text-slate-400">
                Hava üssünüz yok. Haritadan bir bölgenize tıklayarak Hava Üssü inşa edin.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-60 overflow-y-auto">
                {ownedAirbases.map((ab) => {
                  const mp = mapData.provinces.find((p) => p.id === ab.id);
                  const planes = Object.values(state.airWings)
                    .filter((w) => w.provinceId === ab.id)
                    .reduce((s, w) => s + w.count, 0);
                  const isSel = activeBase?.id === ab.id;
                  return (
                    <button
                      key={ab.id}
                      type="button"
                      onClick={() => setSelectedBaseId(ab.id)}
                      className={`w-full flex items-center justify-between px-4 py-2 text-xs transition-colors ${
                        isSel
                          ? 'bg-[#21190c]/85 text-white border-l-2 border-l-[#c59b43]'
                          : 'text-slate-200 hover:bg-white/[0.03]'
                      }`}
                    >
                      <span className="font-medium">
                        {mp?.name} · Sv.{ab.buildings.airbase}
                      </span>
                      <span className="font-mono-num text-sky-300">{planes}x</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeBase && (
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-white">
                  Seviye {activeBase.buildings.airbase} Havaalanı
                </h3>
                <span className="font-mono-num text-xs text-sky-300">
                  Kapasite: {basePlanes}/{baseCap}
                </span>
              </div>

              <div className="flex gap-1">
                {[1, 2, 3, 4, 5, 6].map((lvl) => (
                  <div
                    key={lvl}
                    className={`h-1.5 flex-1 rounded-[1px] ${
                      lvl <= activeBase.buildings.airbase ? 'bg-[#c59b43]' : 'bg-white/[0.08]'
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                disabled={activeBase.buildings.airbase >= 6 || country.money < 10000}
                onClick={() =>
                  onAction({
                    type: 'BUILD_STRUCTURE',
                    provinceId: activeBase.id,
                    buildingType: 'airbase',
                  })
                }
                className="w-full py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac52] disabled:bg-white/[0.04] disabled:text-slate-500 text-[#080c13] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <ArrowUpCircle className="w-4 h-4" />
                Havaalanını Yükselt (10K Para)
              </button>
            </div>
          )}
        </div>
      </div>
    </PanelShell>
  );
};
