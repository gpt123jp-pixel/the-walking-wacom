export type TeamBattleControlMode = 'auto' | 'test_live' | 'web_1_00';

export type TeamBattleLifecycle = 'coming_soon' | 'live' | 'web_1_00';

export type TeamBattleStage = 'demo' | 'main';

export type TeamBattleMultiplier = 1 | 1.3 | 1.6;

export type TeamBattleFogOverride = 'auto' | 'force_open' | 'force_fog';

export type BattleSeedRank = 'A' | 'B' | 'C' | 'D' | 'E';

export interface OfficialMainDrawEntry {
  canonicalName: string;
  teamId: 'main_1' | 'main_2' | 'main_3';
  teamNum: 1 | 2 | 3;
  seedRank: BattleSeedRank;
  gender: 'M' | 'F';
  maritalStatus: 'single' | 'married';
  teamMultiplier: TeamBattleMultiplier;
}

export interface TeamBattleTeamConfig {
  id: string;
  name: string;
  color: string;
  /** Optional team motto / slogan editable by Admin in real time */
  slogan?: string;
  /** Canonical display names mapped onto real Firestore members (fallback if memberIds not yet bound) */
  memberNames: string[];
  /** Bound Firestore user IDs (populated automatically & editable by Admin) */
  memberIds: string[];
}

export interface TeamBattleStateConfig {
  mode: TeamBattleControlMode;
  activeStage: TeamBattleStage;
  demoStartDate: string; // '2026-12-17'
  demoEndDate: string; // '2026-12-26'
  mainStartDate: string; // '2026-12-28'
  mainEndDate: string; // '2027-01-20'
  demoTeams: TeamBattleTeamConfig[];
  mainTeams: TeamBattleTeamConfig[];
  /** MemberId -> 1 | 1.3 | 1.6 multiplier override */
  multipliersByMemberId: Record<string, TeamBattleMultiplier>;
  /** Unlock day indices (1-based) for Fog of War public reveal */
  customUnlockDayNumbers: {
    demo: number[];
    main: number[];
  };
  manualFogOverride: TeamBattleFogOverride;
  /** Optional Admin override for the Official Prize Poster image (defaults to /assets/aistudio/image_2c0b4799.png) */
  prizePosterUrl?: string;
  lastMondayBaseSyncWeekKey?: string;
  lastReturnToWeb100SyncAt?: string;
  updatedAt?: string;
}

export interface BattleMemberScore {
  memberId: string;
  name: string;
  avatarUrl?: string;
  avatarColor: string;
  initials: string;
  teamId: string;
  teamName: string;
  teamColor: string;
  rawSteps: number;
  cappedSteps: number;
  multiplier: TeamBattleMultiplier;
  effectiveSteps: number;
  contributionPct: number;
  segmentColor: string;
  isFemale?: boolean;
}

/**
 * Sanitized member representation where sensitive step numbers are strictly `null`
 * when masked under Fog of War (so opponent metrics never leak to client components).
 */
export interface BattleMaskedMemberScore {
  memberId: string;
  name: string;
  avatarUrl?: string;
  avatarColor: string;
  initials: string;
  teamId: string;
  teamName: string;
  teamColor: string;
  multiplier: TeamBattleMultiplier;
  segmentColor: string;
  rawSteps: number | null;
  cappedSteps: number | null;
  effectiveSteps: number | null;
  contributionPct: number | null;
  isMasked: boolean;
}

export interface BattleTeamStanding {
  teamId: string;
  teamName: string;
  teamColor: string;
  teamSlogan?: string;
  rank: number;
  dayEffectiveSteps: number;
  /** Uncapped total raw steps of all 7 members for the scoped date (sole tie-breaker when dayEffectiveSteps ties) */
  dayRawSteps: number;
  /** Main Match daily rank points (20/15/10 in Main Event; 4/3/2/1 in Demo) */
  dayMainPoints: number;
  /** Bottom-Up 4v4v4 daily bonus points (+6/+4/+2 in Main Event from Day 2) */
  dayBottomUpPoints: number;
  /** Total daily rank points = dayMainPoints + dayBottomUpPoints */
  dayRankPoints: number;
  /** True when >=2 teams tied on dayEffectiveSteps and Main Match ranking was decided by uncapped dayRawSteps */
  dayMainTieBreakerApplied: boolean;
  /** True when >=2 teams tied on Bottom-Up effectiveSteps and Bottom-Up ranking was decided by uncapped Bottom-Up rawSteps */
  dayBottomUpTieBreakerApplied: boolean;
  cumulativeEffectiveSteps: number;
  /** Uncapped cumulative raw steps across scoring dates */
  cumulativeRawSteps: number;
  /** Official locked season Main points (only dates <= lockedDateKey after 09:00 AM) */
  cumulativeMainPoints: number;
  /** Official locked season Bottom-Up points (only dates <= lockedDateKey after 09:00 AM) */
  cumulativeBottomUpPoints: number;
  /** Official locked season total points (NEVER includes provisional todayPoints) */
  cumulativeRankPoints: number;
  /** Real-time provisional Main points for todayDateKey */
  todayMainPoints: number;
  /** Real-time provisional Bottom-Up points for todayDateKey */
  todayBottomUpPoints: number;
  /** Real-time provisional total points for todayDateKey (separate from cumulativeRankPoints) */
  todayRankPoints: number;
  /** Ordered bottom-to-top (index 0 = highest contributor at bar bottom) */
  membersDescending: BattleMemberScore[];
  memberCount: number;
  activeCount: number;
}

