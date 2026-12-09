import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  DocumentReference,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AccessRole,
  ActivityEvent,
  AppState,
  FreezeRequest,
  Member,
  MomentPost,
  MonthlyHistoryEntry,
  OcrDateStatus,
  SquadId,
  TierId,
  WeeklyHistoryEntry,
} from '../types/wacom';
import {
  AVATAR_PALETTE,
  DEFAULT_BASE_FLEX_PCT,
  DEFAULT_FREEZE_QUOTA,
  MAX_BASE_STEPS,
  MAX_DAILY_STEPS,
  MIN_BASE_STEPS,
} from '../config/gameRules';
import { calculateTodayTarget, getISOWeekInfo, TIER_CONFIGS } from '../utils/scoring';
import { db, logFirestoreError, OperationType } from './firebase';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeBoundedInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function sanitizeDateKey(val: unknown, fallback: string): string {
  if (typeof val === 'string' && DATE_KEY_RE.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

export interface FirestoreUserDoc {
  displayName: string;
  avatarUrl: string;
  role: AccessRole;
  jobTitle?: string;
  baseSteps: number;
  weeklyMode: TierId;
  tierGrowthPct?: number;
  squadColor: 'Cyan' | 'Magenta' | 'Green';
  totalPts: number;
  monthlyPts: number;
  currentStreak: number;
  maxStreak: number;
  weekPassDays?: number;
  consecutiveMissedDays?: number;
  shieldsCount: number;
  shieldActiveToday?: boolean;
  bestSingleDayPct?: number;
  momentsLikesReceived?: number;
  unlockedBadgeIds?: string[];
  joinedAt?: unknown;
  joinedAtDate?: string; // YYYY-MM-DD in device GPS timezone
  // Multi-device Auth & 1-Device-1-Acc
  googleUid?: string;
  googleEmail?: string;
  pinHash?: string;
  createdByDeviceId?: string;
  // Freeze Mode & Admin Special Limits
  frozenDates?: string[];
  customFreezeQuota?: number;
  pendingFreezeRequests?: FreezeRequest[];
  // Step Base ±15% & Monday 2-Edit Window
  customBaseFlexPct?: number;
  prevWeekAvgSteps?: number;
  weeklyEditWeekKey?: string;
  weeklyEditCount?: number;
  adminUnlockedWeekKey?: string;
  updatedAt?: unknown;
}

export interface FirestoreDailyLogDoc {
  userId: string;
  userName: string;
  logDate: string; // YYYY-MM-DD in GPS timezone
  isoWeek: number;
  monthKey: string; // YYYY-MM
  steps: number;
  targetSteps: number;
  pctAchieved: number;
  ptsEarned: number;
  submittedHour?: number;
  proofImageUrl?: string;
  proofSizeKB?: number;
  isDateVerified?: boolean;
  ocrDateStatus?: OcrDateStatus;
  ocrDateText?: string;
  isManualEdited?: boolean;
  createdAt?: unknown;
}

export interface FirestoreMomentDoc {
  userId: string;
  userName: string;
  userAvatar?: string;
  caption: string;
  imageUrl: string;
  imageSizeKB?: number;
  locationText: string;
  stepsTag?: number;
  likesCount: number;
  likedBy: string[];
  createdAt?: unknown;
}

export interface FirestoreActivityDoc {
  userId: string;
  userName: string;
  targetUserId?: string;
  eventType:
    | 'step_update'
    | 'moment_post'
    | 'badge_unlock'
    | 'shield_gift'
    | 'member_join'
    | 'freeze_active';
  message: string;
  steps?: number;
  percent?: number;
  pts?: number;
  badgeId?: string;
  imageUrl?: string;
  isDateVerified?: boolean;
  ocrDateStatus?: OcrDateStatus;
  ocrDateText?: string;
  isManualEdited?: boolean;
  createdAt?: unknown;
}

/**
 * Canonical Root Admin Alex detection.
 * Legacy "Alex Nguyen" is explicitly excluded and cleaned up automatically.
 */
export function isLegacyAlexNguyenName(name: string): boolean {
  const clean = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return clean === 'alex nguyen' || clean === 'alex nguyễn';
}

export function isAlexAdminName(name: string): boolean {
  const clean = name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (isLegacyAlexNguyenName(clean)) return false;
  return clean === 'alex' || clean === 'alex truong' || clean === 'alex trương';
}

export function isProtectedRootAlexMember(m: {
  name?: string;
  accessRole?: AccessRole;
  isAdmin?: boolean;
}): boolean {
  if (!m.name) return false;
  return isAlexAdminName(m.name) && (m.accessRole === 'admin' || Boolean(m.isAdmin));
}

export function squadIdToFirestoreColor(squad: SquadId): 'Cyan' | 'Magenta' | 'Green' {
  if (squad === 'magenta') return 'Magenta';
  if (squad === 'green') return 'Green';
  return 'Cyan';
}

export function firestoreColorToSquadId(color?: string): SquadId {
  const lower = (color || '').toLowerCase();
  if (lower === 'magenta') return 'magenta';
  if (lower === 'green') return 'green';
  return 'cyan';
}

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || 'WW').toUpperCase();
}

function colorForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function buildBaselineHistory(baseSteps: number, totalPts: number, joinedAtDate?: string) {
  const { isoWeek, isoYear } = getISOWeekInfo();
  let joinWeek = 1;
  let joinMonth = 1;
  let joinYear = isoYear;

  if (joinedAtDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(joinedAtDate.trim());
    if (match) {
      const jy = Number(match[1]);
      const jm = Number(match[2]);
      const jd = Number(match[3]);
      joinYear = jy;
      joinMonth = jm;
      const joinDateObj = new Date(jy, jm - 1, jd);
      joinWeek = getISOWeekInfo(joinDateObj).isoWeek;
    }
  }

  const startWeek = Math.max(1, isoWeek - Math.min(7, isoWeek - 1));
  const weeklyHistory = Array.from({ length: Math.min(8, isoWeek) }, (_, idx) => {
    const w = startWeek + idx;
    const isBeforeJoin =
      joinedAtDate !== undefined && (joinYear > isoYear || (joinYear === isoYear && w < joinWeek));
    const isCurrent = w === isoWeek;
    const weeklyTarget = baseSteps * 7;
    return {
      isoWeek: w,
      year: isoYear,
      steps:
        isBeforeJoin || isCurrent
          ? 0
          : totalPts > 0
          ? Math.round(weeklyTarget * (0.9 + (w % 3) * 0.08))
          : 0,
      target: weeklyTarget,
      pts: isBeforeJoin || isCurrent ? 0 : totalPts > 0 ? Math.round(totalPts / 6) : 0,
      passDays: isBeforeJoin || isCurrent ? 0 : totalPts > 0 ? Math.min(7, 5 + (w % 3)) : 0,
    };
  });

  const monthlyHistory = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const isBeforeJoin =
      joinedAtDate !== undefined && (joinYear > isoYear || (joinYear === isoYear && m < joinMonth));
    return {
      month: m,
      year: isoYear,
      steps:
        isBeforeJoin || totalPts === 0
          ? 0
          : Math.round(baseSteps * 26 * (0.85 + (idx % 4) * 0.07)),
      target: baseSteps * 30,
      pts: isBeforeJoin || totalPts === 0 ? 0 : Math.round(totalPts / 4),
    };
  });

  return { weeklyHistory, monthlyHistory };
}

