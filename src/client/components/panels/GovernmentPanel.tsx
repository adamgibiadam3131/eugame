import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Clock, Crown, Info, Lock, Sparkles, X } from 'lucide-react';
import type {
  ClientAction,
  FormableSpec,
  GameState,
  IdeologyType,
  MapDataStatic,
  PoliticalDecisionCategory,
} from '../../../shared/types.ts';
import { FOCUS_TREE, IDEOLOGY_DETAILS } from '../../../shared/data/focusTree.ts';
import {
  DECISION_CATEGORY_LABELS,
  POLITICAL_DECISIONS,
  type PoliticalDecisionSpec,
  evaluateFormable,
  evaluateFormableQuestChain,
  evaluatePoliticalDecision,
  formatCompact,
  getCountryDisplay,
  getFormablesForCountry,
  getPoliticalPowerStats,
  getSocietyPoliticsBreakdown,
} from '../../../shared/utils/gameHelpers.ts';
import { CountryFlag } from '../CountryFlag.tsx';
import { IconPoliticalPower } from '../GameIcons.tsx';
import { PanelShell } from './PanelShell.tsx';

interface GovernmentPanelProps {
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string;
  onAction: (action: ClientAction) => void;
  onClose: () => void;
}

const IDEOLOGY_ORDER: IdeologyType[] = ['communism', 'democracy', 'fascism', 'monarchy'];

const DECISION_CATEGORIES: Array<{ id: 'all' | PoliticalDecisionCategory; label: string }> = [
  { id: 'all', label: 'Tümü' },
  { id: 'economy', label: DECISION_CATEGORY_LABELS.economy },
  { id: 'military', label: DECISION_CATEGORY_LABELS.military },
  { id: 'social', label: DECISION_CATEGORY_LABELS.social },
  { id: 'diplomacy', label: DECISION_CATEGORY_LABELS.diplomacy },
  { id: 'propaganda', label: DECISION_CATEGORY_LABELS.propaganda },
];

type ConfirmPayload =
  | { kind: 'decision'; spec: PoliticalDecisionSpec; pp: number; money: number; dp: number }
  | { kind: 'ideology'; ideology: IdeologyType; money: number; dp: number }
  | { kind: 'formable'; spec: FormableSpec };

function getHealthBand(value: number, inverted = false): {
  barClass: string;
  textClass: string;
  label: string;
} {
  if (inverted) {
    if (value >= 60) return { barClass: 'bg-rose-500', textClass: 'text-rose-400', label: 'Tehlikeli' };
    if (value >= 30) return { barClass: 'bg-amber-400', textClass: 'text-amber-300', label: 'Artıyor' };
    return { barClass: 'bg-emerald-500', textClass: 'text-emerald-300', label: 'Düşük' };
  }
  if (value < 40) return { barClass: 'bg-rose-500', textClass: 'text-rose-400', label: 'Kritik' };
  if (value < 70) return { barClass: 'bg-amber-400', textClass: 'text-amber-300', label: 'Dengeli' };
  return { barClass: 'bg-emerald-500', textClass: 'text-emerald-300', label: 'Güçlü' };
}

function fmtSignedPct(val: number): string {
  const pct = Math.round(val * 100);
  if (pct === 0) return '%0';
  return pct > 0 ? `+%${pct}` : `%${pct}`;
}

