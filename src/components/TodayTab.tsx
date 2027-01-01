import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Info,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  Share2,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Target,
  TrendingUp,
  X,
  ZoomIn,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  Member,
  OcrDateStatus,
  OcrVerificationResult,
  ScoreBreakdown,
  SharePayload,
  ThemeMode,
  WeatherData,
} from '../types/wacom';
import { verifyStepScreenshot } from '../utils/ocrVerifier';
import {
  ANOMALY_PCT_THRESHOLD,
  ANOMALY_STEPS_THRESHOLD,
  GOLDEN_HOUR_CUTOFF,
  TEAM_BONUS_THRESHOLD,
} from '../config/gameRules';
import {
  calculateMemberTodayBreakdown,
  compressForAiVision,
  compressProofOrMomentFile,
  formatDateKeyDM,
  formatJoinedDateDDMMYYYY,
  getDaysSinceJoined,
  getMemberTotalPts,
  getPreviousDateKey,
  getTodayTargetSteps,
  isMemberFrozenOnDate,
  isRookieGracePeriod,
  LocalTimeInfo,
  TIER_CONFIGS,
} from '../utils/scoring';
import { MidnightCountdown } from './MidnightCountdown';
import { UserAvatar } from './UserAvatar';
import { ResilientImage } from './WacomLogo';
import { TeamBattleCountdownBanner } from '../features/teamBattle/TeamBattleCountdownBanner';
import { getBattleBackfillRule } from '../features/teamBattle/rules';
import { TeamBattleLifecycle, TeamBattleStateConfig } from '../features/teamBattle/types';
import { PendingStepLogEntry } from '../lib/firestoreQuota';

export interface StepSubmissionPayload {
  steps: number;
  proofImage?: string;
  proofSizeKB?: number;
  isDateVerified?: boolean;
  ocrDateStatus?: OcrDateStatus;
  ocrDateText?: string;
  isManualEdited?: boolean;
  targetLogDate?: string;
  isYesterdayBackfill?: boolean;
  isValidForTeamScore?: boolean;
}

interface TodayTabProps {
  t: Translations;
  member: Member;
  weather: WeatherData;
  isoWeekLabel: string;
  localTime: LocalTimeInfo;
  teamPassedCount: number;
  teamTotalCount: number;
  teamFrozenCount: number;
  memberRank: number;
  totalMembersCount: number;
  theme: ThemeMode;
  onSubmitSteps: (payload: StepSubmissionPayload) => Promise<void>;
  onOpenTierModal: () => void;
  onOpenFreezeModal: () => void;
  onShare: (payload: SharePayload) => void;
  teamBattleLifecycle?: TeamBattleLifecycle;
  teamBattleConfig?: TeamBattleStateConfig;
  onOpenBattleTab?: () => void;
  pendingStepLog?: PendingStepLogEntry | null;
  retryingPendingStepLog?: boolean;
  onRetryPendingStepLog?: () => Promise<void>;
  onDismissPendingStepLog?: () => void;
}

