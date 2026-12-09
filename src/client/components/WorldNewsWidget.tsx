import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Newspaper } from 'lucide-react';
import type { ScenarioId, WorldNewsCategory, WorldNewsItem } from '../../shared/types.ts';
import { formatGameDate } from '../../shared/utils/gameHelpers.ts';
import type { ActivePanelId } from './SideMenus.tsx';

interface WorldNewsWidgetProps {
  news: WorldNewsItem[];
  scenarioId: ScenarioId;
  activePanel: ActivePanelId;
}

type NewsFilter = 'all' | 'war' | 'diplomacy' | 'crisis' | 'economy' | 'event';

const FILTERS: { id: NewsFilter; label: string }[] = [
  { id: 'all', label: 'Tümü' },
  { id: 'war', label: 'Savaş' },
  { id: 'diplomacy', label: 'Diplomasi' },
  { id: 'crisis', label: 'Kriz' },
  { id: 'economy', label: 'Ekonomi' },
  { id: 'event', label: 'Olay' },
];

const CATEGORY_META: Record<WorldNewsCategory, { label: string; colorClass: string }> = {
  war: { label: 'Savaş', colorClass: 'text-rose-400' },
  peace: { label: 'Barış', colorClass: 'text-emerald-400' },
  diplomacy: { label: 'Diplomasi', colorClass: 'text-sky-300' },
  crisis: { label: 'Kriz', colorClass: 'text-rose-300' },
  economy: { label: 'Ekonomi', colorClass: 'text-amber-300' },
  formable: { label: 'İlan', colorClass: 'text-[#f0d18a]' },
  event: { label: 'Gündem', colorClass: 'text-[#e2bd6b]' },
};

export const WorldNewsWidget: React.FC<WorldNewsWidgetProps> = ({
  news,
  scenarioId,
  activePanel,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<NewsFilter>('all');

  const filteredNews = useMemo(() => {
    if (filter === 'all') return news;
    if (filter === 'diplomacy') {
      return news.filter((n) => n.category === 'diplomacy' || n.category === 'peace' || n.category === 'formable');
    }
    return news.filter((n) => n.category === filter);
  }, [news, filter]);

  if (activePanel) return null;

  const latest = news[0];
  const latestMeta = latest ? CATEGORY_META[latest.category] || CATEGORY_META.event : null;

  return (
    <div className="fixed bottom-3 left-3 z-22 w-[305px] sm:w-[340px] max-w-[calc(100vw-1.5rem)]">
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="w-full cmd-bar rounded-[2px] px-3 py-1.5 flex items-center justify-between gap-2 text-left hover:border-[#c59b43]/55 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Newspaper className="w-3.5 h-3.5 text-[#c59b43] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#e2bd6b]">
                <span>Dünya Gündemi</span>
                {latestMeta && (
                  <span className={`font-normal ${latestMeta.colorClass}`}>· {latestMeta.label}</span>
                )}
              </div>
              <div className="text-[11px] text-slate-200 truncate">
                {latest ? latest.headline : 'Dünya genelinde diplomatik sükûnet sürüyor.'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {news.length > 0 && (
              <span className="font-mono-num text-[10px] text-slate-400">{news.length}</span>
            )}
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </button>
      ) : (
        <div className="cmd-panel rounded-[2px] border border-white/15 overflow-hidden flex flex-col max-h-[320px] shadow-2xl">
          <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/80 via-[#c59b43]/25 to-transparent shrink-0" />

          {/* Header */}
          <div className="px-3 py-2 bg-[#090d14]/95 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <Newspaper className="w-3.5 h-3.5 text-[#c59b43]" />
              <span className="font-display text-sm font-bold tracking-wider uppercase text-slate-100">
                Dünya Gündemi
              </span>
              <span className="font-mono-num text-[10px] text-slate-400">({filteredNews.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              title="Küçült"
              className="w-6 h-6 rounded-[2px] border border-white/10 hover:bg-white/[0.08] text-slate-300 flex items-center justify-center transition-colors"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Filter Strip */}
          <div className="px-2 py-1.5 bg-[#080c13] border-b border-white/10 flex items-center gap-1 overflow-x-auto shrink-0">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-2 py-0.5 rounded-[2px] text-[10px] font-semibold whitespace-nowrap transition-colors ${
                  filter === f.id
                    ? 'bg-[#2a2112] text-[#f0d18a] border border-[#c59b43]/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Feed List */}
          <div className="overflow-y-auto divide-y divide-white/[0.06] bg-[#080c13]/95">
            {filteredNews.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-slate-500">
                Bu kategoride henüz haber bulunmuyor.
              </div>
            ) : (
              filteredNews.slice(0, 35).map((item) => {
                const meta = CATEGORY_META[item.category] || CATEGORY_META.event;
                return (
                  <div key={item.id} className="px-3 py-2 space-y-0.5 hover:bg-white/[0.02]">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num">
                      <span className={`font-sans font-semibold ${meta.colorClass}`}>
                        {meta.label}
                      </span>
                      <span className="text-slate-500">
                        {formatGameDate(item.day, scenarioId)}
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-slate-100 leading-snug">
                      {item.headline}
                    </div>
                    <div className="text-[10px] text-slate-400 leading-snug">{item.detail}</div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
