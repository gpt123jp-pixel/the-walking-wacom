import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  writeBatch,
} from 'firebase/firestore';
import { db, logFirestoreError, OperationType } from '../../lib/firebase';
import {
  fetchTeamDailyLogsForRange,
  FirestoreDailyLogDoc,
  FirestoreUserDoc,
  invalidateFirestoreReadCaches,
} from '../../lib/firestoreSync';
import { Member } from '../../types/wacom';
import {
  getDatesOfISOWeek,
  getISOWeekInfo,
  getISOWeeksInYear,
  getPreviousDateKey,
} from '../../utils/scoring';
import {
  ADMIN_SYS_ID,
  createDefaultTeamBattleState,
  DEFAULT_PRIZE_POSTER_URL,
  isPureSystemAdmin,
  matchesCanonicalRosterName,
  MISSING_4_ACCOUNTS,
  normalizeOfficialTeamConfigs,
  normalizePlayerName,
  OFFICIAL_BATTLE_TEAM_META,
  OFFICIAL_MAIN_EVENT_DRAW,
} from './rules';
import {
  BattleSeasonSummary,
  BattleTeamStanding,
  BottomUpLineupDoc,
  BottomUpRepEntry,
  TeamBattleMultiplier,
  TeamBattleStateConfig,
  TeamBattleTeamConfig,
} from './types';

const SYSTEM_CONFIG_COLLECTION = 'systemConfig';
const TEAM_BATTLE_DOC_ID = 'teamBattleState';
const BOTTOM_UP_LINEUPS_COLLECTION = 'bottomUpLineups';

/**
 * Subscribe in real time to `systemConfig/teamBattleState`.
 * Falls back gracefully to default config if document doesn't exist yet (zero data loss).
 */
export function subscribeTeamBattleState(
  onState: (config: TeamBattleStateConfig) => void
): Unsubscribe {
  if (!db) {
    onState(createDefaultTeamBattleState());
    return () => {};
  }

  const ref = doc(db, SYSTEM_CONFIG_COLLECTION, TEAM_BATTLE_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      const defaults = createDefaultTeamBattleState();
      if (!snap.exists()) {
        onState(defaults);
        return;
      }
      const data = snap.data() as Partial<TeamBattleStateConfig>;
      onState({
        ...defaults,
        ...data,
        prizePosterUrl:
          typeof data.prizePosterUrl === 'string' && data.prizePosterUrl.trim().length > 0
            ? data.prizePosterUrl.trim()
            : DEFAULT_PRIZE_POSTER_URL,
        demoTeams:
          Array.isArray(data.demoTeams) && data.demoTeams.length > 0
            ? normalizeOfficialTeamConfigs(data.demoTeams)
            : defaults.demoTeams,
        mainTeams:
          Array.isArray(data.mainTeams) && data.mainTeams.length > 0
            ? normalizeOfficialTeamConfigs(data.mainTeams)
            : defaults.mainTeams,
        multipliersByMemberId: data.multipliersByMemberId || {},
        customUnlockDayNumbers: {
          demo:
            Array.isArray(data.customUnlockDayNumbers?.demo) &&
            data.customUnlockDayNumbers.demo.length > 0
              ? data.customUnlockDayNumbers.demo
              : defaults.customUnlockDayNumbers.demo,
          main:
            Array.isArray(data.customUnlockDayNumbers?.main) &&
            data.customUnlockDayNumbers.main.length > 0
              ? data.customUnlockDayNumbers.main
              : defaults.customUnlockDayNumbers.main,
        },
      });
    },
    (err) => {
      logFirestoreError(err, OperationType.GET, 'systemConfig/teamBattleState');
      onState(createDefaultTeamBattleState());
    }
  );
}

/**
 * Persist Team Battle configuration changes to `systemConfig/teamBattleState` (merge-only).
 */
