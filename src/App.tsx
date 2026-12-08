import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  Camera,
  Cloud,
  Footprints,
  Newspaper,
  Plus,
  RefreshCw,
  Shield,
  Zap,
} from 'lucide-react';
import { AdminConsoleModal } from './components/AdminConsoleModal';
import {
  QuickRegisterModal,
  ShareModal,
  WeeklyTierModal,
} from './components/AppModals';
import { FeedTab } from './components/FeedTab';
import { MomentsTab } from './components/MomentsTab';
import { OnboardingGate } from './components/OnboardingGate';
import { ProgressTab } from './components/ProgressTab';
import { TodayTab } from './components/TodayTab';
import { WacomFiveConesLogo } from './components/WacomLogo';
import { createInitialAppState } from './data/seedData';
import { TRANSLATIONS } from './i18n/translations';
import {
  auth,
  signInAnonymousUser,
  signInWithGoogleOptional,
  signOutCurrentUser,
  testFirestoreConnection,
} from './lib/firebase';
import {
  adminUpdateUserInFirestore,
  createMomentInFirestore,
  deleteMembersWithLogsInFirestore,
  deployShieldInFirestore,
  FirestoreDailyLogDoc,
  FirestoreUserDoc,
  isAlexAdminName,
  mapFirestoreUserToMember,
  publishMemberJoinEvent,
  resetGlobalSeasonInFirestore,
  resetSingleMemberInFirestore,
  saveUserProfileToFirestore,
  seedSampleTeamToFirestore,
  submitStepsToFirestore,
  subscribeRealtimeCollections,
  toggleMomentLikeInFirestore,
} from './lib/firestoreSync';
import {
  AccessRole,
  ActivityEvent,
  BuddyPair,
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

const PREFS_KEY = 'the_walking_wacom_ui_prefs_v3';
const LANGUAGES: Language[] = ['VN', 'EN', 'ZH', 'JA'];
const AVATAR_PALETTE = ['#00ADE3', '#E10E75', '#8FC341', '#F9D00E'];
const PAIR_ACCENTS = ['#00ADE3', '#E10E75', '#8FC341', '#F9D00E'];

interface UiPrefs {
  language: Language;
  activeTab: TabId;
  activeSeason: SeasonId;
  activeMemberId: string;
  onboardingCompleted: boolean;
  acknowledgedWeekKey: string;
  rsvpMeetupIds: string[];
}

function loadUiPrefs(): UiPrefs {
  const defaults: UiPrefs = {
    language: 'VN',
    activeTab: 'today',
    activeSeason: 'season0',
    activeMemberId: '',
    onboardingCompleted: false,
    acknowledgedWeekKey: '',
    rsvpMeetupIds: [],
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<UiPrefs>) };
  } catch {
    return defaults;
  }
}

