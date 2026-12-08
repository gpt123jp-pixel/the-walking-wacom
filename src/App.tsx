import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  BarChart3,
  Camera,
  Footprints,
  Newspaper,
  Plus,
  Shield,
  Zap,
} from 'lucide-react';
import {
  AdminModal,
  QuickRegisterModal,
  ShareModal,
  WeeklyTierModal,
} from './components/AppModals';
import { FeedTab } from './components/FeedTab';
import { MomentsTab } from './components/MomentsTab';
import { ProgressTab } from './components/ProgressTab';
import { TodayTab } from './components/TodayTab';
import { WacomFiveConesLogo } from './components/WacomLogo';
import { createInitialAppState } from './data/seedData';
import { TRANSLATIONS } from './i18n/translations';
import {
  auth,
  isFirebaseConfigured,
  signInAnonymousUser,
  signInWithGoogleOptional,
  testFirestoreConnection,
} from './lib/firebase';
import {
  adminUpdateUserInFirestore,
  createMomentInFirestore,
  deployShieldInFirestore,
  FirestoreDailyLogDoc,
  FirestoreUserDoc,
  isAlexAdminName,
  mapFirestoreUserToMember,
  publishMemberJoinEvent,
  saveUserProfileToFirestore,
  seedSampleTeamToFirestore,
  submitStepsToFirestore,
  subscribeRealtimeCollections,
  toggleMomentLikeInFirestore,
} from './lib/firestoreSync';
import {
  AccessRole,
  ActivityEvent,
  AppState,
  Language,
  Member,
  MomentPost,
  SeasonId,
  SharePayload,
  SquadId,
  TabId,
  TierId,
  WeatherData,
} from './types/wacom';
import {
  buildWeatherData,
  calculateMemberTodayBreakdown,
  evaluateEarnedBadgeIds,
  fetchGPSWeather,
  getISOWeekInfo,
  getLocalTimeInTimezone,
  getMemberTotalPts,
  getTodayTargetSteps,
  isMemberPassedToday,
  TIER_CONFIGS,
} from './utils/scoring';

const STORAGE_KEY = 'the_walking_wacom_state_v1';
const LANGUAGES: Language[] = ['VN', 'EN', 'ZH', 'JA'];
const AVATAR_PALETTE = ['#00ADE3', '#E10E75', '#8FC341', '#F9D00E'];