/**
 * Convert Firestore `users/{userId}` + matching today's `dailyLogs/{logId}` into app `Member`
 */
export function mapFirestoreUserToMember(
  userId: string,
  userDoc: FirestoreUserDoc,
  todayLog?: FirestoreDailyLogDoc,
  existingLocal?: Member
): Member {
  const tier: TierId =
    userDoc.weeklyMode && TIER_CONFIGS[userDoc.weeklyMode] ? userDoc.weeklyMode : 'standard';
  const baseSteps = Math.max(1000, Number(userDoc.baseSteps) || 5000);
  const rawName = (userDoc.displayName || 'Wacom Walker').trim();
  // Normalize canonical root Admin display name to "Alex" if it was Alex Truong/Alex
  const isRootAlex = isAlexAdminName(rawName);
  const displayName = isRootAlex ? 'Alex' : rawName;
  const role: AccessRole = isRootAlex
    ? 'admin'
    : userDoc.role === 'admin' || userDoc.role === 'co_admin'
    ? userDoc.role
    : 'member';

  const todayPts = todayLog ? Number(todayLog.ptsEarned) || 0 : 0;
  const totalPts = Number(userDoc.totalPts) || 0;
  const baseCareerPts = Math.max(0, totalPts - todayPts);

  const joinedAtTimestamp = userDoc.joinedAt
    ? toIsoString(userDoc.joinedAt)
    : existingLocal?.joinedAtTimestamp;
  const joinedAtDate =
    userDoc.joinedAtDate ||
    (joinedAtTimestamp ? joinedAtTimestamp.slice(0, 10) : existingLocal?.joinedAtDate);

  const shouldRebuildHistory =
    !existingLocal ||
    existingLocal.joinedAtDate !== joinedAtDate ||
    (totalPts === 0 && existingLocal.baseCareerPts > 0);
  const history = shouldRebuildHistory
    ? buildBaselineHistory(baseSteps, totalPts, joinedAtDate)
    : { weeklyHistory: existingLocal.weeklyHistory, monthlyHistory: existingLocal.monthlyHistory };

  const { isoWeek } = getISOWeekInfo();

  return {
    id: userId,
    name: displayName,
    role:
      userDoc.jobTitle ||
      (role === 'admin' ? 'Admin · Wacom' : role === 'co_admin' ? 'Co-Admin' : 'Wacom Walker'),
    accessRole: role,
    isAdmin: role === 'admin' || role === 'co_admin',
    avatarUrl: userDoc.avatarUrl || undefined,
    avatarColor: existingLocal?.avatarColor || colorForId(userId),
    initials: isRootAlex ? 'AX' : getInitials(displayName),
    squad: firestoreColorToSquadId(userDoc.squadColor),
    week1Capacity: baseSteps,
    currentTier: tier,
    tierGrowthPct: userDoc.tierGrowthPct ?? TIER_CONFIGS[tier].defaultPct,
    weeklyTierMap: {
      ...(existingLocal?.weeklyTierMap || {}),
      [isoWeek]: tier,
    },
    todaySteps: todayLog ? Number(todayLog.steps) || 0 : 0,
    todaySubmittedAt: todayLog ? toIsoString(todayLog.createdAt) : undefined,
    todaySubmittedHour: todayLog?.submittedHour ?? (todayLog ? 18 : undefined),
    todayProofImage: todayLog?.proofImageUrl || undefined,
    todayProofSizeKB: todayLog?.proofSizeKB,
    todayIsDateVerified: todayLog?.isDateVerified,
    todayOcrDateStatus: todayLog?.ocrDateStatus,
    todayOcrDateText: todayLog?.ocrDateText,
    todayIsManualEdited: todayLog?.isManualEdited,
    streakDays: Number(userDoc.currentStreak) || 0,
    maxStreak: Math.max(Number(userDoc.maxStreak) || 0, Number(userDoc.currentStreak) || 0),
    monthlyPts: Number(userDoc.monthlyPts) || totalPts,
    weekPassDays: Number(userDoc.weekPassDays) || Math.min(7, Number(userDoc.currentStreak) || 0),
    consecutiveMissedDays: Number(userDoc.consecutiveMissedDays) || 0,
    shieldActiveToday: Boolean(userDoc.shieldActiveToday),
    shieldsRemaining: userDoc.shieldsCount !== undefined ? Number(userDoc.shieldsCount) : 2,
    baseCareerPts,
    bestSingleDayPct: Math.max(
      Number(userDoc.bestSingleDayPct) || 0,
      todayLog ? Number(todayLog.pctAchieved) || 0 : 0
    ),
    momentsLikesReceived: Number(userDoc.momentsLikesReceived) || 0,
    unlockedBadgeIds: Array.isArray(userDoc.unlockedBadgeIds) ? userDoc.unlockedBadgeIds : [],
    weeklyHistory: history.weeklyHistory,
    monthlyHistory: history.monthlyHistory,
    joinedAtDate,
    joinedAtTimestamp,
    googleUid: userDoc.googleUid || undefined,
    googleEmail: userDoc.googleEmail || undefined,
    pinHash: userDoc.pinHash || undefined,
    createdByDeviceId: userDoc.createdByDeviceId || undefined,
    frozenDates: Array.isArray(userDoc.frozenDates) ? userDoc.frozenDates : [],
    customFreezeQuota:
      typeof userDoc.customFreezeQuota === 'number' && userDoc.customFreezeQuota >= 0
        ? userDoc.customFreezeQuota
        : 3,
    pendingFreezeRequests: Array.isArray(userDoc.pendingFreezeRequests)
      ? userDoc.pendingFreezeRequests
      : [],
    customBaseFlexPct:
      typeof userDoc.customBaseFlexPct === 'number' && userDoc.customBaseFlexPct > 0
        ? userDoc.customBaseFlexPct
        : 15,
    prevWeekAvgSteps:
      typeof userDoc.prevWeekAvgSteps === 'number' && userDoc.prevWeekAvgSteps >= 1000
        ? userDoc.prevWeekAvgSteps
        : undefined,
    weeklyEditWeekKey: userDoc.weeklyEditWeekKey || undefined,
    weeklyEditCount: Number(userDoc.weeklyEditCount) || 0,
    adminUnlockedWeekKey: userDoc.adminUnlockedWeekKey || undefined,
  };
}

export function mapFirestoreMomentToPost(id: string, data: FirestoreMomentDoc): MomentPost {
  return {
    id,
    memberId: data.userId,
    imageUrl: data.imageUrl || '',
    imageSizeKB: data.imageSizeKB,
    caption: data.caption || '',
    location: data.locationText || '',
    stepsTag: Number(data.stepsTag) || 0,
    createdAt: toIsoString(data.createdAt),
    likedByIds: Array.isArray(data.likedBy) ? data.likedBy : [],
  };
}

