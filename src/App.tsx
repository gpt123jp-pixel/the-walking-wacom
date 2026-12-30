import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  Camera,
  Cloud,
  CloudRain,
  Flame,
  Footprints,
  MapPin,
  Moon,
  Newspaper,
  RefreshCw,
  Shield,
  Sun,
  Swords,
  Zap,
} from 'lucide-react';
import {
  OfflineIndicator,
  PWAInstallButton,
  useOnlineStatus,
} from './components/PWAInstallButton';
import { StepSubmissionPayload, TodayTab } from './components/TodayTab';
import { UserAvatar } from './components/UserAvatar';
import { WacomFiveConesLogo } from './components/WacomLogo';
import { TRANSLATIONS } from './i18n/translations';
import {
  auth,
  ensureFirestoreOnline,
  signInAnonymousUser,
  signInWithGoogleOptional,
  signOutCurrentUser,
  testFirestoreConnection,
} from './lib/firebase';
import {
  clearPendingStepLog,
  formatFriendlyFirestoreError,
  formatQuotaStepDraftMessage,
  hasOnceFlag,
  isFirestoreQuotaError,
  loadPendingStepLog,
  PendingStepLogEntry,
  savePendingStepLog,
  setOnceFlag,
  WACOM_ROSTER_SEEDED_KEY,
} from './lib/firestoreQuota';
import {
  adminUpdateUserInFirestore,
  awardSpecialEventChampionsInFirestore,
  cleanupLegacyAlexNguyenInFirestore,
  createMomentInFirestore,
  deleteMembersWithLogsInFirestore,
  deleteSpecialEventFromFirestore,
  exportFullFirestoreBackupJson,
  fetchMomentsOnceCached,
  fetchSpecialEventsOnceCached,
  fetchUsersOnceCached,
  FirestoreDailyLogDoc,
  FirestoreUserDoc,
  isAlexAdminName,
  isProtectedRootAlexMember,
  mapFirestoreUserToMember,
  publishDailyChartSnapshotIfMissing,
  publishMemberJoinEvent,
  readCachedActivityFeedSync,
  readCachedClosedBattleLogsSync,
  readCachedUsersSync,
  resetGlobalSeasonInFirestore,
  resetSingleMemberInFirestore,
  saveMemberWeeklyConfigToFirestore,
  saveSpecialEventToFirestore,
  saveUserProfileToFirestore,
  seedSampleTeamToFirestore,
  stripDailyLogProofImage,
  submitFreezeRequestInFirestore,
  submitStepsToFirestore,
  subscribeRealtimeCollections,
  toggleActivityReactionInFirestore,
  toggleMomentLikeInFirestore,
  updateUserChartColorInFirestore,
} from './lib/firestoreSync';
import {
  AccessRole,
  ActivityEvent,
  FreezeRequest,
  Language,
  Member,
  MomentPost,
  ReactionEmojiKey,
  SharePayload,
  SpecialEvent,
  SquadId,
  TabId,
  ThemeMode,
  TierId,
  WeatherData,
} from './types/wacom';
import {
  canMemberPostBanterNow,
  evaluateCrossBanter,
  markMemberBanterPosted,
} from './utils/banterEngine';
import {
  getOrCreateDeviceId,
  hashPin,
  isValidPinFormat,
  markDeviceCreatedAccountId,
} from './utils/deviceAuth';
import {
  APP_VERSION_LABEL,
  AVATAR_PALETTE,
  DEFAULT_BASE_FLEX_PCT,
  DEFAULT_FREEZE_QUOTA,
  MAX_DAILY_STEPS,
  MAX_WEEKLY_EDITS,
  MIN_BASE_STEPS,
  TEAM_BONUS_THRESHOLD,
} from './config/gameRules';
import {
  buildDailyChartSnapshotPayload,
  getActiveChartSnapshotSlot,
  getChartSnapshotDocId,
} from './utils/scheduledSnapshot';
import {
  BAC_NINH_LOCATION_NAME,
  BAC_NINH_TIMEZONE,
  buildWeatherData,
  calculateMemberTodayBreakdown,
  evaluateEarnedBadgeIds,
  fetchBacNinhWeather,
  formatDateKeyDM,
  getISOWeekInfo,
  getLocalTimeInfo,
  getMemberTotalPts,
  getPreviousDateKey,
  getTodayTargetSteps,
  getWeeklyEditStatus,
  isMemberFrozenOnDate,
  isMemberPassedToday,
  TIER_CONFIGS,
} from './utils/scoring';

import {
  ensureTeamBattleRosterSeeded,
  fetchBattleLogsForDateRange,
  fetchBottomUpLineupsCached,
  loadCachedBottomUpLineupsSync,
  loadCachedTeamBattleStateSync,
  publishBottomUpLineupIfMissing,
  publishOfficial0900RecapIfMissing,
  publishTeamBattleFinaleIfMissing,
  publishTeamBattleNightlyReportIfMissing,
  subscribeTeamBattleState,
  syncMondayAutoStepBaseDuringEvent,
} from './features/teamBattle/firestoreBattleSync';
import {
  ADMIN_SYS_ID,
  BATTLE_YESTERDAY_CUTOFF_HOUR,
  computeBattleStandings,
  getBattleBackfillRule,
  getStageDateBounds,
  isPureSystemAdmin,
  resolveActiveBattleStage,
  resolveTeamBattleLifecycle,
} from './features/teamBattle/rules';
import { BottomUpLineupDoc, TeamBattleStateConfig } from './features/teamBattle/types';

// Lazy-loaded heavy tabs & modals to keep initial Web v1.00 bundle fast on mobile 4G
const ProgressTab = lazy(() =>
  import('./components/ProgressTab').then((m) => ({ default: m.ProgressTab }))
);
const BattleTab = lazy(() =>
  import('./features/teamBattle/BattleTab').then((m) => ({ default: m.BattleTab }))
);
const FeedTab = lazy(() => import('./components/FeedTab').then((m) => ({ default: m.FeedTab })));
const MomentsTab = lazy(() =>
  import('./components/MomentsTab').then((m) => ({ default: m.MomentsTab }))
);
const OnboardingGate = lazy(() =>
  import('./components/OnboardingGate').then((m) => ({ default: m.OnboardingGate }))
);
const AdminConsoleModal = lazy(() =>
  import('./components/AdminConsoleModal').then((m) => ({ default: m.AdminConsoleModal }))
);
const ProfileModal = lazy(() =>
  import('./components/AppModals').then((m) => ({ default: m.ProfileModal }))
);
const FreezeRequestModal = lazy(() =>
  import('./components/AppModals').then((m) => ({ default: m.FreezeRequestModal }))
);
const WeeklyTierModal = lazy(() =>
  import('./components/AppModals').then((m) => ({ default: m.WeeklyTierModal }))
);
const QuickRegisterModal = lazy(() =>
  import('./components/AppModals').then((m) => ({ default: m.QuickRegisterModal }))
);
const ShareModal = lazy(() =>
  import('./components/AppModals').then((m) => ({ default: m.ShareModal }))
);

const TabLoadingFallback: React.FC = () => (
  <div className="bg-surface-card border border-line rounded-2xl p-8 text-center space-y-2.5 animate-pulse">
    <div className="h-5 w-44 mx-auto rounded-lg bg-surface-sub" />
    <div className="h-36 w-full rounded-xl bg-surface-sub" />
  </div>
);

const PREFS_KEY = 'the_walking_wacom_ui_prefs_v3';
const THEME_KEY = 'wacom_theme';
const LANGUAGES: Language[] = ['VN', 'EN', 'ZH', 'JA'];

interface UiPrefs {
  language: Language;
  activeTab: TabId;
  activeMemberId: string;
  onboardingCompleted: boolean;
  acknowledgedWeekKey: string;
  rsvpMeetupIds: string[];
}

