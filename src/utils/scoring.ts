import {
  BAC_NINH_LAT,
  BAC_NINH_LOCATION_NAME,
  BAC_NINH_LON,
  BAC_NINH_TIMEZONE,
  DEFAULT_BASE_FLEX_PCT,
  GOLDEN_HOUR_CUTOFF,
  IMAGE_PIPELINE_LIMITS,
  MAX_BASE_STEPS,
  MAX_WEEKLY_EDITS,
  MIN_BASE_STEPS,
  MONDAY_EDIT_CUTOFF_HOUR,
  PTS_RULES,
  ROOKIE_GRACE_DAYS,
  TEAM_BONUS_THRESHOLD,
  TIER_CONFIGS,
  TIER_ORDER,
} from '../config/gameRules';
import { Member, ScoreBreakdown, WeatherData } from '../types/wacom';

export {
  BAC_NINH_LAT,
  BAC_NINH_LOCATION_NAME,
  BAC_NINH_LON,
  BAC_NINH_TIMEZONE,
  TIER_CONFIGS,
  TIER_ORDER,
};

/**
 * Explicitly release offscreen HTML5 <canvas> GPU backing stores (critical on iOS Safari).
 */
export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Total ISO-8601 weeks in a given year (returns 53 for years like 2026 whose Dec 28 falls in W53, and 52 for 2027).
 */