/**
 * Fog-hardened team standing passed to UI components.
 * When `isMasked === true`, all step values (including rawSteps) are strictly `null` and `members` are ordered alphabetically.
 */
export interface BattleMaskedTeamStanding {
  teamId: string;
  teamName: string;
  teamColor: string;
  teamSlogan?: string;
  rank: number;
  isMasked: boolean;
  dayEffectiveSteps: number | null;
  dayRawSteps: number | null;
  dayMainPoints: number;
  dayBottomUpPoints: number;
  dayRankPoints: number;
  dayMainTieBreakerApplied: boolean;
  dayBottomUpTieBreakerApplied: boolean;
  cumulativeEffectiveSteps: number | null;
  cumulativeRawSteps: number | null;
  cumulativeMainPoints: number;
  cumulativeBottomUpPoints: number;
  cumulativeRankPoints: number;
  todayMainPoints: number;
  todayBottomUpPoints: number;
  todayRankPoints: number;
  members: BattleMaskedMemberScore[];
  memberCount: number;
  activeCount: number | null;
}

export interface BottomUpRepEntry {
  memberId: string;
  name: string;
  /** Rank 4..7 within their team on day D - 1 */
  prevDayRank: number;
  prevDayEffectiveSteps?: number;
}

export interface BottomUpLineupDoc {
  dateKey: string; // YYYY-MM-DD (Day D)
  sourceDateKey: string; // YYYY-MM-DD (Day D - 1)
  teams: Record<string, BottomUpRepEntry[]>;
  publishedAt?: string;
}

export interface BottomUpMemberStanding {
  memberId: string;
  name: string;
  avatarUrl?: string;
  avatarColor: string;
  initials: string;
  multiplier: TeamBattleMultiplier;
  prevDayRank: number; // 4 | 5 | 6 | 7
  dayEffectiveSteps: number;
  dayRawSteps: number;
}

export interface BottomUpTeamStanding {
  teamId: string;
  teamName: string;
  teamColor: string;
  teamSlogan?: string;
  rank: number; // 0 if unranked (0 steps), 1 | 2 | 3 otherwise
  bonusPoints: number; // 6 | 4 | 2 | 0
  totalEffectiveSteps: number;
  /** Uncapped total raw steps of the 4 Rank 4..7 representatives (sole tie-breaker when totalEffectiveSteps ties) */
  totalRawSteps: number;
  /** True when >=2 teams tied on totalEffectiveSteps and Bottom-Up ranking was decided by totalRawSteps */
  tieBreakerApplied: boolean;
  members: BottomUpMemberStanding[];
}

export interface BottomUpMaskedMemberStanding {
  memberId: string;
  name: string;
  avatarUrl?: string;
  avatarColor: string;
  initials: string;
  multiplier: TeamBattleMultiplier;
  prevDayRank: number;
  dayEffectiveSteps: number | null;
  dayRawSteps: number | null;
  isMasked: boolean;
}

export interface BottomUpMaskedTeamStanding {
  teamId: string;
  teamName: string;
  teamColor: string;
  teamSlogan?: string;
  rank: number;
  bonusPoints: number;
  totalEffectiveSteps: number | null;
  totalRawSteps: number | null;
  tieBreakerApplied: boolean;
  isMasked: boolean;
  members: BottomUpMaskedMemberStanding[];
}

export interface BottomUpDaySummary {
  dateKey: string;
  sourceDateKey: string;
  isApplicableStage: boolean;
  isOpeningDay: boolean;
  isWaitingForLock: boolean;
  isPersisted: boolean;
  teams: BottomUpTeamStanding[];
}

export interface BattleDailyMvp {
  rank: 1 | 2;
  memberId: string;
  name: string;
  avatarUrl?: string;
  avatarColor: string;
  initials: string;
  teamId: string;
  teamName: string;
  teamColor: string;
  rawSteps: number;
  multiplier: TeamBattleMultiplier;
  effectiveSteps: number;
}

export type BattleAwardKey =
  | 'golden_boot'
  | 'backbone_gold'
  | 'backbone_silver'
  | 'backbone_bronze'
  | 'female_best_runner';

export interface BattleTieBreakerPeer {
  memberId: string;
  name: string;
  teamName: string;
  totalEffectiveSteps: number;
  totalRawSteps: number;
}

export interface BattleAwardWinner {
  awardKey: BattleAwardKey;
  title: string;
  subtitle?: string;
  emoji: string;
  memberId: string;
  name: string;
  avatarUrl?: string;
  avatarColor: string;
  initials: string;
  teamId: string;
  teamName: string;
  teamColor: string;
  teamRank: number;
  totalEffectiveSteps: number;
  totalRawSteps: number;
  /** True when >=2 eligible candidates share identical totalEffectiveSteps and uncapped totalRawSteps breaks the tie */
  tieBreakerApplied?: boolean;
  /** Other eligible candidates tied on totalEffectiveSteps (for transparent tie-breaker display) */
  tiedPeers?: BattleTieBreakerPeer[];
}

export interface BattleSeasonSummary {
  stage: TeamBattleStage;
  stageLabel: string;
  startDate: string;
  endDate: string;
  /** Latest officially locked date (<= yesterday after 09:00 AM GMT+7, or null if Day 1 not yet locked) */
  lockedDateKey: string | null;
  standings: BattleTeamStanding[];
  goldenBoot: BattleAwardWinner | null;
  backboneAwards: BattleAwardWinner[];
  femaleBestRunner: BattleAwardWinner | null;
}

export interface BattleBackfillRule {
  allowYesterdayForEvent: boolean;
  isFinalEventDay: boolean;
  cutoffLabel: string;
  reason: string;
}
