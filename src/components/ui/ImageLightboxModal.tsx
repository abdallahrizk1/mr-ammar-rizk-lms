'use client';

import React, { useState, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';

interface ImageLightboxModalProps {
  imageUrl: string;
  altText?: string;
  onClose: () => void;
}

export function ImageLightboxModal({ imageUrl, altText, onClose }: ImageLightboxModalProps) {
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const zoomIn = () => setScale((s) => Math.min(3, Math.round((s + 0.3) * 10) / 10));
  const zoomOut = () => setScale((s) => Math.max(0.6, Math.round((s - 0.3) * 10) / 10));
  const resetZoom = () => setScale(1);

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 backdrop-blur-md p-2 sm:p-4 select-none"
      dir="rtl"
      onClick={onClose}
    >
      {/* Controls Bar */}
      <div
        className="flex items-center justify-between gap-2 w-full max-w-5xl px-3 sm:px-4 py-2 text-white bg-slate-900/90 rounded-2xl border border-slate-700/60 mb-2 shadow-lg shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-xs sm:text-sm font-bold truncate min-w-0">
          {altText || 'معاينة وتكبير صورة السؤال'}
        </span>
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <span className="text-[11px] font-mono font-bold text-emerald-300 bg-slate-800/90 px-2 py-1 rounded-lg">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={zoomIn}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white transition active:scale-95"
            title="تكبير"
            aria-label="تكبير"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={zoomOut}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white transition active:scale-95"
            title="تصغير"
            aria-label="تصغير"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white transition active:scale-95"
            title="إعادة الضبط"
            aria-label="إعادة الضبط"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white transition active:scale-95"
            title="إغلاق"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Image Container: layout-width zoom with m-auto avoids clipping edges when zoomed */}
      <div
        className="relative w-full max-w-5xl max-h-[82dvh] overflow-auto flex rounded-2xl bg-black/50 border border-white/10 p-1.5 sm:p-3"
        dir="ltr"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={imageUrl}
          alt={altText || 'صورة السؤال'}
          onClick={() => (scale === 1 ? zoomIn() : resetZoom())}
          style={
            scale === 1
              ? { width: '100%', height: 'auto', maxHeight: 'calc(82dvh - 24px)' }
              : { width: `${Math.round(scale * 100)}%`, maxWidth: 'none', height: 'auto' }
          }
          className={`m-auto shrink-0 object-contain rounded-xl transition-all duration-200 ease-out ${
            scale === 1 ? 'cursor-zoom-in' : 'cursor-zoom-out'
          }`}
          draggable={false}
        />
      </div>
    </div>
  );
}
