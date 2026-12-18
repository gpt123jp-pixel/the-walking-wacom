import React, { useId } from 'react';

export type TeamAvatarSize = 'xs' | 'sm' | 'md' | 'lg';
export type TeamSlotNumber = 1 | 2 | 3 | 4;

export interface OfficialTeamMeta {
  slot: TeamSlotNumber;
  id: string;
  name: string;
  color: string;
}

export const OFFICIAL_TEAMS: Record<TeamSlotNumber, OfficialTeamMeta> = {
  1: { slot: 1, id: 'team_1', name: 'Happy Feets', color: '#00ADE3' },
  2: { slot: 2, id: 'team_2', name: 'Hoàn Cảnh Tông', color: '#E10E75' },
  3: { slot: 3, id: 'team_3', name: 'Toàn Chân Giáo', color: '#8FC341' },
  4: { slot: 4, id: 'team_4', name: 'Baby Sharks', color: '#7F479B' },
};

const SIZE_PX: Record<TeamAvatarSize, number> = {
  xs: 20,
  sm: 24,
  md: 32,
  lg: 44,
};

/**
 * Normalize any team identifier (`1..4`, `'team_1'..'team_4'`, `'main_1'..'main_3'`, or team name)
 * into a canonical slot `1 | 2 | 3 | 4`, or `null` if unknown.
 */