export function mapFirestoreActivityToEvent(id: string, data: FirestoreActivityDoc): ActivityEvent {
  const typeMap: Record<FirestoreActivityDoc['eventType'], ActivityEvent['type']> = {
    step_update: 'step_submit',
    moment_post: 'moment_post',
    badge_unlock: 'badge_unlock',
    shield_gift: 'shield_save',
    member_join: 'member_join',
    freeze_active: 'freeze_active',
  };

  return {
    id,
    type: typeMap[data.eventType] || 'step_submit',
    memberId: data.userId,
    targetMemberId: data.targetUserId,
    timestamp: toIsoString(data.createdAt),
    steps: data.steps,
    percent: data.percent,
    pts: data.pts,
    badgeId: data.badgeId,
    imageUrl: data.imageUrl,
    message: data.message,
    isDateVerified: data.isDateVerified,
    ocrDateStatus: data.ocrDateStatus,
    ocrDateText: data.ocrDateText,
    isManualEdited: data.isManualEdited,
  };
}

/**
 * Subscribe in real time (onSnapshot) with optimized Firestore limits:
 * - dailyLogs: ONLY today's logDate == params.logDate
 * - activityFeed: orderBy('createdAt', 'desc'), limit(25)
 * - moments: orderBy('createdAt', 'desc'), limit(momentsLimit default 30)
 */
export function subscribeRealtimeCollections(params: {
  logDate: string;
  momentsLimit?: number;
  onUsers: (users: Array<{ id: string; data: FirestoreUserDoc }>) => void;
  onDailyLogs: (logs: Array<{ id: string; data: FirestoreDailyLogDoc }>) => void;
  onMoments: (moments: MomentPost[]) => void;
  onActivities: (events: ActivityEvent[]) => void;
  onError: (err: unknown, path: string) => void;
}): () => void {
  if (!db) return () => {};
  const unsubs: Unsubscribe[] = [];

  // 1. users collection (filtered to exclude any legacy Alex Nguyen records while cleanup runs)
  const usersQ = query(collection(db, 'users'), limit(120));
  unsubs.push(
    onSnapshot(
      usersQ,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({
            id: d.id,
            data: d.data() as FirestoreUserDoc,
          }))
          .filter((row) => !isLegacyAlexNguyenName(row.data.displayName || ''));
        params.onUsers(rows);
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, 'users');
        params.onError(err, 'users');
      }
    )
  );

  // 2. dailyLogs ONLY for current GPS date (YYYY-MM-DD)
  const logsQ = query(
    collection(db, 'dailyLogs'),
    where('logDate', '==', params.logDate),
    limit(120)
  );
  unsubs.push(
    onSnapshot(
      logsQ,
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          data: d.data() as FirestoreDailyLogDoc,
        }));
        params.onDailyLogs(rows);
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, 'dailyLogs');
        params.onError(err, 'dailyLogs');
      }
    )
  );

  // 3. moments collection (paginated limit 30 + "Xem thêm")
  const momentsQ = query(
    collection(db, 'moments'),
    orderBy('createdAt', 'desc'),
    limit(params.momentsLimit ?? 30)
  );
  unsubs.push(
    onSnapshot(
      momentsQ,
      (snap) => {
        const posts = snap.docs.map((d) =>
          mapFirestoreMomentToPost(d.id, d.data() as FirestoreMomentDoc)
        );
        params.onMoments(posts);
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, 'moments');
        params.onError(err, 'moments');
      }
    )
  );

  // 4. activityFeed collection (strictly limit 25)
  const feedQ = query(
    collection(db, 'activityFeed'),
    orderBy('createdAt', 'desc'),
    limit(25)
  );
  unsubs.push(
    onSnapshot(
      feedQ,
      (snap) => {
        const events = snap.docs.map((d) =>
          mapFirestoreActivityToEvent(d.id, d.data() as FirestoreActivityDoc)
        );
        params.onActivities(events);
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, 'activityFeed');
        params.onError(err, 'activityFeed');
      }
    )
  );

  return () => {
    unsubs.forEach((fn) => fn());
  };
}

/**
 * Automatically detect and delete any legacy "Alex Nguyen" documents from Firestore `users`
 * and ensure the remaining canonical root "Alex" has `displayName: "Alex"` and `role: "admin"`.
 */
export async function cleanupLegacyAlexNguyenInFirestore(): Promise<number> {
  if (!db) return 0;
  try {
    const snap = await getDocs(collection(db, 'users'));
    const ops: BatchOp[] = [];
    let removed = 0;

    let canonicalAlexFound = false;
    snap.docs.forEach((d) => {
      const data = d.data() as FirestoreUserDoc;
      const name = (data.displayName || '').trim();
      if (isLegacyAlexNguyenName(name)) {
        ops.push({ type: 'delete', ref: d.ref });
        removed += 1;
      } else if (isAlexAdminName(name)) {
        if (canonicalAlexFound) {
          // Keep only a single canonical root Alex if duplicates exist
          ops.push({ type: 'delete', ref: d.ref });
          removed += 1;
        } else {
          canonicalAlexFound = true;
          if (name !== 'Alex' || data.role !== 'admin') {
            ops.push({
              type: 'set',
              ref: d.ref,
              data: {
                displayName: 'Alex',
                role: 'admin',
                updatedAt: serverTimestamp(),
              },
            });
          }
        }
      }
    });

    if (ops.length > 0) {
      await commitBatchOpsChunked(ops);
    }
    return removed;
  } catch (err) {
    console.warn('[Firestore] Cleanup legacy Alex Nguyen skipped:', err);
    return 0;
  }
}

/**
 * On-demand historical dailyLogs loader for a single member (called ONLY when opening ProgressTab or WeeklyTierModal).
 * Calculates real weeklyHistory, monthlyHistory, and prevWeekAvgSteps (excluding frozen dates).
 */
