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
  Member,
  MomentPost,
  SquadId,
  TierId,
} from '../types/wacom';
import { getISOWeekInfo, TIER_CONFIGS } from '../utils/scoring';
import { db, logFirestoreError, OperationType } from './firebase';

const AVATAR_PALETTE = ['#00ADE3', '#E10E75', '#8FC341', '#F9D00E'];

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
  eventType: 'step_update' | 'moment_post' | 'badge_unlock' | 'shield_gift' | 'member_join';
  message: string;
  steps?: number;
  percent?: number;
  pts?: number;
  badgeId?: string;
  imageUrl?: string;
  createdAt?: unknown;
}

export function isAlexAdminName(name: string): boolean {
  const clean = name.trim().toLowerCase();
  return clean === 'alex' || clean.startsWith('alex ') || clean.includes(' alex');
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
  if (typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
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
  const displayName = userDoc.displayName || 'Wacom Walker';
  const role: AccessRole = isAlexAdminName(displayName)
    ? 'admin'
    : userDoc.role === 'admin' || userDoc.role === 'co_admin'
    ? userDoc.role
    : 'member';

  const todayPts = todayLog ? Number(todayLog.ptsEarned) || 0 : 0;
  const totalPts = Number(userDoc.totalPts) || 0;
  const baseCareerPts = Math.max(0, totalPts - todayPts);

  const joinedAtTimestamp = userDoc.joinedAt ? toIsoString(userDoc.joinedAt) : existingLocal?.joinedAtTimestamp;
  const joinedAtDate =
    userDoc.joinedAtDate ||
    (joinedAtTimestamp ? joinedAtTimestamp.slice(0, 10) : existingLocal?.joinedAtDate);

  // Recompute baseline history if joinedAtDate changed or no existing history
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
    role: userDoc.jobTitle || (role === 'admin' ? 'Admin · Wacom' : role === 'co_admin' ? 'Co-Admin' : 'Wacom Walker'),
    accessRole: role,
    isAdmin: role === 'admin' || role === 'co_admin',
    avatarUrl: userDoc.avatarUrl || undefined,
    avatarColor: existingLocal?.avatarColor || colorForId(userId),
    initials: getInitials(displayName),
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
  };
}

/**
 * Subscribe in real time (onSnapshot) to all 4 collections for a given GPS logDate.
 * Automatically calls onError so App can fall back to localStorage cleanly if rules/network fail.
 */