export const GovernmentPanel: React.FC<GovernmentPanelProps> = ({
  state,
  mapData,
  playerCountryId,
  onAction,
  onClose,
}) => {
  const [tab, setTab] = useState<'decisions' | 'ideology' | 'focus' | 'formables'>('decisions');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PoliticalDecisionCategory>('all');
  const [hoveredDecisionId, setHoveredDecisionId] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmPayload | null>(null);
  const [relocateTargetId, setRelocateTargetId] = useState<string>('');

  const country = state.countries[playerCountryId];

  const provinceNameMap = useMemo(
    () => new Map(mapData.provinces.map((p) => [p.id, p.name])),
    [mapData.provinces]
  );

  const controlledProvs = useMemo(
    () =>
      Object.values(state.provinces)
        .filter((p) => p.controllerId === playerCountryId)
        .map((p) => ({
          id: p.id,
          name: provinceNameMap.get(p.id) || p.id,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'tr')),
    [state.provinces, playerCountryId, provinceNameMap]
  );

  const formableEntries = useMemo(() => {
    if (!country) return [];
    return getFormablesForCountry(playerCountryId)
      .map((spec) => ({
        spec,
        evalRes: evaluateFormable(state, mapData, playerCountryId, spec),
      }))
      .filter((entry) => entry.evalRes.mapSupported);
  }, [country, mapData, playerCountryId, state]);

  const ppStats = useMemo(
    () => getPoliticalPowerStats(state, playerCountryId),
    [state, playerCountryId]
  );

  const breakdown = useMemo(
    () => getSocietyPoliticsBreakdown(state, playerCountryId),
    [state, playerCountryId]
  );

  const evaluatedDecisions = useMemo(() => {
    if (!country) return [];
    const statusOrder: Record<string, number> = {
      available: 0,
      pending: 1,
      cooldown: 2,
      insufficient_resources: 3,
      locked: 4,
      completed_onetime: 5,
    };
    return POLITICAL_DECISIONS.filter(
      (dec) => categoryFilter === 'all' || dec.category === categoryFilter
    )
      .map((spec) => ({
        spec,
        evalRes: evaluatePoliticalDecision(state, playerCountryId, spec),
      }))
      .sort((a, b) => {
        const diff = (statusOrder[a.evalRes.status] ?? 9) - (statusOrder[b.evalRes.status] ?? 9);
        if (diff !== 0) return diff;
        return a.spec.ppCost - b.spec.ppCost;
      });
  }, [categoryFilter, country, playerCountryId, state]);

  if (!country) return null;

  const { society, politics } = country;
  const display = getCountryDisplay(state, playerCountryId);
  const pendingEvents = politics.pendingEvents || [];

  const stabBand = getHealthBand(politics.stability);
  const supportBand = getHealthBand(politics.rulingSupport);
  const happyBand = getHealthBand(society.happiness);
  const eduBand = getHealthBand(society.education);
  const warBand = getHealthBand(society.warWeariness, true);

  const executeConfirmedAction = () => {
    if (!confirmModal) return;
    if (confirmModal.kind === 'decision') {
      onAction({ type: 'POLITICAL_DECISION', decisionId: confirmModal.spec.id });
    } else if (confirmModal.kind === 'ideology') {
      onAction({ type: 'SWITCH_IDEOLOGY', ideology: confirmModal.ideology });
    } else if (confirmModal.kind === 'formable') {
      onAction({ type: 'FORM_NATION', formableId: confirmModal.spec.id });
    }
    setConfirmModal(null);
  };

  return (
    <PanelShell
      title="Hükümet, Toplum ve Devlet"
      helpText="Siyasi Güç, devlet istikrarı ve halk memnuniyetini yönetin; kapsamlı siyasi kararlar çıkarın, rejim karşılaştırıp yönetim biçimi değiştirin, ulusal odak ağacında ilerleyin veya tarihî devlet dönüşümlerini ilan edin."
      onClose={onClose}
      widthClass="max-w-[1040px]"
    >
      <div className="space-y-4">
        {/* Top Command Strip: Political Power + 5 Color-Coded Metrics with Hover Breakdowns */}
        <div className="grid grid-cols-1 lg:grid-cols-12 border border-white/12 bg-[#080c13] rounded-[2px] divide-y lg:divide-y-0 lg:divide-x divide-white/10 text-xs">
          {/* Political Power Ledger Cell */}
          <div className="lg:col-span-3 px-3.5 py-2.5 relative group">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#e2bd6b]">
                <IconPoliticalPower className="w-4 h-4 shrink-0" />
                <span>Siyasi Güç</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 cursor-help">
                <Info className="w-3 h-3" />
                Etkenler
              </span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-mono-num text-base font-bold text-[#f5dfa0]">
                {Math.floor(ppStats.current)}
                <span className="text-[11px] font-normal text-slate-400">/{ppStats.max}</span>
              </span>
              <span className="font-mono-num text-[11px] text-emerald-300">
                +{ppStats.daily}/g · +{ppStats.weekly}/hf
              </span>
            </div>
            <div className="mt-1.5 h-1 w-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-[#c59b43] transition-all duration-200"
                style={{ width: `${Math.min(100, (ppStats.current / ppStats.max) * 100)}%` }}
              />
            </div>

            {/* Hover Breakdown Tooltip */}
            <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-0 top-full mt-1 z-40 w-64 p-3 cmd-panel rounded-[2px] border border-[#c59b43]/40 space-y-1.5 shadow-xl">
              <div className="text-[11px] font-semibold text-[#f0d18a] border-b border-white/10 pb-1">
                Siyasi Güç Günlük Akışı (+{ppStats.daily}/gün)
              </div>
              {ppStats.factors.map((f) => (
                <div key={f.label} className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">{f.label}</span>
                  <span
                    className={`font-mono-num font-semibold ${
                      f.delta >= 0 ? 'text-emerald-300' : 'text-rose-400'
                    }`}
                  >
                    {f.delta >= 0 ? `+${f.delta}` : f.delta}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 5 Society & Politics Progress Metrics */}
          <div className="lg:col-span-9 grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-white/10">
            {[
              {
                key: 'stability',
                label: 'İstikrar',
                value: Math.round(politics.stability),
                band: stabBand,
                factors: breakdown.stability,
                suffix: '',
              },
              {
                key: 'rulingSupport',
                label: 'İktidar Desteği',
                value: Math.round(politics.rulingSupport),
                band: supportBand,
                factors: breakdown.rulingSupport,
                suffix: '',
              },
              {
                key: 'happiness',
                label: 'Halk Mutluluğu',
                value: Math.round(society.happiness),
                band: happyBand,
                factors: breakdown.happiness,
                suffix: '',
              },
              {
                key: 'education',
                label: 'Eğitim / Refah',
                value: Math.round(society.education),
                band: eduBand,
                factors: null,
                suffix: ` · Refah %${Math.round(society.livingStandard)}`,
                subMeta: `Nüfus ${(society.population / 1000).toFixed(1)}M (+%${society.growthRate.toFixed(1)})`,
              },
              {
                key: 'warWeariness',
                label: 'Savaş Yorgunluğu',
                value: Math.round(society.warWeariness),
                band: warBand,
                factors: breakdown.warWeariness,
                suffix: '',
              },
            ].map((m) => (
              <div key={m.key} className="px-3 py-2.5 relative group">
                <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
                  <span className="truncate">{m.label}</span>
                  <span className={`font-semibold ${m.band.textClass}`}>{m.band.label}</span>
                </div>
                <div className="mt-1 font-mono-num text-sm font-bold text-slate-100">
                  %{m.value}
                  {m.suffix && <span className="text-[10px] font-normal text-slate-400">{m.suffix}</span>}
                </div>
                <div className="mt-1.5 h-1 w-full bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full ${m.band.barClass} transition-all duration-200`}
                    style={{ width: `${Math.min(100, Math.max(0, m.value))}%` }}
                  />
                </div>
                {m.subMeta && (
                  <div className="mt-1 text-[10px] font-mono-num text-slate-400 truncate">
                    {m.subMeta}
                  </div>
                )}

                {m.factors && (
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-0 top-full mt-1 z-40 w-56 p-2.5 cmd-panel rounded-[2px] border border-white/20 space-y-1 shadow-xl">
                    <div className="text-[10px] font-semibold text-slate-200 border-b border-white/10 pb-1">
                      Bu değeri neler etkiliyor?
                    </div>
                    {m.factors.map((f) => (
                      <div key={f.label} className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-300 truncate pr-2">{f.label}</span>
                        <span
                          className={`font-mono-num font-semibold shrink-0 ${
                            f.delta >= 0 ? 'text-emerald-300' : 'text-rose-400'
                          }`}
                        >
                          {f.delta >= 0 ? `+${f.delta}` : f.delta}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Binding War Weariness Warning & Crisis Log */}
        {(society.warWeariness >= 30 || politics.lastCrisisNote) && (
          <div
            className={`px-3.5 py-2.5 border rounded-[2px] space-y-1 text-xs ${
              society.warWeariness >= 68
                ? 'border-rose-500/45 bg-[#220d11]/90 text-rose-100'
                : 'border-amber-400/35 bg-[#1b140b]/85 text-amber-100'
            }`}
          >
            {society.warWeariness >= 30 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  <AlertTriangle className={`w-4 h-4 shrink-0 ${society.warWeariness >= 68 ? 'text-rose-400' : 'text-amber-400'}`} />
                  <span>
                    {society.warWeariness >= 68
                      ? 'KRİTİK SAVAŞ YORGUNLUĞU (%' + Math.round(society.warWeariness) + ') — Darbe ve İsyan Riski!'
                      : 'Savaş Yorgunluğu Baskısı (%' + Math.round(society.warWeariness) + ')'}
                  </span>
                </div>
                <span className="font-mono-num text-[11px] text-slate-300">
                  Üretim -%{Math.round((society.warWeariness - 25) * 0.45)} · Seferberlik -%{Math.round((society.warWeariness - 30) * 0.55)}
                  {society.warWeariness >= 55 ? ` · Ordu Gücü -%${Math.min(16, Math.round((society.warWeariness - 50) * 0.3))}` : ''}
                </span>
              </div>
            )}
            {politics.lastCrisisNote && (
              <div className="text-[11px] text-rose-200/90 font-mono-num">
                {politics.lastCrisisNote}
                {(politics.coupCount || 0) > 0 ? ` (Toplam Darbe: ${politics.coupCount})` : ''}
              </div>
            )}
          </div>
        )}

        {/* Capital Fall / Exile Government / Demilitarization Status Banner */}
        {(country.capitalFallen ||
          country.exileGovernment ||
          country.capitalRelocation ||
          (country.demilitarizedUntilDay && state.day < country.demilitarizedUntilDay)) && (
          <div className="px-3.5 py-2.5 border border-rose-400/35 bg-[#1b0f13]/85 rounded-[2px] space-y-2 text-xs">
            {(country.capitalFallen || country.exileGovernment) && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <div>
                    <span className="font-bold">
                      {country.exileGovernment
                        ? 'Sürgün Hükümeti Aktif (-%32 Sanayi · -%35 Vergi · -%15 Komuta)'
                        : 'Başkent Düştü (-%24 Sanayi · -%22 Vergi · -%10 Komuta)'}
                    </span>
                    <span className="text-[11px] text-slate-300 ml-2">
                      {country.exileGovernment
                        ? 'Toprak kalmadı; müttefiklerin savaşı devam ediyor.'
                        : 'Başkent düşmanı elinde. Güvenli bir eyalete yeni başkent kurabilirsiniz.'}
                    </span>
                  </div>
                </div>

                {country.capitalRelocation ? (
                  <span className="font-mono-num text-[11px] font-semibold text-[#f0d18a]">
                    Yeni Başkent: {provinceNameMap.get(country.capitalRelocation.targetProvinceId) || country.capitalRelocation.targetProvinceId} ({country.capitalRelocation.daysRemaining}g)
                  </span>
                ) : controlledProvs.length > 0 ? (
                  <div className="flex items-center gap-1.5">
                    <select
                      value={relocateTargetId || controlledProvs[0].id}
                      onChange={(e) => setRelocateTargetId(e.target.value)}
                      className="px-2 py-1 rounded-[2px] bg-[#0b1019] border border-white/15 text-[11px] text-slate-100 focus:outline-none focus:border-[#c59b43]"
                    >
                      {controlledProvs.map((cp) => (
                        <option key={cp.id} value={cp.id}>
                          {cp.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={ppStats.current < 20 || country.money < 6000}
                      onClick={() =>
                        onAction({
                          type: 'RELOCATE_CAPITAL',
                          provinceId: relocateTargetId || controlledProvs[0].id,
                        })
                      }
                      className="px-2.5 py-1 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac52] disabled:opacity-40 text-[#080c13] text-[11px] font-bold font-mono-num whitespace-nowrap transition-colors"
                    >
                      Başkenti Taşı (20 SG · 6K · 5g)
                    </button>
                  </div>
                ) : null}
              </div>
            )}

            {country.demilitarizedUntilDay && state.day < country.demilitarizedUntilDay && (
              <div className="text-[11px] text-amber-300 font-mono-num">
                Silahsızlanma Anlaşması: {country.demilitarizedUntilDay - state.day} gün boyunca yeni asker eğitilemez.
              </div>
            )}
          </div>
        )}

        {/* Active Event Chains Strip (if any pending delayed outcomes exist) */}
        {pendingEvents.length > 0 && (
          <div className="px-3.5 py-2 border border-[#c59b43]/35 bg-[#161209]/70 rounded-[2px] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
            <span className="flex items-center gap-1.5 font-semibold text-[#f0d18a]">
              <Clock className="w-3.5 h-3.5" />
              Süren Olay Zincirleri:
            </span>
            {pendingEvents.map((ev) => {
              const daysLeft = Math.max(1, ev.triggerDay - state.day);
              return (
                <span key={ev.id} className="text-slate-200 font-mono-num">
                  {ev.title} ({daysLeft} gün kaldı)
                </span>
              );
            })}
          </div>
        )}

        {/* Section Underline Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-white/12">
          <button
            type="button"
            onClick={() => setTab('decisions')}
            className={`px-4 py-2 text-xs font-bold tracking-wide flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === 'decisions'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Siyasi Kararlar ({POLITICAL_DECISIONS.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('ideology')}
            className={`px-4 py-2 text-xs font-bold tracking-wide border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === 'ideology'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Yönetim Biçimi · {IDEOLOGY_DETAILS[country.ideology].name}
          </button>
          <button
            type="button"
            onClick={() => setTab('focus')}
            className={`px-4 py-2 text-xs font-bold tracking-wide border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === 'focus'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Ulusal Odak Ağacı ({country.completedFocuses.length}/{FOCUS_TREE.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('formables')}
            className={`px-4 py-2 text-xs font-bold tracking-wide flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === 'formables'
                ? 'border-[#c59b43] text-[#f0d18a]'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            Ülke Dönüşümleri ({formableEntries.length})
          </button>
        </div>

        {/* Tab 1: Political Decisions */}
        {tab === 'decisions' && (
          <div className="space-y-3">
            {/* Category Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#080c13] border border-white/10 rounded-[2px]">
                {DECISION_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`px-3 py-1 text-[11px] font-semibold rounded-[2px] transition-colors whitespace-nowrap shrink-0 ${
                      categoryFilter === cat.id
                        ? 'bg-[#2a2112] text-[#f0d18a] border border-[#c59b43]/50'
                        : 'text-slate-400 hover:text-slate-100 border border-transparent'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-400">
                Uygulanabilir kararlar en üstte listelenir · Tekrar kullanımlarda maliyet artar
              </span>
            </div>

            {/* 2-Column Decision Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {evaluatedDecisions.map(({ spec, evalRes }) => {
                const isHovered = hoveredDecisionId === spec.id;
                const isCompletedOneTime = evalRes.status === 'completed_onetime';
                const isLocked = evalRes.status === 'locked';
                const isPending = evalRes.status === 'pending';
                const isCooldown = evalRes.status === 'cooldown';

                const cardBorder = evalRes.canExecute
                  ? 'border-[#c59b43]/50 bg-[#0b1019]'
                  : isCompletedOneTime
                  ? 'border-emerald-500/35 bg-[#091310]'
                  : 'border-white/10 bg-[#080c13] opacity-90';

                let buttonLabel = 'Uygula';
                if (isCompletedOneTime) buttonLabel = 'Tamamlandı';
                else if (isPending) buttonLabel = `Sürüyor (${evalRes.pendingDaysLeft}g)`;
                else if (isCooldown) buttonLabel = `Bekleme: ${evalRes.cooldownRemaining}g`;
                else if (isLocked) buttonLabel = 'Koşul Eksik';
                else if (evalRes.status === 'insufficient_resources') buttonLabel = 'Kaynak Yetersiz';

                return (
                  <div
                    key={spec.id}
                    onMouseEnter={() => setHoveredDecisionId(spec.id)}
                    onMouseLeave={() => setHoveredDecisionId((cur) => (cur === spec.id ? null : cur))}
                    className={`border rounded-[2px] p-3.5 flex flex-col justify-between gap-2.5 transition-colors duration-150 ${cardBorder}`}
                  >
                    <div className="space-y-2">
                      {/* Quiet 1-line text kicker (Zero Pills) */}
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 font-mono-num">
                        <span>
                          {DECISION_CATEGORY_LABELS[spec.category]}
                          <span aria-hidden="true"> · </span>
                          {spec.oneTime ? 'Tek Seferlik' : `Bekleme ${spec.cooldownDays}g`}
                          {spec.eventChain ? ` · ${spec.eventChain.delayDays}g Olay` : ''}
                        </span>
                        {evalRes.uses > 0 && !spec.oneTime && (
                          <span className="text-amber-300">
                            Tekrar #{evalRes.uses} (Etki %{Math.round(evalRes.effectScale * 100)})
                          </span>
                        )}
                      </div>

                      <div>
                        <h4 className="text-[13px] font-bold text-slate-100 leading-snug">
                          {spec.name}
                        </h4>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {spec.description}
                        </p>
                      </div>

                      {/* Positive vs Negative Effects */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5 border-t border-white/[0.06] text-[11px]">
                        <div className="space-y-0.5">
                          <div className="text-[10px] font-semibold text-emerald-400">Olumlu Etki</div>
                          {spec.positiveEffects.map((ef) => (
                            <div key={ef} className="text-emerald-200/95 leading-snug">
                              + {ef}
                            </div>
                          ))}
                        </div>
                        <div className="space-y-0.5">
                          <div className="text-[10px] font-semibold text-rose-400">Bedel / Risk</div>
                          {spec.negativeEffects.map((ef) => (
                            <div key={ef} className="text-rose-200/85 leading-snug">
                              − {ef}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Explicit Lock Requirements */}
                      {evalRes.lockReasons.length > 0 && (
                        <div className="px-2.5 py-1.5 border border-rose-500/30 bg-rose-950/25 rounded-[2px] text-[11px] text-rose-300 flex items-start gap-1.5">
                          <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{evalRes.lockReasons.join(' · ')}</span>
                        </div>
                      )}

                      {/* Hover Before -> After Metric Preview */}
                      {isHovered && evalRes.previewChanges.length > 0 && (
                        <div className="px-2.5 py-1.5 border border-[#c59b43]/30 bg-[#141008] rounded-[2px] text-[11px] flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-num">
                          <span className="text-[#e2bd6b] font-sans font-semibold">Önizleme:</span>
                          {evalRes.previewChanges.map((ch) => (
                            <span key={ch.label} className="text-slate-200">
                              {ch.label}:{' '}
                              <span className="text-slate-400">{ch.before}</span> →{' '}
                              <strong className={ch.positive ? 'text-emerald-300' : 'text-rose-300'}>
                                {ch.after}
                              </strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Cost & Action Footer */}
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono-num text-slate-300">
                        <span
                          className={
                            ppStats.current >= evalRes.scaledPpCost
                              ? 'text-[#f0d18a]'
                              : 'text-rose-400'
                          }
                        >
                          {evalRes.scaledPpCost} SG
                        </span>
                        {evalRes.scaledMoneyCost > 0 && (
                          <span
                            className={
                              country.money >= evalRes.scaledMoneyCost
                                ? 'text-amber-200'
                                : 'text-rose-400'
                            }
                          >
                            {formatCompact(evalRes.scaledMoneyCost)} Para
                          </span>
                        )}
                        {evalRes.scaledDpCost > 0 && (
                          <span
                            className={
                              country.diplomacyPoints >= evalRes.scaledDpCost
                                ? 'text-sky-200'
                                : 'text-rose-400'
                            }
                          >
                            {evalRes.scaledDpCost} DP
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!evalRes.canExecute}
                        onClick={() => {
                          if (spec.majorConfirm) {
                            setConfirmModal({
                              kind: 'decision',
                              spec,
                              pp: evalRes.scaledPpCost,
                              money: evalRes.scaledMoneyCost,
                              dp: evalRes.scaledDpCost,
                            });
                          } else {
                            onAction({ type: 'POLITICAL_DECISION', decisionId: spec.id });
                          }
                        }}
                        className={`px-3 py-1.5 rounded-[2px] text-[11px] font-bold font-mono-num whitespace-nowrap shrink-0 transition-colors border ${
                          evalRes.canExecute
                            ? 'bg-[#c59b43] hover:bg-[#d6ac53] border-transparent text-[#080c13]'
                            : isCompletedOneTime
                            ? 'bg-emerald-950/40 border-emerald-500/35 text-emerald-300'
                            : 'bg-white/[0.03] border-white/[0.08] text-slate-500'
                        }`}
                      >
                        {buttonLabel}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Ideologies & Regime Comparison Matrix */}
        {tab === 'ideology' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 border border-white/12 bg-[#080c13] rounded-[2px]">
              {IDEOLOGY_ORDER.map((id) => {
                const spec = IDEOLOGY_DETAILS[id];
                const isCurrent = country.ideology === id;
                const hasDiscount = country.completedFocuses.some(
                  (fid) => FOCUS_TREE.find((f) => f.id === fid)?.effects.ideologyDiscount === id
                );
                const moneyCost = hasDiscount
                  ? Math.round(spec.switchCostMoney * 0.5)
                  : spec.switchCostMoney;
                const dipCost = hasDiscount
                  ? Math.round(spec.switchCostDiplomacy * 0.5)
                  : spec.switchCostDiplomacy;
                const canSwitch =
                  !isCurrent && country.money >= moneyCost && country.diplomacyPoints >= dipCost;
                const dailyPpMod = id === 'democracy' ? '+0.25' : id === 'monarchy' ? '+0.20' : '+0.15';

                return (
                  <div
                    key={id}
                    className={`p-4 flex flex-col justify-between gap-3 ${
                      isCurrent ? 'bg-[#1c160b]/65' : ''
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                        <span className="font-display text-lg font-bold tracking-wide text-white">
                          {spec.name}
                        </span>
                        {isCurrent && (
                          <span className="text-[10px] font-bold text-[#e2bd6b]">Mevcut Rejim</span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {spec.description}
                      </p>

                      {/* Structured Regime Comparison Metrics */}
                      <div className="divide-y divide-white/[0.06] border-y border-white/10 text-[11px] font-mono-num">
                        {[
                          { label: 'İnsangücü', val: fmtSignedPct(spec.manpowerMod), raw: spec.manpowerMod },
                          { label: 'Vergi Geliri', val: fmtSignedPct(spec.taxMod), raw: spec.taxMod },
                          { label: 'Araştırma', val: fmtSignedPct(spec.researchMod), raw: spec.researchMod },
                          { label: 'Saldırı Gücü', val: fmtSignedPct(spec.attackMod), raw: spec.attackMod },
                          { label: 'Savunma Gücü', val: fmtSignedPct(spec.defenseMod), raw: spec.defenseMod },
                          {
                            label: 'Fabrika Verimi',
                            val: fmtSignedPct(spec.factoryEfficiencyMod),
                            raw: spec.factoryEfficiencyMod,
                          },
                          { label: 'Günlük Siyasi Güç', val: dailyPpMod, raw: 1 },
                        ].map((row) => (
                          <div key={row.label} className="py-1 flex items-center justify-between">
                            <span className="font-sans text-slate-400">{row.label}</span>
                            <span
                              className={
                                row.raw > 0
                                  ? 'text-emerald-300 font-semibold'
                                  : row.raw < 0
                                  ? 'text-rose-400 font-semibold'
                                  : 'text-slate-500'
                              }
                            >
                              {row.val}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {!isCurrent && (
                      <button
                        type="button"
                        disabled={!canSwitch}
                        onClick={() =>
                          setConfirmModal({
                            kind: 'ideology',
                            ideology: id,
                            money: moneyCost,
                            dp: dipCost,
                          })
                        }
                        className="w-full py-1.5 rounded-[2px] bg-[#162030] hover:bg-[#c59b43] hover:text-[#080c13] border border-white/15 disabled:opacity-40 text-xs font-semibold text-slate-100 transition-colors font-mono-num"
                      >
                        Geçiş: {formatCompact(moneyCost)} · {dipCost} DP
                        {hasDiscount ? ' (%50 İndirim)' : ''}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 3: National Focus Tree with SVG Prerequisite Connectors */}
        {tab === 'focus' && (
          <div className="relative border border-white/12 bg-[#080c13] rounded-[2px] p-3">
            {/* Desktop SVG Prerequisite Lines behind the 3x5 Grid */}
            <svg
              viewBox="0 0 1000 360"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="hidden lg:block pointer-events-none absolute inset-3 w-[calc(100%-1.5rem)] h-[calc(100%-1.5rem)] z-0"
            >
              {FOCUS_TREE.map((node) => {
                const nx = (node.col - 0.5) * 200;
                const ny = (node.row - 0.5) * 120;
                const nodeDone = country.completedFocuses.includes(node.id);
                const nodePrereqsMet = node.prerequisites.every((p) =>
                  country.completedFocuses.includes(p)
                );

                return node.prerequisites.map((preId) => {
                  const pre = FOCUS_TREE.find((f) => f.id === preId);
                  if (!pre) return null;
                  const px = (pre.col - 0.5) * 200;
                  const py = (pre.row - 0.5) * 120;
                  const preDone = country.completedFocuses.includes(pre.id);
                  const stroke =
                    preDone && nodeDone
                      ? '#34d399'
                      : preDone && nodePrereqsMet
                      ? '#e8c468'
                      : 'rgba(148, 163, 184, 0.25)';
                  const strokeWidth = preDone ? 2.4 : 1.4;
                  const midY = (py + ny) * 0.5;
                  return (
                    <path
                      key={`${preId}->${node.id}`}
                      d={`M ${px} ${py + 28} C ${px} ${midY}, ${nx} ${midY}, ${nx} ${ny - 28}`}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeDasharray={preDone ? undefined : '4 4'}
                    />
                  );
                });
              })}
            </svg>

            <div className="relative z-10 space-y-4">
              {[1, 2, 3].map((rowNum) => {
                const rowNodes = FOCUS_TREE.filter((f) => f.row === rowNum).sort(
                  (a, b) => a.col - b.col
                );
                return (
                  <div key={rowNum} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {rowNodes.map((node) => {
                      const completed = country.completedFocuses.includes(node.id);
                      const prereqsMet = node.prerequisites.every((p) =>
                        country.completedFocuses.includes(p)
                      );
                      const canComplete =
                        !completed && prereqsMet && country.diplomacyPoints >= node.costDiplomacy;

                      return (
                        <div
                          key={node.id}
                          className={`p-3 border rounded-[2px] flex flex-col justify-between gap-2 min-h-[106px] ${
                            completed
                              ? 'bg-[#0e2219] border-emerald-500/45'
                              : prereqsMet
                              ? 'bg-[#0d1420] border-[#c59b43]/40'
                              : 'bg-[#090d14]/90 border-white/10 opacity-60'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-100 leading-snug">
                              {node.name}
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                              {node.description}
                            </p>
                          </div>

                          {completed ? (
                            <div className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1 pt-1">
                              <Check className="w-3.5 h-3.5" /> Tamamlandı
                            </div>
                          ) : !prereqsMet ? (
                            <div className="text-[11px] text-slate-500 flex items-center gap-1 pt-1">
                              <Lock className="w-3 h-3" /> Ön odak gerekli
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={!canComplete}
                              onClick={() => onAction({ type: 'COMPLETE_FOCUS', focusId: node.id })}
                              className="w-full py-1.5 rounded-[2px] bg-[#162030] hover:bg-[#1e2d44] border border-white/15 disabled:bg-white/[0.03] disabled:border-white/[0.06] disabled:text-slate-500 text-slate-100 text-[11px] font-semibold font-mono-num transition-colors"
                            >
                              Uygula ({node.costDiplomacy} DP)
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 4: Formable Nations (Ülke Dönüşümleri — Devlet İstikrarı Şartı Kaldırıldı) */}
        {tab === 'formables' && (
          <div className="space-y-3">
            <div className="px-4 py-2.5 border border-white/10 bg-[#080c13] rounded-[2px] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5">
                <CountryFlag countryId={playerCountryId} state={state} className="w-7 h-4.5" />
                <span className="text-slate-300">
                  Mevcut Devlet: <strong className="text-slate-100">{display.name}</strong>
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                Gerekli eyaletler ve devlet şartları sağlandığında ülkenizi yeni tarihî unvan, bayrak ve kalıcı güç bonuslarıyla yeniden ilan edebilirsiniz.
              </span>
            </div>

            {formableEntries.length === 0 ? (
              <div className="p-5 border border-white/10 bg-[#080c13] rounded-[2px] text-xs text-slate-400">
                Bu devlet için aktif harita üzerinde tanımlı bir ülke dönüşümü bulunmuyor.
              </div>
            ) : (
              <div className="space-y-3">
                {formableEntries.map(({ spec, evalRes }) => {
                  const missingNames = evalRes.missingIds.map(
                    (id) => provinceNameMap.get(id) || id
                  );
                  const questEval = evaluateFormableQuestChain(
                    state,
                    mapData,
                    playerCountryId,
                    spec
                  );

                  const bonusEntries: string[] = [];
                  if (spec.modifiers.infantryAttack)
                    bonusEntries.push(`+${Math.round(spec.modifiers.infantryAttack * 100)}% Piyade Saldırısı`);
                  if (spec.modifiers.tankAttack)
                    bonusEntries.push(`+${Math.round(spec.modifiers.tankAttack * 100)}% Tank Saldırısı`);
                  if (spec.modifiers.defenseBonus)
                    bonusEntries.push(`+${Math.round(spec.modifiers.defenseBonus * 100)}% Savunma`);
                  if (spec.modifiers.taxBonus)
                    bonusEntries.push(`+${Math.round(spec.modifiers.taxBonus * 100)}% Vergi Geliri`);
                  if (spec.modifiers.factoryEfficiency)
                    bonusEntries.push(`+${Math.round(spec.modifiers.factoryEfficiency * 100)}% Sanayi Verimi`);
                  if (spec.modifiers.manpowerFactor)
                    bonusEntries.push(`+${Math.round(spec.modifiers.manpowerFactor * 100)}% İnsangücü`);
                  if (spec.modifiers.researchSpeed)
                    bonusEntries.push(`+${Math.round(spec.modifiers.researchSpeed * 100)}% Araştırma`);
                  if (spec.modifiers.diplomacyGain)
                    bonusEntries.push(`+${Math.round(spec.modifiers.diplomacyGain * 100)}% DP Artışı`);

                  return (
                    <div
                      key={spec.id}
                      className={`border rounded-[2px] bg-[#080c13] ${
                        evalRes.alreadyFormed
                          ? 'border-emerald-500/45 bg-[#0d1914]/55'
                          : evalRes.eligible
                          ? 'border-[#c59b43]/70'
                          : 'border-white/12'
                      }`}
                    >
                      <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex items-center gap-1.5 shrink-0">
                            <CountryFlag countryId={playerCountryId} state={state} className="w-7 h-4.5" />
                            <span className="text-slate-500 text-xs">→</span>
                            <CountryFlag
                              countryId={playerCountryId}
                              overrideSpec={{
                                colors: spec.newFlag.colors,
                                layout: spec.newFlag.layout,
                                symbol: spec.newFlag.symbol,
                                label: spec.name,
                              }}
                              className="w-9 h-6"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-lg font-bold tracking-wide text-slate-100 leading-none">
                                {spec.name}
                              </h3>
                              <span className="text-[11px] text-slate-400">· {spec.subtitle}</span>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                              {spec.description}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {evalRes.alreadyFormed ? (
                            <span className="px-3 py-1.5 rounded-[2px] border border-emerald-400/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5">
                              <Check className="w-3.5 h-3.5" /> İlan Edildi
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!evalRes.eligible}
                              onClick={() => setConfirmModal({ kind: 'formable', spec })}
                              className="px-4 py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac52] disabled:bg-white/[0.04] disabled:border disabled:border-white/10 disabled:text-slate-500 text-[#080c13] text-xs font-bold tracking-wide flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <Crown className="w-3.5 h-3.5" />
                              Devleti İlan Et
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="px-4 py-3 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-300">
                            Toprak Hâkimiyeti:{' '}
                            <strong className="font-mono-num text-slate-100">
                              {evalRes.controlledIds.length} / {evalRes.requiredIds.length} Eyalet (%{evalRes.progressPct})
                            </strong>
                            {spec.newCapitalProvinceId && (
                              <span className="text-slate-400 ml-2">
                                · Yeni Başkent: {provinceNameMap.get(spec.newCapitalProvinceId) || spec.newCapitalProvinceId}
                              </span>
                            )}
                          </span>
                          <span className="text-[11px] font-mono-num text-[#e2bd6b]">
                            Maliyet: {formatCompact(spec.moneyCost)} Para · {spec.diplomacyCost} DP
                          </span>
                        </div>

                        <div className="h-1 w-full bg-white/[0.06] overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              evalRes.progressPct >= 100 ? 'bg-emerald-500' : 'bg-[#c59b43]'
                            }`}
                            style={{ width: `${evalRes.progressPct}%` }}
                          />
                        </div>

                        {missingNames.length > 0 ? (
                          <div className="text-[11px] text-slate-400 leading-relaxed">
                            <span className="text-rose-300/90 font-semibold">Eksik Eyaletler: </span>
                            {missingNames.join(' · ')}
                          </div>
                        ) : (
                          <div className="text-[11px] text-emerald-300 font-medium">
                            Tüm zorunlu eyaletler kontrolünüz altında.
                          </div>
                        )}

                        <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                            {evalRes.checks.map((chk) => (
                              <span
                                key={chk.label}
                                className={`flex items-center gap-1 font-mono-num ${
                                  chk.ok ? 'text-emerald-300' : 'text-slate-400'
                                }`}
                              >
                                {chk.ok ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <X className="w-3 h-3 text-rose-400" />
                                )}
                                <span className="text-slate-300">{chk.label}:</span>
                                <strong>{chk.detail}</strong>
                              </span>
                            ))}
                          </div>

                          {bonusEntries.length > 0 && (
                            <div className="text-[11px] text-[#e2bd6b] font-medium">
                              Bonuslar: {bonusEntries.join(' · ')}
                            </div>
                          )}
                        </div>

                        {/* Formable Multi-Step Quest Chain & Special Mechanic */}
                        <div className="pt-2.5 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-3">
                          <div className="lg:col-span-7 space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              <span>Dönüşüm Görev Zinciri</span>
                              <span className="font-mono-num text-[#e2bd6b]">
                                {questEval.completedCount}/{questEval.steps.length} Aşama
                              </span>
                            </div>
                            <div className="divide-y divide-white/[0.06] border border-white/10 bg-[#0b1019]/75 rounded-[2px]">
                              {questEval.steps.map((st, idx) => (
                                <div
                                  key={st.step.id}
                                  className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <div className="flex items-start gap-2 min-w-0">
                                    <span
                                      className={`mt-0.5 shrink-0 ${
                                        st.completed ? 'text-emerald-400' : 'text-slate-500'
                                      }`}
                                    >
                                      {st.completed ? (
                                        <Check className="w-3.5 h-3.5" />
                                      ) : (
                                        <span className="font-mono-num text-[10px]">
                                          {idx + 1}.
                                        </span>
                                      )}
                                    </span>
                                    <div className="min-w-0">
                                      <div
                                        className={`font-semibold truncate ${
                                          st.completed ? 'text-emerald-300' : 'text-slate-200'
                                        }`}
                                      >
                                        {st.step.title}
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate">
                                        {st.step.description}
                                      </div>
                                    </div>
                                  </div>
                                  <span
                                    className={`font-mono-num text-[10px] shrink-0 ${
                                      st.completed ? 'text-emerald-300' : 'text-slate-300'
                                    }`}
                                  >
                                    {st.detail}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="lg:col-span-5 p-3 border border-[#c59b43]/30 bg-[#141008]/65 rounded-[2px] flex flex-col justify-between gap-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#f0d18a] flex items-center gap-1.5">
                              <Crown className="w-3.5 h-3.5" />
                              {questEval.specialMechanicTitle}
                            </div>
                            <p className="text-[11px] text-slate-300 leading-relaxed">
                              {questEval.specialMechanicDesc}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Confirmation Modal for Major Decisions, Ideology Switch & Formable Nations */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md cmd-panel border border-[#c59b43]/55 rounded-[2px] p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-[#f0d18a] font-display text-base font-bold tracking-wide border-b border-white/10 pb-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {confirmModal.kind === 'decision'
                  ? confirmModal.spec.name
                  : confirmModal.kind === 'ideology'
                  ? `${IDEOLOGY_DETAILS[confirmModal.ideology].name} Rejimine Geçiş`
                  : `${confirmModal.spec.name} İlanı`}
              </span>
            </div>

            {confirmModal.kind === 'decision' && (
              <div className="space-y-2 text-slate-300">
                <p>{confirmModal.spec.description}</p>
                <div className="text-[11px] font-mono-num text-[#e2bd6b]">
                  Maliyet: {confirmModal.pp} Siyasi Güç
                  {confirmModal.money > 0 ? ` · ${formatCompact(confirmModal.money)} Para` : ''}
                  {confirmModal.dp > 0 ? ` · ${confirmModal.dp} DP` : ''}
                </div>
                <div className="text-[11px] text-rose-300">
                  Yan Etkiler: {confirmModal.spec.negativeEffects.join(' · ')}
                </div>
              </div>
            )}

            {confirmModal.kind === 'ideology' && (
              <div className="space-y-2 text-slate-300">
                <p>{IDEOLOGY_DETAILS[confirmModal.ideology].description}</p>
                <div className="text-[11px] font-mono-num text-[#e2bd6b]">
                  Maliyet: {formatCompact(confirmModal.money)} Para · {confirmModal.dp} DP
                </div>
                <div className="text-[11px] text-slate-400">
                  Yeni Rejim Avantajları: {IDEOLOGY_DETAILS[confirmModal.ideology].bonusesText.join(' · ')}
                </div>
              </div>
            )}

            {confirmModal.kind === 'formable' && (
              <div className="space-y-2 text-slate-300">
                <p>
                  Ülkeniz kalıcı olarak <strong>{confirmModal.spec.name}</strong> unvanını ve yeni bayrağını alacak.
                </p>
                <div className="text-[11px] font-mono-num text-[#e2bd6b]">
                  Maliyet: {formatCompact(confirmModal.spec.moneyCost)} Para ·{' '}
                  {confirmModal.spec.diplomacyCost} DP
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-3.5 py-1.5 rounded-[2px] border border-white/15 text-slate-300 hover:bg-white/[0.06] transition-colors"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                className="px-4 py-1.5 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-[#080c13] font-bold transition-colors"
              >
                Onayla
              </button>
            </div>
          </div>
        </div>
      )}
    </PanelShell>
  );
};