export async function saveTeamBattleState(
  patch: Partial<TeamBattleStateConfig>
): Promise<void> {
  if (!db) return;
  try {
    await setDoc(
      doc(db, SYSTEM_CONFIG_COLLECTION, TEAM_BATTLE_DOC_ID),
      {
        ...patch,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, 'systemConfig/teamBattleState');
    throw err;
  }
}

/**
 * Subscribe in real time to published daily Bottom-Up 4v4v4 lineups (`bottomUpLineups/*`).
 */
export function subscribeBottomUpLineups(
  onUpdate: (lineups: Record<string, BottomUpLineupDoc>) => void
): Unsubscribe {
  if (!db) {
    onUpdate({});
    return () => {};
  }

  return onSnapshot(
    collection(db, BOTTOM_UP_LINEUPS_COLLECTION),
    (snap) => {
      const next: Record<string, BottomUpLineupDoc> = {};
      snap.forEach((docSnap) => {
        const data = docSnap.data() as Partial<BottomUpLineupDoc>;
        const dateKey = data.dateKey || docSnap.id;
        if (!dateKey || !data.teams) return;
        next[dateKey] = {
          dateKey,
          sourceDateKey: data.sourceDateKey || getPreviousDateKey(dateKey),
          teams: data.teams,
          publishedAt: data.publishedAt,
        };
      });
      onUpdate(next);
    },
    (err) => {
      logFirestoreError(err, OperationType.LIST, BOTTOM_UP_LINEUPS_COLLECTION);
    }
  );
}

/**
 * Idempotently persist the 09:00 AM daily Bottom-Up 4v4v4 lineup to `bottomUpLineups/${dateKey}`.
 * Writes ONLY if the document does not exist yet (prevents overwriting locked lineups).
 */
export async function publishBottomUpLineupIfMissing(params: {
  dateKey: string;
  sourceDateKey: string;
  teams: Record<string, BottomUpRepEntry[]>;
  forceOverwrite?: boolean;
}): Promise<boolean> {
  if (!db) return false;
  const { dateKey, sourceDateKey, teams, forceOverwrite = false } = params;
  const hasAnyMember = Object.values(teams).some((arr) => arr.length > 0);
  if (!hasAnyMember) return false;

  const ref = doc(db, BOTTOM_UP_LINEUPS_COLLECTION, dateKey);
  try {
    if (!forceOverwrite) {
      const existing = await getDoc(ref);
      if (existing.exists()) return false;
    }

    const payload: BottomUpLineupDoc = {
      dateKey,
      sourceDateKey,
      teams,
      publishedAt: new Date().toISOString(),
    };
    await setDoc(ref, payload);
    return true;
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `${BOTTOM_UP_LINEUPS_COLLECTION}/${dateKey}`);
    return false;
  }
}

export interface RosterSeedResult {
  createdAdminSys: boolean;
  createdPlayers: string[];
  skippedExisting: string[];
  totalUsersAfterSeed: number;
}

/**
 * ADDITIVE-ONLY automatic & manual roster check (`ensureTeamBattleRosterSeeded`):
 * 1) Queries the live `users` collection from Cloud Firestore and normalizes every doc's
 *    `name` / `displayName` to diacritic-free lowercase to prevent duplicates.
 * 2) Strictly preserves ALL existing accounts (including Peter Nguyen, Toàn / Toàn Ròm) —
 *    NEVER overwrites displayName, totalPts, currentStreak, baseSteps, avatar, or PIN.
 * 3) Creates via `setDoc` ONLY the missing accounts among Charlie, Kent, Richard, Leon
 *    (21st member), plus dedicated Admin (`admin_sys`, teamId: 0).
 */
