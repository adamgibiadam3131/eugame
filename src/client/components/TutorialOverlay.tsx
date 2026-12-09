import React, { useState } from 'react';
import { ChevronRight, ChevronLeft, X } from 'lucide-react';

interface TutorialOverlayProps {
  onClose: () => void;
}

const STEPS = [
  {
    title: '1. Ülkeni ve Başkentini İncele',
    body: 'Haritada kendi ülkenin şehirlerinden birine tıkla. Açılan bölge penceresinden şehirdeki fabrikaları, insan gücünü, savunma seviyesini ve ikmal durumunu görebilirsin.',
  },
  {
    title: '2. Fabrika ve Konut İnşa Et',
    body: 'Ekonomini büyütmek için şehirlerine “Fabrika” inşa et. Asker yetiştirmek için insan gücüne ihtiyacın olacak; “Evler” inşa ederek insan gücü kapasiteni artırabilirsin.',
  },
  {
    title: '3. Üretimi Düzenle',
    body: 'Sağ komuta çubuğundaki Üretim sekmesinden fabrikalarını Piyade Donanımı, Tank Parçaları, Topçu ve Tüketim Malları arasında paylaştır.',
  },
  {
    title: '4. Asker Yetiştir ve Çıkış Şehri Seç',
    body: 'Ordu menüsünden birlik eğit. Haritadan bir kendi şehrine tıklayıp “Ordu Oluşturma Şehri Seç” butonuna basarak yeni orduların çıkacağı şehri belirleyebilirsin.',
  },
  {
    title: '5. Aşamalı İşgal ve Cephe Savaşları',
    body: 'Orduna tıklayıp haritada kendi, müttefik veya düşman şehirlerine sol tıkla yürüt. Düşman toprağına giren ordu cephe açar ve %100 kuşatma dolduğunda bölge fethedilir.',
  },
  {
    title: '6. Tarihsel Komutanlar ve İstihbarat',
    body: 'Komutanlar ordularına saldırı ve savunma bonusu verir. İstihbarat dairesiyle sınır ötesi düşman kuvvetlerini 45 gün boyunca haritada görünür kılabilirsin.',
  },
  {
    title: '7. Ülke Dönüşümleri ve Barış Masası',
    body: 'Hükümet panelindeki Ülke Dönüşümleri sekmesinden tarihî imparatorlukları ilan edebilir, Barış Masasından toprak, vasal, para ve insan gücü talep edebilirsin.',
  },
  {
    title: '8. P2P Çevrimiçi Çok Oyunculu',
    body: 'Ana menüden P2P oda oluşturarak davet bağlantısını arkadaşlarınla paylaşabilir, tarayıcıdan aynı haritada eş zamanlı oynayabilirsin.',
  },
];

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({ onClose }) => {
  const [step, setStep] = useState(0);
  const current = STEPS[step];

  return (
    <div className="fixed inset-0 z-50 bg-[#05080f]/78 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="animate-panel-in w-full max-w-[540px] cmd-panel rounded-[2px] overflow-hidden">
        <div className="h-[1px] w-full bg-gradient-to-r from-[#c59b43]/85 via-[#c59b43]/25 to-transparent" />
        <div className="px-5 py-3 bg-[#090d14]/95 border-b border-white/10 flex items-center justify-between">
          <div className="text-[#c59b43] font-display text-lg font-bold tracking-wider uppercase">
            Genelkurmay Rehberi · {step + 1}/{STEPS.length}
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-[2px] border border-white/12 hover:bg-[#7f232c] hover:border-rose-400/50 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <h3 className="text-base font-bold text-white">{current.title}</h3>
          <p className="text-sm text-slate-300 leading-relaxed">{current.body}</p>

          <div className="flex gap-1 pt-2">
            {STEPS.map((_, i) => (
              <div
                key={i}
                className={`h-[3px] flex-1 transition-colors ${
                  i <= step ? 'bg-[#c59b43]' : 'bg-white/[0.08]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="px-3.5 py-2 rounded-[2px] border border-white/15 hover:border-white/30 disabled:opacity-35 text-xs font-semibold text-slate-200 flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              Geri
            </button>

            {step < STEPS.length - 1 ? (
              <button
                onClick={() => setStep((s) => s + 1)}
                className="px-4 py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-xs font-bold text-[#080c13] flex items-center gap-1 transition-colors"
              >
                İleri
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-[2px] bg-[#c59b43] hover:bg-[#d6ac53] text-xs font-bold text-[#080c13] transition-colors"
              >
                Harekâta Dön
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