function formatIsoToDDMMYYYY(iso?: string | null): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso.trim();
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export const TodayTab: React.FC<TodayTabProps> = React.memo(({
  t,
  member,
  weather,
  isoWeekLabel,
  localTime,
  teamPassedCount,
  teamTotalCount,
  teamFrozenCount,
  memberRank,
  totalMembersCount,
  theme,
  onSubmitSteps,
  onOpenTierModal,
  onOpenFreezeModal,
  onShare,
  teamBattleLifecycle = 'web_1_00',
  teamBattleConfig,
  onOpenBattleTab,
  pendingStepLog,
  retryingPendingStepLog = false,
  onRetryPendingStepLog,
  onDismissPendingStepLog,
}) => {
  const yesterdayDateKey = getPreviousDateKey(localTime.dateKey);
  const yesterdayDisplayDM = formatDateKeyDM(yesterdayDateKey);
  const [selectedLogDay, setSelectedLogDay] = useState<'today' | 'yesterday'>('today');

  const isTeamBattleLive = teamBattleLifecycle === 'live';
  const backfillRule = teamBattleConfig
    ? getBattleBackfillRule(teamBattleLifecycle, teamBattleConfig, localTime.dateKey, localTime.hour)
    : { allowYesterdayForEvent: true, isFinalEventDay: false, cutoffLabel: '', reason: '' };

  const [stepsInput, setStepsInput] = useState<string>(String(member.todaySteps || ''));
  const [proofPreview, setProofPreview] = useState<string | undefined>(member.todayProofImage);
  const [proofSizeKB, setProofSizeKB] = useState<number | undefined>(member.todayProofSizeKB);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isScanningOcr, setIsScanningOcr] = useState(false);
  const [ocrStatusText, setOcrStatusText] = useState<string>('');
  const [ocrResult, setOcrResult] = useState<OcrVerificationResult | null>(() =>
    member.todayOcrDateStatus
      ? {
          steps: member.todaySteps || null,
          detectedDateText: member.todayOcrDateText || '',
          dateStatus: member.todayOcrDateStatus,
          confidence: 0.9,
          source: 'gemini',
          matchedDay: 'today',
          targetLogDate: localTime.dateKey,
        }
      : null
  );
  const [ocrDetectedSteps, setOcrDetectedSteps] = useState<number | null>(null);
  const [ocrFailedUnreadable, setOcrFailedUnreadable] = useState<boolean>(false);
  const [anomalyConfirmed, setAnomalyConfirmed] = useState<boolean>(false);
  const [pendingAiImageInfo, setPendingAiImageInfo] = useState<{
    sizeKB: number;
    width: number;
    height: number;
  } | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const justSubmittedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (justSubmittedTimerRef.current !== null) {
        window.clearTimeout(justSubmittedTimerRef.current);
      }
    };
  }, []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingRawFileRef = useRef<File | null>(null);
  const pendingAiDataUrlRef = useRef<string | null>(null);
  const isScanningAiRef = useRef<boolean>(false);

  // Reset selected day when switching member
  useEffect(() => {
    setSelectedLogDay('today');
  }, [member.id]);

  const lastCloudSyncKeyRef = useRef<string>('');

  // Sync today's saved cloud proof/steps only when viewing "today" AND either cloud data changed or no fresh scan is active
  useEffect(() => {
    if (selectedLogDay !== 'today') return;
    const syncKey = `${member.id}|${member.todaySteps}|${member.todayProofImage ?? ''}|${
      member.todayProofSizeKB ?? ''
    }|${member.todayOcrDateStatus ?? ''}|${member.todayOcrDateText ?? ''}|${localTime.dateKey}`;
    const cloudChanged = syncKey !== lastCloudSyncKeyRef.current;
    // Never wipe a freshly scanned photo/OCR result when AI auto-switches selectedLogDay from 'yesterday' -> 'today'
    if (!cloudChanged && (pendingRawFileRef.current || pendingAiDataUrlRef.current || ocrDetectedSteps !== null)) {
      return;
    }
    lastCloudSyncKeyRef.current = syncKey;
    setStepsInput(String(member.todaySteps || ''));
    setProofPreview(member.todayProofImage);
    setProofSizeKB(member.todayProofSizeKB);
    if (member.todayOcrDateStatus) {
      setOcrResult({
        steps: member.todaySteps || null,
        detectedDateText: member.todayOcrDateText || '',
        dateStatus: member.todayOcrDateStatus,
        confidence: 0.9,
        source: 'gemini',
        matchedDay: 'today',
        targetLogDate: localTime.dateKey,
      });
    } else {
      setOcrResult(null);
    }
    setOcrDetectedSteps(null);
    setOcrFailedUnreadable(false);
    setAnomalyConfirmed(false);
    setPendingAiImageInfo(null);
    pendingRawFileRef.current = null;
    pendingAiDataUrlRef.current = null;
  }, [
    member.id,
    member.todaySteps,
    member.todayProofImage,
    member.todayProofSizeKB,
    member.todayOcrDateStatus,
    member.todayOcrDateText,
    selectedLogDay,
    localTime.dateKey,
    ocrDetectedSteps,
  ]);

  // Lock Yesterday tab on Final Day of Team Battle (26/12 or 20/01)
  useEffect(() => {
    if (backfillRule.isFinalEventDay && selectedLogDay === 'yesterday') {
      setSelectedLogDay('today');
    }
  }, [backfillRule.isFinalEventDay, selectedLogDay]);

  const handleSelectLogDay = (day: 'today' | 'yesterday') => {
    if (day === 'yesterday' && backfillRule.isFinalEventDay) return;
    if (day === selectedLogDay) return;
    setSelectedLogDay(day);
    // Only clear/restore cached today proof if user hasn't just scanned a fresh photo
    if (ocrDetectedSteps === null && !pendingRawFileRef.current) {
      if (day === 'yesterday') {
        setStepsInput('');
        setProofPreview(undefined);
        setProofSizeKB(undefined);
        setOcrResult(null);
        setOcrFailedUnreadable(false);
        setAnomalyConfirmed(false);
      } else {
        setStepsInput(String(member.todaySteps || ''));
        setProofPreview(member.todayProofImage);
        setProofSizeKB(member.todayProofSizeKB);
        setOcrResult(
          member.todayOcrDateStatus
            ? {
                steps: member.todaySteps || null,
                detectedDateText: member.todayOcrDateText || '',
                dateStatus: member.todayOcrDateStatus,
                confidence: 0.9,
                source: 'gemini',
                matchedDay: 'today',
                targetLogDate: localTime.dateKey,
              }
            : null
        );
        setOcrFailedUnreadable(false);
        setAnomalyConfirmed(false);
      }
    }
  };

  useEffect(() => {
    if (!isLightboxOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setIsLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLightboxOpen]);

  const todayTarget = getTodayTargetSteps(member, weather);
  const teamPassRate = teamTotalCount > 0 ? teamPassedCount / teamTotalCount : 0;

  const parsedSteps = Math.max(0, parseInt(stepsInput.replace(/[^0-9]/g, ''), 10) || 0);
  const liveBreakdown: ScoreBreakdown = calculateMemberTodayBreakdown(
    member,
    weather,
    teamPassRate,
    member.todaySteps,
    member.todaySubmittedHour ?? localTime.hour,
    0,
    localTime.dateKey
  );

  const isFrozenToday = isMemberFrozenOnDate(member, localTime.dateKey);
  const isYesterdayMode = selectedLogDay === 'yesterday';
  const activeTargetDateKey = isYesterdayMode ? yesterdayDateKey : localTime.dateKey;

  // Preview breakdown for what the user is submitting right now (today or yesterday backfill)
  const draftPassed = parsedSteps >= todayTarget;
  const projectedTeamPassRate = isYesterdayMode
    ? 0
    : teamTotalCount > 0
    ? (teamPassedCount +
        (!isFrozenToday
          ? draftPassed && !liveBreakdown.passed
            ? 1
            : !draftPassed && liveBreakdown.passed
            ? -1
            : 0
          : 0)) /
      teamTotalCount
    : 0;
  const draftBreakdown = calculateMemberTodayBreakdown(
    member,
    weather,
    projectedTeamPassRate,
    parsedSteps,
    isYesterdayMode ? 23 : localTime.hour,
    0,
    activeTargetDateKey
  );

  const isGoldenHourNow = localTime.hour < GOLDEN_HOUR_CUTOFF;
  const tierInfo = t.tiers[member.currentTier];
  const tierCfg = TIER_CONFIGS[member.currentTier];
  const joinedFormatted = formatJoinedDateDDMMYYYY(member.joinedAtDate);
  const inRookieGrace = isRookieGracePeriod(member.joinedAtDate, localTime.dateKey);
  const rookieDayNum = getDaysSinceJoined(member.joinedAtDate, localTime.dateKey);

  // Mathematical post-filter: flag abnormally high counts (> 35,000 steps/day OR > 400% daily target)
  const detectedPctOfTarget =
    ocrDetectedSteps !== null && todayTarget > 0
      ? Math.round((ocrDetectedSteps / todayTarget) * 100)
      : 0;
  const isAnomalousStepCount = Boolean(
    ocrDetectedSteps !== null &&
      (ocrDetectedSteps > ANOMALY_STEPS_THRESHOLD || detectedPctOfTarget > ANOMALY_PCT_THRESHOLD)
  );

  const isDateMismatchLocked = ocrResult?.dateStatus === 'MISMATCH';

  const canSubmitEvidence = Boolean(
    proofPreview &&
      ocrDetectedSteps !== null &&
      ocrDetectedSteps > 0 &&
      !ocrResult?.aiUnavailable &&
      !isDateMismatchLocked &&
      (!isAnomalousStepCount || anomalyConfirmed) &&
      !isCompressing &&
      !isScanningOcr
  );

  const runAiVisionScan = async (aiImageDataUrl: string) => {
    if (isScanningAiRef.current) return;
    isScanningAiRef.current = true;
    setIsScanningOcr(true);
    setOcrStatusText('Đang nén 1024px HD & quét siêu tốc với Gemini AI Vision...');
    setOcrResult(null);
    setOcrDetectedSteps(null);
    setOcrFailedUnreadable(false);
    setAnomalyConfirmed(false);
    setStepsInput('');
    try {
      const rawVerification = await verifyStepScreenshot({
        imageDataUrl: aiImageDataUrl,
        todayDate: localTime.dateKey,
        timezone: weather.timezone || 'Asia/Ho_Chi_Minh',
        onStatusChange: (msg) => setOcrStatusText(msg),
      });

      // Client-side Asia/Ho_Chi_Minh safety comparison — ONLY for relative "TODAY" screenshots
      // (NEVER override SPECIFIC_DATE, RANGE, MISMATCH, or UNKNOWN)
      const isYesterdayByTime = (() => {
        if (!rawVerification.screenshotTime) return false;
        if (rawVerification.dateStatus === 'MISMATCH') return false;
        if (rawVerification.dateLabel !== 'TODAY') return false;
        const [imgH, imgM] = rawVerification.screenshotTime.split(':').map(Number);
        if (Number.isNaN(imgH) || Number.isNaN(imgM)) return false;
        const imgMinutes = imgH * 60 + imgM;
        const nowMinutes = localTime.hour * 60 + localTime.minute;
        return imgMinutes > nowMinutes + 5;
      })();

      const verification: OcrVerificationResult = isYesterdayByTime
        ? {
            ...rawVerification,
            dateStatus: 'MATCH',
            matchedDay: 'yesterday',
            targetLogDate: yesterdayDateKey,
            specificDate: yesterdayDateKey,
            dateDiffDays: 1,
            inferredYesterdayFromClock: true,
          }
        : rawVerification;

      setOcrResult(verification);
      // Auto-switch target day toggle ONLY when date verification is a valid MATCH (never on MISMATCH/UNREADABLE)
      if (
        verification.dateStatus === 'MATCH' &&
        verification.matchedDay === 'yesterday' &&
        !backfillRule.isFinalEventDay
      ) {
        setSelectedLogDay('yesterday');
      } else if (verification.dateStatus === 'MATCH' && verification.matchedDay === 'today') {
        setSelectedLogDay('today');
      }
      if (verification.aiUnavailable) {
        setOcrDetectedSteps(null);
        setStepsInput('');
        setOcrFailedUnreadable(false);
      } else if (verification.steps !== null && verification.steps > 0) {
        setOcrDetectedSteps(verification.steps);
        setStepsInput(String(verification.steps));
        setOcrFailedUnreadable(false);
      } else {
        setOcrDetectedSteps(null);
        setStepsInput('');
        setOcrFailedUnreadable(verification.dateStatus !== 'MISMATCH');
      }
    } catch {
      setOcrDetectedSteps(null);
      setStepsInput('');
      setOcrFailedUnreadable(true);
    } finally {
      isScanningAiRef.current = false;
      setIsScanningOcr(false);
      setOcrStatusText('');
    }
  };

  // STEP 1: Resize via <canvas> to maxHeight 1024px JPEG 0.82 (~60-95KB) so Status Bar clock (e.g. 23:14) stays sharp
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || isScanningAiRef.current || isCompressing) return;
    setIsCompressing(true);
    setOcrResult(null);
    setOcrDetectedSteps(null);
    setOcrFailedUnreadable(false);
    setAnomalyConfirmed(false);
    setStepsInput('');
    pendingRawFileRef.current = file;
    try {
      const preparedForAi = await compressForAiVision(file);
      pendingAiDataUrlRef.current = preparedForAi.dataUrl;
      setProofPreview(preparedForAi.dataUrl);
      setProofSizeKB(undefined);
      setPendingAiImageInfo({
        sizeKB: preparedForAi.sizeKB,
        width: preparedForAi.width,
        height: preparedForAi.height,
      });
      setIsCompressing(false);

      await runAiVisionScan(preparedForAi.dataUrl);
    } catch {
      setOcrDetectedSteps(null);
      setStepsInput('');
      setOcrFailedUnreadable(true);
      setIsCompressing(false);
      isScanningAiRef.current = false;
      setIsScanningOcr(false);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRetryAiScan = async () => {
    if (!pendingAiDataUrlRef.current || isScanningAiRef.current || isScanningOcr || isCompressing) return;
    await runAiVisionScan(pendingAiDataUrlRef.current);
  };

  // STEP 2: Compress down to lightweight 600px (JPEG 0.62, ~45-65KB) ONLY upon saving to Cloud Firestore!
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !canSubmitEvidence || ocrDetectedSteps === null) return;
    setIsSubmitting(true);
    try {
      let finalProofImage = proofPreview;
      let finalProofSizeKB = proofSizeKB;

      if (pendingRawFileRef.current) {
        const compressedForDb = await compressProofOrMomentFile(pendingRawFileRef.current);
        finalProofImage = compressedForDb.dataUrl;
        finalProofSizeKB = compressedForDb.sizeKB;
        setProofPreview(compressedForDb.dataUrl);
        setProofSizeKB(compressedForDb.sizeKB);
        setPendingAiImageInfo(null);
        pendingRawFileRef.current = null;
        pendingAiDataUrlRef.current = null;
      }

      const isDateVerified = ocrResult ? ocrResult.dateStatus !== 'MISMATCH' : true;
      const isValidForTeamScore = isYesterdayMode
        ? isTeamBattleLive
          ? backfillRule.allowYesterdayForEvent
          : true
        : true;
      await onSubmitSteps({
        steps: ocrDetectedSteps,
        proofImage: finalProofImage,
        proofSizeKB: finalProofSizeKB,
        isDateVerified,
        ocrDateStatus: ocrResult?.dateStatus,
        ocrDateText: ocrResult?.detectedDateText,
        isManualEdited: false,
        targetLogDate: activeTargetDateKey,
        isYesterdayBackfill: isYesterdayMode,
        isValidForTeamScore,
      });
      if (isYesterdayMode) {
        setOcrDetectedSteps(null);
        setStepsInput('');
        setProofPreview(undefined);
        setProofSizeKB(undefined);
        setOcrResult(null);
        setOcrFailedUnreadable(false);
        setAnomalyConfirmed(false);
      }
      setJustSubmitted(true);
      if (justSubmittedTimerRef.current !== null) {
        window.clearTimeout(justSubmittedTimerRef.current);
      }
      justSubmittedTimerRef.current = window.setTimeout(() => {
        setJustSubmitted(false);
        justSubmittedTimerRef.current = null;
      }, 2400);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportPng = async () => {
    const totalCareerPts = getMemberTotalPts(member, weather, teamPassRate, localTime.dateKey);
    const { exportAchievementCardDataUrl } = await import('../utils/shareOneTap');
    const dataUrl = await exportAchievementCardDataUrl({
      member,
      weather,
      breakdown: liveBreakdown,
      isoWeekLabel,
      tierName: tierInfo.name,
      dateKey: localTime.dateKey,
      totalCareerPts,
      rank: memberRank,
      totalMembers: totalMembersCount,
      theme,
    });
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `TheWalkingWacom_${member.name.replace(/\s+/g, '_')}_${isoWeekLabel}_${localTime.dateKey}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleShareToday = async () => {
    const totalCareerPts = getMemberTotalPts(member, weather, teamPassRate, localTime.dateKey);
    const { buildAchievementCardCanvas } = await import('../utils/shareOneTap');
    const cardCanvas = await buildAchievementCardCanvas({
      member,
      weather,
      breakdown: liveBreakdown,
      isoWeekLabel,
      tierName: tierInfo.name,
      dateKey: localTime.dateKey,
      totalCareerPts,
      rank: memberRank,
      totalMembers: totalMembersCount,
      theme,
    });
    const cardPng = cardCanvas.toDataURL('image/png');
    onShare({
      title: `${isoWeekLabel} (${localTime.dateKey}) · TP. Bắc Ninh`,
      highlight: `${member.name}: ${member.todaySteps.toLocaleString()} / ${todayTarget.toLocaleString()} ${t.weather.stepsUnit} (${liveBreakdown.percent}%)`,
      summary: `${liveBreakdown.passed ? 'PASS' : t.today.inProgressStatus} · +${liveBreakdown.totalTodayPts} PTS (${tierInfo.name}) · "${t.slogan}"`,
      imageDataUrl: cardPng,
      canvas: cardCanvas,
      member,
      theme,
      fileName: `TheWalkingWacom_${member.name.replace(/\s+/g, '_')}_${localTime.dateKey}.png`,
    });
  };

  const progressVisualPct = Math.min(
    100,
    Math.round((member.todaySteps / Math.max(1, todayTarget)) * 100)
  );
  const stepsRemaining = Math.max(0, todayTarget - member.todaySteps);
  const stepsExceeded = Math.max(0, member.todaySteps - todayTarget);
  const growthPctDisplay = (member.tierGrowthPct ?? tierCfg.defaultPct).toFixed(1);

  return (
    <div className="space-y-6">
      {/* Phase 1 Coming Soon Countdown Banner above familiar 2-column TodayTab layout */}
      {teamBattleLifecycle === 'coming_soon' && onOpenBattleTab && (
        <TeamBattleCountdownBanner onOpenBattleTab={onOpenBattleTab} />
      )}

      {/* Top 2-column desktop / single-column mobile hero */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Focal Anchor Card: Today's Target + Live Progress */}
        <section className="lg:col-span-7 bg-surface-card border border-line rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            {/* Member & Slogan Quiet Metadata Row */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-line">
              <div className="flex items-start gap-3 min-w-0">
                <UserAvatar user={member} size="lg" showRing />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-ink truncate">
                      {member.name}
                    </h2>
                    <span className="text-xs text-ink-muted font-mono tabular-nums shrink-0">
                      {isoWeekLabel}
                    </span>
                    {memberRank > 0 && totalMembersCount > 0 && (
                      <span className="text-xs font-mono font-bold text-brand-amber shrink-0">
                        #{memberRank}/{totalMembersCount}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                    {isTeamBattleLive ? (
                      <span className="font-medium text-brand-amber inline-flex items-center gap-1">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>Auto Step Base (Team Battle)</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenTierModal}
                        style={{ color: tierCfg.accentColor }}
                        className="font-medium hover:underline cursor-pointer"
                      >
                        {tierInfo.name} ({tierInfo.range})
                      </button>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="italic text-ink-gold/90">{t.slogan}</span>
                    {joinedFormatted && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-ink-muted">
                          Gia nhập: {joinedFormatted}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Friendly Rookie Grace & Freeze Mode Status Labels */}
                  {inRookieGrace && (
                    <div className="mt-1 text-xs font-medium text-brand-green">
                      🌱 Tân binh (Miễn trừ điểm 3 ngày đầu · Ngày {rookieDayNum}/3)
                    </div>
                  )}
                  {isFrozenToday && (
                    <div className="mt-1 text-xs font-semibold text-brand-cyan flex items-center gap-1.5">
                      <Snowflake className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        ❄️ Đang đóng băng thành tích (Bảo lưu Streak · Không tính mẫu số Team 80%)
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onOpenFreezeModal}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                    isFrozenToday
                      ? 'bg-brand-cyan/15 border-brand-cyan text-brand-cyan'
                      : 'bg-surface-sub hover:bg-surface-hover border-line text-ink-body'
                  }`}
                  title="Xin đóng băng thành tích / Nghỉ phép"
                >
                  <Snowflake className="w-3.5 h-3.5 text-brand-cyan shrink-0" />
                  <span>Đóng băng</span>
                </button>
              </div>
            </div>

            {/* Clean, Transparent Today's Target Hero (Decoupled from Weather) */}
            <div className="py-5 border-b border-line">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted mb-2">
                <div className="flex items-center gap-1.5 font-medium text-ink-gold">
                  <Target className="w-4 h-4 text-brand-cyan shrink-0" />
                  <span>{t.weather.todayTarget}</span>
                </div>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1 text-ink-body">
                    <MapPin className="w-3.5 h-3.5 text-brand-cyan" />
                    TP. Bắc Ninh
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{localTime.formattedTime}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t.weather.resetIn} <MidnightCountdown timezone={weather.timezone} />
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-surface-sub border border-line rounded-2xl p-4 sm:p-5">
                <div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-4xl sm:text-5xl font-bold font-mono tabular-nums text-ink-gold tracking-tight">
                      {todayTarget.toLocaleString()}
                    </span>
                    <span className="text-sm font-medium text-ink-muted">{t.weather.stepsUnit}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-ink-muted">
                    <span>
                      Base <strong className="text-ink">{member.week1Capacity.toLocaleString()}</strong>
                    </span>
                    <span>×</span>
                    <span style={{ color: tierCfg.accentColor }} className="font-semibold">
                      (1 + {growthPctDisplay}%)
                    </span>
                    <span aria-hidden="true">·</span>
                    {isTeamBattleLive ? (
                      <span className="text-brand-amber inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        <span>Khóa Hệ Tuần (Tự đồng bộ sáng Thứ Hai)</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenTierModal}
                        className="text-brand-cyan hover:underline cursor-pointer"
                      >
                        {tierInfo.name}
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-left sm:text-right text-xs text-ink-muted space-y-1 shrink-0">
                  <div className="font-mono text-brand-green font-semibold">
                    {isTeamBattleLive ? '⚔️ Mùa giải Team Battle' : tierInfo.bonusLabel}
                  </div>
                  <div>
                    {isTeamBattleLive
                      ? 'Step Base cập nhật tự động mỗi 00:00 Thứ Hai'
                      : 'Mục tiêu cố định minh bạch theo Hệ tuần'}
                  </div>
                </div>
              </div>
            </div>

            {/* Progress Bar & Numeric Readout */}
            <div className="pt-5">
              <div className="flex items-end justify-between gap-3 mb-2.5">
                <div>
                  <div className="text-xs text-ink-muted mb-0.5">{t.today.yourProgress}</div>
                  <div className="flex items-baseline gap-2.5">
                    <span
                      className={`text-3xl sm:text-4xl font-bold font-mono tabular-nums ${
                        liveBreakdown.passed ? 'text-brand-green' : 'text-ink'
                      }`}
                    >
                      {member.todaySteps.toLocaleString()}
                    </span>
                    <span className="text-sm font-mono tabular-nums text-ink-muted">
                      / {todayTarget.toLocaleString()} ({liveBreakdown.percent}%)
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-xs font-semibold flex items-center justify-end gap-1.5 ${
                      liveBreakdown.passed ? 'text-brand-green' : 'text-brand-cyan'
                    }`}
                  >
                    {liveBreakdown.passed ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : isFrozenToday ? (
                      <Snowflake className="w-4 h-4" />
                    ) : (
                      <TrendingUp className="w-4 h-4" />
                    )}
                    <span>
                      {liveBreakdown.passed
                        ? t.today.passedStatus
                        : isFrozenToday
                        ? 'Đang Đóng Băng'
                        : t.today.inProgressStatus}
                    </span>
                  </div>
                  <div className="text-xs text-ink-muted font-mono tabular-nums mt-0.5">
                    {liveBreakdown.passed
                      ? `${t.today.exceededBy} +${stepsExceeded.toLocaleString()}`
                      : `${t.today.remainingSteps} ${stepsRemaining.toLocaleString()}`}
                  </div>
                </div>
              </div>

              <div className="h-3.5 w-full bg-surface-sub rounded-full overflow-hidden border border-line">
                <div
                  style={{ width: `${progressVisualPct}%` }}
                  className={`h-full rounded-full transition-all duration-300 ${
                    liveBreakdown.passed ? 'bg-brand-green' : 'bg-brand-cyan'
                  }`}
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span>{t.today.teamProgressShort}:</span>
                  <span
                    className={
                      teamPassRate >= TEAM_BONUS_THRESHOLD
                        ? 'text-brand-green font-semibold'
                        : 'text-ink font-semibold'
                    }
                  >
                    {teamPassedCount}/{teamTotalCount} ({Math.round(teamPassRate * 100)}%)
                  </span>
                  {teamFrozenCount > 0 && (
                    <span className="text-brand-cyan">· ❄️ {teamFrozenCount} nghỉ phép</span>
                  )}
                </div>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span>120% +2</span>
                  <span aria-hidden="true">·</span>
                  <span>140% +4</span>
                  <span aria-hidden="true">·</span>
                  <span>160% +6 PTS</span>
                </div>
              </div>
            </div>
          </div>

          {/* Primary Export .PNG & Share Actions */}
          <div className="mt-6 pt-4 border-t border-line flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => {
                handleExportPng().catch(() => {});
              }}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-brand-cyan hover:opacity-90 active:scale-[0.99] text-white dark:text-[#0F1115] font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{t.today.exportPngBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleShareToday().catch(() => {});
              }}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-ink font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-4 h-4 text-ink-gold shrink-0" />
              <span>{t.today.shareResultBtn}</span>
            </button>
          </div>
        </section>

        {/* Step Submission & AI Vision OCR Proof Upload Card */}
        <section className="lg:col-span-5 bg-surface-card border border-line rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <form onSubmit={handleSubmit} className="space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-ink">{t.today.submitHeading}</h3>
                <span className="text-xs font-mono tabular-nums text-ink-muted">
                  {localTime.displayDateDM} · {localTime.formattedTime}
                </span>
              </div>

              {/* Local Pending Step Draft Banner (shown when Firestore daily free-tier quota was exceeded) */}
              {pendingStepLog && pendingStepLog.memberId === member.id && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-brand-amber/12 border border-brand-amber/45 text-xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-brand-amber shrink-0 mt-0.5" />
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-semibold text-ink-gold">
                          Đã lưu nháp chờ nộp Cloud ({pendingStepLog.steps.toLocaleString('vi-VN')} bước)
                        </div>
                        <p className="text-ink-body leading-relaxed">
                          Ngày{' '}
                          <span className="font-mono font-semibold text-ink">
                            {formatDateKeyDM(pendingStepLog.targetLogDate)}
                          </span>{' '}
                          · Kết quả đã được bảo toàn trên máy bạn khi máy chủ tạm hết lượt ghi miễn phí trong ngày.
                        </p>
                      </div>
                    </div>
                    {onDismissPendingStepLog && (
                      <button
                        type="button"
                        onClick={onDismissPendingStepLog}
                        aria-label="Đóng bản nháp"
                        className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {onRetryPendingStepLog && (
                    <button
                      type="button"
                      disabled={retryingPendingStepLog}
                      onClick={() => {
                        onRetryPendingStepLog().catch(() => {});
                      }}
                      className="w-full min-h-[40px] px-3.5 rounded-lg bg-brand-amber hover:opacity-90 disabled:opacity-60 text-[#14161A] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-opacity"
                    >
                      {retryingPendingStepLog ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {retryingPendingStepLog ? 'Đang gửi lại lên Cloud...' : '🔄 Nộp lại lên Cloud'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Today vs Yesterday 1-Day Backfill Quick Switcher */}
              <div
                className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-sub border border-line"
                role="tablist"
                aria-label="Chọn ngày ghi nhận bước chân"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isYesterdayMode}
                  onClick={() => handleSelectLogDay('today')}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    !isYesterdayMode
                      ? 'bg-brand-cyan text-white dark:text-[#0F1115] shadow-sm'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
                  }`}
                >
                  <span>📅 Hôm nay ({localTime.displayDateDM})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isYesterdayMode}
                  disabled={backfillRule.isFinalEventDay}
                  onClick={() => handleSelectLogDay('yesterday')}
                  title={
                    backfillRule.isFinalEventDay
                      ? backfillRule.reason
                      : backfillRule.cutoffLabel || undefined
                  }
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                    backfillRule.isFinalEventDay
                      ? 'opacity-45 cursor-not-allowed text-ink-faint'
                      : isYesterdayMode
                      ? 'bg-brand-amber text-white dark:text-[#0F1115] shadow-sm cursor-pointer'
                      : 'text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer'
                  }`}
                >
                  {backfillRule.isFinalEventDay ? (
                    <span>🔒 Đã khóa hôm qua</span>
                  ) : (
                    <span>⏪ Hôm qua ({yesterdayDisplayDM})</span>
                  )}
                </button>
              </div>

              {/* Final Day hard lock banner during Team Battle */}
              {backfillRule.isFinalEventDay && (
                <div className="flex items-start gap-2.5 text-xs leading-relaxed py-2.5 px-3 rounded-xl border bg-brand-magenta/10 border-brand-magenta/40 text-ink">
                  <Lock className="w-4 h-4 mt-0.5 shrink-0 text-brand-magenta" />
                  <span>
                    <strong>{backfillRule.cutoffLabel}:</strong> {backfillRule.reason}
                  </span>
                </div>
              )}

              {/* Golden Hour vs Late Window Notice (or Yesterday Backfill Notice with 18:00 Team Battle cutoff) */}
              {isYesterdayMode ? (
                <div className="flex items-start gap-2.5 text-xs leading-relaxed py-2.5 px-3 rounded-xl border bg-brand-amber/10 border-brand-amber/35 text-ink-gold">
                  <Clock className="w-4 h-4 mt-0.5 shrink-0 text-brand-amber" />
                  <span>
                    {isTeamBattleLive && backfillRule.reason ? (
                      <>
                        <strong>{backfillRule.cutoffLabel}:</strong> {backfillRule.reason}
                      </>
                    ) : (
                      <>
                        Chế độ nộp bù <strong>Hôm qua ({yesterdayDisplayDM})</strong>: lưu thẳng vào
                        nhật ký ngày {yesterdayDisplayDM}, tự động nối lại chuỗi Streak và hoàn{' '}
                        <strong>+5 PTS</strong> nếu bị phạt nghỉ.
                      </>
                    )}
                  </span>
                </div>
              ) : (
                <div
                  className={`flex items-start gap-2.5 text-xs leading-relaxed py-2.5 px-3 rounded-xl border ${
                    isGoldenHourNow
                      ? 'bg-brand-amber/10 border-brand-amber/35 text-ink-gold'
                      : 'bg-surface-sub border-line text-ink-muted'
                  }`}
                >
                  <Clock
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      isGoldenHourNow ? 'text-brand-amber' : 'text-ink-muted'
                    }`}
                  />
                  <span>{isGoldenHourNow ? t.today.goldenHourActive : t.today.lateWindowActive}</span>
                </div>
              )}

              {/* Two-step AI Vision OCR Proof Photo Upload */}
              <div>
                <div className="flex items-center justify-between text-xs text-ink-muted mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-brand-cyan" />
                    <span>{t.today.proofPhotoLabel} (Gemini AI Vision)</span>
                  </span>
                  {pendingAiImageInfo ? (
                    <span className="font-mono tabular-nums text-brand-cyan">
                      {pendingAiImageInfo.width}×{pendingAiImageInfo.height}px HD · {pendingAiImageInfo.sizeKB} KB → Nén 600px khi lưu
                    </span>
                  ) : proofSizeKB !== undefined ? (
                    <span className="font-mono tabular-nums text-brand-green">
                      600px · {proofSizeKB} KB
                    </span>
                  ) : null}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.heic,.heif"
                  disabled={isCompressing || isScanningOcr}
                  onChange={handleFileChange}
                  className="hidden"
                />

                {proofPreview ? (
                  <div className="space-y-2.5">
                    {/* Dedicated Full-View Evidence Frame on uniform #0B0D10 dark matte backdrop */}
                    <div className="rounded-xl overflow-hidden border border-line bg-[#0B0D10]">
                      <div className="px-3 py-2 bg-surface-sub border-b border-line flex items-center justify-between gap-2">
                        <span className="text-[11px] text-ink-muted font-mono tabular-nums truncate">
                          {pendingAiImageInfo
                            ? `Ảnh AI sắc nét (${pendingAiImageInfo.width}×${pendingAiImageInfo.height}px · ${pendingAiImageInfo.sizeKB} KB)`
                            : `${t.today.compressedInfo} · ${proofSizeKB ?? 55} KB`}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setIsLightboxOpen(true)}
                            className="min-h-[40px] px-2.5 rounded-lg bg-surface-card hover:bg-surface-hover border border-line hover:border-brand-cyan text-xs font-medium text-ink-body flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <ZoomIn className="w-3.5 h-3.5 text-brand-cyan shrink-0" />
                            <span>Phóng to</span>
                          </button>
                          <button
                            type="button"
                            disabled={isCompressing || isScanningOcr}
                            onClick={() => fileInputRef.current?.click()}
                            className="min-h-[40px] px-2.5 rounded-lg bg-surface-card hover:bg-surface-hover border border-line hover:border-brand-amber disabled:opacity-50 text-xs font-medium text-ink-gold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-brand-amber shrink-0" />
                            <span>Đổi ảnh khác</span>
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsLightboxOpen(true)}
                        className="w-full bg-[#0B0D10] p-2 sm:p-3 flex items-center justify-center cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan"
                        title="Chạm vào ảnh để xem toàn màn hình"
                      >
                        <ResilientImage
                          src={proofPreview}
                          alt="Step proof evidence"
                          className="w-auto max-w-full max-h-[70vh] lg:max-h-[560px] object-contain rounded-lg mx-auto"
                        />
                      </button>
                    </div>

                    {/* AI Vision OCR Scanning & Verification Status Badge */}
                    {isScanningOcr ? (
                      <div className="p-2.5 rounded-xl bg-brand-cyan/10 border border-brand-cyan/35 text-xs text-brand-cyan flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>
                          {ocrStatusText ||
                            'Đang nén 1024px HD & quét siêu tốc với Gemini AI Vision...'}
                        </span>
                      </div>
                    ) : ocrResult?.aiUnavailable ? (
                      <div className="p-3 rounded-xl bg-brand-amber/12 border border-brand-amber/45 text-xs text-ink-gold space-y-2.5">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-brand-amber shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div className="font-semibold text-ink">
                              {ocrResult.errorMessage || '⚠️ Mất kết nối AI, vui lòng thử lại sau vài giây'}
                            </div>
                            <p className="text-ink-body leading-relaxed">
                              Đã tự động thử lại nhưng máy chủ AI chưa phản hồi. Với ảnh mặt đồng hồ thể thao, hệ thống khóa bộ đọc cục bộ để tránh ghép nhầm giờ/ngày thành số bước.
                            </p>
                          </div>
                        </div>
                        {pendingAiDataUrlRef.current && (
                          <button
                            type="button"
                            disabled={isScanningOcr}
                            onClick={handleRetryAiScan}
                            className="min-h-[40px] px-3.5 rounded-lg bg-brand-amber hover:opacity-90 disabled:opacity-50 text-white dark:text-[#0F1115] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <span>🔄 Thử quét AI lại</span>
                          </button>
                        )}
                        {typeof navigator !== 'undefined' && navigator.userAgent.includes('Zalo') && (
                          <p className="text-[11px] text-ink-body leading-relaxed pt-1 border-t border-brand-amber/25">
                            💡 Mẹo: Bấm dấu <strong>•••</strong> góc trên bên phải → chọn{' '}
                            <strong>Mở bằng Safari / Chrome</strong> để tải ảnh lên nhanh gấp 3 lần.
                          </p>
                        )}
                      </div>
                    ) : (ocrFailedUnreadable ||
                        (ocrResult &&
                          ocrResult.dateStatus !== 'MISMATCH' &&
                          (!ocrResult.steps || ocrResult.steps <= 0))) ? (
                      <div className="p-3 rounded-xl bg-brand-magenta/12 border border-brand-magenta/45 text-xs text-ink-body flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-brand-magenta shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="font-semibold text-ink">
                            AI chưa đọc được số bước trên ảnh này
                          </div>
                          <p className="text-ink-body leading-relaxed">
                            Vui lòng bấm <strong>Đổi ảnh khác</strong> và chụp lại màn hình bước chân rõ nét hơn (hiển thị rõ tổng số bước và ngày). Chỉ Admin Alex mới có quyền điều chỉnh nếu có sự cố kỹ thuật.
                          </p>
                        </div>
                      </div>
                    ) : ocrResult ? (
                      <div className="space-y-2">
                        {ocrResult.dateStatus === 'MATCH' ? (
                          <div className="p-2.5 rounded-xl bg-brand-green/12 border border-brand-green/40 text-xs text-brand-green flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              {ocrResult.inferredYesterdayFromClock && ocrResult.screenshotTime ? (
                                <>
                                  ✅ AI Xác Thực: Ảnh chụp lúc {ocrResult.screenshotTime} hôm qua • Đã chuyển về ngày {yesterdayDisplayDM}
                                  {isTeamBattleLive && !backfillRule.allowYesterdayForEvent && !backfillRule.isFinalEventDay
                                    ? ' • Đã qua hạn chốt sổ đội 09:00 AM (vẫn lưu lịch sử cá nhân)'
                                    : ''}
                                </>
                              ) : ocrResult.matchedDay === 'yesterday' ? (
                                <>
                                  ✅ {ocrResult.source === 'tesseract' ? 'Bộ đọc App cục bộ' : 'AI Xác Thực'}: Thành tích hôm qua ({yesterdayDisplayDM}) •{' '}
                                  {isTeamBattleLive && !backfillRule.allowYesterdayForEvent && !backfillRule.isFinalEventDay
                                    ? 'Đã qua 09:00 AM — chỉ lưu lịch sử cá nhân, không tính điểm đội'
                                    : 'Hợp lệ nộp bù'}
                                </>
                              ) : (
                                <>
                                  ✅ {ocrResult.source === 'tesseract' ? 'Bộ đọc App cục bộ' : 'AI Xác Thực'}: Đúng ngày hôm nay ({localTime.displayDateDM})
                                </>
                              )}
                              {ocrResult.steps
                                ? ` · Đọc được ${ocrResult.steps.toLocaleString()} bước`
                                : ''}
                              {ocrResult.deviceType === 'watch_photo' ? ' (Mặt đồng hồ)' : ''}
                              {ocrResult.matchedDay && selectedLogDay !== ocrResult.matchedDay
                                ? ` · Bạn đang chọn ghi nhận cho ${
                                    isYesterdayMode
                                      ? `hôm qua (${yesterdayDisplayDM})`
                                      : `hôm nay (${localTime.displayDateDM})`
                                  }`
                                : ''}
                            </span>
                          </div>
                        ) : ocrResult.dateStatus === 'MISMATCH' ? (
                          <div
                            role="alert"
                            className="p-3 rounded-xl bg-red-500/12 border border-red-500/50 text-xs text-red-600 dark:text-red-300 flex items-start gap-2"
                          >
                            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                            <div className="space-y-1">
                              <div className="font-semibold leading-relaxed">
                                {(() => {
                                  const displayDate =
                                    formatIsoToDDMMYYYY(ocrResult.specificDate) ||
                                    ocrResult.detectedDateText ||
                                    'không hợp lệ';
                                  if (
                                    ocrResult.mismatchReason === 'RANGE' ||
                                    ocrResult.dateLabel === 'RANGE'
                                  ) {
                                    return '⛔ Ảnh hiển thị khoảng nhiều ngày (Tuần/Tháng). Vui lòng chụp đúng số bước của 1 ngày cụ thể!';
                                  }
                                  if (
                                    ocrResult.mismatchReason === 'FUTURE_DATE' ||
                                    (typeof ocrResult.dateDiffDays === 'number' &&
                                      ocrResult.dateDiffDays < 0)
                                  ) {
                                    return `⛔ Ảnh sai ngày: Ghi nhận ngày tương lai ${displayDate}. Vui lòng kiểm tra lại giờ điện thoại hoặc ảnh bằng chứng!`;
                                  }
                                  if (
                                    ocrResult.mismatchReason === 'OLD_DATE' ||
                                    (typeof ocrResult.dateDiffDays === 'number' &&
                                      ocrResult.dateDiffDays >= 2)
                                  ) {
                                    const diffText =
                                      typeof ocrResult.dateDiffDays === 'number' &&
                                      ocrResult.dateDiffDays >= 2
                                        ? ` (đã cũ ${ocrResult.dateDiffDays} ngày)`
                                        : '';
                                    return `⛔ Ảnh sai ngày: Ghi nhận ngày ${displayDate}${diffText}. Chỉ chấp nhận hôm nay hoặc hôm qua!`;
                                  }
                                  return `⛔ Ảnh sai ngày: Ghi nhận ngày ${displayDate}. Chỉ chấp nhận hôm nay (${localTime.displayDateDM}) hoặc hôm qua (${yesterdayDisplayDM})!`;
                                })()}
                              </div>
                              {ocrResult.steps && ocrResult.steps > 0 ? (
                                <div className="text-[11px] opacity-85">
                                  Đã đọc {ocrResult.steps.toLocaleString()} bước nhưng hệ thống khóa nộp bài vì ảnh không thuộc ngày hợp lệ.
                                </div>
                              ) : null}
                            </div>
                          </div>
                        ) : (
                          <div className="p-3 rounded-xl bg-brand-amber/12 border border-brand-amber/45 text-xs text-ink-gold flex items-start gap-2">
                            <Info className="w-4 h-4 text-brand-amber shrink-0 mt-0.5" />
                            <span className="leading-relaxed">
                              ⚠️ Không tìm thấy ngày tháng trên ảnh — Vui lòng chụp rõ phần ngày tháng hoặc tự chọn ngày Hôm nay / Hôm qua để tránh nhận nhầm bất kỳ ảnh sai ngày nào.
                              {ocrResult.steps
                                ? ` · Đọc được ${ocrResult.steps.toLocaleString()} bước`
                                : ''}
                            </span>
                          </div>
                        )}
                        {ocrResult.fallbackNotice && (
                          <div className="px-2.5 py-2 rounded-lg bg-brand-amber/10 border border-brand-amber/30 text-[11px] text-ink-gold flex items-center justify-between gap-2">
                            <span>⚡ {ocrResult.fallbackNotice}</span>
                            {pendingAiDataUrlRef.current && (
                              <button
                                type="button"
                                onClick={handleRetryAiScan}
                                className="shrink-0 underline text-brand-amber font-semibold cursor-pointer"
                              >
                                Quét lại AI
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ) : null}

                    {/* Mathematical Post-Filter Anomaly Warning */}
                    {isAnomalousStepCount && ocrDetectedSteps !== null && !isScanningOcr && (
                      <div className="p-3.5 rounded-xl bg-brand-magenta/12 border border-brand-magenta/55 text-xs text-ink-body space-y-2.5">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-brand-magenta shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div className="font-bold text-ink">
                              ⚠️ Cảnh báo số bước bất thường:{' '}
                              <span className="font-mono text-brand-amber">
                                {ocrDetectedSteps.toLocaleString()} bước
                              </span>{' '}
                              ({detectedPctOfTarget}% mục tiêu ngày)
                            </div>
                            <p className="text-ink-body leading-relaxed">
                              Số bước vượt ngưỡng kiểm tra an toàn (<strong>&gt; 35.000 bước/ngày</strong> hoặc <strong>&gt; 400% mục tiêu</strong>), có thể do AI đọc nhầm hoặc ghép chuỗi giờ/ngày trên mặt đồng hồ. Vui lòng kiểm tra kỹ ảnh trước khi nộp!
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="min-h-[40px] px-3 rounded-lg bg-surface-card hover:bg-surface-hover border border-brand-amber/60 text-xs font-semibold text-ink-gold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-brand-amber" />
                            <span>Chụp / Đổi ảnh rõ hơn</span>
                          </button>

                          <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[11px] text-ink bg-surface-card/90 px-3 py-2 rounded-lg border border-line">
                            <input
                              type="checkbox"
                              checked={anomalyConfirmed}
                              onChange={(e) => setAnomalyConfirmed(e.target.checked)}
                              className="accent-[#E10E75] w-4 h-4 cursor-pointer"
                            />
                            <span>
                              Tôi xác nhận thực tế là{' '}
                              <strong className="font-mono text-brand-amber">
                                {ocrDetectedSteps.toLocaleString()}
                              </strong>{' '}
                              bước
                            </span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isCompressing}
                    className="w-full min-h-[108px] px-4 py-4 rounded-xl border border-dashed border-brand-cyan/50 hover:border-brand-cyan bg-surface-sub flex flex-col items-center justify-center gap-2 text-xs text-ink-body hover:text-ink transition-colors cursor-pointer"
                  >
                    <Camera className="w-6 h-6 text-brand-cyan" />
                    <span className="font-medium text-center">
                      {isCompressing
                        ? 'Đang tối ưu ảnh 1024px sắc nét cho AI...'
                        : 'Tải ảnh màn hình bước chân hoặc mặt đồng hồ (1024px HD cho AI)'}
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      Hỗ trợ Garmin, Mi Band, Apple Watch, Garmin Connect, Apple Health, Samsung Health...
                    </span>
                  </button>
                )}
              </div>

              {/* Locked Read-Only Step Count Field */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                  <label htmlFor="steps-input" className="text-xs font-medium text-ink-muted">
                    {t.today.stepsInputLabel}
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-brand-amber">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>Chỉ nhận số liệu từ ảnh Evidence</span>
                  </span>
                </div>

                <div className="relative">
                  <input
                    id="steps-input"
                    type="text"
                    readOnly
                    disabled
                    tabIndex={-1}
                    value={parsedSteps > 0 ? parsedSteps.toLocaleString('en-US') : ''}
                    onChange={() => {}}
                    placeholder="Chờ AI đọc từ ảnh Evidence..."
                    aria-readonly="true"
                    className="w-full min-h-[50px] pl-4 pr-11 rounded-xl bg-surface-sub border border-line text-2xl font-bold font-mono tabular-nums text-ink placeholder:text-sm placeholder:font-sans placeholder:font-normal placeholder:text-ink-faint cursor-not-allowed select-none opacity-95"
                  />
                  <Lock
                    className="w-4 h-4 text-ink-faint absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>

                <p className="mt-1.5 text-[11px] text-ink-muted leading-relaxed">
                  {isDateMismatchLocked
                    ? '⛔ Nút nộp bài đã bị khóa do ảnh không thuộc ngày hợp lệ (hôm nay hoặc hôm qua). Bấm "Đổi ảnh khác" ở góc trên để tải ảnh đúng ngày.'
                    : canSubmitEvidence
                    ? isYesterdayMode
                      ? `AI OCR đã trích xuất ${ocrDetectedSteps?.toLocaleString()} bước cho hôm qua (${yesterdayDisplayDM}) — sẵn sàng nộp bù lên Cloud.`
                      : `AI OCR đã trích xuất ${ocrDetectedSteps?.toLocaleString()} bước từ ảnh bằng chứng — sẵn sàng nộp lên Cloud.`
                    : !isYesterdayMode && member.todaySteps > 0 && proofPreview && !ocrFailedUnreadable
                    ? `Đã ghi nhận ${member.todaySteps.toLocaleString()} bước hôm nay. Bấm "Đổi ảnh khác" ở góc trên để cập nhật thêm bước mới.`
                    : isYesterdayMode
                    ? `Tải ảnh màn hình bước chân của ngày hôm qua (${yesterdayDisplayDM}) để AI xác thực và nộp bù.`
                    : 'Không cho phép nhập tay thủ công để đảm bảo công bằng 100%. Nếu có sự cố kỹ thuật, liên hệ Admin Alex trong Admin Panel.'}
                </p>
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between text-xs text-ink-muted font-mono tabular-nums">
                <span>
                  {isYesterdayMode ? `Nộp bù (${yesterdayDisplayDM}):` : 'Preview:'}{' '}
                  {draftBreakdown.percent}%
                </span>
                <span
                  className={draftBreakdown.totalTodayPts > 0 ? 'text-brand-green font-semibold' : ''}
                >
                  {draftBreakdown.totalTodayPts >= 0 ? '+' : ''}
                  {draftBreakdown.totalTodayPts} PTS
                </span>
              </div>
              <button
                type="submit"
                disabled={isSubmitting || !canSubmitEvidence}
                className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl hover:opacity-90 disabled:bg-line disabled:text-ink-faint disabled:opacity-80 disabled:cursor-not-allowed active:scale-[0.99] text-white dark:text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  isYesterdayMode ? 'bg-brand-amber' : 'bg-brand-green'
                }`}
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : canSubmitEvidence ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                <span>
                  {isSubmitting
                    ? 'Đang nén 600px & đồng bộ Cloud...'
                    : isCompressing
                    ? 'Đang tối ưu ảnh 1024px...'
                    : isScanningOcr
                    ? 'Gemini AI đang đọc số bước...'
                    : justSubmitted
                    ? t.today.passedStatus
                    : isDateMismatchLocked
                    ? '⛔ Đã khóa nộp bài — Ảnh sai ngày'
                    : isAnomalousStepCount && !anomalyConfirmed
                    ? 'Cần xác nhận số bước bất thường phía trên'
                    : !canSubmitEvidence
                    ? isYesterdayMode
                      ? `Tải ảnh ngày ${yesterdayDisplayDM} để nộp bù`
                      : member.todaySteps > 0
                      ? 'Tải ảnh Evidence mới để cập nhật bước'
                      : 'Tải ảnh Evidence để mở khóa nộp bước'
                    : isYesterdayMode
                    ? `⏪ Nộp bù hôm qua (${yesterdayDisplayDM})`
                    : member.todaySteps > 0
                    ? t.today.updateBtn
                    : t.today.submitBtn}
                </span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Gamification PTS Breakdown Table */}
      <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-line">
          <h3 className="text-base font-semibold text-ink">{t.today.ptsBreakdownTitle}</h3>
          <span className="text-sm font-bold font-mono tabular-nums text-brand-amber">
            {liveBreakdown.totalTodayPts >= 0 ? '+' : ''}
            {liveBreakdown.totalTodayPts} PTS
          </span>
        </div>

        <div className="divide-y divide-line">
          <PtsRow
            label={t.today.basePassRow}
            detail={
              liveBreakdown.passed
                ? `${liveBreakdown.percent}% ≥ 100%`
                : `${liveBreakdown.percent}% / 100%`
            }
            value={liveBreakdown.basePassPts}
            accentClass="text-brand-green"
          />
          <PtsRow
            label={`${t.today.tierBonusRow} · ${tierInfo.name}`}
            detail={tierInfo.bonusLabel}
            value={liveBreakdown.tierBonusPts}
            accentColor={tierCfg.accentColor}
          />
          <PtsRow
            label={t.today.breakthroughRow}
            detail={
              liveBreakdown.percent >= 120
                ? `+${liveBreakdown.percent - 100}%`
                : '120% / 140% / 160%'
            }
            value={liveBreakdown.breakthroughPts}
            accentClass="text-brand-amber"
          />
          <PtsRow
            label={t.today.goldenHourRow}
            detail={
              member.todaySubmittedHour !== undefined
                ? `${String(member.todaySubmittedHour).padStart(2, '0')}:00`
                : localTime.formattedTime
            }
            value={liveBreakdown.goldenHourPts}
            accentClass="text-brand-amber"
          />
          <PtsRow
            label={t.today.teamBonusRow}
            detail={`${teamPassedCount}/${teamTotalCount} (${Math.round(teamPassRate * 100)}%)`}
            value={liveBreakdown.teamBonusPts}
            accentClass="text-brand-magenta"
          />
          <PtsRow
            label={t.today.weeklyStreakRow}
            detail={`${member.weekPassDays}/7 ${t.progress.daysUnit}`}
            value={liveBreakdown.weeklyStreakPts}
            accentClass="text-brand-green"
          />
          <PtsRow
            label={t.today.badgeUnlockRow}
            detail={`${member.unlockedBadgeIds.length}/12`}
            value={liveBreakdown.badgeBonusPts}
            accentClass="text-brand-cyan"
          />
          <div className="py-3 flex items-center justify-between gap-4 text-sm">
            <div className="min-w-0">
              <div className="text-ink-body">{t.today.penaltyRow}</div>
              {liveBreakdown.isRookieGrace && (
                <div className="text-xs text-brand-green mt-0.5">
                  🌱 Tân binh (Miễn trừ điểm 3 ngày đầu · Ngày {rookieDayNum}/3)
                </div>
              )}
              {liveBreakdown.isFrozenToday && (
                <div className="text-xs text-brand-cyan mt-0.5">
                  ❄️ Chế độ Đóng Băng đang bật (Miễn trừ -5 PTS & bảo lưu Streak)
                </div>
              )}
              {member.shieldActiveToday && (
                <div className="text-xs text-brand-green flex items-center gap-1 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{t.today.shieldProtectedNote}</span>
                </div>
              )}
            </div>
            <span
              className={`font-mono font-semibold tabular-nums shrink-0 ${
                liveBreakdown.penaltyPts < 0 ? 'text-brand-magenta' : 'text-ink-faint'
              }`}
            >
              {liveBreakdown.penaltyPts < 0 ? `${liveBreakdown.penaltyPts} PTS` : '0 PTS'}
            </span>
          </div>
        </div>
      </section>

      {/* Full-Screen Evidence Lightbox Modal */}
      {isLightboxOpen && proofPreview && (
        <div
          className="fixed inset-0 z-[80] bg-black/95 backdrop-blur-md flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Xem toàn màn hình ảnh bằng chứng"
          onClick={() => setIsLightboxOpen(false)}
        >
          <div
            className="px-4 sm:px-6 py-3.5 bg-[#0F1115]/95 border-b border-[#262A34] flex items-center justify-between gap-3 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#F9E8C4] truncate">
                Ảnh bằng chứng bước chân (Evidence)
              </div>
              <div className="text-xs font-mono text-[#9AA3B5] truncate">
                {member.name} · {localTime.displayDateDM}
                {parsedSteps > 0 ? ` · ${parsedSteps.toLocaleString()} bước` : ''}
                {proofSizeKB !== undefined ? ` · ${proofSizeKB} KB` : ''}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsLightboxOpen(false);
                  fileInputRef.current?.click();
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] hover:border-[#F9D00E] text-xs font-medium text-[#F9E8C4] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#F9D00E]" />
                <span>Đổi ảnh khác</span>
              </button>
              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-[#F2F4F8] cursor-pointer"
                aria-label="Đóng xem ảnh"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-3 sm:p-6 flex items-center justify-center">
            <img
              src={proofPreview}
              alt="Full-screen step proof evidence"
              loading="lazy"
              decoding="async"
              onClick={(e) => e.stopPropagation()}
              className="w-auto max-w-full max-h-[84dvh] object-contain rounded-xl border border-[#262A34] shadow-2xl bg-[#0B0D10]"
            />
          </div>
        </div>
      )}
    </div>
  );
});

const PtsRow: React.FC<{
  label: string;
  detail: string;
  value: number;
  accentClass?: string;
  accentColor?: string;
}> = ({ label, detail, value, accentClass, accentColor }) => {
  return (
    <div className="py-3 flex items-center justify-between gap-4 text-sm">
      <div className="min-w-0">
        <div className="text-ink-body truncate">{label}</div>
        <div className="text-xs text-ink-muted font-mono tabular-nums">{detail}</div>
      </div>
      <span
        style={value > 0 && accentColor ? { color: accentColor } : undefined}
        className={`font-mono font-semibold tabular-nums shrink-0 ${
          value > 0 ? accentClass || '' : 'text-ink-faint'
        }`}
      >
        {value > 0 ? `+${value} PTS` : '0 PTS'}
      </span>
    </div>
  );
};