export function getISOWeeksInYear(year: number): number {
  const dec28 = new Date(Date.UTC(year, 11, 28));
  const dayNum = dec28.getUTCDay() || 7;
  dec28.setUTCDate(dec28.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dec28.getUTCFullYear(), 0, 1));
  const weeks = Math.ceil(((dec28.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return weeks >= 53 ? 53 : 52;
}

/**
 * ISO-8601 week number calculation (W1 - W52/W53 depending on the actual ISO year).
 */
export function getISOWeekInfo(date: Date = new Date()): {
  isoWeek: number;
  isoYear: number;
  label: string;
} {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const isoYear = temp.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const rawWeek = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const maxWeeks = getISOWeeksInYear(isoYear);
  const isoWeek = Math.min(maxWeeks, Math.max(1, rawWeek));
  return {
    isoWeek,
    isoYear,
    label: `W${isoWeek}`,
  };
}

const SHORT_VN_DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

/**
 * Return the 7 calendar dates (Monday..Sunday) belonging to a given ISO week & ISO year.
 */
export function getDatesOfISOWeek(
  isoYear: number,
  isoWeek: number
): Array<{ dateKey: string; shortLabel: string; dayNum: number; dm: string }> {
  // Jan 4 is always in ISO week 1
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7; // 1=Mon .. 7=Sun
  const mondayWeek1Utc = jan4.getTime() - (jan4Day - 1) * 86400000;
  const mondayTargetUtc = mondayWeek1Utc + (isoWeek - 1) * 7 * 86400000;

  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(mondayTargetUtc + i * 86400000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return {
      dateKey: `${y}-${m}-${day}`,
      shortLabel: SHORT_VN_DAYS[i],
      dayNum: d.getUTCDate(),
      dm: `${day}/${m}`,
    };
  });
}

/**
 * Human-readable date span for an ISO week, e.g. "07/12 – 13/12/2026".
 */
export function formatISOWeekDateRange(isoYear: number, isoWeek: number): string {
  const days = getDatesOfISOWeek(isoYear, isoWeek);
  if (days.length < 7) return `W${isoWeek} · ${isoYear}`;
  const first = days[0];
  const last = days[6];
  const endYear = last.dateKey.slice(0, 4);
  return `${first.dm} – ${last.dm}/${endYear}`;
}

/**
 * Subtract 1 calendar day from a YYYY-MM-DD dateKey (handles month/year/leap-year rollovers cleanly).
 */
export function getPreviousDateKey(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return dateKey;
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  utc.setUTCDate(utc.getUTCDate() - 1);
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Format YYYY-MM-DD as DD/MM.
 */
export function formatDateKeyDM(dateKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return dateKey;
  return `${match[3]}/${match[2]}`;
}

/**
 * Return all calendar days (1..28/29/30/31) in a given calendar month (1..12).
 */
export function getDatesOfMonth(
  year: number,
  month: number
): Array<{ dateKey: string; dayNum: number; label: string; dm: string }> {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mStr = String(month).padStart(2, '0');
  return Array.from({ length: daysInMonth }, (_, i) => {
    const dayNum = i + 1;
    const dStr = String(dayNum).padStart(2, '0');
    return {
      dateKey: `${year}-${mStr}-${dStr}`,
      dayNum,
      label: String(dayNum),
      dm: `${dStr}/${mStr}`,
    };
  });
}

/**
 * Group the calendar dates of a month into its overlapping ISO weeks (e.g. W49–W53).
 */
export function getISOWeeksInMonth(
  year: number,
  month: number
): Array<{ isoYear: number; isoWeek: number; label: string; dates: string[] }> {
  const monthDays = getDatesOfMonth(year, month);
  const map = new Map<string, { isoYear: number; isoWeek: number; label: string; dates: string[] }>();

  for (const day of monthDays) {
    const [y, m, d] = day.dateKey.split('-').map(Number);
    const info = getISOWeekInfo(new Date(y, m - 1, d));
    const key = `${info.isoYear}-W${info.isoWeek}`;
    const existing = map.get(key);
    if (existing) {
      existing.dates.push(day.dateKey);
    } else {
      map.set(key, {
        isoYear: info.isoYear,
        isoWeek: info.isoWeek,
        label: `W${info.isoWeek}`,
        dates: [day.dateKey],
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Parse an event datetime string (either ISO with offset or local GMT+7 YYYY-MM-DDTHH:mm) into epoch ms.
 */
export function parseVietnamDateTimeMs(value: string): number {
  if (!value) return 0;
  const trimmed = value.trim();
  // If no explicit timezone suffix (Z or +HH:MM), treat as Asia/Ho_Chi_Minh (+07:00)
  const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed);
  const normalized = hasOffset ? trimmed : `${trimmed}:00+07:00`.replace(/:00:00\+07:00$/, ':00+07:00');
  const parsed = Date.parse(normalized);
  if (!Number.isNaN(parsed)) return parsed;
  const fallback = Date.parse(trimmed);
  return Number.isNaN(fallback) ? 0 : fallback;
}

/**
 * Format live countdown to a GMT+7 datetime string.
 */
export function formatEventCountdown(endTime: string): {
  expired: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  text: string;
} {
  const targetMs = parseVietnamDateTimeMs(endTime);
  const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
  if (diffSec <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0, text: '00:00:00' };
  }
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const text = days > 0 ? `${days}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
  return { expired: false, days, hours, minutes, seconds, text };
}

export interface LocalTimeInfo {
  dateKey: string; // YYYY-MM-DD in Asia/Ho_Chi_Minh
  displayDateDM: string; // DD/MM
  hour: number; // 0-23
  minute: number; // 0-59
  dayOfWeek: number; // 1 = Monday ... 7 = Sunday
  isGoldenHour: boolean; // hour < GOLDEN_HOUR_CUTOFF
  isBeforeCutoff: boolean; // before 23:59:59
  formattedTime: string; // HH:mm
  countdownToMidnight: string; // HH:mm:ss
  isoWeek: number;
  isoYear: number;
  isoWeekLabel: string; // W1..W52
  weekKey: string; // YYYY-WXX
  monthKey: string; // YYYY-MM
}

function getSafeTimezone(timezone?: string): string {
  const candidate = timezone || BAC_NINH_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return BAC_NINH_TIMEZONE;
  }
}

/**
 * Lightweight 1-second midnight countdown helper (HH:mm:ss until 00:00 in TP. Bắc Ninh GMT+7).
 */
export function getBacNinhMidnightCountdown(timezone: string = BAC_NINH_TIMEZONE): string {
  const tz = getSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const hour = parseInt(get('hour'), 10) % 24;
  const minute = parseInt(get('minute'), 10);
  const second = parseInt(get('second'), 10);

  const secondsElapsed = hour * 3600 + minute * 60 + second;
  const secondsLeft = Math.max(0, 86400 - secondsElapsed);
  const hLeft = String(Math.floor(secondsLeft / 3600)).padStart(2, '0');
  const mLeft = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, '0');
  const sLeft = String(secondsLeft % 60).padStart(2, '0');
  return `${hLeft}:${mLeft}:${sLeft}`;
}

/**
 * Single unified source of truth for TP. Bắc Ninh (GMT+7) date, < 20:00 Golden Hour,
 * 23:59 cutoff, Monday detection, ISO week, and 00:00 reset countdown.
 */
export function getLocalBacNinhTimeInfo(timezone: string = BAC_NINH_TIMEZONE): LocalTimeInfo {
  const now = new Date();
  const tz = getSafeTimezone(timezone);

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = parseInt(get('hour'), 10) % 24;
  const minute = parseInt(get('minute'), 10);
  const second = parseInt(get('second'), 10);

  const localUtcDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const dayOfWeek = localUtcDate.getUTCDay() || 7; // 1 = Mon .. 7 = Sun
  const isoInfo = getISOWeekInfo(new Date(Number(year), Number(month) - 1, Number(day)));

  const secondsElapsed = hour * 3600 + minute * 60 + second;
  const secondsLeft = Math.max(0, 86400 - secondsElapsed);
  const hLeft = String(Math.floor(secondsLeft / 3600)).padStart(2, '0');
  const mLeft = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, '0');
  const sLeft = String(secondsLeft % 60).padStart(2, '0');

  return {
    dateKey: `${year}-${month}-${day}`,
    displayDateDM: `${day}/${month}`,
    hour,
    minute,
    dayOfWeek,
    isGoldenHour: hour < GOLDEN_HOUR_CUTOFF,
    isBeforeCutoff: hour < 24,
    formattedTime: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    countdownToMidnight: `${hLeft}:${mLeft}:${sLeft}`,
    isoWeek: isoInfo.isoWeek,
    isoYear: isoInfo.isoYear,
    isoWeekLabel: isoInfo.label,
    weekKey: `${isoInfo.isoYear}-${isoInfo.label}`,
    monthKey: `${year}-${month}`,
  };
}

export const getLocalTimeInfo = getLocalBacNinhTimeInfo;

/**
 * Calculate a member's daily target for the current week (100% decoupled from weather):
 * Mục Tiêu Hôm Nay = Step Base × (1 + %Hệ đầu tuần)
 */
export function calculateTodayTarget(member: Member): number {
  const tierCfg = TIER_CONFIGS[member.currentTier];
  const growthPct = member.tierGrowthPct ?? tierCfg.defaultPct;
  const safeBase = Number.isFinite(member.week1Capacity) ? member.week1Capacity : MIN_BASE_STEPS;
  return Math.max(MIN_BASE_STEPS, Math.round(safeBase * (1 + growthPct / 100)));
}

export const getMemberWeeklyBaseTarget = calculateTodayTarget;

export function getTodayTargetSteps(member: Member, _weather?: WeatherData): number {
  return calculateTodayTarget(member);
}

/**
 * Check if a member passes today's target.
 */
export function isMemberPassedToday(member: Member, _weather?: WeatherData): boolean {
  return member.todaySteps >= calculateTodayTarget(member);
}

/**
 * Compute 1-based day index since joinedAtDate (Day 1 = join date, Day 2 = next day, Day 3 = 3rd day).
 * Returns 99 when joinedAtDate is not set (legacy member).
 */
export function getDaysSinceJoined(joinedAtDate?: string, currentDateKey?: string): number {
  if (!joinedAtDate) return 99;
  const parseDateUtc = (key: string): number | null => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
    if (!match) return null;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  };
  const joinUtc = parseDateUtc(joinedAtDate);
  if (joinUtc === null) return 99;
  const todayKey =
    currentDateKey ||
    new Intl.DateTimeFormat('en-CA', { timeZone: BAC_NINH_TIMEZONE }).format(new Date());
  const todayUtc = parseDateUtc(todayKey);
  if (todayUtc === null) return 99;
  const diffDays = Math.floor((todayUtc - joinUtc) / 86400000);
  return Math.max(1, diffDays + 1);
}

/**
 * 3-Day Rookie Grace Period: Days 1..ROOKIE_GRACE_DAYS are exempt from the -5 PTS 2-day miss penalty.
 */
export function isRookieGracePeriod(joinedAtDate?: string, currentDateKey?: string): boolean {
  if (!joinedAtDate) return false;
  return getDaysSinceJoined(joinedAtDate, currentDateKey) <= ROOKIE_GRACE_DAYS;
}

/**
 * Format YYYY-MM-DD as DD/MM/YYYY for UI display.
 */
export function formatJoinedDateDDMMYYYY(joinedAtDate?: string): string {
  if (!joinedAtDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(joinedAtDate.trim());
  if (!match) return joinedAtDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Freeze Mode Helpers (❄️ Freeze / Medical & Special Leave)
 */
export function isMemberFrozenOnDate(member: Member, dateKey?: string): boolean {
  if (!dateKey || !Array.isArray(member.frozenDates) || member.frozenDates.length === 0) {
    return false;
  }
  return member.frozenDates.includes(dateKey);
}

export function getMonthlyFrozenCount(member: Member, monthKey: string): number {
  if (!Array.isArray(member.frozenDates)) return 0;
  return member.frozenDates.filter((d) => d.startsWith(monthKey)).length;
}

export function expandDateRange(
  startDate: string,
  endDate: string,
  maxDays: number = 31
): string[] {
  const parse = (s: string): number | null => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const sUtc = parse(startDate);
  const eUtc = parse(endDate || startDate);
  if (sUtc === null) return [];
  const endFinal = eUtc !== null && eUtc >= sUtc ? eUtc : sUtc;
  const dates: string[] = [];
  for (let cur = sUtc; cur <= endFinal && dates.length < maxDays; cur += 86400000) {
    const d = new Date(cur);
    const y = d.getUTCFullYear();
    const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
    const da = String(d.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${mo}-${da}`);
  }
  return dates;
}

/**
 * Weekly Step Base ±15% (or Admin customBaseFlexPct) allowed range relative to previous week's actual daily average.
 */
export function validateStepBaseRange(
  member: Member,
  prevWeekAvgOverride?: number
): {
  prevWeekAvg: number;
  flexPct: number;
  minAllowed: number;
  maxAllowed: number;
  isUnlimited: boolean;
} {
  const flexPct =
    typeof member.customBaseFlexPct === 'number' && member.customBaseFlexPct > 0
      ? member.customBaseFlexPct
      : DEFAULT_BASE_FLEX_PCT;
  const isUnlimited = flexPct >= 100;
  const prevWeekAvg = Math.max(
    MIN_BASE_STEPS,
    Math.round(prevWeekAvgOverride || member.prevWeekAvgSteps || member.week1Capacity || MIN_BASE_STEPS)
  );
  if (isUnlimited) {
    return {
      prevWeekAvg,
      flexPct: 100,
      minAllowed: MIN_BASE_STEPS,
      maxAllowed: MAX_BASE_STEPS,
      isUnlimited: true,
    };
  }
  const minAllowed = Math.max(MIN_BASE_STEPS, Math.round(prevWeekAvg * (1 - flexPct / 100)));
  const maxAllowed = Math.max(minAllowed, Math.round(prevWeekAvg * (1 + flexPct / 100)));
  return {
    prevWeekAvg,
    flexPct,
    minAllowed,
    maxAllowed,
    isUnlimited: false,
  };
}

export const getStepBaseFlexRange = validateStepBaseRange;

/**
 * Monday Edit Window (00:00–20:00 GMT+7; locks starting 20:01 Monday through 23:59 Sunday)
 * + Max 2 Edits/Week rule.
 * Rookies in their first 3 days or members explicitly unlocked by Admin Alex can also edit up to 2 times.
 */
export function getWeeklyEditStatus(
  member: Member,
  localTime: Pick<LocalTimeInfo, 'dateKey' | 'dayOfWeek' | 'weekKey' | 'hour' | 'minute'>
): {
  canEdit: boolean;
  usedEdits: number;
  remainingEdits: number;
  reason: 'monday' | 'rookie' | 'admin_unlocked' | 'locked_day' | 'locked_cutoff' | 'locked_limit';
} {
  const usedEdits =
    member.weeklyEditWeekKey === localTime.weekKey ? Math.max(0, member.weeklyEditCount || 0) : 0;
  const adminUnlocked = member.adminUnlockedWeekKey === localTime.weekKey;
  const isMonday = localTime.dayOfWeek === 1;
  // Open 00:00 through 20:00 inclusive; locked at 20:01 Monday through 23:59 Sunday
  const isWithinMondayWindow =
    isMonday &&
    (localTime.hour < MONDAY_EDIT_CUTOFF_HOUR ||
      (localTime.hour === MONDAY_EDIT_CUTOFF_HOUR && localTime.minute === 0));
  const isRookie = isRookieGracePeriod(member.joinedAtDate, localTime.dateKey);

  if (adminUnlocked) {
    const remaining = Math.max(1, MAX_WEEKLY_EDITS - usedEdits);
    return { canEdit: true, usedEdits, remainingEdits: remaining, reason: 'admin_unlocked' };
  }

  if (usedEdits >= MAX_WEEKLY_EDITS) {
    return { canEdit: false, usedEdits, remainingEdits: 0, reason: 'locked_limit' };
  }

  if (isWithinMondayWindow) {
    return {
      canEdit: true,
      usedEdits,
      remainingEdits: Math.max(0, MAX_WEEKLY_EDITS - usedEdits),
      reason: 'monday',
    };
  }

  if (isRookie) {
    return {
      canEdit: true,
      usedEdits,
      remainingEdits: Math.max(0, MAX_WEEKLY_EDITS - usedEdits),
      reason: 'rookie',
    };
  }

  return {
    canEdit: false,
    usedEdits,
    remainingEdits: 0,
    reason: isMonday ? 'locked_cutoff' : 'locked_day',
  };
}

/**
 * Live countdown for the Monday 00:00–20:00 (GMT+7) Step Base & Tier configuration window.
 * - While open (Monday 00:00:00..20:00:59): counts down to lock at 20:01:00 Monday.
 * - While locked (Monday 20:01:00..Sunday 23:59:59): counts down to reopen next Monday 00:00:00.
 */
export function getMondayEditWindowCountdown(
  timezone: string = BAC_NINH_TIMEZONE
): {
  isOpen: boolean;
  countdownText: string;
  targetLabel: string;
} {
  const now = new Date();
  const tz = getSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  const hour = parseInt(get('hour'), 10) % 24;
  const minute = parseInt(get('minute'), 10);
  const second = parseInt(get('second'), 10);

  const localUtcDate = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = localUtcDate.getUTCDay() || 7; // 1=Mon .. 7=Sun
  const secondsToday = hour * 3600 + minute * 60 + second;
  const lockSecondsMonday = MONDAY_EDIT_CUTOFF_HOUR * 3600 + 60; // 20:01:00 exact lock moment

  if (dayOfWeek === 1 && secondsToday < lockSecondsMonday) {
    const left = Math.max(0, lockSecondsMonday - secondsToday);
    const h = String(Math.floor(left / 3600)).padStart(2, '0');
    const m = String(Math.floor((left % 3600) / 60)).padStart(2, '0');
    const s = String(left % 60).padStart(2, '0');
    return {
      isOpen: true,
      countdownText: `${h}:${m}:${s}`,
      targetLabel: '20:00 Thứ Hai',
    };
  }

  // Locked: compute seconds remaining until next Monday 00:00:00
  const daysUntilNextMon = dayOfWeek === 1 ? 7 : 8 - dayOfWeek;
  const totalSecLeft = Math.max(0, daysUntilNextMon * 86400 - secondsToday);
  const d = Math.floor(totalSecLeft / 86400);
  const rem = totalSecLeft % 86400;
  const h = String(Math.floor(rem / 3600)).padStart(2, '0');
  const m = String(Math.floor((rem % 3600) / 60)).padStart(2, '0');
  const s = String(rem % 60).padStart(2, '0');
  return {
    isOpen: false,
    countdownText: d > 0 ? `${d} ngày ${h}:${m}:${s}` : `${h}:${m}:${s}`,
    targetLabel: '00:00 Thứ Hai tuần sau',
  };
}

/**
 * Pure Gamification Daily PTS Breakdown calculation.
 */
export function calculateDailyPts(
  member: Member,
  weather: WeatherData,
  teamPassRate: number,
  stepsOverride?: number,
  submittedHourOverride?: number,
  newlyUnlockedBadgesCount: number = 0,
  currentDateKey?: string
): ScoreBreakdown {
  const target = calculateTodayTarget(member);
  const rawSteps = stepsOverride !== undefined ? stepsOverride : member.todaySteps;
  const steps = Number.isFinite(rawSteps) && rawSteps > 0 ? Math.round(rawSteps) : 0;
  const ratio = target > 0 ? steps / target : 0;
  const percent = Math.round(ratio * 100);
  const passed = steps >= target;

  const basePassPts = passed ? PTS_RULES.basePass : 0;
  const tierBonusPts = passed ? TIER_CONFIGS[member.currentTier].passBonus : 0;

  // Breakthrough: +2 PTS for each +20% above 100% (120% -> +2, 140% -> +4, 160%+ -> +6 max)
  const excessRatio = Math.max(0, ratio - 1);
  const breakthroughSteps = Math.floor(excessRatio / PTS_RULES.breakthroughStepRatio + 1e-9);
  const breakthroughPts = passed
    ? Math.min(PTS_RULES.breakthroughMaxPts, breakthroughSteps * PTS_RULES.breakthroughPtsPerStep)
    : 0;

  // Golden Hour: submitted before 20:00 GMT+7 and PASS -> +2 PTS
  const hour =
    submittedHourOverride !== undefined
      ? submittedHourOverride
      : member.todaySubmittedHour ?? 18;
  const goldenHourPts = passed && hour < GOLDEN_HOUR_CUTOFF ? PTS_RULES.goldenHour : 0;

  // Team Bonus: +3 PTS/person if >= 80% non-frozen team PASS today
  const teamBonusPts = teamPassRate >= TEAM_BONUS_THRESHOLD ? PTS_RULES.teamBonus : 0;

  // Weekly 7/7 streak PASS: +20 PTS
  const effectiveWeekPassDays = passed
    ? Math.min(7, member.todaySteps >= target ? member.weekPassDays : member.weekPassDays + 1)
    : member.weekPassDays;
  const weeklyStreakPts = passed && effectiveWeekPassDays >= 7 ? PTS_RULES.weeklyStreak7 : 0;

  // Newly unlocked badges: +15 PTS each
  const badgeBonusPts = Math.max(0, newlyUnlockedBadgesCount) * PTS_RULES.badgeUnlock;

  // 2-day consecutive miss penalty: -5 PTS
  // Waived if Season 2 Shield is active, member is Frozen today, logged steps today, or during 3-Day Rookie Grace Period
  const rookieGrace = isRookieGracePeriod(member.joinedAtDate, currentDateKey);
  const frozenToday = isMemberFrozenOnDate(
    member,
    currentDateKey ||
      new Intl.DateTimeFormat('en-CA', {
        timeZone: weather.timezone || BAC_NINH_TIMEZONE,
      }).format(new Date())
  );
  const penaltyPts =
    steps === 0 &&
    member.consecutiveMissedDays >= PTS_RULES.consecutiveMissThreshold &&
    !member.shieldActiveToday &&
    !rookieGrace &&
    !frozenToday
      ? PTS_RULES.consecutiveMissPenalty
      : 0;

  const totalTodayPts =
    basePassPts +
    tierBonusPts +
    breakthroughPts +
    goldenHourPts +
    teamBonusPts +
    weeklyStreakPts +
    badgeBonusPts +
    penaltyPts;

  return {
    passed,
    ratio,
    percent,
    basePassPts,
    tierBonusPts,
    breakthroughPts,
    goldenHourPts,
    teamBonusPts,
    weeklyStreakPts,
    badgeBonusPts,
    penaltyPts,
    isRookieGrace: rookieGrace,
    isFrozenToday: frozenToday,
    totalTodayPts,
  };
}

export const calculateMemberTodayBreakdown = calculateDailyPts;

/**
 * Total cumulative points for leaderboard (career base + today's live PTS).
 */
export function getMemberTotalPts(
  member: Member,
  weather: WeatherData,
  teamPassRate: number,
  currentDateKey?: string
): number {
  const todayBreakdown = calculateDailyPts(
    member,
    weather,
    teamPassRate,
    undefined,
    undefined,
    0,
    currentDateKey
  );
  return Math.max(0, member.baseCareerPts + todayBreakdown.totalTodayPts);
}

/**
 * Evaluate which badges a member has earned after an action.
 */
export function evaluateEarnedBadgeIds(
  member: Member,
  weather: WeatherData,
  teamPassRate: number,
  hasPostedMoment: boolean
): string[] {
  const unlocked = new Set(member.unlockedBadgeIds);
  const target = calculateTodayTarget(member);
  const ratio = target > 0 ? member.todaySteps / target : 0;
  const passed = member.todaySteps >= target;

  if (passed) {
    unlocked.add('first_step');
    if ((member.todaySubmittedHour ?? 18) < GOLDEN_HOUR_CUTOFF) unlocked.add('golden_walker');
    if (weather.isRain) unlocked.add('rain_dancer');
    if (weather.isExtremeHeat) unlocked.add('sun_shield');
    if (ratio >= 1.6) unlocked.add('overdrive_160');
    if (member.currentTier === 'warrior') unlocked.add('warrior_soul');
  }
  if (member.weekPassDays >= 7 || member.streakDays >= 7) unlocked.add('streak_7');
  if (teamPassRate >= TEAM_BONUS_THRESHOLD && passed) unlocked.add('squad_pillar');
  if (member.todaySteps >= 10000) unlocked.add('ten_k_club');
  if (hasPostedMoment) unlocked.add('trail_artist');
  if (getMemberTotalPts(member, weather, teamPassRate) >= 400) unlocked.add('wacom_legend');

  return Array.from(unlocked);
}

/**
 * Build weather data object for TP. Bắc Ninh (informational reference only — never alters step targets).
 */
export function buildWeatherData(params: {
  temperature: number;
  weatherCode: number;
  precipitation: number;
  windSpeed: number;
  timezone?: string;
  locationName?: string;
}): WeatherData {
  const isRain = params.weatherCode >= 51 || params.precipitation > 0.1;
  const isExtremeHeat = params.temperature > 35;
  return {
    temperature: params.temperature,
    weatherCode: params.weatherCode,
    precipitation: params.precipitation,
    windSpeed: params.windSpeed,
    timezone: BAC_NINH_TIMEZONE,
    locationName: BAC_NINH_LOCATION_NAME,
    isRain,
    isExtremeHeat,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Fetch live weather from Open-Meteo API fixed to TP. Bắc Ninh (21.1861° N, 106.0763° E, GMT+7).
 */
export async function fetchBacNinhWeather(): Promise<WeatherData> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${BAC_NINH_LAT}&longitude=${BAC_NINH_LON}&current=temperature_2m,weather_code,precipitation,wind_speed_10m&timezone=${encodeURIComponent(
      BAC_NINH_TIMEZONE
    )}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Open-Meteo HTTP error');
    const data = await res.json();
    const current = data.current || {};

    return buildWeatherData({
      temperature: Number(current.temperature_2m ?? 26.5),
      weatherCode: Number(current.weather_code ?? 1),
      precipitation: Number(current.precipitation ?? 0),
      windSpeed: Number(current.wind_speed_10m ?? 7.5),
    });
  } catch {
    return buildWeatherData({
      temperature: 26.5,
      weatherCode: 1,
      precipitation: 0,
      windSpeed: 7.5,
    });
  }
}

/**
 * Tier 1 Image Compression (Avatar): 240x240px square cover crop, JPEG (~14KB - 22KB).
 * Releases offscreen canvas immediately after export.
 */
export function compressAvatarFile(
  file: File
): Promise<{ dataUrl: string; sizeKB: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read avatar'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid avatar image'));
      img.onload = () => {
        const size = IMAGE_PIPELINE_LIMITS.avatarMaxSizePx;
        const canvas = document.createElement('canvas');
        try {
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas unavailable'));
            return;
          }
          const side = Math.min(img.width, img.height);
          const sx = Math.floor((img.width - side) / 2);
          const sy = Math.floor((img.height - side) / 2);
          ctx.fillStyle = '#0F1115';
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

          let quality: number = IMAGE_PIPELINE_LIMITS.avatarInitialQuality;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          let sizeKB = Math.round((dataUrl.length * 3) / 4 / 1024);
          while (
            sizeKB > IMAGE_PIPELINE_LIMITS.avatarMaxKB &&
            quality > IMAGE_PIPELINE_LIMITS.avatarMinQuality
          ) {
            quality = Number((quality - 0.06).toFixed(2));
            dataUrl = canvas.toDataURL('image/jpeg', quality);
            sizeKB = Math.round((dataUrl.length * 3) / 4 / 1024);
          }
          resolve({ dataUrl, sizeKB, width: size, height: size });
        } finally {
          releaseCanvas(canvas);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Tier 2 Image Compression (Proof & Moment photos for Cloud Firestore): maxWidth 600px, JPEG 0.62 (~45KB - 65KB).
 */
export function compressProofOrMomentFile(
  file: File
): Promise<{ dataUrl: string; sizeKB: number; width: number; height: number }> {
  return compressImageFile(
    file,
    IMAGE_PIPELINE_LIMITS.firestoreProofMaxWidthPx,
    IMAGE_PIPELINE_LIMITS.firestoreProofTargetKB,
    IMAGE_PIPELINE_LIMITS.firestoreProofInitialQuality
  );
}

/**
 * Step 1 (AI Vision OCR input): Resize via <canvas> to maxDimension = 768px,
 * image/jpeg quality 0.78 (~75KB - 100KB) for ultra-fast 4G/5G & Zalo WebView uploads
 * while keeping watch-face digits & footprint icons razor-sharp.
 */
export function compressForAiVision(
  file: File
): Promise<{ dataUrl: string; sizeKB: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxDimension = IMAGE_PIPELINE_LIMITS.aiVisionMaxWidthPx;
        const longestSide = Math.max(img.width, img.height);
        const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        try {
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas unavailable'));
            return;
          }

          ctx.fillStyle = '#0F1115';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);

          let quality: number = IMAGE_PIPELINE_LIMITS.aiVisionInitialQuality;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          let sizeKB = Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));

          while (
            sizeKB > IMAGE_PIPELINE_LIMITS.aiVisionMaxKB &&
            quality > IMAGE_PIPELINE_LIMITS.aiVisionMinQuality
          ) {
            quality = Math.max(
              IMAGE_PIPELINE_LIMITS.aiVisionMinQuality,
              Number((quality - 0.04).toFixed(2))
            );
            dataUrl = canvas.toDataURL('image/jpeg', quality);
            sizeKB = Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
          }

          resolve({ dataUrl, sizeKB, width: targetW, height: targetH });
        } finally {
          releaseCanvas(canvas);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * General HTML5 <canvas> compressor safe for 4G & Cloud Firestore (<1MB doc limit).
 * Releases offscreen canvas immediately after export.
 */
export function compressImageFile(
  file: File,
  maxWidth: number = IMAGE_PIPELINE_LIMITS.firestoreProofMaxWidthPx,
  targetKB: number = IMAGE_PIPELINE_LIMITS.firestoreProofTargetKB,
  initialQuality: number = IMAGE_PIPELINE_LIMITS.firestoreProofInitialQuality
): Promise<{ dataUrl: string; sizeKB: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        try {
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas unavailable'));
            return;
          }

          ctx.fillStyle = '#0F1115';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);

          let quality = initialQuality;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          let sizeKB = Math.round((dataUrl.length * 3) / 4 / 1024);

          while (
            sizeKB > targetKB &&
            quality > IMAGE_PIPELINE_LIMITS.firestoreProofMinQuality
          ) {
            quality = Math.max(
              IMAGE_PIPELINE_LIMITS.firestoreProofMinQuality,
              Number((quality - 0.06).toFixed(2))
            );
            dataUrl = canvas.toDataURL('image/jpeg', quality);
            sizeKB = Math.round((dataUrl.length * 3) / 4 / 1024);
          }

          resolve({ dataUrl, sizeKB, width: targetW, height: targetH });
        } finally {
          releaseCanvas(canvas);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Center-crop a smartwatch proof image (e.g. 65% centered dial area) and export as JPEG
 * so Gemini Vision OCR can read small digits next to footprint icons on colorful watch faces.
 */
export function cropCenterWatchFace(
  imageDataUrl: string,
  cropRatio = 0.65
): Promise<{ dataUrl: string; sizeKB: number; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(null);
    img.onload = () => {
      const ratio = Math.min(0.95, Math.max(0.35, cropRatio));
      const cropW = Math.max(1, Math.round(img.width * ratio));
      const cropH = Math.max(1, Math.round(img.height * ratio));
      const sx = Math.max(0, Math.floor((img.width - cropW) / 2));
      const sy = Math.max(0, Math.floor((img.height - cropH) / 2));

      const targetW = Math.min(1024, Math.max(cropW, 640));
      const scale = targetW / cropW;
      const targetH = Math.max(1, Math.round(cropH * scale));

      const canvas = document.createElement('canvas');
      try {
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#0F1115';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, targetW, targetH);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        const sizeKB = Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
        resolve({ dataUrl, sizeKB, width: targetW, height: targetH });
      } catch {
        resolve(null);
      } finally {
        releaseCanvas(canvas);
      }
    };
    img.src = imageDataUrl;
  });
}

