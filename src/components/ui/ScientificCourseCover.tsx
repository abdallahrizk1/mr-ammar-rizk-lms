import React from 'react';

interface ScientificCourseCoverProps {
  gradeLevel?: string | null;
  className?: string;
}

const GRADIENT_BY_GRADE: Record<string, string> = {
  prep_3: 'from-[#0F5132] via-[#134647] to-[#061F20]',
  '1': 'from-[#0F4C5C] via-[#134647] to-[#071E22]',
  '2': 'from-[#14534E] via-[#0F3C3A] to-[#061D1C]',
  '3': 'from-[#134647] via-[#0D3536] to-[#061D1E]',
};

export function ScientificCourseCover({ gradeLevel, className = '' }: ScientificCourseCoverProps) {
  const key = String(gradeLevel ?? '3').trim();
  const grad = GRADIENT_BY_GRADE[key] || GRADIENT_BY_GRADE['3'];

  return (
    <div
      className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br ${grad} ${className}`}
      aria-hidden="true"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(110, 231, 183, 0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(110, 231, 183, 0.25) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      {key === 'prep_3' ? (
        <svg className="h-24 w-24 text-[#6EE7B7]/45" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="6" fill="currentColor" fillOpacity="0.35" />
          <ellipse cx="50" cy="50" rx="36" ry="14" transform="rotate(35 50 50)" />
          <ellipse cx="50" cy="50" rx="36" ry="14" transform="rotate(-35 50 50)" />
          <ellipse cx="50" cy="50" rx="36" ry="14" transform="rotate(90 50 50)" />
        </svg>
      ) : key === '1' ? (
        <svg className="h-24 w-24 text-[#6EE7B7]/45" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="30" />
          <ellipse cx="50" cy="50" rx="14" ry="30" />
          <path d="M20 50 H80" />
          <path d="M25 35 Q50 42 75 35" />
          <path d="M25 65 Q50 58 75 65" />
        </svg>
      ) : key === '2' ? (
        <svg className="h-24 w-24 text-[#6EE7B7]/45" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 100 100">
          <path d="M20 52 C18 28, 42 16, 68 24 C86 30, 88 64, 68 78 C46 92, 22 76, 20 52Z" />
          <circle cx="48" cy="48" r="12" fill="currentColor" fillOpacity="0.2" />
          <circle cx="68" cy="60" r="5" />
          <circle cx="34" cy="64" r="4" />
        </svg>
      ) : (
        <svg className="h-24 w-24 text-[#6EE7B7]/45" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 100 100">
          <path d="M28 14 C 72 34, 28 66, 72 86" />
          <path d="M72 14 C 28 34, 72 66, 28 86" />
          <line x1="37" y1="24" x2="63" y2="24" />
          <line x1="42" y1="36" x2="58" y2="36" />
          <line x1="42" y1="64" x2="58" y2="64" />
          <line x1="37" y1="76" x2="63" y2="76" />
        </svg>
      )}
    </div>
  );
}
