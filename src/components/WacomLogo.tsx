import React, { useState } from 'react';
import { Member, WacomBadgeDef } from '../types/wacom';

interface WacomConeSpec {
  id: string;
  angleDeg: number;
  length: number;
  rPerp: number; // elliptical base major radius (perpendicular to axis)
  rAlong: number; // perspective foreshortened minor radius (along axis)
  capColor: string;
  capHighlight: string;
}

const OFFICIAL_WACOM_CONES: WacomConeSpec[] = [
  {
    id: 'top-yellow',
    angleDeg: -92,
    length: 19.6,
    rPerp: 6.7,
    rAlong: 3.6,
    capColor: '#F9D00E',
    capHighlight: '#FFF2A6',
  },
  {
    id: 'right-cyan',
    angleDeg: -19,
    length: 20.4,
    rPerp: 7.0,
    rAlong: 3.9,
    capColor: '#00ADE3',
    capHighlight: '#8AE3FF',
  },
  {
    id: 'bottom-right-purple',
    angleDeg: 50,
    length: 19.0,
    rPerp: 6.5,
    rAlong: 3.7,
    capColor: '#7B429B',
    capHighlight: '#C99CE2',
  },
  {
    id: 'bottom-left-magenta',
    angleDeg: 124,
    length: 19.8,
    rPerp: 6.8,
    rAlong: 3.8,
    capColor: '#E10E75',
    capHighlight: '#FF8AC2',
  },
  {
    id: 'left-green',
    angleDeg: -162,
    length: 19.2,
    rPerp: 6.6,
    rAlong: 3.6,
    capColor: '#8FC341',
    capHighlight: '#D4F0A4',
  },
];

/**
 * Official Wacom 5-cone radial starburst emblem (5 cones converging at the center apex,
 * flaring outward to 5 colored elliptical bases) rendered in graphite pencil strokes
 * on warm oil-paper parchment (#F6E3BA).
 */
