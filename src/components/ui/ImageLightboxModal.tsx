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

  const zoomIn = () => setScale((s) => Math.min(3, s + 0.3));
  const zoomOut = () => setScale((s) => Math.max(0.6, s - 0.3));
  const resetZoom = () => setScale(1);

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 select-none"
      dir="rtl"
      onClick={onClose}
    >
      {/* Controls Bar */}
      <div
        className="flex items-center justify-between w-full max-w-4xl px-4 py-2 text-white bg-slate-900/80 rounded-2xl border border-slate-700/60 mb-2 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-xs sm:text-sm font-bold truncate max-w-xs sm:max-w-md">
          {altText || 'معاينة وتكبير صورة السؤال'}
        </span>
        <div className="flex items-center gap-1.5 sm:gap-2">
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
            className="p-1.5 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white transition active:scale-95 ml-1"
            title="إغلاق"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Image Container */}
      <div
        className="relative flex-1 w-full max-w-4xl max-h-[82vh] overflow-auto flex items-center justify-center p-2 rounded-2xl bg-black/40 border border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={imageUrl}
          alt={altText || 'صورة السؤال'}
          style={{ transform: `scale(${scale})`, transition: 'transform 0.2s ease-out' }}
          className="max-h-full max-w-full object-contain rounded-xl cursor-grab active:cursor-grabbing"
          draggable={false}
        />
      </div>
    </div>
  );
}
