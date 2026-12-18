import { FirestoreDailyLogDoc } from '../../lib/firestoreSync';
import { Member } from '../../types/wacom';
import {
  BattleAwardWinner,
  BattleBackfillRule,
  BattleDailyMvp,
  BattleMemberScore,
  BattleSeasonSummary,
  BattleTeamStanding,
  TeamBattleLifecycle,
  TeamBattleMultiplier,
  TeamBattleStage,
  TeamBattleStateConfig,
  TeamBattleTeamConfig,
} from './types';

export const ADMIN_SYS_ID = 'admin_sys';

export const EVENT_LAUNCH_ISO_GMT7 = '2026-12-17T00:00:00+07:00';
export const DEMO_START_DATE = '2026-12-17';
export const DEMO_END_DATE = '2026-12-26';
export const DEMO_FINALE_DATE = '2026-12-27';

export const MAIN_START_DATE = '2026-12-28';
export const MAIN_END_DATE = '2027-01-20';
export const MAIN_FINALE_DATE = '2027-01-21';

export const BATTLE_DAILY_RAW_CAP = 15000;
export const BATTLE_YESTERDAY_CUTOFF_HOUR = 18; // 18:00 GMT+7

export const DEMO_RANK_POINTS = [4, 3, 2, 1] as const;
export const MAIN_RANK_POINTS = [4, 2, 1] as const;

export const DEFAULT_DEMO_UNLOCK_DAYS = [3, 6, 9, 10];
export const DEFAULT_MAIN_UNLOCK_DAYS = [3, 6, 9, 12, 15, 18, 21, 24];

/** Canonical 17 existing accounts on Firestore */
export const EXISTING_17_CANONICAL_NAMES = [
  'Albert',
  'Alex',
  'Brian',
  'Hannah',
  'Jack',
  'Lewan',
  'Lucy',
  'Luis',
  'Mia',
  'Noah',
  'Peppy',
  'Peter',
  'Ryan',
  'Tin',
  'Toàn',
  'Tracy',
  'Wendy',
] as const;

/** Strictly the 3 missing accounts to provision additively (zero duplicates) */
export const MISSING_3_ACCOUNTS: ReadonlyArray<{
  id: string;
  name: string;
  displayName: string;
  teamId: string;
  teamNum: number;
  gender: 'M' | 'F';
  maritalStatus: 'single' | 'married';
  teamMultiplier: number;
  squad: 'cyan' | 'magenta' | 'green';
  chartColor: string;
}> = [
  {
    id: 'charlie',
    name: 'Charlie',
    displayName: 'Charlie',
    teamId: 'team_1',
    teamNum: 1,
    gender: 'M',
    maritalStatus: 'single',
    teamMultiplier: 1.0,
    squad: 'cyan',
    chartColor: '#7F479B',
  },
  {
    id: 'kent',
    name: 'Kent',
    displayName: 'Kent',
    teamId: 'team_4',
    teamNum: 4,
    gender: 'M',
    maritalStatus: 'single',
    teamMultiplier: 1.0,
    squad: 'green',
    chartColor: '#8FC341',
  },
  {
    id: 'richard',
    name: 'Richard',
    displayName: 'Richard',
    teamId: 'team_4',
    teamNum: 4,
    gender: 'M',
    maritalStatus: 'single',
    teamMultiplier: 1.0,
    squad: 'magenta',
    chartColor: '#7F479B',
  },
];

const SEEDED_NEW_NAMES_SET = new Set(['charlie', 'kent', 'richard']);

/** Identify the 3 newly seeded Team Battle accounts (Charlie, Kent, Richard) for "Mới" badge display */
export function isNewSeededRosterMember(
  member: Pick<Member, 'id' | 'name' | 'isSeededEventAccount'> | null | undefined
): boolean {
  if (!member) return false;
  if (member.isSeededEventAccount) return true;
  return SEEDED_NEW_NAMES_SET.has(normalizePlayerName(member.name));
}

/** Default gender/family multiplier lookup by normalized name */
const MARRIED_FEMALE_NAMES = new Set(['wendy', 'lucy', 'tracy', 'hannah']);
const SINGLE_FEMALE_NAMES = new Set(['mia']);

/** Distinct high-contrast stacked segment palettes per team (harmonized with Wacom colors) */
const TEAM_SEGMENT_PALETTES: Record<string, string[]> = {
  team_1: ['#00ADE3', '#0284C7', '#38BDF8', '#0EA5E9', '#7DD3FC', '#0369A1', '#BAE6FD'],
  team_2: ['#E10E75', '#BE185D', '#F43F5E', '#EC4899', '#FB7185', '#9D174D', '#FDA4AF'],
  team_3: ['#8FC341', '#65A30D', '#10B981', '#84CC16', '#34D399', '#4D7C0F', '#6EE7B7'],
  team_4: ['#7F479B', '#9333EA', '#D97706', '#A855F7', '#F59E0B', '#6B21A8', '#FBBF24'],
  main_1: ['#00ADE3', '#0284C7', '#38BDF8', '#06B6D4', '#0EA5E9', '#22D3EE', '#0369A1'],
  main_2: ['#E10E75', '#BE185D', '#F43F5E', '#EC4899', '#DB2777', '#FB7185', '#9D174D'],
  main_3: ['#8FC341', '#65A30D', '#10B981', '#84CC16', '#22C55E', '#34D399', '#4D7C0F'],
};

