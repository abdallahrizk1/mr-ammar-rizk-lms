'use client';

import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, RotateCw } from 'lucide-react';
import { computeFittedLightboxSize, type BoxSize } from './lightbox-sizing';

interface ImageLightboxModalProps {
  imageUrl: string;
  altText?: string;
  onClose: () => void;
}

export function ImageLightboxModal({ imageUrl, altText, onClose }: ImageLightboxModalProps) {
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [hasImgError, setHasImgError] = useState(false);
  const [boxSize, setBoxSize] = useState<BoxSize>({ width: 0, height: 0 });
  const [naturalSize, setNaturalSize] = useState<BoxSize>({ width: 0, height: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const anchorRightRef = useRef(true);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    setScale(1);
    setRotation(0);
    setHasImgError(false);
    anchorRightRef.current = true;
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
    } else {
      setNaturalSize({ width: 0, height: 0 });
    }
  }, [imageUrl]);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const cs = window.getComputedStyle(el);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      setBoxSize({
        width: Math.max(0, Math.floor(el.clientWidth - padX)),
        height: Math.max(0, Math.floor(el.clientHeight - padY)),
      });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitted = computeFittedLightboxSize(boxSize, naturalSize, scale);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (scale <= 1) {
      anchorRightRef.current = true;
      return;
    }
    if (anchorRightRef.current) {
      el.scrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    }
  }, [scale, fitted?.width, fitted?.height]);

  const handleContainerScroll = () => {
    const el = containerRef.current;
    if (!el || scale <= 1) return;
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    anchorRightRef.current = maxScrollLeft - el.scrollLeft <= 24;
  };

  const zoomIn = () => setScale((s) => Math.min(3, Math.round((s + 0.3) * 10) / 10));
  const zoomOut = () => setScale((s) => Math.max(0.6, Math.round((s - 0.3) * 10) / 10));
  const rotate90 = () => setRotation((r) => (r + 90) % 360);
  const resetZoom = () => {
    anchorRightRef.current = true;
    setScale(1);
    setRotation(0);
  };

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
            disabled={scale >= 3}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none text-white transition active:scale-95"
            title="تكبير"
            aria-label="تكبير"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={zoomOut}
            disabled={scale <= 0.6}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none text-white transition active:scale-95"
            title="تصغير"
            aria-label="تصغير"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={rotate90}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white transition active:scale-95"
            title="تدوير 90°"
            aria-label="تدوير الصورة 90 درجة"
          >
            <RotateCw className="h-4 w-4" />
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

      {/* Image Container: proportional fitted layout-width zoom + RTL right-edge start avoids portrait jump and left-edge crop */}
      <div
        ref={containerRef}
        onScroll={handleContainerScroll}
        className="relative w-full max-w-5xl flex-1 min-h-0 max-h-[82dvh] overflow-auto flex rounded-2xl bg-black/50 border border-white/10 p-1.5 sm:p-3"
        style={{ touchAction: 'pan-x pan-y pinch-zoom' }}
        dir="ltr"
        onClick={(e) => e.stopPropagation()}
      >
        {hasImgError ? (
          <div className="m-auto p-6 text-center text-xs sm:text-sm font-bold text-rose-300 space-y-2" dir="rtl">
            <p>تعذر تحميل الصورة حالياً، يرجى التحقق من الاتصال أو المحاولة لاحقاً.</p>
          </div>
        ) : (
        <img
          ref={imgRef}
          src={imageUrl}
          alt={altText || 'صورة السؤال'}
          onError={() => setHasImgError(true)}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
            }
          }}
          onClick={() => (scale === 1 ? zoomIn() : resetZoom())}
          style={{
            ...(fitted
              ? {
                  width: `${fitted.width}px`,
                  height: `${fitted.height}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                }
              : scale === 1
                ? { width: '100%', height: 'auto', maxHeight: 'calc(82dvh - 24px)' }
                : { width: `${Math.round(scale * 100)}%`, maxWidth: 'none', height: 'auto' }),
            ...(rotation ? { transform: `rotate(${rotation}deg)` } : {}),
          }}
          className={`m-auto shrink-0 object-contain rounded-xl ${
            scale === 1 ? 'cursor-zoom-in' : 'cursor-zoom-out'
          }`}
          draggable={false}
        />
        )}
      </div>
    </div>
  );
}
