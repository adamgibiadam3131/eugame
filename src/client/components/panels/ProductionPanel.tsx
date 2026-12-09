import React from 'react';
import { Factory, Lock, Minus, Plus } from 'lucide-react';
import type { ClientAction, GameState } from '../../../shared/types.ts';
import { PRODUCTION_ITEMS } from '../../../shared/data/units.ts';
import { formatCompact } from '../../../shared/utils/gameHelpers.ts';
import { ProductionSvg } from '../UnitIcons.tsx';
import { PanelShell } from './PanelShell.tsx';

interface ProductionPanelProps {
  state: GameState;
  playerCountryId: string;
  onAction: (action: ClientAction) => void;
  onClose: () => void;
}

export const ProductionPanel: React.FC<ProductionPanelProps> = ({
  state,
  playerCountryId,
  onAction,
  onClose,
}) => {
  const country = state.countries[playerCountryId];
  if (!country) return null;

  const totalWeight = Object.values(country.productionAllocations).reduce((a, b) => a + Math.max(0, b), 0);

  return (
    <PanelShell
      title="Üretim Hatları ve Gelir Dengesi"
      helpText="Fabrika kapasitenizi piyade ekipmanı, tank parçaları, topçu, tüketim malları ve araştırılan uçak/gemi hatlarına dağıtın. Tüketim malları günlük vergi geliri sağlar; askerî stoklar birlik eğitimini hızlandırır."
      onClose={onClose}
      widthClass="max-w-[1020px]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px]">
        {/* Left: Production Allocation Table */}
        <div className="lg:col-span-8 divide-y divide-white/[0.07]">
          {PRODUCTION_ITEMS.map((item) => {
            const locked = Boolean(item.requiredTech && !country.researchedTechs.includes(item.requiredTech));
            const weight = country.productionAllocations[item.id] || 0;
            const effectiveFactories =
              totalWeight > 0 ? Math.round(((weight / totalWeight) * country.totalFactories) * 10) / 10 : 0;
            const stock = country.stockpiles[item.id] || 0;
            const daily = country.dailyProduction[item.id] || 0;
            const stockPct =
              item.maxStock > 10000 ? 100 : Math.min(100, Math.round((stock / item.maxStock) * 100));

            return (
              <div
                key={item.id}
                className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  locked ? 'opacity-45' : ''
                }`}
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-9 h-9 rounded-[2px] bg-white/[0.03] border border-white/10 flex items-center justify-center shrink-0">
                    <ProductionSvg item={item.id} className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-100 truncate">{item.name}</span>
                      <span className="font-mono-num text-[11px] font-semibold text-emerald-400">
                        +{daily.toFixed(1)}/gün
                      </span>
                    </div>

                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-mono-num text-[11px] text-slate-400 whitespace-nowrap">
                        Stok: {item.maxStock > 10000 ? `${formatCompact(stock)}/∞` : `${Math.round(stock)}/${item.maxStock}`}
                      </span>
                      <div className="flex-1 h-1 bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full bg-[#c59b43] transition-all duration-150"
                          style={{ width: `${stockPct}%` }}
                        />
                      </div>
                    </div>

                    {!locked && (
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() =>
                            onAction({
                              type: 'SET_PRODUCTION_ALLOCATION',
                              item: item.id,
                              factories: Math.max(0, weight - 1),
                            })
                          }
                          className="w-6 h-6 rounded-[2px] bg-white/[0.04] hover:bg-white/[0.1] border border-white/12 flex items-center justify-center text-slate-200 transition-colors"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={20}
                          value={weight}
                          onChange={(e) =>
                            onAction({
                              type: 'SET_PRODUCTION_ALLOCATION',
                              item: item.id,
                              factories: Number(e.target.value),
                            })
                          }
                          className="ec-slider flex-1"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onAction({
                              type: 'SET_PRODUCTION_ALLOCATION',
                              item: item.id,
                              factories: Math.min(20, weight + 1),
                            })
                          }
                          className="w-6 h-6 rounded-[2px] bg-white/[0.04] hover:bg-white/[0.1] border border-white/12 flex items-center justify-center text-slate-200 transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Factory Assignment */}
                <div className="flex items-center gap-2 shrink-0 justify-end">
                  {locked ? (
                    <span className="text-[11px] text-slate-400 flex items-center gap-1 whitespace-nowrap">
                      <Lock className="w-3.5 h-3.5" /> Araştırma Gerekli
                    </span>
                  ) : (
                    <div className="px-2.5 py-1 rounded-[2px] border border-white/12 bg-[#0d1420] flex items-center gap-1.5">
                      <Factory className="w-3.5 h-3.5 text-[#c59b43]" />
                      <span className="font-mono-num text-xs font-bold text-[#f0d18a]">
                        x {effectiveFactories}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Fiscal Summary & Industrial Telemetry */}
        <div className="lg:col-span-4 divide-y divide-white/10">
          <div className="p-4 space-y-3">
            <h3 className="font-display text-base font-bold tracking-wider uppercase text-slate-100 border-b border-white/10 pb-2">
              Gelir Dengesi
            </h3>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Vergiler</span>
                <span className="font-mono-num font-bold text-emerald-400">
                  +{formatCompact(country.economy.taxIncome)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Tüketim Malları</span>
                <span className="font-mono-num font-bold text-emerald-400">
                  +{formatCompact(country.economy.consumerGoodsIncome)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Askerî Giderler</span>
                <span className="font-mono-num font-bold text-rose-400">
                  -{formatCompact(country.economy.armyUpkeep)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Deniz Kuvvetleri</span>
                <span className="font-mono-num font-bold text-rose-400">
                  -{formatCompact(country.economy.navyUpkeep)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Hava ve Altyapı</span>
                <span className="font-mono-num font-bold text-rose-400">
                  -{formatCompact(country.economy.airUpkeep + country.economy.otherUpkeep)}
                </span>
              </div>

              <div className="pt-2.5 border-t border-white/10 flex items-center justify-between text-sm">
                <span className="font-bold text-white">Net Bilanço</span>
                <span
                  className={`font-mono-num font-bold ${
                    country.economy.netIncome >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {country.economy.netIncome >= 0
                    ? `+${formatCompact(country.economy.netIncome)}`
                    : formatCompact(country.economy.netIncome)}
                  /gün
                </span>
              </div>
            </div>
          </div>

          <div className="p-4 space-y-2.5">
            <h3 className="font-display text-base font-bold tracking-wider uppercase text-slate-100 border-b border-white/10 pb-2">
              Üretim İstatistikleri
            </h3>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Toplam Fabrika Kapasitesi</span>
              <span className="font-mono-num font-bold text-[#e2bd6b]">
                {country.totalFactories} Fabrika
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Fabrika Verimliliği</span>
              <span className="font-mono-num font-bold text-emerald-400">
                %{country.economy.factoryEfficiency}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Tüketim Birimi Getirisi</span>
              <span className="font-mono-num font-bold text-slate-200">+115 Para</span>
            </div>
            <p className="text-[11px] text-slate-400 pt-1 leading-relaxed">
              Yeni fabrikaları haritadaki kendi şehirlerinize tıklayarak inşa edebilirsiniz.
            </p>
          </div>
        </div>
      </div>
    </PanelShell>
  );
};