export const WacomFiveConesLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 40,
  className = '',
}) => {
  return (
    <div
      style={{ width: size, height: size }}
      className={`relative shrink-0 rounded-xl bg-[#F6E3BA] border border-[#D4BC88] shadow-sm overflow-hidden flex items-center justify-center ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
      >
        <defs>
          <radialGradient id="oilPaperGrad" cx="34%" cy="26%" r="78%">
            <stop offset="0%" stopColor="#FDF3DA" />
            <stop offset="65%" stopColor="#F6E3BA" />
            <stop offset="100%" stopColor="#E4CA94" />
          </radialGradient>
          <linearGradient id="coneSilverPencil" x1="0" y1="-7" x2="0" y2="7" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F7F1E2" />
            <stop offset="48%" stopColor="#D7CEBC" />
            <stop offset="100%" stopColor="#9C9280" />
          </linearGradient>
        </defs>

        {/* Warm oil-paper parchment background */}
        <rect width="64" height="64" fill="url(#oilPaperGrad)" />

        {/* Subtle paper fiber grain strokes */}
        <path
          d="M5 11 Q24 9.5 42 11.2 M18 55 Q36 53.8 58 55.4"
          stroke="#B59B69"
          strokeOpacity="0.22"
          strokeWidth="0.7"
          strokeLinecap="round"
        />

        {/* 5 Radial Wacom Cones meeting at central focal apex (32, 32.5) */}
        <g transform="translate(32 32.5)">
          {OFFICIAL_WACOM_CONES.map((cone) => {
            const L = cone.length;
            const rx = cone.rPerp;
            const ry = cone.rAlong;
            // Exact mathematical tangent points from apex (0,0) to ellipse centered at (L,0)
            const xt = L - (ry * ry) / L;
            const yt = rx * Math.sqrt(Math.max(0.05, 1 - (ry / L) * (ry / L)));

            return (
              <g key={cone.id} transform={`rotate(${cone.angleDeg})`}>
                {/* Shaded silver-graphite cone body */}
                <path
                  d={`M 0 0 L ${xt.toFixed(2)} ${(-yt).toFixed(2)} L ${L.toFixed(2)} 0 L ${xt.toFixed(2)} ${yt.toFixed(2)} Z`}
                  fill="url(#coneSilverPencil)"
                />

                {/* Graphite pencil hatching lines along shaded lower half of cone */}
                <path
                  d={`M 4.5 1.1 L ${(xt - 1.2).toFixed(2)} ${(yt * 0.65).toFixed(2)} M 7.8 0.4 L ${(xt - 1.8).toFixed(2)} ${(yt * 0.28).toFixed(2)}`}
                  stroke="#3E3529"
                  strokeOpacity="0.48"
                  strokeWidth="0.75"
                  strokeLinecap="round"
                />

                {/* Hand-drawn graphite cone edges */}
                <path
                  d={`M 0 0 L ${xt.toFixed(2)} ${(-yt).toFixed(2)} M 0 0 L ${xt.toFixed(2)} ${yt.toFixed(2)}`}
                  stroke="#2B241B"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Vibrant colored elliptical base opening (5 Wacom senses) */}
                <ellipse
                  cx={L}
                  cy={0}
                  rx={ry}
                  ry={rx}
                  fill={cone.capColor}
                  stroke="#2B241B"
                  strokeWidth="1.25"
                />

                {/* Subtle colored-pencil highlight arc inside base */}
                <ellipse
                  cx={L - ry * 0.18}
                  cy={-rx * 0.2}
                  rx={ry * 0.45}
                  ry={rx * 0.48}
                  fill={cone.capHighlight}
                  fillOpacity="0.38"
                />
              </g>
            );
          })}

          {/* Crisp central convergence hub where the 5 cone tips meet */}
          <circle cx="0" cy="0" r="1.4" fill="#2B241B" />
        </g>
      </svg>
    </div>
  );
};

export const MemberAvatar: React.FC<{
  member: Pick<Member, 'name' | 'avatarUrl' | 'avatarColor' | 'initials'>;
  size?: number;
  className?: string;
}> = ({ member, size = 40, className = '' }) => {
  const [imgError, setImgError] = useState(false);

  if (member.avatarUrl && !imgError) {
    return (
      <img
        src={member.avatarUrl}
        alt={member.name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        style={{ width: size, height: size }}
        className={`rounded-full object-cover shrink-0 border border-line ${className}`}
      />
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        backgroundColor: `${member.avatarColor}22`,
        borderColor: `${member.avatarColor}66`,
        color: member.avatarColor,
        fontSize: Math.max(11, Math.round(size * 0.36)),
      }}
      className={`rounded-full border flex items-center justify-center font-bold shrink-0 select-none ${className}`}
      aria-label={member.name}
    >
      {member.initials}
    </div>
  );
};

export const ResilientImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}> = ({ src, alt, className = '', fallbackLabel }) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`bg-surface-sub flex flex-col items-center justify-center p-6 text-center border border-line ${className}`}
      >
        <WacomFiveConesLogo size={36} className="mb-2 opacity-80" />
        <span className="text-xs text-ink-muted">{fallbackLabel || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const WacomBadgeGlyph: React.FC<{
  badge: WacomBadgeDef;
  unlocked: boolean;
}> = ({ badge, unlocked }) => {
  const stroke = unlocked ? badge.accent : '#6B7280';

  return (
    <div
      style={
        unlocked
          ? {
              backgroundColor: `${badge.accent}20`,
              borderColor: `${badge.accent}55`,
            }
          : undefined
      }
      className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 ${
        unlocked ? '' : 'bg-surface-sub border-line'
      }`}
    >
      <svg viewBox="0 0 36 36" width="28" height="28" fill="none" aria-hidden="true">
        {badge.iconType === 'cone_spark' && (
          <>
            <path d="M18 6 L10 28 Q18 31 26 28 Z" stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
            <path d="M18 11 L18 24" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
        {badge.iconType === 'sunrise_pen' && (
          <>
            <circle cx="18" cy="18" r="6" stroke={stroke} strokeWidth="2" />
            <path d="M18 6V9M18 27V30M6 18H9M27 18H30M9.5 9.5L11.7 11.7M24.3 24.3L26.5 26.5" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}
        {badge.iconType === 'rain_walker' && (
          <>
            <path d="M11 20a6 6 0 0 1 11.4-2.5A4.5 4.5 0 1 1 24 26H12a5 5 0 0 1-1-6z" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M13 29l-1 3M18 29l-1 3M23 29l-1 3" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}
        {badge.iconType === 'heat_shield' && (
          <>
            <path d="M18 6l10 4v8c0 6.5-4.3 10.7-10 12-5.7-1.3-10-5.5-10-12v-8l10-4z" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
            <circle cx="18" cy="17" r="3.5" stroke={stroke} strokeWidth="1.8" />
          </>
        )}
        {badge.iconType === 'streak_7' && (
          <>
            <path d="M10 10h16l-9 18" stroke={stroke} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="25" cy="25" r="3" stroke={stroke} strokeWidth="1.8" />
          </>
        )}
        {badge.iconType === 'breakthrough_160' && (
          <>
            <path d="M7 25L15 17L20 21L29 10" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M23 10h6v6" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {badge.iconType === 'squad_magenta' && (
          <>
            <polygon points="18,6 29,26 7,26" stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
            <circle cx="18" cy="19" r="2.5" fill={stroke} />
          </>
        )}
        {badge.iconType === 'squad_cyan' && (
          <>
            <circle cx="12" cy="15" r="4" stroke={stroke} strokeWidth="1.8" />
            <circle cx="24" cy="15" r="4" stroke={stroke} strokeWidth="1.8" />
            <path d="M7 27c1-4 4-6 11-6s10 2 11 6" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}
        {badge.iconType === 'buddy_shield' && (
          <>
            <path d="M18 6l9 3.8v7.6c0 5.8-3.8 9.8-9 11.6-5.2-1.8-9-5.8-9-11.6V9.8L18 6z" stroke={stroke} strokeWidth="1.9" />
            <path d="M14 18l2.8 2.8L22.5 15" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {badge.iconType === 'photo_story' && (
          <>
            <rect x="6" y="10" width="24" height="17" rx="3" stroke={stroke} strokeWidth="1.9" />
            <circle cx="14" cy="16" r="2" stroke={stroke} strokeWidth="1.6" />
            <path d="M8 24l6-5 4 3 5-5 5 7" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {badge.iconType === 'squad_green' && (
          <>
            <path d="M10 26L14 10M26 26L22 10M14 18h8" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
            <circle cx="18" cy="18" r="11" stroke={stroke} strokeWidth="1.5" strokeDasharray="3 3" />
          </>
        )}
        {badge.iconType === 'year_legend' && (
          <>
            <path d="M18 6l3.4 7 7.6 1.1-5.5 5.4 1.3 7.5L18 23.4 11.2 27l1.3-7.5L7 14.1l7.6-1.1L18 6z" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          </>
        )}
      </svg>
    </div>
  );
};
