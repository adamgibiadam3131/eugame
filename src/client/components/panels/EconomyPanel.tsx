import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  Coins,
  Factory,
  Landmark,
  ShieldAlert,
  ShoppingCart,
  Sliders,
} from 'lucide-react';
import type {
  ClientAction,
  ConscriptionLaw,
  EconomicCrisisId,
  EconomicHistoryPoint,
  GameState,
  PolicyLevel,
  ResourceType,
} from '../../../shared/types.ts';
import {
  CONSCRIPTION_LAW_CONFIG,
  createInitialResourceMarket,
  DEFENSE_BUDGET_CONFIG,
  EDUCATION_INVEST_CONFIG,
  INFRA_INVEST_CONFIG,
  formatCompact,
  getCountryDisplay,
  getMarketTradeQuote,
  getRelation,
} from '../../../shared/utils/gameHelpers.ts';
import { PanelShell } from './PanelShell.tsx';

interface EconomyPanelProps {
  state: GameState;
  playerCountryId: string;
  onAction: (action: ClientAction) => void;
  onClose: () => void;
}

const CRISIS_META: Record<EconomicCrisisId, { title: string; impact: string }> = {
  inflation_spike: {
    title: 'Enflasyon Dalgası',
    impact: 'Vergi verimi ve halk mutluluğu düşüyor; fiyat istikrarı gerekli.',
  },
  unemployment_crisis: {
    title: 'İşsizlik Krizi',
    impact: 'Vergi gelirleri %10 azalıyor; kamu yatırımı veya refah adımı önerilir.',
  },
  production_slump: {
    title: 'Üretim Durgunluğu',
    impact: 'Fabrika verimliliği %14 geriledi.',
  },
  trade_disruption: {
    title: 'Ticaret Kesintisi',
    impact: 'Savaş/kriz nedeniyle ticaret gelirleri %45 azaldı.',
  },
  debt_crisis: {
    title: 'Borç Sarmalı',
    impact: 'Yüksek faiz yükü ve diplomatik etki kaybı (-%15 DP).',
  },
  resource_shortage: {
    title: 'Hammadde Darboğazı',
    impact: 'Demir/Petrol kıtlığı sanayi verimini %12 düşürüyor ve tank hızını etkiliyor.',
  },
};

const POLICY_LEVELS: { id: PolicyLevel; label: string }[] = [
  { id: 'low', label: 'Düşük' },
  { id: 'medium', label: 'Orta' },
  { id: 'high', label: 'Yüksek' },
];

