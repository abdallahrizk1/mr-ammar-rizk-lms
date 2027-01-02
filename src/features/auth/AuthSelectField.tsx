'use client';

import React from 'react';
import { ChevronDown } from 'lucide-react';

export interface SelectFieldOption {
  value: string;
  label: string;
}

interface AuthSelectFieldProps {
  id: string;
  label: string;
  value: string;
  options: readonly SelectFieldOption[];
  onChange: (value: string) => void;
  className?: string;
}

export function AuthSelectField({ id, label, value, options, onChange, className = '' }: AuthSelectFieldProps) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none', backgroundImage: 'none' }}
          className="w-full min-h-[44px] appearance-none bg-none rounded-xl border border-slate-300 bg-white pr-3.5 pl-10 py-2 text-base sm:text-sm font-medium text-slate-900 transition-colors cursor-pointer [color-scheme:light] focus:border-bio-teal focus:outline-none focus:ring-2 focus:ring-bio-teal/20 dark:border-teal-500/30 dark:bg-[#071719] dark:text-white dark:[color-scheme:dark] dark:focus:border-emerald-400 dark:focus:ring-emerald-400/25"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} className="bg-white text-slate-900 dark:bg-[#071719] dark:text-white">
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-teal-300/70" />
      </div>
    </div>
  );
}
