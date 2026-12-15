import { SeasonId, SquadId, TierConfig, TierId } from '../types/wacom';

/**
 * Fixed Production Web Release Version
 */
export const APP_VERSION = '1.00';
export const APP_VERSION_LABEL = `Web v${APP_VERSION}`;

/**
 * Fixed Geographic & Timezone Configuration — TP. Bắc Ninh (GMT+7)
 * Used strictly for clock sync (00:00 reset, < 20:00 Golden Hour, 23:59 cutoff)
 * and reference weather / local weekend meetup suggestions.
 */
export const BAC_NINH_COORDS = {
  lat: 21.1861,
  lon: 106.0763,
} as const;

export const BAC_NINH_LAT = BAC_NINH_COORDS.lat;
export const BAC_NINH_LON = BAC_NINH_COORDS.lon;
export const BAC_NINH_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const BAC_NINH_LOCATION_NAME = 'TP. Bắc Ninh';

/**
 * Core Step & Governance Rules
 */
export const MIN_BASE_STEPS = 1000;
export const MAX_BASE_STEPS = 50000;
export const MAX_DAILY_STEPS = 200000;

export const ROOKIE_GRACE_DAYS = 3;
export const GOLDEN_HOUR_CUTOFF = 20; // < 20:00 GMT+7 earns +2 PTS when PASS
export const DEFAULT_FREEZE_QUOTA = 3; // days / month auto-approved
export const DEFAULT_BASE_FLEX_PCT = 15; // ±15% vs previous week's daily average
export const MAX_WEEKLY_EDITS = 2; // Monday edit window limit (00:00 - 20:00 GMT+7)
export const MONDAY_EDIT_CUTOFF_HOUR = 20; // Locks at 20:01 Monday GMT+7 until 23:59 Sunday
export const TEAM_BONUS_THRESHOLD = 0.8; // >= 80% non-frozen team PASS -> +3 PTS

/**
 * Gamification Points Breakdown Rules
 */
export const PTS_RULES = {
  basePass: 10,
  breakthroughStepRatio: 0.2, // every +20% above 100%
  breakthroughPtsPerStep: 2,
  breakthroughMaxPts: 6, // capped at 160%+
  goldenHour: 2,
  teamBonus: 3,
  weeklyStreak7: 20,
  badgeUnlock: 15,
  consecutiveMissPenalty: -5,
  consecutiveMissThreshold: 2,
} as const;

/**
 * Anti-Cheat Mathematical Anomaly Guardrails
 */
export const ANOMALY_STEPS_THRESHOLD = 35000;
export const ANOMALY_PCT_THRESHOLD = 400;

/**
 * 2-Tier Image Processing Limits (AI Vision OCR vs Cloud Firestore Storage)
 */
export const IMAGE_PIPELINE_LIMITS = {
  avatarMaxSizePx: 240,
  avatarInitialQuality: 0.7,
  avatarMinQuality: 0.45,
  avatarMaxKB: 26,
  aiVisionMaxWidthPx: 1280,
  aiVisionInitialQuality: 0.82,
  aiVisionMinQuality: 0.62,
  aiVisionMaxKB: 350,
  firestoreProofMaxWidthPx: 600,
  firestoreProofInitialQuality: 0.62,
  firestoreProofMinQuality: 0.34,
  firestoreProofTargetKB: 65,
} as const;

/**
 * Weekly Competitive Modes (4 Tiers)
 */
export const WEEKLY_MODES: Record<TierId, TierConfig> = {
  chill: {
    id: 'chill',
    minPct: 0,
    maxPct: 2,
    defaultPct: 1,
    passBonus: 1,
    accentColor: '#8FC341',
  },
  wellness: {
    id: 'wellness',
    minPct: 3,
    maxPct: 4,
    defaultPct: 3.5,
    passBonus: 2,
    accentColor: '#00ADE3',
  },
  standard: {
    id: 'standard',
    minPct: 5,
    maxPct: 6,
    defaultPct: 5.5,
    passBonus: 3,
    accentColor: '#F9D00E',
  },
  warrior: {
    id: 'warrior',
    minPct: 7,
    maxPct: 10,
    defaultPct: 8.5,
    passBonus: 4,
    accentColor: '#E10E75',
  },
};

export const TIER_CONFIGS = WEEKLY_MODES;
export const TIER_ORDER: TierId[] = ['chill', 'wellness', 'standard', 'warrior'];

/**
 * 3-Season Roadmap Metadata
 */
export const SEASON_ROADMAP: ReadonlyArray<{
  id: SeasonId;
  shortCode: string;
  accent: string;
}> = [
  { id: 'season0', shortCode: 'S0', accent: '#00ADE3' },
  { id: 'season1', shortCode: 'S1', accent: '#E10E75' },
  { id: 'season2', shortCode: 'S2', accent: '#8FC341' },
];

/**
 * Shared Brand Colors for Squads & Avatars
 */
export const SQUAD_COLORS: Record<SquadId, string> = {
  cyan: '#00ADE3',
  magenta: '#E10E75',
  green: '#8FC341',
};

export const AVATAR_PALETTE = ['#00ADE3', '#E10E75', '#8FC341', '#F9D00E'] as const;

/**
 * 5 Official Wacom Logo Colors for Personal Progress & Team Charts
 */
export const WACOM_CHART_COLORS = [
  { hex: '#00ADE3', id: 'cyan', label: 'Wacom Cyan' },
  { hex: '#E10E75', id: 'magenta', label: 'Wacom Magenta' },
  { hex: '#8FC341', id: 'green', label: 'Wacom Green' },
  { hex: '#F9D00E', id: 'yellow', label: 'Wacom Yellow' },
  { hex: '#7F479B', id: 'purple', label: 'Wacom Purple' },
] as const;

export const VALID_WACOM_CHART_HEXES = new Set<string>(
  WACOM_CHART_COLORS.map((c) => c.hex.toUpperCase())
);

/**
 * Extended 8-color palette for Special Event Teams (starts with the 5 official Wacom logo colors)
 */
export const EVENT_TEAM_COLORS = [
  '#00ADE3', // Wacom Cyan
  '#E10E75', // Wacom Magenta
  '#8FC341', // Wacom Green
  '#F9D00E', // Wacom Yellow
  '#7F479B', // Wacom Purple
  '#F97316', // Sunset Orange
  '#14B8A6', // Emerald Teal
  '#3B82F6', // Royal Blue
] as const;

/**
 * Resolve a member's chosen bar chart color (defaults to their squad Wacom brand color).
 */
export function getMemberChartColor(member: { chartColor?: string; squad?: SquadId }): string {
  const candidate = (member.chartColor || '').trim().toUpperCase();
  if (candidate && VALID_WACOM_CHART_HEXES.has(candidate)) {
    return candidate;
  }
  if (member.squad && SQUAD_COLORS[member.squad]) {
    return SQUAD_COLORS[member.squad];
  }
  return WACOM_CHART_COLORS[0].hex;
}