export async function fetchMemberDailyLogsHistory(params: {
  userId: string;
  baseSteps: number;
  currentIsoWeek: number;
  currentIsoYear: number;
  frozenDates?: string[];
  joinedAtDate?: string;
}): Promise<{
  logs: FirestoreDailyLogDoc[];
  weeklyHistory: WeeklyHistoryEntry[];
  monthlyHistory: MonthlyHistoryEntry[];
  prevWeekAvgSteps: number | null;
}> {
  if (!db) {
    return { logs: [], weeklyHistory: [], monthlyHistory: [], prevWeekAvgSteps: null };
  }
  try {
    const snap = await getDocs(
      query(collection(db, 'dailyLogs'), where('userId', '==', params.userId), limit(180))
    );
    const logs = snap.docs
      .map((d) => d.data() as FirestoreDailyLogDoc)
      .filter((log) => !params.joinedAtDate || log.logDate >= params.joinedAtDate);

    const frozenSet = new Set(params.frozenDates || []);

    // Group by ISO week
    const weekMap = new Map<
      number,
      { steps: number; target: number; pts: number; passDays: number; year: number }
    >();
    const monthMap = new Map<
      number,
      { steps: number; target: number; pts: number; year: number }
    >();

    // Previous ISO week average calculation (excluding frozen dates)
    const prevWeek = params.currentIsoWeek > 1 ? params.currentIsoWeek - 1 : 52;
    const prevWeekActiveLogs: number[] = [];

    for (const log of logs) {
      const y = Number(log.logDate?.slice(0, 4)) || params.currentIsoYear;
      const m = Number(log.logDate?.slice(5, 7)) || 1;
      const w = Number(log.isoWeek) || params.currentIsoWeek;
      const steps = Number(log.steps) || 0;
      const target = Number(log.targetSteps) || params.baseSteps;
      const pts = Number(log.ptsEarned) || 0;
      const passed = (Number(log.pctAchieved) || 0) >= 100;

      if (y === params.currentIsoYear) {
        const wEntry = weekMap.get(w) || {
          steps: 0,
          target: params.baseSteps * 7,
          pts: 0,
          passDays: 0,
          year: y,
        };
        wEntry.steps += steps;
        wEntry.pts += pts;
        if (passed) wEntry.passDays = Math.min(7, wEntry.passDays + 1);
        weekMap.set(w, wEntry);

        const mEntry = monthMap.get(m) || {
          steps: 0,
          target: params.baseSteps * 30,
          pts: 0,
          year: y,
        };
        mEntry.steps += steps;
        mEntry.pts += pts;
        monthMap.set(m, mEntry);
      }

      if (w === prevWeek && !frozenSet.has(log.logDate) && steps > 0) {
        prevWeekActiveLogs.push(steps);
      }
    }

    const weeklyHistory: WeeklyHistoryEntry[] = Array.from(weekMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([isoWeek, v]) => ({
        isoWeek,
        year: v.year,
        steps: v.steps,
        target: v.target,
        pts: v.pts,
        passDays: v.passDays,
      }));

    const monthlyHistory: MonthlyHistoryEntry[] = Array.from(monthMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([month, v]) => ({
        month,
        year: v.year,
        steps: v.steps,
        target: v.target,
        pts: v.pts,
      }));

    const prevWeekAvgSteps =
      prevWeekActiveLogs.length > 0
        ? Math.max(
            1000,
            Math.round(
              prevWeekActiveLogs.reduce((sum, s) => sum + s, 0) / prevWeekActiveLogs.length
            )
          )
        : null;

    return { logs, weeklyHistory, monthlyHistory, prevWeekAvgSteps };
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, `dailyLogs/${params.userId}`);
    return { logs: [], weeklyHistory: [], monthlyHistory: [], prevWeekAvgSteps: null };
  }
}

/**
 * Create or update a user profile in `users/{userId}`
 */
