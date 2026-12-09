import React, { useState } from 'react';
import { Anchor, Lock, Navigation } from 'lucide-react';
import type { ClientAction, GameState, MapDataStatic, NavalUnitType } from '../../../shared/types.ts';
import { NAVAL_UNITS } from '../../../shared/data/units.ts';
import { formatCompact } from '../../../shared/utils/gameHelpers.ts';
import { NavalUnitSvg } from '../UnitIcons.tsx';
import { PanelShell } from './PanelShell.tsx';

interface NavyPanelProps {
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string;
  onAction: (action: ClientAction) => void;
  onClose: () => void;
}

const SHIP_TYPES: NavalUnitType[] = [
  'transport',
  'destroyer',
  'cruiser',
  'battleship',
  'carrier',
  'submarine',
];

export const NavyPanel: React.FC<NavyPanelProps> = ({
  state,
  mapData,
  playerCountryId,
  onAction,
  onClose,
}) => {
  const country = state.countries[playerCountryId];
  const ownedPorts = Object.values(state.provinces).filter(
    (p) => p.controllerId === playerCountryId && p.buildings.port > 0
  );
  const [selectedPortId, setSelectedPortId] = useState<string>(ownedPorts[0]?.id || '');
  const [targetSeaId, setTargetSeaId] = useState<string>(mapData.seaZones[0]?.id || '');
  const [selectedMission, setSelectedMission] = useState<'patrol' | 'escort' | 'raid'>('patrol');

  if (!country) return null;

  const activePort = ownedPorts.find((p) => p.id === selectedPortId) || ownedPorts[0];
  const activePortName = activePort
    ? mapData.provinces.find((p) => p.id === activePort.id)?.name
    : null;
  const myFleets = Object.values(state.fleets).filter((f) => f.countryId === playerCountryId);
  const portQueue = activePort
    ? country.shipQueue.filter((q) => q.provinceId === activePort.id)
    : [];

  return (
    <PanelShell
      title="Donanma ve Tersane Komutanlığı"
      helpText="Kıyı limanlarınızdan Nakliye, Muhrip, Kruvazör, Zırhlı, Uçak Gemisi ve Denizaltı inşa edebilirsiniz. Nakliye gemileri deniz aşırı asker taşımacılığı sağlar; savaş filoları deniz bölgelerini kontrol eder."
      onClose={onClose}
      widthClass="max-w-[1040px]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px]">
        {/* Left: Ports Index */}
        <div className="lg:col-span-3 flex flex-col">
          <div className="px-3.5 py-2.5 border-b border-white/10 text-[11px] uppercase tracking-wider font-bold text-slate-300">
            Kıyı Limanları
          </div>
          {ownedPorts.length === 0 ? (
            <div className="text-xs text-slate-400 p-3.5">
              Kontrolünüzde liman bulunmuyor. Kıyı bölgenize Liman inşa edebilirsiniz.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[54vh] overflow-y-auto">
              {ownedPorts.map((port) => {
                const mp = mapData.provinces.find((p) => p.id === port.id);
                const qCount = country.shipQueue.filter((q) => q.provinceId === port.id).length;
                const isActive = activePort?.id === port.id;
                return (
                  <button
                    key={port.id}
                    type="button"
                    onClick={() => setSelectedPortId(port.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-2 text-xs transition-colors ${
                      isActive
                        ? 'bg-[#21190c]/85 text-white border-l-2 border-l-[#c59b43]'
                        : 'text-slate-200 hover:bg-white/[0.03]'
                    }`}
                  >
                    <span>
                      {mp?.name} · Sv.{port.buildings.port}
                    </span>
                    {qCount > 0 && <span className="font-mono-num text-[#e2bd6b]">{qCount}x</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Middle: Ship Projects & Build Queue */}
        <div className="lg:col-span-5 divide-y divide-white/10">
          {activePort && (
            <div className="px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-bold text-white">
                {activePortName} — Sv.{activePort.buildings.port} Liman
              </span>
              <span className="font-mono-num text-[11px] text-sky-300">
                Kapasite: {activePort.buildings.port * 4} Gemi
              </span>
            </div>
          )}

          <div className="divide-y divide-white/[0.07] max-h-[44vh] overflow-y-auto">
            {SHIP_TYPES.map((st) => {
              const spec = NAVAL_UNITS[st];
              const unlocked = !spec.requiredTech || country.researchedTechs.includes(spec.requiredTech);
              const canBuild = unlocked && activePort && country.money >= spec.moneyCost;

              return (
                <div
                  key={st}
                  className={`px-4 py-2.5 flex items-center justify-between gap-2 ${
                    !unlocked ? 'opacity-45' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-[2px] bg-white/[0.03] border border-white/10 flex items-center justify-center shrink-0">
                      <NavalUnitSvg type={st} className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">{spec.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono-num">
                        Can: {spec.maxHp} · Saldırı: {spec.attack} · {spec.buildDays}g
                      </div>
                    </div>
                  </div>

                  {unlocked ? (
                    <button
                      type="button"
                      disabled={!canBuild}
                      onClick={() =>
                        activePort &&
                        onAction({
                          type: 'BUILD_SHIP',
                          provinceId: activePort.id,
                          shipType: st,
                        })
                      }
                      className="px-3 py-1.5 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac52] disabled:bg-white/[0.04] disabled:text-slate-500 text-[#080c13] text-xs font-bold font-mono-num whitespace-nowrap transition-colors"
                    >
                      İnşa ({formatCompact(spec.moneyCost)})
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400 flex items-center gap-1 whitespace-nowrap">
                      <Lock className="w-3 h-3" /> Kilitli
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {portQueue.length > 0 && (
            <div className="px-4 py-2.5 text-xs">
              <div className="text-[10px] uppercase tracking-wider font-bold text-[#e2bd6b] mb-1">
                Tersane Sırası
              </div>
              {portQueue.map((q) => (
                <div key={q.id} className="flex justify-between text-slate-300 font-mono-num text-[11px]">
                  <span>{NAVAL_UNITS[q.shipType].name}</span>
                  <span>{Math.ceil(q.daysRemaining)} gün</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Active & Docked Fleets */}
        <div className="lg:col-span-4 flex flex-col">
          <div className="px-4 py-2.5 border-b border-white/10 text-[11px] uppercase tracking-wider font-bold text-slate-200 flex items-center gap-1.5">
            <Anchor className="w-3.5 h-3.5 text-[#c59b43]" />
            Filolar ve Deniz Devriyesi
          </div>

          <div className="divide-y divide-white/[0.07] flex-1 max-h-[48vh] overflow-y-auto">
            {myFleets.length === 0 ? (
              <div className="text-xs text-slate-400 p-4">Henüz aktif filonuz yok.</div>
            ) : (
              myFleets.map((fleet) => {
                const locName = fleet.isAtSea
                  ? mapData.seaZones.find((s) => s.id === fleet.locationId)?.name
                  : mapData.provinces.find((p) => p.id === fleet.locationId)?.name;

                return (
                  <div key={fleet.id} className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">{fleet.name}</span>
                      <span className="text-sky-300 text-[11px]">{locName}</span>
                    </div>

                    <div className="space-y-1.5 max-h-32 overflow-y-auto">
                      {fleet.ships.map((sh) => (
                        <div key={sh.id} className="text-[11px]">
                          <div className="flex justify-between text-slate-300">
                            <span>{sh.name}</span>
                            <span className="font-mono-num">
                              {sh.hp}/{sh.maxHp}
                            </span>
                          </div>
                          <div className="h-1 bg-white/[0.06] overflow-hidden mt-0.5">
                            <div
                              className="h-full bg-emerald-500"
                              style={{ width: `${Math.round((sh.hp / sh.maxHp) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                      {fleet.isAtSea && state.seaStates?.[fleet.locationId] && (
                        <div className="text-[10px] text-amber-300 font-mono-num">
                          Görev: {fleet.mission === 'raid' ? 'Ticaret Baskını' : fleet.mission === 'escort' ? 'Konvoy Eskortu' : 'Abluka & Devriye'}
                          {state.seaStates[fleet.locationId].blockadedPorts.length > 0 &&
                            ` · ${state.seaStates[fleet.locationId].blockadedPorts.length} Liman Ablukada`}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5">
                        <select
                          value={targetSeaId}
                          onChange={(e) => setTargetSeaId(e.target.value)}
                          className="flex-1 min-w-0 px-2 py-1 rounded-[2px] bg-[#0d1420] border border-white/15 text-[11px] text-slate-100 focus:outline-none focus:border-[#c59b43]"
                        >
                          {mapData.seaZones.map((sz) => (
                            <option key={sz.id} value={sz.id}>
                              {sz.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={selectedMission}
                          onChange={(e) =>
                            setSelectedMission(e.target.value as 'patrol' | 'escort' | 'raid')
                          }
                          className="px-2 py-1 rounded-[2px] bg-[#0d1420] border border-white/15 text-[11px] text-slate-100 focus:outline-none focus:border-[#c59b43]"
                        >
                          <option value="patrol">Abluka / Devriye</option>
                          <option value="escort">Konvoy Eskortu</option>
                          <option value="raid">Ticaret Baskını</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onAction({
                              type: 'MOVE_FLEET',
                              fleetId: fleet.id,
                              targetSeaZoneId: targetSeaId,
                              mission: selectedMission,
                            })
                          }
                          className="flex-1 px-2.5 py-1 rounded-[2px] bg-[#162030] hover:bg-[#1e2d44] border border-white/15 text-slate-100 text-[11px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
                        >
                          <Navigation className="w-3 h-3" />
                          Denize Açıl
                        </button>
                        {fleet.isAtSea && (
                          <button
                            type="button"
                            onClick={() =>
                              onAction({
                                type: 'MOVE_FLEET',
                                fleetId: fleet.id,
                                targetSeaZoneId: fleet.locationId,
                                mission: 'docked',
                              })
                            }
                            className="px-2.5 py-1 rounded-[2px] bg-[#2a2112] hover:bg-[#3a2d18] border border-[#c59b43]/50 text-[#f5dfa0] text-[11px] font-semibold whitespace-nowrap transition-colors"
                          >
                            Limana Dön
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </PanelShell>
  );
};
