import React from 'react';
import { AlertTriangle, ChevronRight, Crown, Globe, ShieldAlert, TrendingDown } from 'lucide-react';
import type { ActiveCountryEvent, DynamicEventCategory, GameState, ScenarioId } from '../../shared/types.ts';
import { formatGameDate, getCountryDisplay } from '../../shared/utils/gameHelpers.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface EventModalProps {
  event: ActiveCountryEvent;
  scenarioId: ScenarioId;
  state: GameState;
  onResolve: (instanceId: string, choiceId: string) => void;
}

const CATEGORY_LABELS: Record<DynamicEventCategory, { label: string; colorClass: string }> = {
  historical: { label: 'Tarihî Dönüm Noktası', colorClass: 'text-[#e2bd6b]' },
  modern: { label: '2025 Küresel Gündem', colorClass: 'text-sky-300' },
  crisis: { label: 'İç Siyaset Krizi', colorClass: 'text-rose-300' },
  diplomacy: { label: 'Diplomatik Gelişme', colorClass: 'text-emerald-300' },
  assassination: { label: 'Suikast Girişimi', colorClass: 'text-rose-400' },
  coup: { label: 'Darbe ve İktidar Krizi', colorClass: 'text-rose-400' },
  alliance_fracture: { label: 'İttifak Çatlağı', colorClass: 'text-amber-300' },
  formable: { label: 'Tarihî Devlet Fermanı', colorClass: 'text-[#f0d18a]' },
  economic_shock: { label: 'Ekonomik Şok', colorClass: 'text-amber-300' },
};

function CategoryIcon({ category }: { category: DynamicEventCategory }) {
  if (category === 'formable') return <Crown className="w-4 h-4 text-[#f0d18a] shrink-0" />;
  if (category === 'assassination' || category === 'coup') {
    return <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />;
  }
  if (category === 'economic_shock') {
    return <TrendingDown className="w-4 h-4 text-amber-300 shrink-0" />;
  }
  if (category === 'crisis' || category === 'alliance_fracture') {
    return <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />;
  }
  return <Globe className="w-4 h-4 text-[#c59b43] shrink-0" />;
}

export const EventModal: React.FC<EventModalProps> = ({
  event,
  scenarioId,
  state,
  onResolve,
}) => {
  const catMeta = CATEGORY_LABELS[event.category] || CATEGORY_LABELS.crisis;
  const relatedDisplay = event.relatedCountryId
    ? getCountryDisplay(state, event.relatedCountryId)
    : null;

  return (
    <div className="fixed inset-0 z-45 bg-black/65 flex items-center justify-center p-4">
      <div className="animate-panel-in w-full max-w-xl cmd-panel border border-[#c59b43]/55 rounded-[2px] overflow-hidden text-slate-100 shadow-2xl">
        <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/90 via-[#c59b43]/35 to-transparent" />

        {/* Header */}
        <div className="px-5 py-3.5 bg-[#090d14]/95 border-b border-white/10 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num text-slate-400">
            <span className={`font-sans font-semibold uppercase tracking-wider flex items-center gap-1.5 ${catMeta.colorClass}`}>
              <CategoryIcon category={event.category} />
              {catMeta.label}
            </span>
            <span>{formatGameDate(event.createdDay, scenarioId)}</span>
          </div>

          <div className="flex items-center justify-between gap-3 pt-0.5">
            <div>
              <h3 className="font-display text-xl font-bold tracking-wide text-white leading-tight">
                {event.title}
              </h3>
              <div className="text-xs text-[#e2bd6b] mt-0.5">{event.subtitle}</div>
            </div>
            {relatedDisplay && event.relatedCountryId && (
              <div className="flex items-center gap-2 shrink-0 px-2.5 py-1 border border-white/10 bg-[#080c13] rounded-[2px]">
                <CountryFlag countryId={event.relatedCountryId} state={state} className="w-6 h-4" />
                <span className="text-[11px] font-semibold text-slate-200">{relatedDisplay.name}</span>
              </div>
            )}
          </div>
        </div>

        {/* Narrative Description */}
        <div className="px-5 py-4 space-y-4 max-h-[75vh] overflow-y-auto">
          <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed border-b border-white/[0.08] pb-3.5">
            {event.description}
          </p>

          {/* Choices */}
          <div className="space-y-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Devlet Kararı Seçiniz
            </div>

            {event.choices.map((choice, idx) => (
              <button
                key={choice.id}
                type="button"
                onClick={() => onResolve(event.instanceId, choice.id)}
                className="w-full text-left p-3.5 rounded-[2px] border border-white/14 bg-[#080c13] hover:bg-[#141a26] hover:border-[#c59b43]/80 transition-colors group"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-[11px] font-bold text-[#c59b43]">
                        {idx + 1}.
                      </span>
                      <span className="text-[13px] font-bold text-white group-hover:text-[#f0d18a] transition-colors">
                        {choice.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">{choice.summary}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-[#e2bd6b] shrink-0 mt-0.5 transition-colors" />
                </div>

                {choice.effectsLabel.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono-num">
                    {choice.effectsLabel.map((ef) => {
                      const isPos = ef.includes('+') || ef.includes('İttifak');
                      const isNeg = ef.includes('-') || ef.includes('Savaş') || ef.includes('Diren') || ef.includes('Çök');
                      const color = isPos && !isNeg
                        ? 'text-emerald-300'
                        : isNeg && !isPos
                        ? 'text-rose-300'
                        : 'text-[#e2bd6b]';
                      return (
                        <span key={ef} className={color}>
                          {ef}
                        </span>
                      );
                    })}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