export async function ensureTeamBattleRosterSeeded(
  todayDateKey: string
): Promise<RosterSeedResult> {
  if (!db) {
    return {
      createdAdminSys: false,
      createdPlayers: [],
      skippedExisting: [],
      totalUsersAfterSeed: 0,
    };
  }

  let createdAdminSys = false;
  const createdPlayers: string[] = [];
  const skippedExisting: string[] = [];

  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    const existingIds = new Set<string>();
    const existingNormalizedNames = new Set<string>();

    usersSnap.forEach((docSnap) => {
      existingIds.add(docSnap.id.toLowerCase());
      const data = docSnap.data() as Partial<FirestoreUserDoc>;
      const candidates = [data.displayName, data.name].filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0
      );
      for (const raw of candidates) {
        const norm = raw
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
          .replace(/Đ/g, 'D')
          .trim()
          .toLowerCase()
          .replace(/\s+/g, ' ');
        if (norm) {
          existingNormalizedNames.add(norm);
          const firstToken = norm.split(' ')[0];
          if (firstToken) existingNormalizedNames.add(firstToken);
        }
      }
    });

    // 1. Ensure dedicated system Admin account (`users/admin_sys`, role: "admin", teamId: 0)
    if (!existingIds.has(ADMIN_SYS_ID)) {
      const adminRef = doc(db, 'users', ADMIN_SYS_ID);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        const adminDoc: FirestoreUserDoc = {
          id: ADMIN_SYS_ID,
          name: 'Admin',
          displayName: 'Admin',
          avatarUrl: '',
          role: 'admin',
          teamId: 0,
          jobTitle: 'System Admin · Team Battle',
          baseSteps: 5000,
          weeklyMode: 0,
          tierGrowthPct: 0,
          squadColor: 'Magenta',
          chartColor: '#E10E75',
          totalPts: 0,
          monthlyPts: 0,
          currentStreak: 0,
          maxStreak: 0,
          weekPassDays: 0,
          consecutiveMissedDays: 0,
          shieldsCount: 0,
          bestSingleDayPct: 0,
          momentsLikesReceived: 0,
          unlockedBadgeIds: [],
          joinedAtDate: todayDateKey,
          joinedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(adminRef, adminDoc);
        createdAdminSys = true;
      }
    }

    // 2. Create ONLY missing accounts among Charlie, Kent, Richard, Leon (idempotent, never touch existing!)
    for (const candidate of MISSING_4_ACCOUNTS) {
      const normName = candidate.name.toLowerCase();
      const legacyId = `tb_${normName}`;
      if (
        existingNormalizedNames.has(normName) ||
        existingIds.has(candidate.id) ||
        existingIds.has(legacyId)
      ) {
        skippedExisting.push(candidate.name);
        continue;
      }

      const playerRef = doc(db, 'users', candidate.id);
      const playerSnap = await getDoc(playerRef);
      if (playerSnap.exists()) {
        skippedExisting.push(candidate.name);
        continue;
      }

      const squadColor: 'Cyan' | 'Magenta' | 'Green' =
        candidate.squad === 'magenta'
          ? 'Magenta'
          : candidate.squad === 'green'
          ? 'Green'
          : 'Cyan';

      const playerDoc: FirestoreUserDoc = {
        id: candidate.id,
        name: candidate.name,
        displayName: candidate.displayName,
        teamId: candidate.teamNum,
        seedRank: candidate.seedRank,
        gender: candidate.gender,
        maritalStatus: candidate.maritalStatus,
        teamMultiplier: candidate.teamMultiplier,
        avatarUrl: '',
        role: 'member',
        jobTitle: 'Wacom Walker',
        baseSteps: 5000,
        weeklyMode: 0,
        tierGrowthPct: 0,
        squadColor,
        chartColor: candidate.chartColor,
        totalPts: 0,
        monthlyPts: 0,
        currentStreak: 0,
        maxStreak: 0,
        weekPassDays: 0,
        consecutiveMissedDays: 0,
        shieldsCount: 2,
        bestSingleDayPct: 0,
        momentsLikesReceived: 0,
        unlockedBadgeIds: [],
        joinedAtDate: todayDateKey,
        isSeededEventAccount: true,
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(playerRef, playerDoc);
      createdPlayers.push(candidate.name);
    }

    const totalUsersAfterSeed =
      usersSnap.size + (createdAdminSys ? 1 : 0) + createdPlayers.length;

    return { createdAdminSys, createdPlayers, skippedExisting, totalUsersAfterSeed };
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, 'users/ensureTeamBattleRosterSeeded');
    throw err;
  }
}

/**
 * Backward-compatible alias delegating to `ensureTeamBattleRosterSeeded`.
 */
export async function ensureBattleAccountsAdditive(
  _existingMembers: Member[],
  todayDateKey: string
): Promise<RosterSeedResult> {
  return ensureTeamBattleRosterSeeded(todayDateKey);
}

