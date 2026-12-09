'use client';

import React, { useState, useEffect } from 'react';
import { Settings, Gauge, SlidersHorizontal, Volume2, VolumeX, Check, X } from 'lucide-react';

export interface VideoSettingsMenuProps {
  isOpen: boolean;
  isFullscreen?: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  playbackRate: number;
  speedOptions: readonly number[];
  onPlaybackRateChange: (rate: number) => void;
  quality: string;
  qualityOptions: string[];
  autoQualityHeight: number | null;
  onQualityChange: (q: string) => void;
  isMuted: boolean;
  volume: number;
  isAppleTouch: boolean;
  onToggleMute: () => void;
  onVolumeChange: (v: number) => void;
  onUserInteraction?: () => void;
}

type SettingsTab = 'speed' | 'quality' | 'audio';

export function VideoSettingsMenu({
  isOpen, isFullscreen = false, onToggleOpen, onClose, playbackRate, speedOptions, onPlaybackRateChange,
  quality, qualityOptions, autoQualityHeight, onQualityChange,
  isMuted, volume, isAppleTouch, onToggleMute, onVolumeChange, onUserInteraction,
}: VideoSettingsMenuProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('speed');
  const showQuality = qualityOptions.length > 1;
  const activeQualityBadge = quality === 'تلقائي' && autoQualityHeight ? `${autoQualityHeight}p` : quality.split(' ')[0];

  useEffect(() => {
    if (!isOpen && activeTab === 'audio') setActiveTab('speed');
  }, [isOpen, activeTab]);

  return (
    <div className="relative block shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onUserInteraction?.();
          onToggleOpen();
        }}
        className="inline-flex h-7 w-7 min-[360px]:h-9 min-[360px]:w-9 sm:h-8 sm:w-auto sm:px-2.5 md:h-9 items-center justify-center gap-1.5 rounded-lg sm:rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[9px] sm:text-xs font-bold text-white transition active:scale-95 shrink-0"
        aria-label="إعدادات الفيديو (السرعة والجودة والصوت)"
        aria-expanded={isOpen}
      >
        <Settings className={`h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-400 transition-transform duration-200 ${isOpen ? 'rotate-45' : ''}`} />
        <span className="hidden sm:inline whitespace-nowrap">
          {playbackRate}x{showQuality ? ` • ${activeQualityBadge}` : ''}
        </span>
      </button>

      {isOpen && (
        <>
          {!isFullscreen && (
            <div
              className="fixed inset-0 z-[75] bg-black/50 sm:hidden"
              onClick={(e) => { e.stopPropagation(); onClose(); onUserInteraction?.(); }}
            />
          )}
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className={
              isFullscreen
                ? 'absolute bottom-full mb-1.5 right-0 w-52 sm:w-56 flex flex-col rounded-xl border border-teal-500/30 bg-[#091D20]/95 shadow-2xl backdrop-blur-md z-50 max-h-[140px] sm:max-h-[260px] overflow-y-auto'
                : 'fixed inset-x-3 bottom-3 z-[80] max-h-[60dvh] flex flex-col rounded-2xl border border-teal-500/35 bg-[#091D20]/98 shadow-2xl backdrop-blur-md overflow-hidden sm:absolute sm:inset-auto sm:bottom-full sm:mb-1.5 sm:right-0 sm:w-56 sm:rounded-xl sm:z-50 sm:max-h-[260px]'
            }
          >
            <div className="shrink-0 flex items-center gap-1 border-b border-white/10 bg-[#091D20] p-1.5">
              <button
                type="button"
                onClick={() => { setActiveTab('speed'); onUserInteraction?.(); }}
                className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 sm:py-1 text-[11px] font-bold transition ${
                  activeTab === 'speed' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                <Gauge className="h-3 w-3 shrink-0" />
                <span>السرعة</span>
              </button>
              {showQuality && (
                <button
                  type="button"
                  onClick={() => { setActiveTab('quality'); onUserInteraction?.(); }}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 sm:py-1 text-[11px] font-bold transition ${
                    activeTab === 'quality' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3 shrink-0" />
                  <span>الجودة</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => { setActiveTab('audio'); onUserInteraction?.(); }}
                className={`flex min-[420px]:hidden flex-1 items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-bold transition ${
                  activeTab === 'audio' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                {isMuted || volume === 0 ? <VolumeX className="h-3 w-3 shrink-0" /> : <Volume2 className="h-3 w-3 shrink-0" />}
                <span>الصوت</span>
              </button>
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={() => { onClose(); onUserInteraction?.(); }}
                  aria-label="إغلاق الإعدادات"
                  className="sm:hidden flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white transition"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
            {activeTab === 'speed' && speedOptions.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => {
                  onPlaybackRateChange(rate);
                  onClose();
                  onUserInteraction?.();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  playbackRate === rate ? 'bg-emerald-600 text-white' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <span dir="ltr">{rate}x</span>
                <span className="flex items-center gap-1 text-[10px]">
                  {rate === 1 && <span className="opacity-80">عادي</span>}
                  {playbackRate === rate && <Check className="h-3.5 w-3.5" />}
                </span>
              </button>
            ))}

            {activeTab === 'quality' && showQuality && qualityOptions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  onQualityChange(q);
                  onClose();
                  onUserInteraction?.();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  quality === q ? 'bg-emerald-600 text-white' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <span>{q === 'تلقائي' && autoQualityHeight ? `تلقائي (${autoQualityHeight}p)` : q}</span>
                {quality === q && <Check className="h-3.5 w-3.5" />}
              </button>
            ))}

            {activeTab === 'audio' && (
              <div className="space-y-2 p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onToggleMute();
                    onUserInteraction?.();
                  }}
                  className="flex w-full items-center justify-between rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-2 text-xs font-bold text-white transition"
                >
                  <span>{isMuted || volume === 0 ? 'تشغيل الصوت' : 'كتم الصوت'}</span>
                  {isMuted || volume === 0 ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
                </button>
                {!isAppleTouch && (
                  <div className="px-1 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-300">
                      <span>مستوى الصوت</span>
                      <span dir="ltr">{isMuted ? 0 : Math.round(volume * 100)}%</span>
                    </div>
                    <input
                      dir="ltr"
                      style={{ direction: 'ltr' }}
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => {
                        onVolumeChange(Number(e.target.value));
                        onUserInteraction?.();
                      }}
                      aria-label="مستوى الصوت داخل الإعدادات"
                      className="w-full accent-emerald-400 cursor-pointer h-1.5"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
          </div>
        </>
      )}
    </div>
  );
}