const TrendSvgChart: React.FC<{
  title: string;
  history: EconomicHistoryPoint[];
  series: {
    label: string;
    color: string;
    accessor: (p: EconomicHistoryPoint) => number;
    suffix?: string;
    compact?: boolean;
  }[];
}> = ({ title, history, series }) => {
  const width = 430;
  const height = 148;
  const padX = 14;
  const padY = 16;

  const { minVal, maxVal } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const pt of history) {
      for (const s of series) {
        const v = s.accessor(pt);
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return { minVal: 0, maxVal: 100 };
    if (min === max) return { minVal: min - 1, maxVal: max + 1 };
    return { minVal: min, maxVal: max };
  }, [history, series]);

  const buildPath = (accessor: (p: EconomicHistoryPoint) => number) => {
    if (history.length === 0) return '';
    return history
      .map((pt, idx) => {
        const x =
          history.length === 1
            ? width / 2
            : padX + (idx / (history.length - 1)) * (width - padX * 2);
        const norm = (accessor(pt) - minVal) / Math.max(0.0001, maxVal - minVal);
        const y = height - padY - norm * (height - padY * 2);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const latest = history[history.length - 1];

  return (
    <div className="p-3.5 rounded-[2px] bg-[#080c13] border border-white/12 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-xs font-bold uppercase tracking-wide text-slate-200">{title}</div>
        <div className="flex items-center gap-3 text-[11px] font-mono-num">
          {series.map((s) => {
            const val = latest ? s.accessor(latest) : 0;
            const text = s.compact ? formatCompact(val) : `${val.toFixed(1)}${s.suffix || ''}`;
            return (
              <span key={s.label} className="flex items-center gap-1.5 text-slate-300">
                <span className="w-2.5 h-2 rounded-[1px] inline-block" style={{ backgroundColor: s.color }} />
                {s.label}: <strong className="text-white">{text}</strong>
              </span>
            );
          })}
        </div>
      </div>

      {history.length < 2 ? (
        <div className="h-[130px] flex items-center justify-center text-xs text-slate-500 border border-dashed border-white/10 rounded-[2px]">
          Grafik verisi her 5 oyun gününde birikmektedir...
        </div>
      ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[140px] bg-[#06090f] rounded-[2px] border border-white/[0.08]">
          {[0.25, 0.5, 0.75].map((r) => (
            <line
              key={r}
              x1={padX}
              x2={width - padX}
              y1={padY + r * (height - padY * 2)}
              y2={padY + r * (height - padY * 2)}
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 3"
            />
          ))}
          {series.map((s) => (
            <path
              key={s.label}
              d={buildPath(s.accessor)}
              fill="none"
              stroke={s.color}
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>
      )}
    </div>
  );
};

export const EconomyPanel: React.FC<EconomyPanelProps> = ({
  state,
  playerCountryId,
  onAction,
  onClose,
}) => {
  const [tab, setTab] = useState<'budget' | 'policies' | 'market' | 'trends'>('budget');
  const [transferTargetId, setTransferTargetId] = useState<string>('');
  const country = state.countries[playerCountryId];
  if (!country) return null;

  const { economy, macro, policies, resources, activeCrises, economicHistory } = country;
  const occupationExpense = economy.occupationExpense || 0;
  const embargoPenalty = economy.embargoPenalty || 0;
  const activeTradeRoutes = economy.activeTradeRoutes || [];
  const market = state.resourceMarket || createInitialResourceMarket();

  const transferPartners = Object.values(state.countries).filter((c) => {
    if (c.eliminated || c.id === playerCountryId) return false;
    const r = getRelation(state.relations, playerCountryId, c.id);
    if (r.atWar || r.embargoedByA || r.embargoedByB) return false;
    return r.allied || r.defensivePact || c.vassalOfId === playerCountryId || country.vassalOfId === c.id;
  });
  const selectedTransferId =
    transferPartners.some((p) => p.id === transferTargetId)
      ? transferTargetId
      : transferPartners[0]?.id || '';

  const totalIncome =
    economy.taxIncome + economy.consumerGoodsIncome + economy.tradeIncome;
  const totalExpense =
    economy.armyUpkeep +
    economy.navyUpkeep +
    economy.airUpkeep +
    economy.interestExpense +
    economy.educationExpense +
    economy.infraExpense +
    occupationExpense +
    economy.otherUpkeep;

  const civSharePct =
    economy.totalFactories > 0
      ? Math.round((economy.civilianFactories / economy.totalFactories) * 100)
      : 50;

  return (
    <PanelShell
      title="Ekonomi, Maliye ve Kaynaklar"
      helpText="Ülkenizin bütçe dengesini, kamu borcunu, vergi/savunma/eğitim/altyapı politikalarını, stratejik hammadde stoklarını ve makroekonomik trendlerini bu merkezden yönetebilirsiniz."
      onClose={onClose}
      widthClass="max-w-[1040px]"
    >
      <div className="space-y-4">
        {/* Crisis & Bankruptcy Notices */}
        {(macro.bankrupt || activeCrises.length > 0) && (
          <div className="divide-y divide-white/10 border border-rose-400/35 bg-[#1b0d10]/85 rounded-[2px]">
            {macro.bankrupt && (
              <div className="px-3.5 py-2 flex items-start gap-2.5 text-xs">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-rose-200">Devlet İflası: </strong>
                  <span className="text-rose-200/85">
                    Fabrika verimi -%28, araştırma hızı -%25 ve ordu morali düşüyor. Kamu borcunu ödeyin.
                  </span>
                </div>
              </div>
            )}
            {activeCrises.map((cid) => (
              <div key={cid} className="px-3.5 py-2 flex items-start gap-2.5 text-xs">
                <AlertTriangle className="w-4 h-4 text-[#e2bd6b] shrink-0 mt-0.5" />
                <div>
                  <strong className="text-[#f0d18a]">{CRISIS_META[cid].title}: </strong>
                  <span className="text-amber-100/80">{CRISIS_META[cid].impact}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Underline Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-white/12">
          <button
            type="button"
            onClick={() => setTab('budget')}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 border-b-2 transition-colors ${
              tab === 'budget'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            Bütçe ve Borç
          </button>
          <button
            type="button"
            onClick={() => setTab('policies')}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 border-b-2 transition-colors ${
              tab === 'policies'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Politikalar ve Kaynaklar
          </button>
          <button
            type="button"
            onClick={() => setTab('market')}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 border-b-2 transition-colors ${
              tab === 'market'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            Pazar ve Ticaret ({activeTradeRoutes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('trends')}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 border-b-2 transition-colors ${
              tab === 'trends'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Trendler ({economicHistory.length})
          </button>
        </div>

        {/* TAB 1: BUDGET, MACRO & DEBT */}
        {tab === 'budget' && (
          <div className="space-y-4">
            {/* Macro Ledger Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px] text-xs">
              <div className="px-3.5 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Hazine</div>
                <div className="font-mono-num text-base font-bold text-[#e2bd6b] mt-0.5">
                  {formatCompact(country.money)}
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Günlük Bilanço</div>
                <div
                  className={`font-mono-num text-base font-bold mt-0.5 ${
                    economy.netIncome >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {economy.netIncome >= 0 ? `+${formatCompact(economy.netIncome)}` : formatCompact(economy.netIncome)}
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">GSYH (GDP)</div>
                <div className="font-mono-num text-base font-bold text-slate-100 mt-0.5">
                  {formatCompact(macro.gdp)}
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Kamu Borcu</div>
                <div
                  className={`font-mono-num text-base font-bold mt-0.5 ${
                    macro.debt > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {formatCompact(macro.debt)}
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Enflasyon</div>
                <div
                  className={`font-mono-num text-base font-bold mt-0.5 ${
                    macro.inflation >= 12 ? 'text-[#e2bd6b]' : 'text-slate-100'
                  }`}
                >
                  %{macro.inflation.toFixed(1)}
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">İşsizlik</div>
                <div
                  className={`font-mono-num text-base font-bold mt-0.5 ${
                    macro.unemployment >= 14 ? 'text-[#e2bd6b]' : 'text-slate-100'
                  }`}
                >
                  %{macro.unemployment.toFixed(1)}
                </div>
              </div>
            </div>

            {/* Debt Repayment Row */}
            {macro.debt > 0 && (
              <div className="px-4 py-3 border border-rose-400/30 bg-[#140d11] rounded-[2px] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-rose-200 flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-rose-300" />
                    Kamu Borcu Ödeme ({formatCompact(macro.debt)} · Faiz: -{formatCompact(economy.interestExpense)}/gün)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Borç azaltımı günlük faiz yükünü siler ve enflasyonu düşürür.
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {[
                    { label: '%25 Öde', amt: Math.ceil(macro.debt * 0.25) },
                    { label: '%50 Öde', amt: Math.ceil(macro.debt * 0.5) },
                    { label: 'Tamamını Öde', amt: Math.ceil(macro.debt) },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      disabled={country.money < Math.min(opt.amt, macro.debt) || country.money <= 0}
                      onClick={() => onAction({ type: 'PAY_DEBT', amount: opt.amt })}
                      className="px-3 py-1.5 rounded-[2px] bg-[#1a2923] hover:bg-[#233830] disabled:bg-white/[0.03] disabled:text-slate-500 border border-emerald-400/30 text-[11px] font-bold text-emerald-100 font-mono-num transition-colors"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Two-Column Income vs Expense Ledger Table */}
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px] text-xs">
              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="font-bold text-emerald-300 uppercase tracking-wider text-[11px]">
                    Günlük Gelirler
                  </span>
                  <span className="font-mono-num font-bold text-emerald-300">
                    +{formatCompact(totalIncome)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-300 py-0.5">
                  <span>Vergi Gelirleri</span>
                  <span className="font-mono-num text-emerald-300">+{formatCompact(economy.taxIncome)}</span>
                </div>
                <div className="flex justify-between text-slate-300 py-0.5">
                  <span>Tüketim Malları (Sivil Üretim)</span>
                  <span className="font-mono-num text-emerald-300">
                    +{formatCompact(economy.consumerGoodsIncome)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-300 py-0.5">
                  <span>Dış Ticaret ve Limanlar</span>
                  <span className="font-mono-num text-emerald-300">+{formatCompact(economy.tradeIncome)}</span>
                </div>
                {embargoPenalty > 0 && (
                  <div className="flex justify-between text-amber-300 py-0.5">
                    <span>Aktif Ambargo Ticaret Kaybı</span>
                    <span className="font-mono-num">-{formatCompact(Math.round(embargoPenalty * 0.4))}</span>
                  </div>
                )}
              </div>

              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="font-bold text-rose-300 uppercase tracking-wider text-[11px]">
                    Günlük Giderler
                  </span>
                  <span className="font-mono-num font-bold text-rose-300">
                    -{formatCompact(totalExpense)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-300 py-0.5">
                  <span>Kara Ordusu Bakımı</span>
                  <span className="font-mono-num text-rose-300">-{formatCompact(economy.armyUpkeep)}</span>
                </div>
                <div className="flex justify-between text-slate-300 py-0.5">
                  <span>Donanma ve Hava Kuvvetleri</span>
                  <span className="font-mono-num text-rose-300">
                    -{formatCompact(economy.navyUpkeep + economy.airUpkeep)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-300 py-0.5">
                  <span>Eğitim ve Altyapı Yatırımları</span>
                  <span className="font-mono-num text-rose-300">
                    -{formatCompact(economy.educationExpense + economy.infraExpense)}
                  </span>
                </div>
                {occupationExpense > 0 && (
                  <div className="flex justify-between text-amber-200 py-0.5">
                    <span>İşgal Garnizon ve İdare Masrafı</span>
                    <span className="font-mono-num text-rose-300">-{formatCompact(occupationExpense)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-300 py-0.5">
                  <span>Borç Faizi ve Kamu Gideri</span>
                  <span className="font-mono-num text-rose-300">
                    -{formatCompact(economy.interestExpense + economy.otherUpkeep)}
                  </span>
                </div>
              </div>
            </div>

            {/* Industrial Allocation Bar */}
            <div className="px-4 py-3 border border-white/12 bg-[#080c13] rounded-[2px] space-y-2 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 font-bold text-slate-100">
                  <Factory className="w-4 h-4 text-[#c59b43]" />
                  Sanayi Dağılımı ({economy.totalFactories} Toplam Fabrika)
                </div>
                <div className="flex items-center gap-4 font-mono-num text-[11px]">
                  <span className="text-sky-300">Sivil: {economy.civilianFactories}</span>
                  <span className="text-[#e2bd6b]">Askerî: {economy.militaryFactories}</span>
                  <span className="text-emerald-300">Verimlilik: %{economy.factoryEfficiency}</span>
                </div>
              </div>
              <div className="h-2 w-full bg-[#c59b43]/30 rounded-[1px] overflow-hidden flex border border-white/10">
                <div className="h-full bg-sky-500/80 transition-all" style={{ width: `${civSharePct}%` }} />
                <div className="h-full bg-[#c59b43]/85 transition-all" style={{ width: `${100 - civSharePct}%` }} />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: POLICIES & STRATEGIC RESOURCES */}
        {tab === 'policies' && (
          <div className="space-y-4 text-xs">
            {/* Resource Stockpiles Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px]">
              <div className="px-4 py-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Demir ve Çelik</div>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="font-mono-num text-base font-bold text-slate-100">{Math.round(resources.iron)}</span>
                  <span className={`font-mono-num text-[11px] ${resources.ironNet >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {resources.ironNet >= 0 ? `+${resources.ironNet}` : resources.ironNet}/gün
                  </span>
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Petrol ve Yakıt</div>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="font-mono-num text-base font-bold text-[#e2bd6b]">{Math.round(resources.oil)}</span>
                  <span className={`font-mono-num text-[11px] ${resources.oilNet >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {resources.oilNet >= 0 ? `+${resources.oilNet}` : resources.oilNet}/gün
                  </span>
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Tarım ve Gıda</div>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="font-mono-num text-base font-bold text-emerald-200">{Math.round(resources.food)}</span>
                  <span className={`font-mono-num text-[11px] ${resources.foodNet >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {resources.foodNet >= 0 ? `+${resources.foodNet}` : resources.foodNet}/gün
                  </span>
                </div>
              </div>
              <div className="px-4 py-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Uranyum Rezervi</div>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="font-mono-num text-base font-bold text-lime-300">{Math.floor(country.uranium)}</span>
                  <span className="font-mono-num text-[11px] text-slate-400">Bomba: {country.nukes}</span>
                </div>
              </div>
            </div>

            {/* Policy Controls Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px]">
              <div className="divide-y divide-white/10">
                {/* Tax Rate */}
                <div className="p-4 space-y-2">
                  <div className="flex justify-between">
                    <span className="font-bold text-slate-100">Vergi Oranı</span>
                    <span className="text-[11px] text-slate-400">Gelir / Refah Dengesi</span>
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-white/10 border border-white/12 rounded-[2px] overflow-hidden">
                    {POLICY_LEVELS.map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => onAction({ type: 'UPDATE_POLICIES', policies: { taxRate: lvl.id } })}
                        className={`py-1.5 text-[11px] font-semibold transition-colors ${
                          policies.taxRate === lvl.id
                            ? 'bg-[#c59b43] text-[#080c13] font-bold'
                            : 'bg-[#0d1420] text-slate-300 hover:bg-white/[0.04]'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Education Investment */}
                <div className="p-4 space-y-2">
                  <div className="flex justify-between">
                    <span className="font-bold text-slate-100">Eğitim Yatırımı</span>
                    <span className="text-[11px] text-emerald-300 font-mono-num">
                      Araştırma: {EDUCATION_INVEST_CONFIG[policies.educationInvestment].researchBonus >= 0 ? '+' : ''}
                      {Math.round(EDUCATION_INVEST_CONFIG[policies.educationInvestment].researchBonus * 100)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-white/10 border border-white/12 rounded-[2px] overflow-hidden">
                    {POLICY_LEVELS.map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() =>
                          onAction({ type: 'UPDATE_POLICIES', policies: { educationInvestment: lvl.id } })
                        }
                        className={`py-1.5 text-[11px] font-semibold transition-colors ${
                          policies.educationInvestment === lvl.id
                            ? 'bg-[#c59b43] text-[#080c13] font-bold'
                            : 'bg-[#0d1420] text-slate-300 hover:bg-white/[0.04]'
                        }`}
                      >
                        {EDUCATION_INVEST_CONFIG[lvl.id].label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="divide-y divide-white/10">
                {/* Defense Budget */}
                <div className="p-4 space-y-2">
                  <div className="flex justify-between">
                    <span className="font-bold text-slate-100">Savunma Bütçesi</span>
                    <span className="text-[11px] text-slate-300 font-mono-num">
                      Hedef Hazırlık: %{DEFENSE_BUDGET_CONFIG[policies.defenseBudget].readinessTarget}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-white/10 border border-white/12 rounded-[2px] overflow-hidden">
                    {POLICY_LEVELS.map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => onAction({ type: 'UPDATE_POLICIES', policies: { defenseBudget: lvl.id } })}
                        className={`py-1.5 text-[11px] font-semibold transition-colors ${
                          policies.defenseBudget === lvl.id
                            ? 'bg-[#c59b43] text-[#080c13] font-bold'
                            : 'bg-[#0d1420] text-slate-300 hover:bg-white/[0.04]'
                        }`}
                      >
                        {DEFENSE_BUDGET_CONFIG[lvl.id].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Infrastructure Investment */}
                <div className="p-4 space-y-2">
                  <div className="flex justify-between">
                    <span className="font-bold text-slate-100">Altyapı Yatırımı</span>
                    <span className="text-[11px] text-[#e2bd6b] font-mono-num">
                      Sanayi: {INFRA_INVEST_CONFIG[policies.infraInvestment].factoryBonus >= 0 ? '+' : ''}
                      {Math.round(INFRA_INVEST_CONFIG[policies.infraInvestment].factoryBonus * 100)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-white/10 border border-white/12 rounded-[2px] overflow-hidden">
                    {POLICY_LEVELS.map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() =>
                          onAction({ type: 'UPDATE_POLICIES', policies: { infraInvestment: lvl.id } })
                        }
                        className={`py-1.5 text-[11px] font-semibold transition-colors ${
                          policies.infraInvestment === lvl.id
                            ? 'bg-[#c59b43] text-[#080c13] font-bold'
                            : 'bg-[#0d1420] text-slate-300 hover:bg-white/[0.04]'
                        }`}
                      >
                        {INFRA_INVEST_CONFIG[lvl.id].label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Conscription Law */}
            <div className="p-4 border border-white/12 bg-[#080c13] rounded-[2px] space-y-2.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-bold text-slate-100">Askerlik ve Seferberlik Yasası</span>
                <span className="text-[11px] text-slate-400 font-mono-num">
                  İnsangücü: {CONSCRIPTION_LAW_CONFIG[policies.conscriptionLaw].manpowerFactor}x · İşgücü: -%
                  {Math.round(CONSCRIPTION_LAW_CONFIG[policies.conscriptionLaw].workforcePenalty * 100)}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 border border-white/12 rounded-[2px] overflow-hidden">
                {(Object.keys(CONSCRIPTION_LAW_CONFIG) as ConscriptionLaw[]).map((law) => {
                  const cfg = CONSCRIPTION_LAW_CONFIG[law];
                  const active = policies.conscriptionLaw === law;
                  return (
                    <button
                      key={law}
                      type="button"
                      onClick={() => onAction({ type: 'UPDATE_POLICIES', policies: { conscriptionLaw: law } })}
                      className={`p-2.5 text-left transition-colors ${
                        active
                          ? 'bg-[#21190c]/95 text-[#f0d18a]'
                          : 'bg-[#0d1420] text-slate-300 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="text-[11px] font-bold">{cfg.label}</div>
                      <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                        İnsangücü {cfg.manpowerFactor}x
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: RESOURCE MARKET, TRADE ROUTES & ALLIED LEND-LEASE */}
        {tab === 'market' && (
          <div className="space-y-4 text-xs">
            {/* Dynamic Supply-Demand Resource Market */}
            <div className="border border-white/12 bg-[#080c13] rounded-[2px]">
              <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[#f0d18a] uppercase tracking-wide flex items-center gap-2">
                  <ShoppingCart className="w-3.5 h-3.5 text-[#c59b43]" />
                  Küresel Hammadde Pazarı (Arz-Talep Fiyatı)
                </div>
                <span className="font-mono-num text-[11px] text-slate-400">
                  Mevcut Hazine: <strong className="text-[#e2bd6b]">{formatCompact(country.money)}</strong>
                </span>
              </div>

              <div className="divide-y divide-white/[0.08]">
                {(
                  [
                    { id: 'iron' as ResourceType, label: 'Demir ve Çelik', stock: resources.iron, net: resources.ironNet },
                    { id: 'oil' as ResourceType, label: 'Petrol ve Yakıt', stock: resources.oil, net: resources.oilNet },
                    { id: 'food' as ResourceType, label: 'Tarım ve Gıda', stock: resources.food, net: resources.foodNet },
                  ] as const
                ).map((item) => {
                  const spot = market.prices[item.id];
                  const trend = market.trend[item.id] || 0;
                  const demandIdx = market.globalDemand[item.id] ?? 100;
                  const supplyIdx = market.globalSupply[item.id] ?? 100;
                  const buy25 = getMarketTradeQuote(state, playerCountryId, item.id, 'buy', 25);
                  const sell25 = getMarketTradeQuote(state, playerCountryId, item.id, 'sell', 25);

                  return (
                    <div key={item.id} className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="font-bold text-slate-100 text-sm">{item.label}</span>
                          <span className="font-mono-num text-[11px] text-slate-300">
                            Stok: <strong>{Math.round(item.stock)}</strong> ({item.net >= 0 ? `+${item.net}` : item.net}/g)
                          </span>
                          <span className="font-mono-num text-[11px] text-[#e2bd6b]">
                            Birim (10 br): <strong>{spot}</strong>{' '}
                            {trend !== 0 && (
                              <span className={trend > 0 ? 'text-rose-300' : 'text-emerald-300'}>
                                ({trend > 0 ? `+${trend}` : trend})
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num flex flex-wrap items-center gap-3">
                          <span>Küresel Talep: {demandIdx} · Arz: {supplyIdx}</span>
                          {buy25.surchargePct > 0 && (
                            <span className="text-rose-300">Ambargo/Abluka İthalat Ek Primi: +%{buy25.surchargePct}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {[10, 25, 50].map((amt) => {
                          const qBuy = getMarketTradeQuote(state, playerCountryId, item.id, 'buy', amt);
                          return (
                            <button
                              key={`buy_${amt}`}
                              type="button"
                              disabled={country.money < qBuy.totalPrice}
                              onClick={() =>
                                onAction({ type: 'MARKET_TRADE', resource: item.id, side: 'buy', amount: amt })
                              }
                              className="px-2.5 py-1.5 rounded-[2px] bg-[#14251e] hover:bg-[#1c352b] border border-emerald-400/30 disabled:opacity-40 text-emerald-100 text-[11px] font-mono-num font-semibold transition-colors"
                            >
                              +{amt} Al ({formatCompact(qBuy.totalPrice)})
                            </button>
                          );
                        })}
                        {[10, 25, 50].map((amt) => {
                          const qSell = getMarketTradeQuote(state, playerCountryId, item.id, 'sell', amt);
                          return (
                            <button
                              key={`sell_${amt}`}
                              type="button"
                              disabled={item.stock < amt}
                              onClick={() =>
                                onAction({ type: 'MARKET_TRADE', resource: item.id, side: 'sell', amount: amt })
                              }
                              className="px-2.5 py-1.5 rounded-[2px] bg-[#241b10] hover:bg-[#332616] border border-[#c59b43]/35 disabled:opacity-40 text-[#f5dfa0] text-[11px] font-mono-num font-semibold transition-colors"
                            >
                              -{amt} Sat (+{formatCompact(qSell.totalPrice)})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Trade Routes & Allied Lend-Lease */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="border border-white/12 bg-[#080c13] rounded-[2px]">
                <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
                  <span className="font-bold text-slate-200 uppercase tracking-wide flex items-center gap-1.5">
                    <ArrowRightLeft className="w-3.5 h-3.5 text-[#c59b43]" />
                    Aktif Ticaret Yolları ({activeTradeRoutes.length})
                  </span>
                  <span className="font-mono-num text-[11px] text-emerald-300">
                    Toplam: +{formatCompact(economy.tradeIncome)}/g
                  </span>
                </div>
                {activeTradeRoutes.length === 0 ? (
                  <div className="p-4 text-slate-500 text-[11px]">
                    Diplomasi panelinden diğer devletlerle ticaret anlaşması imzalayarak gelir ve hammadde akışı kurabilirsiniz.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06] max-h-48 overflow-y-auto">
                    {activeTradeRoutes.map((route) => (
                      <div key={route.partnerId} className="px-4 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-200 truncate">{route.partnerName}</div>
                          <div className="text-[10px] text-slate-400">
                            {route.embargoed
                              ? 'Ambargo altında — hat kilitli'
                              : route.maritimeExposed
                                ? 'Deniz akını riski altında'
                                : 'Güvenli ticaret hattı'}
                          </div>
                        </div>
                        <div className="font-mono-num font-bold shrink-0">
                          {route.embargoed ? (
                            <span className="text-rose-400">0/g</span>
                          ) : (
                            <span className="text-emerald-300">+{formatCompact(route.dailyIncome)}/g</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-white/12 bg-[#080c13] rounded-[2px]">
                <div className="px-4 py-2.5 border-b border-white/10 font-bold text-slate-200 uppercase tracking-wide">
                  Müttefik Kaynak Transferi (İkmal Köprüsü)
                </div>
                {transferPartners.length === 0 ? (
                  <div className="p-4 text-slate-500 text-[11px]">
                    Kaynak göndermek için en az bir müttefik, savunma ortağı veya vasalınız olmalıdır.
                  </div>
                ) : (
                  <div className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">Hedef Devlet:</span>
                      <select
                        value={selectedTransferId}
                        onChange={(e) => setTransferTargetId(e.target.value)}
                        className="px-2.5 py-1 rounded-[2px] bg-[#0d1420] border border-white/15 text-xs text-slate-100 focus:outline-none focus:border-[#c59b43]"
                      >
                        {transferPartners.map((p) => (
                          <option key={p.id} value={p.id}>
                            {getCountryDisplay(state, p.id).name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        disabled={!selectedTransferId || resources.iron < 25}
                        onClick={() =>
                          onAction({ type: 'TRANSFER_RESOURCES', targetCountryId: selectedTransferId, iron: 25 })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-[11px] font-mono-num text-slate-200"
                      >
                        +25 Demir
                      </button>
                      <button
                        type="button"
                        disabled={!selectedTransferId || resources.oil < 25}
                        onClick={() =>
                          onAction({ type: 'TRANSFER_RESOURCES', targetCountryId: selectedTransferId, oil: 25 })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-[11px] font-mono-num text-[#e2bd6b]"
                      >
                        +25 Petrol
                      </button>
                      <button
                        type="button"
                        disabled={!selectedTransferId || resources.food < 25}
                        onClick={() =>
                          onAction({ type: 'TRANSFER_RESOURCES', targetCountryId: selectedTransferId, food: 25 })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-[11px] font-mono-num text-emerald-300"
                      >
                        +25 Gıda
                      </button>
                      <button
                        type="button"
                        disabled={!selectedTransferId || country.money < 5000}
                        onClick={() =>
                          onAction({ type: 'TRANSFER_RESOURCES', targetCountryId: selectedTransferId, money: 5000 })
                        }
                        className="py-1.5 px-2 rounded-[2px] bg-[#131b29] hover:bg-[#1b273b] border border-white/12 disabled:opacity-40 text-[11px] font-mono-num text-sky-300"
                      >
                        +5K Hazine
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: TRENDS */}
        {tab === 'trends' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <TrendSvgChart
              title="Hazine & Kamu Borcu Seyri"
              history={economicHistory}
              series={[
                { label: 'Hazine', color: '#c59b43', accessor: (p) => p.treasury, compact: true },
                { label: 'Borç', color: '#f87171', accessor: (p) => p.debt, compact: true },
              ]}
            />
            <TrendSvgChart
              title="GSYH (GDP) Büyümesi"
              history={economicHistory}
              series={[
                { label: 'GSYH', color: '#38bdf8', accessor: (p) => p.gdp, compact: true },
                { label: 'Günlük Net', color: '#34d399', accessor: (p) => p.netIncome, compact: true },
              ]}
            />
            <TrendSvgChart
              title="Enflasyon & İşsizlik (%)"
              history={economicHistory}
              series={[
                { label: 'Enflasyon', color: '#fb923c', accessor: (p) => p.inflation, suffix: '%' },
                { label: 'İşsizlik', color: '#94a3b8', accessor: (p) => p.unemployment, suffix: '%' },
              ]}
            />
            <TrendSvgChart
              title="Toplumsal İstikrar & Mutluluk"
              history={economicHistory}
              series={[
                { label: 'İstikrar', color: '#34d399', accessor: (p) => p.stability, suffix: '%' },
                { label: 'Mutluluk', color: '#facc15', accessor: (p) => p.happiness, suffix: '%' },
              ]}
            />
          </div>
        )}
      </div>
    </PanelShell>
  );
};
