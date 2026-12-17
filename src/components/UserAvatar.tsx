import React, { useEffect, useState } from 'react';
import { AVATAR_PALETTE } from '../config/gameRules';

export type UserAvatarSize = 'xs' | 'sm' | 'md' | 'lg';

export interface UserAvatarUser {
  id?: string;
  name?: string;
  displayName?: string;
  avatarUrl?: string;
  chartColor?: string;
  avatarColor?: string;
  teamColor?: string;
  segmentColor?: string;
  teamId?: string | number;
  initials?: string;
}

export interface UserAvatarProps {
  user?: UserAvatarUser | null;
  size?: UserAvatarSize | number;
  showRing?: boolean;
  ringColor?: string;
  className?: string;
}

const SIZE_PX: Record<UserAvatarSize, number> = {
  xs: 20,
  sm: 24,
  md: 32,
  lg: 44,
};

const TEAM_FALLBACK_COLORS: Record<string, string> = {
  '1': '#00ADE3',
  '2': '#E10E75',
  '3': '#8FC341',
  '4': '#F9D00E',
  team_1: '#00ADE3',
  team_2: '#E10E75',
  team_3: '#8FC341',
  team_4: '#F9D00E',
  main_1: '#00ADE3',
  main_2: '#E10E75',
  main_3: '#8FC341',
};

function hashColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length] || '#00ADE3';
}

function resolveDisplayName(user?: UserAvatarUser | null): string {
  const raw = (user?.displayName || user?.name || '').trim();
  return raw || 'Wacom';
}

function resolveInitial(name: string, fallbackInitials?: string): string {
  const clean = name.trim();
  if (clean.length > 0) {
    // Strip leading emojis / symbols if any, then take the first letter uppercased
    const match = clean.match(/[\p{L}\p{N}]/u);
    if (match && match[0]) {
      return match[0].toUpperCase();
    }
    return clean.charAt(0).toUpperCase();
  }
  return (fallbackInitials?.trim().charAt(0) || 'W').toUpperCase();
}

function resolveAccentColor(user?: UserAvatarUser | null, explicitRingColor?: string): string {
  if (explicitRingColor && explicitRingColor.trim()) return explicitRingColor.trim();
  if (user?.chartColor && user.chartColor.trim()) return user.chartColor.trim();
  if (user?.teamColor && user.teamColor.trim()) return user.teamColor.trim();
  if (user?.segmentColor && user.segmentColor.trim()) return user.segmentColor.trim();
  if (user?.teamId !== undefined && user.teamId !== null) {
    const key = String(user.teamId).trim().toLowerCase();
    if (TEAM_FALLBACK_COLORS[key]) {
      return TEAM_FALLBACK_COLORS[key];
    }
  }
  if (user?.avatarColor && user.avatarColor.trim()) return user.avatarColor.trim();
  return hashColor(user?.id || resolveDisplayName(user));
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.72;
}

/**
 * Standardized circular user avatar component across The Walking Wacom.
 * - Prioritizes user.avatarUrl (Base64 / URL from Firestore)
 * - Automatic gradient + uppercase initial fallback when missing or on image error
 * - Crisp rounded-full object-cover aspect-square shrink-0 with thin accent border / ring
 */
export const UserAvatar: React.FC<UserAvatarProps> = React.memo(
  ({ user, size = 'sm', showRing = false, ringColor, className = '' }) => {
    const px = typeof size === 'number' ? size : SIZE_PX[size] ?? 24;
    const avatarUrl = user?.avatarUrl?.trim() || '';
    const [imgError, setImgError] = useState(false);

    // Reset error state whenever avatarUrl changes (e.g., switching accounts or uploading a new avatar)
    useEffect(() => {
      setImgError(false);
    }, [avatarUrl]);

    const displayName = resolveDisplayName(user);
    const accent = resolveAccentColor(user, ringColor);
    const ringStyle: React.CSSProperties = showRing
      ? {
          boxShadow: `0 0 0 2px ${accent}`,
        }
      : {
          borderColor: `${accent}88`,
        };

    if (avatarUrl && !imgError) {
      return (
        <img
          src={avatarUrl}
          alt={displayName}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          style={{
            width: px,
            height: px,
            ...ringStyle,
          }}
          className={`rounded-full object-cover aspect-square shrink-0 border select-none bg-surface-sub ${className}`}
        />
      );
    }

    const initial = resolveInitial(displayName, user?.initials);
    const fontSize = Math.max(10, Math.round(px * 0.46));
    const textColor = isLightHex(accent) ? '#14161A' : '#FFFFFF';

    return (
      <div
        role="img"
        aria-label={displayName}
        title={displayName}
        style={{
          width: px,
          height: px,
          fontSize,
          lineHeight: 1,
          backgroundImage: `linear-gradient(135deg, ${accent} 0%, ${accent}BB 100%)`,
          color: textColor,
          ...ringStyle,
        }}
        className={`rounded-full aspect-square shrink-0 border flex items-center justify-center font-bold select-none shadow-xs ${className}`}
      >
        {initial}
      </div>
    );
  }
);