export function subscribeRealtimeCollections(params: {
  logDate: string;
  onUsers: (users: Array<{ id: string; data: FirestoreUserDoc }>) => void;
  onDailyLogs: (logs: Array<{ id: string; data: FirestoreDailyLogDoc }>) => void;
  onMoments: (moments: MomentPost[]) => void;
  onActivities: (events: ActivityEvent[]) => void;
  onError: (err: unknown, path: string) => void;
}): () => void {
  if (!db) return () => {};
  const unsubs: Unsubscribe[] = [];

  // 1. users collection
  const usersQ = query(collection(db, 'users'), limit(100));
  unsubs.push(
    onSnapshot(
      usersQ,
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          data: d.data() as FirestoreUserDoc,
        }));
        params.onUsers(rows);
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, 'users');
        params.onError(err, 'users');
      }
    )
  );

  // 2. dailyLogs for current GPS date (YYYY-MM-DD)
  const logsQ = query(
    collection(db, 'dailyLogs'),
    where('logDate', '==', params.logDate),
    limit(100)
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

  // 3. moments collection
  const momentsQ = query(
    collection(db, 'moments'),
    orderBy('createdAt', 'desc'),
    limit(40)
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

  // 4. activityFeed collection
  const feedQ = query(
    collection(db, 'activityFeed'),
    orderBy('createdAt', 'desc'),
    limit(40)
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
  const computedRole: AccessRole = isAlexAdminName(member.name)
    ? 'admin'
    : member.accessRole || (member.isAdmin ? 'admin' : 'member');

  const payload: FirestoreUserDoc = {
    displayName: member.name,
    avatarUrl: member.avatarUrl || '',
    role: computedRole,
    jobTitle: member.role,
    baseSteps: Math.max(1000, member.week1Capacity),
    weeklyMode: member.currentTier,
    tierGrowthPct: member.tierGrowthPct,
    squadColor: squadIdToFirestoreColor(member.squad),
    totalPts,
    monthlyPts: member.monthlyPts ?? totalPts,
    currentStreak: member.streakDays,
    maxStreak: Math.max(member.maxStreak ?? 0, member.streakDays),
    weekPassDays: member.weekPassDays,
    consecutiveMissedDays: member.consecutiveMissedDays,
    shieldsCount: member.shieldsRemaining,
    shieldActiveToday: member.shieldActiveToday,
    bestSingleDayPct: member.bestSingleDayPct,
    momentsLikesReceived: member.momentsLikesReceived,
    unlockedBadgeIds: member.unlockedBadgeIds,
    updatedAt: serverTimestamp(),
  };

  if (member.joinedAtDate) {
    payload.joinedAtDate = member.joinedAtDate;
  }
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
 * Admin / Co-Admin update for a member's role or stats in `users/{userId}`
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
  }>
): Promise<void> {
  if (!db) return;
  const path = `users/${userId}`;
  try {
    await setDoc(
      doc(db, 'users', userId),
      {
        ...patch,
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
 * Submit or update today's steps in `dailyLogs/{userId}_{logDate}`, update `users/{userId}`,
 * and publish real-time `activityFeed` event(s).
 */
export async function submitStepsToFirestore(params: {
  member: Member;
  logDate: string;
  isoWeek: number;
  steps: number;
  targetSteps: number;
  pctAchieved: number;
  ptsEarned: number;
  totalPtsAfter: number;
  submittedHour: number;
  proofImageUrl?: string;
  proofSizeKB?: number;
  newlyUnlockedBadges: string[];
}): Promise<void> {
  if (!db) return;
  const {
    member,
    logDate,
    isoWeek,
    steps,
    targetSteps,
    pctAchieved,
    ptsEarned,
    totalPtsAfter,
    submittedHour,
    proofImageUrl,
    proofSizeKB,
    newlyUnlockedBadges,
  } = params;

  const logId = `${member.id}_${logDate}`;
  const monthKey = logDate.slice(0, 7);

  const logPayload: FirestoreDailyLogDoc = {
    userId: member.id,
    userName: member.name,
    logDate,
    isoWeek,
    monthKey,
    steps,
    targetSteps,
    pctAchieved,
    ptsEarned,
    submittedHour,
    proofImageUrl: proofImageUrl || '',
    proofSizeKB: proofSizeKB ?? 0,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'dailyLogs', logId), logPayload, { merge: true });
    await saveUserProfileToFirestore(member.id, member, totalPtsAfter);

    await addDoc(collection(db, 'activityFeed'), {
      userId: member.id,
      userName: member.name,
      eventType: 'step_update',
      message: `${member.name} logged ${steps.toLocaleString()} steps (${pctAchieved}%)`,
      steps,
      percent: pctAchieved,
      pts: ptsEarned,
      imageUrl: proofImageUrl || '',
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
  try {
    await addDoc(collection(db, 'moments'), {
      userId: params.member.id,
      userName: params.member.name,
      userAvatar: params.member.avatarUrl || '',
      caption: params.caption,
      imageUrl: params.imageUrl,
      imageSizeKB: params.imageSizeKB ?? 0,
      locationText: params.locationText,
      stepsTag: params.stepsTag,
      likesCount: 1,
      likedBy: [params.member.id],
      createdAt: serverTimestamp(),
    } satisfies FirestoreMomentDoc);

    await saveUserProfileToFirestore(params.member.id, params.member, params.totalPtsAfter);

    await addDoc(collection(db, 'activityFeed'), {
      userId: params.member.id,
      userName: params.member.name,
      eventType: 'moment_post',
      message: `${params.member.name} shared a trail moment at ${params.locationText}`,
      steps: params.stepsTag,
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
 * Optional 1-click admin action to seed the 12 demo members & logs into Firestore
 * (Only ever invoked explicitly by Admin Alex, never automatically on mount!)
 */
export async function seedSampleTeamToFirestore(seed: AppState, logDate: string): Promise<void> {
  if (!db) return;
  const { isoWeek } = getISOWeekInfo();
  const monthKey = logDate.slice(0, 7);
  const batch = writeBatch(db);

  seed.members.forEach((m) => {
    const role: AccessRole = isAlexAdminName(m.name) ? 'admin' : 'member';
    const userRef = doc(db!, 'users', m.id);
    batch.set(
      userRef,
      {
        displayName: m.name,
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
        joinedAt: serverTimestamp(),
        joinedAtDate: m.joinedAtDate || logDate,
        updatedAt: serverTimestamp(),
      } satisfies FirestoreUserDoc,
      { merge: true }
    );

    if (m.todaySteps > 0) {
      const logId = `${m.id}_${logDate}`;
      const logRef = doc(db!, 'dailyLogs', logId);
      const target = Math.round(m.week1Capacity * (1 + m.tierGrowthPct / 100) * 1.05);
      const pct = Math.round((m.todaySteps / Math.max(1, target)) * 100);
      batch.set(
        logRef,
        {
          userId: m.id,
          userName: m.name,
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
        imageSizeKB: mom.imageSizeKB ?? 72,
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
 * Resets totalPts, monthlyPts, currentStreak, maxStreak, shieldsCount = 0 and joinedAt = today for all users,
 * deletes all dailyLogs and activityFeed (and optionally moments), preserving accounts, Avatars, names & baseSteps.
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
 * Resets a single member's totalPts, monthlyPts, currentStreak = 0, joinedAt = today (re-enabling 3-day rookie grace),
 * and deletes only that member's dailyLogs.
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
