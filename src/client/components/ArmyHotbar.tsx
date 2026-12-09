import React from 'react';
import { Plus, Swords, Navigation, CornerUpLeft, AlertTriangle } from 'lucide-react';
import type { GameState, MapDataStatic } from '../../shared/types.ts';
import { getArmyTotal } from '../../shared/utils/gameHelpers.ts';
import { IconArmyHelmet } from './GameIcons.tsx';

interface ArmyHotbarProps {
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string;
  selectedArmyId: string | null;
  onSelectArmy: (armyId: string, provinceId: string) => void;
  onOpenArmyPanel: () => void;
}

export const ArmyHotbar: React.FC<ArmyHotbarProps> = ({
  state,
  mapData,
  playerCountryId,
  selectedArmyId,
  onSelectArmy,
  onOpenArmyPanel,
}) => {
  const myArmies = Object.values(state.armies)
    .filter((a) => a.countryId === playerCountryId && getArmyTotal(a.units) > 0)
    .sort((a, b) => getArmyTotal(b.units) - getArmyTotal(a.units))
    .slice(0, 6);

  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 cmd-bar rounded-[2px] flex items-stretch divide-x divide-white/10 pointer-events-auto">
      {myArmies.map((army) => {
        const total = getArmyTotal(army.units);
        const selected = selectedArmyId === army.id;
        const provName = mapData.provinces.find((p) => p.id === army.provinceId)?.name || army.provinceId;

        return (
          <button
            key={army.id}
            onClick={() => onSelectArmy(army.id, army.provinceId)}
            title={`${army.name} (${total}K) · ${provName}${
              army.encircled ? ' · KUŞATILDI!' : ''
            } · Cephane %${Math.round(army.ammo ?? 100)}`}
            className={`group relative w-16 h-14 flex flex-col items-center justify-between px-1.5 py-1.5 transition-colors ${
              selected
                ? 'bg-[#2a2112] border-t-2 border-t-[#c59b43]'
                : army.encircled
                ? 'bg-[#3b0d16]/75 border-t-2 border-t-rose-500 hover:bg-[#4d1320]'
                : 'hover:bg-white/[0.05]'
            }`}
          >
            <div className="w-full flex items-center justify-center relative">
              <IconArmyHelmet className="w-5 h-5" />
              {army.encircled && (
                <AlertTriangle className="w-2.5 h-2.5 text-rose-400 absolute top-0 left-0" />
              )}
              {army.isRetreating && (
                <CornerUpLeft className="w-2.5 h-2.5 text-amber-400 absolute top-0 right-0" />
              )}
              {!army.isRetreating && army.inBattleId && (
                <Swords className="w-2.5 h-2.5 text-rose-400 absolute top-0 right-0" />
              )}
              {!army.isRetreating && !army.inBattleId && army.path.length > 0 && (
                <Navigation className="w-2.5 h-2.5 text-sky-400 absolute top-0 right-0" />
              )}
            </div>
            <div className="w-full flex items-center justify-between gap-1 text-[10px] leading-none">
              <span className={`font-mono-num font-semibold ${army.encircled ? 'text-rose-300' : 'text-[#e8c468]'}`}>
                {total}K
              </span>
              <span className="text-slate-300 truncate max-w-[32px]">{provName}</span>
            </div>
          </button>
        );
      })}

      <button
        onClick={onOpenArmyPanel}
        title="Yeni Ordu / Asker Yetiştir"
        className="w-16 h-14 hover:bg-white/[0.05] transition-colors flex flex-col items-center justify-center gap-1 text-[#c59b43]"
      >
        <Plus className="w-4 h-4" />
        <span className="text-[10px] font-medium text-slate-200 leading-none">Ordu Ekle</span>
      </button>
    </div>
  );
};
