import React, { useId } from 'react';

const SWIRL_PETALS = Array.from({ length: 7 }, (_, k) => {
  const thetaDeg = -90 + k * (360 / 7);
  const thetaRad = (thetaDeg * Math.PI) / 180;
  const cx = Number((12 + 7.55 * Math.cos(thetaRad)).toFixed(3));
  const cy = Number((12 + 7.55 * Math.sin(thetaRad)).toFixed(3));
  const rot = Number((55 + k * (360 / 7)).toFixed(2));
  return { cx, cy, rot };
});

export const MetaSwirlLogo: React.FC<{ size?: number; animate?: boolean }> = ({
  size = 30,
  animate = false,
}) => {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `meta-swirl-grad-${rawId}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{
        filter: 'drop-shadow(0 0 0.4px rgba(108, 70, 255, 0.14))',
      }}
    >
      <defs>
        <linearGradient
          id={gradId}
          gradientUnits="userSpaceOnUse"
          x1="9.2"
          y1="2.0"
          x2="16.5"
          y2="22.0"
        >
          <stop offset="0%" stopColor="#e754ff" />
          <stop offset="32%" stopColor="#ba4eff" />
          <stop offset="68%" stopColor="#7646ff" />
          <stop offset="100%" stopColor="#4941ff" />
        </linearGradient>
      </defs>
      <g
        fill={`url(#${gradId})`}
        className={animate ? 'origin-[12px_12px] animate-[spin_6.5s_linear_infinite]' : undefined}
      >
        {SWIRL_PETALS.map((p, idx) => (
          <ellipse
            key={idx}
            cx={p.cx}
            cy={p.cy}
            rx={3.55}
            ry={2.38}
            transform={`rotate(${p.rot} ${p.cx} ${p.cy})`}
          />
        ))}
      </g>
    </svg>
  );
};

export const FloatingSwirlButton: React.FC<{
  onClick: () => void;
  ariaLabel: string;
  positionClass?: string;
}> = ({ onClick, ariaLabel, positionClass = 'right-4 bottom-[55px]' }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={ariaLabel}
    style={{
      background: 'radial-gradient(circle at 50% 45%, #ffffff 0%, #fafcff 78%, #f1f5fa 100%)',
      boxShadow: '0 6px 18px rgba(18, 38, 63, 0.14), 0 2px 6px rgba(18, 38, 63, 0.08)',
    }}
    className={`absolute ${positionClass} w-[58px] h-[58px] rounded-full border border-[#e3eaf0] flex items-center justify-center active:scale-95 transition-transform z-20`}
  >
    <MetaSwirlLogo size={38} animate={false} />
  </button>
);

export const CardOutlineIcon: React.FC<{ className?: string }> = ({
  className = 'w-[18px] h-[18px]',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.5" y="4" width="15" height="12" rx="2" />
    <line x1="2.5" y1="8" x2="17.5" y2="8" />
    <line x1="5.5" y1="12.5" x2="8.5" y2="12.5" strokeLinecap="round" />
  </svg>
);

export const AdFrameOutlineIcon: React.FC<{ className?: string }> = ({
  className = 'w-[18px] h-[18px]',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.5" y="2.5" width="15" height="15" rx="2" />
    <rect x="5" y="5" width="10" height="7" rx="1" />
    <line x1="5.2" y1="14.5" x2="11.5" y2="14.5" strokeLinecap="round" />
  </svg>
);

export const FacebookCircleIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2C6.477 2 2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.879V14.89h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.989C18.343 21.129 22 16.99 22 12c0-5.523-4.477-10-10-10z" />
  </svg>
);

export const InstagramOutlineIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="12" cy="12" r="4.1" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="17.3" cy="6.7" r="1.15" fill="currentColor" />
  </svg>
);

export const FacebookShareArrowIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M12.2 4.2 17.5 9l-5.3 4.8v-2.8c-4.3 0-7.2 1.4-9.2 4.4.8-4.3 3.4-8.1 9.2-8.7V4.2z" />
  </svg>
);