export interface OfficialMainDrawSyncResult {
  updatedUsers: number;
  teamCounts: [number, number, number];
  unmatchedNames: string[];
  createdPlayers: string[];
}

/**
 * Idempotently apply the official 28/12/2026 Main Event 3-Team × 7-Member draw to Cloud Firestore:
 * 1) Ensures all 21 players (including Charlie, Kent, Richard, Leon) + admin_sys exist without duplicates.
 * 2) Matches each of the 21 live Firestore `users` docs and updates ONLY `teamId`, `seedRank`, `gender`,
 *    `maritalStatus`, `teamMultiplier` via `{ merge: true }` — strictly preserving `displayName`
 *    (Peter Nguyen, Toàn Ròm, Luis Ngo, Tracy Le, Leon), `avatarUrl`, `totalPts`, `currentStreak`, `dailyLogs`, etc.
 * 3) Persists the 3 official Main Event teams (`Thunders (Lôi Vũ)`, `Big Foot (Chân To)`,
 *    `All Legs Clan (Toàn Chân Giáo)`) & `multipliersByMemberId` to `systemConfig/teamBattleState`.
 */
export async function applyOfficialMainEventDrawToFirestore(params: {
  todayDateKey: string;
}): Promise<OfficialMainDrawSyncResult> {
  if (!db) {
    return {
      updatedUsers: 0,
      teamCounts: [0, 0, 0],
      unmatchedNames: [],
      createdPlayers: [],
    };
  }

  try {
    const seedRes = await ensureTeamBattleRosterSeeded(params.todayDateKey);
    const usersSnap = await getDocs(collection(db, 'users'));

    const liveDocs = usersSnap.docs
      .filter((d) => d.id !== ADMIN_SYS_ID)
      .map((d) => {
        const data = d.data() as Partial<FirestoreUserDoc>;
        const resolvedName = (data.displayName || data.name || d.id).trim();
        return { id: d.id, name: resolvedName, norm: normalizePlayerName(resolvedName) };
      });

    const usedDocIds = new Set<string>();
    const teamBuckets: Record<'main_1' | 'main_2' | 'main_3', { ids: string[]; names: string[] }> = {
      main_1: { ids: [], names: [] },
      main_2: { ids: [], names: [] },
      main_3: { ids: [], names: [] },
    };
    const multipliersByMemberId: Record<string, TeamBattleMultiplier> = {};
    const unmatchedNames: string[] = [];

    const batch = writeBatch(db);
    let updatedUsers = 0;

    for (const entry of OFFICIAL_MAIN_EVENT_DRAW) {
      const targetNorm = normalizePlayerName(entry.canonicalName);
      const candidates = liveDocs.filter((u) => !usedDocIds.has(u.id));
      const matched =
        candidates.find((u) => u.norm === targetNorm) ||
        candidates.find((u) => matchesCanonicalRosterName(u.name, entry.canonicalName));

      if (!matched) {
        unmatchedNames.push(entry.canonicalName);
        teamBuckets[entry.teamId].names.push(entry.canonicalName);
        continue;
      }

      usedDocIds.add(matched.id);
      teamBuckets[entry.teamId].ids.push(matched.id);
      teamBuckets[entry.teamId].names.push(matched.name);
      multipliersByMemberId[matched.id] = entry.teamMultiplier;

      batch.set(
        doc(db, 'users', matched.id),
        {
          teamId: entry.teamNum,
          seedRank: entry.seedRank,
          gender: entry.gender,
          maritalStatus: entry.maritalStatus,
          teamMultiplier: entry.teamMultiplier,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      updatedUsers += 1;
    }

    const mainTeams: TeamBattleTeamConfig[] = (['main_1', 'main_2', 'main_3'] as const).map(
      (teamId) => {
        const meta = OFFICIAL_BATTLE_TEAM_META[teamId];
        return {
          id: teamId,
          name: meta.name,
          color: meta.color,
          slogan: meta.slogan,
          memberIds: teamBuckets[teamId].ids,
          memberNames: teamBuckets[teamId].names,
        };
      }
    );

    batch.set(
      doc(db, SYSTEM_CONFIG_COLLECTION, TEAM_BATTLE_DOC_ID),
      {
        activeStage: 'main',
        mainTeams,
        multipliersByMemberId,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    await batch.commit();
    invalidateFirestoreReadCaches();

    return {
      updatedUsers,
      teamCounts: [
        teamBuckets.main_1.ids.length,
        teamBuckets.main_2.ids.length,
        teamBuckets.main_3.ids.length,
      ],
      unmatchedNames,
      createdPlayers: seedRes.createdPlayers,
    };
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, 'users/applyOfficialMainEventDraw');
    throw err;
  }
}

/**
 * Fetch all `dailyLogs` within a Team Battle date range (single source of truth = official `dailyLogs`).
 * Shares the 45s TTL + in-flight deduplicated cache with FeedTab & SpecialEventArena.
 */
export async function fetchBattleLogsForDateRange(
  startDate: string,
  endDate: string
): Promise<FirestoreDailyLogDoc[]> {
  return fetchTeamDailyLogsForRange({ startDate, endDate, maxDocs: 2500 });
}

/**
 * Admin-only edit of rawSteps for any member on any battle date (`dailyLogs/${memberId}_${logDate}`).
 */
export async function adminUpdateMemberBattleDayRawSteps(params: {
  member: Member;
  logDate: string;
  newRawSteps: number;
}): Promise<void> {
  if (!db) return;
  const { member, logDate, newRawSteps } = params;
  const safeSteps = Math.max(0, Math.min(200000, Math.round(newRawSteps)));
  const [y, m, d] = logDate.split('-').map(Number);
  const isoWeek = getISOWeekInfo(new Date(y, m - 1, d)).isoWeek;
  const targetSteps = Math.max(1000, member.week1Capacity || 5000);
  const pctAchieved = Math.round((safeSteps / targetSteps) * 100);
  const logRef = doc(db, 'dailyLogs', `${member.id}_${logDate}`);

  try {
    await setDoc(
      logRef,
      {
        userId: member.id,
        userName: member.name,
        logDate,
        isoWeek,
        monthKey: logDate.slice(0, 7),
        steps: safeSteps,
        targetSteps,
        pctAchieved,
        isDateVerified: true,
        isManualEdited: true,
        isValidForTeamScore: true,
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
    invalidateFirestoreReadCaches(member.id);
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `dailyLogs/${member.id}_${logDate}`);
    throw err;
  }
}

/**
 * Every Monday morning (00:00 GMT+7) during Live Team Battle:
 * Automatically computes each member's average raw steps/day from the previous ISO week (min 1,000)
 * and sets it as their new `baseSteps` (with `tierGrowthPct: 0`) so Tab Tiến Độ's target line
 * reflects real weekly form. Strictly idempotent per ISO week via `lastMondayBaseSyncWeekKey`.
 */
export async function syncMondayAutoStepBaseDuringEvent(params: {
  members: Member[];
  todayDateKey: string;
  currentWeekKey: string;
  config: TeamBattleStateConfig;
  forceRun?: boolean;
}): Promise<{ updatedCount: number; skipped: boolean }> {
  if (!db) return { updatedCount: 0, skipped: true };
  const { members, todayDateKey, currentWeekKey, config, forceRun } = params;

  if (!forceRun && config.lastMondayBaseSyncWeekKey === currentWeekKey) {
    return { updatedCount: 0, skipped: true };
  }

  try {
    const [y, m, d] = todayDateKey.split('-').map(Number);
    const { isoWeek, isoYear } = getISOWeekInfo(new Date(y, m - 1, d));
    const prevIsoYear = isoWeek > 1 ? isoYear : isoYear - 1;
    const prevIsoWeek = isoWeek > 1 ? isoWeek - 1 : getISOWeeksInYear(prevIsoYear);
    const prevWeekDays = getDatesOfISOWeek(prevIsoYear, prevIsoWeek);
    const startDate = prevWeekDays[0]?.dateKey || getPreviousDateKey(todayDateKey);
    const endDate = prevWeekDays[prevWeekDays.length - 1]?.dateKey || todayDateKey;

    const logs = await fetchBattleLogsForDateRange(startDate, endDate);
    const totalsByUser = new Map<string, { sum: number; activeDays: number }>();
    for (const log of logs) {
      if (!log.userId) continue;
      const steps = Math.max(0, Number(log.steps) || 0);
      if (steps <= 0) continue;
      const prev = totalsByUser.get(log.userId) || { sum: 0, activeDays: 0 };
      totalsByUser.set(log.userId, { sum: prev.sum + steps, activeDays: prev.activeDays + 1 });
    }

    const playable = members.filter((mem) => !isPureSystemAdmin(mem));
    const batch = writeBatch(db);
    let updatedCount = 0;

    for (const mem of playable) {
      const stat = totalsByUser.get(mem.id);
      if (!stat || stat.sum <= 0) continue;
      const avgRaw = Math.max(1000, Math.round(stat.sum / 7));
      batch.set(
        doc(db, 'users', mem.id),
        {
          baseSteps: avgRaw,
          prevWeekAvgSteps: avgRaw,
          tierGrowthPct: 0,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      updatedCount++;
    }

    batch.set(
      doc(db, SYSTEM_CONFIG_COLLECTION, TEAM_BATTLE_DOC_ID),
      {
        lastMondayBaseSyncWeekKey: currentWeekKey,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    await batch.commit();
    invalidateFirestoreReadCaches();
    return { updatedCount, skipped: false };
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, 'users/mondayAutoBaseSync');
    throw err;
  }
}

/**
 * Idempotent 23:59 Nightly Internal Team Summary Card per team (`activityFeed/tb_nightly_{date}_{teamId}`).
 */
export async function publishTeamBattleNightlyReportIfMissing(params: {
  dateKey: string;
  displayDateDM: string;
  team: BattleTeamStanding;
}): Promise<boolean> {
  if (!db) return false;
  const docId = `tb_nightly_${params.dateKey}_${params.team.teamId}`;
  const ref = doc(db, 'activityFeed', docId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return false;

    const topNames = params.team.membersDescending
      .slice(0, 3)
      .map((m) => `${m.name} (${m.effectiveSteps.toLocaleString()})`)
      .join(', ');

    await setDoc(ref, {
      userId: ADMIN_SYS_ID,
      userName: `Chốt Sổ 23:59 · ${params.team.teamName}`,
      targetUserId: params.team.teamId,
      eventType: 'daily_chart_snapshot',
      message: `📊 Tổng kết nội bộ ${params.team.teamName} (${params.displayDateDM}): ${params.team.dayEffectiveSteps.toLocaleString()} bước quy đổi (${params.team.dayMainPoints}đ Chính${
        params.team.dayBottomUpPoints > 0 ? ` + ${params.team.dayBottomUpPoints}đ Bottom-Up` : ''
      }) · Dẫn đầu: ${topNames || 'Chưa có dữ liệu'}`,
      snapshotSlot: '2359',
      snapshotDate: params.dateKey,
      steps: params.team.dayEffectiveSteps,
      pts: params.team.dayRankPoints,
      snapshotBars: params.team.membersDescending.map((m) => ({
        memberId: m.memberId,
        name: m.name,
        avatarUrl: m.avatarUrl || '',
        chartColor: m.segmentColor,
        steps: m.effectiveSteps,
        targetSteps: 15000,
        pct: m.contributionPct,
        passed: m.effectiveSteps > 0,
        frozen: false,
        pts: Math.round(m.multiplier * 10) / 10,
      })),
      passedCount: params.team.activeCount,
      totalCount: params.team.memberCount,
      teamBonusUnlocked: false,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `activityFeed/${docId}`);
    return false;
  }
}

/**
 * Idempotent 06:00 AM Next-Day Finale Broadcast (`activityFeed/tb_finale_{stage}`).
 */
export async function publishTeamBattleFinaleIfMissing(
  summary: BattleSeasonSummary
): Promise<boolean> {
  if (!db) return false;
  const docId = `tb_finale_${summary.stage}_${summary.endDate}`;
  const ref = doc(db, 'activityFeed', docId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return false;

    const champ = summary.standings[0];
    if (!champ || champ.cumulativeEffectiveSteps <= 0) {
      return false;
    }
    const bootStr = summary.goldenBoot
      ? `👟 Chiếc Giày Vàng Wacom: ${summary.goldenBoot.name} (${summary.goldenBoot.totalEffectiveSteps.toLocaleString()} bước)`
      : '';
    const backboneStr = summary.backboneAwards
      .map((b) => `${b.emoji} ${b.title}: ${b.name} (${b.teamName} · ${b.totalEffectiveSteps.toLocaleString()})`)
      .join(' | ');
    const femaleStr = summary.femaleBestRunner
      ? ` | 🌸 Nữ Runner Xuất Sắc Wacom: ${summary.femaleBestRunner.name} (${summary.femaleBestRunner.teamName} · ${summary.femaleBestRunner.totalEffectiveSteps.toLocaleString()})`
      : '';

    await setDoc(ref, {
      userId: ADMIN_SYS_ID,
      userName: `🏆 Tổng Kết Chung Cuộc · ${summary.stageLabel}`,
      eventType: 'cross_banter',
      message: `🏆 Wacom chân dẻo (Vô Địch): ${champ?.teamName || 'Thunders (Lôi Vũ)'} (${champ?.cumulativeRankPoints || 0}đ · ${(
        champ?.cumulativeEffectiveSteps || 0
      ).toLocaleString()} bước quy đổi). ${bootStr}${backboneStr ? ` · ${backboneStr}` : ''}${femaleStr}`,
      steps: champ?.cumulativeEffectiveSteps || 0,
      pts: champ?.cumulativeRankPoints || 0,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `activityFeed/${docId}`);
    return false;
  }
}

/**
 * Return cleanly to Web 1.00 while guaranteeing 100% of personal rawSteps from Event `dailyLogs`
 * are reflected on official member stats (Additive-Only, zero data deletion!).
 */
export async function returnToWeb100WithPersonalSync(params: {
  members: Member[];
  config: TeamBattleStateConfig;
}): Promise<{ syncedMembers: number }> {
  if (!db) return { syncedMembers: 0 };
  const { members, config } = params;
  try {
    const eventLogs = await fetchBattleLogsForDateRange(
      config.demoStartDate || '2026-12-17',
      config.mainEndDate || '2027-01-20'
    );

    const bestPctByMember = new Map<string, number>();
    const totalRawByMember = new Map<string, { sum: number; days: number }>();

    for (const log of eventLogs) {
      if (!log.userId) continue;
      const steps = Math.max(0, Number(log.steps) || 0);
      const pct = Math.max(0, Number(log.pctAchieved) || 0);
      if (pct > (bestPctByMember.get(log.userId) ?? 0)) {
        bestPctByMember.set(log.userId, pct);
      }
      if (steps > 0) {
        const prev = totalRawByMember.get(log.userId) || { sum: 0, days: 0 };
        totalRawByMember.set(log.userId, { sum: prev.sum + steps, days: prev.days + 1 });
      }
    }

    const batch = writeBatch(db);
    let syncedMembers = 0;

    for (const m of members) {
      if (isPureSystemAdmin(m)) continue;
      const stat = totalRawByMember.get(m.id);
      const bestPct = Math.max(m.bestSingleDayPct || 0, bestPctByMember.get(m.id) ?? 0);
      if (stat && stat.days > 0) {
        const avgSteps = Math.max(1000, Math.round(stat.sum / stat.days));
        batch.set(
          doc(db, 'users', m.id),
          {
            prevWeekAvgSteps: avgSteps,
            bestSingleDayPct: bestPct,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        syncedMembers++;
      }
    }

    batch.set(
      doc(db, SYSTEM_CONFIG_COLLECTION, TEAM_BATTLE_DOC_ID),
      {
        mode: 'web_1_00',
        lastReturnToWeb100SyncAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    await batch.commit();
    invalidateFirestoreReadCaches();
    return { syncedMembers };
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, 'systemConfig/returnToWeb100');
    throw err;
  }
}
