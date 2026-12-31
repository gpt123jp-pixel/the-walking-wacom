import { FirestoreDailyLogDoc } from '../../lib/firestoreSync';
import { Member } from '../../types/wacom';
import { getPreviousDateKey } from '../../utils/scoring';
import {
  BattleAwardWinner,
  BattleBackfillRule,
  BattleDailyMvp,
  BattleMaskedTeamStanding,
  BattleMemberScore,
  BattleSeasonSummary,
  BattleSeedRank,
  BattleTeamStanding,
  BattleTieBreakerPeer,
  BottomUpDaySummary,
  BottomUpLineupDoc,
  BottomUpMaskedTeamStanding,
  BottomUpMemberStanding,
  BottomUpRepEntry,
  BottomUpTeamStanding,
  OfficialMainDrawEntry,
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

export const DEFAULT_PRIZE_POSTER_URL = '/assets/aistudio/image_2c0b4799.png';

/** Post-multiplier daily cap: min(round(rawSteps * multiplier), 15,000) */
export const BATTLE_DAILY_EFFECTIVE_CAP = 15000;
/** Backward-compatible alias */
export const BATTLE_DAILY_RAW_CAP = BATTLE_DAILY_EFFECTIVE_CAP;

/** Main Event yesterday backfill cutoff & Bottom-Up lineup auto-lock: 09:00 AM GMT+7 */
export const BATTLE_YESTERDAY_CUTOFF_HOUR = 9;

export const DEMO_RANK_POINTS = [4, 3, 2, 1] as const;
export const MAIN_RANK_POINTS = [20, 15, 10] as const;
export const BOTTOM_UP_RANK_POINTS = [6, 4, 2] as const;

export const DEFAULT_DEMO_UNLOCK_DAYS = [3, 6, 9, 10];
export const DEFAULT_MAIN_UNLOCK_DAYS = [3, 6, 9, 12, 15, 18, 21, 24];

/** Canonical 17 existing accounts on Firestore (Peter Nguyen preserved intact!) */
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
  'Peter Nguyen',
  'Ryan',
  'Tin',
  'Toàn',
  'Tracy',
  'Wendy',
] as const;

export interface SeededRosterCandidate {
  id: string;
  name: string;
  displayName: string;
  teamId: string;
  teamNum: number;
  seedRank: BattleSeedRank;
  gender: 'M' | 'F';
  maritalStatus: 'single' | 'married';
  teamMultiplier: number;
  squad: 'cyan' | 'magenta' | 'green';
  chartColor: string;
}

/**
 * Official Main Event Draw Roster (28/12/2026 – 20/01/2027) — 21 Members (3 Teams × 7 Members)
 * Team 1 (main_1, #00ADE3): Thunders (Lôi Vũ)
 * Team 2 (main_2, #E10E75): Big Foot (Chân To)
 * Team 3 (main_3, #8FC341): All Legs Clan (Toàn Chân Giáo)
 */
