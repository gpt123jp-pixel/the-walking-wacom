export type TeamBattleControlMode = 'auto' | 'test_live' | 'web_1_00';

export type TeamBattleLifecycle = 'coming_soon' | 'live' | 'web_1_00';

export type TeamBattleStage = 'demo' | 'main';

export type TeamBattleMultiplier = 1 | 1.3 | 1.6;

export type TeamBattleFogOverride = 'auto' | 'force_open' | 'force_fog';

export interface TeamBattleTeamConfig {
  id: string;
  name: string;
  color: string;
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
}

export interface BattleTeamStanding {
  teamId: string;
  teamName: string;
  teamColor: string;
  rank: number;
  dayEffectiveSteps: number;
  dayRankPoints: number;
  cumulativeEffectiveSteps: number;
  cumulativeRankPoints: number;
  /** Ordered bottom-to-top (index 0 = highest contributor at bar bottom) */
  membersDescending: BattleMemberScore[];
  memberCount: number;
  activeCount: number;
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

export interface BattleAwardWinner {
  awardKey: 'golden_boot' | 'backbone_gold' | 'backbone_silver' | 'backbone_bronze';
  title: string;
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
}

export interface BattleSeasonSummary {
  stage: TeamBattleStage;
  stageLabel: string;
  startDate: string;
  endDate: string;
  standings: BattleTeamStanding[];
  goldenBoot: BattleAwardWinner | null;
  backboneAwards: BattleAwardWinner[];
}

export interface BattleBackfillRule {
  allowYesterdayForEvent: boolean;
  isFinalEventDay: boolean;
  cutoffLabel: string;
  reason: string;
}