export const MetaHomeIcon: React.FC<{ active?: boolean; className?: string }> = ({
  active = false,
  className = 'w-[21px] h-[21px]',
}) =>
  active ? (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 3.1a1 1 0 0 0-.64.23l-8 6.67A1 1 0 0 0 3 10.77V19.5A1.5 1.5 0 0 0 4.5 21H9.5v-5.2a2.5 2.5 0 0 1 5 0V21h5a1.5 1.5 0 0 0 1.5-1.5v-8.73a1 1 0 0 0-.36-.77l-8-6.67A1 1 0 0 0 12 3.1Z" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3.5 10.6 12 3.5l8.5 7.1V19.5a1 1 0 0 1-1 1H14.5v-5a2.5 2.5 0 0 0-5 0v5H4.5a1 1 0 0 1-1-1v-8.9Z" />
    </svg>
  );

export const MetaCalendarGridIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.5" y="3.5" width="15" height="13" rx="2.2" />
    <line x1="2.5" y1="7.5" x2="17.5" y2="7.5" />
    <line x1="7.5" y1="7.5" x2="7.5" y2="16.5" />
    <line x1="12.5" y1="7.5" x2="12.5" y2="16.5" />
  </svg>
);

export const AudienceOutlineIcon: React.FC<{ className?: string }> = ({
  className = 'w-[18px] h-[18px]',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="8" cy="7.2" r="2.7" />
    <path d="M3.2 15.8c0-2.4 2.15-4.1 4.8-4.1s4.8 1.7 4.8 4.1" />
    <path d="M13.3 5.2a2.4 2.4 0 0 1 0 4.5" />
    <path d="M14.2 12c1.85.45 3.1 1.75 3.1 3.8" />
  </svg>
);

export const PlacementsOutlineIcon: React.FC<{ className?: string }> = ({
  className = 'w-[18px] h-[18px]',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M10.5 14H4a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 4 4h10a1.5 1.5 0 0 1 1.5 1.5V8" />
    <path d="M6.5 16.5h4" />
    <path d="M8.5 14v2.5" />
    <rect x="12.2" y="9.2" width="5.3" height="8" rx="1.1" />
    <line x1="14.3" y1="15.3" x2="15.4" y2="15.3" />
  </svg>
);

export const CreativeEditOutlineIcon: React.FC<{ className?: string }> = ({
  className = 'w-[18px] h-[18px]',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M11 3.5H4.8A1.8 1.8 0 0 0 3 5.3v9.9A1.8 1.8 0 0 0 4.8 17h9.9a1.8 1.8 0 0 0 1.8-1.8V9" />
    <path d="m14.8 3.2 2 2-7.1 7.1-2.6.6.6-2.6 7.1-7.1Z" />
  </svg>
);

export const VideoFilmOutlineIcon: React.FC<{ className?: string }> = ({
  className = 'w-[18px] h-[18px]',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.8" y="4" width="14.4" height="12" rx="1.8" />
    <line x1="2.8" y1="7.8" x2="17.2" y2="7.8" />
    <line x1="7.4" y1="4" x2="7.4" y2="7.8" />
    <line x1="12.6" y1="4" x2="12.6" y2="7.8" />
  </svg>
);

export const MonitorMiniIcon: React.FC<{ className?: string }> = ({
  className = 'w-[14px] h-[14px]',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.8" y="3.8" width="14.4" height="10" rx="1.6" />
    <line x1="6.5" y1="16.5" x2="13.5" y2="16.5" />
    <line x1="10" y1="13.8" x2="10" y2="16.5" />
  </svg>
);

export const OpportunityGaugeNavIcon: React.FC<{
  score: number;
  active?: boolean;
  className?: string;
}> = ({ score, active = false, className = 'w-[28px] h-[28px]' }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <path
        d="M7.4 21.8A9.2 9.2 0 1 1 20.6 21.8"
        stroke="currentColor"
        strokeWidth={active ? '2.2' : '1.9'}
        strokeLinecap="round"
      />
      <text
        x="14"
        y="17.1"
        textAnchor="middle"
        fill="currentColor"
        fontSize={clamped >= 100 ? '8.1' : '8.8'}
        fontWeight="700"
        letterSpacing="-0.3"
        fontFamily="inherit"
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {clamped}
      </text>
    </svg>
  );
};

export const ExportTrayIcon: React.FC<{ className?: string }> = ({
  className = 'w-[18px] h-[18px]',
}) => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M10 3v9.2" />
    <path d="M6.8 9.2 10 12.4l3.2-3.2" />
    <path d="M4 13.8v1.9A1.3 1.3 0 0 0 5.3 17h9.4a1.3 1.3 0 0 0 1.3-1.3v-1.9" />
  </svg>
);
