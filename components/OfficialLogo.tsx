import React, { useState } from 'react';

interface OfficialLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  subtitle?: string;
  inverse?: boolean;
}

export const OfficialLogo: React.FC<OfficialLogoProps> = ({
  size = 'md',
  showText = true,
  subtitle = 'BOAI Enterprise Suite',
  inverse = false,
}) => {
  const [imgError, setImgError] = useState(false);

  const dim =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-12 h-12' : 'w-10 h-10';

  return (
    <div className="flex items-center gap-3 min-w-0">
      <div
        className={`${dim} relative shrink-0 rounded-xl bg-gradient-to-br from-[#0A1628] to-[#172C4F] p-0.5 ring-1 ring-[#C8A24B]/55 shadow-sm overflow-hidden flex items-center justify-center`}
      >
        {!imgError ? (
          <img
            src="/assets/aistudio/2b4f1be8-af75-490c-ab4f-cbc6b275d2a1_287478e8.jfif"
            alt="Logo Resmi BOAI Meta Ads Monitor Pro"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover rounded-[10px]"
          />
        ) : (
          <svg
            viewBox="0 0 40 40"
            className="w-full h-full p-1"
            aria-label="Logo META ADS MONITOR PRO"
          >
            <defs>
              <linearGradient id="boaiShield" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#0EA5E9" />
              </linearGradient>
            </defs>
            <rect width="40" height="40" rx="10" fill="#0A1628" />
            <path
              d="M20 5L32 10V19C32 26.8 26.9 33.4 20 35.5C13.1 33.4 8 26.8 8 19V10L20 5Z"
              fill="url(#boaiShield)"
              opacity="0.22"
              stroke="#3B82F6"
              strokeWidth="1.5"
            />
            <path
              d="M13 24L17.5 16L21.5 21L26.5 14"
              fill="none"
              stroke="#60A5FA"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="26.5" cy="14" r="2.2" fill="#FACC15" />
          </svg>
        )}
      </div>

      {showText && (
        <div className="min-w-0 leading-tight">
          <div
            className={`font-display font-bold text-sm tracking-tight ${
              inverse ? 'text-white' : 'text-slate-900 dark:text-white'
            } truncate`}
          >
            META ADS MONITOR PRO
          </div>
          <div
            className={`text-[11px] font-medium ${
              inverse ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
            } truncate`}
          >
            {subtitle}
          </div>
        </div>
      )}
    </div>
  );
};