export default function App() {
  // Lightweight UI preferences only — zero member/log/moment/feed data in localStorage
  const [prefs, setPrefs] = useState<UiPrefs>(() => loadUiPrefs());

  // 100% Cloud Firestore live state (no local demo data fallback)
  const [members, setMembers] = useState<Member[]>([]);
  const [moments, setMoments] = useState<MomentPost[]>([]);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);

  // Firebase Auth & Real-time Sync telemetry
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'connecting' | 'live' | 'error'>('connecting');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [initialCloudLoaded, setInitialCloudLoaded] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const cloudUsersRef = useRef<Array<{ id: string; data: FirestoreUserDoc }>>([]);
  const cloudLogsRef = useRef<Array<{ id: string; data: FirestoreDailyLogDoc }>>([]);

  // GPS Weather & live local clock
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
    }, 3400);
  }, []);

  // Save lightweight UI preferences only (language, tab, season, sticky memberId on device)
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  // Boot Firebase Auth directly (Anonymous Auth + persistence) & verify Cloud Firestore reachability
  useEffect(() => {
    let cancelled = false;

    testFirestoreConnection().then((res) => {
      if (!cancelled && !res.ok) {
        setSyncStatus('error');
        setSyncError(res.error || 'Không thể kết nối Cloud Firestore.');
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
          // Even if Anonymous Auth is not yet enabled in Firebase Console, mark authReady
          // so Firestore listener attempts direct connection and surfaces any exact rule/auth message.
          console.warn('[Firebase Auth] Anonymous sign-in error:', err);
          if (!cancelled) {
            setAuthReady(true);
          }
        }
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
    };
  }, [retryNonce]);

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

  // Recompute members directly from live Cloud Firestore `users` + today's `dailyLogs`
  const syncMembersFromCloudSnapshots = useCallback(() => {
    const users = cloudUsersRef.current;
    const logByUser = new Map<string, FirestoreDailyLogDoc>();
    cloudLogsRef.current.forEach(({ data }) => {
      if (data.userId) logByUser.set(data.userId, data);
    });

    setMembers((prevMembers) => {
      const prevById = new Map(prevMembers.map((m) => [m.id, m]));
      const mapped = users.map(({ id, data }) =>
        mapFirestoreUserToMember(id, data, logByUser.get(id), prevById.get(id))
      );

      setPrefs((prevPrefs) => {
        // Keep explicitly onboarded member if still present in Cloud Firestore
        if (prevPrefs.onboardingCompleted && prevPrefs.activeMemberId) {
          const exists = mapped.some((m) => m.id === prevPrefs.activeMemberId);
          if (exists) return prevPrefs;
        }
        // Auto-unlock only if this browser's authenticated Firebase UID already completed onboarding in Firestore
        const uidMatch = firebaseUser?.uid
          ? mapped.find(
              (m) =>
                m.id === firebaseUser.uid &&
                m.name.trim().length >= 2 &&
                m.week1Capacity >= 1000
            )
          : undefined;
        if (uidMatch) {
          return {
            ...prevPrefs,
            activeMemberId: uidMatch.id,
            onboardingCompleted: true,
            acknowledgedWeekKey:
              prevPrefs.acknowledgedWeekKey ||
              `${isoWeekInfo.isoYear}-${isoWeekInfo.label}`,
          };
        }
        // Otherwise stay strictly on OnboardingGate (never auto-enter another user's profile)
        if (!prevPrefs.onboardingCompleted && !prevPrefs.activeMemberId) {
          return prevPrefs;
        }
        return {
          ...prevPrefs,
          activeMemberId: '',
          onboardingCompleted: false,
        };
      });

      return mapped;
    });
  }, [firebaseUser?.uid, isoWeekInfo.isoYear, isoWeekInfo.label]);

  // Real-time Cloud Firestore onSnapshot subscriptions (100% live, zero local demo fallback)
  useEffect(() => {
    if (!authReady) return;
    setSyncStatus('connecting');
    setSyncError(null);

    const unsubscribe = subscribeRealtimeCollections({
      logDate: localTime.dateKey,
      onUsers: (rows) => {
        cloudUsersRef.current = rows;
        syncMembersFromCloudSnapshots();
        setSyncStatus('live');
        setSyncError(null);
        setInitialCloudLoaded(true);
      },
      onDailyLogs: (rows) => {
        cloudLogsRef.current = rows;
        syncMembersFromCloudSnapshots();
        setSyncStatus('live');
      },
      onMoments: (cloudMoments) => {
        setMoments(cloudMoments);
      },
      onActivities: (cloudActivities) => {
        setActivities(cloudActivities);
      },
      onError: (err, path) => {
        const msg = err instanceof Error ? err.message : String(err);
        setSyncStatus('error');
        setSyncError(`Firestore (${path}): ${msg}`);
        setInitialCloudLoaded(true);
      },
    });

    return unsubscribe;
  }, [authReady, localTime.dateKey, retryNonce, syncMembersFromCloudSnapshots]);

  const t = TRANSLATIONS[prefs.language];
  const activeMember: Member | null = useMemo(() => {
    if (!prefs.onboardingCompleted || !prefs.activeMemberId) return null;
    return members.find((m) => m.id === prefs.activeMemberId) || null;
  }, [members, prefs.activeMemberId, prefs.onboardingCompleted]);

  const isOnboarded = Boolean(
    activeMember &&
      activeMember.name.trim().length >= 2 &&
      activeMember.week1Capacity >= 1000
  );

  const canAccessAdmin = Boolean(
    activeMember &&
      (activeMember.accessRole === 'admin' ||
        activeMember.accessRole === 'co_admin' ||
        activeMember.isAdmin ||
        isAlexAdminName(activeMember.name))
  );

  const currentWeekKey = `${isoWeekInfo.isoYear}-${isoWeekInfo.label}`;
  const showNewWeekBanner = Boolean(
    isOnboarded &&
      activeMember &&
      prefs.acknowledgedWeekKey &&
      prefs.acknowledgedWeekKey !== currentWeekKey
  );

  const teamPassedCount = useMemo(
    () => members.filter((m) => isMemberPassedToday(m, weather)).length,
    [members, weather]
  );
  const teamTotalCount = members.length;
  const teamPassRate = teamTotalCount > 0 ? teamPassedCount / teamTotalCount : 0;

  // Dynamic Season 2 Buddy Pairs generated directly from live Cloud Firestore members
  const buddyPairs: BuddyPair[] = useMemo(() => {
    const pairs: BuddyPair[] = [];
    for (let i = 0; i + 1 < members.length; i += 2) {
      pairs.push({
        id: `pair_${members[i].id}_${members[i + 1].id}`,
        name: `Buddy Pair #${Math.floor(i / 2) + 1}`,
        memberAId: members[i].id,
        memberBId: members[i + 1].id,
        shieldUsedCount: 0,
        accent: PAIR_ACCENTS[Math.floor(i / 2) % PAIR_ACCENTS.length],
      });
    }
    return pairs;
  }, [members]);

  // Handlers
  const handleCycleLanguage = () => {
    const idx = LANGUAGES.indexOf(prefs.language);
    const next = LANGUAGES[(idx + 1) % LANGUAGES.length];
    setPrefs((prev) => ({ ...prev, language: next }));
  };

  const handleGoogleSignIn = async () => {
    const user = await signInWithGoogleOptional();
    setFirebaseUser(user);
    const matched = members.find(
      (m) => m.id === user.uid && m.name.trim().length >= 2 && m.week1Capacity >= 1000
    );
    if (matched) {
      setPrefs((prev) => ({
        ...prev,
        activeMemberId: matched.id,
        onboardingCompleted: true,
        acknowledgedWeekKey: prev.acknowledgedWeekKey || currentWeekKey,
        activeTab: 'today',
      }));
    }
    showToast(`Signed in: ${user.displayName || user.email || 'Google'}`);
    return { displayName: user.displayName, photoURL: user.photoURL };
  };

  const handleSelectExistingMember = (memberId: string) => {
    setPrefs((prev) => ({
      ...prev,
      activeMemberId: memberId,
      onboardingCompleted: true,
      acknowledgedWeekKey: prev.acknowledgedWeekKey || currentWeekKey,
      activeTab: 'today',
    }));
  };

  const handleResetToOnboarding = async () => {
    setPrefs((prev) => ({
      ...prev,
      activeMemberId: '',
      onboardingCompleted: false,
      acknowledgedWeekKey: '',
      activeTab: 'today',
    }));
    try {
      await signOutCurrentUser();
    } catch {
      // ignore sign-out error
    }
  };

  const handleSubmitSteps = async (
    steps: number,
    proofImage?: string,
    proofSizeKB?: number
  ) => {
    if (!activeMember) return;
    const submittedHour = localTime.hour;
    const nowIso = new Date().toISOString();

    const target = getTodayTargetSteps(activeMember, weather);
    const wasPassed = activeMember.todaySteps >= target;
    const nowPassed = steps >= target;
    const percent = target > 0 ? Math.round((steps / target) * 100) : 0;

    const nextPassedCount =
      members.filter((m) => isMemberPassedToday(m, weather)).length +
      (nowPassed && !wasPassed ? 1 : !nowPassed && wasPassed ? -1 : 0);
    const nextTeamPassRate = members.length > 0 ? nextPassedCount / members.length : 0;

    const nextStreak =
      nowPassed && !wasPassed ? activeMember.streakDays + 1 : activeMember.streakDays;

    const updatedDraft: Member = {
      ...activeMember,
      todaySteps: steps,
      todaySubmittedAt: nowIso,
      todaySubmittedHour: submittedHour,
      todayProofImage: proofImage ?? activeMember.todayProofImage,
      todayProofSizeKB: proofSizeKB ?? activeMember.todayProofSizeKB,
      consecutiveMissedDays: steps > 0 ? 0 : activeMember.consecutiveMissedDays,
      streakDays: nextStreak,
      maxStreak: Math.max(activeMember.maxStreak ?? 0, nextStreak),
      weekPassDays:
        nowPassed && !wasPassed
          ? Math.min(7, activeMember.weekPassDays + 1)
          : activeMember.weekPassDays,
      bestSingleDayPct: Math.max(activeMember.bestSingleDayPct, percent),
    };

    const hasPostedMoment = moments.some((mom) => mom.memberId === updatedDraft.id);
    const nextBadgeIds = evaluateEarnedBadgeIds(
      updatedDraft,
      weather,
      nextTeamPassRate,
      hasPostedMoment
    );
    const newlyUnlocked = nextBadgeIds.filter(
      (id) => !activeMember.unlockedBadgeIds.includes(id)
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
      newlyUnlocked.length,
      localTime.dateKey
    );
    const totalPtsAfter = Math.max(0, finalMember.baseCareerPts + breakdown.totalTodayPts);

    try {
      await submitStepsToFirestore({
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
      });

      if (newlyUnlocked.length > 0) {
        showToast(
          `+${newlyUnlocked.length * 15} PTS · ${t.badges[newlyUnlocked[0]]?.name || newlyUnlocked[0]}`
        );
      } else if (nextTeamPassRate >= 0.8 && teamPassRate < 0.8) {
        showToast(t.feed.teamBonusUnlocked);
      } else if (nowPassed) {
        showToast(`PASS ${percent}% · +${breakdown.totalTodayPts} PTS`);
      } else {
        showToast(`Đã đồng bộ ${steps.toLocaleString()} ${t.weather.stepsUnit} lên Cloud`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? `Lỗi ghi Firestore: ${err.message}` : 'Lỗi đồng bộ Cloud Firestore'
      );
    }
  };

  const handleCreateMember = async (data: {
    name: string;
    avatarUrl?: string;
    week1Capacity: number;
    tier: TierId;
    tierGrowthPct?: number;
    squad: SquadId;
  }) => {
    const createdFromAdmin = adminModalOpen;
    const authUid = firebaseUser?.uid;
    const uidAlreadyUsed = authUid ? members.some((m) => m.id === authUid) : false;
    const id =
      !createdFromAdmin && authUid && !uidAlreadyUsed
        ? authUid
        : `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const words = data.name.trim().split(/\s+/);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
        : data.name.slice(0, 2).toUpperCase();
    const color = AVATAR_PALETTE[members.length % AVATAR_PALETTE.length];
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
      week1Capacity: Math.max(1000, data.week1Capacity),
      currentTier: data.tier,
      tierGrowthPct: data.tierGrowthPct ?? cfg.defaultPct,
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
      weeklyHistory: [],
      monthlyHistory: [],
      joinedAtDate: localTime.dateKey,
      joinedAtTimestamp: new Date().toISOString(),
    };

    await saveUserProfileToFirestore(id, newMember, 0, { isNewUser: true });
    await publishMemberJoinEvent(newMember);
    setMembers((prev) => (prev.some((m) => m.id === id) ? prev : [...prev, newMember]));
    if (!createdFromAdmin) {
      setPrefs((prev) => ({
        ...prev,
        activeMemberId: id,
        onboardingCompleted: true,
        acknowledgedWeekKey: currentWeekKey,
        activeTab: 'today',
      }));
      showToast(`${data.name}${isAlex ? ' (Admin)' : ''} · Đã lưu & bật miễn trừ 3 ngày đầu`);
    } else {
      showToast(`Đã thêm thành viên ${data.name} lên Cloud Firestore (Miễn trừ 3 ngày đầu)`);
    }
  };

  const handleSaveTier = async (tier: TierId, growthPct: number, newAvatarUrl?: string) => {
    if (!activeMember) return;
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
    const totalPts = getMemberTotalPts(updatedMember, weather, teamPassRate, localTime.dateKey);
    try {
      await saveUserProfileToFirestore(updatedMember.id, updatedMember, totalPts);
      setPrefs((prev) => ({ ...prev, acknowledgedWeekKey: currentWeekKey }));
      showToast(`${isoWeekInfo.label}: ${t.tiers[tier].name} (+${growthPct.toFixed(1)}%)`);
    } catch {
      showToast('Không thể cập nhật Hệ tuần lên Cloud Firestore');
    }
  };

  const handleDeployShield = async (_pairId: string, targetMemberId: string) => {
    if (!activeMember) return;
    const target = members.find((m) => m.id === targetMemberId);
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

    try {
      const actorPts = getMemberTotalPts(updatedActor, weather, teamPassRate, localTime.dateKey);
      await deployShieldInFirestore({
        actor: updatedActor,
        target: updatedTarget,
        actorTotalPts: actorPts,
      });
      showToast(t.today.shieldProtectedNote);
    } catch {
      showToast('Không thể kích hoạt Khiên lên Cloud Firestore');
    }
  };

  const handleCreateMoment = async (data: {
    imageUrl: string;
    imageSizeKB?: number;
    caption: string;
    location: string;
    stepsTag: number;
  }) => {
    if (!activeMember) return;
    const alreadyHas = activeMember.unlockedBadgeIds.includes('trail_artist');
    const updatedActor: Member = {
      ...activeMember,
      unlockedBadgeIds: alreadyHas
        ? activeMember.unlockedBadgeIds
        : [...activeMember.unlockedBadgeIds, 'trail_artist'],
      baseCareerPts: alreadyHas ? activeMember.baseCareerPts : activeMember.baseCareerPts + 15,
    };
    const totalPtsAfter = getMemberTotalPts(updatedActor, weather, teamPassRate, localTime.dateKey);

    try {
      await createMomentInFirestore({
        member: updatedActor,
        imageUrl: data.imageUrl,
        imageSizeKB: data.imageSizeKB,
        caption: data.caption,
        locationText: data.location,
        stepsTag: data.stepsTag,
        totalPtsAfter,
      });
      showToast('Đã đăng khoảnh khắc lên Cloud Firestore');
    } catch {
      showToast('Không thể đăng ảnh lên Cloud Firestore');
    }
  };

  const handleToggleLike = async (momentId: string) => {
    if (!activeMember) return;
    const targetPost = moments.find((m) => m.id === momentId);
    if (!targetPost) return;
    const alreadyLiked = targetPost.likedByIds.includes(activeMember.id);

    try {
      await toggleMomentLikeInFirestore({
        momentId,
        authorId: targetPost.memberId,
        actorId: activeMember.id,
        alreadyLiked,
      });
    } catch {
      showToast('Không thể cập nhật lượt thích');
    }
  };

  const handleToggleRsvp = (meetupId: string) => {
    setPrefs((prev) => {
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
    await adminUpdateUserInFirestore(memberId, {
      role: patch.accessRole,
      baseSteps: patch.week1Capacity,
      totalPts: patch.baseCareerPts,
      currentStreak: patch.streakDays,
      shieldsCount: patch.shieldsRemaining,
    });
    showToast(`Đã lưu vai trò (${patch.accessRole}) lên Cloud Firestore`);
  };

  const handleSeedCloud = async () => {
    try {
      const seed = createInitialAppState();
      await seedSampleTeamToFirestore(seed, localTime.dateKey);
      showToast('Đã khởi tạo 12 thành viên lên Cloud Firestore thành công!');
    } catch (err) {
      showToast(
        err instanceof Error
          ? `Lỗi ghi Firestore: ${err.message}`
          : 'Cloud Firestore từ chối ghi — kiểm tra Rules'
      );
    }
  };

  const handleResetGlobalSeason = async (options: { deleteMoments: boolean }) => {
    try {
      await resetGlobalSeasonInFirestore({
        todayDateKey: localTime.dateKey,
        deleteMoments: options.deleteMoments,
      });
      showToast('Đã Reset toàn bộ mùa giải & kích hoạt lại 3 ngày miễn trừ trên Cloud Firestore!');
    } catch (err) {
      showToast(
        err instanceof Error ? `Lỗi Reset Toàn Hội: ${err.message}` : 'Không thể Reset dữ liệu toàn hội'
      );
      throw err;
    }
  };

  const handleResetSingleMember = async (member: Member) => {
    try {
      await resetSingleMemberInFirestore({
        userId: member.id,
        todayDateKey: localTime.dateKey,
      });
      showToast(`Đã Reset điểm của ${member.name} về 0 & bật lại 3 ngày miễn trừ!`);
    } catch (err) {
      showToast(
        err instanceof Error ? `Lỗi Reset cá nhân: ${err.message}` : 'Không thể Reset điểm thành viên'
      );
      throw err;
    }
  };

  const handleDeleteMembers = async (membersToDelete: Member[]) => {
    const safeTargets = membersToDelete.filter(
      (m) => !(isAlexAdminName(m.name) && (m.accessRole === 'admin' || Boolean(m.isAdmin)))
    );
    if (safeTargets.length === 0) {
      showToast('Tài khoản gốc Alex được bảo vệ, không thể xóa.');
      return;
    }
    try {
      await deleteMembersWithLogsInFirestore(safeTargets.map((m) => m.id));
      showToast(`Đã xóa vĩnh viễn ${safeTargets.length} thành viên khỏi Cloud Firestore`);
    } catch (err) {
      showToast(
        err instanceof Error ? `Lỗi xóa thành viên: ${err.message}` : 'Không thể xóa thành viên'
      );
      throw err;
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
      {/* Compact Sticky Top Header (56px height) with real Live Sync indicator */}
      <header className="sticky top-0 z-30 h-14 bg-[#0F1115]/92 backdrop-blur-md border-b border-[#262A34]">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2">
          {/* Brand Zone: Official 5-Cone Parchment Logo + Caveat Handwritten Title + Live Sync Badge */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setPrefs((prev) => ({ ...prev, activeTab: 'today' }))}
              className="flex items-center gap-2 min-w-0 cursor-pointer shrink-0"
            >
              <WacomFiveConesLogo size={36} />
              <span className="font-handwritten text-[22px] sm:text-[27px] leading-none font-bold text-[#F9E8C4] whitespace-nowrap tracking-wide">
                The Walking Wacom
              </span>
            </button>

            {/* Real-time Cloud Firestore Live Sync Badge */}
            <button
              type="button"
              onClick={() => {
                if (isOnboarded && canAccessAdmin) setAdminModalOpen(true);
              }}
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isOnboarded && canAccessAdmin ? 'cursor-pointer' : 'cursor-default'
              } ${
                syncStatus === 'live'
                  ? 'bg-[#8FC341]/12 border-[#8FC341]/40 text-[#8FC341]'
                  : syncStatus === 'error'
                  ? 'bg-[#E10E75]/15 border-[#E10E75]/45 text-[#E10E75]'
                  : 'bg-[#F9D00E]/12 border-[#F9D00E]/35 text-[#F9D00E]'
              }`}
              title={syncError || 'Cloud Firestore Real-time Sync (the-walking-wacom)'}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  syncStatus === 'live'
                    ? 'bg-[#8FC341]'
                    : syncStatus === 'error'
                    ? 'bg-[#E10E75]'
                    : 'bg-[#F9D00E]'
                }`}
              />
              <span>
                {syncStatus === 'live'
                  ? 'Live Sync'
                  : syncStatus === 'error'
                  ? 'Sync Error'
                  : 'Syncing...'}
              </span>
            </button>
          </div>

          {/* Desktop Center Nav Links (Unlocked only after completing initial onboarding) */}
          {isOnboarded && (
            <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-[#9AA3B5]">
              {navItems.map((item) => {
                const active = prefs.activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPrefs((prev) => ({ ...prev, activeTab: item.id }))}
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
          )}

          {/* Right Action Controls: Mobile Live dot | 4-Language Switcher | (Home Controls unlocked post-onboarding) */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Compact Mobile Live Sync Indicator */}
            <button
              type="button"
              onClick={() => {
                if (isOnboarded && canAccessAdmin) setAdminModalOpen(true);
              }}
              className={`sm:hidden inline-flex items-center gap-1 px-2 h-8 rounded-full border text-[10px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                isOnboarded && canAccessAdmin ? 'cursor-pointer' : 'cursor-default'
              } ${
                syncStatus === 'live'
                  ? 'bg-[#8FC341]/12 border-[#8FC341]/40 text-[#8FC341]'
                  : syncStatus === 'error'
                  ? 'bg-[#E10E75]/15 border-[#E10E75]/45 text-[#E10E75]'
                  : 'bg-[#F9D00E]/12 border-[#F9D00E]/35 text-[#F9D00E]'
              }`}
              title="Cloud Firestore Live Sync"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  syncStatus === 'live'
                    ? 'bg-[#8FC341]'
                    : syncStatus === 'error'
                    ? 'bg-[#E10E75]'
                    : 'bg-[#F9D00E]'
                }`}
              />
              <span>{syncStatus === 'live' ? 'Live' : syncStatus === 'error' ? 'Err' : '...'}</span>
            </button>

            <div className="hidden xl:inline-flex items-center p-0.5 rounded-lg bg-[#171A21] border border-[#262A34]">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setPrefs((prev) => ({ ...prev, language: lang }))}
                  className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                    prefs.language === lang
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
              {prefs.language}
            </button>

            {isOnboarded && (
              <>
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

                {/* Admin Console (Strictly visible to Alex & Co-Admin only) */}
                {canAccessAdmin && (
                  <button
                    type="button"
                    onClick={() => setAdminModalOpen(true)}
                    className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#E10E75]/45 text-xs font-semibold text-[#F9E8C4] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    title="Quản Trị Hội (Admin Console)"
                  >
                    <Shield className="w-3.5 h-3.5 text-[#E10E75] shrink-0" />
                    <span>Admin</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 lg:pb-12">
        {/* Cloud Firestore Connection Error Diagnostic Banner (Zero silent demo fallback) */}
        {syncStatus === 'error' && (
          <div className="mb-5 p-4 rounded-2xl bg-[#171A21] border border-[#E10E75]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-[#E10E75] shrink-0 mt-0.5" />
              <div className="min-w-0 text-xs space-y-1">
                <div className="font-semibold text-[#F2F4F8]">
                  Chưa thể đồng bộ Cloud Firestore (project: the-walking-wacom)
                </div>
                <p className="text-[#9AA3B5] font-mono break-words">{syncError}</p>
                <p className="text-[#D5DCE8]">
                  Kiểm tra lại Cloud Firestore Rules và bật Anonymous Auth trong Firebase Console.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRetryNonce((n) => n + 1)}
              className="min-h-[40px] px-4 rounded-xl bg-[#E10E75] hover:bg-[#F12286] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử kết nối lại</span>
            </button>
          </div>
        )}

        {/* Loading State while waiting for initial Cloud Firestore snapshot */}
        {!initialCloudLoaded ? (
          <div className="bg-[#171A21] border border-[#262A34] rounded-2xl p-10 text-center space-y-3">
            <Cloud className="w-8 h-8 text-[#00ADE3] mx-auto" />
            <div className="text-base font-semibold text-[#F2F4F8]">
              Đang kết nối trực tiếp Cloud Firestore...
            </div>
            <p className="text-xs font-mono text-[#9AA3B5]">
              Project: the-walking-wacom · Live Sync (onSnapshot)
            </p>
          </div>
        ) : !isOnboarded || !activeMember ? (
          /* Mandatory Initial Account, Baseline Capacity & Week 1 Target Gate */
          <OnboardingGate
            t={t}
            weather={weather}
            isoWeekLabel={isoWeekInfo.label}
            existingMembers={members}
            googleEmail={firebaseUser?.email}
            onGoogleSignIn={handleGoogleSignIn}
            onCompleteOnboarding={handleCreateMember}
            onSelectExistingMember={handleSelectExistingMember}
          />
        ) : (
          <>
            {/* Gentle New ISO Week Reminder Banner (keeps previous tier active automatically) */}
            {showNewWeekBanner && (
              <div className="mb-5 p-4 rounded-2xl bg-[#171A21] border border-[#F9D00E]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Zap className="w-5 h-5 text-[#F9D00E] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F9E8C4]">
                      {t.newWeekBanner.title} {isoWeekInfo.label}
                    </div>
                    <p className="text-xs text-[#9AA3B5] mt-0.5">
                      {t.newWeekBanner.keptPrefix}{' '}
                      <span className="font-mono font-semibold text-[#F2F4F8]">
                        {t.tiers[activeMember.currentTier].name} (+
                        {activeMember.tierGrowthPct.toFixed(1)}%)
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPrefs((prev) => ({ ...prev, acknowledgedWeekKey: currentWeekKey }));
                      setTierModalOpen(true);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[#F9D00E] hover:bg-[#FFE047] text-[#0F1115] text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    {t.newWeekBanner.changeTierBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPrefs((prev) => ({ ...prev, acknowledgedWeekKey: currentWeekKey }))
                    }
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-medium text-[#D5DCE8] cursor-pointer whitespace-nowrap"
                  >
                    {t.newWeekBanner.keepTierBtn}
                  </button>
                </div>
              </div>
            )}

            {prefs.activeTab === 'today' && (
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

            {prefs.activeTab === 'progress' && (
              <ProgressTab
                t={t}
                member={activeMember}
                weather={weather}
                isoWeek={isoWeekInfo.isoWeek}
                isoYear={isoWeekInfo.isoYear}
                todayDateKey={localTime.dateKey}
                teamPassRate={teamPassRate}
                onShare={(payload) => setSharePayload(payload)}
              />
            )}

            {prefs.activeTab === 'feed' && (
              <FeedTab
                t={t}
                members={members}
                activeMember={activeMember}
                weather={weather}
                activeSeason={prefs.activeSeason}
                activities={activities}
                buddyPairs={buddyPairs}
                countdownToMidnight={localTime.countdownToMidnight}
                isoWeekLabel={isoWeekInfo.label}
                onSelectSeason={(season: SeasonId) =>
                  setPrefs((prev) => ({ ...prev, activeSeason: season }))
                }
                onDeployShield={handleDeployShield}
                onShare={(payload) => setSharePayload(payload)}
              />
            )}

            {prefs.activeTab === 'moments' && (
              <MomentsTab
                t={t}
                moments={moments}
                members={members}
                activeMember={activeMember}
                weather={weather}
                rsvpMeetupIds={prefs.rsvpMeetupIds}
                onCreateMoment={handleCreateMoment}
                onToggleLike={handleToggleLike}
                onToggleRsvp={handleToggleRsvp}
                onShare={(payload) => setSharePayload(payload)}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (Unlocked only after completing onboarding) */}
      {isOnboarded && (
        <nav
          aria-label="Primary"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0F1115]/95 backdrop-blur-md border-t border-[#262A34] pb-safe"
        >
          <div className="grid grid-cols-4 h-[58px]">
            {navItems.map((item) => {
              const active = prefs.activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPrefs((prev) => ({ ...prev, activeTab: item.id }))}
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
      )}

      {/* Subtle Floating Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl bg-[#171A21] border border-[#8FC341]/60 text-sm font-medium text-[#F9E8C4] shadow-xl max-w-[92vw] text-center"
        >
          {toastMsg}
        </div>
      )}

      {/* Modals */}
      {registerOpen && (
        <QuickRegisterModal
          t={t}
          googleEmail={firebaseUser?.email}
          onGoogleSignIn={handleGoogleSignIn}
          onClose={() => setRegisterOpen(false)}
          onCreateMember={handleCreateMember}
        />
      )}

      {tierModalOpen && activeMember && (
        <WeeklyTierModal
          t={t}
          member={activeMember}
          weather={weather}
          isoWeekLabel={isoWeekInfo.label}
          onClose={() => setTierModalOpen(false)}
          onSaveTier={handleSaveTier}
          onResetToOnboarding={handleResetToOnboarding}
        />
      )}

      {adminModalOpen && isOnboarded && canAccessAdmin && (
        <AdminConsoleModal
          t={t}
          members={members}
          activeMember={activeMember}
          weather={weather}
          todayDateKey={localTime.dateKey}
          syncStatus={syncStatus}
          syncError={syncError}
          googleEmail={firebaseUser?.email}
          onClose={() => setAdminModalOpen(false)}
          onOpenAddMember={() => setRegisterOpen(true)}
          onGoogleSignIn={handleGoogleSignIn}
          onSeedCloud={handleSeedCloud}
          onSwitchMember={(memberId) =>
            setPrefs((prev) => ({ ...prev, activeMemberId: memberId, onboardingCompleted: true }))
          }
          onSimulateWeather={handleSimulateWeather}
          onAdminUpdateMember={handleAdminUpdateMember}
          onResetSingleMember={handleResetSingleMember}
          onResetGlobalSeason={handleResetGlobalSeason}
          onDeleteMembers={handleDeleteMembers}
          onResetToOnboarding={handleResetToOnboarding}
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