export const OFFICIAL_MAIN_EVENT_DRAW: ReadonlyArray<OfficialMainDrawEntry> = [
  // ⚡ TEAM 1 (team_1 / main_1 — #00ADE3): Thunders (Lôi Vũ)
  { canonicalName: 'Luis Ngo', teamId: 'main_1', teamNum: 1, seedRank: 'A', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Ryan', teamId: 'main_1', teamNum: 1, seedRank: 'B', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Mia', teamId: 'main_1', teamNum: 1, seedRank: 'C', gender: 'F', maritalStatus: 'single', teamMultiplier: 1.3 },
  { canonicalName: 'Lucy', teamId: 'main_1', teamNum: 1, seedRank: 'C', gender: 'F', maritalStatus: 'married', teamMultiplier: 1.6 },
  { canonicalName: 'Jack', teamId: 'main_1', teamNum: 1, seedRank: 'D', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Charlie', teamId: 'main_1', teamNum: 1, seedRank: 'D', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Toàn Ròm', teamId: 'main_1', teamNum: 1, seedRank: 'E', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },

  // 🦶 TEAM 2 (team_2 / main_2 — #E10E75): Big Foot (Chân To)
  { canonicalName: 'Leon', teamId: 'main_2', teamNum: 2, seedRank: 'A', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Lewan', teamId: 'main_2', teamNum: 2, seedRank: 'B', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Brian', teamId: 'main_2', teamNum: 2, seedRank: 'C', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Tin', teamId: 'main_2', teamNum: 2, seedRank: 'C', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Kent', teamId: 'main_2', teamNum: 2, seedRank: 'D', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Tracy Le', teamId: 'main_2', teamNum: 2, seedRank: 'D', gender: 'F', maritalStatus: 'married', teamMultiplier: 1.6 },
  { canonicalName: 'Richard', teamId: 'main_2', teamNum: 2, seedRank: 'E', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },

  // ☯️ TEAM 3 (team_3 / main_3 — #8FC341): All Legs Clan (Toàn Chân Giáo)
  { canonicalName: 'Peter Nguyen', teamId: 'main_3', teamNum: 3, seedRank: 'A', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Albert', teamId: 'main_3', teamNum: 3, seedRank: 'B', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Alex', teamId: 'main_3', teamNum: 3, seedRank: 'C', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Wendy', teamId: 'main_3', teamNum: 3, seedRank: 'C', gender: 'F', maritalStatus: 'married', teamMultiplier: 1.6 },
  { canonicalName: 'Peppy', teamId: 'main_3', teamNum: 3, seedRank: 'D', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Noah', teamId: 'main_3', teamNum: 3, seedRank: 'D', gender: 'M', maritalStatus: 'single', teamMultiplier: 1 },
  { canonicalName: 'Hannah', teamId: 'main_3', teamNum: 3, seedRank: 'E', gender: 'F', maritalStatus: 'married', teamMultiplier: 1.6 },
];

/** Strictly additive accounts (Charlie, Kent, Richard + 21st member Leon — zero duplicates!) */
export const MISSING_4_ACCOUNTS: ReadonlyArray<SeededRosterCandidate> = [
  {
    id: 'charlie',
    name: 'Charlie',
    displayName: 'Charlie',
    teamId: 'main_1',
    teamNum: 1,
    seedRank: 'D',
    gender: 'M',
    maritalStatus: 'single',
    teamMultiplier: 1.0,
    squad: 'cyan',
    chartColor: '#00ADE3',
  },
  {
    id: 'kent',
    name: 'Kent',
    displayName: 'Kent',
    teamId: 'main_2',
    teamNum: 2,
    seedRank: 'D',
    gender: 'M',
    maritalStatus: 'single',
    teamMultiplier: 1.0,
    squad: 'magenta',
    chartColor: '#E10E75',
  },
  {
    id: 'richard',
    name: 'Richard',
    displayName: 'Richard',
    teamId: 'main_2',
    teamNum: 2,
    seedRank: 'E',
    gender: 'M',
    maritalStatus: 'single',
    teamMultiplier: 1.0,
    squad: 'magenta',
    chartColor: '#E10E75',
  },
  {
    id: 'leon',
    name: 'Leon',
    displayName: 'Leon',
    teamId: 'main_2',
    teamNum: 2,
    seedRank: 'A',
    gender: 'M',
    maritalStatus: 'single',
    teamMultiplier: 1.0,
    squad: 'magenta',
    chartColor: '#E10E75',
  },
];

/** Backward-compatible alias */
export const MISSING_3_ACCOUNTS = MISSING_4_ACCOUNTS;

const SEEDED_NEW_NAMES_SET = new Set(['charlie', 'kent', 'richard', 'leon']);

/** Identify seeded Team Battle accounts (Charlie, Kent, Richard, Leon) for "Mới" badge display */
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
export function isPureSystemAdmin(
  member: Pick<Member, 'id' | 'name' | 'accessRole'> | null | undefined
): boolean {
  if (!member) return false;
  return member.id === ADMIN_SYS_ID;
}

/**
 * Match a canonical roster name (e.g. 'Toàn', 'Peter Nguyen') against an existing Firestore Member
 * without ever creating duplicate accounts or renaming Peter Nguyen.
 */
export function matchesCanonicalRosterName(memberName: string, canonicalName: string): boolean {
  const normMember = normalizePlayerName(memberName);
  const normTarget = normalizePlayerName(canonicalName);
  if (!normMember || !normTarget) return false;
  if (normMember === normTarget) return true;

  // Special canonical mapping for Toàn / Toàn Ròm (never duplicate as BaoToan)
  if (normTarget === 'toan' || normTarget === 'toan rom') {
    return (
      normMember === 'toan' ||
      normMember === 'toan rom' ||
      normMember === 'baotoan' ||
      normMember === 'bao toan' ||
      normMember.startsWith('toan ')
    );
  }

  // Exact first-token match (e.g., "Peter Nguyen" ↔ "Peter", "Luis Ngo" ↔ "Luis", "Tracy Le" ↔ "Tracy")
  const memberFirst = normMember.split(' ')[0];
  const targetFirst = normTarget.split(' ')[0];
  return memberFirst === targetFirst;
}

export function findMemberByCanonicalName(
  members: Member[],
  canonicalName: string
): Member | undefined {
  const playable = members.filter((m) => !isPureSystemAdmin(m));
  const normTarget = normalizePlayerName(canonicalName);
  const exact = playable.find((m) => normalizePlayerName(m.name) === normTarget);
  if (exact) return exact;
  return playable.find((m) => matchesCanonicalRosterName(m.name, canonicalName));
}

export function getOfficialMainDrawEntry(memberName: string): OfficialMainDrawEntry | undefined {
  return OFFICIAL_MAIN_EVENT_DRAW.find((entry) =>
    matchesCanonicalRosterName(memberName, entry.canonicalName)
  );
}

export const OFFICIAL_BATTLE_TEAM_META: Record<
  string,
  { name: string; color: string; slogan: string }
> = {
  team_1: { name: 'Happy Feets', color: '#00ADE3', slogan: 'Bước chân vui vẻ — Bền bỉ tới đích!' },
  team_2: { name: 'Hoàn Cảnh Tông', color: '#E10E75', slogan: 'Vượt mọi hoàn cảnh — Chẳng ngại đường xa!' },
  team_3: { name: 'Toàn Chân Giáo', color: '#8FC341', slogan: 'Nội công thâm hậu — Bước nào chắc bước nấy!' },
  team_4: { name: 'Baby Sharks', color: '#7F479B', slogan: 'Nhỏ mà có võ — Tốc độ đại dương!' },
  main_1: {
    name: 'Thunders (Lôi Vũ)',
    color: '#00ADE3',
    slogan: 'Nhanh như chớp — Bùng nổ từng bước chân!',
  },
  main_2: {
    name: 'Big Foot (Chân To)',
    color: '#E10E75',
    slogan: 'Bước chân khổng lồ — Đạp đổ mọi kỷ lục!',
  },
  main_3: {
    name: 'All Legs Clan (Toàn Chân Giáo)',
    color: '#8FC341',
    slogan: 'Nội công thâm hậu — Bước nào chắc bước nấy!',
  },
};

const LEGACY_PLACEHOLDER_TEAM_NAME_RE = /^team\s*[1-4](?:\s*\(main\))?$/i;

const LEGACY_PRE_DRAW_MAIN_NAMES: Record<string, string> = {
  main_1: 'happy feets',
  main_2: 'hoan canh tong',
  main_3: 'toan chan giao',
};

const DEFAULT_MAIN_ROSTER_BY_TEAM: Record<'main_1' | 'main_2' | 'main_3', string[]> = {
  main_1: OFFICIAL_MAIN_EVENT_DRAW.filter((e) => e.teamId === 'main_1').map((e) => e.canonicalName),
  main_2: OFFICIAL_MAIN_EVENT_DRAW.filter((e) => e.teamId === 'main_2').map((e) => e.canonicalName),
  main_3: OFFICIAL_MAIN_EVENT_DRAW.filter((e) => e.teamId === 'main_3').map((e) => e.canonicalName),
};

/**
 * Seamlessly upgrade legacy placeholder team names ("Team 1".."Team 4" / pre-draw Demo names on Main teams)
 * while strictly preserving any custom team Name, Color, and Slogan customized by Admin!
 */
export function normalizeOfficialTeamConfigs(
  teams: TeamBattleTeamConfig[]
): TeamBattleTeamConfig[] {
  return teams.map((team) => {
    const official = OFFICIAL_BATTLE_TEAM_META[team.id];
    if (!official) return team;
    const trimmedName = (team.name || '').trim();
    const normExisting = normalizePlayerName(trimmedName);
    const legacyMainName = LEGACY_PRE_DRAW_MAIN_NAMES[team.id];
    const shouldUpgradeName =
      !trimmedName ||
      LEGACY_PLACEHOLDER_TEAM_NAME_RE.test(trimmedName) ||
      (Boolean(legacyMainName) && normExisting === legacyMainName);
    const trimmedColor = (team.color || '').trim();
    const validColor = /^#[0-9a-fA-F]{6}$/.test(trimmedColor) ? trimmedColor : official.color;

    const defaultMainNames =
      team.id === 'main_1' || team.id === 'main_2' || team.id === 'main_3'
        ? DEFAULT_MAIN_ROSTER_BY_TEAM[team.id]
        : null;
    const hasRoster = (team.memberIds?.length || 0) > 0 || (team.memberNames?.length || 0) > 0;

    return {
      ...team,
      name: shouldUpgradeName ? official.name : trimmedName,
      color: validColor,
      slogan:
        shouldUpgradeName || typeof team.slogan !== 'string' || !team.slogan.trim()
          ? official.slogan
          : team.slogan,
      memberNames: !hasRoster && defaultMainNames ? [...defaultMainNames] : team.memberNames || [],
    };
  });
}

export function createDefaultDemoTeams(): TeamBattleTeamConfig[] {
  return [
    {
      id: 'team_1',
      name: 'Happy Feets',
      color: '#00ADE3',
      slogan: OFFICIAL_BATTLE_TEAM_META.team_1.slogan,
      memberNames: ['Ryan', 'Wendy', 'Brian', 'Jack', 'Charlie'],
      memberIds: [],
    },
    {
      id: 'team_2',
      name: 'Hoàn Cảnh Tông',
      color: '#E10E75',
      slogan: OFFICIAL_BATTLE_TEAM_META.team_2.slogan,
      memberNames: ['Luis', 'Lucy', 'Noah', 'Tracy', 'Toàn'],
      memberIds: [],
    },
    {
      id: 'team_3',
      name: 'Toàn Chân Giáo',
      color: '#8FC341',
      slogan: OFFICIAL_BATTLE_TEAM_META.team_3.slogan,
      memberNames: ['Albert', 'Hannah', 'Peter Nguyen', 'Peppy', 'Lewan'],
      memberIds: [],
    },
    {
      id: 'team_4',
      name: 'Baby Sharks',
      color: '#7F479B',
      slogan: OFFICIAL_BATTLE_TEAM_META.team_4.slogan,
      memberNames: ['Alex', 'Tin', 'Mia', 'Kent', 'Richard'],
      memberIds: [],
    },
  ];
}

export function createDefaultMainTeams(): TeamBattleTeamConfig[] {
  return [
    {
      id: 'main_1',
      name: OFFICIAL_BATTLE_TEAM_META.main_1.name,
      color: OFFICIAL_BATTLE_TEAM_META.main_1.color,
      slogan: OFFICIAL_BATTLE_TEAM_META.main_1.slogan,
      memberNames: [...DEFAULT_MAIN_ROSTER_BY_TEAM.main_1],
      memberIds: [],
    },
    {
      id: 'main_2',
      name: OFFICIAL_BATTLE_TEAM_META.main_2.name,
      color: OFFICIAL_BATTLE_TEAM_META.main_2.color,
      slogan: OFFICIAL_BATTLE_TEAM_META.main_2.slogan,
      memberNames: [...DEFAULT_MAIN_ROSTER_BY_TEAM.main_2],
      memberIds: [],
    },
    {
      id: 'main_3',
      name: OFFICIAL_BATTLE_TEAM_META.main_3.name,
      color: OFFICIAL_BATTLE_TEAM_META.main_3.color,
      slogan: OFFICIAL_BATTLE_TEAM_META.main_3.slogan,
      memberNames: [...DEFAULT_MAIN_ROSTER_BY_TEAM.main_3],
      memberIds: [],
    },
  ];
}

/**
 * Build the 3 official Main Event draw teams mapped cleanly onto live Firestore members
 * (preserving real display names like Peter Nguyen, Toàn Ròm, Luis Ngo, Tracy Le, Leon with zero duplicates).
 */
export function buildOfficialMainDrawTeams(members: Member[]): TeamBattleTeamConfig[] {
  const playable = members.filter((m) => !isPureSystemAdmin(m));
  const usedIds = new Set<string>();
  const teamIds: Array<'main_1' | 'main_2' | 'main_3'> = ['main_1', 'main_2', 'main_3'];

  return teamIds.map((teamId) => {
    const meta = OFFICIAL_BATTLE_TEAM_META[teamId];
    const entries = OFFICIAL_MAIN_EVENT_DRAW.filter((e) => e.teamId === teamId);
    const memberIds: string[] = [];
    const memberNames: string[] = [];

    for (const entry of entries) {
      const matched = findMemberByCanonicalName(
        playable.filter((m) => !usedIds.has(m.id)),
        entry.canonicalName
      );
      if (matched) {
        usedIds.add(matched.id);
        memberIds.push(matched.id);
        memberNames.push(matched.name);
      } else {
        memberNames.push(entry.canonicalName);
      }
    }

    return {
      id: teamId,
      name: meta.name,
      color: meta.color,
      slogan: meta.slogan,
      memberIds,
      memberNames,
    };
  });
}

export function createDefaultTeamBattleState(): TeamBattleStateConfig {
  return {
    mode: 'auto',
    activeStage: 'main',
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
    prizePosterUrl: DEFAULT_PRIZE_POSTER_URL,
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
      label: 'Main Event Chính Thức (28/12/2026 – 20/01/2027)',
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
  member: Pick<Member, 'id' | 'name' | 'teamMultiplier'>,
  config: TeamBattleStateConfig
): TeamBattleMultiplier {
  const custom = config.multipliersByMemberId?.[member.id];
  if (custom === 1 || custom === 1.3 || custom === 1.6) return custom;
  if (member.teamMultiplier === 1.6 || member.teamMultiplier === 1.3) {
    return member.teamMultiplier;
  }
  const norm = normalizePlayerName(member.name);
  const firstToken = norm.split(' ')[0];
  if (MARRIED_FEMALE_NAMES.has(norm) || MARRIED_FEMALE_NAMES.has(firstToken)) return 1.6;
  if (SINGLE_FEMALE_NAMES.has(norm) || SINGLE_FEMALE_NAMES.has(firstToken)) return 1.3;
  return 1;
}

/** Identify female runners for Giải 4 (Nữ Runner Xuất Sắc Wacom) */
export function isFemaleBattleMember(
  member: Pick<Member, 'id' | 'name' | 'gender' | 'teamMultiplier'>,
  config: TeamBattleStateConfig
): boolean {
  if (member.gender === 'F') return true;
  if (member.gender === 'M') return false;
  if (getMemberBattleMultiplier(member, config) > 1) return true;
  const norm = normalizePlayerName(member.name);
  const firstToken = norm.split(' ')[0];
  return (
    MARRIED_FEMALE_NAMES.has(norm) ||
    MARRIED_FEMALE_NAMES.has(firstToken) ||
    SINGLE_FEMALE_NAMES.has(norm) ||
    SINGLE_FEMALE_NAMES.has(firstToken)
  );
}

export function getMultiplierBadgeText(multiplier: TeamBattleMultiplier): string {
  if (multiplier === 1.6) return '×1.6 (Nữ đã kết hôn)';
  if (multiplier === 1.3) return '×1.3 (Nữ độc thân)';
  return '×1.0';
}

/**
 * Main Event Core Formula (POST-MULTIPLIER CAP):
 * `effectiveSteps = Math.min(Math.round(rawSteps * multiplier), 15000)`
 * Every member (male & female) contributes at most 15,000 effective steps/day to the team & individual awards.
 */
export function calculateBattleEffectiveSteps(
  rawSteps: number,
  multiplier: TeamBattleMultiplier
): { cappedSteps: number; effectiveSteps: number } {
  const safeRaw = Math.max(0, Math.round(rawSteps || 0));
  const multiplied = Math.round(safeRaw * multiplier);
  const effectiveSteps = Math.min(multiplied, BATTLE_DAILY_EFFECTIVE_CAP);
  return {
    cappedSteps: effectiveSteps,
    effectiveSteps,
  };
}

/**
 * Fog of War rule:
 * - Demo: unlocked on Day 3, 6, 9, 10 (or after stage end)
 * - Main: unlocked on Day 3, 6, 9, 12, 15, 18, 21, 24 (30/12, 02/01, 05/01, 08/01, 11/01, 14/01, 17/01, 20/01)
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
 * Yesterday backfill & 09:00 AM GMT+7 cutoff rule (plus Final Day hard lock).
 * - Before 09:00 AM: `allowYesterdayForEvent = true` -> `isValidForTeamScore = true`
 * - At/After 09:00 AM: `allowYesterdayForEvent = false` -> `isValidForTeamScore = false`
 *   (still saves to personal `dailyLogs` for Tab Tiến Độ, excluded from Team Battle scoring!)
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
      cutoffLabel: 'Nộp bù hôm qua mở đến 09:00 AM',
      reason:
        'Ảnh hôm qua nộp trước 09:00 AM (GMT+7) được gắn cờ hợp lệ và tính đầy đủ vào điểm Đội Chính & Trận Phụ Bottom-Up ngày hôm qua.',
    };
  }

  return {
    allowYesterdayForEvent: false,
    isFinalEventDay: false,
    cutoffLabel: 'Đã chốt điểm đội hôm qua lúc 09:00 AM',
    reason:
      'Đã qua 09:00 AM — ảnh nộp bù hôm qua vẫn lưu vào Tab Tiến Độ cá nhân nhưng KHÔNG cộng vào điểm Đội Team Battle (isValidForTeamScore: false).',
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
 * Assign rank points for daily team matches (Main 7v7v7 & Bottom-Up 4v4v4):
 * - 0 effective steps -> unranked (rank 0, 0 pts)
 * - Primary sort: totalEffectiveSteps DESC
 * - Sole Tie-Breaker: uncapped totalRawSteps DESC (only ties if BOTH totalEff AND totalRaw match)
 */
function scoreTeamsByTable(
  rows: Array<{ teamId: string; totalEff: number; totalRaw: number }>,
  pointsTable: readonly number[]
): Map<string, { pts: number; rank: number; tieBreakerApplied: boolean }> {
  const result = new Map<string, { pts: number; rank: number; tieBreakerApplied: boolean }>();
  rows.forEach((r) => result.set(r.teamId, { pts: 0, rank: 0, tieBreakerApplied: false }));

  const active = rows
    .filter((r) => r.totalEff > 0)
    .sort((a, b) => b.totalEff - a.totalEff || b.totalRaw - a.totalRaw);

  // Flag teams belonging to an identical totalEff group whose ranks were separated by totalRaw
  const effGroups = new Map<number, Array<{ teamId: string; totalRaw: number }>>();
  for (const row of active) {
    const list = effGroups.get(row.totalEff) ?? [];
    list.push({ teamId: row.teamId, totalRaw: row.totalRaw });
    effGroups.set(row.totalEff, list);
  }
  const tieBrokenTeamIds = new Set<string>();
  effGroups.forEach((group) => {
    if (group.length >= 2) {
      const distinctRaws = new Set(group.map((g) => g.totalRaw));
      if (distinctRaws.size >= 2) {
        group.forEach((g) => tieBrokenTeamIds.add(g.teamId));
      }
    }
  });

  let prevEff: number | null = null;
  let prevRaw: number | null = null;
  let tiedIdx = 0;
  active.forEach((row, idx) => {
    if (
      prevEff === null ||
      prevRaw === null ||
      row.totalEff < prevEff ||
      row.totalRaw < prevRaw
    ) {
      tiedIdx = idx;
      prevEff = row.totalEff;
      prevRaw = row.totalRaw;
    }
    const pts = pointsTable[Math.min(tiedIdx, pointsTable.length - 1)] ?? 0;
    result.set(row.teamId, {
      pts,
      rank: tiedIdx + 1,
      tieBreakerApplied: tieBrokenTeamIds.has(row.teamId),
    });
  });

  return result;
}

/**
 * Compute dynamic Bottom-Up 4v4v4 lineup (Rank 4 -> Rank 7 of each team) based on day D - 1 effectiveSteps.
 */
export function computeBottomUpLineupFromSourceDay(params: {
  teams: Array<TeamBattleTeamConfig & { resolvedMembers: Member[] }>;
  getMemberDayCalc: (
    m: Member,
    dk: string
  ) => { raw: number; cappedSteps: number; multiplier: TeamBattleMultiplier; effectiveSteps: number };
  sourceDateKey: string;
}): Record<string, BottomUpRepEntry[]> {
  const { teams, getMemberDayCalc, sourceDateKey } = params;
  const result: Record<string, BottomUpRepEntry[]> = {};

  for (const team of teams) {
    const scored = team.resolvedMembers.map((m) => {
      const calc = getMemberDayCalc(m, sourceDateKey);
      return { member: m, eff: calc.effectiveSteps, raw: calc.raw };
    });
    // Sort descending by effectiveSteps(D - 1), tie-break by rawSteps desc then name asc
    scored.sort(
      (a, b) => b.eff - a.eff || b.raw - a.raw || a.member.name.localeCompare(b.member.name, 'vi')
    );

    // Take Rank 4 -> Rank 7 (indices 3..6). If team has <= 4 members, fallback cleanly.
    const startIdx = scored.length >= 7 ? 3 : Math.max(0, scored.length - 4);
    const reps = scored.slice(startIdx, startIdx + 4).map((entry, idx) => ({
      memberId: entry.member.id,
      name: entry.member.name,
      prevDayRank: startIdx + idx + 1,
      prevDayEffectiveSteps: entry.eff,
    }));
    result[team.id] = reps;
  }

  return result;
}

/**
 * Compute full Team Battle standings:
 * - Main Match: 20 / 15 / 10 (Main Event) or 4 / 3 / 2 / 1 (Demo), 0 steps = 0 points
 * - Bottom-Up Side Match (4v4v4): +6 / +4 / +2 starting Day 2 (2026-12-29) in Main Event
 * - Respects `log.isValidForTeamScore !== false` (post-09:00 AM yesterday backfills excluded from team battle)
 * - Post-multiplier 15,000 cap: `min(round(rawSteps * multiplier), 15000)`
 * - Computes all 5 official individual awards on cumulative capped `effectiveSteps`
 */
export function computeBattleStandings(params: {
  config: TeamBattleStateConfig;
  stage: TeamBattleStage;
  members: Member[];
  logs: FirestoreDailyLogDoc[];
  selectedDateKey: string; // specific dateKey OR 'ALL' for full season
  todayDateKey: string;
  currentHour?: number;
  persistedBottomUpLineups?: Record<string, BottomUpLineupDoc>;
}): {
  dayStandings: BattleTeamStanding[];
  seasonStandings: BattleTeamStanding[];
  dailyMvps: BattleDailyMvp[];
  seasonSummary: BattleSeasonSummary;
  bottomUpDay: BottomUpDaySummary;
  computedLineupForToday: Record<string, BottomUpRepEntry[]> | null;
  availableDates: string[];
  lockedDateKey: string | null;
} {
  const {
    config,
    stage,
    members,
    logs,
    selectedDateKey,
    todayDateKey,
    currentHour = 12,
    persistedBottomUpLineups = {},
  } = params;
  const bounds = getStageDateBounds(config, stage);
  const availableDates = enumerateDateKeys(bounds.startDate, bounds.endDate);
  const teams = resolveTeamsWithMembers(config, stage, members);
  const mainPointsTable = stage === 'main' ? MAIN_RANK_POINTS : DEMO_RANK_POINTS;
  const memberById = new Map(members.map((m) => [m.id, m]));

  // Build map: `${userId}_${logDate}` -> rawSteps (ONLY logs valid for Team Battle scoring!)
  const rawStepsMap = new Map<string, number>();
  for (const log of logs) {
    if (!log.userId || !log.logDate) continue;
    // Exclude late yesterday backfills submitted >= 09:00 AM next day
    if (log.isValidForTeamScore === false) continue;
    const key = `${log.userId}_${log.logDate}`;
    const prev = rawStepsMap.get(key) ?? 0;
    const val = Math.max(0, Number(log.steps) || 0);
    if (val > prev) rawStepsMap.set(key, val);
  }
  // Overlay live todaySteps from `members` so UI reflects today's submissions instantaneously
  for (const m of members) {
    if (isPureSystemAdmin(m)) continue;
    const key = `${m.id}_${todayDateKey}`;
    const prev = rawStepsMap.get(key) ?? 0;
    if (m.todaySteps > prev) {
      rawStepsMap.set(key, m.todaySteps);
    }
  }

  const getMemberDayCalc = (m: Member, dk: string) => {
    const raw = rawStepsMap.get(`${m.id}_${dk}`) ?? 0;
    const mult = getMemberBattleMultiplier(m, config);
    const { cappedSteps, effectiveSteps } = calculateBattleEffectiveSteps(raw, mult);
    return { raw, cappedSteps, multiplier: mult, effectiveSteps };
  };

  const cumulativeMainPtsByTeam = new Map<string, number>();
  const cumulativeBottomUpPtsByTeam = new Map<string, number>();
  const cumulativeEffByTeam = new Map<string, number>();
  const cumulativeRawByTeam = new Map<string, number>();
  const cumulativeMemberEff = new Map<string, number>();
  const cumulativeMemberRaw = new Map<string, number>();
  const dayMainPtsByDateAndTeam = new Map<string, Map<string, number>>();
  const dayMainTieBreakByDateAndTeam = new Map<string, Map<string, boolean>>();
  const dayBottomUpPtsByDateAndTeam = new Map<string, Map<string, number>>();
  const dayBottomUpTieBreakByDateAndTeam = new Map<string, Map<string, boolean>>();
  const bottomUpSummaryByDate = new Map<string, BottomUpDaySummary>();

  teams.forEach((t) => {
    cumulativeMainPtsByTeam.set(t.id, 0);
    cumulativeBottomUpPtsByTeam.set(t.id, 0);
    cumulativeEffByTeam.set(t.id, 0);
    cumulativeRawByTeam.set(t.id, 0);
  });

  // In test_live mode when todayDateKey is outside the calendar range, still include todayDateKey
  const scoringDates =
    config.mode === 'test_live' && !availableDates.includes(todayDateKey)
      ? [...availableDates.filter((d) => d <= todayDateKey), todayDateKey]
      : availableDates.filter((d) => d <= todayDateKey);

  // Official 09:00 AM Lock Cutoff for Season Total Points:
  // - Never fold provisional todayPoints into seasonTotalPoints.
  // - A date `d` is officially locked only after 09:00 AM GMT+7 the next morning (or once stage ended).
  const yesterdayDateKey = getPreviousDateKey(todayDateKey);
  const twoDaysAgoDateKey = getPreviousDateKey(yesterdayDateKey);
  let lockedDateKey: string | null = null;
  if (todayDateKey > bounds.endDate) {
    lockedDateKey = bounds.endDate;
  } else {
    const candidateLocked =
      currentHour >= BATTLE_YESTERDAY_CUTOFF_HOUR ? yesterdayDateKey : twoDaysAgoDateKey;
    if (candidateLocked >= bounds.startDate) {
      lockedDateKey = candidateLocked > bounds.endDate ? bounds.endDate : candidateLocked;
    }
  }

  const buildBottomUpForDate = (dk: string): BottomUpDaySummary => {
    const sourceDateKey = getPreviousDateKey(dk);
    if (stage !== 'main') {
      return {
        dateKey: dk,
        sourceDateKey,
        isApplicableStage: false,
        isOpeningDay: false,
        isWaitingForLock: false,
        isPersisted: false,
        teams: [],
      };
    }

    if (dk <= bounds.startDate) {
      return {
        dateKey: dk,
        sourceDateKey,
        isApplicableStage: true,
        isOpeningDay: true,
        isWaitingForLock: false,
        isPersisted: false,
        teams: [],
      };
    }

    const persisted = persistedBottomUpLineups[dk];
    const isWaitingForLock =
      dk === todayDateKey && currentHour < BATTLE_YESTERDAY_CUTOFF_HOUR && !persisted;

    const lineupByTeam =
      persisted?.teams && Object.keys(persisted.teams).length > 0
        ? persisted.teams
        : computeBottomUpLineupFromSourceDay({
            teams,
            getMemberDayCalc,
            sourceDateKey,
          });

    const teamDrafts = teams.map((t) => {
      const reps = lineupByTeam[t.id] || [];
      const memberRows: BottomUpMemberStanding[] = reps
        .map((rep): BottomUpMemberStanding | null => {
          const liveMember =
            memberById.get(rep.memberId) ||
            t.resolvedMembers.find((m) => m.id === rep.memberId);
          if (!liveMember) return null;
          const calc = getMemberDayCalc(liveMember, dk);
          return {
            memberId: liveMember.id,
            name: liveMember.name,
            avatarUrl: liveMember.avatarUrl,
            avatarColor: liveMember.avatarColor,
            initials: liveMember.initials,
            multiplier: calc.multiplier,
            prevDayRank: rep.prevDayRank,
            dayEffectiveSteps: calc.effectiveSteps,
            dayRawSteps: calc.raw,
          };
        })
        .filter((x): x is BottomUpMemberStanding => x !== null)
        .sort((a, b) => a.prevDayRank - b.prevDayRank);

      const totalEff = memberRows.reduce((sum, r) => sum + r.dayEffectiveSteps, 0);
      const totalRaw = memberRows.reduce((sum, r) => sum + r.dayRawSteps, 0);
      return {
        team: t,
        members: memberRows,
        totalEff,
        totalRaw,
      };
    });

    const bonusMap = isWaitingForLock
      ? new Map(teams.map((t) => [t.id, { pts: 0, rank: 0, tieBreakerApplied: false }]))
      : scoreTeamsByTable(
          teamDrafts.map((d) => ({ teamId: d.team.id, totalEff: d.totalEff, totalRaw: d.totalRaw })),
          BOTTOM_UP_RANK_POINTS
        );

    const buTeams: BottomUpTeamStanding[] = teamDrafts
      .map((d) => {
        const scored = bonusMap.get(d.team.id) || { pts: 0, rank: 0, tieBreakerApplied: false };
        return {
          teamId: d.team.id,
          teamName: d.team.name,
          teamColor: d.team.color,
          teamSlogan: d.team.slogan,
          rank: scored.rank,
          bonusPoints: scored.pts,
          totalEffectiveSteps: d.totalEff,
          totalRawSteps: d.totalRaw,
          tieBreakerApplied: scored.tieBreakerApplied,
          members: d.members,
        };
      })
      .sort(
        (a, b) =>
          b.bonusPoints - a.bonusPoints ||
          b.totalEffectiveSteps - a.totalEffectiveSteps ||
          b.totalRawSteps - a.totalRawSteps ||
          a.teamName.localeCompare(b.teamName, 'vi')
      );

    return {
      dateKey: dk,
      sourceDateKey,
      isApplicableStage: true,
      isOpeningDay: false,
      isWaitingForLock,
      isPersisted: Boolean(persisted),
      teams: buTeams,
    };
  };

  for (const dk of scoringDates) {
    const dayTotals = teams.map((t) => {
      let teamEff = 0;
      let teamRaw = 0;
      for (const m of t.resolvedMembers) {
        const calc = getMemberDayCalc(m, dk);
        teamEff += calc.effectiveSteps;
        teamRaw += calc.raw;
        cumulativeMemberEff.set(m.id, (cumulativeMemberEff.get(m.id) ?? 0) + calc.effectiveSteps);
        cumulativeMemberRaw.set(m.id, (cumulativeMemberRaw.get(m.id) ?? 0) + calc.raw);
      }
      cumulativeEffByTeam.set(t.id, (cumulativeEffByTeam.get(t.id) ?? 0) + teamEff);
      cumulativeRawByTeam.set(t.id, (cumulativeRawByTeam.get(t.id) ?? 0) + teamRaw);
      return { teamId: t.id, totalEff: teamEff, totalRaw: teamRaw };
    });

    const isDateOfficiallyLocked = lockedDateKey !== null && dk <= lockedDateKey;

    // Main Match points (20/15/10 in Main Event, 4/3/2/1 in Demo; 0 steps = 0 pts; tie-breaker = uncapped totalRaw)
    const mainScored = scoreTeamsByTable(dayTotals, mainPointsTable);
    const mainPtsForDate = new Map<string, number>();
    const mainTbForDate = new Map<string, boolean>();
    mainScored.forEach((val, teamId) => {
      mainPtsForDate.set(teamId, val.pts);
      mainTbForDate.set(teamId, val.tieBreakerApplied);
      if (isDateOfficiallyLocked) {
        cumulativeMainPtsByTeam.set(teamId, (cumulativeMainPtsByTeam.get(teamId) ?? 0) + val.pts);
      }
    });
    dayMainPtsByDateAndTeam.set(dk, mainPtsForDate);
    dayMainTieBreakByDateAndTeam.set(dk, mainTbForDate);

    // Bottom-Up Side Match (+6/+4/+2 starting Day 2 in Main Event; tie-breaker = uncapped 4-rep rawSteps)
    const buSummary = buildBottomUpForDate(dk);
    bottomUpSummaryByDate.set(dk, buSummary);
    const buPtsForDate = new Map<string, number>();
    const buTbForDate = new Map<string, boolean>();
    teams.forEach((t) => {
      buPtsForDate.set(t.id, 0);
      buTbForDate.set(t.id, false);
    });
    for (const bt of buSummary.teams) {
      buPtsForDate.set(bt.teamId, bt.bonusPoints);
      buTbForDate.set(bt.teamId, bt.tieBreakerApplied);
      if (isDateOfficiallyLocked) {
        cumulativeBottomUpPtsByTeam.set(
          bt.teamId,
          (cumulativeBottomUpPtsByTeam.get(bt.teamId) ?? 0) + bt.bonusPoints
        );
      }
    }
    dayBottomUpPtsByDateAndTeam.set(dk, buPtsForDate);
    dayBottomUpTieBreakByDateAndTeam.set(dk, buTbForDate);
  }

  const buildStandingsForScope = (scopeDate: string | 'ALL'): BattleTeamStanding[] => {
    const rawRows = teams.map((t) => {
      const palette = TEAM_SEGMENT_PALETTES[t.id] || TEAM_SEGMENT_PALETTES.team_1;
      const memberScores: BattleMemberScore[] = t.resolvedMembers.map((m) => {
        const mult = getMemberBattleMultiplier(m, config);
        const femaleFlag = isFemaleBattleMember(m, config);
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
            cappedSteps: eff,
            multiplier: mult,
            effectiveSteps: eff,
            contributionPct: 0,
            segmentColor: palette[0],
            isFemale: femaleFlag,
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
          isFemale: femaleFlag,
        };
      });

      // Sort descending: primary effectiveSteps, tie-breaker uncapped rawSteps DESC
      memberScores.sort(
        (a, b) =>
          b.effectiveSteps - a.effectiveSteps ||
          b.rawSteps - a.rawSteps ||
          a.name.localeCompare(b.name)
      );
      const totalEff = memberScores.reduce((acc, s) => acc + s.effectiveSteps, 0);
      const totalRaw = memberScores.reduce((acc, s) => acc + s.rawSteps, 0);
      memberScores.forEach((s, idx) => {
        s.contributionPct = totalEff > 0 ? Math.round((s.effectiveSteps / totalEff) * 100) : 0;
        s.segmentColor = palette[idx % palette.length];
      });

      const cumMainPts = cumulativeMainPtsByTeam.get(t.id) ?? 0;
      const cumBuPts = cumulativeBottomUpPtsByTeam.get(t.id) ?? 0;
      const cumTotalPts = cumMainPts + cumBuPts;

      const dayMainPts =
        scopeDate === 'ALL'
          ? cumMainPts
          : dayMainPtsByDateAndTeam.get(scopeDate)?.get(t.id) ?? 0;
      const dayBuPts =
        scopeDate === 'ALL'
          ? cumBuPts
          : dayBottomUpPtsByDateAndTeam.get(scopeDate)?.get(t.id) ?? 0;
      const dayTotalPts = dayMainPts + dayBuPts;
      const dayMainTb =
        scopeDate === 'ALL'
          ? false
          : Boolean(dayMainTieBreakByDateAndTeam.get(scopeDate)?.get(t.id));
      const dayBuTb =
        scopeDate === 'ALL'
          ? false
          : Boolean(dayBottomUpTieBreakByDateAndTeam.get(scopeDate)?.get(t.id));

      const todayMainPts = dayMainPtsByDateAndTeam.get(todayDateKey)?.get(t.id) ?? 0;
      const todayBuPts = dayBottomUpPtsByDateAndTeam.get(todayDateKey)?.get(t.id) ?? 0;
      const todayTotalPts = todayMainPts + todayBuPts;

      return {
        teamId: t.id,
        teamName: t.name,
        teamColor: t.color,
        teamSlogan: t.slogan,
        rank: 1,
        dayEffectiveSteps: totalEff,
        dayRawSteps: totalRaw,
        dayMainPoints: dayMainPts,
        dayBottomUpPoints: dayBuPts,
        dayRankPoints: dayTotalPts,
        dayMainTieBreakerApplied: dayMainTb,
        dayBottomUpTieBreakerApplied: dayBuTb,
        cumulativeEffectiveSteps: cumulativeEffByTeam.get(t.id) ?? 0,
        cumulativeRawSteps: cumulativeRawByTeam.get(t.id) ?? 0,
        cumulativeMainPoints: cumMainPts,
        cumulativeBottomUpPoints: cumBuPts,
        cumulativeRankPoints: cumTotalPts,
        todayMainPoints: todayMainPts,
        todayBottomUpPoints: todayBuPts,
        todayRankPoints: todayTotalPts,
        membersDescending: memberScores,
        memberCount: t.resolvedMembers.length,
        activeCount: memberScores.filter((s) => s.effectiveSteps > 0).length,
      };
    });

    rawRows.sort((a, b) =>
      scopeDate === 'ALL'
        ? b.cumulativeRankPoints - a.cumulativeRankPoints ||
          b.cumulativeEffectiveSteps - a.cumulativeEffectiveSteps ||
          b.cumulativeRawSteps - a.cumulativeRawSteps ||
          a.teamName.localeCompare(b.teamName)
        : b.dayRankPoints - a.dayRankPoints ||
          b.dayEffectiveSteps - a.dayEffectiveSteps ||
          b.dayRawSteps - a.dayRawSteps ||
          b.cumulativeRankPoints - a.cumulativeRankPoints ||
          a.teamName.localeCompare(b.teamName)
    );

    // Assign competition ranks (1, 2, 3...) ONLY to teams with > 0 steps/points; 0-step teams stay unranked (rank = 0 -> "—")
    let rankedCount = 0;
    let currentRank = 0;
    let prevPts: number | null = null;
    let prevSteps: number | null = null;
    let prevRaw: number | null = null;

    rawRows.forEach((r) => {
      const hasScore =
        scopeDate === 'ALL'
          ? r.cumulativeEffectiveSteps > 0 || r.cumulativeRankPoints > 0
          : r.dayEffectiveSteps > 0 || r.dayRankPoints > 0;
      if (!hasScore) {
        r.rank = 0;
        return;
      }

      rankedCount += 1;
      const scorePts = scopeDate === 'ALL' ? r.cumulativeRankPoints : r.dayRankPoints;
      const scoreSteps = scopeDate === 'ALL' ? r.cumulativeEffectiveSteps : r.dayEffectiveSteps;
      const scoreRaw = scopeDate === 'ALL' ? r.cumulativeRawSteps : r.dayRawSteps;
      const isTiedWithPrev =
        prevPts !== null &&
        prevSteps !== null &&
        prevRaw !== null &&
        scorePts === prevPts &&
        scoreSteps === prevSteps &&
        scoreRaw === prevRaw;

      if (!isTiedWithPrev) {
        currentRank = rankedCount;
        prevPts = scorePts;
        prevSteps = scoreSteps;
        prevRaw = scoreRaw;
      }
      r.rank = currentRank;
    });
    return rawRows;
  };

  const seasonStandings = buildStandingsForScope('ALL');
  const dayStandings = buildStandingsForScope(selectedDateKey);

  // Active Bottom-Up day summary (selected date, or today if 'ALL')
  const bottomUpTargetDate =
    selectedDateKey === 'ALL'
      ? todayDateKey <= bounds.endDate && todayDateKey >= bounds.startDate
        ? todayDateKey
        : scoringDates[scoringDates.length - 1] || bounds.startDate
      : selectedDateKey;
  const bottomUpDay =
    bottomUpSummaryByDate.get(bottomUpTargetDate) || buildBottomUpForDate(bottomUpTargetDate);

  const computedLineupForToday =
    stage === 'main' && todayDateKey > bounds.startDate && todayDateKey <= bounds.endDate
      ? computeBottomUpLineupFromSourceDay({
          teams,
          getMemberDayCalc,
          sourceDateKey: getPreviousDateKey(todayDateKey),
        })
      : null;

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
    (a, b) =>
      b.effectiveSteps - a.effectiveSteps ||
      b.rawSteps - a.rawSteps ||
      a.member.name.localeCompare(b.member.name)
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

  // =========================================================================
  // 5 OFFICIAL INDIVIDUAL AWARDS (Option 1 — Capped 15k/day + Sole Tie-Breaker Σ rawSteps)
  // =========================================================================
  // Main Event:
  //   - Champion Team: Rank #1 on Season Total Standings (09:00 AM locked seasonTotalPoints, tie-break team effectiveSteps)
  //   - Giải Đặc Biệt: Chiếc Giày Vàng Wacom — Top #1 sumEffectiveSteps INSIDE Champion Team (tie-break: Σ rawSteps)
  //   - Giải 1, 2, 3: Sống Lưng Vàng – Bạc – Đồng Wacom — Top 3 remaining players overall across all teams (excluding Golden Boot; tie-break: Σ rawSteps)
  //   - Giải 4: Nữ Runner Xuất Sắc Wacom — Top female excluding the 4 winners above (tie-break: Σ rawSteps)
  // Demo Stage: preserves Demo rules (Golden Boot = top on Champion team; Backbone = top from ranks 2,3,4).
  const allSeasonPlayers: Array<{ team: BattleTeamStanding; member: BattleMemberScore }> = [];
  for (const team of seasonStandings) {
    for (const m of team.membersDescending) {
      if (m.effectiveSteps <= 0) continue;
      allSeasonPlayers.push({ team, member: m });
    }
  }
  allSeasonPlayers.sort(
    (a, b) =>
      b.member.effectiveSteps - a.member.effectiveSteps ||
      b.member.rawSteps - a.member.rawSteps ||
      a.member.name.localeCompare(b.member.name)
  );

  let goldenBoot: BattleAwardWinner | null = null;
  let backboneAwards: BattleAwardWinner[] = [];
  let femaleBestRunner: BattleAwardWinner | null = null;

  const toAwardWinner = (
    entry: { team: BattleTeamStanding; member: BattleMemberScore },
    meta: { awardKey: BattleAwardWinner['awardKey']; title: string; subtitle?: string; emoji: string },
    candidatePool: Array<{ team: BattleTeamStanding; member: BattleMemberScore }>
  ): BattleAwardWinner => {
    const tiedPeers: BattleTieBreakerPeer[] = candidatePool
      .filter(
        (other) =>
          other.member.memberId !== entry.member.memberId &&
          other.member.effectiveSteps === entry.member.effectiveSteps &&
          entry.member.effectiveSteps > 0
      )
      .slice(0, 4)
      .map((other) => ({
        memberId: other.member.memberId,
        name: other.member.name,
        teamName: other.team.teamName,
        totalEffectiveSteps: other.member.effectiveSteps,
        totalRawSteps: other.member.rawSteps,
      }));

    return {
      awardKey: meta.awardKey,
      title: meta.title,
      subtitle: meta.subtitle,
      emoji: meta.emoji,
      memberId: entry.member.memberId,
      name: entry.member.name,
      avatarUrl: entry.member.avatarUrl,
      avatarColor: entry.member.avatarColor,
      initials: entry.member.initials,
      teamId: entry.team.teamId,
      teamName: entry.team.teamName,
      teamColor: entry.team.teamColor,
      teamRank: entry.team.rank,
      totalEffectiveSteps: entry.member.effectiveSteps,
      totalRawSteps: entry.member.rawSteps,
      tieBreakerApplied: tiedPeers.length > 0,
      tiedPeers: tiedPeers.length > 0 ? tiedPeers : undefined,
    };
  };

  if (stage === 'main') {
    const championTeam = seasonStandings.find(
      (team) =>
        team.rank === 1 && (team.cumulativeRankPoints > 0 || team.cumulativeEffectiveSteps > 0)
    );
    const championPool = championTeam
      ? allSeasonPlayers.filter((entry) => entry.team.teamId === championTeam.teamId)
      : [];
    const championTop = championPool[0];
    if (championTop) {
      goldenBoot = toAwardWinner(
        championTop,
        {
          awardKey: 'golden_boot',
          title: 'Chiếc Giày Vàng Wacom',
          subtitle: 'Người bước nhiều nhất thuộc Đội Vô Địch (Wacom chân dẻo)',
          emoji: '👟',
        },
        championPool
      );
    }

    const backbonePool = allSeasonPlayers.filter(
      (entry) => entry.member.memberId !== goldenBoot?.memberId
    );

    const backboneMeta: ReadonlyArray<{
      key: 'backbone_gold' | 'backbone_silver' | 'backbone_bronze';
      title: string;
      subtitle: string;
      emoji: string;
    }> = [
      {
        key: 'backbone_gold',
        title: 'Sống Lưng Vàng Wacom',
        subtitle: 'Giải 1 · Top 3 cá nhân xuất sắc nhất toàn giải',
        emoji: '🥇',
      },
      {
        key: 'backbone_silver',
        title: 'Sống Lưng Bạc Wacom',
        subtitle: 'Giải 2 · Top 3 cá nhân xuất sắc nhất toàn giải',
        emoji: '🥈',
      },
      {
        key: 'backbone_bronze',
        title: 'Sống Lưng Đồng Wacom',
        subtitle: 'Giải 3 · Top 3 cá nhân xuất sắc nhất toàn giải',
        emoji: '🥉',
      },
    ];

    backboneAwards = backbonePool.slice(0, 3).map((entry, idx) =>
      toAwardWinner(
        entry,
        {
          awardKey: backboneMeta[idx].key,
          title: backboneMeta[idx].title,
          subtitle: backboneMeta[idx].subtitle,
          emoji: backboneMeta[idx].emoji,
        },
        backbonePool
      )
    );

    const top4WinnerIds = new Set<string>([
      ...(goldenBoot ? [goldenBoot.memberId] : []),
      ...backboneAwards.map((a) => a.memberId),
    ]);

    const femalePool = allSeasonPlayers.filter(
      (entry) => entry.member.isFemale && !top4WinnerIds.has(entry.member.memberId)
    );
    const bestFemale = femalePool[0];
    if (bestFemale) {
      femaleBestRunner = toAwardWinner(
        bestFemale,
        {
          awardKey: 'female_best_runner',
          title: 'Nữ Runner Xuất Sắc Wacom',
          subtitle: 'Giải 4 · Nữ VĐV xuất sắc nhất ngoài 4 giải trên',
          emoji: '🌸',
        },
        femalePool
      );
    }
  } else {
    // Demo Stage logic preserved
    const championTeam = seasonStandings.find(
      (team) => team.rank === 1 && team.cumulativeEffectiveSteps > 0
    );
    if (championTeam && championTeam.membersDescending[0]?.effectiveSteps > 0) {
      const champPool = championTeam.membersDescending.map((member) => ({
        team: championTeam,
        member,
      }));
      goldenBoot = toAwardWinner(
        { team: championTeam, member: championTeam.membersDescending[0] },
        {
          awardKey: 'golden_boot',
          title: 'Chiếc giày vàng Wacom',
          subtitle: 'Golden Boot · Đội Vô Địch',
          emoji: '👟',
        },
        champPool
      );
    }

    const backboneCandidates = seasonStandings
      .filter((team) => team.teamId !== championTeam?.teamId && team.cumulativeEffectiveSteps > 0)
      .slice(0, 3)
      .map((team) => {
        const top = team.membersDescending[0];
        if (!top || top.effectiveSteps <= 0) return null;
        return { team, member: top };
      })
      .filter((x): x is { team: BattleTeamStanding; member: BattleMemberScore } => Boolean(x))
      .sort(
        (a, b) =>
          b.member.effectiveSteps - a.member.effectiveSteps ||
          b.member.rawSteps - a.member.rawSteps ||
          a.member.name.localeCompare(b.member.name)
      );

    const demoBackboneMeta = [
      { key: 'backbone_gold' as const, title: 'Sống lưng Vàng Wacom', emoji: '🥇' },
      { key: 'backbone_silver' as const, title: 'Sống lưng Bạc Wacom', emoji: '🥈' },
      { key: 'backbone_bronze' as const, title: 'Sống lưng Đồng Wacom', emoji: '🥉' },
    ];
    backboneAwards = backboneCandidates.slice(0, 3).map((entry, idx) =>
      toAwardWinner(
        entry,
        {
          awardKey: demoBackboneMeta[idx].key,
          title: demoBackboneMeta[idx].title,
          emoji: demoBackboneMeta[idx].emoji,
        },
        backboneCandidates
      )
    );
  }

  return {
    dayStandings,
    seasonStandings,
    dailyMvps,
    seasonSummary: {
      stage,
      stageLabel: bounds.label,
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      lockedDateKey,
      standings: seasonStandings,
      goldenBoot,
      backboneAwards,
      femaleBestRunner,
    },
    bottomUpDay,
    computedLineupForToday,
    availableDates,
    lockedDateKey,
  };
}

/**
 * Fog of War Data-Layer Sanitizer:
 * Strictly replaces rival teams' step counts (`dayEffectiveSteps`, `cumulativeEffectiveSteps`,
 * `rawSteps`, `cappedSteps`, `effectiveSteps`, `contributionPct`) with `null` and sorts rival
 * members alphabetically whenever `fogActive && !canSeeThroughFog`, guaranteeing opponent metrics
 * never reach UI component props or React DevTools on Fog days.
 */
export function maskStandingsForViewer(params: {
  standings: BattleTeamStanding[];
  fogActive: boolean;
  canSeeThroughFog: boolean;
  viewerTeamId: string | null;
}): BattleMaskedTeamStanding[] {
  const { standings, fogActive, canSeeThroughFog, viewerTeamId } = params;

  return standings.map((team) => {
    const isMasked = fogActive && !canSeeThroughFog && team.teamId !== viewerTeamId;
    if (isMasked) {
      const alphabeticalMembers = [...team.membersDescending]
        .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
        .map((m) => ({
          memberId: m.memberId,
          name: m.name,
          avatarUrl: m.avatarUrl,
          avatarColor: m.avatarColor,
          initials: m.initials,
          teamId: m.teamId,
          teamName: m.teamName,
          teamColor: m.teamColor,
          multiplier: m.multiplier,
          segmentColor: team.teamColor,
          rawSteps: null,
          cappedSteps: null,
          effectiveSteps: null,
          contributionPct: null,
          isMasked: true,
        }));

      return {
        teamId: team.teamId,
        teamName: team.teamName,
        teamColor: team.teamColor,
        teamSlogan: team.teamSlogan,
        rank: team.rank,
        isMasked: true,
        dayEffectiveSteps: null,
        dayRawSteps: null,
        dayMainPoints: team.dayMainPoints,
        dayBottomUpPoints: team.dayBottomUpPoints,
        dayRankPoints: team.dayRankPoints,
        dayMainTieBreakerApplied: team.dayMainTieBreakerApplied,
        dayBottomUpTieBreakerApplied: team.dayBottomUpTieBreakerApplied,
        cumulativeEffectiveSteps: null,
        cumulativeRawSteps: null,
        cumulativeMainPoints: team.cumulativeMainPoints,
        cumulativeBottomUpPoints: team.cumulativeBottomUpPoints,
        cumulativeRankPoints: team.cumulativeRankPoints,
        todayMainPoints: team.todayMainPoints,
        todayBottomUpPoints: team.todayBottomUpPoints,
        todayRankPoints: team.todayRankPoints,
        members: alphabeticalMembers,
        memberCount: team.memberCount,
        activeCount: null,
      };
    }

    return {
      teamId: team.teamId,
      teamName: team.teamName,
      teamColor: team.teamColor,
      teamSlogan: team.teamSlogan,
      rank: team.rank,
      isMasked: false,
      dayEffectiveSteps: team.dayEffectiveSteps,
      dayRawSteps: team.dayRawSteps,
      dayMainPoints: team.dayMainPoints,
      dayBottomUpPoints: team.dayBottomUpPoints,
      dayRankPoints: team.dayRankPoints,
      dayMainTieBreakerApplied: team.dayMainTieBreakerApplied,
      dayBottomUpTieBreakerApplied: team.dayBottomUpTieBreakerApplied,
      cumulativeEffectiveSteps: team.cumulativeEffectiveSteps,
      cumulativeRawSteps: team.cumulativeRawSteps,
      cumulativeMainPoints: team.cumulativeMainPoints,
      cumulativeBottomUpPoints: team.cumulativeBottomUpPoints,
      cumulativeRankPoints: team.cumulativeRankPoints,
      todayMainPoints: team.todayMainPoints,
      todayBottomUpPoints: team.todayBottomUpPoints,
      todayRankPoints: team.todayRankPoints,
      members: team.membersDescending.map((m) => ({
        memberId: m.memberId,
        name: m.name,
        avatarUrl: m.avatarUrl,
        avatarColor: m.avatarColor,
        initials: m.initials,
        teamId: m.teamId,
        teamName: m.teamName,
        teamColor: m.teamColor,
        multiplier: m.multiplier,
        segmentColor: m.segmentColor,
        rawSteps: m.rawSteps,
        cappedSteps: m.cappedSteps,
        effectiveSteps: m.effectiveSteps,
        contributionPct: m.contributionPct,
        isMasked: false,
      })),
      memberCount: team.memberCount,
      activeCount: team.activeCount,
    };
  });
}

/**
 * Fog of War Data-Layer Sanitizer for Bottom-Up 4v4v4 standings.
 * Always keeps the 4 representatives & Rank 4..7 + Bonus points public, while masking rival step counts (effective & raw) to `null`.
 */
export function maskBottomUpForViewer(params: {
  teams: BottomUpTeamStanding[];
  fogActive: boolean;
  canSeeThroughFog: boolean;
  viewerTeamId: string | null;
}): BottomUpMaskedTeamStanding[] {
  const { teams, fogActive, canSeeThroughFog, viewerTeamId } = params;
  return teams.map((team) => {
    const isMasked = fogActive && !canSeeThroughFog && team.teamId !== viewerTeamId;
    return {
      teamId: team.teamId,
      teamName: team.teamName,
      teamColor: team.teamColor,
      teamSlogan: team.teamSlogan,
      rank: team.rank,
      bonusPoints: team.bonusPoints,
      totalEffectiveSteps: isMasked ? null : team.totalEffectiveSteps,
      totalRawSteps: isMasked ? null : team.totalRawSteps,
      tieBreakerApplied: team.tieBreakerApplied,
      isMasked,
      members: team.members.map((m) => ({
        memberId: m.memberId,
        name: m.name,
        avatarUrl: m.avatarUrl,
        avatarColor: m.avatarColor,
        initials: m.initials,
        multiplier: m.multiplier,
        prevDayRank: m.prevDayRank,
        dayEffectiveSteps: isMasked ? null : m.dayEffectiveSteps,
        dayRawSteps: isMasked ? null : m.dayRawSteps,
        isMasked,
      })),
    };
  });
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
    if (log.isValidForTeamScore === false) continue;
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

  // Preserve Admin's existing custom main team names, colors, and slogans when re-drafting
  const baseTeams = normalizeOfficialTeamConfigs(
    config.mainTeams && config.mainTeams.length === 3
      ? config.mainTeams.map((t) => ({ ...t, memberIds: [], memberNames: [] }))
      : createDefaultMainTeams()
  );

  sorted.forEach((member, idx) => {
    const round = Math.floor(idx / 3);
    const posInRound = idx % 3;
    const teamIdx = round % 2 === 0 ? posInRound : 2 - posInRound;
    baseTeams[teamIdx].memberIds.push(member.id);
    baseTeams[teamIdx].memberNames.push(member.name);
  });

  return baseTeams;
}

export function formatCompactBattleSteps(steps: number): string {
  if (steps >= 100000) return `${(steps / 1000).toFixed(0)}k`;
  if (steps >= 1000) return `${(steps / 1000).toFixed(1)}k`;
  return String(steps);
}
