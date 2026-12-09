import React from 'react';
import type { CountryStatic, GameState, ScenarioId } from '../../shared/types.ts';
import { getCountryDisplay } from '../../shared/utils/gameHelpers.ts';

interface CountryFlagProps {
  countryId: string;
  state?: GameState | null;
  scenarioId?: ScenarioId;
  overrideSpec?: {
    colors: string[];
    layout: CountryStatic['flagLayout'];
    symbol?: string;
    label?: string;
  };
  className?: string;
}

export const CountryFlag: React.FC<CountryFlagProps> = ({
  countryId,
  state,
  scenarioId,
  overrideSpec,
  className = 'w-8 h-5',
}) => {
  const disp = getCountryDisplay(state, countryId, scenarioId);
  const colors = overrideSpec?.colors || disp.flagColors;
  const layout = overrideSpec?.layout || disp.flagLayout;
  const label = overrideSpec?.label || disp.name;
  const isBaseIdentity = !overrideSpec && !disp.formedNationId && (state?.scenarioId || scenarioId) !== 'modern_2025';

  if (!colors || colors.length === 0) {
    return (
      <div className={`${className} rounded-[2px] bg-slate-800 border border-white/15 shrink-0`} />
    );
  }

  const [c1 = '#334155', c2 = '#FFFFFF', c3 = '#DC2626'] = colors;

  return (
    <svg
      viewBox="0 0 36 24"
      className={`${className} rounded-[2px] border border-white/20 shrink-0`}
      aria-label={label}
    >
      {layout === 'horizontal' && (
        <>
          <rect x="0" y="0" width="36" height={colors.length === 2 ? 12 : 8} fill={c1} />
          <rect
            x="0"
            y={colors.length === 2 ? 12 : 8}
            width="36"
            height={colors.length === 2 ? 12 : 8}
            fill={c2}
          />
          {colors.length >= 3 && <rect x="0" y="16" width="36" height="8" fill={c3} />}
        </>
      )}

      {layout === 'vertical' && (
        <>
          <rect x="0" y="0" width="12" height="24" fill={c1} />
          <rect x="12" y="0" width="12" height="24" fill={c2} />
          <rect x="24" y="0" width="12" height="24" fill={c3} />
        </>
      )}

      {layout === 'bicolor' && (
        <>
          <rect x="0" y="0" width="13" height="24" fill={c1} />
          <rect x="13" y="0" width="23" height="24" fill={c2} />
          <circle cx="13" cy="12" r="4" fill={c3 || '#FACC15'} opacity="0.9" />
        </>
      )}

      {layout === 'cross' && (
        <>
          <rect x="0" y="0" width="36" height="24" fill={c1} />
          {isBaseIdentity && countryId === 'UK' ? (
            <>
              <line x1="0" y1="0" x2="36" y2="24" stroke="#FFFFFF" strokeWidth="4.5" />
              <line x1="36" y1="0" x2="0" y2="24" stroke="#FFFFFF" strokeWidth="4.5" />
              <line x1="0" y1="0" x2="36" y2="24" stroke="#DC2626" strokeWidth="2" />
              <line x1="36" y1="0" x2="0" y2="24" stroke="#DC2626" strokeWidth="2" />
              <rect x="14.5" y="0" width="7" height="24" fill="#FFFFFF" />
              <rect x="0" y="8.5" width="36" height="7" fill="#FFFFFF" />
              <rect x="16" y="0" width="4" height="24" fill="#DC2626" />
              <rect x="0" y="10" width="36" height="4" fill="#DC2626" />
            </>
          ) : isBaseIdentity && countryId === 'SWI' ? (
            <>
              <rect x="15" y="5" width="6" height="14" fill={c2} />
              <rect x="11" y="9" width="14" height="6" fill={c2} />
            </>
          ) : (
            <>
              <rect x="15" y="0" width="6" height="24" fill={c2} />
              <rect x="0" y="9" width="36" height="6" fill={c2} />
              {colors.length >= 3 && (
                <>
                  <rect x="16.5" y="0" width="3" height="24" fill={c3} />
                  <rect x="0" y="10.5" width="36" height="3" fill={c3} />
                </>
              )}
            </>
          )}
        </>
      )}

      {layout === 'nordic' && (
        <>
          <rect x="0" y="0" width="36" height="24" fill={c1} />
          <rect x="10" y="0" width="6" height="24" fill={c2} />
          <rect x="0" y="9" width="36" height="6" fill={c2} />
          {colors.length >= 3 && (
            <>
              <rect x="11.5" y="0" width="3" height="24" fill={c3} />
              <rect x="0" y="10.5" width="36" height="3" fill={c3} />
            </>
          )}
        </>
      )}

      {layout === 'crescent' && (
        <>
          <rect x="0" y="0" width="36" height="24" fill={c1} />
          <circle cx="15.5" cy="12" r="5.5" fill={c2} />
          <circle cx="17.2" cy="12" r="4.3" fill={c1} />
          <polygon points="22.5,12 24.1,10.6 23.6,12.5 25.1,13.6 23.2,13.6" fill={c2} />
        </>
      )}

      {layout === 'canton' && (
        <>
          <rect x="0" y="0" width="36" height="24" fill={c1} />
          {isBaseIdentity && countryId === 'CZE' ? (
            <polygon points="0,0 16,12 0,24" fill={c3} />
          ) : (
            <>
              <rect x="0" y="0" width="16" height="12" fill={c2} opacity="0.25" />
              <circle cx="10" cy="8" r="3.4" fill={c2} />
              <circle cx="10" cy="8" r="1.4" fill={c3} />
            </>
          )}
        </>
      )}

      {layout === 'eagle' && (
        <>
          <rect x="0" y="0" width="36" height="24" fill={c1} />
          <rect x="0" y="19" width="36" height="5" fill={c2} opacity="0.28" />
          <circle cx="18" cy="12" r="6.4" fill={c2} />
          <path d="M18 7 L21.4 12 L18 17 L14.6 12 Z" fill={c3 || '#111827'} />
          <circle cx="18" cy="12" r="1.4" fill={c2} />
        </>
      )}
    </svg>
  );
};