export function resolveTeamSlotNumber(
  teamId?: string | number | null,
  teamName?: string | null
): TeamSlotNumber | null {
  if (typeof teamId === 'number') {
    if (teamId >= 1 && teamId <= 4) return teamId as TeamSlotNumber;
  }
  const raw = String(teamId ?? '')
    .trim()
    .toLowerCase();
  if (raw === '1' || raw === 'team_1' || raw === 'main_1') return 1;
  if (raw === '2' || raw === 'team_2' || raw === 'main_2') return 2;
  if (raw === '3' || raw === 'team_3' || raw === 'main_3') return 3;
  if (raw === '4' || raw === 'team_4' || raw === 'main_4') return 4;

  const digitMatch = raw.match(/(?:team|main)[_\s-]*([1-4])/);
  if (digitMatch) return Number(digitMatch[1]) as TeamSlotNumber;

  const nameRaw = String(teamName ?? raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim()
    .toLowerCase();
  if (nameRaw.includes('happy feet')) return 1;
  if (nameRaw.includes('hoan canh tong')) return 2;
  if (nameRaw.includes('toan chan giao')) return 3;
  if (nameRaw.includes('baby shark')) return 4;

  return null;
}

/**
 * Raw standalone SVG markup strings for all 4 Wacom Doodle team avatars (used for PNG Canvas exports).
 */
export const TEAM_AVATAR_SVG_STRINGS: Record<TeamSlotNumber, string> = {
  1: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg-t1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38BDF8" />
      <stop offset="100%" stop-color="#0284C7" />
    </linearGradient>
  </defs>
  <circle cx="50" cy="50" r="50" fill="url(#bg-t1)" />
  <path d="M50 7 C77 5 95 27 93 52 C91 79 70 94 46 92 C21 90 6 70 8 44 C10 21 26 9 50 7 Z" fill="none" stroke="#FEF08A" stroke-width="2.2" stroke-dasharray="6 4" stroke-linecap="round" />
  <path d="M16 32 Q20 26 24 30" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" />
  <path d="M76 26 Q81 22 84 28" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" />
  <path d="M18 68 Q22 72 26 68" fill="none" stroke="#FEF08A" stroke-width="2" stroke-linecap="round" />
  <g transform="translate(33,54) rotate(-14)">
    <path d="M-9 -12 C-12 2 -9 14 -1 16 C7 18 11 10 9 -4 C8 -15 2 -20 -4 -19 C-7 -18 -8 -16 -9 -12 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.8" stroke-linejoin="round" />
    <circle cx="-6.5" cy="-21" r="2.9" fill="#FEF08A" stroke="#0F172A" stroke-width="2" />
    <circle cx="-1" cy="-23.5" r="3.2" fill="#FEF08A" stroke="#0F172A" stroke-width="2" />
    <circle cx="4.5" cy="-22" r="2.7" fill="#FEF08A" stroke="#0F172A" stroke-width="2" />
    <circle cx="8.5" cy="-18" r="2.2" fill="#FEF08A" stroke="#0F172A" stroke-width="2" />
    <path d="M-5 -6 Q-3 -9 -1 -6" fill="none" stroke="#0F172A" stroke-width="2" stroke-linecap="round" />
    <path d="M2 -5 Q4 -8 6 -5" fill="none" stroke="#0F172A" stroke-width="2" stroke-linecap="round" />
    <path d="M-4 1 Q1 6 5 0" fill="#E10E75" stroke="#0F172A" stroke-width="1.8" stroke-linecap="round" />
  </g>
  <g transform="translate(66,46) rotate(16)">
    <path d="M-9 -12 C-11 2 -8 14 0 16 C8 18 11 9 9 -5 C8 -16 2 -20 -4 -19 C-7 -18 -8 -16 -9 -12 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.8" stroke-linejoin="round" />
    <circle cx="6.5" cy="-21" r="2.9" fill="#FEF08A" stroke="#0F172A" stroke-width="2" />
    <circle cx="1" cy="-23.5" r="3.2" fill="#FEF08A" stroke="#0F172A" stroke-width="2" />
    <circle cx="-4.5" cy="-22" r="2.7" fill="#FEF08A" stroke="#0F172A" stroke-width="2" />
    <circle cx="-8.5" cy="-18" r="2.2" fill="#FEF08A" stroke="#0F172A" stroke-width="2" />
    <circle cx="-3" cy="-5" r="1.6" fill="#0F172A" />
    <path d="M2 -5 Q4 -8 6 -5" fill="none" stroke="#0F172A" stroke-width="2" stroke-linecap="round" />
    <path d="M-3 1 Q1 5 5 1" fill="none" stroke="#0F172A" stroke-width="2" stroke-linecap="round" />
  </g>
  <path d="M75 73 L75 62 L83 60 L83 71" fill="none" stroke="#FEF08A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
  <circle cx="72.5" cy="73" r="2.8" fill="#FEF08A" stroke="#0F172A" stroke-width="1.2" />
  <circle cx="80.5" cy="71" r="2.8" fill="#FEF08A" stroke="#0F172A" stroke-width="1.2" />
</svg>`,
  2: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg-t2" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F43F5E" />
      <stop offset="100%" stop-color="#9D174D" />
    </linearGradient>
  </defs>
  <circle cx="50" cy="50" r="50" fill="url(#bg-t2)" />
  <path d="M22 28 L16 20 M34 18 L32 10 M66 18 L68 10 M78 28 L84 20" stroke="#FEF08A" stroke-width="2.5" stroke-linecap="round" />
  <circle cx="50" cy="41" r="20" fill="#FFE4E6" stroke="#0F172A" stroke-width="2.8" />
  <ellipse cx="50" cy="19" rx="7" ry="5" fill="#1E293B" stroke="#0F172A" stroke-width="2.2" />
  <line x1="39" y1="19" x2="61" y2="19" stroke="#F9D00E" stroke-width="2.8" stroke-linecap="round" />
  <path d="M38 35 L46 38" stroke="#0F172A" stroke-width="2.5" stroke-linecap="round" />
  <path d="M62 35 L54 38" stroke="#0F172A" stroke-width="2.5" stroke-linecap="round" />
  <circle cx="42" cy="41" r="2.2" fill="#0F172A" />
  <circle cx="58" cy="41" r="2.2" fill="#0F172A" />
  <path d="M68 29 Q72 36 68 39 Q64 36 68 29 Z" fill="#38BDF8" stroke="#0F172A" stroke-width="1.6" />
  <path d="M40 44 L38 51" stroke="#38BDF8" stroke-width="2.5" stroke-linecap="round" />
  <path d="M60 44 L62 51" stroke="#38BDF8" stroke-width="2.5" stroke-linecap="round" />
  <path d="M50 78 L15 51 Q50 38 85 51 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.8" stroke-linejoin="round" />
  <line x1="50" y1="78" x2="27" y2="48" stroke="#E10E75" stroke-width="2" stroke-linecap="round" />
  <line x1="50" y1="78" x2="39" y2="45" stroke="#E10E75" stroke-width="2" stroke-linecap="round" />
  <line x1="50" y1="78" x2="50" y2="44" stroke="#E10E75" stroke-width="2" stroke-linecap="round" />
  <line x1="50" y1="78" x2="61" y2="45" stroke="#E10E75" stroke-width="2" stroke-linecap="round" />
  <line x1="50" y1="78" x2="73" y2="48" stroke="#E10E75" stroke-width="2" stroke-linecap="round" />
  <rect x="42" y="51" width="16" height="14" rx="3" fill="#E10E75" stroke="#0F172A" stroke-width="2" />
  <path d="M46 58 L54 58 M50 54 L50 62" stroke="#FEF08A" stroke-width="2.2" stroke-linecap="round" />
  <circle cx="50" cy="78" r="4.5" fill="#F9D00E" stroke="#0F172A" stroke-width="2" />
  <path d="M50 82 Q47 88 52 91" fill="none" stroke="#FEF08A" stroke-width="2.6" stroke-linecap="round" />
</svg>`,
  3: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg-t3" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#A3E635" />
      <stop offset="100%" stop-color="#4D7C0F" />
    </linearGradient>
  </defs>
  <circle cx="50" cy="50" r="50" fill="url(#bg-t3)" />
  <g transform="translate(50,39)">
    <circle cx="0" cy="0" r="24" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.8" />
    <path d="M0 -24 A24 24 0 0 1 0 24 A12 12 0 0 1 0 0 A12 12 0 0 0 0 -24 Z" fill="#1E293B" />
    <circle cx="-2" cy="-12" r="3.8" fill="#1E293B" />
    <circle cx="-3" cy="-13" r="1.4" fill="#FFFFFF" />
    <circle cx="2" cy="12" r="3.8" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.2" />
    <circle cx="1" cy="11" r="1.4" fill="#0F172A" />
    <path d="M-7 1 Q0 5 7 0" fill="none" stroke="#8FC341" stroke-width="2.5" stroke-linecap="round" />
  </g>
  <path d="M16 40 Q21 36 23 41" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" />
  <path d="M77 35 Q83 32 85 37" fill="none" stroke="#FEF08A" stroke-width="2.2" stroke-linecap="round" />
  <path d="M26 76 C19 76 18 66 26 65 C28 57 38 55 44 60 C49 52 63 53 66 62 C74 60 80 67 76 74 C74 76 70 76 66 76 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.8" stroke-linejoin="round" />
  <ellipse cx="40" cy="79" rx="5.5" ry="3.2" fill="#FEF08A" stroke="#0F172A" stroke-width="2.2" />
  <ellipse cx="58" cy="79" rx="5.5" ry="3.2" fill="#FEF08A" stroke="#0F172A" stroke-width="2.2" />
  <line x1="25" y1="84" x2="34" y2="84" stroke="#FEF08A" stroke-width="2" stroke-linecap="round" />
  <line x1="64" y1="84" x2="73" y2="84" stroke="#FEF08A" stroke-width="2" stroke-linecap="round" />
</svg>`,
  4: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg-t4" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#A855F7" />
      <stop offset="100%" stop-color="#581C87" />
    </linearGradient>
  </defs>
  <circle cx="50" cy="50" r="50" fill="url(#bg-t4)" />
  <circle cx="24" cy="30" r="4" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.8" />
  <circle cx="32" cy="21" r="2.6" fill="#FEF08A" stroke="#0F172A" stroke-width="1.5" />
  <g transform="translate(76,34) rotate(28)">
    <rect x="-3" y="-14" width="6" height="24" rx="3" fill="#1E293B" stroke="#0F172A" stroke-width="1.8" />
    <polygon points="-3,10 3,10 0,16" fill="#F9D00E" stroke="#0F172A" stroke-width="1.2" />
    <rect x="-3" y="-4" width="6" height="4" fill="#00ADE3" />
  </g>
  <path d="M22 72 Q22 25 56 20 Q53 33 62 39 Q75 45 77 72 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="2.8" stroke-linejoin="round" />
  <path d="M33 72 Q36 56 58 56 Q67 56 70 72 Z" fill="#F3E8FF" />
  <circle cx="53" cy="42" r="5.2" fill="#0F172A" />
  <circle cx="54.8" cy="40.2" r="2" fill="#FFFFFF" />
  <ellipse cx="43" cy="48" rx="4.5" ry="2.4" fill="#E10E75" opacity="0.55" />
  <path d="M50 53 Q61 61 70 51" fill="#E10E75" stroke="#0F172A" stroke-width="2.4" stroke-linecap="round" />
  <polygon points="56,55 59.5,55 57.8,59" fill="#FFFFFF" stroke="#0F172A" stroke-width="1" />
  <polygon points="61,55 64.5,55 62.8,59" fill="#FFFFFF" stroke="#0F172A" stroke-width="1" />
  <path d="M10 72 Q23 63 36 72 T62 72 T88 72 L96 80 L96 100 L4 100 L4 80 Z" fill="#38BDF8" stroke="#0F172A" stroke-width="2.8" />
  <path d="M18 78 Q30 73 42 78 T66 78 T86 78" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" />
</svg>`,
};

const cachedTeamImages = new Map<TeamSlotNumber, Promise<HTMLImageElement | null>>();

/**
 * Load & cache a crisp HTMLImageElement for the given team's Wacom Doodle SVG (for HTML Canvas .PNG exports).
 */
export function loadTeamAvatarImage(
  teamId?: string | number | null,
  teamName?: string | null
): Promise<HTMLImageElement | null> {
  const slot = resolveTeamSlotNumber(teamId, teamName);
  if (!slot || typeof Image === 'undefined') return Promise.resolve(null);

  const existing = cachedTeamImages.get(slot);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(TEAM_AVATAR_SVG_STRINGS[slot])}`;
  });
  cachedTeamImages.set(slot, promise);
  return promise;
}

export interface TeamAvatarProps {
  teamId?: string | number | null;
  teamName?: string | null;
  size?: TeamAvatarSize | number;
  showRing?: boolean;
  className?: string;
}

/**
 * Hand-drawn Wacom Doodle SVG Team Avatar for the 4 official Team Battle squads:
 * 1: Happy Feets (#00ADE3)
 * 2: Hoàn Cảnh Tông (#E10E75)
 * 3: Toàn Chân Giáo (#8FC341)
 * 4: Baby Sharks (#7F479B)
 */
export const TeamAvatar: React.FC<TeamAvatarProps> = React.memo(
  ({ teamId, teamName, size = 'sm', showRing = false, className = '' }) => {
    const uniqueId = useId().replace(/:/g, '');
    const slot = resolveTeamSlotNumber(teamId, teamName);
    const px = typeof size === 'number' ? size : SIZE_PX[size] ?? 24;

    if (!slot) {
      return (
        <span
          aria-hidden="true"
          style={{ width: px, height: px }}
          className={`inline-block rounded-full bg-surface-sub border border-line shrink-0 ${className}`}
        />
      );
    }

    const meta = OFFICIAL_TEAMS[slot];
    const gradId = `bg-t${slot}-${uniqueId}`;
    const label = teamName || meta.name;

    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        style={{
          width: px,
          height: px,
          boxShadow: showRing ? `0 0 0 2px ${meta.color}` : undefined,
        }}
        className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 select-none aspect-square ${className}`}
      >
        {slot === 1 && (
          <svg
            viewBox="0 0 100 100"
            width={px}
            height={px}
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full block"
          >
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#0284C7" />
              </linearGradient>
            </defs>
            <circle cx="50" cy="50" r="50" fill={`url(#${gradId})`} />
            <path
              d="M50 7 C77 5 95 27 93 52 C91 79 70 94 46 92 C21 90 6 70 8 44 C10 21 26 9 50 7 Z"
              fill="none"
              stroke="#FEF08A"
              strokeWidth="2.2"
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
            <path
              d="M16 32 Q20 26 24 30"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M76 26 Q81 22 84 28"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M18 68 Q22 72 26 68"
              fill="none"
              stroke="#FEF08A"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <g transform="translate(33,54) rotate(-14)">
              <path
                d="M-9 -12 C-12 2 -9 14 -1 16 C7 18 11 10 9 -4 C8 -15 2 -20 -4 -19 C-7 -18 -8 -16 -9 -12 Z"
                fill="#FFFFFF"
                stroke="#0F172A"
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
              <circle cx="-6.5" cy="-21" r="2.9" fill="#FEF08A" stroke="#0F172A" strokeWidth="2" />
              <circle cx="-1" cy="-23.5" r="3.2" fill="#FEF08A" stroke="#0F172A" strokeWidth="2" />
              <circle cx="4.5" cy="-22" r="2.7" fill="#FEF08A" stroke="#0F172A" strokeWidth="2" />
              <circle cx="8.5" cy="-18" r="2.2" fill="#FEF08A" stroke="#0F172A" strokeWidth="2" />
              <path
                d="M-5 -6 Q-3 -9 -1 -6"
                fill="none"
                stroke="#0F172A"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M2 -5 Q4 -8 6 -5"
                fill="none"
                stroke="#0F172A"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M-4 1 Q1 6 5 0"
                fill="#E10E75"
                stroke="#0F172A"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </g>
            <g transform="translate(66,46) rotate(16)">
              <path
                d="M-9 -12 C-11 2 -8 14 0 16 C8 18 11 9 9 -5 C8 -16 2 -20 -4 -19 C-7 -18 -8 -16 -9 -12 Z"
                fill="#FFFFFF"
                stroke="#0F172A"
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
              <circle cx="6.5" cy="-21" r="2.9" fill="#FEF08A" stroke="#0F172A" strokeWidth="2" />
              <circle cx="1" cy="-23.5" r="3.2" fill="#FEF08A" stroke="#0F172A" strokeWidth="2" />
              <circle cx="-4.5" cy="-22" r="2.7" fill="#FEF08A" stroke="#0F172A" strokeWidth="2" />
              <circle cx="-8.5" cy="-18" r="2.2" fill="#FEF08A" stroke="#0F172A" strokeWidth="2" />
              <circle cx="-3" cy="-5" r="1.6" fill="#0F172A" />
              <path
                d="M2 -5 Q4 -8 6 -5"
                fill="none"
                stroke="#0F172A"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M-3 1 Q1 5 5 1"
                fill="none"
                stroke="#0F172A"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </g>
            <path
              d="M75 73 L75 62 L83 60 L83 71"
              fill="none"
              stroke="#FEF08A"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="72.5" cy="73" r="2.8" fill="#FEF08A" stroke="#0F172A" strokeWidth="1.2" />
            <circle cx="80.5" cy="71" r="2.8" fill="#FEF08A" stroke="#0F172A" strokeWidth="1.2" />
          </svg>
        )}

        {slot === 2 && (
          <svg
            viewBox="0 0 100 100"
            width={px}
            height={px}
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full block"
          >
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F43F5E" />
                <stop offset="100%" stopColor="#9D174D" />
              </linearGradient>
            </defs>
            <circle cx="50" cy="50" r="50" fill={`url(#${gradId})`} />
            <path
              d="M22 28 L16 20 M34 18 L32 10 M66 18 L68 10 M78 28 L84 20"
              stroke="#FEF08A"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="50" cy="41" r="20" fill="#FFE4E6" stroke="#0F172A" strokeWidth="2.8" />
            <ellipse cx="50" cy="19" rx="7" ry="5" fill="#1E293B" stroke="#0F172A" strokeWidth="2.2" />
            <line
              x1="39"
              y1="19"
              x2="61"
              y2="19"
              stroke="#F9D00E"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path d="M38 35 L46 38" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M62 35 L54 38" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="42" cy="41" r="2.2" fill="#0F172A" />
            <circle cx="58" cy="41" r="2.2" fill="#0F172A" />
            <path
              d="M68 29 Q72 36 68 39 Q64 36 68 29 Z"
              fill="#38BDF8"
              stroke="#0F172A"
              strokeWidth="1.6"
            />
            <path d="M40 44 L38 51" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M60 44 L62 51" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
            <path
              d="M50 78 L15 51 Q50 38 85 51 Z"
              fill="#FFFFFF"
              stroke="#0F172A"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <line x1="50" y1="78" x2="27" y2="48" stroke="#E10E75" strokeWidth="2" strokeLinecap="round" />
            <line x1="50" y1="78" x2="39" y2="45" stroke="#E10E75" strokeWidth="2" strokeLinecap="round" />
            <line x1="50" y1="78" x2="50" y2="44" stroke="#E10E75" strokeWidth="2" strokeLinecap="round" />
            <line x1="50" y1="78" x2="61" y2="45" stroke="#E10E75" strokeWidth="2" strokeLinecap="round" />
            <line x1="50" y1="78" x2="73" y2="48" stroke="#E10E75" strokeWidth="2" strokeLinecap="round" />
            <rect
              x="42"
              y="51"
              width="16"
              height="14"
              rx="3"
              fill="#E10E75"
              stroke="#0F172A"
              strokeWidth="2"
            />
            <path
              d="M46 58 L54 58 M50 54 L50 62"
              stroke="#FEF08A"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="50" cy="78" r="4.5" fill="#F9D00E" stroke="#0F172A" strokeWidth="2" />
            <path
              d="M50 82 Q47 88 52 91"
              fill="none"
              stroke="#FEF08A"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </svg>
        )}

        {slot === 3 && (
          <svg
            viewBox="0 0 100 100"
            width={px}
            height={px}
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full block"
          >
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#A3E635" />
                <stop offset="100%" stopColor="#4D7C0F" />
              </linearGradient>
            </defs>
            <circle cx="50" cy="50" r="50" fill={`url(#${gradId})`} />
            <g transform="translate(50,39)">
              <circle cx="0" cy="0" r="24" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2.8" />
              <path
                d="M0 -24 A24 24 0 0 1 0 24 A12 12 0 0 1 0 0 A12 12 0 0 0 0 -24 Z"
                fill="#1E293B"
              />
              <circle cx="-2" cy="-12" r="3.8" fill="#1E293B" />
              <circle cx="-3" cy="-13" r="1.4" fill="#FFFFFF" />
              <circle cx="2" cy="12" r="3.8" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.2" />
              <circle cx="1" cy="11" r="1.4" fill="#0F172A" />
              <path
                d="M-7 1 Q0 5 7 0"
                fill="none"
                stroke="#8FC341"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
            <path
              d="M16 40 Q21 36 23 41"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M77 35 Q83 32 85 37"
              fill="none"
              stroke="#FEF08A"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M26 76 C19 76 18 66 26 65 C28 57 38 55 44 60 C49 52 63 53 66 62 C74 60 80 67 76 74 C74 76 70 76 66 76 Z"
              fill="#FFFFFF"
              stroke="#0F172A"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <ellipse cx="40" cy="79" rx="5.5" ry="3.2" fill="#FEF08A" stroke="#0F172A" strokeWidth="2.2" />
            <ellipse cx="58" cy="79" rx="5.5" ry="3.2" fill="#FEF08A" stroke="#0F172A" strokeWidth="2.2" />
            <line x1="25" y1="84" x2="34" y2="84" stroke="#FEF08A" strokeWidth="2" strokeLinecap="round" />
            <line x1="64" y1="84" x2="73" y2="84" stroke="#FEF08A" strokeWidth="2" strokeLinecap="round" />
          </svg>
        )}

        {slot === 4 && (
          <svg
            viewBox="0 0 100 100"
            width={px}
            height={px}
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full block"
          >
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#581C87" />
              </linearGradient>
            </defs>
            <circle cx="50" cy="50" r="50" fill={`url(#${gradId})`} />
            <circle cx="24" cy="30" r="4" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.8" />
            <circle cx="32" cy="21" r="2.6" fill="#FEF08A" stroke="#0F172A" strokeWidth="1.5" />
            <g transform="translate(76,34) rotate(28)">
              <rect
                x="-3"
                y="-14"
                width="6"
                height="24"
                rx="3"
                fill="#1E293B"
                stroke="#0F172A"
                strokeWidth="1.8"
              />
              <polygon points="-3,10 3,10 0,16" fill="#F9D00E" stroke="#0F172A" strokeWidth="1.2" />
              <rect x="-3" y="-4" width="6" height="4" fill="#00ADE3" />
            </g>
            <path
              d="M22 72 Q22 25 56 20 Q53 33 62 39 Q75 45 77 72 Z"
              fill="#FFFFFF"
              stroke="#0F172A"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path d="M33 72 Q36 56 58 56 Q67 56 70 72 Z" fill="#F3E8FF" />
            <circle cx="53" cy="42" r="5.2" fill="#0F172A" />
            <circle cx="54.8" cy="40.2" r="2" fill="#FFFFFF" />
            <ellipse cx="43" cy="48" rx="4.5" ry="2.4" fill="#E10E75" opacity="0.55" />
            <path
              d="M50 53 Q61 61 70 51"
              fill="#E10E75"
              stroke="#0F172A"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <polygon points="56,55 59.5,55 57.8,59" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1" />
            <polygon points="61,55 64.5,55 62.8,59" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1" />
            <path
              d="M10 72 Q23 63 36 72 T62 72 T88 72 L96 80 L96 100 L4 100 L4 80 Z"
              fill="#38BDF8"
              stroke="#0F172A"
              strokeWidth="2.8"
            />
            <path
              d="M18 78 Q30 73 42 78 T66 78 T86 78"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        )}
      </span>
    );
  }
);
