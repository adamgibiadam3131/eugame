import React, { useState } from 'react';
import { Swords, Shield, Hammer, CornerUpLeft, ChevronDown, ChevronUp } from 'lucide-react';
import type { ClientAction, FrontlineOrder, GameState } from '../../shared/types.ts';
import { getArmyTotal, getCountryDisplay } from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface FrontlineBarProps {
  state: GameState;
  playerCountryId: string;
  hasMpBadge?: boolean;
  onAction: (action: ClientAction) => void;
  onFocusProvince?: (provinceId: string) => void;
}

const ORDERS: {
  id: FrontlineOrder;
  label: string;
  desc: string;
  activeCls: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    id: 'attack',
    label: 'Saldır',
    desc: 'Cephedeki ordular taarruza geçer (+%14 güç)',
    activeCls: 'bg-[#7f232c] border-rose-400/60 text-rose-50',
    icon: Swords,
  },
  {
    id: 'defend',
    label: 'Savun',
    desc: 'Mevcut sınırı korur ve siper alır (+%10 savunma)',
    activeCls: 'bg-[#162b44] border-sky-400/60 text-sky-100',
    icon: Shield,
  },
  {
    id: 'entrench',
    label: 'Tahkim',
    desc: 'Hızlı derin tahkimat kazar (+%40 siper bonusu)',
    activeCls: 'bg-[#2a2112] border-[#c59b43] text-[#f5dfa0]',
    icon: Hammer,
  },
  {
    id: 'retreat',
    label: 'Çekil',
    desc: 'Orduları cepheden iç hatlara çeker',
    activeCls: 'bg-slate-700/80 border-slate-400/60 text-slate-100',
    icon: CornerUpLeft,
  },
];

export const FrontlineBar: React.FC<FrontlineBarProps> = ({
  state,
  playerCountryId,
  hasMpBadge,
  onAction,
  onFocusProvince,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const playerFrontlines = Object.values(state.frontlines || {}).filter(
    (f) => f.countryId === playerCountryId
  );
  if (playerFrontlines.length === 0) return null;

  return (
    <div
      className={`fixed left-15 z-24 w-[274px] max-w-[calc(100vw-5rem)] cmd-panel rounded-[2px] overflow-hidden text-xs pointer-events-auto ${
        hasMpBadge ? 'top-21' : 'top-13'
      }`}
    >
      <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/85 via-[#c59b43]/25 to-transparent" />
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        className="w-full px-3 py-1.5 bg-[#090d14]/95 border-b border-white/10 flex items-center justify-between text-left hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-1.5">
          <Swords className="w-3.5 h-3.5 text-[#c59b43]" />
          <span className="font-display text-xs font-bold tracking-wider uppercase text-slate-100">
            Aktif Cepheler ({playerFrontlines.length})
          </span>
        </div>
        {collapsed ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>

      {!collapsed && (
        <div className="divide-y divide-white/10 max-h-[42vh] overflow-y-auto">
          {playerFrontlines.map((fl) => {
            const enemyDisp = getCountryDisplay(state, fl.enemyCountryId);
            const assignedArmies = fl.assignedArmyIds
              .map((id) => state.armies[id])
              .filter((a) => a && getArmyTotal(a.units) > 0);
            const totalK = assignedArmies.reduce((sum, a) => sum + getArmyTotal(a.units), 0);
            const focusProv = fl.provinceIds[0] || fl.targetProvinceIds[0];

            return (
              <div key={fl.id} className="p-2.5 space-y-2 bg-[#0b1019]/85">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => focusProv && onFocusProvince?.(focusProv)}
                    className="flex items-center gap-2 min-w-0 text-left hover:opacity-85 transition-opacity"
                    title="Haritada bu cepheye odaklan"
                  >
                    <CountryFlag
                      countryId={fl.enemyCountryId}
                      state={state}
                      className="w-5 h-3.5 shrink-0"
                    />
                    <span className="font-semibold text-white truncate">{enemyDisp.name}</span>
                  </button>
                  <span className="font-mono-num text-[10px] text-[#e8c468] shrink-0">
                    {assignedArmies.length} Ordu · {totalK}K
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {ORDERS.map((ord) => {
                    const Icon = ord.icon;
                    const active = fl.order === ord.id;
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        title={ord.desc}
                        onClick={() =>
                          onAction({
                            type: 'SET_FRONTLINE_ORDER',
                            frontlineId: fl.id,
                            order: ord.id,
                          })
                        }
                        className={`py-1 px-1 rounded-[2px] border text-[10px] font-semibold flex flex-col items-center justify-center gap-0.5 transition-colors ${
                          active
                            ? ord.activeCls
                            : 'bg-white/[0.03] border-white/12 text-slate-400 hover:text-slate-100 hover:border-white/25'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span className="leading-none">{ord.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
