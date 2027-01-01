export type Language = 'VN' | 'EN' | 'ZH' | 'JA';

export type TierId = 'chill' | 'wellness' | 'standard' | 'warrior';

export type SquadId = 'cyan' | 'magenta' | 'green';

export type TabId = 'today' | 'progress' | 'battle' | 'feed' | 'moments';

export type OcrDateStatus = 'MATCH' | 'MISMATCH' | 'UNREADABLE';

export type OcrDeviceType = 'watch_photo' | 'app_screenshot';

export type OcrDateLabel = 'TODAY' | 'YESTERDAY' | 'SPECIFIC_DATE' | 'RANGE' | 'UNKNOWN';

export type OcrDateMismatchReason = 'OLD_DATE' | 'FUTURE_DATE' | 'RANGE' | 'OTHER';

export interface OcrVerificationResult {
  deviceType?: OcrDeviceType;
  steps: number | null;
  detectedDateText: string;
  dateStatus: OcrDateStatus;
  dateLabel?: OcrDateLabel;
  specificDate?: string | null; // Normalized YYYY-MM-DD when SPECIFIC_DATE
  dateDiffDays?: number | null; // day(todayDate) - day(specificDate)
  mismatchReason?: OcrDateMismatchReason;
  screenshotTime?: string | null; // 24h "HH:mm" from phone Status Bar, or null
  inferredYesterdayFromClock?: boolean;
  targetLogDate?: string; // YYYY-MM-DD (todayDate or yesterdayDate when MATCH)
  matchedDay?: 'today' | 'yesterday';
  confidence: number;
  source: 'gemini' | 'tesseract';
  aiUnavailable?: boolean;
  errorMessage?: string;
  fallbackNotice?: string;
}