function loadUiPrefs(): UiPrefs {
  const defaults: UiPrefs = {
    language: 'VN',
    activeTab: 'today',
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
  const [prefs, setPrefs] = useState<UiPrefs>(() => loadUiPrefs());
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [impersonatedMemberId, setImpersonatedMemberId] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const prevOnlineRef = useRef(isOnline);

  // Stale-While-Revalidate instant startup hydration (0ms render, zero blocking spinner!)
  const bootUsersCacheRef = useRef<Array<{ id: string; data: FirestoreUserDoc }> | null>(null);
  if (bootUsersCacheRef.current === null) {
    bootUsersCacheRef.current = readCachedUsersSync() ?? [];
  }
  const hasBootUsersCache = bootUsersCacheRef.current.length > 0;

  // 100% Cloud Firestore live state (hydrated synchronously from SWR localStorage cache)
  const [members, setMembers] = useState<Member[]>(() =>
    bootUsersCacheRef.current && bootUsersCacheRef.current.length > 0
      ? bootUsersCacheRef.current.map(({ id, data }) => mapFirestoreUserToMember(id, data))
      : []
  );
  const [moments, setMoments] = useState<MomentPost[]>([]);
  const [momentsLimit, setMomentsLimit] = useState<number>(30);
  const [momentsEverOpened, setMomentsEverOpened] = useState<boolean>(
    () => loadUiPrefs().activeTab === 'moments'
  );
  const [activities, setActivities] = useState<ActivityEvent[]>(
    () => readCachedActivityFeedSync() ?? []
  );
  const [specialEvents, setSpecialEvents] = useState<SpecialEvent[]>([]);
  const [teamBattleConfig, setTeamBattleConfig] = useState<TeamBattleStateConfig>(() =>
    loadCachedTeamBattleStateSync()
  );
  const [battleLogs, setBattleLogs] = useState<FirestoreDailyLogDoc[]>(() => {
    const cfg = loadCachedTeamBattleStateSync();
    const todayKey = getLocalTimeInfo(BAC_NINH_TIMEZONE).dateKey;
    const start = cfg.demoStartDate || '2026-12-17';
    const end = cfg.mainEndDate || '2027-01-20';
    return readCachedClosedBattleLogsSync(start, end, todayKey) ?? [];
  });
  const [loadingBattleLogs, setLoadingBattleLogs] = useState(false);
  const [battleLogsLoaded, setBattleLogsLoaded] = useState(false);
  const [bottomUpLineups, setBottomUpLineups] = useState<Record<string, BottomUpLineupDoc>>(() =>
    loadCachedBottomUpLineupsSync()
  );

  // Firebase Auth & Real-time Sync
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'connecting' | 'live' | 'error'>(
    hasBootUsersCache ? 'live' : 'connecting'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [initialCloudLoaded, setInitialCloudLoaded] = useState(hasBootUsersCache);
  const [retryNonce, setRetryNonce] = useState(0);

  const cloudUsersRef = useRef<Array<{ id: string; data: FirestoreUserDoc }>>(
    bootUsersCacheRef.current ?? []
  );
  const cloudLogsRef = useRef<Array<{ id: string; data: FirestoreDailyLogDoc }>>([]);
  const legacyCleanedRef = useRef(false);

  // Fixed TP. Bắc Ninh reference weather & GMT+7 live clock (never affects step target)
  const [weather, setWeather] = useState<WeatherData>(() =>
    buildWeatherData({
      temperature: 26.8,
      weatherCode: 1,
      precipitation: 0,
      windSpeed: 8.2,
      timezone: BAC_NINH_TIMEZONE,
      locationName: BAC_NINH_LOCATION_NAME,
    })
  );
  const [isRefreshingWeather, setIsRefreshingWeather] = useState(false);
  const [minuteStamp, setMinuteStamp] = useState(() => Math.floor(Date.now() / 60000));

  // Modals (note: QuickRegisterModal is opened ONLY from inside Admin Console)
  const [adminAddMemberOpen, setAdminAddMemberOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [freezeModalOpen, setFreezeModalOpen] = useState(false);
  const [tierModalOpen, setTierModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [pendingStepLog, setPendingStepLog] = useState<PendingStepLogEntry | null>(() =>
    loadPendingStepLog()
  );
  const [retryingPendingStepLog, setRetryingPendingStepLog] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((msg: string, durationMs = 3600) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  // Re-sync cleanly once when network connectivity returns
  useEffect(() => {
    if (!prevOnlineRef.current && isOnline) {
      showToast('Đã có mạng trở lại — Đang tự đồng bộ Cloud Firestore...');
      ensureFirestoreOnline().finally(() => {
        setRetryNonce((n) => n + 1);
      });
    }
    prevOnlineRef.current = isOnline;
  }, [isOnline, showToast]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  // Synchronize Dark / Light theme class, meta theme-color, and localStorage
  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0F1115' : '#F6F4EF');
    }
  }, [theme]);

  const isCloudLiveRef = useRef(false);

  // Boot Firebase Auth (browserLocalPersistence)
  useEffect(() => {
    let cancelled = false;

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

  // Verify Cloud Firestore reachability once auth is ready (never overrides live snapshots)
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    testFirestoreConnection().then((res) => {
      if (!cancelled && !res.ok && !isCloudLiveRef.current) {
        setSyncStatus('error');
        setSyncError(res.error || 'Không thể kết nối Cloud Firestore.');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authReady, retryNonce]);

  // Fetch live TP. Bắc Ninh weather via Open-Meteo (reference only, zero GPS prompt)
  const refreshLiveWeather = useCallback(async () => {
    setIsRefreshingWeather(true);
    try {
      const live = await fetchBacNinhWeather();
      setWeather(live);
    } finally {
      setIsRefreshingWeather(false);
    }
  }, []);

  useEffect(() => {
    refreshLiveWeather();
  }, [refreshLiveWeather]);

  // Minute-boundary clock sync for HH:mm, Golden Hour & midnight dateKey rollover
  // Only triggers a re-render when the actual calendar minute changes (cuts idle renders in half)
  useEffect(() => {
    const id = window.setInterval(() => {
      const nowMin = Math.floor(Date.now() / 60000);
      setMinuteStamp((prev) => (prev === nowMin ? prev : nowMin));
    }, 20000);
    return () => window.clearInterval(id);
  }, []);

  const localTime = useMemo(
    () => getLocalTimeInfo(weather.timezone),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weather.timezone, minuteStamp]
  );

  // Refs keep `syncMembersFromCloudSnapshots` referentially stable so Firestore onSnapshot
  // listeners do NOT tear down & re-subscribe on auth/week metadata updates.
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  const weekKeyRef = useRef<string>(localTime.weekKey);
  useEffect(() => {
    firebaseUserRef.current = firebaseUser;
  }, [firebaseUser]);
  useEffect(() => {
    weekKeyRef.current = localTime.weekKey;
  }, [localTime.weekKey]);

  // Recompute members directly from live Cloud Firestore `users` + today's `dailyLogs`
  const syncMembersFromCloudSnapshots = useCallback(() => {
    const users = cloudUsersRef.current;
    const logByUser = new Map<string, FirestoreDailyLogDoc>();
    cloudLogsRef.current.forEach(({ data }) => {
      if (data.userId) logByUser.set(data.userId, data);
    });

    const currentAuthUser = firebaseUserRef.current;
    const currentWeekKey = weekKeyRef.current;

    setMembers((prevMembers) => {
      const prevById = new Map(prevMembers.map((m) => [m.id, m]));
      const mapped = users.map(({ id, data }) =>
        mapFirestoreUserToMember(id, data, logByUser.get(id), prevById.get(id))
      );

      setPrefs((prevPrefs) => {
        if (prevPrefs.onboardingCompleted && prevPrefs.activeMemberId) {
          const exists = mapped.some((m) => m.id === prevPrefs.activeMemberId);
          if (exists) return prevPrefs;
        }
        // Auto-unlock if Firebase Auth UID or linked Google UID/email matches an existing account
        const uidMatch = currentAuthUser
          ? mapped.find(
              (m) =>
                (m.id === currentAuthUser.uid ||
                  (currentAuthUser.uid && m.googleUid === currentAuthUser.uid) ||
                  (currentAuthUser.email &&
                    m.googleEmail &&
                    m.googleEmail.toLowerCase() === currentAuthUser.email.toLowerCase())) &&
                m.name.trim().length >= 2 &&
                m.week1Capacity >= MIN_BASE_STEPS
            )
          : undefined;
        if (uidMatch) {
          return {
            ...prevPrefs,
            activeMemberId: uidMatch.id,
            onboardingCompleted: true,
            acknowledgedWeekKey: prevPrefs.acknowledgedWeekKey || currentWeekKey,
          };
        }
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
  }, []);

  // Patch a single user record in memory immediately after local writes (0 extra Firestore reads!)
  const patchLocalUserRecord = useCallback(
    (userId: string, patch: Partial<FirestoreUserDoc>) => {
      const idx = cloudUsersRef.current.findIndex((r) => r.id === userId);
      if (idx >= 0) {
        const next = [...cloudUsersRef.current];
        next[idx] = { id: userId, data: { ...next[idx].data, ...patch } };
        cloudUsersRef.current = next;
        syncMembersFromCloudSnapshots();
      }
    },
    [syncMembersFromCloudSnapshots]
  );

  // Force-refresh cached `users` list on demand (e.g. after Admin bulk mutations)
  const refreshUsersFromCloud = useCallback(
    async (forceRefresh = true) => {
      try {
        const rows = await fetchUsersOnceCached({ forceRefresh });
        cloudUsersRef.current = rows;
        syncMembersFromCloudSnapshots();
      } catch {
        // Non-fatal if offline or quota exhausted
      }
    },
    [syncMembersFromCloudSnapshots]
  );

  // Quota-optimized core Cloud Firestore sync:
  // - `users`: 1-time cached `getDocs` (10m TTL, limit 60)
  // - `activityFeed`: 1-time cached `getDocs` (5m TTL, limit 30)
  // - `dailyLogs`: single live `onSnapshot` strictly filtered to TODAY (`where('logDate', '==', dateKey)`, limit 60)
  useEffect(() => {
    if (!authReady) return;
    isCloudLiveRef.current = false;
    setSyncStatus('connecting');
    setSyncError(null);

    const unsubscribe = subscribeRealtimeCollections({
      logDate: localTime.dateKey,
      skipMoments: true,
      forceRefreshStatic: retryNonce > 0,
      onUsers: (rows) => {
        isCloudLiveRef.current = true;
        cloudUsersRef.current = rows;
        syncMembersFromCloudSnapshots();
        setSyncStatus('live');
        setSyncError(null);
        setInitialCloudLoaded(true);
      },
      onDailyLogs: (rows) => {
        isCloudLiveRef.current = true;
        cloudLogsRef.current = rows;
        syncMembersFromCloudSnapshots();
        setSyncStatus('live');
        // Merge today's live logs (stripped of heavy Base64 proof images) directly into battleLogs
        // so Battle & Feed charts update instantaneously at 0ms without re-querying historical days!
        if (rows.length > 0) {
          const todayStripped = rows.map((r) => stripDailyLogProofImage(r.data));
          setBattleLogs((prev) => {
            if (prev.length === 0) return todayStripped;
            const byKey = new Map<string, FirestoreDailyLogDoc>();
            for (const item of prev) {
              if (item.userId && item.logDate) {
                byKey.set(`${item.userId}_${item.logDate}`, item);
              }
            }
            for (const item of todayStripped) {
              if (item.userId && item.logDate) {
                byKey.set(`${item.userId}_${item.logDate}`, item);
              }
            }
            return Array.from(byKey.values());
          });
        }
      },
      onActivities: (cloudActivities) => {
        setActivities(cloudActivities);
      },
      onError: (err, path) => {
        setSyncStatus('error');
        setSyncError(formatFriendlyFirestoreError(err, `Firestore (${path})`));
        setInitialCloudLoaded(true);
      },
    });

    return () => {
      unsubscribe();
    };
  }, [authReady, localTime.dateKey, retryNonce, syncMembersFromCloudSnapshots]);

  // Real-time subscription to modular Team Battle config (`systemConfig/teamBattleState`, 1 tiny doc)
  useEffect(() => {
    if (!authReady) return;
    const unsubscribe = subscribeTeamBattleState((cfg) => {
      setTeamBattleConfig(cfg);
    });
    return () => {
      unsubscribe();
    };
  }, [authReady, retryNonce]);

  const teamBattleLifecycle = useMemo(
    () => resolveTeamBattleLifecycle(teamBattleConfig, localTime.dateKey),
    [teamBattleConfig, localTime.dateKey]
  );

  const activeBattleStage = useMemo(
    () => resolveActiveBattleStage(teamBattleConfig, localTime.dateKey),
    [teamBattleConfig, localTime.dateKey]
  );

  // Exclude pure system Admin (`admin_sys`) from all player leaderboards, charts, and pass rates
  const playableMembers = useMemo(
    () => members.filter((m) => !isPureSystemAdmin(m)),
    [members]
  );

  // Lazy-fetch Team Battle date-range logs & Bottom-Up lineups (closed days from 24h localStorage cache;
  // only recent open days >= yesterday hit Firestore!)
  const refreshBattleLogs = useCallback(
    async (forceRefresh = false) => {
      const start = teamBattleConfig.demoStartDate || '2026-12-17';
      const end = teamBattleConfig.mainEndDate || '2027-01-20';
      const effectiveStart = localTime.dateKey < start ? localTime.dateKey : start;
      const effectiveEnd = localTime.dateKey > end ? localTime.dateKey : end;
      setLoadingBattleLogs(true);
      try {
        const [logs, lineups] = await Promise.all([
          fetchBattleLogsForDateRange(effectiveStart, effectiveEnd, {
            todayDateKey: localTime.dateKey,
            forceRefresh,
          }),
          fetchBottomUpLineupsCached({ forceRefresh }),
        ]);
        // Overlay today's live snapshot rows (stripped) so battleLogs never lags behind live today data
        const byKey = new Map<string, FirestoreDailyLogDoc>();
        for (const item of logs) {
          if (item.userId && item.logDate) byKey.set(`${item.userId}_${item.logDate}`, item);
        }
        for (const row of cloudLogsRef.current) {
          const stripped = stripDailyLogProofImage(row.data);
          if (stripped.userId && stripped.logDate) {
            byKey.set(`${stripped.userId}_${stripped.logDate}`, stripped);
          }
        }
        setBattleLogs(Array.from(byKey.values()));
        setBottomUpLineups(lineups);
        setBattleLogsLoaded(true);
        if (forceRefresh) {
          await refreshUsersFromCloud(true);
        }
      } finally {
        setLoadingBattleLogs(false);
      }
    },
    [
      teamBattleConfig.demoStartDate,
      teamBattleConfig.mainEndDate,
      localTime.dateKey,
      refreshUsersFromCloud,
    ]
  );

  // Defer historical battle logs & bottom-up lineup reads until user actually visits Battle/Feed or opens Admin
  const shouldLoadBattleData = Boolean(
    (teamBattleLifecycle === 'live' &&
      (prefs.activeTab === 'battle' || prefs.activeTab === 'feed')) ||
      adminModalOpen
  );

  useEffect(() => {
    if (!authReady || !initialCloudLoaded || !shouldLoadBattleData) return;
    refreshBattleLogs(false).catch(() => {});
  }, [authReady, initialCloudLoaded, shouldLoadBattleData, refreshBattleLogs]);

  // Auto-seed ONLY missing Team Battle accounts once ever per browser via localStorage flag `wacom_roster_seeded_v2`
  const rosterSeedAttemptedRef = useRef(false);
  useEffect(() => {
    if (!authReady || !initialCloudLoaded || syncStatus !== 'live') return;
    if (rosterSeedAttemptedRef.current || hasOnceFlag(WACOM_ROSTER_SEEDED_KEY)) {
      rosterSeedAttemptedRef.current = true;
      return;
    }
    rosterSeedAttemptedRef.current = true;

    const existingIds = new Set(members.map((m) => m.id.toLowerCase()));
    const existingNames = new Set(
      members.map((m) =>
        m.name
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toLowerCase()
          .split(' ')[0]
      )
    );
    const allSeededPresent =
      existingIds.has(ADMIN_SYS_ID) &&
      ['charlie', 'kent', 'richard', 'leon'].every(
        (key) => existingIds.has(key) || existingIds.has(`tb_${key}`) || existingNames.has(key)
      );
    if (allSeededPresent) {
      setOnceFlag(WACOM_ROSTER_SEEDED_KEY);
      return;
    }

    ensureTeamBattleRosterSeeded(localTime.dateKey)
      .then((res) => {
        if (res.createdAdminSys || res.createdPlayers.length > 0) {
          refreshUsersFromCloud(true).catch(() => {});
        }
      })
      .catch(() => {});
  }, [authReady, initialCloudLoaded, syncStatus, members, localTime.dateKey, refreshUsersFromCloud]);

  // Auto-redirect away from Battle tab if Admin returns the app to classic Web 1.00
  useEffect(() => {
    if (teamBattleLifecycle === 'web_1_00' && prefs.activeTab === 'battle') {
      setPrefs((prev) => ({ ...prev, activeTab: 'today' }));
    }
  }, [teamBattleLifecycle, prefs.activeTab]);

  // Idempotent Scheduled Team Chart Snapshots at 21:00, 22:00 & 23:59 (GMT+7)
  // Strictly checked via localStorage flag before hitting Firestore; NEVER deletes guard on error (zero retry loops)
  const snapshotAttemptedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!authReady || !initialCloudLoaded || syncStatus !== 'live' || playableMembers.length === 0) {
      return;
    }
    const activeSlot = getActiveChartSnapshotSlot(localTime.hour, localTime.minute);
    if (!activeSlot) return;

    const docId = getChartSnapshotDocId(localTime.dateKey, activeSlot);
    const flagKey = `wacom_chart_snap_v2_${docId}`;
    if (
      snapshotAttemptedRef.current.has(docId) ||
      hasOnceFlag(flagKey) ||
      activities.some((act) => act.id === docId)
    ) {
      snapshotAttemptedRef.current.add(docId);
      if (activities.some((act) => act.id === docId)) {
        setOnceFlag(flagKey);
      }
      return;
    }

    snapshotAttemptedRef.current.add(docId);
    const payload = buildDailyChartSnapshotPayload({
      slot: activeSlot,
      dateKey: localTime.dateKey,
      displayDateDM: localTime.displayDateDM,
      members: playableMembers,
      weather,
    });

    publishDailyChartSnapshotIfMissing({
      slot: payload.slot,
      snapshotDate: payload.snapshotDate,
      bars: payload.bars,
      missingMemberNames: payload.missingMemberNames,
      passedCount: payload.passedCount,
      totalCount: payload.totalCount,
      teamBonusUnlocked: payload.teamBonusUnlocked,
      banterTexts: payload.banterTexts,
    }).catch(() => {
      // Do NOT remove from snapshotAttemptedRef — prevents infinite retry storms on Quota Exceeded
    });
  }, [
    authReady,
    initialCloudLoaded,
    syncStatus,
    localTime.dateKey,
    localTime.displayDateDM,
    localTime.hour,
    localTime.minute,
    playableMembers,
    activities,
    weather,
  ]);

  // Team Battle Automated Jobs during Live Event (strictly idempotent via localStorage flags + zero retry loops):
  // 1) Monday 00:00 GMT+7 Auto Step Base sync
  // 2) 09:00 AM GMT+7 Bottom-Up 4v4v4 Lineup Auto-Publish
  // 3) 23:59 Nightly per-team internal snapshot
  // 4) 06:00 AM Next-Day Season Finale broadcast
  const tbAutoTriggeredRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (
      !authReady ||
      !initialCloudLoaded ||
      syncStatus !== 'live' ||
      teamBattleLifecycle !== 'live' ||
      playableMembers.length === 0
    ) {
      return;
    }

    // 1. Monday 00:00 GMT+7 auto Step Base sync (run-once localStorage guarded)
    const mondayFlagKey = `wacom_monday_base_synced_v2_${localTime.weekKey}`;
    if (
      localTime.dayOfWeek === 1 &&
      teamBattleConfig.lastMondayBaseSyncWeekKey !== localTime.weekKey &&
      !hasOnceFlag(mondayFlagKey)
    ) {
      const key = `mon_${localTime.weekKey}`;
      if (!tbAutoTriggeredRef.current.has(key)) {
        tbAutoTriggeredRef.current.add(key);
        syncMondayAutoStepBaseDuringEvent({
          members: playableMembers,
          todayDateKey: localTime.dateKey,
          currentWeekKey: localTime.weekKey,
          config: teamBattleConfig,
        }).catch(() => {});
      }
    }

    // Remaining scheduled jobs require historical battle logs to be loaded (Battle/Feed/Admin open)
    if (!battleLogsLoaded || loadingBattleLogs) {
      return;
    }

    const bounds = getStageDateBounds(teamBattleConfig, activeBattleStage);
    const buFlagKey = `wacom_bu_published_v2_${localTime.dateKey}`;
    if (
      activeBattleStage === 'main' &&
      localTime.dateKey > bounds.startDate &&
      localTime.dateKey <= bounds.endDate &&
      localTime.hour >= BATTLE_YESTERDAY_CUTOFF_HOUR &&
      !bottomUpLineups[localTime.dateKey] &&
      !hasOnceFlag(buFlagKey)
    ) {
      const buKey = `tb_bu_${localTime.dateKey}`;
      if (!tbAutoTriggeredRef.current.has(buKey)) {
        tbAutoTriggeredRef.current.add(buKey);
        const computed = computeBattleStandings({
          config: teamBattleConfig,
          stage: 'main',
          members: playableMembers,
          logs: battleLogs,
          selectedDateKey: localTime.dateKey,
          todayDateKey: localTime.dateKey,
          currentHour: localTime.hour,
          persistedBottomUpLineups: bottomUpLineups,
        });
        if (computed.computedLineupForToday) {
          publishBottomUpLineupIfMissing({
            dateKey: localTime.dateKey,
            sourceDateKey: getPreviousDateKey(localTime.dateKey),
            teams: computed.computedLineupForToday,
          })
            .then((published) => {
              if (published && computed.computedLineupForToday) {
                setBottomUpLineups((prev) => ({
                  ...prev,
                  [localTime.dateKey]: {
                    dateKey: localTime.dateKey,
                    sourceDateKey: getPreviousDateKey(localTime.dateKey),
                    teams: computed.computedLineupForToday!,
                    publishedAt: new Date().toISOString(),
                  },
                }));
              }
            })
            .catch(() => {});
        }
      }
    }

    // 2b. 09:00 AM Official Daily Recap Cards (Public 3-Team Standings + Internal Per-Team Step Ranking) for finalized D-1
    const yesterdayDate = getPreviousDateKey(localTime.dateKey);
    const recapFlagKey = `wacom_recap_0900_${yesterdayDate}`;
    if (
      localTime.hour >= BATTLE_YESTERDAY_CUTOFF_HOUR &&
      yesterdayDate >= bounds.startDate &&
      yesterdayDate <= bounds.endDate &&
      !hasOnceFlag(recapFlagKey)
    ) {
      const recapSessionKey = `tb_recap_0900_${yesterdayDate}`;
      if (!tbAutoTriggeredRef.current.has(recapSessionKey)) {
        tbAutoTriggeredRef.current.add(recapSessionKey);
        const recapComputed = computeBattleStandings({
          config: teamBattleConfig,
          stage: activeBattleStage,
          members: playableMembers,
          logs: battleLogs,
          selectedDateKey: yesterdayDate,
          todayDateKey: localTime.dateKey,
          currentHour: localTime.hour,
          persistedBottomUpLineups: bottomUpLineups,
        });
        publishOfficial0900RecapIfMissing({
          dateKey: yesterdayDate,
          displayDateDM: formatDateKeyDM(yesterdayDate),
          standings: recapComputed.dayStandings,
          hasBottomUp: activeBattleStage === 'main' && yesterdayDate > bounds.startDate,
        })
          .then(({ createdEvents }) => {
            if (createdEvents.length > 0) {
              setActivities((prev) => {
                const existingIds = new Set(prev.map((a) => a.id));
                const fresh = createdEvents.filter((ev) => !existingIds.has(ev.id));
                return fresh.length > 0 ? [...fresh, ...prev] : prev;
              });
            }
          })
          .catch(() => {});
      }
    }

    // 3. 23:59 Nightly per-team internal snapshot
    if (localTime.hour === 23 && localTime.minute >= 59) {
      const nightlyKey = `tb_2359_${localTime.dateKey}`;
      if (!tbAutoTriggeredRef.current.has(nightlyKey)) {
        tbAutoTriggeredRef.current.add(nightlyKey);
        const computed = computeBattleStandings({
          config: teamBattleConfig,
          stage: activeBattleStage,
          members: playableMembers,
          logs: battleLogs,
          selectedDateKey: localTime.dateKey,
          todayDateKey: localTime.dateKey,
          currentHour: localTime.hour,
          persistedBottomUpLineups: bottomUpLineups,
        });
        Promise.all(
          computed.dayStandings.map((team) =>
            publishTeamBattleNightlyReportIfMissing({
              dateKey: localTime.dateKey,
              displayDateDM: localTime.displayDateDM,
              team,
            })
          )
        ).catch(() => {});
      }
    }

    // 4. 06:00 AM Next-Day Finale Broadcast
    const finaleDue =
      localTime.dateKey > bounds.finaleDate ||
      (localTime.dateKey === bounds.finaleDate && localTime.hour >= 6);
    const finFlagKey = `wacom_tb_finale_v2_tb_finale_${activeBattleStage}_${bounds.endDate}`;
    if (finaleDue && !hasOnceFlag(finFlagKey)) {
      const finKey = `tb_fin_${activeBattleStage}_${bounds.endDate}`;
      if (!tbAutoTriggeredRef.current.has(finKey)) {
        tbAutoTriggeredRef.current.add(finKey);
        const computed = computeBattleStandings({
          config: teamBattleConfig,
          stage: activeBattleStage,
          members: playableMembers,
          logs: battleLogs,
          selectedDateKey: 'ALL',
          todayDateKey: localTime.dateKey,
          currentHour: localTime.hour,
          persistedBottomUpLineups: bottomUpLineups,
        });
        publishTeamBattleFinaleIfMissing(computed.seasonSummary).catch(() => {});
      }
    }
  }, [
    authReady,
    initialCloudLoaded,
    syncStatus,
    teamBattleLifecycle,
    teamBattleConfig,
    activeBattleStage,
    playableMembers,
    battleLogs,
    battleLogsLoaded,
    loadingBattleLogs,
    bottomUpLineups,
    localTime.dateKey,
    localTime.displayDateDM,
    localTime.weekKey,
    localTime.dayOfWeek,
    localTime.hour,
    localTime.minute,
  ]);

  const t = TRANSLATIONS[prefs.language];

  // Root logged-in session (NEVER overwritten when Admin Alex uses View-As impersonation)
  const loggedInMember: Member | null = useMemo(() => {
    if (!prefs.onboardingCompleted || !prefs.activeMemberId) return null;
    return members.find((m) => m.id === prefs.activeMemberId) || null;
  }, [members, prefs.activeMemberId, prefs.onboardingCompleted]);

  const isOnboarded = Boolean(
    loggedInMember && loggedInMember.name.trim().length >= 2 && loggedInMember.week1Capacity >= 1000
  );

  // Lazily mark Moments as opened once the user actually navigates to the Moments tab
  useEffect(() => {
    if (prefs.activeTab === 'moments' && !momentsEverOpened) {
      setMomentsEverOpened(true);
    }
  }, [prefs.activeTab, momentsEverOpened]);

  // One-time cached `getDocs` loader for Moments (deferred until Moments tab is first visited; 0 live listeners)
  useEffect(() => {
    if (!authReady || !isOnboarded || !momentsEverOpened) return;
    let cancelled = false;
    fetchMomentsOnceCached({
      momentsLimit,
      forceRefresh: retryNonce > 0,
    })
      .then((cloudMoments) => {
        if (!cancelled) setMoments(cloudMoments);
      })
      .catch((err) => {
        if (!cancelled) {
          setSyncStatus('error');
          setSyncError(formatFriendlyFirestoreError(err, 'Firestore (moments)'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, isOnboarded, momentsEverOpened, momentsLimit, retryNonce]);

  // One-time cached `getDocs` loader for Special Events (deferred until Feed tab or Admin modal is opened)
  const shouldLoadSpecialEvents = Boolean(prefs.activeTab === 'feed' || adminModalOpen);
  useEffect(() => {
    if (!authReady || !isOnboarded || !shouldLoadSpecialEvents) return;
    let cancelled = false;
    fetchSpecialEventsOnceCached({ forceRefresh: retryNonce > 0 })
      .then((cloudEvents) => {
        if (!cancelled) setSpecialEvents(cloudEvents);
      })
      .catch(() => {
        // Non-fatal if collection is empty or offline
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, isOnboarded, shouldLoadSpecialEvents, retryNonce]);

  // Strictly show 🛡️ Admin Panel only for canonical Root Admin Alex (evaluated on loggedInMember)
  const canAccessAdmin = Boolean(
    loggedInMember && (loggedInMember.accessRole === 'admin' || isAlexAdminName(loggedInMember.name))
  );

  // One-time legacy cleanup restricted to Admin session (zero extra Firestore reads for regular members)
  useEffect(() => {
    if (!authReady || syncStatus !== 'live' || !canAccessAdmin || legacyCleanedRef.current) return;
    try {
      if (localStorage.getItem('wacom_legacy_cleaned_v100') === '1') {
        legacyCleanedRef.current = true;
        return;
      }
    } catch {
      // ignore storage error
    }
    legacyCleanedRef.current = true;
    cleanupLegacyAlexNguyenInFirestore()
      .then(() => {
        try {
          localStorage.setItem('wacom_legacy_cleaned_v100', '1');
        } catch {
          // ignore
        }
      })
      .catch(() => {});
  }, [authReady, syncStatus, canAccessAdmin]);

  // Idle-prefetch secondary tab bundles after login so switching tabs feels instant
  useEffect(() => {
    if (!isOnboarded) return;
    const prefetchTabs = () => {
      import('./components/ProgressTab').catch(() => {});
      import('./features/teamBattle/BattleTab').catch(() => {});
      import('./components/FeedTab').catch(() => {});
      import('./components/MomentsTab').catch(() => {});
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetchTabs, { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetchTabs, 1200);
    return () => window.clearTimeout(timer);
  }, [isOnboarded]);

  // Active impersonated target when Root Admin Alex triggers "👁️ Truy cập acc"
  const impersonatedMember: Member | null = useMemo(() => {
    if (!canAccessAdmin || !impersonatedMemberId) return null;
    if (loggedInMember && impersonatedMemberId === loggedInMember.id) return null;
    return members.find((m) => m.id === impersonatedMemberId) || null;
  }, [canAccessAdmin, impersonatedMemberId, loggedInMember, members]);

  // Pure system Admin (`admin_sys`) has X-Ray Fog vision; Alex defaults strictly to Fair Player View!
  const canSeeThroughFog = Boolean(
    loggedInMember?.id === ADMIN_SYS_ID && !impersonatedMember
  );

  // Effective viewed/acting member across all tabs & modals
  const activeMember: Member | null = impersonatedMember ?? loggedInMember;

  const showNewWeekBanner = Boolean(
    isOnboarded &&
      activeMember &&
      !impersonatedMember &&
      teamBattleLifecycle !== 'live' &&
      prefs.acknowledgedWeekKey &&
      prefs.acknowledgedWeekKey !== localTime.weekKey
  );

  // Team Bonus (>=80%) excludes pure system Admin & members who are Frozen today!
  const { teamPassedCount, teamTotalCount, teamFrozenCount, teamPassRate } = useMemo(() => {
    const activeToday = playableMembers.filter((m) => !isMemberFrozenOnDate(m, localTime.dateKey));
    const frozenCount = playableMembers.length - activeToday.length;
    const passed = activeToday.filter((m) => isMemberPassedToday(m, weather)).length;
    const total = activeToday.length;
    return {
      teamPassedCount: passed,
      teamTotalCount: total,
      teamFrozenCount: frozenCount,
      teamPassRate: total > 0 ? passed / total : 0,
    };
  }, [playableMembers, weather, localTime.dateKey]);

  const activeMemberRank = useMemo(() => {
    if (!activeMember || playableMembers.length === 0) return 1;
    if (isPureSystemAdmin(activeMember)) return 0;
    const scored = playableMembers.map((m) => ({
      id: m.id,
      pts: getMemberTotalPts(m, weather, teamPassRate, localTime.dateKey),
    }));
    scored.sort((a, b) => b.pts - a.pts);
    const idx = scored.findIndex((item) => item.id === activeMember.id);
    return idx >= 0 ? idx + 1 : 1;
  }, [activeMember, playableMembers, weather, teamPassRate, localTime.dateKey]);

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
      (m) =>
        (m.id === user.uid ||
          m.googleUid === user.uid ||
          (user.email && m.googleEmail && m.googleEmail.toLowerCase() === user.email.toLowerCase())) &&
        m.name.trim().length >= 2 &&
        m.week1Capacity >= 1000
    );
    if (matched) {
      setPrefs((prev) => ({
        ...prev,
        activeMemberId: matched.id,
        onboardingCompleted: true,
        acknowledgedWeekKey: prev.acknowledgedWeekKey || localTime.weekKey,
        activeTab: 'today',
      }));
      showToast(`Chào mừng trở lại, ${matched.name}!`);
    } else {
      showToast(`Đã xác thực Google: ${user.displayName || user.email || 'Google'}`);
    }
    return {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
      matchedMemberId: matched?.id,
    };
  };

  const handleLoginExistingMember = async (memberId: string, newPinHashIfLegacy?: string) => {
    if (newPinHashIfLegacy) {
      await adminUpdateUserInFirestore(memberId, { pinHash: newPinHashIfLegacy });
      patchLocalUserRecord(memberId, { pinHash: newPinHashIfLegacy });
    }
    setImpersonatedMemberId(null);
    setPrefs((prev) => ({
      ...prev,
      activeMemberId: memberId,
      onboardingCompleted: true,
      acknowledgedWeekKey: prev.acknowledgedWeekKey || localTime.weekKey,
      activeTab: 'today',
    }));
    const target = members.find((m) => m.id === memberId);
    if (target) {
      showToast(`Đã đăng nhập vào hồ sơ ${target.name}`);
    }
  };

  const handleSignOut = async () => {
    setImpersonatedMemberId(null);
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
      // ignore
    }
  };

  // Profile Modal handlers (Optimistic UI 0ms + automatic rollback on Firestore error)
  const handleUpdateProfileAvatar = async (avatarUrl: string) => {
    if (!activeMember) return;
    const prevAvatarUrl = activeMember.avatarUrl || '';
    const updated: Member = { ...activeMember, avatarUrl };
    const totalPts = getMemberTotalPts(updated, weather, teamPassRate, localTime.dateKey);
    patchLocalUserRecord(updated.id, { avatarUrl });
    showToast('Đã cập nhật ảnh đại diện (240×240px)');
    try {
      await saveUserProfileToFirestore(updated.id, updated, totalPts);
    } catch (err) {
      patchLocalUserRecord(updated.id, { avatarUrl: prevAvatarUrl });
      showToast(formatFriendlyFirestoreError(err, 'Không thể lưu ảnh đại diện lên Cloud'), 4500);
      throw err;
    }
  };

  const handleLinkGoogleToProfile = async () => {
    if (!activeMember) return;
    const user = await signInWithGoogleOptional();
    setFirebaseUser(user);
    const prevGoogleUid = activeMember.googleUid;
    const prevGoogleEmail = activeMember.googleEmail;
    const updated: Member = {
      ...activeMember,
      googleUid: user.uid,
      googleEmail: user.email || undefined,
    };
    const totalPts = getMemberTotalPts(updated, weather, teamPassRate, localTime.dateKey);
    patchLocalUserRecord(updated.id, {
      googleUid: user.uid,
      googleEmail: user.email || undefined,
    });
    showToast(`Đã liên kết Google (${user.email || user.displayName}) với ${activeMember.name}`);
    try {
      await saveUserProfileToFirestore(updated.id, updated, totalPts);
    } catch (err) {
      patchLocalUserRecord(updated.id, {
        googleUid: prevGoogleUid,
        googleEmail: prevGoogleEmail,
      });
      showToast(formatFriendlyFirestoreError(err, 'Không thể lưu liên kết Google lên Cloud'), 4500);
      throw err;
    }
  };

  const handleUpdateProfilePin = async (newPinHash: string) => {
    if (!activeMember) return;
    const prevPinHash = activeMember.pinHash;
    patchLocalUserRecord(activeMember.id, { pinHash: newPinHash });
    showToast('Đã lưu Mã PIN 4 số mới');
    try {
      await adminUpdateUserInFirestore(activeMember.id, { pinHash: newPinHash });
    } catch (err) {
      patchLocalUserRecord(activeMember.id, { pinHash: prevPinHash });
      showToast(formatFriendlyFirestoreError(err, 'Không thể lưu Mã PIN mới lên Cloud'), 4500);
      throw err;
    }
  };

  const activeMemberIdForCallbacks = activeMember?.id ?? null;

  const handleUpdateChartColor = useCallback(
    async (hex: string) => {
      if (!activeMemberIdForCallbacks) return;
      const normalized = hex.trim().toUpperCase();
      const prevColor =
        cloudUsersRef.current.find((r) => r.id === activeMemberIdForCallbacks)?.data.chartColor;
      // Optimistic 0ms update so chart bars & color swatch respond instantaneously
      patchLocalUserRecord(activeMemberIdForCallbacks, { chartColor: normalized });
      showToast('🎨 Đã cập nhật màu cột Wacom trên biểu đồ & ảnh Share');
      try {
        await updateUserChartColorInFirestore(activeMemberIdForCallbacks, normalized);
      } catch (err) {
        patchLocalUserRecord(activeMemberIdForCallbacks, { chartColor: prevColor });
        showToast(formatFriendlyFirestoreError(err, 'Không thể lưu màu cột lên Cloud'), 4500);
      }
    },
    [activeMemberIdForCallbacks, patchLocalUserRecord, showToast]
  );

  const handleToggleActivityReaction = useCallback(
    async (activityId: string, emojiKey: ReactionEmojiKey, alreadyReacted: boolean) => {
      if (!activeMemberIdForCallbacks) return;
      const applyOptimistic = (revert: boolean) => {
        const shouldRemove = revert ? !alreadyReacted : alreadyReacted;
        setActivities((prev) =>
          prev.map((ev) => {
            if (ev.id !== activityId) return ev;
            const current = ev.reactions?.[emojiKey] || [];
            const nextList = shouldRemove
              ? current.filter((uid) => uid !== activeMemberIdForCallbacks)
              : Array.from(new Set([...current, activeMemberIdForCallbacks]));
            return {
              ...ev,
              reactions: {
                laugh: ev.reactions?.laugh || [],
                fire: ev.reactions?.fire || [],
                clap: ev.reactions?.clap || [],
                [emojiKey]: nextList,
              },
            };
          })
        );
      };
      applyOptimistic(false);
      try {
        await toggleActivityReactionInFirestore({
          activityId,
          emojiKey,
          userId: activeMemberIdForCallbacks,
          alreadyReacted,
        });
      } catch (err) {
        applyOptimistic(true);
        showToast(formatFriendlyFirestoreError(err, 'Không thể cập nhật biểu cảm lúc này'));
      }
    },
    [activeMemberIdForCallbacks, showToast]
  );

  const handleSaveSpecialEvent = async (event: SpecialEvent) => {
    await saveSpecialEventToFirestore(event);
    const fresh = await fetchSpecialEventsOnceCached({ forceRefresh: true }).catch(() => null);
    if (fresh) setSpecialEvents(fresh);
    showToast(`🎪 Đã lưu sự kiện "${event.name}" lên Cloud`);
  };

  const handleDeleteSpecialEvent = async (eventId: string) => {
    await deleteSpecialEventFromFirestore(eventId);
    setSpecialEvents((prev) => prev.filter((e) => e.id !== eventId));
    showToast('Đã xóa Special Event khỏi Cloud');
  };

  const handleAwardSpecialEventChampions = async (params: {
    eventId: string;
    winnerTeamId: string;
    winnerTeamName: string;
    winnerMemberIds: string[];
    bonusPts: number;
    eventName: string;
  }) => {
    const res = await awardSpecialEventChampionsInFirestore(params);
    if (res.alreadyAwarded) {
      showToast('Sự kiện này đã được trao điểm thưởng trước đó');
    } else {
      const [freshEvents] = await Promise.all([
        fetchSpecialEventsOnceCached({ forceRefresh: true }).catch(() => null),
        refreshUsersFromCloud(true),
      ]);
      if (freshEvents) setSpecialEvents(freshEvents);
      showToast(
        `🏆 Đã trao +${params.bonusPts} PTS vô địch cho ${res.awardedCount} thành viên ${params.winnerTeamName}!`
      );
    }
  };

  // Quota-Optimized Step Submission (strictly 2 Firestore writes max + local pending draft queue on Quota Exceeded)
  const handleSubmitSteps = async (payload: StepSubmissionPayload) => {
    if (!activeMember) return;
    const {
      steps,
      proofImage,
      proofSizeKB,
      isDateVerified,
      ocrDateStatus,
      ocrDateText,
      isManualEdited,
      targetLogDate,
      isYesterdayBackfill,
      isValidForTeamScore: payloadIsValidForTeamScore,
    } = payload;

    const yesterdayKey = getPreviousDateKey(localTime.dateKey);
    const isBackfill = Boolean(isYesterdayBackfill && targetLogDate === yesterdayKey);
    const existingTodayLog =
      cloudLogsRef.current.find((r) => r.data.userId === activeMember.id)?.data ?? null;

    const handleQuotaFailure = (err: unknown, effectiveDateKey: string, label: string) => {
      if (isFirestoreQuotaError(err)) {
        const saved = savePendingStepLog({
          memberId: activeMember.id,
          memberName: activeMember.name,
          steps,
          targetLogDate: effectiveDateKey,
          isYesterdayBackfill: isBackfill,
          isValidForTeamScore: payloadIsValidForTeamScore,
          proofImage: proofImage ?? activeMember.todayProofImage,
          proofSizeKB: proofSizeKB ?? activeMember.todayProofSizeKB,
          isDateVerified,
          ocrDateStatus,
          ocrDateText,
          isManualEdited,
          savedAtIso: new Date().toISOString(),
        });
        setPendingStepLog(saved);
        showToast(formatQuotaStepDraftMessage(steps), 6500);
        return;
      }
      showToast(formatFriendlyFirestoreError(err, label), 5000);
    };

    if (isBackfill) {
      const target = getTodayTargetSteps(activeMember, weather);
      const percent = target > 0 ? Math.round((steps / target) * 100) : 0;
      const [y, m, d] = yesterdayKey.split('-').map(Number);
      const yesterdayIsoWeek = getISOWeekInfo(new Date(y, m - 1, d)).isoWeek;

      const backfillRule = getBattleBackfillRule(
        teamBattleLifecycle,
        teamBattleConfig,
        localTime.dateKey,
        localTime.hour
      );
      const isValidForTeamScore =
        typeof payloadIsValidForTeamScore === 'boolean'
          ? payloadIsValidForTeamScore
          : teamBattleLifecycle === 'live'
          ? backfillRule.allowYesterdayForEvent
          : true;

      const backfillBreakdown = calculateMemberTodayBreakdown(
        activeMember,
        weather,
        0,
        steps,
        23,
        0,
        yesterdayKey
      );

      try {
        const txRes = await submitStepsToFirestore({
          member: activeMember,
          logDate: yesterdayKey,
          isoWeek: yesterdayIsoWeek,
          steps,
          targetSteps: target,
          pctAchieved: percent,
          ptsEarned: backfillBreakdown.totalTodayPts,
          submittedHour: 23,
          proofImageUrl: proofImage,
          proofSizeKB,
          isDateVerified,
          ocrDateStatus,
          ocrDateText,
          isManualEdited,
          isYesterdayBackfill: true,
          isValidForTeamScore,
          todayDateKey: localTime.dateKey,
          penaltyApplied: false,
          newlyUnlockedBadges: [],
          nextUnlockedBadgeIds: activeMember.unlockedBadgeIds,
          existingTodayLog,
        });

        clearPendingStepLog();
        setPendingStepLog(null);

        patchLocalUserRecord(activeMember.id, {
          totalPts: txRes.totalPtsAfter,
          monthlyPts: txRes.nextMonthlyPts,
          currentStreak: txRes.nextStreak,
          maxStreak: Math.max(activeMember.maxStreak ?? 0, txRes.nextStreak),
          weekPassDays: txRes.nextWeekPassDays,
          consecutiveMissedDays: steps > 0 ? 0 : activeMember.consecutiveMissedDays,
          bestSingleDayPct: txRes.nextBestPct,
        });

        const dmLabel = formatDateKeyDM(yesterdayKey);
        const refundNote = txRes.penaltyRefundPts > 0 ? ' · Hoàn +5 PTS phạt nghỉ!' : '';
        const streakNote =
          txRes.nextStreak > activeMember.streakDays ? ` · Nối Streak ${txRes.nextStreak} ngày!` : '';
        const deltaNote =
          txRes.ptsDelta > 0
            ? ` (+${txRes.ptsDelta} PTS)`
            : txRes.ptsDelta === 0
            ? ' (Đã chống cộng trùng điểm)'
            : '';
        const teamScoreNote =
          teamBattleLifecycle === 'live' && !isValidForTeamScore
            ? ' · Sau 09:00 AM (chỉ tính Tiến Độ cá nhân, không cộng điểm Đội)'
            : '';

        showToast(
          `⏪ Đã nộp bù ${dmLabel}: ${steps.toLocaleString()} bước (${percent}%)${deltaNote}${streakNote}${refundNote}${teamScoreNote}`
        );
        if (teamBattleLifecycle === 'live' && battleLogsLoaded) {
          refreshBattleLogs(false).catch(() => {});
        }
      } catch (err) {
        handleQuotaFailure(err, yesterdayKey, 'Lỗi nộp bù Firestore');
      }
      return;
    }

    const submittedHour = localTime.hour;
    const nowIso = new Date().toISOString();

    const target = getTodayTargetSteps(activeMember, weather);
    const wasPassed = activeMember.todaySteps >= target;
    const nowPassed = steps >= target;
    const percent = target > 0 ? Math.round((steps / target) * 100) : 0;
    const isFrozen = isMemberFrozenOnDate(activeMember, localTime.dateKey);

    const nextPassedCount =
      teamPassedCount + (!isFrozen ? (nowPassed && !wasPassed ? 1 : !nowPassed && wasPassed ? -1 : 0) : 0);
    const nextTeamPassRate = teamTotalCount > 0 ? nextPassedCount / teamTotalCount : 0;

    const nextStreak =
      nowPassed && !wasPassed ? activeMember.streakDays + 1 : activeMember.streakDays;

    const updatedDraft: Member = {
      ...activeMember,
      todaySteps: steps,
      todaySubmittedAt: nowIso,
      todaySubmittedHour: submittedHour,
      todayProofImage: proofImage ?? activeMember.todayProofImage,
      todayProofSizeKB: proofSizeKB ?? activeMember.todayProofSizeKB,
      todayIsDateVerified: isDateVerified,
      todayOcrDateStatus: ocrDateStatus,
      todayOcrDateText: ocrDateText,
      todayIsManualEdited: isManualEdited,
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

    const breakdown = calculateMemberTodayBreakdown(
      { ...updatedDraft, unlockedBadgeIds: nextBadgeIds },
      weather,
      nextTeamPassRate,
      steps,
      submittedHour,
      newlyUnlocked.length,
      localTime.dateKey
    );

    const buildDailyRankSnapshot = (list: Member[]) => {
      const scored = list.map((m) => {
        const tgt = getTodayTargetSteps(m, weather);
        const pct = tgt > 0 ? Math.round((m.todaySteps / tgt) * 100) : 0;
        return { id: m.id, pct, steps: m.todaySteps, name: m.name };
      });
      scored.sort((a, b) => b.pct - a.pct || b.steps - a.steps || a.name.localeCompare(b.name));
      const rankMap = new Map<string, number>();
      const pctMap = new Map<string, number>();
      scored.forEach((row, idx) => {
        rankMap.set(row.id, idx + 1);
        pctMap.set(row.id, row.pct);
      });
      const top1Id = scored[0] && scored[0].steps > 0 ? scored[0].id : undefined;
      return { rankMap, pctMap, top1Id };
    };

    const prevRankSnap = buildDailyRankSnapshot(playableMembers);
    const nextMembersSnapshot = playableMembers.map((m) => (m.id === updatedDraft.id ? updatedDraft : m));
    const nextRankSnap = buildDailyRankSnapshot(nextMembersSnapshot);
    const frozenMemberIds = new Set(
      playableMembers.filter((m) => isMemberFrozenOnDate(m, localTime.dateKey)).map((m) => m.id)
    );

    try {
      const txRes = await submitStepsToFirestore({
        member: { ...updatedDraft, unlockedBadgeIds: nextBadgeIds },
        logDate: localTime.dateKey,
        isoWeek: localTime.isoWeek,
        steps,
        targetSteps: target,
        pctAchieved: percent,
        ptsEarned: breakdown.totalTodayPts,
        submittedHour,
        proofImageUrl: updatedDraft.todayProofImage,
        proofSizeKB: updatedDraft.todayProofSizeKB,
        isDateVerified,
        ocrDateStatus,
        ocrDateText,
        isManualEdited,
        isValidForTeamScore: true,
        penaltyApplied: breakdown.penaltyPts < 0,
        newlyUnlockedBadges: newlyUnlocked,
        nextUnlockedBadgeIds: nextBadgeIds,
        existingTodayLog,
      });

      // Clear any saved local draft once Cloud write succeeds
      clearPendingStepLog();
      setPendingStepLog(null);

      // Update local user cache immediately (0 extra Firestore reads!)
      patchLocalUserRecord(activeMember.id, {
        totalPts: txRes.totalPtsAfter,
        monthlyPts: txRes.nextMonthlyPts,
        currentStreak: txRes.nextStreak,
        maxStreak: Math.max(activeMember.maxStreak ?? 0, txRes.nextStreak),
        weekPassDays: txRes.nextWeekPassDays,
        consecutiveMissedDays: steps > 0 ? 0 : activeMember.consecutiveMissedDays,
        bestSingleDayPct: txRes.nextBestPct,
        unlockedBadgeIds: nextBadgeIds,
      });

      // Optimistically reflect step update & cross-banter in local Feed (0 extra Firestore writes!)
      const localFeedItems: ActivityEvent[] = [
        {
          id: `local_step_${activeMember.id}_${Date.now()}`,
          type: 'step_submit',
          memberId: activeMember.id,
          timestamp: nowIso,
          steps,
          percent,
          pts: breakdown.totalTodayPts,
          imageUrl: updatedDraft.todayProofImage,
          isDateVerified: isDateVerified ?? true,
          ocrDateStatus,
          ocrDateText,
          isManualEdited,
        },
      ];
      if (canMemberPostBanterNow(activeMember.id, activities)) {
        const generatedBanter = evaluateCrossBanter({
          actor: updatedDraft,
          allMembers: nextMembersSnapshot,
          todayDateKey: localTime.dateKey,
          currentHour: submittedHour,
          previousRankByMemberId: prevRankSnap.rankMap,
          nextRankByMemberId: nextRankSnap.rankMap,
          nextPercentByMemberId: nextRankSnap.pctMap,
          previousTop1Id: prevRankSnap.top1Id,
          actorPreviouslyPassed: wasPassed,
          actorNowPassed: nowPassed,
          frozenMemberIds,
        });
        if (generatedBanter) {
          markMemberBanterPosted(activeMember.id);
          localFeedItems.unshift({
            id: `local_banter_${activeMember.id}_${Date.now()}`,
            type: 'cross_banter',
            memberId: activeMember.id,
            targetMemberId: generatedBanter.targetMemberId,
            timestamp: nowIso,
            message: generatedBanter.banterTexts.VN,
            banterTexts: generatedBanter.banterTexts,
            banterScenario: generatedBanter.scenario,
            reactions: { laugh: [], fire: [], clap: [] },
          });
        }
      }
      setActivities((prev) => [...localFeedItems, ...prev].slice(0, 35));

      if (newlyUnlocked.length > 0) {
        showToast(
          `+${newlyUnlocked.length * 15} PTS · ${
            t.badges[newlyUnlocked[0]]?.name || newlyUnlocked[0]
          }`
        );
      } else if (nextTeamPassRate >= TEAM_BONUS_THRESHOLD && teamPassRate < TEAM_BONUS_THRESHOLD) {
        showToast(t.feed.teamBonusUnlocked);
      } else if (nowPassed) {
        const deltaStr =
          txRes.ptsDelta > 0
            ? ` (+${txRes.ptsDelta} PTS mới)`
            : txRes.ptsDelta === 0
            ? ' (Đã chống cộng trùng điểm)'
            : '';
        showToast(`PASS ${percent}% · ${breakdown.totalTodayPts} PTS hôm nay${deltaStr}`);
      } else {
        showToast(`Đã đồng bộ ${steps.toLocaleString()} ${t.weather.stepsUnit} lên Cloud`);
      }
      if (teamBattleLifecycle === 'live' && battleLogsLoaded) {
        refreshBattleLogs(false).catch(() => {});
      }
    } catch (err) {
      handleQuotaFailure(err, localTime.dateKey, 'Lỗi ghi Firestore');
    }
  };

  const handleRetryPendingStepLog = async () => {
    if (!pendingStepLog || !activeMember || pendingStepLog.memberId !== activeMember.id) return;
    setRetryingPendingStepLog(true);
    try {
      await handleSubmitSteps({
        steps: pendingStepLog.steps,
        proofImage: pendingStepLog.proofImage,
        proofSizeKB: pendingStepLog.proofSizeKB,
        isDateVerified: pendingStepLog.isDateVerified,
        ocrDateStatus: pendingStepLog.ocrDateStatus,
        ocrDateText: pendingStepLog.ocrDateText,
        isManualEdited: pendingStepLog.isManualEdited,
        targetLogDate: pendingStepLog.targetLogDate,
        isYesterdayBackfill: pendingStepLog.isYesterdayBackfill,
        isValidForTeamScore: pendingStepLog.isValidForTeamScore,
      });
    } finally {
      setRetryingPendingStepLog(false);
    }
  };

  const handleDismissPendingStepLog = useCallback(() => {
    clearPendingStepLog();
    setPendingStepLog(null);
  }, []);

  // Registration (either from Auth Gate with 1-Device lock, or from Admin Panel)
  const handleCreateMember = async (data: {
    name: string;
    avatarUrl?: string;
    week1Capacity: number;
    tier: TierId;
    tierGrowthPct?: number;
    squad: SquadId;
    pinHash?: string; // raw 4-digit PIN from OnboardingGate, hashed below with final userId
    pin?: string; // optional raw 4-digit PIN from Admin QuickRegisterModal
    deviceId?: string;
  }) => {
    const createdFromAdmin = adminModalOpen;
    const authUid = firebaseUser?.uid;
    const uidAlreadyUsed = authUid ? members.some((m) => m.id === authUid) : false;
    const id =
      !createdFromAdmin && authUid && !uidAlreadyUsed
        ? authUid
        : `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const rawPin = data.pinHash || data.pin || '';
    const finalPinHash = isValidPinFormat(rawPin) ? await hashPin(rawPin, id) : undefined;

    const isAlex = isAlexAdminName(data.name);
    const canonicalName = isAlex ? 'Alex' : data.name.trim();
    const words = canonicalName.split(/\s+/);
    const initials = isAlex
      ? 'AX'
      : words.length >= 2
      ? `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
      : canonicalName.slice(0, 2).toUpperCase();
    const color = AVATAR_PALETTE[members.length % AVATAR_PALETTE.length];
    const cfg = TIER_CONFIGS[data.tier];
    const accessRole: AccessRole = isAlex ? 'admin' : 'member';
    const deviceId = createdFromAdmin ? undefined : data.deviceId || getOrCreateDeviceId();

    const newMember: Member = {
      id,
      name: canonicalName,
      role: isAlex ? 'Admin · Wacom' : 'Wacom Walker',
      accessRole,
      isAdmin: isAlex,
      avatarUrl: data.avatarUrl,
      avatarColor: color,
      initials,
      squad: data.squad,
      week1Capacity: Math.max(MIN_BASE_STEPS, data.week1Capacity),
      currentTier: data.tier,
      tierGrowthPct: data.tierGrowthPct ?? cfg.defaultPct,
      weeklyTierMap: { [localTime.isoWeek]: data.tier },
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
      pinHash: finalPinHash,
      createdByDeviceId: deviceId,
      googleUid: !createdFromAdmin && firebaseUser?.email ? firebaseUser.uid : undefined,
      googleEmail: !createdFromAdmin && firebaseUser?.email ? firebaseUser.email : undefined,
      frozenDates: [],
      customFreezeQuota: DEFAULT_FREEZE_QUOTA,
      pendingFreezeRequests: [],
      customBaseFlexPct: DEFAULT_BASE_FLEX_PCT,
      weeklyEditCount: 0,
    };

    await Promise.all([
      saveUserProfileToFirestore(id, newMember, 0, { isNewUser: true }),
      publishMemberJoinEvent(newMember),
    ]);
    setMembers((prev) => (prev.some((m) => m.id === id) ? prev : [...prev, newMember]));
    refreshUsersFromCloud(true).catch(() => {});

    if (!createdFromAdmin) {
      markDeviceCreatedAccountId(id);
      setPrefs((prev) => ({
        ...prev,
        activeMemberId: id,
        onboardingCompleted: true,
        acknowledgedWeekKey: localTime.weekKey,
        activeTab: 'today',
      }));
      showToast(
        `${canonicalName}${isAlex ? ' (Admin)' : ''} · Đã tạo tài khoản & bật miễn trừ 3 ngày đầu!`
      );
    } else {
      showToast(`Admin đã thêm thành viên ${canonicalName} lên Cloud Firestore`);
    }
  };

  // Weekly Tier & Step Base ±15% + Monday 00:00–20:00 GMT+7 (2-Edit Window) save
  const handleSaveTier = async (params: {
    tier: TierId;
    growthPct: number;
    newBaseSteps: number;
    prevWeekAvgSteps?: number;
    newAvatarUrl?: string;
  }) => {
    if (!activeMember) return;
    const freshTime = getLocalTimeInfo(weather.timezone);
    const editCheck = getWeeklyEditStatus(activeMember, freshTime);
    if (!editCheck.canEdit) {
      throw new Error(
        editCheck.reason === 'locked_limit'
          ? 'Bạn đã sử dụng hết 2 lần chỉnh sửa mục tiêu trong tuần này.'
          : 'Đã quá 20:00 tối Thứ Hai (GMT+7) — mục tiêu tuần đã khóa cứng đến 00:00 Thứ Hai tuần sau.'
      );
    }
    const prevCount =
      activeMember.weeklyEditWeekKey === freshTime.weekKey
        ? Math.max(0, activeMember.weeklyEditCount || 0)
        : 0;
    const updatedMember: Member = {
      ...activeMember,
      week1Capacity: Math.max(MIN_BASE_STEPS, params.newBaseSteps),
      currentTier: params.tier,
      tierGrowthPct: params.growthPct,
      prevWeekAvgSteps: params.prevWeekAvgSteps ?? activeMember.prevWeekAvgSteps,
      avatarUrl: params.newAvatarUrl !== undefined ? params.newAvatarUrl : activeMember.avatarUrl,
      weeklyTierMap: {
        ...activeMember.weeklyTierMap,
        [localTime.isoWeek]: params.tier,
      },
      weeklyEditWeekKey: localTime.weekKey,
      weeklyEditCount: Math.min(MAX_WEEKLY_EDITS, prevCount + 1),
      adminUnlockedWeekKey: '',
    };
    const prevSnapshot: Partial<FirestoreUserDoc> = {
      baseSteps: activeMember.week1Capacity,
      weeklyMode: activeMember.currentTier,
      tierGrowthPct: activeMember.tierGrowthPct,
      prevWeekAvgSteps: activeMember.prevWeekAvgSteps,
      avatarUrl: activeMember.avatarUrl || '',
      weeklyEditWeekKey: activeMember.weeklyEditWeekKey,
      weeklyEditCount: activeMember.weeklyEditCount,
      adminUnlockedWeekKey: activeMember.adminUnlockedWeekKey || '',
    };
    const totalPts = getMemberTotalPts(updatedMember, weather, teamPassRate, localTime.dateKey);

    // Optimistic 0ms update + parallel Firestore writes with rollback on error
    patchLocalUserRecord(updatedMember.id, {
      baseSteps: updatedMember.week1Capacity,
      weeklyMode: updatedMember.currentTier,
      tierGrowthPct: updatedMember.tierGrowthPct,
      prevWeekAvgSteps: updatedMember.prevWeekAvgSteps,
      avatarUrl: updatedMember.avatarUrl || '',
      weeklyEditWeekKey: updatedMember.weeklyEditWeekKey,
      weeklyEditCount: updatedMember.weeklyEditCount,
      adminUnlockedWeekKey: '',
    });
    setPrefs((prev) => ({ ...prev, acknowledgedWeekKey: localTime.weekKey }));

    try {
      await Promise.all([
        saveUserProfileToFirestore(updatedMember.id, updatedMember, totalPts),
        saveMemberWeeklyConfigToFirestore({
          userId: updatedMember.id,
          isoYear: localTime.isoYear,
          isoWeek: localTime.isoWeek,
          baseSteps: updatedMember.week1Capacity,
          tierGrowthPct: updatedMember.tierGrowthPct,
        }),
      ]);
      showToast(
        `${localTime.isoWeekLabel}: Base ${updatedMember.week1Capacity.toLocaleString()} · ${
          t.tiers[params.tier].name
        } (+${params.growthPct.toFixed(1)}%)`
      );
    } catch (err) {
      patchLocalUserRecord(updatedMember.id, prevSnapshot);
      showToast(formatFriendlyFirestoreError(err, 'Không thể lưu mục tiêu tuần lên Cloud'), 4500);
      throw err;
    }
  };

  // Player Freeze Request handler
  const handleSubmitFreeze = async (params: {
    startDate: string;
    endDate: string;
    dates: string[];
    reason: string;
  }) => {
    if (!activeMember) return { autoApproved: false };
    const prevFrozenDates = activeMember.frozenDates || [];
    const existingSet = new Set(prevFrozenDates);
    const newInMonth = params.dates.filter(
      (d) => !existingSet.has(d) && d.startsWith(localTime.monthKey)
    ).length;
    const usedInMonth = prevFrozenDates.filter((d) => d.startsWith(localTime.monthKey)).length;
    const quota = activeMember.customFreezeQuota ?? DEFAULT_FREEZE_QUOTA;
    const willAutoApprove = usedInMonth + newInMonth <= quota;

    if (willAutoApprove) {
      const mergedOptimistic = Array.from(new Set([...prevFrozenDates, ...params.dates])).sort();
      patchLocalUserRecord(activeMember.id, { frozenDates: mergedOptimistic });
    }

    try {
      const res = await submitFreezeRequestInFirestore({
        member: activeMember,
        startDate: params.startDate,
        endDate: params.endDate,
        dates: params.dates,
        reason: params.reason,
        monthKey: localTime.monthKey,
      });
      if (res.autoApproved) {
        patchLocalUserRecord(activeMember.id, { frozenDates: res.updatedFrozenDates });
        showToast(`❄️ Đã kích hoạt Đóng Băng ${params.dates.length} ngày thành công!`);
      } else {
        if (willAutoApprove) {
          patchLocalUserRecord(activeMember.id, { frozenDates: prevFrozenDates });
        }
        await refreshUsersFromCloud(true);
        showToast('❄️ Yêu cầu vượt hạn mức tháng — Đã gửi tới Admin Alex phê duyệt!');
      }
      return { autoApproved: res.autoApproved };
    } catch (err) {
      if (willAutoApprove) {
        patchLocalUserRecord(activeMember.id, { frozenDates: prevFrozenDates });
      }
      showToast(formatFriendlyFirestoreError(err, 'Không thể gửi yêu cầu Đóng Băng'), 4500);
      throw err;
    }
  };

  // Optimistic 0ms Moment Publishing + automatic rollback on Firestore error
  const handleCreateMoment = async (data: {
    imageUrl: string;
    imageSizeKB?: number;
    caption: string;
    location: string;
    stepsTag: number;
  }) => {
    if (!activeMember) return;
    const alreadyHas = activeMember.unlockedBadgeIds.includes('trail_artist');
    const prevTotalPts = getMemberTotalPts(activeMember, weather, teamPassRate, localTime.dateKey);
    const prevBadges = activeMember.unlockedBadgeIds;
    const updatedActor: Member = {
      ...activeMember,
      unlockedBadgeIds: alreadyHas
        ? activeMember.unlockedBadgeIds
        : [...activeMember.unlockedBadgeIds, 'trail_artist'],
      baseCareerPts: alreadyHas ? activeMember.baseCareerPts : activeMember.baseCareerPts + 15,
    };
    const totalPtsAfter = getMemberTotalPts(updatedActor, weather, teamPassRate, localTime.dateKey);

    const tempId = `temp_moment_${Date.now()}`;
    const optimisticPost: MomentPost = {
      id: tempId,
      memberId: activeMember.id,
      imageUrl: data.imageUrl,
      imageSizeKB: data.imageSizeKB,
      caption: data.caption,
      location: data.location,
      stepsTag: data.stepsTag,
      createdAt: new Date().toISOString(),
      likedByIds: [activeMember.id],
    };

    // Instant 0ms UI update before awaiting Firestore
    setMoments((prev) => [optimisticPost, ...prev]);
    patchLocalUserRecord(updatedActor.id, {
      totalPts: totalPtsAfter,
      unlockedBadgeIds: updatedActor.unlockedBadgeIds,
    });
    showToast('📸 Đã đăng khoảnh khắc!');

    try {
      const realMomentId = await createMomentInFirestore({
        member: updatedActor,
        imageUrl: data.imageUrl,
        imageSizeKB: data.imageSizeKB,
        caption: data.caption,
        locationText: data.location,
        stepsTag: data.stepsTag,
        totalPtsAfter,
      });
      if (realMomentId) {
        setMoments((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, id: realMomentId } : m))
        );
      } else {
        const freshMoments = await fetchMomentsOnceCached({
          momentsLimit,
          forceRefresh: true,
        }).catch(() => null);
        if (freshMoments) setMoments(freshMoments);
      }
    } catch (err) {
      // Rollback optimistic post & user badge/pts on failure
      setMoments((prev) => prev.filter((m) => m.id !== tempId));
      patchLocalUserRecord(updatedActor.id, {
        totalPts: prevTotalPts,
        unlockedBadgeIds: prevBadges,
      });
      showToast(formatFriendlyFirestoreError(err, 'Không thể đăng ảnh lên Cloud Firestore'), 5000);
    }
  };

  // Optimistic 0ms Moment Like Toggle + rollback of both moment & author likes count on error
  const handleToggleLike = async (momentId: string) => {
    if (!activeMember) return;
    const targetPost = moments.find((m) => m.id === momentId);
    if (!targetPost) return;
    const alreadyLiked = targetPost.likedByIds.includes(activeMember.id);
    const authorRecord = cloudUsersRef.current.find((r) => r.id === targetPost.memberId)?.data;
    const prevAuthorLikes = Number(authorRecord?.momentsLikesReceived || 0);
    const nextAuthorLikes = Math.max(0, prevAuthorLikes + (alreadyLiked ? -1 : 1));

    setMoments((prev) =>
      prev.map((m) =>
        m.id === momentId
          ? {
              ...m,
              likedByIds: alreadyLiked
                ? m.likedByIds.filter((uid) => uid !== activeMember.id)
                : Array.from(new Set([...m.likedByIds, activeMember.id])),
            }
          : m
      )
    );
    if (authorRecord) {
      patchLocalUserRecord(targetPost.memberId, { momentsLikesReceived: nextAuthorLikes });
    }

    try {
      await toggleMomentLikeInFirestore({
        momentId,
        authorId: targetPost.memberId,
        actorId: activeMember.id,
        alreadyLiked,
      });
    } catch (err) {
      setMoments((prev) =>
        prev.map((m) => (m.id === momentId ? targetPost : m))
      );
      if (authorRecord) {
        patchLocalUserRecord(targetPost.memberId, { momentsLikesReceived: prevAuthorLikes });
      }
      showToast(formatFriendlyFirestoreError(err, 'Không thể cập nhật lượt thích'));
    }
  };

  const handleToggleRsvp = useCallback((meetupId: string) => {
    setPrefs((prev) => {
      const exists = prev.rsvpMeetupIds.includes(meetupId);
      return {
        ...prev,
        rsvpMeetupIds: exists
          ? prev.rsvpMeetupIds.filter((id) => id !== meetupId)
          : [...prev.rsvpMeetupIds, meetupId],
      };
    });
  }, []);

  // Admin Console Handlers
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
    const target = members.find((m) => m.id === memberId);
    const safeRole: AccessRole =
      target && isProtectedRootAlexMember(target) ? 'admin' : patch.accessRole;
    await adminUpdateUserInFirestore(memberId, {
      role: safeRole,
      baseSteps: patch.week1Capacity,
      totalPts: patch.baseCareerPts,
      currentStreak: patch.streakDays,
      shieldsCount: patch.shieldsRemaining,
    });
    patchLocalUserRecord(memberId, {
      role: safeRole,
      baseSteps: patch.week1Capacity,
      totalPts: patch.baseCareerPts,
      currentStreak: patch.streakDays,
      shieldsCount: patch.shieldsRemaining,
    });
    showToast(`Đã lưu vai trò (${safeRole}) & chỉ số lên Cloud Firestore`);
  };

  const handleAdminResetPin = async (memberId: string, newPinHash: string) => {
    await adminUpdateUserInFirestore(memberId, { pinHash: newPinHash });
    patchLocalUserRecord(memberId, { pinHash: newPinHash });
    showToast(
      newPinHash
        ? 'Đã cập nhật Mã PIN 4 số mới cho thành viên'
        : 'Đã xóa PIN cũ — thành viên sẽ đặt PIN mới ở lần đăng nhập kế tiếp'
    );
  };

  const handleAdminSaveSpecialLimits = async (
    memberId: string,
    patch: {
      customFreezeQuota?: number;
      customBaseFlexPct?: number;
      adminUnlockedWeekKey?: string;
      weeklyEditCount?: number;
    }
  ) => {
    await adminUpdateUserInFirestore(memberId, patch);
    patchLocalUserRecord(memberId, patch);
    showToast('Đã cập nhật giới hạn đặc biệt lên Cloud Firestore');
  };

  const handleAdminSetFreezeDates = async (memberId: string, nextFrozenDates: string[]) => {
    await adminUpdateUserInFirestore(memberId, { frozenDates: nextFrozenDates });
    patchLocalUserRecord(memberId, { frozenDates: nextFrozenDates });
    showToast('Đã cập nhật lịch Đóng Băng ❄️ lên Cloud Firestore');
  };

  const handleAdminReviewFreezeRequest = async (
    member: Member,
    request: FreezeRequest,
    approve: boolean
  ) => {
    const nextPending = (member.pendingFreezeRequests || []).filter((r) => r.id !== request.id);
    const nextFrozen = approve
      ? Array.from(new Set([...(member.frozenDates || []), ...request.dates])).sort()
      : member.frozenDates || [];
    await adminUpdateUserInFirestore(member.id, {
      frozenDates: nextFrozen,
      pendingFreezeRequests: nextPending,
    });
    patchLocalUserRecord(member.id, {
      frozenDates: nextFrozen,
      pendingFreezeRequests: nextPending,
    });
    showToast(
      approve
        ? `❄️ Đã duyệt Đóng Băng ${request.dates.length} ngày cho ${member.name}`
        : `Đã từ chối yêu cầu đóng băng của ${member.name}`
    );
  };

  // Admin Quick Step Correction: adjust today's steps for any member and recalculate % Target + daily PTS
  const handleAdminEditTodaySteps = async (targetMember: Member, newSteps: number) => {
    const cleanSteps = Math.max(0, Math.min(MAX_DAILY_STEPS, Math.round(newSteps)));
    const prevSteps = targetMember.todaySteps;
    const target = getTodayTargetSteps(targetMember, weather);
    const wasPassed = prevSteps >= target;
    const nowPassed = cleanSteps >= target;
    const percent = target > 0 ? Math.round((cleanSteps / target) * 100) : 0;
    const isFrozen = isMemberFrozenOnDate(targetMember, localTime.dateKey);

    const nextPassedCount =
      teamPassedCount +
      (!isFrozen ? (nowPassed && !wasPassed ? 1 : !nowPassed && wasPassed ? -1 : 0) : 0);
    const nextTeamPassRate = teamTotalCount > 0 ? nextPassedCount / teamTotalCount : 0;

    const submittedHour = targetMember.todaySubmittedHour ?? localTime.hour;
    const updatedDraft: Member = {
      ...targetMember,
      todaySteps: cleanSteps,
      todaySubmittedHour: submittedHour,
      todayIsManualEdited: true,
    };

    const hasPostedMoment = moments.some((mom) => mom.memberId === updatedDraft.id);
    const nextBadgeIds = evaluateEarnedBadgeIds(
      updatedDraft,
      weather,
      nextTeamPassRate,
      hasPostedMoment
    );
    const newlyUnlocked = nextBadgeIds.filter(
      (id) => !targetMember.unlockedBadgeIds.includes(id)
    );

    const breakdown = calculateMemberTodayBreakdown(
      { ...updatedDraft, unlockedBadgeIds: nextBadgeIds },
      weather,
      nextTeamPassRate,
      cleanSteps,
      submittedHour,
      newlyUnlocked.length,
      localTime.dateKey
    );

    const existingTargetLog =
      cloudLogsRef.current.find((r) => r.data.userId === targetMember.id)?.data ?? null;

    try {
      const txRes = await submitStepsToFirestore({
        member: { ...updatedDraft, unlockedBadgeIds: nextBadgeIds },
        logDate: localTime.dateKey,
        isoWeek: localTime.isoWeek,
        steps: cleanSteps,
        targetSteps: target,
        pctAchieved: percent,
        ptsEarned: breakdown.totalTodayPts,
        submittedHour,
        proofImageUrl: targetMember.todayProofImage,
        proofSizeKB: targetMember.todayProofSizeKB,
        isDateVerified: targetMember.todayIsDateVerified ?? true,
        ocrDateStatus: targetMember.todayOcrDateStatus,
        ocrDateText: targetMember.todayOcrDateText,
        isManualEdited: true,
        isAdminCorrection: true,
        adminCorrectionMessage: `Admin Alex điều chỉnh số bước hôm nay của ${
          targetMember.name
        }: ${prevSteps.toLocaleString()} → ${cleanSteps.toLocaleString()} bước (${percent}%, ${
          breakdown.totalTodayPts
        } PTS)`,
        newlyUnlockedBadges: newlyUnlocked,
        nextUnlockedBadgeIds: nextBadgeIds,
        existingTodayLog: existingTargetLog,
      });

      patchLocalUserRecord(targetMember.id, {
        totalPts: txRes.totalPtsAfter,
        monthlyPts: txRes.nextMonthlyPts,
        currentStreak: txRes.nextStreak,
        weekPassDays: txRes.nextWeekPassDays,
        bestSingleDayPct: txRes.nextBestPct,
        unlockedBadgeIds: nextBadgeIds,
      });

      showToast(
        `Đã sửa bước ${targetMember.name}: ${cleanSteps.toLocaleString()} bước (${percent}% · ${
          breakdown.totalTodayPts
        } PTS)`
      );
      if (teamBattleLifecycle === 'live' && battleLogsLoaded) {
        refreshBattleLogs(false).catch(() => {});
      }
    } catch (err) {
      showToast(formatFriendlyFirestoreError(err, 'Lỗi sửa bước Firestore'), 5000);
      throw err;
    }
  };

  const handleExportBackupJson = async () => {
    const backup = await exportFullFirestoreBackupJson();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `TheWalkingWacom_Backup_${localTime.dateKey}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(
      `Đã tải Backup (.JSON): ${backup.counts.users} users, ${backup.counts.dailyLogs} logs`
    );
  };

  const handleSeedCloud = async () => {
    try {
      const { createInitialAppState } = await import('./data/seedData');
      const seed = createInitialAppState();
      await seedSampleTeamToFirestore(seed, localTime.dateKey);
      await refreshUsersFromCloud(true);
      showToast('Đã khởi tạo danh sách thành viên mẫu lên Cloud Firestore!');
    } catch (err) {
      showToast(formatFriendlyFirestoreError(err, 'Lỗi ghi Firestore'), 5000);
    }
  };

  const handleResetGlobalSeason = async (options: { deleteMoments: boolean }) => {
    try {
      await resetGlobalSeasonInFirestore({
        todayDateKey: localTime.dateKey,
        deleteMoments: options.deleteMoments,
      });
      await refreshUsersFromCloud(true);
      showToast('Đã Reset toàn bộ mùa giải & kích hoạt lại 3 ngày miễn trừ trên Cloud!');
    } catch (err) {
      showToast(formatFriendlyFirestoreError(err, 'Lỗi Reset Toàn Hội'), 5000);
      throw err;
    }
  };

  const handleResetSingleMember = async (member: Member) => {
    try {
      await resetSingleMemberInFirestore({
        userId: member.id,
        todayDateKey: localTime.dateKey,
      });
      await refreshUsersFromCloud(true);
      showToast(`Đã Reset điểm của ${member.name} về 0 & bật lại 3 ngày miễn trừ!`);
    } catch (err) {
      showToast(formatFriendlyFirestoreError(err, 'Lỗi Reset cá nhân'), 5000);
      throw err;
    }
  };

  const handleDeleteMembers = async (membersToDelete: Member[]) => {
    const safeTargets = membersToDelete.filter((m) => !isProtectedRootAlexMember(m));
    if (safeTargets.length === 0) {
      showToast('Tài khoản gốc Alex được bảo vệ, không thể xóa.');
      return;
    }
    try {
      await deleteMembersWithLogsInFirestore(safeTargets.map((m) => m.id));
      await refreshUsersFromCloud(true);
      showToast(`Đã xóa vĩnh viễn ${safeTargets.length} thành viên khỏi Cloud Firestore`);
    } catch (err) {
      showToast(formatFriendlyFirestoreError(err, 'Lỗi xóa thành viên'), 5000);
      throw err;
    }
  };

  // Smart Device-Aware Share (Mobile: files-only Zalo native sheet · Desktop: Auto-Copy Clipboard + Preview Modal)
  const handleOneTapShare = useCallback(
    async (payload: SharePayload) => {
      const enriched: SharePayload = { ...payload, theme: payload.theme ?? theme };
      try {
        const { shareChartSnapshot } = await import('./utils/shareOneTap');
        const result = await shareChartSnapshot({
          payload: enriched,
          canvas: enriched.canvas,
          fileName: enriched.fileName,
        });
        if (result.mode === 'desktop_preview_modal') {
          setSharePayload({
            ...enriched,
            canvas: undefined,
            imageDataUrl: result.previewDataUrl || enriched.imageDataUrl,
            pngBlob: result.blob,
            copiedToClipboard: result.copiedToClipboard,
            fileName: result.fileName || enriched.fileName,
          });
          return;
        }
        showToast(result.message);
      } catch {
        setSharePayload(enriched);
      }
    },
    [showToast, theme]
  );

  const openTierModal = useCallback(() => {
    if (teamBattleLifecycle === 'live') {
      showToast(
        '🔒 Trong mùa Team Battle, Step Base tự động cập nhật mỗi 00:00 Thứ Hai (khóa chỉnh Hệ tuần).'
      );
      return;
    }
    setTierModalOpen(true);
  }, [teamBattleLifecycle, showToast]);
  const openFreezeModal = useCallback(() => setFreezeModalOpen(true), []);
  const openBattleTab = useCallback(
    () => setPrefs((prev) => ({ ...prev, activeTab: 'battle' })),
    []
  );
  const handleLoadMoreMoments = useCallback(() => setMomentsLimit((n) => n + 30), []);

  // Referentially stable delegates for React.memo tab components (zero stale closures, zero wasted re-renders)
  const latestTabHandlersRef = useRef({
    handleSubmitSteps,
    handleRetryPendingStepLog,
    handleCreateMoment,
    handleToggleLike,
  });
  latestTabHandlersRef.current = {
    handleSubmitSteps,
    handleRetryPendingStepLog,
    handleCreateMoment,
    handleToggleLike,
  };

  const stableSubmitSteps = useCallback(
    (payload: StepSubmissionPayload) => latestTabHandlersRef.current.handleSubmitSteps(payload),
    []
  );
  const stableRetryPendingStepLog = useCallback(
    () => latestTabHandlersRef.current.handleRetryPendingStepLog(),
    []
  );
  const stableCreateMoment = useCallback(
    (data: {
      imageUrl: string;
      imageSizeKB?: number;
      caption: string;
      location: string;
      stepsTag: number;
    }) => latestTabHandlersRef.current.handleCreateMoment(data),
    []
  );
  const stableToggleLike = useCallback(
    (momentId: string) => latestTabHandlersRef.current.handleToggleLike(momentId),
    []
  );
  const handleAdminRefreshBattleLogs = useCallback(
    () => refreshBattleLogs(true),
    [refreshBattleLogs]
  );

  const feedTeamBattleProps = useMemo(
    () => ({
      lifecycle: teamBattleLifecycle,
      config: teamBattleConfig,
      battleLogs,
      bottomUpLineups,
      canSeeThroughFog,
      currentHour: localTime.hour,
      onOpenBattleTab: openBattleTab,
    }),
    [
      teamBattleLifecycle,
      teamBattleConfig,
      battleLogs,
      bottomUpLineups,
      canSeeThroughFog,
      localTime.hour,
      openBattleTab,
    ]
  );

  const navItems = useMemo<
    Array<{
      id: TabId;
      label: string;
      icon: React.ReactNode;
      badge?: 'SOON' | 'LIVE';
    }>
  >(() => {
    const base: Array<{
      id: TabId;
      label: string;
      icon: React.ReactNode;
      badge?: 'SOON' | 'LIVE';
    }> = [
      { id: 'today', label: t.tabs.today, icon: <Footprints className="w-5 h-5" /> },
      { id: 'progress', label: t.tabs.progress, icon: <BarChart3 className="w-5 h-5" /> },
    ];
    if (teamBattleLifecycle !== 'web_1_00') {
      base.push({
        id: 'battle',
        label: 'Battle',
        icon: <Swords className="w-5 h-5" />,
        badge: teamBattleLifecycle === 'live' ? 'LIVE' : 'SOON',
      });
    }
    base.push(
      { id: 'feed', label: t.tabs.feed, icon: <Newspaper className="w-5 h-5" /> },
      { id: 'moments', label: t.tabs.moments, icon: <Camera className="w-5 h-5" /> }
    );
    return base;
  }, [t.tabs.today, t.tabs.progress, t.tabs.feed, t.tabs.moments, teamBattleLifecycle]);

  return (
    <div className="min-h-dvh bg-surface-app text-ink flex flex-col overflow-x-hidden transition-colors duration-200">
      {/* Compact Sticky Top Header with iPhone PWA Safe-Area Top Clearance */}
      <header className="sticky top-0 z-30 header-safe-top pb-2 bg-surface-app/92 backdrop-blur-md border-b border-line transition-colors duration-200">
        <div className="max-w-6xl mx-auto min-h-[44px] px-3 sm:px-6 flex items-center justify-between gap-2">
          {/* Brand Zone */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setPrefs((prev) => ({ ...prev, activeTab: 'today' }))}
              className="flex items-center gap-2 min-w-0 cursor-pointer shrink-0"
            >
              <WacomFiveConesLogo size={36} />
              <span className="font-handwritten text-[20px] sm:text-[26px] leading-none font-bold text-ink-gold whitespace-nowrap tracking-wide">
                The Walking Wacom
              </span>
            </button>
          </div>

          {/* Desktop Center Nav Links (Unlocked only after login/onboarding) */}
          {isOnboarded && (
            <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-ink-muted">
              {navItems.map((item) => {
                const active = prefs.activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPrefs((prev) => ({ ...prev, activeTab: item.id }))}
                    className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? 'border-brand-cyan text-ink font-semibold'
                        : 'border-transparent hover:text-ink'
                    }`}
                  >
                    <span>{item.id === 'battle' ? '⚔️ Battle' : item.label}</span>
                    {item.badge && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-extrabold tracking-wider leading-none ${
                          item.badge === 'LIVE'
                            ? 'bg-brand-magenta text-white animate-pulse'
                            : 'bg-brand-amber text-[#14161A]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Right Action Controls: Bac Ninh Weather | Theme Switcher | Language | Weekly Tier (⚡) | Profile Badge | Admin (Alex only) */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Subtle compact TP. Bắc Ninh weather badge (reference only) */}
            <button
              type="button"
              onClick={refreshLiveWeather}
              disabled={isRefreshingWeather}
              className="min-h-[40px] px-2 sm:px-2.5 rounded-xl bg-surface-card hover:bg-surface-hover border border-line text-[11px] font-mono tabular-nums text-ink-body flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs dark:shadow-none"
              title="Thời tiết tham khảo tại TP. Bắc Ninh (GMT+7) — Bấm để làm mới"
            >
              {weather.isRain ? (
                <CloudRain className="w-3.5 h-3.5 text-brand-cyan shrink-0" />
              ) : weather.isExtremeHeat ? (
                <Flame className="w-3.5 h-3.5 text-brand-magenta shrink-0" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-brand-amber shrink-0" />
              )}
              <MapPin className="hidden sm:inline w-3 h-3 text-brand-magenta shrink-0" />
              <span className="hidden sm:inline text-ink-muted">Bắc Ninh</span>
              <span className="font-semibold text-ink-gold">
                {isRefreshingWeather ? '...' : `${Math.round(weather.temperature)}°C`}
              </span>
            </button>

            {/* Quick Dark / Light Mode Toggle (🌙 / ☀️) */}
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-surface-card hover:bg-surface-hover border border-line text-brand-amber cursor-pointer shadow-xs dark:shadow-none transition-colors"
              title={
                theme === 'dark'
                  ? 'Chuyển sang giao diện Sáng (Wacom Art Paper)'
                  : 'Chuyển sang giao diện Tối (Dark Mode)'
              }
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-brand-amber" />
              ) : (
                <Moon className="w-4 h-4 text-brand-cyan" />
              )}
            </button>

            <div className="hidden xl:inline-flex items-center p-0.5 rounded-lg bg-surface-card border border-line">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setPrefs((prev) => ({ ...prev, language: lang }))}
                  className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                    prefs.language === lang
                      ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleCycleLanguage}
              className="xl:hidden min-h-[40px] min-w-[40px] px-2 rounded-xl bg-surface-card hover:bg-surface-hover border border-line text-xs font-mono font-bold text-brand-cyan cursor-pointer whitespace-nowrap shadow-xs dark:shadow-none"
              title="VN | EN | ZH | JA"
              aria-label="Switch language"
            >
              {prefs.language}
            </button>

            {isOnboarded && activeMember && (
              <>
                <div className="hidden md:block">
                  <PWAInstallButton compact />
                </div>

                {/* Weekly Tier & Step Base (⚡) — locked during Live Team Battle */}
                <button
                  type="button"
                  onClick={openTierModal}
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-surface-card hover:bg-surface-hover border border-line cursor-pointer shadow-xs dark:shadow-none ${
                    teamBattleLifecycle === 'live'
                      ? 'text-ink-faint opacity-60'
                      : 'text-brand-amber'
                  }`}
                  title={
                    teamBattleLifecycle === 'live'
                      ? 'Step Base tự động cập nhật mỗi sáng Thứ Hai trong mùa giải Team Battle'
                      : t.header.selectTier
                  }
                  aria-label={t.header.selectTier}
                >
                  <Zap className="w-4 h-4" />
                </button>

                {/* Personal Profile Badge */}
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(true)}
                  className={`min-h-[40px] pl-1.5 pr-2.5 sm:pr-3 rounded-xl bg-surface-card hover:bg-surface-hover border flex items-center gap-2 cursor-pointer max-w-[130px] sm:max-w-[180px] shadow-xs dark:shadow-none ${
                    impersonatedMember
                      ? 'border-brand-magenta ring-1 ring-brand-magenta/40'
                      : 'border-line hover:border-brand-cyan'
                  }`}
                  title="Hồ sơ cá nhân, đổi Avatar, liên kết Google & Đăng xuất"
                >
                  <UserAvatar
                    user={activeMember}
                    size="sm"
                    showRing={Boolean(impersonatedMember)}
                  />
                  <span className="text-xs font-semibold text-ink truncate">
                    {activeMember.name}
                  </span>
                </button>

                {/* Admin Console (Strictly visible to root Admin Alex only — remains active during View-As) */}
                {canAccessAdmin && (
                  <button
                    type="button"
                    onClick={() => setAdminModalOpen(true)}
                    className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-surface-card hover:bg-surface-hover border border-brand-magenta/50 text-xs font-semibold text-ink-gold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs dark:shadow-none"
                    title="Quản Trị Hội (Admin Panel)"
                  >
                    <Shield className="w-3.5 h-3.5 text-brand-magenta shrink-0" />
                    <span className="hidden sm:inline">Admin</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {/* Sticky Admin View-As / Impersonation Banner (Strictly when Root Admin Alex views as a member) */}
      {impersonatedMember && (
        <div
          role="status"
          className="sticky top-14 z-30 w-full bg-[#E10E75] text-white px-3 sm:px-6 py-2 shadow-lg border-b border-white/15"
        >
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="font-semibold flex items-center gap-2 min-w-0">
              <UserAvatar
                user={impersonatedMember}
                size="xs"
                showRing
                ringColor="#FFFFFF"
              />
              <span className="truncate">
                🛡️ Đang xem dưới quyền: <strong>{impersonatedMember.name}</strong> (Phiên Admin Alex vẫn đang hoạt động)
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setImpersonatedMemberId(null);
                showToast('Đã quay về tài khoản gốc Admin Alex');
              }}
              className="min-h-[36px] px-3 rounded-lg bg-white text-[#E10E75] hover:bg-white/90 font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
            >
              <span>↩️ Quay về acc Alex</span>
            </button>
          </div>
        </div>
      )}

      {/* Offline Connectivity Banner */}
      <OfflineIndicator isOnline={isOnline} />

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 lg:pb-12">
        {syncStatus === 'error' && isOnline && (
          <div className="mb-5 p-4 rounded-2xl bg-surface-card border border-brand-magenta/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm dark:shadow-none">
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-brand-magenta shrink-0 mt-0.5" />
              <div className="min-w-0 text-xs space-y-1">
                <div className="font-semibold text-ink">
                  Chưa thể đồng bộ Cloud Firestore (project: the-walking-wacom)
                </div>
                <p className="text-ink-muted font-mono break-words">{syncError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRetryNonce((n) => n + 1)}
              className="min-h-[40px] px-4 rounded-xl bg-brand-magenta hover:opacity-90 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử kết nối lại</span>
            </button>
          </div>
        )}

        {!initialCloudLoaded ? (
          <div className="bg-surface-card border border-line rounded-2xl p-10 text-center space-y-3 shadow-sm dark:shadow-none">
            <Cloud className="w-8 h-8 text-brand-cyan mx-auto" />
            <div className="text-base font-semibold text-ink">
              Đang kết nối Cloud Firestore...
            </div>
            <p className="text-xs font-mono text-ink-muted">
              The Walking Wacom · Real-time Sync
            </p>
          </div>
        ) : !isOnboarded || !activeMember ? (
          <Suspense fallback={<TabLoadingFallback />}>
            <OnboardingGate
              t={t}
              weather={weather}
              isoWeekLabel={localTime.isoWeekLabel}
              existingMembers={members}
              googleEmail={firebaseUser?.email}
              onGoogleSignIn={handleGoogleSignIn}
              onCompleteOnboarding={handleCreateMember}
              onLoginExistingMember={handleLoginExistingMember}
            />
          </Suspense>
        ) : (
          <>
            {showNewWeekBanner && (
              <div className="mb-5 p-4 rounded-2xl bg-surface-card border border-brand-amber/45 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm dark:shadow-none">
                <div className="flex items-start gap-3 min-w-0">
                  <Zap className="w-5 h-5 text-brand-amber shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink-gold">
                      {t.newWeekBanner.title} {localTime.isoWeekLabel}
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">
                      {t.newWeekBanner.keptPrefix}{' '}
                      <span className="font-mono font-semibold text-ink">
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
                      setPrefs((prev) => ({ ...prev, acknowledgedWeekKey: localTime.weekKey }));
                      setTierModalOpen(true);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-brand-amber hover:opacity-90 text-white dark:text-[#0F1115] text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    {t.newWeekBanner.changeTierBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPrefs((prev) => ({ ...prev, acknowledgedWeekKey: localTime.weekKey }))
                    }
                    className="min-h-[44px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-medium text-ink-body cursor-pointer whitespace-nowrap"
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
                memberRank={activeMemberRank}
                totalMembersCount={playableMembers.length}
                theme={theme}
                weather={weather}
                isoWeekLabel={localTime.isoWeekLabel}
                localTime={localTime}
                teamPassedCount={teamPassedCount}
                teamTotalCount={teamTotalCount}
                teamFrozenCount={teamFrozenCount}
                onSubmitSteps={stableSubmitSteps}
                onOpenTierModal={openTierModal}
                onOpenFreezeModal={openFreezeModal}
                onShare={handleOneTapShare}
                teamBattleLifecycle={teamBattleLifecycle}
                teamBattleConfig={teamBattleConfig}
                onOpenBattleTab={openBattleTab}
                pendingStepLog={pendingStepLog}
                retryingPendingStepLog={retryingPendingStepLog}
                onRetryPendingStepLog={stableRetryPendingStepLog}
                onDismissPendingStepLog={handleDismissPendingStepLog}
              />
            )}

            {prefs.activeTab === 'progress' && (
              <Suspense fallback={<TabLoadingFallback />}>
                <ProgressTab
                  t={t}
                  member={activeMember}
                  weather={weather}
                  isoWeek={localTime.isoWeek}
                  isoYear={localTime.isoYear}
                  todayDateKey={localTime.dateKey}
                  teamPassRate={teamPassRate}
                  theme={theme}
                  memberRank={activeMemberRank}
                  totalMembers={playableMembers.length}
                  onUpdateChartColor={handleUpdateChartColor}
                  onShare={handleOneTapShare}
                />
              </Suspense>
            )}

            {prefs.activeTab === 'battle' && teamBattleLifecycle !== 'web_1_00' && (
              <Suspense fallback={<TabLoadingFallback />}>
                <BattleTab
                  lifecycle={teamBattleLifecycle}
                  config={teamBattleConfig}
                  members={playableMembers}
                  activeMember={activeMember}
                  canSeeThroughFog={canSeeThroughFog}
                  battleLogs={battleLogs}
                  bottomUpLineups={bottomUpLineups}
                  loadingLogs={loadingBattleLogs}
                  todayDateKey={localTime.dateKey}
                  currentHour={localTime.hour}
                  language={prefs.language}
                  theme={theme}
                  onShare={handleOneTapShare}
                />
              </Suspense>
            )}

            {prefs.activeTab === 'feed' && (
              <Suspense fallback={<TabLoadingFallback />}>
                <FeedTab
                  t={t}
                  language={prefs.language}
                  members={playableMembers}
                  activeMember={activeMember}
                  weather={weather}
                  todayDateKey={localTime.dateKey}
                  isoWeek={localTime.isoWeek}
                  isoYear={localTime.isoYear}
                  activities={activities}
                  specialEvents={specialEvents}
                  isoWeekLabel={localTime.isoWeekLabel}
                  theme={theme}
                  onToggleReaction={handleToggleActivityReaction}
                  onShare={handleOneTapShare}
                  teamBattle={feedTeamBattleProps}
                />
              </Suspense>
            )}

            {prefs.activeTab === 'moments' && (
              <Suspense fallback={<TabLoadingFallback />}>
                <MomentsTab
                  t={t}
                  moments={moments}
                  members={members}
                  activeMember={activeMember}
                  weather={weather}
                  rsvpMeetupIds={prefs.rsvpMeetupIds}
                  hasMoreMoments={moments.length >= momentsLimit}
                  theme={theme}
                  onLoadMoreMoments={handleLoadMoreMoments}
                  onCreateMoment={stableCreateMoment}
                  onToggleLike={stableToggleLike}
                  onToggleRsvp={handleToggleRsvp}
                  onShare={handleOneTapShare}
                />
              </Suspense>
            )}
          </>
        )}

        {/* Fixed Release Footer Stamp */}
        <footer className="mt-8 pt-4 border-t border-line/60 flex items-center justify-between gap-2 text-[11px] font-mono text-ink-faint">
          <span>The Walking Wacom · You Never Walk Alone</span>
          <span>{APP_VERSION_LABEL}</span>
        </footer>
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (5 tabs in Team Battle, 4 tabs in Web 1.00) */}
      {isOnboarded && (
        <nav
          aria-label="Primary"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface-card/95 dark:bg-[#0F1115]/95 backdrop-blur-md border-t border-line pb-safe transition-colors duration-200"
        >
          <div
            className={`grid h-[60px] ${
              navItems.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
            }`}
          >
            {navItems.map((item) => {
              const active = prefs.activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPrefs((prev) => ({ ...prev, activeTab: item.id }))}
                  className={`relative flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer min-h-[44px] ${
                    active ? 'text-brand-cyan font-semibold' : 'text-ink-muted'
                  }`}
                >
                  <div className="relative flex items-center justify-center">
                    {item.icon}
                    {item.badge && (
                      <span
                        className={`absolute -top-1.5 -right-4 px-1 py-[1px] rounded text-[8px] font-mono font-extrabold leading-none ${
                          item.badge === 'LIVE'
                            ? 'bg-brand-magenta text-white animate-pulse'
                            : 'bg-brand-amber text-[#14161A]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] sm:text-[11px] font-medium leading-tight whitespace-nowrap truncate max-w-full px-0.5">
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
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl bg-surface-card border border-brand-green/60 text-sm font-medium text-ink-gold shadow-xl max-w-[92vw] text-center"
        >
          {toastMsg}
        </div>
      )}

      {/* Modals (lazy-loaded on demand) */}
      <Suspense fallback={null}>
        {profileModalOpen && activeMember && (
          <ProfileModal
            t={t}
            member={activeMember}
            todayDateKey={localTime.dateKey}
            onClose={() => setProfileModalOpen(false)}
            onUpdateAvatar={handleUpdateProfileAvatar}
            onLinkGoogle={handleLinkGoogleToProfile}
            onUpdatePin={handleUpdateProfilePin}
            onUpdateChartColor={handleUpdateChartColor}
            onSignOut={handleSignOut}
          />
        )}

        {freezeModalOpen && activeMember && (
          <FreezeRequestModal
            member={activeMember}
            todayDateKey={localTime.dateKey}
            monthKey={localTime.monthKey}
            onClose={() => setFreezeModalOpen(false)}
            onSubmitFreeze={handleSubmitFreeze}
          />
        )}

        {tierModalOpen && activeMember && (
          <WeeklyTierModal
            t={t}
            member={activeMember}
            localTime={localTime}
            onClose={() => setTierModalOpen(false)}
            onSaveTier={handleSaveTier}
          />
        )}

        {adminModalOpen && isOnboarded && canAccessAdmin && (
          <AdminConsoleModal
            t={t}
            members={members}
            activeMember={loggedInMember}
            impersonatedMemberId={impersonatedMember?.id ?? null}
            weather={weather}
            todayDateKey={localTime.dateKey}
            currentWeekKey={localTime.weekKey}
            syncStatus={syncStatus}
            syncError={syncError}
            onClose={() => setAdminModalOpen(false)}
            onOpenAddMember={() => setAdminAddMemberOpen(true)}
            onSeedCloud={handleSeedCloud}
            onImpersonateMember={(memberId) => {
              if (loggedInMember && memberId === loggedInMember.id) {
                setImpersonatedMemberId(null);
                showToast('Đã quay về tài khoản gốc Admin Alex');
                return;
              }
              const target = members.find((m) => m.id === memberId);
              setImpersonatedMemberId(memberId);
              setPrefs((prev) => ({
                ...prev,
                activeTab: 'today',
              }));
              if (target) {
                showToast(`🛡️ Đang xem dưới quyền: ${target.name} (Phiên Admin Alex vẫn đang hoạt động)`);
              }
            }}
            onAdminUpdateMember={handleAdminUpdateMember}
            onAdminResetPin={handleAdminResetPin}
            onAdminSaveSpecialLimits={handleAdminSaveSpecialLimits}
            onAdminSetFreezeDates={handleAdminSetFreezeDates}
            onAdminReviewFreezeRequest={handleAdminReviewFreezeRequest}
            onAdminEditTodaySteps={handleAdminEditTodaySteps}
            onExportBackupJson={handleExportBackupJson}
            onResetSingleMember={handleResetSingleMember}
            onResetGlobalSeason={handleResetGlobalSeason}
            onDeleteMembers={handleDeleteMembers}
            onResetToOnboarding={handleSignOut}
            specialEvents={specialEvents}
            teamPassRate={teamPassRate}
            onSaveSpecialEvent={handleSaveSpecialEvent}
            onDeleteSpecialEvent={handleDeleteSpecialEvent}
            onAwardSpecialEventChampions={handleAwardSpecialEventChampions}
            teamBattleConfig={teamBattleConfig}
            teamBattleLifecycle={teamBattleLifecycle}
            battleLogs={battleLogs}
            onRefreshBattleLogs={handleAdminRefreshBattleLogs}
            onNotify={showToast}
          />
        )}

        {/* Admin-Only Add Member Modal (never accessible from Home Header) */}
        {adminAddMemberOpen && canAccessAdmin && (
          <QuickRegisterModal
            t={t}
            onClose={() => setAdminAddMemberOpen(false)}
            onCreateMember={handleCreateMember}
          />
        )}

        {sharePayload && (
          <ShareModal t={t} payload={sharePayload} onClose={() => setSharePayload(null)} />
        )}
      </Suspense>
    </div>
  );
}