export async function saveUserProfileToFirestore(
  userId: string,
  member: Member,
  totalPts: number,
  options?: { isNewUser?: boolean }
): Promise<void> {
  if (!db) return;
  const path = `users/${userId}`;
  const isRootAlex = isAlexAdminName(member.name);
  const canonicalName = isRootAlex ? 'Alex' : member.name.trim();
  const computedRole: AccessRole = isRootAlex
    ? 'admin'
    : member.accessRole || (member.isAdmin ? 'admin' : 'member');

  const safeBaseSteps = sanitizeBoundedInt(
    member.week1Capacity,
    MIN_BASE_STEPS,
    MAX_BASE_STEPS,
    5000
  );
  const safeTotalPts = sanitizeBoundedInt(totalPts, 0, 10_000_000, 0);
  const safeMonthlyPts = sanitizeBoundedInt(
    member.monthlyPts ?? safeTotalPts,
    0,
    10_000_000,
    safeTotalPts
  );
  const safeStreak = sanitizeBoundedInt(member.streakDays, 0, 3650, 0);
  const safeMaxStreak = Math.max(
    sanitizeBoundedInt(member.maxStreak ?? 0, 0, 3650, 0),
    safeStreak
  );

  const payload: FirestoreUserDoc = {
    displayName: canonicalName,
    avatarUrl: member.avatarUrl || '',
    role: computedRole,
    jobTitle: member.role,
    baseSteps: safeBaseSteps,
    weeklyMode: member.currentTier,
    tierGrowthPct: sanitizeBoundedInt(member.tierGrowthPct, 0, 50, 10),
    squadColor: squadIdToFirestoreColor(member.squad),
    totalPts: safeTotalPts,
    monthlyPts: safeMonthlyPts,
    currentStreak: safeStreak,
    maxStreak: safeMaxStreak,
    weekPassDays: sanitizeBoundedInt(member.weekPassDays, 0, 7, 0),
    consecutiveMissedDays: sanitizeBoundedInt(member.consecutiveMissedDays, 0, 365, 0),
    shieldsCount: sanitizeBoundedInt(member.shieldsRemaining, 0, 99, 0),
    shieldActiveToday: Boolean(member.shieldActiveToday),
    bestSingleDayPct: sanitizeBoundedInt(member.bestSingleDayPct, 0, 10000, 0),
    momentsLikesReceived: sanitizeBoundedInt(member.momentsLikesReceived, 0, 1_000_000, 0),
    unlockedBadgeIds: Array.isArray(member.unlockedBadgeIds) ? member.unlockedBadgeIds : [],
    frozenDates: Array.isArray(member.frozenDates)
      ? member.frozenDates.filter((d) => DATE_KEY_RE.test(d))
      : [],
    customFreezeQuota: sanitizeBoundedInt(
      member.customFreezeQuota ?? DEFAULT_FREEZE_QUOTA,
      0,
      31,
      DEFAULT_FREEZE_QUOTA
    ),
    pendingFreezeRequests: Array.isArray(member.pendingFreezeRequests)
      ? member.pendingFreezeRequests
      : [],
    customBaseFlexPct: sanitizeBoundedInt(
      member.customBaseFlexPct ?? DEFAULT_BASE_FLEX_PCT,
      5,
      50,
      DEFAULT_BASE_FLEX_PCT
    ),
    weeklyEditCount: sanitizeBoundedInt(member.weeklyEditCount ?? 0, 0, 20, 0),
    updatedAt: serverTimestamp(),
  };

  if (member.joinedAtDate && DATE_KEY_RE.test(member.joinedAtDate)) {
    payload.joinedAtDate = member.joinedAtDate;
  }
  if (member.googleUid) payload.googleUid = member.googleUid;
  if (member.googleEmail) payload.googleEmail = member.googleEmail;
  if (member.pinHash) payload.pinHash = member.pinHash;
  if (member.createdByDeviceId) payload.createdByDeviceId = member.createdByDeviceId;
  if (typeof member.prevWeekAvgSteps === 'number' && Number.isFinite(member.prevWeekAvgSteps)) {
    payload.prevWeekAvgSteps = sanitizeBoundedInt(
      member.prevWeekAvgSteps,
      MIN_BASE_STEPS,
      MAX_DAILY_STEPS,
      safeBaseSteps
    );
  }
  if (member.weeklyEditWeekKey) payload.weeklyEditWeekKey = member.weeklyEditWeekKey;
  if (member.adminUnlockedWeekKey) payload.adminUnlockedWeekKey = member.adminUnlockedWeekKey;
  if (options?.isNewUser) {
    payload.joinedAt = serverTimestamp();
  }

  try {
    await setDoc(doc(db, 'users', userId), payload, { merge: true });
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

/**
 * Admin update for a member's role, stats, freeze dates, quotas, or flex limits in `users/{userId}`
 */
export async function adminUpdateUserInFirestore(
  userId: string,
  patch: Partial<{
    role: AccessRole;
    baseSteps: number;
    totalPts: number;
    currentStreak: number;
    shieldsCount: number;
    squadColor: 'Cyan' | 'Magenta' | 'Green';
    weeklyMode: TierId;
    frozenDates: string[];
    customFreezeQuota: number;
    customBaseFlexPct: number;
    pendingFreezeRequests: FreezeRequest[];
    adminUnlockedWeekKey: string;
    weeklyEditCount: number;
    weeklyEditWeekKey: string;
    pinHash: string;
  }>
): Promise<void> {
  if (!db) return;
  const path = `users/${userId}`;
  const safePatch: Record<string, unknown> = { ...patch };
  if (patch.baseSteps !== undefined) {
    safePatch.baseSteps = sanitizeBoundedInt(patch.baseSteps, MIN_BASE_STEPS, MAX_BASE_STEPS, 5000);
  }
  if (patch.totalPts !== undefined) {
    safePatch.totalPts = sanitizeBoundedInt(patch.totalPts, 0, 10_000_000, 0);
  }
  if (patch.currentStreak !== undefined) {
    safePatch.currentStreak = sanitizeBoundedInt(patch.currentStreak, 0, 3650, 0);
  }
  if (patch.shieldsCount !== undefined) {
    safePatch.shieldsCount = sanitizeBoundedInt(patch.shieldsCount, 0, 99, 0);
  }
  if (patch.customFreezeQuota !== undefined) {
    safePatch.customFreezeQuota = sanitizeBoundedInt(
      patch.customFreezeQuota,
      0,
      31,
      DEFAULT_FREEZE_QUOTA
    );
  }
  if (patch.customBaseFlexPct !== undefined) {
    safePatch.customBaseFlexPct = sanitizeBoundedInt(
      patch.customBaseFlexPct,
      5,
      50,
      DEFAULT_BASE_FLEX_PCT
    );
  }
  if (patch.weeklyEditCount !== undefined) {
    safePatch.weeklyEditCount = sanitizeBoundedInt(patch.weeklyEditCount, 0, 20, 0);
  }
  if (patch.frozenDates !== undefined) {
    safePatch.frozenDates = patch.frozenDates.filter((d) => DATE_KEY_RE.test(d));
  }

  try {
    await setDoc(
      doc(db, 'users', userId),
      {
        ...safePatch,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

/**
 * Submit a member's Freeze Request (❄️ Nghỉ phép / Sự cố):
 * - Auto-approves immediately into `frozenDates` if within `customFreezeQuota` (default 3 days/month)
 * - Otherwise queues into `pendingFreezeRequests` for Admin Alex to review & approve.
 */
export async function submitFreezeRequestInFirestore(params: {
  member: Member;
  startDate: string;
  endDate: string;
  dates: string[];
  reason: string;
  monthKey: string;
}): Promise<{ autoApproved: boolean; updatedFrozenDates: string[] }> {
  if (!db) return { autoApproved: false, updatedFrozenDates: params.member.frozenDates || [] };

  const validDates = Array.from(new Set(params.dates.filter((d) => DATE_KEY_RE.test(d)))).sort();
  const safeStartDate = sanitizeDateKey(params.startDate, validDates[0] || params.startDate);
  const safeEndDate = sanitizeDateKey(
    params.endDate,
    validDates[validDates.length - 1] || safeStartDate
  );
  const safeReason = params.reason.trim().slice(0, 240);

  const existingFrozen = new Set(params.member.frozenDates || []);
  const newDates = validDates.filter((d) => !existingFrozen.has(d));
  const quota = sanitizeBoundedInt(
    params.member.customFreezeQuota ?? DEFAULT_FREEZE_QUOTA,
    0,
    31,
    DEFAULT_FREEZE_QUOTA
  );
  const usedInMonth = (params.member.frozenDates || []).filter((d) =>
    d.startsWith(params.monthKey)
  ).length;
  const newInMonth = newDates.filter((d) => d.startsWith(params.monthKey)).length;

  const autoApproved = usedInMonth + newInMonth <= quota;

  try {
    if (autoApproved) {
      const merged = Array.from(
        new Set([...(params.member.frozenDates || []), ...validDates])
      ).sort();
      await setDoc(
        doc(db, 'users', params.member.id),
        {
          frozenDates: merged,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await addDoc(collection(db, 'activityFeed'), {
        userId: params.member.id,
        userName: params.member.name,
        eventType: 'freeze_active',
        message: `${params.member.name} bật chế độ Đóng băng ❄️ (${safeStartDate}${
          safeEndDate !== safeStartDate ? ` → ${safeEndDate}` : ''
        }): ${safeReason}`,
        createdAt: serverTimestamp(),
      } satisfies FirestoreActivityDoc);
      return { autoApproved: true, updatedFrozenDates: merged };
    } else {
      const reqItem: FreezeRequest = {
        id: `fr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        startDate: safeStartDate,
        endDate: safeEndDate,
        dates: validDates,
        reason: safeReason,
        createdAt: new Date().toISOString(),
        status: 'pending',
      };
      const nextRequests = [...(params.member.pendingFreezeRequests || []), reqItem];
      await setDoc(
        doc(db, 'users', params.member.id),
        {
          pendingFreezeRequests: nextRequests,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return { autoApproved: false, updatedFrozenDates: params.member.frozenDates || [] };
    }
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `users/${params.member.id}/freeze`);
    throw err;
  }
}

/**
 * Idempotent Anti-Double-Count Transaction for Daily Step Submission!
 * Stores daily log at unique key `dailyLogs/${userId}_${logDate}`.
 * On 2nd/3rd updates in the same day, calculates `ptsDelta = newPtsEarned - previousPtsEarnedToday`
 * and updates `totalPts = totalPts + ptsDelta` atomically via `runTransaction`.
 */
export async function submitStepsToFirestore(params: {
  member: Member;
  logDate: string;
  isoWeek: number;
  steps: number;
  targetSteps: number;
  pctAchieved: number;
  ptsEarned: number;
  submittedHour: number;
  proofImageUrl?: string;
  proofSizeKB?: number;
  isDateVerified?: boolean;
  ocrDateStatus?: OcrDateStatus;
  ocrDateText?: string;
  isManualEdited?: boolean;
  isAdminCorrection?: boolean;
  adminCorrectionMessage?: string;
  newlyUnlockedBadges: string[];
  nextUnlockedBadgeIds: string[];
}): Promise<{ ptsDelta: number; totalPtsAfter: number }> {
  if (!db) return { ptsDelta: 0, totalPtsAfter: 0 };
  const {
    member,
    logDate,
    isoWeek,
    steps,
    targetSteps,
    pctAchieved,
    ptsEarned,
    submittedHour,
    proofImageUrl,
    proofSizeKB,
    isDateVerified,
    ocrDateStatus,
    ocrDateText,
    isManualEdited,
    isAdminCorrection,
    adminCorrectionMessage,
    newlyUnlockedBadges,
    nextUnlockedBadgeIds,
  } = params;

  const safeLogDate = sanitizeDateKey(logDate, new Date().toISOString().slice(0, 10));
  const safeIsoWeek = sanitizeBoundedInt(isoWeek, 1, 53, 1);
  const safeSteps = sanitizeBoundedInt(steps, 0, MAX_DAILY_STEPS, 0);
  const safeTargetSteps = sanitizeBoundedInt(targetSteps, MIN_BASE_STEPS, MAX_DAILY_STEPS, 5000);
  const safePctAchieved = sanitizeBoundedInt(pctAchieved, 0, 10000, 0);
  const safePtsEarned = sanitizeBoundedInt(ptsEarned, -50, 500, 0);
  const safeSubmittedHour = sanitizeBoundedInt(submittedHour, 0, 23, 12);

  const logId = `${member.id}_${safeLogDate}`;
  const monthKey = safeLogDate.slice(0, 7);
  const logRef = doc(db, 'dailyLogs', logId);
  const userRef = doc(db, 'users', member.id);

  try {
    const txResult = await runTransaction(db, async (tx) => {
      const [existingLogSnap, userSnap] = await Promise.all([tx.get(logRef), tx.get(userRef)]);
      const existingLog = existingLogSnap.exists()
        ? (existingLogSnap.data() as FirestoreDailyLogDoc)
        : null;
      const existingUser = userSnap.exists() ? (userSnap.data() as FirestoreUserDoc) : null;

      const previousPtsEarnedToday = existingLog ? Number(existingLog.ptsEarned) || 0 : 0;
      const previousPctAchieved = existingLog ? Number(existingLog.pctAchieved) || 0 : 0;
      const previousWasPassed = previousPctAchieved >= 100;
      const nowPassed = safePctAchieved >= 100;

      // Exact idempotent delta — works for both upward updates and Admin downward corrections!
      const ptsDelta = safePtsEarned - previousPtsEarnedToday;

      const currentTotalPts = existingUser ? Number(existingUser.totalPts) || 0 : member.baseCareerPts;
      const currentMonthlyPts = existingUser
        ? Number(existingUser.monthlyPts) || currentTotalPts
        : member.monthlyPts ?? member.baseCareerPts;
      const nextTotalPts = Math.max(0, currentTotalPts + ptsDelta);
      const nextMonthlyPts = Math.max(0, currentMonthlyPts + ptsDelta);

      const currentStreak = existingUser ? Number(existingUser.currentStreak) || 0 : member.streakDays;
      const currentMaxStreak = existingUser
        ? Number(existingUser.maxStreak) || currentStreak
        : member.maxStreak ?? currentStreak;
      const currentWeekPassDays = existingUser
        ? Number(existingUser.weekPassDays) || 0
        : member.weekPassDays;
      const currentBestPct = existingUser
        ? Number(existingUser.bestSingleDayPct) || 0
        : member.bestSingleDayPct;

      let nextStreak = currentStreak;
      let nextWeekPassDays = currentWeekPassDays;
      if (nowPassed && !previousWasPassed) {
        nextStreak = currentStreak + 1;
        nextWeekPassDays = Math.min(7, currentWeekPassDays + 1);
      } else if (isAdminCorrection && previousWasPassed && !nowPassed) {
        nextStreak = Math.max(0, currentStreak - 1);
        nextWeekPassDays = Math.max(0, currentWeekPassDays - 1);
      }

      // If Admin corrects down an erroneously inflated single-day % (like 49,149 -> 3,621), fix bestSingleDayPct too
      const nextBestPct =
        isAdminCorrection && previousPctAchieved >= currentBestPct && safePctAchieved < currentBestPct
          ? safePctAchieved
          : Math.max(currentBestPct, safePctAchieved);

      const logPayload: FirestoreDailyLogDoc = {
        userId: member.id,
        userName: member.name,
        logDate: safeLogDate,
        isoWeek: safeIsoWeek,
        monthKey,
        steps: safeSteps,
        targetSteps: safeTargetSteps,
        pctAchieved: safePctAchieved,
        ptsEarned: safePtsEarned,
        submittedHour: isAdminCorrection
          ? existingLog?.submittedHour ?? safeSubmittedHour
          : safeSubmittedHour,
        proofImageUrl: proofImageUrl ?? existingLog?.proofImageUrl ?? '',
        proofSizeKB: sanitizeBoundedInt(proofSizeKB ?? existingLog?.proofSizeKB ?? 0, 0, 5000, 0),
        isDateVerified: isDateVerified ?? existingLog?.isDateVerified ?? true,
        ocrDateStatus: ocrDateStatus ?? existingLog?.ocrDateStatus,
        ocrDateText: ocrDateText ?? existingLog?.ocrDateText ?? '',
        isManualEdited: Boolean(isManualEdited),
        createdAt: serverTimestamp(),
      };

      tx.set(logRef, logPayload, { merge: true });
      tx.set(
        userRef,
        {
          totalPts: nextTotalPts,
          monthlyPts: nextMonthlyPts,
          currentStreak: nextStreak,
          maxStreak: Math.max(currentMaxStreak, nextStreak),
          weekPassDays: nextWeekPassDays,
          consecutiveMissedDays: safeSteps > 0 ? 0 : existingUser?.consecutiveMissedDays ?? 0,
          bestSingleDayPct: nextBestPct,
          unlockedBadgeIds: nextUnlockedBadgeIds,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      return { ptsDelta, totalPtsAfter: nextTotalPts };
    });

    await addDoc(collection(db, 'activityFeed'), {
      userId: member.id,
      userName: member.name,
      eventType: 'step_update',
      message:
        adminCorrectionMessage ||
        `${member.name} logged ${safeSteps.toLocaleString()} steps (${safePctAchieved}%)`,
      steps: safeSteps,
      percent: safePctAchieved,
      pts: safePtsEarned,
      imageUrl: proofImageUrl || '',
      isDateVerified: isDateVerified ?? true,
      ocrDateStatus,
      ocrDateText: ocrDateText || '',
      isManualEdited: Boolean(isManualEdited),
      createdAt: serverTimestamp(),
    } satisfies FirestoreActivityDoc);

    for (const badgeId of newlyUnlockedBadges) {
      await addDoc(collection(db, 'activityFeed'), {
        userId: member.id,
        userName: member.name,
        eventType: 'badge_unlock',
        message: `${member.name} unlocked badge ${badgeId}`,
        badgeId,
        pts: 15,
        createdAt: serverTimestamp(),
      } satisfies FirestoreActivityDoc);
    }

    return txResult;
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `dailyLogs/${logId}`);
    throw err;
  }
}

/**
 * Post a new trail moment into `moments/{momentId}` and publish an `activityFeed` event
 */
export async function createMomentInFirestore(params: {
  member: Member;
  imageUrl: string;
  imageSizeKB?: number;
  caption: string;
  locationText: string;
  stepsTag: number;
  totalPtsAfter: number;
}): Promise<void> {
  if (!db) return;
  const safeStepsTag = sanitizeBoundedInt(params.stepsTag, 0, MAX_DAILY_STEPS, 0);
  const safeImageSizeKB = sanitizeBoundedInt(params.imageSizeKB ?? 0, 0, 5000, 0);
  const safeTotalPtsAfter = sanitizeBoundedInt(params.totalPtsAfter, 0, 10_000_000, 0);
  const safeCaption = params.caption.trim().slice(0, 500);
  const safeLocation = params.locationText.trim().slice(0, 120);
  try {
    await addDoc(collection(db, 'moments'), {
      userId: params.member.id,
      userName: params.member.name,
      userAvatar: params.member.avatarUrl || '',
      caption: safeCaption,
      imageUrl: params.imageUrl,
      imageSizeKB: safeImageSizeKB,
      locationText: safeLocation,
      stepsTag: safeStepsTag,
      likesCount: 1,
      likedBy: [params.member.id],
      createdAt: serverTimestamp(),
    } satisfies FirestoreMomentDoc);

    await saveUserProfileToFirestore(params.member.id, params.member, safeTotalPtsAfter);

    await addDoc(collection(db, 'activityFeed'), {
      userId: params.member.id,
      userName: params.member.name,
      eventType: 'moment_post',
      message: `${params.member.name} shared a trail moment at ${safeLocation}`,
      steps: safeStepsTag,
      imageUrl: params.imageUrl,
      createdAt: serverTimestamp(),
    } satisfies FirestoreActivityDoc);
  } catch (err) {
    logFirestoreError(err, OperationType.CREATE, 'moments');
    throw err;
  }
}

/**
 * Toggle like on a moment in Firestore atomically
 */
export async function toggleMomentLikeInFirestore(params: {
  momentId: string;
  authorId: string;
  actorId: string;
  alreadyLiked: boolean;
}): Promise<void> {
  if (!db) return;
  try {
    await updateDoc(doc(db, 'moments', params.momentId), {
      likedBy: params.alreadyLiked ? arrayRemove(params.actorId) : arrayUnion(params.actorId),
      likesCount: increment(params.alreadyLiked ? -1 : 1),
    });
    await setDoc(
      doc(db, 'users', params.authorId),
      {
        momentsLikesReceived: increment(params.alreadyLiked ? -1 : 1),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, `moments/${params.momentId}`);
    throw err;
  }
}

/**
 * Deploy Season 2 Guardian Shield in Firestore
 */
export async function deployShieldInFirestore(params: {
  actor: Member;
  target: Member;
  actorTotalPts: number;
}): Promise<void> {
  if (!db) return;
  try {
    await setDoc(
      doc(db, 'users', params.target.id),
      {
        shieldActiveToday: true,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await saveUserProfileToFirestore(params.actor.id, params.actor, params.actorTotalPts);

    await addDoc(collection(db, 'activityFeed'), {
      userId: params.actor.id,
      userName: params.actor.name,
      targetUserId: params.target.id,
      eventType: 'shield_gift',
      message: `${params.actor.name} deployed a Guardian Shield for ${params.target.name}`,
      createdAt: serverTimestamp(),
    } satisfies FirestoreActivityDoc);
  } catch (err) {
    logFirestoreError(err, OperationType.UPDATE, `users/${params.target.id}`);
    throw err;
  }
}

/**
 * Publish a member_join activity event
 */
export async function publishMemberJoinEvent(member: Member): Promise<void> {
  if (!db) return;
  try {
    await addDoc(collection(db, 'activityFeed'), {
      userId: member.id,
      userName: member.name,
      eventType: 'member_join',
      message: `${member.name} joined The Walking Wacom`,
      createdAt: serverTimestamp(),
    } satisfies FirestoreActivityDoc);
  } catch (err) {
    logFirestoreError(err, OperationType.CREATE, 'activityFeed');
  }
}

/**
 * Admin Permission 5: Export Full Cloud Firestore Backup (.JSON)
 */
export async function exportFullFirestoreBackupJson(): Promise<{
  exportedAt: string;
  projectId: string;
  counts: { users: number; dailyLogs: number; activityFeed: number; moments: number };
  data: {
    users: Array<Record<string, unknown>>;
    dailyLogs: Array<Record<string, unknown>>;
    activityFeed: Array<Record<string, unknown>>;
    moments: Array<Record<string, unknown>>;
  };
}> {
  const exportedAt = new Date().toISOString();
  if (!db) {
    return {
      exportedAt,
      projectId: 'the-walking-wacom',
      counts: { users: 0, dailyLogs: 0, activityFeed: 0, moments: 0 },
      data: { users: [], dailyLogs: [], activityFeed: [], moments: [] },
    };
  }

  const normalizeDoc = (id: string, raw: Record<string, unknown>) => {
    const out: Record<string, unknown> = { id };
    for (const [k, v] of Object.entries(raw)) {
      if (v instanceof Timestamp) {
        out[k] = v.toDate().toISOString();
      } else if (
        v &&
        typeof v === 'object' &&
        'toDate' in v &&
        typeof (v as { toDate: () => Date }).toDate === 'function'
      ) {
        out[k] = (v as { toDate: () => Date }).toDate().toISOString();
      } else {
        out[k] = v;
      }
    }
    return out;
  };

  const [usersSnap, logsSnap, feedSnap, momentsSnap] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'dailyLogs')),
    getDocs(collection(db, 'activityFeed')),
    getDocs(collection(db, 'moments')),
  ]);

  const users = usersSnap.docs.map((d) => normalizeDoc(d.id, d.data()));
  const dailyLogs = logsSnap.docs.map((d) => normalizeDoc(d.id, d.data()));
  const activityFeed = feedSnap.docs.map((d) => normalizeDoc(d.id, d.data()));
  const moments = momentsSnap.docs.map((d) => normalizeDoc(d.id, d.data()));

  return {
    exportedAt,
    projectId: 'the-walking-wacom',
    counts: {
      users: users.length,
      dailyLogs: dailyLogs.length,
      activityFeed: activityFeed.length,
      moments: moments.length,
    },
    data: { users, dailyLogs, activityFeed, moments },
  };
}

/**
 * Optional 1-click admin action to seed the 12 sample members & logs into Firestore
 */
export async function seedSampleTeamToFirestore(seed: AppState, logDate: string): Promise<void> {
  if (!db) return;
  const { isoWeek } = getISOWeekInfo();
  const monthKey = logDate.slice(0, 7);
  const batch = writeBatch(db);

  seed.members.forEach((m) => {
    const isAlex = isAlexAdminName(m.name);
    const role: AccessRole = isAlex ? 'admin' : 'member';
    const userRef = doc(db!, 'users', m.id);
    batch.set(
      userRef,
      {
        displayName: isAlex ? 'Alex' : m.name,
        avatarUrl: m.avatarUrl || '',
        role,
        jobTitle: m.role,
        baseSteps: m.week1Capacity,
        weeklyMode: m.currentTier,
        tierGrowthPct: m.tierGrowthPct,
        squadColor: squadIdToFirestoreColor(m.squad),
        totalPts: m.baseCareerPts,
        monthlyPts: m.baseCareerPts,
        currentStreak: m.streakDays,
        maxStreak: m.streakDays,
        weekPassDays: m.weekPassDays,
        consecutiveMissedDays: m.consecutiveMissedDays,
        shieldsCount: m.shieldsRemaining,
        shieldActiveToday: m.shieldActiveToday,
        bestSingleDayPct: m.bestSingleDayPct,
        momentsLikesReceived: m.momentsLikesReceived,
        unlockedBadgeIds: m.unlockedBadgeIds,
        frozenDates: [],
        customFreezeQuota: 3,
        customBaseFlexPct: 15,
        joinedAt: serverTimestamp(),
        joinedAtDate: m.joinedAtDate || logDate,
        updatedAt: serverTimestamp(),
      } satisfies FirestoreUserDoc,
      { merge: true }
    );

    if (m.todaySteps > 0) {
      const logId = `${m.id}_${logDate}`;
      const logRef = doc(db!, 'dailyLogs', logId);
      const target = calculateTodayTarget(m);
      const pct = Math.round((m.todaySteps / Math.max(1, target)) * 100);
      batch.set(
        logRef,
        {
          userId: m.id,
          userName: isAlex ? 'Alex' : m.name,
          logDate,
          isoWeek,
          monthKey,
          steps: m.todaySteps,
          targetSteps: target,
          pctAchieved: pct,
          ptsEarned: pct >= 100 ? 15 : 0,
          submittedHour: m.todaySubmittedHour ?? 18,
          proofImageUrl: m.todayProofImage || '',
          proofSizeKB: 0,
          isDateVerified: true,
          createdAt: serverTimestamp(),
        } satisfies FirestoreDailyLogDoc,
        { merge: true }
      );
    }
  });

  seed.moments.forEach((mom) => {
    const author = seed.members.find((m) => m.id === mom.memberId);
    const momRef = doc(db!, 'moments', mom.id);
    batch.set(
      momRef,
      {
        userId: mom.memberId,
        userName: author?.name || 'Wacom Walker',
        userAvatar: author?.avatarUrl || '',
        caption: mom.caption,
        imageUrl: mom.imageUrl,
        imageSizeKB: mom.imageSizeKB ?? 62,
        locationText: mom.location,
        stepsTag: mom.stepsTag,
        likesCount: mom.likedByIds.length,
        likedBy: mom.likedByIds,
        createdAt: serverTimestamp(),
      } satisfies FirestoreMomentDoc,
      { merge: true }
    );
  });

  try {
    await batch.commit();
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, 'batch_seed');
    throw err;
  }
}

type BatchOp =
  | { type: 'delete'; ref: DocumentReference }
  | { type: 'set'; ref: DocumentReference; data: Record<string, unknown> };

async function commitBatchOpsChunked(ops: BatchOp[], chunkSize = 400): Promise<void> {
  if (!db || ops.length === 0) return;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const slice = ops.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const op of slice) {
      if (op.type === 'delete') {
        batch.delete(op.ref);
      } else {
        batch.set(op.ref, op.data, { merge: true });
      }
    }
    await batch.commit();
  }
}

/**
 * Admin Permission 1: Global Season Reset
 * Resets totalPts, monthlyPts, currentStreak, maxStreak, shieldsCount = 0, frozenDates = [],
 * joinedAt = today for all users, deletes dailyLogs & activityFeed (optionally moments),
 * while preserving accounts, Avatars, names, PINs, Google link & baseSteps.
 */
export async function resetGlobalSeasonInFirestore(params: {
  todayDateKey: string;
  deleteMoments: boolean;
}): Promise<{ usersReset: number; logsDeleted: number; feedDeleted: number; momentsDeleted: number }> {
  if (!db) return { usersReset: 0, logsDeleted: 0, feedDeleted: 0, momentsDeleted: 0 };
  try {
    const [usersSnap, logsSnap, feedSnap, momentsSnap] = await Promise.all([
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'dailyLogs')),
      getDocs(collection(db, 'activityFeed')),
      params.deleteMoments ? getDocs(collection(db, 'moments')) : Promise.resolve(null),
    ]);

    const ops: BatchOp[] = [];

    usersSnap.docs.forEach((d) => {
      ops.push({
        type: 'set',
        ref: d.ref,
        data: {
          totalPts: 0,
          monthlyPts: 0,
          currentStreak: 0,
          maxStreak: 0,
          weekPassDays: 0,
          consecutiveMissedDays: 0,
          shieldsCount: 0,
          shieldActiveToday: false,
          bestSingleDayPct: 0,
          unlockedBadgeIds: [],
          frozenDates: [],
          pendingFreezeRequests: [],
          weeklyEditCount: 0,
          weeklyEditWeekKey: '',
          joinedAt: serverTimestamp(),
          joinedAtDate: params.todayDateKey,
          updatedAt: serverTimestamp(),
        },
      });
    });

    logsSnap.docs.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
    feedSnap.docs.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
    if (momentsSnap) {
      momentsSnap.docs.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
    }

    await commitBatchOpsChunked(ops);

    return {
      usersReset: usersSnap.size,
      logsDeleted: logsSnap.size,
      feedDeleted: feedSnap.size,
      momentsDeleted: momentsSnap ? momentsSnap.size : 0,
    };
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, 'global_season_reset');
    throw err;
  }
}

/**
 * Admin Permission 2: Single Member Reset
 */
export async function resetSingleMemberInFirestore(params: {
  userId: string;
  todayDateKey: string;
}): Promise<{ logsDeleted: number }> {
  if (!db) return { logsDeleted: 0 };
  try {
    const logsSnap = await getDocs(
      query(collection(db, 'dailyLogs'), where('userId', '==', params.userId))
    );

    const ops: BatchOp[] = [
      {
        type: 'set',
        ref: doc(db, 'users', params.userId),
        data: {
          totalPts: 0,
          monthlyPts: 0,
          currentStreak: 0,
          maxStreak: 0,
          weekPassDays: 0,
          consecutiveMissedDays: 0,
          shieldActiveToday: false,
          bestSingleDayPct: 0,
          unlockedBadgeIds: [],
          frozenDates: [],
          pendingFreezeRequests: [],
          joinedAt: serverTimestamp(),
          joinedAtDate: params.todayDateKey,
          updatedAt: serverTimestamp(),
        },
      },
    ];

    logsSnap.docs.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));

    await commitBatchOpsChunked(ops);
    return { logsDeleted: logsSnap.size };
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `users/${params.userId}`);
    throw err;
  }
}

/**
 * Admin Permission 3: Single or Bulk Delete Members + Related DailyLogs via writeBatch
 */
export async function deleteMembersWithLogsInFirestore(
  userIds: string[]
): Promise<{ deletedUsers: number; deletedLogs: number }> {
  if (!db || userIds.length === 0) return { deletedUsers: 0, deletedLogs: 0 };
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  try {
    const ops: BatchOp[] = [];
    let deletedLogs = 0;

    for (const uid of uniqueIds) {
      ops.push({ type: 'delete', ref: doc(db, 'users', uid) });
      const logsSnap = await getDocs(
        query(collection(db, 'dailyLogs'), where('userId', '==', uid))
      );
      deletedLogs += logsSnap.size;
      logsSnap.docs.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
    }

    await commitBatchOpsChunked(ops);
    return { deletedUsers: uniqueIds.length, deletedLogs };
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, `users[${uniqueIds.length}]`);
    throw err;
  }
}