function loadPersistedState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialAppState();
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed || !Array.isArray(parsed.members) || parsed.members.length === 0) {
      return createInitialAppState();
    }
    return parsed;
  } catch {
    return createInitialAppState();
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadPersistedState());
  const [weather, setWeather] = useState<WeatherData>(() =>
    buildWeatherData({
      temperature: 29.4,
      weatherCode: 1,
      precipitation: 0,
      windSpeed: 8.5,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh',
      locationName: 'Ho Chi Minh City',
      isSimulated: false,
      simCondition: 'live',
    })
  );
  const [isRefreshingWeather, setIsRefreshingWeather] = useState(false);
  const [clockTick, setClockTick] = useState(0);

  // Firebase Auth & Real-time Cloud Sync state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncMode, setSyncMode] = useState<'cloud' | 'local'>(
    isFirebaseConfigured ? 'cloud' : 'local'
  );
  const cloudUsersRef = useRef<Array<{ id: string; data: FirestoreUserDoc }>>([]);
  const cloudLogsRef = useRef<Array<{ id: string; data: FirestoreDailyLogDoc }>>([]);

  // Modals
  const [registerOpen, setRegisterOpen] = useState(false);
  const [tierModalOpen, setTierModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  // Always mirror state to localStorage as instant cache & seamless offline fallback
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  // Boot Firebase Anonymous Auth + startup Firestore connectivity test
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setSyncMode('local');
      setAuthReady(true);
      return;
    }

    let cancelled = false;
    testFirestoreConnection().then((ok) => {
      if (!cancelled && !ok) {
        setSyncMode('local');
      }
    });

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      if (user) {
        setFirebaseUser(user);
        setAuthReady(true);
      } else {
        try {
          const anon = await signInAnonymousUser();
          if (!cancelled) {
            setFirebaseUser(anon);
            setAuthReady(true);
          }
        } catch (err) {
          console.warn('[Firebase Auth] Anonymous sign-in unavailable; falling back to localStorage:', err);
          if (!cancelled) {
            setSyncMode('local');
            setAuthReady(true);
          }
        }
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
    };
  }, []);

  // Fetch live GPS weather via Open-Meteo on startup
  const refreshLiveWeather = useCallback(async () => {
    setIsRefreshingWeather(true);
    try {
      const live = await fetchGPSWeather();
      setWeather(live);
    } finally {
      setIsRefreshingWeather(false);
    }
  }, []);

  useEffect(() => {
    refreshLiveWeather();
  }, [refreshLiveWeather]);

  // Live 1-second timer for GPS local clock & 00:00 midnight reset countdown
  useEffect(() => {
    const id = window.setInterval(() => {
      setClockTick((n) => n + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const localTime = useMemo(
    () => getLocalTimeInTimezone(weather.timezone),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weather.timezone, clockTick]
  );

  const isoWeekInfo = useMemo(() => getISOWeekInfo(new Date()), [localTime.dateKey]);

  // Merge live Cloud Firestore `users` + today's `dailyLogs` into React state
  const mergeCloudMembersIntoState = useCallback(() => {
    const users = cloudUsersRef.current;
    if (users.length === 0) return; // Keep local 12-member preview visible until Cloud has members

    const logByUser = new Map<string, FirestoreDailyLogDoc>();
    cloudLogsRef.current.forEach(({ data }) => {
      if (data.userId) logByUser.set(data.userId, data);
    });

    setState((prev) => {
      const existingById = new Map(prev.members.map((m) => [m.id, m]));
      const mappedCloudMembers = users.map(({ id, data }) =>
        mapFirestoreUserToMember(id, data, logByUser.get(id), existingById.get(id))
      );

      // Keep active member sticky on device: prefer existing activeMemberId if present in cloud,
      // otherwise match firebaseUser.uid if registered, else first cloud member.
      const hasCurrentActive = mappedCloudMembers.some((m) => m.id === prev.activeMemberId);
      const uidMatch = firebaseUser?.uid
        ? mappedCloudMembers.find((m) => m.id === firebaseUser.uid)
        : undefined;
      const nextActiveId = hasCurrentActive
        ? prev.activeMemberId
        : uidMatch
        ? uidMatch.id
        : mappedCloudMembers[0]?.id || prev.activeMemberId;

      return {
        ...prev,
        members: mappedCloudMembers,
        activeMemberId: nextActiveId,
      };
    });
  }, [firebaseUser?.uid]);

  // Real-time onSnapshot listeners for users, dailyLogs, moments, activityFeed
  const uid = firebaseUser?.uid;
  useEffect(() => {
    if (!authReady || !uid || syncMode !== 'cloud') return;

    const unsubscribe = subscribeRealtimeCollections({
      logDate: localTime.dateKey,
      onUsers: (rows) => {
        cloudUsersRef.current = rows;
        mergeCloudMembersIntoState();
      },
      onDailyLogs: (rows) => {
        cloudLogsRef.current = rows;
        mergeCloudMembersIntoState();
      },
      onMoments: (cloudMoments) => {
        if (cloudMoments.length > 0) {
          setState((prev) => ({ ...prev, moments: cloudMoments }));
        }
      },
      onActivities: (cloudActivities) => {
        if (cloudActivities.length > 0) {
          setState((prev) => ({ ...prev, activities: cloudActivities }));
        }
      },
      onError: () => {
        // Gracefully degrade to localStorage so Preview never breaks if rules/network fail
        setSyncMode('local');
      },
    });

    return unsubscribe;
  }, [authReady, uid, syncMode, localTime.dateKey, mergeCloudMembersIntoState]);

  // Auto-reset at 00:00 in GPS local timezone when the date rolls over
  const performMidnightReset = useCallback(
    (newDateKey: string) => {
      setState((prev) => {
        const passedCount = prev.members.filter((m) => isMemberPassedToday(m, weather)).length;
        const passRate = prev.members.length > 0 ? passedCount / prev.members.length : 0;

        const nextMembers = prev.members.map((m) => {
          const breakdown = calculateMemberTodayBreakdown(m, weather, passRate);
          const nextCareer = Math.max(0, m.baseCareerPts + breakdown.totalTodayPts);
          const missedToday = m.todaySteps === 0;
          return {
            ...m,
            baseCareerPts: nextCareer,
            todaySteps: 0,
            todaySubmittedAt: undefined,
            todaySubmittedHour: undefined,
            todayProofImage: undefined,
            todayProofSizeKB: undefined,
            shieldActiveToday: false,
            consecutiveMissedDays: missedToday ? m.consecutiveMissedDays + 1 : 0,
            streakDays: breakdown.passed ? m.streakDays : 0,
          };
        });

        return {
          ...prev,
          members: nextMembers,
          lastResetDateKey: newDateKey,
        };
      });
    },
    [weather]
  );

  useEffect(() => {
    if (state.lastResetDateKey && state.lastResetDateKey !== localTime.dateKey) {
      if (localTime.dateKey > state.lastResetDateKey) {
        performMidnightReset(localTime.dateKey);
      }
    }
  }, [localTime.dateKey, state.lastResetDateKey, performMidnightReset]);

  const t = TRANSLATIONS[state.language];
  const activeMember: Member =
    state.members.find((m) => m.id === state.activeMemberId) || state.members[0];

  const teamPassedCount = useMemo(
    () => state.members.filter((m) => isMemberPassedToday(m, weather)).length,
    [state.members, weather]
  );
  const teamTotalCount = state.members.length;
  const teamPassRate = teamTotalCount > 0 ? teamPassedCount / teamTotalCount : 0;

  // Handlers
  const handleCycleLanguage = () => {
    const idx = LANGUAGES.indexOf(state.language);
    const next = LANGUAGES[(idx + 1) % LANGUAGES.length];
    setState((prev) => ({ ...prev, language: next }));
  };

  const handleGoogleSignIn = async () => {
    const user = await signInWithGoogleOptional();
    if (user) {
      setFirebaseUser(user);
      setSyncMode('cloud');
      showToast(`Signed in: ${user.displayName || user.email || 'Google'}`);
      return { displayName: user.displayName, photoURL: user.photoURL };
    }
    return null;
  };

  const handleSubmitSteps = (steps: number, proofImage?: string, proofSizeKB?: number) => {
    const submittedHour = localTime.hour;
    const nowIso = new Date().toISOString();

    const targetMember = state.members.find((m) => m.id === state.activeMemberId);
    if (!targetMember) return;

    const target = getTodayTargetSteps(targetMember, weather);
    const wasPassed = targetMember.todaySteps >= target;
    const nowPassed = steps >= target;
    const percent = target > 0 ? Math.round((steps / target) * 100) : 0;

    const nextPassedCount =
      state.members.filter((m) => isMemberPassedToday(m, weather)).length +
      (nowPassed && !wasPassed ? 1 : !nowPassed && wasPassed ? -1 : 0);
    const nextTeamPassRate =
      state.members.length > 0 ? nextPassedCount / state.members.length : 0;

    const nextStreak =
      nowPassed && !wasPassed ? targetMember.streakDays + 1 : targetMember.streakDays;

    const updatedDraft: Member = {
      ...targetMember,
      todaySteps: steps,
      todaySubmittedAt: nowIso,
      todaySubmittedHour: submittedHour,
      todayProofImage: proofImage ?? targetMember.todayProofImage,
      todayProofSizeKB: proofSizeKB ?? targetMember.todayProofSizeKB,
      consecutiveMissedDays: steps > 0 ? 0 : targetMember.consecutiveMissedDays,
      streakDays: nextStreak,
      maxStreak: Math.max(targetMember.maxStreak ?? 0, nextStreak),
      weekPassDays:
        nowPassed && !wasPassed
          ? Math.min(7, targetMember.weekPassDays + 1)
          : targetMember.weekPassDays,
      bestSingleDayPct: Math.max(targetMember.bestSingleDayPct, percent),
    };

    const hasPostedMoment = state.moments.some((mom) => mom.memberId === updatedDraft.id);
    const nextBadgeIds = evaluateEarnedBadgeIds(
      updatedDraft,
      weather,
      nextTeamPassRate,
      hasPostedMoment
    );
    const newlyUnlocked = nextBadgeIds.filter(
      (id) => !targetMember.unlockedBadgeIds.includes(id)
    );

    const finalMember: Member = {
      ...updatedDraft,
      unlockedBadgeIds: nextBadgeIds,
      baseCareerPts: updatedDraft.baseCareerPts + newlyUnlocked.length * 15,
    };

    const breakdown = calculateMemberTodayBreakdown(
      finalMember,
      weather,
      nextTeamPassRate,
      steps,
      submittedHour,
      newlyUnlocked.length
    );
    const totalPtsAfter = Math.max(0, finalMember.baseCareerPts + breakdown.totalTodayPts);

    const newActivities: ActivityEvent[] = [
      {
        id: `act_${Date.now()}`,
        type: 'step_submit',
        memberId: finalMember.id,
        timestamp: nowIso,
        steps,
        percent,
        pts: breakdown.totalTodayPts,
        imageUrl: proofImage,
      },
      ...newlyUnlocked.map((bid, i) => ({
        id: `act_b_${Date.now()}_${i}`,
        type: 'badge_unlock' as const,
        memberId: finalMember.id,
        timestamp: nowIso,
        badgeId: bid,
        pts: 15,
      })),
    ];

    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === finalMember.id ? finalMember : m)),
      activities: [...newActivities, ...prev.activities].slice(0, 40),
    }));

    if (newlyUnlocked.length > 0) {
      showToast(
        `+${newlyUnlocked.length * 15} PTS · ${t.badges[newlyUnlocked[0]]?.name || newlyUnlocked[0]}`
      );
    } else if (nextTeamPassRate >= 0.8 && teamPassRate < 0.8) {
      showToast(t.feed.teamBonusUnlocked);
    } else if (nowPassed) {
      showToast(`PASS ${percent}% · +${breakdown.totalTodayPts} PTS`);
    }

    // Real-time Cloud Firestore write (dailyLogs + users + activityFeed)
    if (syncMode === 'cloud') {
      submitStepsToFirestore({
        member: finalMember,
        logDate: localTime.dateKey,
        isoWeek: isoWeekInfo.isoWeek,
        steps,
        targetSteps: target,
        pctAchieved: percent,
        ptsEarned: breakdown.totalTodayPts,
        totalPtsAfter,
        submittedHour,
        proofImageUrl: finalMember.todayProofImage,
        proofSizeKB: finalMember.todayProofSizeKB,
        newlyUnlockedBadges: newlyUnlocked,
      }).catch(() => {
        // Already persisted locally
      });
    }
  };

  const handleCreateMember = (data: {
    name: string;
    avatarUrl?: string;
    week1Capacity: number;
    tier: TierId;
    squad: SquadId;
  }) => {
    const authUid = firebaseUser?.uid;
    const uidAlreadyUsed = authUid ? state.members.some((m) => m.id === authUid) : false;
    const id = authUid && !uidAlreadyUsed ? authUid : `m_${Date.now()}`;

    const words = data.name.trim().split(/\s+/);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
        : data.name.slice(0, 2).toUpperCase();
    const color = AVATAR_PALETTE[state.members.length % AVATAR_PALETTE.length];
    const cfg = TIER_CONFIGS[data.tier];
    const isAlex = isAlexAdminName(data.name);
    const accessRole: AccessRole = isAlex ? 'admin' : 'member';

    const newMember: Member = {
      id,
      name: data.name,
      role: isAlex ? 'Admin · Wacom' : 'Wacom Walker',
      accessRole,
      isAdmin: isAlex,
      avatarUrl: data.avatarUrl,
      avatarColor: color,
      initials,
      squad: data.squad,
      week1Capacity: Math.max(3000, data.week1Capacity),
      currentTier: data.tier,
      tierGrowthPct: cfg.defaultPct,
      weeklyTierMap: { [isoWeekInfo.isoWeek]: data.tier },
      todaySteps: 0,
      streakDays: 0,
      maxStreak: 0,
      monthlyPts: 0,
      weekPassDays: 0,
      consecutiveMissedDays: 0,
      shieldActiveToday: false,
      shieldsRemaining: 2,
      baseCareerPts: 0,
      bestSingleDayPct: 0,
      momentsLikesReceived: 0,
      unlockedBadgeIds: [],
      weeklyHistory: [
        {
          isoWeek: isoWeekInfo.isoWeek,
          year: isoWeekInfo.isoYear,
          steps: 0,
          target: Math.max(3000, data.week1Capacity) * 7,
          pts: 0,
          passDays: 0,
        },
      ],
      monthlyHistory: Array.from({ length: 12 }, (_, idx) => ({
        month: idx + 1,
        year: isoWeekInfo.isoYear,
        steps: idx === new Date().getMonth() ? 0 : Math.round(data.week1Capacity * 12),
        target: data.week1Capacity * 30,
        pts: 0,
      })),
    };

    const joinEvent: ActivityEvent = {
      id: `act_join_${Date.now()}`,
      type: 'member_join',
      memberId: id,
      timestamp: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      activeMemberId: id,
      members: [newMember, ...prev.members],
      activities: [joinEvent, ...prev.activities].slice(0, 40),
    }));
    showToast(`${data.name}${isAlex ? ' (Admin)' : ''} · ${t.tiers[data.tier].name}`);

    if (syncMode === 'cloud') {
      saveUserProfileToFirestore(id, newMember, 0)
        .then(() => publishMemberJoinEvent(newMember))
        .catch(() => {});
    }
  };

  const handleSaveTier = (tier: TierId, growthPct: number, newAvatarUrl?: string) => {
    const updatedMember: Member = {
      ...activeMember,
      currentTier: tier,
      tierGrowthPct: growthPct,
      avatarUrl: newAvatarUrl !== undefined ? newAvatarUrl : activeMember.avatarUrl,
      weeklyTierMap: {
        ...activeMember.weeklyTierMap,
        [isoWeekInfo.isoWeek]: tier,
      },
    };

    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === updatedMember.id ? updatedMember : m)),
    }));
    showToast(`${isoWeekInfo.label}: ${t.tiers[tier].name} (+${growthPct.toFixed(1)}%)`);

    if (syncMode === 'cloud') {
      const totalPts = getMemberTotalPts(updatedMember, weather, teamPassRate);
      saveUserProfileToFirestore(updatedMember.id, updatedMember, totalPts).catch(() => {});
    }
  };

  const handleDeployShield = (pairId: string, targetMemberId: string) => {
    const nowIso = new Date().toISOString();
    const target = state.members.find((m) => m.id === targetMemberId);
    if (!target || target.shieldActiveToday) return;

    const alreadyHasBadge = activeMember.unlockedBadgeIds.includes('buddy_guardian');
    const updatedActor: Member = {
      ...activeMember,
      shieldsRemaining: Math.max(0, activeMember.shieldsRemaining - 1),
      unlockedBadgeIds: alreadyHasBadge
        ? activeMember.unlockedBadgeIds
        : [...activeMember.unlockedBadgeIds, 'buddy_guardian'],
      baseCareerPts: alreadyHasBadge ? activeMember.baseCareerPts : activeMember.baseCareerPts + 15,
    };

    const updatedTarget: Member = {
      ...target,
      shieldActiveToday: true,
    };

    const shieldEvent: ActivityEvent = {
      id: `act_sh_${Date.now()}`,
      type: 'shield_save',
      memberId: activeMember.id,
      targetMemberId,
      timestamp: nowIso,
    };

    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.id === targetMemberId) return updatedTarget;
        if (m.id === activeMember.id) return updatedActor;
        return m;
      }),
      buddyPairs: prev.buddyPairs.map((bp) =>
        bp.id === pairId ? { ...bp, shieldUsedCount: bp.shieldUsedCount + 1 } : bp
      ),
      activities: [shieldEvent, ...prev.activities].slice(0, 40),
    }));
    showToast(t.today.shieldProtectedNote);

    if (syncMode === 'cloud') {
      const actorPts = getMemberTotalPts(updatedActor, weather, teamPassRate);
      deployShieldInFirestore({
        actor: updatedActor,
        target: updatedTarget,
        actorTotalPts: actorPts,
      }).catch(() => {});
    }
  };

  const handleCreateMoment = (data: {
    imageUrl: string;
    imageSizeKB?: number;
    caption: string;
    location: string;
    stepsTag: number;
  }) => {
    const nowIso = new Date().toISOString();
    const post: MomentPost = {
      id: `mom_${Date.now()}`,
      memberId: activeMember.id,
      imageUrl: data.imageUrl,
      imageSizeKB: data.imageSizeKB,
      caption: data.caption,
      location: data.location,
      stepsTag: data.stepsTag,
      createdAt: nowIso,
      likedByIds: [activeMember.id],
    };

    const act: ActivityEvent = {
      id: `act_mom_${Date.now()}`,
      type: 'moment_post',
      memberId: activeMember.id,
      timestamp: nowIso,
      steps: data.stepsTag,
      imageUrl: data.imageUrl,
    };

    const alreadyHas = activeMember.unlockedBadgeIds.includes('trail_artist');
    const updatedActor: Member = {
      ...activeMember,
      unlockedBadgeIds: alreadyHas
        ? activeMember.unlockedBadgeIds
        : [...activeMember.unlockedBadgeIds, 'trail_artist'],
      baseCareerPts: alreadyHas ? activeMember.baseCareerPts : activeMember.baseCareerPts + 15,
    };

    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === updatedActor.id ? updatedActor : m)),
      moments: [post, ...prev.moments],
      activities: [act, ...prev.activities].slice(0, 40),
    }));

    if (syncMode === 'cloud') {
      const totalPtsAfter = getMemberTotalPts(updatedActor, weather, teamPassRate);
      createMomentInFirestore({
        member: updatedActor,
        imageUrl: data.imageUrl,
        imageSizeKB: data.imageSizeKB,
        caption: data.caption,
        locationText: data.location,
        stepsTag: data.stepsTag,
        totalPtsAfter,
      }).catch(() => {});
    }
  };

  const handleToggleLike = (momentId: string) => {
    const targetPost = state.moments.find((m) => m.id === momentId);
    if (!targetPost) return;
    const alreadyLiked = targetPost.likedByIds.includes(activeMember.id);
    const nextLikedIds = alreadyLiked
      ? targetPost.likedByIds.filter((id) => id !== activeMember.id)
      : [...targetPost.likedByIds, activeMember.id];

    setState((prev) => ({
      ...prev,
      moments: prev.moments.map((m) =>
        m.id === momentId ? { ...m, likedByIds: nextLikedIds } : m
      ),
      members: prev.members.map((mem) =>
        mem.id === targetPost.memberId
          ? {
              ...mem,
              momentsLikesReceived: Math.max(
                0,
                mem.momentsLikesReceived + (alreadyLiked ? -1 : 1)
              ),
            }
          : mem
      ),
    }));

    if (syncMode === 'cloud' && !momentId.startsWith('mom_')) {
      toggleMomentLikeInFirestore({
        momentId,
        authorId: targetPost.memberId,
        actorId: activeMember.id,
        alreadyLiked,
      }).catch(() => {});
    }
  };

  const handleToggleRsvp = (meetupId: string) => {
    setState((prev) => {
      const exists = prev.rsvpMeetupIds.includes(meetupId);
      return {
        ...prev,
        rsvpMeetupIds: exists
          ? prev.rsvpMeetupIds.filter((id) => id !== meetupId)
          : [...prev.rsvpMeetupIds, meetupId],
      };
    });
  };

  const handleAdminUpdateMember = async (
    memberId: string,
    patch: {
      accessRole: AccessRole;
      week1Capacity: number;
      baseCareerPts: number;
      streakDays: number;
      shieldsRemaining: number;
    }
  ) => {
    setState((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === memberId
          ? {
              ...m,
              accessRole: patch.accessRole,
              isAdmin: patch.accessRole === 'admin' || patch.accessRole === 'co_admin',
              week1Capacity: patch.week1Capacity,
              baseCareerPts: patch.baseCareerPts,
              streakDays: patch.streakDays,
              maxStreak: Math.max(m.maxStreak ?? 0, patch.streakDays),
              shieldsRemaining: patch.shieldsRemaining,
            }
          : m
      ),
    }));

    if (syncMode === 'cloud') {
      await adminUpdateUserInFirestore(memberId, {
        role: patch.accessRole,
        baseSteps: patch.week1Capacity,
        totalPts: patch.baseCareerPts,
        currentStreak: patch.streakDays,
        shieldsCount: patch.shieldsRemaining,
      }).catch(() => {});
    }
    showToast(`Updated role (${patch.accessRole}) & stats`);
  };

  const handleSeedCloud = async () => {
    const seed = createInitialAppState();
    try {
      await seedSampleTeamToFirestore(seed, localTime.dateKey);
      showToast('Synced 12 sample members to Cloud Firestore');
    } catch {
      showToast('Cloud write blocked by Firestore rules — running in local mode');
    }
  };

  const handleSimulateWeather = (mode: 'live' | 'nice' | 'rain' | 'heat') => {
    if (mode === 'live') {
      refreshLiveWeather();
      return;
    }
    const tz = weather.timezone;
    const loc = weather.locationName;
    if (mode === 'nice') {
      setWeather(
        buildWeatherData({
          temperature: 26.5,
          weatherCode: 1,
          precipitation: 0,
          windSpeed: 7.5,
          timezone: tz,
          locationName: loc,
          isSimulated: true,
          simCondition: 'nice',
        })
      );
    } else if (mode === 'rain') {
      setWeather(
        buildWeatherData({
          temperature: 24.8,
          weatherCode: 63,
          precipitation: 4.6,
          windSpeed: 15.2,
          timezone: tz,
          locationName: loc,
          isSimulated: true,
          simCondition: 'rain',
        })
      );
    } else {
      setWeather(
        buildWeatherData({
          temperature: 37.4,
          weatherCode: 0,
          precipitation: 0,
          windSpeed: 6.1,
          timezone: tz,
          locationName: loc,
          isSimulated: true,
          simCondition: 'heat',
        })
      );
    }
  };

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'today', label: t.tabs.today, icon: <Footprints className="w-5 h-5" /> },
    { id: 'progress', label: t.tabs.progress, icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'feed', label: t.tabs.feed, icon: <Newspaper className="w-5 h-5" /> },
    { id: 'moments', label: t.tabs.moments, icon: <Camera className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-dvh bg-[#0F1115] text-[#F2F4F8] flex flex-col">
      {/* Compact Sticky Top Header (56px height to respect 15% mobile sticky cap) */}
      <header className="sticky top-0 z-30 h-14 bg-[#0F1115]/92 backdrop-blur-md border-b border-[#262A34]">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2">
          {/* Brand Zone: Official 5-Cone Parchment Logo + Caveat Handwritten Title */}
          <button
            type="button"
            onClick={() => setState((prev) => ({ ...prev, activeTab: 'today' }))}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer shrink-0"
          >
            <WacomFiveConesLogo size={38} />
            <span className="font-handwritten text-[24px] sm:text-[28px] leading-none font-bold text-[#F9E8C4] whitespace-nowrap tracking-wide">
              The Walking Wacom
            </span>
          </button>

          {/* Desktop Center Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#9AA3B5]">
            {navItems.map((item) => {
              const active = state.activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, activeTab: item.id }))}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#00ADE3] text-[#F2F4F8] font-semibold'
                      : 'border-transparent hover:text-[#F2F4F8]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Action Controls: 4-Language Switcher | + | ⚡ | Alex */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <div className="hidden xl:inline-flex items-center p-0.5 rounded-lg bg-[#171A21] border border-[#262A34]">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, language: lang }))}
                  className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                    state.language === lang
                      ? 'bg-[#00ADE3] text-[#0F1115]'
                      : 'text-[#9AA3B5] hover:text-[#F2F4F8]'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleCycleLanguage}
              className="xl:hidden min-h-[40px] min-w-[40px] px-2 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-xs font-mono font-bold text-[#00ADE3] cursor-pointer whitespace-nowrap"
              title="VN | EN | ZH | JA"
              aria-label="Switch language"
            >
              {state.language}
            </button>

            {/* Add Member (+) */}
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-[#8FC341] cursor-pointer"
              title={t.header.addMember}
              aria-label={t.header.addMember}
            >
              <Plus className="w-4 h-4" />
            </button>

            {/* Weekly Tier (⚡) */}
            <button
              type="button"
              onClick={() => setTierModalOpen(true)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-[#F9D00E] cursor-pointer"
              title={t.header.selectTier}
              aria-label={t.header.selectTier}
            >
              <Zap className="w-4 h-4" />
            </button>

            {/* Admin (Alex) */}
            <button
              type="button"
              onClick={() => setAdminModalOpen(true)}
              className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-xs font-semibold text-[#F9E8C4] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title={t.header.admin}
            >
              <Shield className="w-3.5 h-3.5 text-[#E10E75] shrink-0" />
              <span>Alex</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {state.activeTab === 'today' && (
          <TodayTab
            t={t}
            member={activeMember}
            weather={weather}
            isoWeekLabel={isoWeekInfo.label}
            localTime={localTime}
            teamPassedCount={teamPassedCount}
            teamTotalCount={teamTotalCount}
            isRefreshingWeather={isRefreshingWeather}
            onRefreshWeather={refreshLiveWeather}
            onSubmitSteps={handleSubmitSteps}
            onOpenTierModal={() => setTierModalOpen(true)}
            onShare={(payload) => setSharePayload(payload)}
          />
        )}

        {state.activeTab === 'progress' && (
          <ProgressTab
            t={t}
            member={activeMember}
            weather={weather}
            isoWeek={isoWeekInfo.isoWeek}
            isoYear={isoWeekInfo.isoYear}
            teamPassRate={teamPassRate}
            onShare={(payload) => setSharePayload(payload)}
          />
        )}

        {state.activeTab === 'feed' && (
          <FeedTab
            t={t}
            members={state.members}
            activeMember={activeMember}
            weather={weather}
            activeSeason={state.activeSeason}
            activities={state.activities}
            buddyPairs={state.buddyPairs}
            countdownToMidnight={localTime.countdownToMidnight}
            isoWeekLabel={isoWeekInfo.label}
            onSelectSeason={(season: SeasonId) =>
              setState((prev) => ({ ...prev, activeSeason: season }))
            }
            onDeployShield={handleDeployShield}
            onShare={(payload) => setSharePayload(payload)}
          />
        )}

        {state.activeTab === 'moments' && (
          <MomentsTab
            t={t}
            moments={state.moments}
            members={state.members}
            activeMember={activeMember}
            weather={weather}
            rsvpMeetupIds={state.rsvpMeetupIds}
            onCreateMoment={handleCreateMoment}
            onToggleLike={handleToggleLike}
            onToggleRsvp={handleToggleRsvp}
            onShare={(payload) => setSharePayload(payload)}
          />
        )}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (58px compact) */}
      <nav
        aria-label="Primary"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0F1115]/95 backdrop-blur-md border-t border-[#262A34] pb-safe"
      >
        <div className="grid grid-cols-4 h-[58px]">
          {navItems.map((item) => {
            const active = state.activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setState((prev) => ({ ...prev, activeTab: item.id }))}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-[#00ADE3]' : 'text-[#9AA3B5]'
                }`}
              >
                {item.icon}
                <span className="text-[11px] font-medium leading-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Floating Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#171A21] border border-[#8FC341]/60 text-sm font-medium text-[#F9E8C4] shadow-xl whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}

      {/* Modals */}
      {registerOpen && (
        <QuickRegisterModal
          t={t}
          googleEmail={firebaseUser?.email}
          cloudReady={isFirebaseConfigured}
          onGoogleSignIn={handleGoogleSignIn}
          onClose={() => setRegisterOpen(false)}
          onCreateMember={handleCreateMember}
        />
      )}

      {tierModalOpen && (
        <WeeklyTierModal
          t={t}
          member={activeMember}
          weather={weather}
          isoWeekLabel={isoWeekInfo.label}
          onClose={() => setTierModalOpen(false)}
          onSaveTier={handleSaveTier}
        />
      )}

      {adminModalOpen && (
        <AdminModal
          t={t}
          members={state.members}
          activeMember={activeMember}
          weather={weather}
          syncMode={syncMode}
          googleEmail={firebaseUser?.email}
          onGoogleSignIn={handleGoogleSignIn}
          onSeedCloud={handleSeedCloud}
          onAdminUpdateMember={handleAdminUpdateMember}
          onClose={() => setAdminModalOpen(false)}
          onSwitchMember={(memberId) => setState((prev) => ({ ...prev, activeMemberId: memberId }))}
          onSimulateWeather={handleSimulateWeather}
          onTriggerMidnightReset={() => {
            performMidnightReset(localTime.dateKey);
            showToast('00:00 Daily Reset applied');
          }}
          onRestoreDemoData={() => {
            const fresh = createInitialAppState();
            setState((prev) => ({ ...fresh, language: prev.language }));
            showToast('12-member sample data restored');
          }}
        />
      )}

      {sharePayload && (
        <ShareModal
          t={t}
          payload={sharePayload}
          onClose={() => setSharePayload(null)}
        />
      )}
    </div>
  );
}
