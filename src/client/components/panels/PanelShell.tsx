import React, { useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface PanelShellProps {
  title: string;
  helpText: string;
  onClose: () => void;
  widthClass?: string;
  children: React.ReactNode;
}

export const PanelShell: React.FC<PanelShellProps> = ({
  title,
  helpText,
  onClose,
  widthClass = 'max-w-[940px]',
  children,
}) => {
  const [showHelp, setShowHelp] = useState(false);

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center p-4 pt-14">
      <div
        className={`animate-panel-in pointer-events-auto relative w-full ${widthClass} max-h-[84vh] flex flex-col cmd-panel rounded-[2px] overflow-hidden`}
      >
        <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/85 via-[#c59b43]/30 to-transparent shrink-0" />
        <div className="px-5 py-2.5 border-b border-white/10 bg-[#090d14]/95 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-xl font-bold tracking-[0.07em] uppercase text-slate-100">
              {title}
            </h2>
            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              title="Rehber Notu"
              className={`px-2 py-0.5 rounded-[2px] border text-[11px] flex items-center gap-1 transition-colors ${
                showHelp
                  ? 'bg-[#2a2112] border-[#c59b43]/75 text-[#f0d18a]'
                  : 'bg-transparent border-white/12 text-slate-400 hover:border-[#c59b43]/45 hover:text-slate-200'
              }`}
            >
              <HelpCircle className="w-3 h-3" />
              <span>Bilgi</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Paneli Kapat"
            className="w-7 h-7 rounded-[2px] border border-white/12 text-slate-300 hover:bg-[#7f232c] hover:border-rose-400/50 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showHelp && (
          <div className="px-5 py-2.5 bg-[#161209]/95 border-b border-[#c59b43]/30 text-xs text-amber-100/90 leading-relaxed shrink-0">
            {helpText}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};