export function normalizePlayerName(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Pure system Admin account check (`id: 'admin_sys'`).
 * Excluded from all player teams, step charts, MVPs, and team pass rates.
 */
export function isPureSystemAdmin(member: Pick<Member, 'id' | 'name' | 'accessRole'> | null | undefined): boolean {
  if (!member) return false;
  return member.id === ADMIN_SYS_ID;
}

/**
 * Match a canonical roster name (e.g. 'Toàn') against an existing Firestore Member
 * without ever creating duplicate accounts (e.g. 'Toàn Ròm' / 'Toan' -> 'Toàn').
 */
export function matchesCanonicalRosterName(memberName: string, canonicalName: string): boolean {
  const normMember = normalizePlayerName(memberName);
  const normTarget = normalizePlayerName(canonicalName);
  if (!normMember || !normTarget) return false;
  if (normMember === normTarget) return true;

  // Special canonical mapping for Toàn / Toàn Ròm (never duplicate as BaoToan)
  if (normTarget === 'toan') {
    return (
      normMember === 'toan' ||
      normMember === 'toan rom' ||
      normMember === 'baotoan' ||
      normMember === 'bao toan' ||
      normMember.startsWith('toan ')
    );
  }

  // Exact first-token match (e.g., "Alex" matches "Alex" or "Alex Wacom", avoiding false positives)
  const firstToken = normMember.split(' ')[0];
  return firstToken === normTarget;
}

export function findMemberByCanonicalName(members: Member[], canonicalName: string): Member | undefined {
  const playable = members.filter((m) => !isPureSystemAdmin(m));
  // Prefer exact normalized match first
  const normTarget = normalizePlayerName(canonicalName);
  const exact = playable.find((m) => normalizePlayerName(m.name) === normTarget);
  if (exact) return exact;
  return playable.find((m) => matchesCanonicalRosterName(m.name, canonicalName));
}

export const OFFICIAL_BATTLE_TEAM_META: Record<
  string,
  { name: string; color: string }
> = {
  team_1: { name: 'Happy Feets', color: '#00ADE3' },
  team_2: { name: 'Hoàn Cảnh Tông', color: '#E10E75' },
  team_3: { name: 'Toàn Chân Giáo', color: '#8FC341' },
  team_4: { name: 'Baby Sharks', color: '#7F479B' },
  main_1: { name: 'Happy Feets', color: '#00ADE3' },
  main_2: { name: 'Hoàn Cảnh Tông', color: '#E10E75' },
  main_3: { name: 'Toàn Chân Giáo', color: '#8FC341' },
};

const LEGACY_PLACEHOLDER_TEAM_NAME_RE = /^team\s*[1-4](?:\s*\(main\))?$/i;

/**
 * Seamlessly upgrade legacy default team names ("Team 1".."Team 4" / "Team 1 (Main)") stored in Firestore
 * to the 4 official team names & Wacom colors while preserving all member assignments.
 */
export function normalizeOfficialTeamConfigs(
  teams: TeamBattleTeamConfig[]
): TeamBattleTeamConfig[] {
  return teams.map((team) => {
    const official = OFFICIAL_BATTLE_TEAM_META[team.id];
    if (!official) return team;
    const trimmed = (team.name || '').trim();
    const shouldUpgradeName = !trimmed || LEGACY_PLACEHOLDER_TEAM_NAME_RE.test(trimmed);
    return {
      ...team,
      name: shouldUpgradeName ? official.name : trimmed,
      color: official.color,
    };
  });
}

export function createDefaultDemoTeams(): TeamBattleTeamConfig[] {
  return [
    {
      id: 'team_1',
      name: 'Happy Feets',
      color: '#00ADE3',
      memberNames: ['Ryan', 'Wendy', 'Brian', 'Jack', 'Charlie'],
      memberIds: [],
    },
    {
      id: 'team_2',
      name: 'Hoàn Cảnh Tông',
      color: '#E10E75',
      memberNames: ['Luis', 'Lucy', 'Noah', 'Tracy', 'Toàn'],
      memberIds: [],
    },
    {
      id: 'team_3',
      name: 'Toàn Chân Giáo',
      color: '#8FC341',
      memberNames: ['Albert', 'Hannah', 'Peter', 'Peppy', 'Lewan'],
      memberIds: [],
    },
    {
      id: 'team_4',
      name: 'Baby Sharks',
      color: '#7F479B',
      memberNames: ['Alex', 'Tin', 'Mia', 'Kent', 'Richard'],
      memberIds: [],
    },
  ];
}

export function createDefaultMainTeams(): TeamBattleTeamConfig[] {
  return [
    { id: 'main_1', name: 'Happy Feets', color: '#00ADE3', memberNames: [], memberIds: [] },
    { id: 'main_2', name: 'Hoàn Cảnh Tông', color: '#E10E75', memberNames: [], memberIds: [] },
    { id: 'main_3', name: 'Toàn Chân Giáo', color: '#8FC341', memberNames: [], memberIds: [] },
  ];
}

export function createDefaultTeamBattleState(): TeamBattleStateConfig {
  return {
    mode: 'auto',
    activeStage: 'demo',
    demoStartDate: DEMO_START_DATE,
    demoEndDate: DEMO_END_DATE,
    mainStartDate: MAIN_START_DATE,
    mainEndDate: MAIN_END_DATE,
    demoTeams: createDefaultDemoTeams(),
    mainTeams: createDefaultMainTeams(),
    multipliersByMemberId: {},
    customUnlockDayNumbers: {
      demo: [...DEFAULT_DEMO_UNLOCK_DAYS],
      main: [...DEFAULT_MAIN_UNLOCK_DAYS],
    },
    manualFogOverride: 'auto',
  };
}

/**
 * Resolve lifecycle phase:
 * - 'web_1_00': 4-tab classic Web 1.00 (Admin switched back or event completely over)
 * - 'coming_soon': Pre-event 5-tab Coming Soon (before 00:00 17/12/2026 GMT+7)
 * - 'live': Active Team Battle (17/12/2026..21/01/2027 or Admin Test Mode)
 */
export function resolveTeamBattleLifecycle(
  config: TeamBattleStateConfig,
  todayDateKey: string
): TeamBattleLifecycle {
  if (config.mode === 'web_1_00') return 'web_1_00';
  if (config.mode === 'test_live') return 'live';

  // Auto schedule based on GMT+7 calendar date
  if (todayDateKey < config.demoStartDate) {
    return 'coming_soon';
  }
  if (todayDateKey <= MAIN_FINALE_DATE) {
    return 'live';
  }
  return 'web_1_00';
}

/**
 * Determine active stage ('demo' vs 'main') from config & date.
 */
export function resolveActiveBattleStage(
  config: TeamBattleStateConfig,
  todayDateKey: string
): TeamBattleStage {
  if (config.mode === 'test_live') return config.activeStage;
  if (todayDateKey >= config.mainStartDate) return 'main';
  return config.activeStage || 'demo';
}

export function getStageDateBounds(
  config: TeamBattleStateConfig,
  stage: TeamBattleStage
): { startDate: string; endDate: string; finaleDate: string; totalDays: number; label: string } {
  if (stage === 'main') {
    return {
      startDate: config.mainStartDate || MAIN_START_DATE,
      endDate: config.mainEndDate || MAIN_END_DATE,
      finaleDate: MAIN_FINALE_DATE,
      totalDays: 24,
      label: 'Giai đoạn 2 — Main Event (28/12 – 20/01)',
    };
  }
  return {
    startDate: config.demoStartDate || DEMO_START_DATE,
    endDate: config.demoEndDate || DEMO_END_DATE,
    finaleDate: DEMO_FINALE_DATE,
    totalDays: 10,
    label: 'Giai đoạn 1 — Demo & Khởi động (17/12 – 26/12)',
  };
}

/** Enumerate all YYYY-MM-DD dates inclusive between startDate and endDate */
export function enumerateDateKeys(startDate: string, endDate: string): string[] {
  const s = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  const e = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endDate);
  if (!s || !e) return [];
  const startUtc = Date.UTC(Number(s[1]), Number(s[2]) - 1, Number(s[3]));
  const endUtc = Date.UTC(Number(e[1]), Number(e[2]) - 1, Number(e[3]));
  if (endUtc < startUtc) return [];
  const res: string[] = [];
  for (let ts = startUtc; ts <= endUtc && res.length < 60; ts += 86400000) {
    const d = new Date(ts);
    res.push(
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
        d.getUTCDate()
      ).padStart(2, '0')}`
    );
  }
  return res;
}

/** 1-based day number within a stage (returns 0 if before start, totalDays+1 if after end) */
export function getBattleDayNumber(
  config: TeamBattleStateConfig,
  stage: TeamBattleStage,
  dateKey: string
): number {
  const bounds = getStageDateBounds(config, stage);
  const allDays = enumerateDateKeys(bounds.startDate, bounds.endDate);
  const idx = allDays.indexOf(dateKey);
  if (idx >= 0) return idx + 1;
  if (dateKey < bounds.startDate) return 0;
  return allDays.length + 1;
}

/** Default multiplier by player name, overridden by Admin config if present */
export function getMemberBattleMultiplier(
  member: Pick<Member, 'id' | 'name'>,
  config: TeamBattleStateConfig
): TeamBattleMultiplier {
  const custom = config.multipliersByMemberId?.[member.id];
  if (custom === 1 || custom === 1.3 || custom === 1.6) return custom;
  const norm = normalizePlayerName(member.name);
  const firstToken = norm.split(' ')[0];
  if (MARRIED_FEMALE_NAMES.has(norm) || MARRIED_FEMALE_NAMES.has(firstToken)) return 1.6;
  if (SINGLE_FEMALE_NAMES.has(norm) || SINGLE_FEMALE_NAMES.has(firstToken)) return 1.3;
  return 1;
}

export function getMultiplierBadgeText(multiplier: TeamBattleMultiplier): string {
  if (multiplier === 1.6) return '×1.6 (Nữ đã kết hôn)';
  if (multiplier === 1.3) return '×1.3 (Nữ độc thân)';
  return '×1.0';
}

/** Core Team Battle Effective Steps formula: min(rawSteps, 15000) * multiplier */
export function calculateBattleEffectiveSteps(
  rawSteps: number,
  multiplier: TeamBattleMultiplier
): { cappedSteps: number; effectiveSteps: number } {
  const safeRaw = Math.max(0, Math.round(rawSteps || 0));
  const cappedSteps = Math.min(safeRaw, BATTLE_DAILY_RAW_CAP);
  return {
    cappedSteps,
    effectiveSteps: Math.round(cappedSteps * multiplier),
  };
}

/**
 * Fog of War rule:
 * - Demo: unlocked on Day 3, 6, 9, 10 (or after stage end)
 * - Main: unlocked on Day 3, 6, 9, 12, 15, 18, 21, 24 (or after stage end)
 * - Manual Admin override respected
 */
export function isFogUnlockedForDate(
  config: TeamBattleStateConfig,
  stage: TeamBattleStage,
  dateKey: string
): boolean {
  if (config.manualFogOverride === 'force_open') return true;
  if (config.manualFogOverride === 'force_fog') return false;

  const bounds = getStageDateBounds(config, stage);
  if (dateKey > bounds.endDate) return true;

  const dayNum = getBattleDayNumber(config, stage, dateKey);
  if (dayNum <= 0) return false;

  const unlockList =
    stage === 'main'
      ? config.customUnlockDayNumbers?.main || DEFAULT_MAIN_UNLOCK_DAYS
      : config.customUnlockDayNumbers?.demo || DEFAULT_DEMO_UNLOCK_DAYS;
  return unlockList.includes(dayNum);
}

/**
 * Yesterday backfill & 18:00 cutoff rule (plus Final Day hard lock)
 */
export function getBattleBackfillRule(
  lifecycle: TeamBattleLifecycle,
  config: TeamBattleStateConfig,
  todayDateKey: string,
  currentHour: number
): BattleBackfillRule {
  if (lifecycle !== 'live') {
    return {
      allowYesterdayForEvent: true,
      isFinalEventDay: false,
      cutoffLabel: '',
      reason: '',
    };
  }

  const isFinalDemo = todayDateKey === (config.demoEndDate || DEMO_END_DATE);
  const isFinalMain = todayDateKey === (config.mainEndDate || MAIN_END_DATE);
  if (isFinalDemo || isFinalMain) {
    return {
      allowYesterdayForEvent: false,
      isFinalEventDay: true,
      cutoffLabel: 'Ngày cuối Event — Chốt sổ 23:59',
      reason:
        'Ngày cuối cùng của giải đấu chỉ chấp nhận ảnh kết quả của chính hôm nay và chốt sổ dứt điểm lúc 23:59.',
    };
  }

  if (currentHour < BATTLE_YESTERDAY_CUTOFF_HOUR) {
    return {
      allowYesterdayForEvent: true,
      isFinalEventDay: false,
      cutoffLabel: 'Nộp bù hôm qua mở đến 18:00',
      reason:
        'Ảnh hôm qua nộp trước 18:00 (GMT+7) được tính đầy đủ vào bảng điểm Đội ngày hôm qua.',
    };
  }

  return {
    allowYesterdayForEvent: false,
    isFinalEventDay: false,
    cutoffLabel: 'Đã chốt điểm đội hôm qua lúc 18:00',
    reason:
      'Đã qua 18:00 — ảnh hôm qua không còn cộng vào điểm Đội ngày hôm qua (vẫn lưu vào nhật ký cá nhân).',
  };
}

/**
 * Bind TeamBattleTeamConfig[] to live Firestore Member objects (zero duplicates, admin_sys excluded).
 */
export function resolveTeamsWithMembers(
  config: TeamBattleStateConfig,
  stage: TeamBattleStage,
  members: Member[]
): Array<TeamBattleTeamConfig & { resolvedMembers: Member[] }> {
  const playable = members.filter((m) => !isPureSystemAdmin(m));
  const byId = new Map(playable.map((m) => [m.id, m]));
  const rawTeams = normalizeOfficialTeamConfigs(
    stage === 'main' ? config.mainTeams : config.demoTeams
  );
  const usedIds = new Set<string>();

  return rawTeams.map((team) => {
    const resolved: Member[] = [];

    // 1. Prefer explicitly bound memberIds first
    for (const mid of team.memberIds || []) {
      const m = byId.get(mid);
      if (m && !usedIds.has(m.id)) {
        usedIds.add(m.id);
        resolved.push(m);
      }
    }

    // 2. Fallback to canonical memberNames matching
    for (const cname of team.memberNames || []) {
      const matched = findMemberByCanonicalName(playable, cname);
      if (matched && !usedIds.has(matched.id)) {
        usedIds.add(matched.id);
        resolved.push(matched);
      }
    }

    return {
      ...team,
      memberIds: resolved.map((m) => m.id),
      resolvedMembers: resolved,
    };
  });
}

/** Find which team a member belongs to in the given stage */
export function findMemberBattleTeam(
  config: TeamBattleStateConfig,
  stage: TeamBattleStage,
  members: Member[],
  memberId: string
): (TeamBattleTeamConfig & { resolvedMembers: Member[] }) | null {
  const teams = resolveTeamsWithMembers(config, stage, members);
  return teams.find((t) => t.resolvedMembers.some((m) => m.id === memberId)) || null;
}

/**
 * Compute team standings, daily rank points (4-3-2-1 or 4-2-1), cumulative points,
 * stacked bar segments (ordered bottom = highest contributor -> top = lowest),
 * Top 2 Daily MVP, and Season Finale Awards (Golden Boot + Gold/Silver/Bronze Backbone).
 */
export function computeBattleStandings(params: {
  config: TeamBattleStateConfig;
  stage: TeamBattleStage;
  members: Member[];
  logs: FirestoreDailyLogDoc[];
  selectedDateKey: string; // specific dateKey OR 'ALL' for full season
  todayDateKey: string;
}): {
  dayStandings: BattleTeamStanding[];
  seasonStandings: BattleTeamStanding[];
  dailyMvps: BattleDailyMvp[];
  seasonSummary: BattleSeasonSummary;
  availableDates: string[];
} {
  const { config, stage, members, logs, selectedDateKey, todayDateKey } = params;
  const bounds = getStageDateBounds(config, stage);
  const availableDates = enumerateDateKeys(bounds.startDate, bounds.endDate);
  const teams = resolveTeamsWithMembers(config, stage, members);
  const rankPointsTable = stage === 'main' ? MAIN_RANK_POINTS : DEMO_RANK_POINTS;

  // Build map: `${userId}_${logDate}` -> rawSteps
  const rawStepsMap = new Map<string, number>();
  for (const log of logs) {
    if (!log.userId || !log.logDate) continue;
    const key = `${log.userId}_${log.logDate}`;
    const prev = rawStepsMap.get(key) ?? 0;
    const val = Math.max(0, Number(log.steps) || 0);
    if (val > prev) rawStepsMap.set(key, val);
  }
  // Always overlay live todaySteps from `members` so UI updates instantly when a user submits!
  for (const m of members) {
    if (isPureSystemAdmin(m)) continue;
    const key = `${m.id}_${todayDateKey}`;
    const prev = rawStepsMap.get(key) ?? 0;
    if (m.todaySteps > prev) {
      rawStepsMap.set(key, m.todaySteps);
    }
  }

  // Helper to get a member's raw & effective steps on a specific dateKey
  const getMemberDayCalc = (m: Member, dk: string) => {
    const raw = rawStepsMap.get(`${m.id}_${dk}`) ?? 0;
    const mult = getMemberBattleMultiplier(m, config);
    const { cappedSteps, effectiveSteps } = calculateBattleEffectiveSteps(raw, mult);
    return { raw, cappedSteps, multiplier: mult, effectiveSteps };
  };

  // Track cumulative rank points & cumulative steps across all elapsed dates in this stage
  const cumulativeRankPtsByTeam = new Map<string, number>();
  const cumulativeEffByTeam = new Map<string, number>();
  const cumulativeMemberEff = new Map<string, number>();
  const cumulativeMemberRaw = new Map<string, number>();
  const dayRankPtsByDateAndTeam = new Map<string, Map<string, number>>();

  teams.forEach((t) => {
    cumulativeRankPtsByTeam.set(t.id, 0);
    cumulativeEffByTeam.set(t.id, 0);
  });

  // In test_live mode when todayDateKey is outside the calendar range, still count todayDateKey as active day
  const scoringDates =
    config.mode === 'test_live' && !availableDates.includes(todayDateKey)
      ? [...availableDates.filter((d) => d <= todayDateKey), todayDateKey]
      : availableDates.filter((d) => d <= todayDateKey);

  for (const dk of scoringDates) {
    const dayTotals = teams.map((t) => {
      let teamEff = 0;
      for (const m of t.resolvedMembers) {
        const calc = getMemberDayCalc(m, dk);
        teamEff += calc.effectiveSteps;
        cumulativeMemberEff.set(m.id, (cumulativeMemberEff.get(m.id) ?? 0) + calc.effectiveSteps);
        cumulativeMemberRaw.set(m.id, (cumulativeMemberRaw.get(m.id) ?? 0) + calc.raw);
      }
      cumulativeEffByTeam.set(t.id, (cumulativeEffByTeam.get(t.id) ?? 0) + teamEff);
      return { teamId: t.id, teamEff };
    });

    // Only teams with effectiveSteps > 0 earn daily rank points (0 steps = 0 points!)
    // Tied teams with identical effectiveSteps > 0 share the same rank & points.
    const ptsForDate = new Map<string, number>();
    dayTotals.forEach((x) => ptsForDate.set(x.teamId, 0));

    const activeDayTeams = dayTotals
      .filter((x) => x.teamEff > 0)
      .sort((a, b) => b.teamEff - a.teamEff);

    let prevEff: number | null = null;
    let tiedRankIdx = 0;
    activeDayTeams.forEach((row, idx) => {
      if (prevEff === null || row.teamEff < prevEff) {
        tiedRankIdx = idx;
        prevEff = row.teamEff;
      }
      const pts = rankPointsTable[Math.min(tiedRankIdx, rankPointsTable.length - 1)] ?? 1;
      ptsForDate.set(row.teamId, pts);
      cumulativeRankPtsByTeam.set(
        row.teamId,
        (cumulativeRankPtsByTeam.get(row.teamId) ?? 0) + pts
      );
    });

    dayRankPtsByDateAndTeam.set(dk, ptsForDate);
  }

  const buildStandingsForScope = (scopeDate: string | 'ALL'): BattleTeamStanding[] => {
    const rawRows = teams.map((t) => {
      const palette = TEAM_SEGMENT_PALETTES[t.id] || TEAM_SEGMENT_PALETTES.team_1;
      const memberScores: BattleMemberScore[] = t.resolvedMembers.map((m) => {
        const mult = getMemberBattleMultiplier(m, config);
        if (scopeDate === 'ALL') {
          const eff = cumulativeMemberEff.get(m.id) ?? 0;
          const raw = cumulativeMemberRaw.get(m.id) ?? 0;
          return {
            memberId: m.id,
            name: m.name,
            avatarUrl: m.avatarUrl,
            avatarColor: m.avatarColor,
            initials: m.initials,
            teamId: t.id,
            teamName: t.name,
            teamColor: t.color,
            rawSteps: raw,
            cappedSteps: Math.min(raw, BATTLE_DAILY_RAW_CAP * Math.max(1, scoringDates.length)),
            multiplier: mult,
            effectiveSteps: eff,
            contributionPct: 0,
            segmentColor: palette[0],
          };
        }
        const calc = getMemberDayCalc(m, scopeDate);
        return {
          memberId: m.id,
          name: m.name,
          avatarUrl: m.avatarUrl,
          avatarColor: m.avatarColor,
          initials: m.initials,
          teamId: t.id,
          teamName: t.name,
          teamColor: t.color,
          rawSteps: calc.raw,
          cappedSteps: calc.cappedSteps,
          multiplier: mult,
          effectiveSteps: calc.effectiveSteps,
          contributionPct: 0,
          segmentColor: palette[0],
        };
      });

      // Sort descending: index 0 = highest contributor (placed at BOTTOM of stacked bar)
      memberScores.sort((a, b) => b.effectiveSteps - a.effectiveSteps || a.name.localeCompare(b.name));
      const totalEff = memberScores.reduce((acc, s) => acc + s.effectiveSteps, 0);
      memberScores.forEach((s, idx) => {
        s.contributionPct = totalEff > 0 ? Math.round((s.effectiveSteps / totalEff) * 100) : 0;
        s.segmentColor = palette[idx % palette.length];
      });

      const dayPts =
        scopeDate === 'ALL'
          ? cumulativeRankPtsByTeam.get(t.id) ?? 0
          : dayRankPtsByDateAndTeam.get(scopeDate)?.get(t.id) ?? 0;

      return {
        teamId: t.id,
        teamName: t.name,
        teamColor: t.color,
        rank: 1,
        dayEffectiveSteps: totalEff,
        dayRankPoints: dayPts,
        cumulativeEffectiveSteps: cumulativeEffByTeam.get(t.id) ?? 0,
        cumulativeRankPoints: cumulativeRankPtsByTeam.get(t.id) ?? 0,
        membersDescending: memberScores,
        memberCount: t.resolvedMembers.length,
        activeCount: memberScores.filter((s) => s.effectiveSteps > 0).length,
      };
    });

    rawRows.sort((a, b) =>
      scopeDate === 'ALL'
        ? b.cumulativeRankPoints - a.cumulativeRankPoints ||
          b.cumulativeEffectiveSteps - a.cumulativeEffectiveSteps ||
          a.teamName.localeCompare(b.teamName)
        : b.dayEffectiveSteps - a.dayEffectiveSteps ||
          b.cumulativeRankPoints - a.cumulativeRankPoints ||
          a.teamName.localeCompare(b.teamName)
    );

    // Assign competition ranks (1, 1, 3...) ONLY to teams with > 0 steps/points; 0-step teams stay unranked (rank = 0 -> "—")
    let rankedCount = 0;
    let currentRank = 0;
    let prevPts: number | null = null;
    let prevSteps: number | null = null;

    rawRows.forEach((r) => {
      const hasScore =
        scopeDate === 'ALL'
          ? r.cumulativeEffectiveSteps > 0 || r.cumulativeRankPoints > 0
          : r.dayEffectiveSteps > 0;
      if (!hasScore) {
        r.rank = 0;
        return;
      }

      rankedCount += 1;
      const scorePts = scopeDate === 'ALL' ? r.cumulativeRankPoints : r.dayRankPoints;
      const scoreSteps = scopeDate === 'ALL' ? r.cumulativeEffectiveSteps : r.dayEffectiveSteps;
      const isTiedWithPrev =
        prevPts !== null &&
        prevSteps !== null &&
        (scopeDate === 'ALL'
          ? scorePts === prevPts && scoreSteps === prevSteps
          : scoreSteps === prevSteps);

      if (!isTiedWithPrev) {
        currentRank = rankedCount;
        prevPts = scorePts;
        prevSteps = scoreSteps;
      }
      r.rank = currentRank;
    });
    return rawRows;
  };

  const seasonStandings = buildStandingsForScope('ALL');
  const dayStandings = buildStandingsForScope(selectedDateKey);

  // Top 2 Daily MVP (public across ALL teams for `todayDateKey` or selected date)
  const mvpDateKey = selectedDateKey === 'ALL' ? todayDateKey : selectedDateKey;
  const allDayPlayers: Array<{
    member: Member;
    teamId: string;
    teamName: string;
    teamColor: string;
    rawSteps: number;
    multiplier: TeamBattleMultiplier;
    effectiveSteps: number;
  }> = [];

  for (const t of teams) {
    for (const m of t.resolvedMembers) {
      const calc = getMemberDayCalc(m, mvpDateKey);
      if (calc.effectiveSteps > 0) {
        allDayPlayers.push({
          member: m,
          teamId: t.id,
          teamName: t.name,
          teamColor: t.color,
          rawSteps: calc.raw,
          multiplier: calc.multiplier,
          effectiveSteps: calc.effectiveSteps,
        });
      }
    }
  }
  allDayPlayers.sort(
    (a, b) => b.effectiveSteps - a.effectiveSteps || b.rawSteps - a.rawSteps || a.member.name.localeCompare(b.member.name)
  );

  const dailyMvps: BattleDailyMvp[] = allDayPlayers.slice(0, 2).map((row, idx) => ({
    rank: (idx + 1) as 1 | 2,
    memberId: row.member.id,
    name: row.member.name,
    avatarUrl: row.member.avatarUrl,
    avatarColor: row.member.avatarColor,
    initials: row.member.initials,
    teamId: row.teamId,
    teamName: row.teamName,
    teamColor: row.teamColor,
    rawSteps: row.rawSteps,
    multiplier: row.multiplier,
    effectiveSteps: row.effectiveSteps,
  }));

  // Season Finale Awards:
  // 1) Chiếc giày vàng Wacom (Golden Boot):
  //    Same rule for BOTH Demo & Main Event: top cumulative effectiveSteps player on Champion Team (Wacom chân dẻo, Rank #1).
  let goldenBoot: BattleAwardWinner | null = null;
  const championTeam = seasonStandings.find(
    (team) => team.rank === 1 && team.cumulativeEffectiveSteps > 0
  );
  if (championTeam && championTeam.membersDescending[0]?.effectiveSteps > 0) {
    const topChamp = championTeam.membersDescending[0];
    goldenBoot = {
      awardKey: 'golden_boot',
      title: 'Chiếc giày vàng Wacom',
      emoji: '👟',
      memberId: topChamp.memberId,
      name: topChamp.name,
      avatarUrl: topChamp.avatarUrl,
      avatarColor: topChamp.avatarColor,
      initials: topChamp.initials,
      teamId: championTeam.teamId,
      teamName: championTeam.teamName,
      teamColor: championTeam.teamColor,
      teamRank: 1,
      totalEffectiveSteps: topChamp.effectiveSteps,
      totalRawSteps: topChamp.rawSteps,
    };
  }

  // 2) Sống lưng Vàng – Bạc – Đồng Wacom:
  //    - Demo (4 teams): Top 1 scorer from each of the 3 remaining teams (Rank #2, #3, #4),
  //      then sorted descending by individual total effectiveSteps -> Vàng / Bạc / Đồng.
  //    - Main Event (3 teams): ALL remaining members across the entire tournament (any team),
  //      excluding ONLY the Golden Boot winner, sorted descending by individual total effectiveSteps -> Top 3 Vàng / Bạc / Đồng.
  let backboneCandidates: Array<{ team: BattleTeamStanding; top: BattleMemberScore }> = [];

  if (stage === 'demo') {
    backboneCandidates = seasonStandings
      .filter((team) => team.teamId !== championTeam?.teamId && team.cumulativeEffectiveSteps > 0)
      .slice(0, 3)
      .map((team) => {
        const top = team.membersDescending[0];
        if (!top || top.effectiveSteps <= 0) return null;
        return { team, top };
      })
      .filter((x): x is { team: BattleTeamStanding; top: BattleMemberScore } => Boolean(x));
  } else {
    // Main Event: pool all members from all teams excluding the Golden Boot winner
    const pool: Array<{ team: BattleTeamStanding; top: BattleMemberScore }> = [];
    for (const team of seasonStandings) {
      for (const m of team.membersDescending) {
        if (m.effectiveSteps <= 0) continue;
        if (goldenBoot && m.memberId === goldenBoot.memberId) continue;
        pool.push({ team, top: m });
      }
    }
    backboneCandidates = pool;
  }

  backboneCandidates.sort(
    (a, b) =>
      b.top.effectiveSteps - a.top.effectiveSteps ||
      b.top.rawSteps - a.top.rawSteps ||
      a.top.name.localeCompare(b.top.name)
  );

  const backboneMeta: ReadonlyArray<{
    key: 'backbone_gold' | 'backbone_silver' | 'backbone_bronze';
    title: string;
    emoji: string;
  }> = [
    { key: 'backbone_gold', title: 'Sống lưng Vàng Wacom', emoji: '🥇' },
    { key: 'backbone_silver', title: 'Sống lưng Bạc Wacom', emoji: '🥈' },
    { key: 'backbone_bronze', title: 'Sống lưng Đồng Wacom', emoji: '🥉' },
  ];

  const backboneAwards: BattleAwardWinner[] = backboneCandidates
    .slice(0, 3)
    .map((entry, idx) => {
      const meta = backboneMeta[idx] || backboneMeta[2];
      return {
        awardKey: meta.key,
        title: meta.title,
        emoji: meta.emoji,
        memberId: entry.top.memberId,
        name: entry.top.name,
        avatarUrl: entry.top.avatarUrl,
        avatarColor: entry.top.avatarColor,
        initials: entry.top.initials,
        teamId: entry.team.teamId,
        teamName: entry.team.teamName,
        teamColor: entry.team.teamColor,
        teamRank: entry.team.rank,
        totalEffectiveSteps: entry.top.effectiveSteps,
        totalRawSteps: entry.top.rawSteps,
      };
    });

  return {
    dayStandings,
    seasonStandings,
    dailyMvps,
    seasonSummary: {
      stage,
      stageLabel: bounds.label,
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      standings: seasonStandings,
      goldenBoot,
      backboneAwards,
    },
    availableDates,
  };
}

/**
 * Snake Draft (21 members -> 3 balanced teams of 7) based on Demo cumulative effectiveSteps.
 * Order: 0, 1, 2, 2, 1, 0, 0, 1, 2, ...
 */
export function runSnakeDraftMainTeams(params: {
  members: Member[];
  demoLogs: FirestoreDailyLogDoc[];
  config: TeamBattleStateConfig;
}): TeamBattleTeamConfig[] {
  const { members, demoLogs, config } = params;
  const playable = members.filter((m) => !isPureSystemAdmin(m));
  const demoBounds = getStageDateBounds(config, 'demo');

  const effByMember = new Map<string, number>();
  for (const log of demoLogs) {
    if (!log.userId || !log.logDate) continue;
    if (log.logDate < demoBounds.startDate || log.logDate > demoBounds.endDate) continue;
    const m = playable.find((x) => x.id === log.userId);
    if (!m) continue;
    const mult = getMemberBattleMultiplier(m, config);
    const { effectiveSteps } = calculateBattleEffectiveSteps(Number(log.steps) || 0, mult);
    effByMember.set(m.id, (effByMember.get(m.id) ?? 0) + effectiveSteps);
  }

  const sorted = [...playable].sort((a, b) => {
    const diff = (effByMember.get(b.id) ?? 0) - (effByMember.get(a.id) ?? 0);
    if (diff !== 0) return diff;
    return b.week1Capacity - a.week1Capacity || a.name.localeCompare(b.name);
  });

  const teams = createDefaultMainTeams();
  sorted.forEach((member, idx) => {
    const round = Math.floor(idx / 3);
    const posInRound = idx % 3;
    const teamIdx = round % 2 === 0 ? posInRound : 2 - posInRound;
    teams[teamIdx].memberIds.push(member.id);
    teams[teamIdx].memberNames.push(member.name);
  });

  return teams;
}

export function formatCompactBattleSteps(steps: number): string {
  if (steps >= 100000) return `${(steps / 1000).toFixed(0)}k`;
  if (steps >= 1000) return `${(steps / 1000).toFixed(1)}k`;
  return String(steps);
}