export interface FreezeRequest {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  dates: string[]; // YYYY-MM-DD[]
  reason: string;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface TierConfig {
  id: TierId;
  minPct: number;
  maxPct: number;
  defaultPct: number;
  passBonus: number;
  accentColor: string;
}

export interface WeatherData {
  temperature: number;
  weatherCode: number;
  precipitation: number;
  windSpeed: number;
  timezone: string;
  locationName: string;
  isRain: boolean;
  isExtremeHeat: boolean;
  updatedAt: string;
}

export interface ScoreBreakdown {
  passed: boolean;
  ratio: number;
  percent: number;
  basePassPts: number; // +10
  tierBonusPts: number; // +1/+2/+3/+4
  breakthroughPts: number; // +2 per +20% above 100%, max +6
  goldenHourPts: number; // +2 if submitted < 20:00 and PASS
  teamBonusPts: number; // +3 if >=80% team PASS today
  weeklyStreakPts: number; // +20 if 7/7 PASS in current week
  badgeBonusPts: number; // +15 per newly unlocked badge
  penaltyPts: number; // -5 if 2 consecutive missed days (unless shielded, frozen, or in 3-day rookie grace)
  isRookieGrace?: boolean;
  isFrozenToday?: boolean;
  totalTodayPts: number;
}

export interface DailySubmission {
  dateKey: string; // YYYY-MM-DD in local timezone
  isoWeek: number;
  steps: number;
  targetSteps: number;
  submittedAt: string; // ISO string
  submittedHour: number; // 0-23 local hour
  isGoldenHour: boolean;
  proofImage?: string;
  proofSizeKB?: number;
  passed: boolean;
  pointsEarned: number;
  breakdown: ScoreBreakdown;
}

export interface WeeklyHistoryEntry {
  isoWeek: number; // 1-52
  year: number;
  steps: number;
  target: number;
  pts: number;
  passDays: number; // 0-7
}

export interface MonthlyHistoryEntry {
  month: number; // 1-12
  year: number;
  steps: number;
  target: number;
  pts: number;
}

export type AccessRole = 'member' | 'co_admin' | 'admin';

export interface Member {
  id: string;
  name: string;
  role: string;
  accessRole?: AccessRole;
  avatarUrl?: string; // compressed 240x240 JPEG (~18KB) or empty for SVG monogram
  avatarColor: string;
  chartColor?: string; // 1 of 5 official Wacom logo colors (#00ADE3, #E10E75, #8FC341, #F9D00E, #7F479B)
  initials: string;
  squad: SquadId;
  week1Capacity: number; // Step Base (min 1000)
  currentTier: TierId;
  tierGrowthPct: number; // chosen % within tier range
  weeklyTierMap: Record<number, TierId>; // W1-W52 tier selections
  todaySteps: number;
  todaySubmittedAt?: string;
  todaySubmittedHour?: number;
  todayProofImage?: string;
  todayProofSizeKB?: number;
  todayIsDateVerified?: boolean;
  todayOcrDateStatus?: OcrDateStatus;
  todayOcrDateText?: string;
  todayIsManualEdited?: boolean;
  streakDays: number;
  maxStreak?: number;
  monthlyPts?: number;
  weekPassDays: number; // 0..7 in current ISO week
  consecutiveMissedDays: number; // >=2 -> -5 PTS penalty
  shieldActiveToday: boolean; // Season 2 Khiên Cứu Bồ
  shieldsRemaining: number;
  baseCareerPts: number; // accumulated career PTS prior to today
  bestSingleDayPct: number; // for Comeback award
  momentsLikesReceived: number; // for Inspirational award
  unlockedBadgeIds: string[];
  weeklyHistory: WeeklyHistoryEntry[];
  monthlyHistory: MonthlyHistoryEntry[];
  joinedAtDate?: string; // YYYY-MM-DD in device GPS timezone
  joinedAtTimestamp?: string; // ISO string from Firestore joinedAt Timestamp
  isAdmin?: boolean;
  // Multi-device Auth & 1-Device-1-Acc fields
  googleUid?: string;
  googleEmail?: string;
  pinHash?: string;
  createdByDeviceId?: string;
  // Freeze Mode & Admin Special Limits
  frozenDates?: string[]; // YYYY-MM-DD[]
  customFreezeQuota?: number; // default 3 days/month
  pendingFreezeRequests?: FreezeRequest[];
  // Step Base ±15% Anchor & Monday 2-Edit Window
  customBaseFlexPct?: number; // default 15 (±15%), 100 = unlimited
  prevWeekAvgSteps?: number;
  weeklyEditWeekKey?: string; // YYYY-WXX
  weeklyEditCount?: number; // 0..2
  adminUnlockedWeekKey?: string; // allows extra edit if Admin Alex unlocked this week
  // Team Battle seeded roster metadata
  teamId?: number;
  seedRank?: 'A' | 'B' | 'C' | 'D' | 'E';
  gender?: 'M' | 'F';
  maritalStatus?: 'single' | 'married';
  teamMultiplier?: number;
  isSeededEventAccount?: boolean;
}

export interface WacomBadgeDef {
  id: string;
  iconType:
    | 'cone_spark'
    | 'sunrise_pen'
    | 'rain_walker'
    | 'heat_shield'
    | 'streak_7'
    | 'breakthrough_160'
    | 'squad_cyan'
    | 'squad_magenta'
    | 'squad_green'
    | 'buddy_shield'
    | 'photo_story'
    | 'year_legend';
  accent: string;
  ptsReward: number; // 15 PTS
}

export interface MomentPost {
  id: string;
  memberId: string;
  imageUrl: string;
  imageSizeKB?: number;
  caption: string;
  location: string;
  stepsTag: number;
  createdAt: string;
  likedByIds: string[];
}

export type ReactionEmojiKey = 'laugh' | 'fire' | 'clap';

export type BanterScenario = 'top_battle' | 'pass_nudge' | 'rank_chase' | 'golden_hour';

export type ChartSnapshotSlot = '0900' | '2100' | '2200' | '2359';

export interface ChartSnapshotBar {
  memberId: string;
  name: string;
  avatarUrl?: string;
  chartColor: string;
  steps: number;
  rawSteps?: number;
  multiplier?: number;
  targetSteps: number;
  pct: number;
  passed: boolean;
  frozen: boolean;
  pts: number;
}

export interface OfficialRecapTeamRow {
  teamId: string;
  teamName: string;
  color: string;
  rank: number;
  mainPoints: number;
  bottomUpPoints: number;
  totalPoints: number;
  effectiveSteps: number;
  activeCount: number;
  memberCount: number;
}

export interface ActivityEvent {
  id: string;
  type:
    | 'step_submit'
    | 'badge_unlock'
    | 'moment_post'
    | 'shield_save'
    | 'member_join'
    | 'freeze_active'
    | 'cross_banter'
    | 'daily_chart_snapshot';
  memberId: string;
  targetMemberId?: string;
  timestamp: string;
  steps?: number;
  percent?: number;
  pts?: number;
  badgeId?: string;
  imageUrl?: string;
  message?: string;
  banterTexts?: Record<Language, string>;
  banterScenario?: BanterScenario;
  reactions?: Partial<Record<ReactionEmojiKey, string[]>>;
  snapshotSlot?: ChartSnapshotSlot;
  snapshotDate?: string; // YYYY-MM-DD
  snapshotBars?: ChartSnapshotBar[];
  officialRecapKind?: 'public' | 'team';
  recapTeamId?: string;
  recapTeamName?: string;
  recapTeamColor?: string;
  recapHasBottomUp?: boolean;
  recapTeamRows?: OfficialRecapTeamRow[];
  missingMemberNames?: string[];
  passedCount?: number;
  totalCount?: number;
  teamBonusUnlocked?: boolean;
  isDateVerified?: boolean;
  ocrDateStatus?: OcrDateStatus;
  ocrDateText?: string;
  isManualEdited?: boolean;
}

export type SpecialEventScoringMode = 'avg_pts' | 'total_pts' | 'total_steps' | 'avg_pass_pct';

export type SpecialEventStatus = 'draft' | 'active' | 'paused' | 'ended';

export interface SpecialEventTeam {
  id: string;
  name: string;
  color: string;
  memberIds: string[];
}

export interface SpecialEvent {
  id: string;
  name: string;
  description: string;
  startTime: string; // ISO string or YYYY-MM-DDTHH:mm (GMT+7 interpreted)
  endTime: string;
  status: SpecialEventStatus;
  numTeams: number; // 2..8
  maxMembersPerTeam: number;
  scoringMode: SpecialEventScoringMode;
  ptsMultiplier: 1 | 1.5 | 2;
  championBonusPts: number; // e.g., 30 or 50 PTS
  championAwarded?: boolean;
  championTeamId?: string;
  championTeamName?: string;
  teams: SpecialEventTeam[];
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ThemeMode = 'dark' | 'light';

export interface SharePayload {
  title: string;
  summary: string;
  highlight?: string;
  url?: string;
  imageDataUrl?: string;
  pngBlob?: Blob;
  copiedToClipboard?: boolean;
  canvas?: HTMLCanvasElement;
  fileName?: string;
  member?: Member;
  theme?: ThemeMode;
}

export interface AppState {
  language: Language;
  activeTab: TabId;
  activeMemberId: string;
  members: Member[];
  moments: MomentPost[];
  activities: ActivityEvent[];
  rsvpMeetupIds: string[];
  lastResetDateKey: string;
}
