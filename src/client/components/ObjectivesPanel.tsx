import React, { useMemo, useState } from 'react';
import {
  Anchor,
  Award,
  Check,
  Crown,
  Globe,
  Handshake,
  Shield,
  Star,
  Swords,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { AchievementBadgeSpec, GameState, MapDataStatic } from '../../shared/types.ts';
import { evaluateAchievements, evaluateScenarioObjectives } from '../../shared/utils/gameHelpers.ts';
import { PanelShell } from './panels/PanelShell.tsx';

interface ObjectivesPanelProps {
  state: GameState;
  mapData: MapDataStatic;
  playerCountryId: string;
  persistedAchievementIds: string[];
  onClose: () => void;
}

function renderBadgeIcon(iconKey: AchievementBadgeSpec['iconKey'], unlocked: boolean) {
  const cls = `w-5 h-5 ${unlocked ? 'text-[#f0d18a]' : 'text-slate-500'}`;
  switch (iconKey) {
    case 'crown':
      return <Crown className={cls} />;
    case 'handshake':
      return <Handshake className={cls} />;
    case 'shield':
      return <Shield className={cls} />;
    case 'swords':
      return <Swords className={cls} />;
    case 'anchor':
      return <Anchor className={cls} />;
    case 'trending':
      return <TrendingUp className={cls} />;
    case 'globe':
      return <Globe className={cls} />;
    default:
      return <Star className={cls} />;
  }
}

export const ObjectivesPanel: React.FC<ObjectivesPanelProps> = ({
  state,
  mapData,
  playerCountryId,
  persistedAchievementIds,
  onClose,
}) => {
  const [tab, setTab] = useState<'objectives' | 'achievements'>('objectives');

  const objectives = useMemo(
    () => evaluateScenarioObjectives(state, mapData, playerCountryId),
    [state, mapData, playerCountryId]
  );

  const achievements = useMemo(() => {
    const persisted = new Set(persistedAchievementIds);
    return evaluateAchievements(state, playerCountryId).map((item) => ({
      ...item,
      unlocked: item.unlocked || persisted.has(item.spec.id),
    }));
  }, [state, playerCountryId, persistedAchievementIds]);

  const completedCount = objectives.filter((o) => o.completed).length;
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <PanelShell
      title="Senaryo Görevleri ve Başarımlar"
      helpText="Bulunduğunuz senaryoya özel stratejik hedefleri tamamladığınızda hazine, Siyasi Güç veya Diplomasi Puanı ödülü otomatik olarak aktarılır. Başarım rozetleri ise tarayıcınızda kalıcı olarak saklanır."
      onClose={onClose}
      widthClass="max-w-[920px]"
    >
      {/* Underline Tabs */}
      <div className="flex items-center gap-2 mb-4 border-b border-white/12">
        <button
          type="button"
          onClick={() => setTab('objectives')}
          className={`px-4 py-2 text-xs font-bold uppercase tracking-wide border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            tab === 'objectives'
              ? 'border-[#c59b43] text-[#f0d18a]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Target className="w-3.5 h-3.5" />
          Senaryo Görevleri ({completedCount}/{objectives.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('achievements')}
          className={`px-4 py-2 text-xs font-bold uppercase tracking-wide border-b-2 flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            tab === 'achievements'
              ? 'border-[#c59b43] text-[#f0d18a]'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Award className="w-3.5 h-3.5" />
          Başarım Rozetleri ({unlockedCount}/{achievements.length})
        </button>
      </div>

      {tab === 'objectives' ? (
        <div className="space-y-3">
          {objectives.length === 0 ? (
            <div className="p-5 border border-white/12 bg-[#080c13] rounded-[2px] text-xs text-slate-400">
              Bu senaryo için tanımlı görev bulunmuyor.
            </div>
          ) : (
            objectives.map(({ spec, completed, progressText, progressPct }) => (
              <div
                key={spec.id}
                className={`p-4 border rounded-[2px] space-y-2.5 ${
                  completed
                    ? 'border-emerald-500/45 bg-[#0b1913]/80'
                    : 'border-white/12 bg-[#080c13]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      {completed && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                      <h4 className="text-sm font-bold text-slate-100">{spec.title}</h4>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">{spec.description}</p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider">Ödül</div>
                    <div className="font-mono-num text-xs font-bold text-[#e2bd6b]">
                      {spec.rewardLabel}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono-num">
                    <span className={completed ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                      {completed ? 'Görev Tamamlandı' : 'İlerleme'}
                    </span>
                    <span className={completed ? 'text-emerald-300 font-bold' : 'text-slate-200'}>
                      {progressText}
                    </span>
                  </div>
                  <div className="h-[3px] w-full bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        completed ? 'bg-emerald-500' : 'bg-[#c59b43]'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {achievements.map(({ spec, unlocked }) => (
            <div
              key={spec.id}
              className={`p-3.5 border rounded-[2px] flex items-start gap-3 ${
                unlocked
                  ? 'border-[#c59b43]/55 bg-[#151209]/80'
                  : 'border-white/10 bg-[#080c13] opacity-65'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-[2px] border flex items-center justify-center shrink-0 ${
                  unlocked
                    ? 'border-[#c59b43]/60 bg-[#231b0e]'
                    : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                {renderBadgeIcon(spec.iconKey, unlocked)}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className={`text-xs font-bold ${unlocked ? 'text-[#f0d18a]' : 'text-slate-200'}`}>
                    {spec.title}
                  </h4>
                  <span
                    className={`font-mono-num text-[10px] font-semibold shrink-0 ${
                      unlocked ? 'text-emerald-300' : 'text-slate-500'
                    }`}
                  >
                    {unlocked ? 'Kazanıldı' : 'Kilitli'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">{spec.description}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  );
};
