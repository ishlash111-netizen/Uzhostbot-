import { useId } from 'react';

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'w-10 h-10' }: BrandLogoProps) {
  const gradId = useId().replace(/:/g, '');
  return (
    <svg
      className={`${className} shrink-0 drop-shadow-sm`}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`uz-blue-${gradId}`} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#226DF6" />
          <stop offset="100%" stopColor="#1554DE" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="10" fill={`url(#uz-blue-${gradId})`} />
      <path d="M16.2 13.6L14.5 10.6" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="14.2" cy="10.1" r="1.25" fill="#FFFFFF" />
      <path d="M21.8 13.6L23.5 10.6" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="23.8" cy="10.1" r="1.25" fill="#FFFFFF" />
      <rect x="10.3" y="16.5" width="2.2" height="3.6" rx="1.1" fill="#FFFFFF" />
      <rect x="11.8" y="13.1" width="14.4" height="9.2" rx="4.2" fill="#FFFFFF" />
      <circle cx="16.2" cy="17.3" r="1.45" fill="#185CEB" />
      <circle cx="21.8" cy="17.3" r="1.45" fill="#185CEB" />
      <path
        d="M10.4 23.8L26.8 14.3L22.2 29.8L18.4 26.8L16.3 29.4L15.4 25.4L10.4 23.8Z"
        fill="#FFFFFF"
        stroke="#185CEB"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M10.4 23.8L26.8 14.3L22.2 29.8L18.4 26.8L16.3 29.4L15.4 25.4L10.4 23.8Z"
        fill="#FFFFFF"
      />
      <path
        d="M15.6 25.2L24.2 16.6L18.4 26.8"
        stroke="#185CEB"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M27.8 13.3L29.5 11.4" stroke="#FBBF24" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M28.6 15.6L30.8 15.5" stroke="#FBBF24" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function AmbientGlassBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
      <div className="absolute -top-24 -right-20 w-72 h-72 rounded-full bg-[#39B8FD]/25 blur-3xl mac-orb-a" />
      <div className="absolute top-40 right-6 w-48 h-48 rounded-full bg-[#F59E0B]/20 blur-3xl mac-orb-b" />
      <div className="absolute top-64 -left-24 w-80 h-80 rounded-full bg-[#0066FF]/15 blur-3xl mac-orb-a" />
      <div className="absolute -bottom-10 left-8 w-56 h-56 rounded-full bg-[#39B8FD]/25 blur-3xl mac-orb-b" />
      <div className="absolute -bottom-12 right-6 w-48 h-48 rounded-full bg-[#F59E0B]/20 blur-3xl mac-orb-a" />
    </div>
  );
}
