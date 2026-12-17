import React from 'react';

interface BrandMarkProps {
  className?: string;
}

/** Símbolo oficial S&L Acolher: casa com coração em rosa. */
export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 64 64"
    role="img"
    aria-label="Casa com coração — S&L Acolher"
    className={className}
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <linearGradient id="sl-house-pink" x1="10" y1="8" x2="54" y2="58" gradientUnits="userSpaceOnUse">
        <stop stopColor="#D98BA7" />
        <stop offset="1" stopColor="#A64D78" />
      </linearGradient>
    </defs>
    <path d="M7 29.5 30.1 10.8a3 3 0 0 1 3.8 0L57 29.5" stroke="url(#sl-house-pink)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M13.5 27.5v24a4 4 0 0 0 4 4h29a4 4 0 0 0 4-4v-24" fill="#F9EAF0" stroke="#A64D78" strokeWidth="3.5" strokeLinejoin="round" />
    <path d="M32 47.8 21.7 38.1c-5.9-5.7 2.7-14.2 8.6-8.4l1.7 1.7 1.7-1.7c5.9-5.8 14.5 2.7 8.6 8.4L32 47.8Z" fill="url(#sl-house-pink)" />
    <path d="M27 55.5h10" stroke="#D98BA7" strokeWidth="3" strokeLinecap="round" />
  </svg>
);
