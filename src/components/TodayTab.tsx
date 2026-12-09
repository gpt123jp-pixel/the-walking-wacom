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
  formatJoinedDateDDMMYYYY,
  getDaysSinceJoined,
  getMemberTotalPts,
  getTodayTargetSteps,
  isMemberFrozenOnDate,
  isRookieGracePeriod,
  LocalTimeInfo,
  TIER_CONFIGS,
} from '../utils/scoring';
import { buildAchievementCardCanvas, exportAchievementCardDataUrl } from '../utils/shareOneTap';
import { MidnightCountdown } from './MidnightCountdown';
import { MemberAvatar, ResilientImage } from './WacomLogo';

export interface StepSubmissionPayload {
  steps: number;
  proofImage?: string;
  proofSizeKB?: number;
  isDateVerified?: boolean;
  ocrDateStatus?: OcrDateStatus;
  ocrDateText?: string;
  isManualEdited?: boolean;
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
  onSubmitSteps: (payload: StepSubmissionPayload) => Promise<void>;
  onOpenTierModal: () => void;
  onOpenFreezeModal: () => void;
  onShare: (payload: SharePayload) => void;
}

export const TodayTab: React.FC<TodayTabProps> = ({
  t,
  member,
  weather,
  isoWeekLabel,
  localTime,
  teamPassedCount,
  teamTotalCount,
  teamFrozenCount,
  onSubmitSteps,
  onOpenTierModal,
  onOpenFreezeModal,
  onShare,
}) => {
  const [stepsInput, setStepsInput] = useState<string>(String(member.todaySteps || ''));
  const [proofPreview, setProofPreview] = useState<string | undefined>(member.todayProofImage);
  const [proofSizeKB, setProofSizeKB] = useState<number | undefined>(member.todayProofSizeKB);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isScanningOcr, setIsScanningOcr] = useState(false);
  const [ocrResult, setOcrResult] = useState<OcrVerificationResult | null>(() =>
    member.todayOcrDateStatus
      ? {
          steps: member.todaySteps || null,
          detectedDateText: member.todayOcrDateText || '',
          dateStatus: member.todayOcrDateStatus,
          confidence: 0.9,
          source: 'gemini',
        }
      : null
  );
  const [ocrDetectedSteps, setOcrDetectedSteps] = useState<number | null>(null);
  const [ocrFailedUnreadable, setOcrFailedUnreadable] = useState<boolean>(false);
  const [anomalyConfirmed, setAnomalyConfirmed] = useState<boolean>(false);
  const [pendingAiImageInfo, setPendingAiImageInfo] = useState<{
    sizeKB: number;
    width: number;
  } | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingRawFileRef = useRef<File | null>(null);
  const pendingAiDataUrlRef = useRef<string | null>(null);

  useEffect(() => {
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
  ]);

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

  // Preview breakdown for what the user is typing right now
  const draftPassed = parsedSteps >= todayTarget;
  const projectedTeamPassRate =
    teamTotalCount > 0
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
    localTime.hour,
    0,
    localTime.dateKey
  );

  const isGoldenHourNow = localTime.hour < GOLDEN_HOUR_CUTOFF;
  const tierInfo = t.tiers[member.currentTier];
  const tierCfg = TIER_CONFIGS[member.currentTier];
  const joinedFormatted = formatJoinedDateDDMMYYYY(member.joinedAtDate);
  const inRookieGrace = isRookieGracePeriod(member.joinedAtDate, localTime.dateKey);
  const rookieDayNum = getDaysSinceJoined(member.joinedAtDate, localTime.dateKey);

  // Mathematical post-filter: flag abnormally high counts (> 35,000 steps/day OR > 400% daily target)
  // to prevent watch clock/date concatenation mistakes (like 49,149 steps) from being logged accidentally.
  const detectedPctOfTarget =
    ocrDetectedSteps !== null && todayTarget > 0
      ? Math.round((ocrDetectedSteps / todayTarget) * 100)
      : 0;
  const isAnomalousStepCount = Boolean(
    ocrDetectedSteps !== null &&
      (ocrDetectedSteps > ANOMALY_STEPS_THRESHOLD || detectedPctOfTarget > ANOMALY_PCT_THRESHOLD)
  );

  const canSubmitEvidence = Boolean(
    proofPreview &&
      ocrDetectedSteps !== null &&
      ocrDetectedSteps > 0 &&
      !ocrResult?.aiUnavailable &&
      (!isAnomalousStepCount || anomalyConfirmed) &&
      !isCompressing &&
      !isScanningOcr
  );

  const runAiVisionScan = async (aiImageDataUrl: string) => {
    setIsScanningOcr(true);
    setOcrResult(null);
    setOcrDetectedSteps(null);
    setOcrFailedUnreadable(false);
    setAnomalyConfirmed(false);
    setStepsInput('');
    try {
      const verification = await verifyStepScreenshot({
        imageDataUrl: aiImageDataUrl,
        todayDate: localTime.dateKey,
        timezone: weather.timezone,
      });
      setOcrResult(verification);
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
        setOcrFailedUnreadable(true);
      }
    } catch {
      setOcrDetectedSteps(null);
      setStepsInput('');
      setOcrFailedUnreadable(true);
    } finally {
      setIsScanningOcr(false);
    }
  };

  // STEP 1: Resize via <canvas> to 1280px JPEG 0.82 (~180KB-350KB) for crisp AI Vision OCR under Vercel 4.5MB limit
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
      });
      setIsCompressing(false);

      await runAiVisionScan(preparedForAi.dataUrl);
    } catch {
      setOcrDetectedSteps(null);
      setStepsInput('');
      setOcrFailedUnreadable(true);
      setIsCompressing(false);
      setIsScanningOcr(false);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRetryAiScan = async () => {
    if (!pendingAiDataUrlRef.current || isScanningOcr || isCompressing) return;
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
      await onSubmitSteps({
        steps: ocrDetectedSteps,
        proofImage: finalProofImage,
        proofSizeKB: finalProofSizeKB,
        isDateVerified,
        ocrDateStatus: ocrResult?.dateStatus,
        ocrDateText: ocrResult?.detectedDateText,
        isManualEdited: false,
      });
      setJustSubmitted(true);
      window.setTimeout(() => setJustSubmitted(false), 2400);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportPng = () => {
    const totalCareerPts = getMemberTotalPts(member, weather, teamPassRate, localTime.dateKey);
    const dataUrl = exportAchievementCardDataUrl({
      member,
      weather,
      breakdown: liveBreakdown,
      isoWeekLabel,
      tierName: tierInfo.name,
      dateKey: localTime.dateKey,
      totalCareerPts,
    });
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `TheWalkingWacom_${member.name.replace(/\s+/g, '_')}_${isoWeekLabel}_${localTime.dateKey}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleShareToday = () => {
    const totalCareerPts = getMemberTotalPts(member, weather, teamPassRate, localTime.dateKey);
    const cardCanvas = buildAchievementCardCanvas({
      member,
      weather,
      breakdown: liveBreakdown,
      isoWeekLabel,
      tierName: tierInfo.name,
      dateKey: localTime.dateKey,
      totalCareerPts,
    });
    const cardPng = cardCanvas.toDataURL('image/png');
    onShare({
      title: `${isoWeekLabel} (${localTime.dateKey}) · TP. Bắc Ninh`,
      highlight: `${member.name}: ${member.todaySteps.toLocaleString()} / ${todayTarget.toLocaleString()} ${t.weather.stepsUnit} (${liveBreakdown.percent}%)`,
      summary: `${liveBreakdown.passed ? 'PASS' : t.today.inProgressStatus} · +${liveBreakdown.totalTodayPts} PTS (${tierInfo.name}) · "${t.slogan}"`,
      imageDataUrl: cardPng,
      canvas: cardCanvas,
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
      {/* Top 2-column desktop / single-column mobile hero */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Focal Anchor Card: GPS Weather & Today's Target + Live Progress */}
        <section className="lg:col-span-7 bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            {/* Member & Slogan Quiet Metadata Row */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#262A34]">
              <div className="flex items-start gap-3 min-w-0">
                <MemberAvatar member={member} size={42} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-[#F2F4F8] truncate">
                      {member.name}
                    </h2>
                    <span className="text-xs text-[#9AA3B5] font-mono tabular-nums shrink-0">
                      {isoWeekLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#9AA3B5]">
                    <button
                      type="button"
                      onClick={onOpenTierModal}
                      style={{ color: tierCfg.accentColor }}
                      className="font-medium hover:underline cursor-pointer"
                    >
                      {tierInfo.name} ({tierInfo.range})
                    </button>
                    <span aria-hidden="true">·</span>
                    <span className="italic text-[#F9E8C4]/85">{t.slogan}</span>
                    {joinedFormatted && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#9AA3B5]">
                          Gia nhập: {joinedFormatted}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Friendly Rookie Grace & Freeze Mode Status Labels */}
                  {inRookieGrace && (
                    <div className="mt-1 text-xs font-medium text-[#8FC341]">
                      🌱 Tân binh (Miễn trừ điểm 3 ngày đầu · Ngày {rookieDayNum}/3)
                    </div>
                  )}
                  {isFrozenToday && (
                    <div className="mt-1 text-xs font-semibold text-[#00ADE3] flex items-center gap-1.5">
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
                      ? 'bg-[#00ADE3]/15 border-[#00ADE3] text-[#00ADE3]'
                      : 'bg-[#0F1115] hover:bg-[#1D212B] border-[#262A34] text-[#D5DCE8]'
                  }`}
                  title="Xin đóng băng thành tích / Nghỉ phép"
                >
                  <Snowflake className="w-3.5 h-3.5 text-[#00ADE3] shrink-0" />
                  <span>Đóng băng</span>
                </button>
              </div>
            </div>

            {/* Clean, Transparent Today's Target Hero (Decoupled from Weather) */}
            <div className="py-5 border-b border-[#262A34]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9AA3B5] mb-2">
                <div className="flex items-center gap-1.5 font-medium text-[#F9E8C4]">
                  <Target className="w-4 h-4 text-[#00ADE3] shrink-0" />
                  <span>{t.weather.todayTarget}</span>
                </div>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1 text-[#D5DCE8]">
                    <MapPin className="w-3.5 h-3.5 text-[#00ADE3]" />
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

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-[#0F1115] border border-[#262A34] rounded-2xl p-4 sm:p-5">
                <div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-4xl sm:text-5xl font-bold font-mono tabular-nums text-[#F9E8C4] tracking-tight">
                      {todayTarget.toLocaleString()}
                    </span>
                    <span className="text-sm font-medium text-[#9AA3B5]">{t.weather.stepsUnit}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-[#9AA3B5]">
                    <span>
                      Base <strong className="text-[#F2F4F8]">{member.week1Capacity.toLocaleString()}</strong>
                    </span>
                    <span>×</span>
                    <span style={{ color: tierCfg.accentColor }} className="font-semibold">
                      (1 + {growthPctDisplay}%)
                    </span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={onOpenTierModal}
                      className="text-[#00ADE3] hover:underline cursor-pointer"
                    >
                      {tierInfo.name}
                    </button>
                  </div>
                </div>

                <div className="text-left sm:text-right text-xs text-[#9AA3B5] space-y-1 shrink-0">
                  <div className="font-mono text-[#8FC341] font-semibold">
                    {tierInfo.bonusLabel}
                  </div>
                  <div>Mục tiêu cố định minh bạch theo Hệ tuần</div>
                </div>
              </div>
            </div>

            {/* Progress Bar & Numeric Readout */}
            <div className="pt-5">
              <div className="flex items-end justify-between gap-3 mb-2.5">
                <div>
                  <div className="text-xs text-[#9AA3B5] mb-0.5">{t.today.yourProgress}</div>
                  <div className="flex items-baseline gap-2.5">
                    <span
                      className={`text-3xl sm:text-4xl font-bold font-mono tabular-nums ${
                        liveBreakdown.passed ? 'text-[#8FC341]' : 'text-[#F2F4F8]'
                      }`}
                    >
                      {member.todaySteps.toLocaleString()}
                    </span>
                    <span className="text-sm font-mono tabular-nums text-[#9AA3B5]">
                      / {todayTarget.toLocaleString()} ({liveBreakdown.percent}%)
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-xs font-semibold flex items-center justify-end gap-1.5 ${
                      liveBreakdown.passed
                        ? 'text-[#8FC341]'
                        : isFrozenToday
                        ? 'text-[#00ADE3]'
                        : 'text-[#00ADE3]'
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
                  <div className="text-xs text-[#9AA3B5] font-mono tabular-nums mt-0.5">
                    {liveBreakdown.passed
                      ? `${t.today.exceededBy} +${stepsExceeded.toLocaleString()}`
                      : `${t.today.remainingSteps} ${stepsRemaining.toLocaleString()}`}
                  </div>
                </div>
              </div>

              <div className="h-3.5 w-full bg-[#0F1115] rounded-full overflow-hidden border border-[#262A34]">
                <div
                  style={{
                    width: `${progressVisualPct}%`,
                    backgroundColor: liveBreakdown.passed ? '#8FC341' : '#00ADE3',
                  }}
                  className="h-full rounded-full transition-all duration-300"
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9AA3B5]">
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span>{t.today.teamProgressShort}:</span>
                  <span
                    className={
                      teamPassRate >= TEAM_BONUS_THRESHOLD
                        ? 'text-[#8FC341] font-semibold'
                        : 'text-[#F2F4F8] font-semibold'
                    }
                  >
                    {teamPassedCount}/{teamTotalCount} ({Math.round(teamPassRate * 100)}%)
                  </span>
                  {teamFrozenCount > 0 && (
                    <span className="text-[#00ADE3]">· ❄️ {teamFrozenCount} nghỉ phép</span>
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
          <div className="mt-6 pt-4 border-t border-[#262A34] flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handleExportPng}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#00ADE3] hover:bg-[#19BCEF] active:scale-[0.99] text-[#0F1115] font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{t.today.exportPngBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleShareToday}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-[#F2F4F8] font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-4 h-4 text-[#F9E8C4] shrink-0" />
              <span>{t.today.shareResultBtn}</span>
            </button>
          </div>
        </section>

        {/* Step Submission & AI Vision OCR Proof Upload Card */}
        <section className="lg:col-span-5 bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <form onSubmit={handleSubmit} className="space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#F2F4F8]">{t.today.submitHeading}</h3>
                <span className="text-xs font-mono tabular-nums text-[#9AA3B5]">
                  {localTime.displayDateDM} · {localTime.formattedTime}
                </span>
              </div>

              {/* Golden Hour vs Late Window Notice */}
              <div
                className={`flex items-start gap-2.5 text-xs leading-relaxed py-2.5 px-3 rounded-xl border ${
                  isGoldenHourNow
                    ? 'bg-[#F9D00E]/8 border-[#F9D00E]/25 text-[#F9E8C4]'
                    : 'bg-[#0F1115] border-[#262A34] text-[#9AA3B5]'
                }`}
              >
                <Clock
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    isGoldenHourNow ? 'text-[#F9D00E]' : 'text-[#9AA3B5]'
                  }`}
                />
                <span>{isGoldenHourNow ? t.today.goldenHourActive : t.today.lateWindowActive}</span>
              </div>

              {/* Two-step AI Vision OCR Proof Photo Upload (HD for AI -> 600px JPEG on Firestore save) */}
              <div>
                <div className="flex items-center justify-between text-xs text-[#9AA3B5] mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#00ADE3]" />
                    <span>{t.today.proofPhotoLabel} (Gemini AI Vision)</span>
                  </span>
                  {pendingAiImageInfo ? (
                    <span className="font-mono tabular-nums text-[#00ADE3]">
                      {pendingAiImageInfo.width}px HD · {pendingAiImageInfo.sizeKB} KB → Nén 600px khi lưu
                    </span>
                  ) : proofSizeKB !== undefined ? (
                    <span className="font-mono tabular-nums text-[#8FC341]">
                      600px · {proofSizeKB} KB
                    </span>
                  ) : null}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {proofPreview ? (
                  <div className="space-y-2.5">
                    {/* Dedicated Full-View Evidence Frame: Top toolbar separated from clickable full-height image */}
                    <div className="rounded-xl overflow-hidden border border-[#262A34] bg-[#0B0D10]">
                      <div className="px-3 py-2 bg-[#12151B] border-b border-[#262A34] flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#9AA3B5] font-mono tabular-nums truncate">
                          {pendingAiImageInfo
                            ? `Ảnh AI sắc nét (${pendingAiImageInfo.width}px · ${pendingAiImageInfo.sizeKB} KB)`
                            : `${t.today.compressedInfo} · ${proofSizeKB ?? 55} KB`}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setIsLightboxOpen(true)}
                            className="min-h-[40px] px-2.5 rounded-lg bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] hover:border-[#00ADE3] text-xs font-medium text-[#D5DCE8] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <ZoomIn className="w-3.5 h-3.5 text-[#00ADE3] shrink-0" />
                            <span>Phóng to</span>
                          </button>
                          <button
                            type="button"
                            disabled={isCompressing || isScanningOcr}
                            onClick={() => fileInputRef.current?.click()}
                            className="min-h-[40px] px-2.5 rounded-lg bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] hover:border-[#F9D00E] disabled:opacity-50 text-xs font-medium text-[#F9E8C4] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-[#F9D00E] shrink-0" />
                            <span>Đổi ảnh khác</span>
                          </button>
                        </div>
                      </div>

                      {/* Tap directly on image to open Full-screen Lightbox — 100% uncropped vertical screenshot */}
                      <button
                        type="button"
                        onClick={() => setIsLightboxOpen(true)}
                        className="w-full bg-[#0B0D10] p-2 sm:p-3 flex items-center justify-center cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ADE3]"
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
                      <div className="p-2.5 rounded-xl bg-[#00ADE3]/10 border border-[#00ADE3]/35 text-xs text-[#00ADE3] flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Đang gửi ảnh 1280px cho Gemini AI Vision kiểm chứng số bước & ngày...</span>
                      </div>
                    ) : ocrResult?.aiUnavailable ? (
                      <div className="p-3 rounded-xl bg-[#F9D00E]/12 border border-[#F9D00E]/45 text-xs text-[#F9E8C4] space-y-2.5">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-[#F9D00E] shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div className="font-semibold text-[#F2F4F8]">
                              {ocrResult.errorMessage || '⚠️ Mất kết nối AI, vui lòng thử lại sau vài giây'}
                            </div>
                            <p className="text-[#D5DCE8] leading-relaxed">
                              Đã tự động thử lại nhưng máy chủ AI chưa phản hồi. Với ảnh mặt đồng hồ thể thao, hệ thống không đoán ngoại tuyến để tránh ghép nhầm giờ/ngày.
                            </p>
                          </div>
                        </div>
                        {pendingAiDataUrlRef.current && (
                          <button
                            type="button"
                            onClick={handleRetryAiScan}
                            className="min-h-[40px] px-3.5 rounded-lg bg-[#F9D00E] hover:bg-[#FFE047] text-[#0F1115] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Thử quét AI lại</span>
                          </button>
                        )}
                      </div>
                    ) : ocrFailedUnreadable || (ocrResult && (!ocrResult.steps || ocrResult.steps <= 0)) ? (
                      <div className="p-3 rounded-xl bg-[#E10E75]/12 border border-[#E10E75]/45 text-xs text-[#F9E8C4] flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-[#E10E75] shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="font-semibold text-[#F2F4F8]">
                            AI chưa đọc được số bước trên ảnh này
                          </div>
                          <p className="text-[#D5DCE8] leading-relaxed">
                            Vui lòng bấm <strong>Đổi ảnh khác</strong> và chụp lại màn hình bước chân rõ nét hơn (hiển thị rõ tổng số bước và ngày). Chỉ Admin Alex mới có quyền điều chỉnh nếu có sự cố kỹ thuật.
                          </p>
                        </div>
                      </div>
                    ) : ocrResult ? (
                      <div className="space-y-2">
                        {ocrResult.dateStatus === 'MATCH' ? (
                          <div className="p-2.5 rounded-xl bg-[#8FC341]/12 border border-[#8FC341]/40 text-xs text-[#8FC341] flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              ✅ {ocrResult.source === 'tesseract' ? 'Bộ đọc App cục bộ' : 'AI Xác Thực'}: Đúng ngày hôm nay ({localTime.displayDateDM})
                              {ocrResult.steps
                                ? ` · Đọc được ${ocrResult.steps.toLocaleString()} bước`
                                : ''}
                              {ocrResult.deviceType === 'watch_photo' ? ' (Mặt đồng hồ)' : ''}
                            </span>
                          </div>
                        ) : ocrResult.dateStatus === 'MISMATCH' ? (
                          <div className="p-2.5 rounded-xl bg-[#E10E75]/12 border border-[#E10E75]/45 text-xs text-[#F9E8C4] flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-[#E10E75] shrink-0 mt-0.5" />
                            <span>
                              ⚠️ Cảnh báo: Ảnh ghi ngày{' '}
                              <strong className="text-[#E10E75]">
                                {ocrResult.detectedDateText || 'khác'}
                              </strong>{' '}
                              (khác hôm nay {localTime.displayDateDM}) — sẽ gắn cờ chưa xác thực ngày
                              trên Bảng Tin.
                            </span>
                          </div>
                        ) : (
                          <div className="p-2.5 rounded-xl bg-[#0F1115] border border-[#262A34] text-xs text-[#9AA3B5] flex items-start gap-2">
                            <Info className="w-4 h-4 text-[#F9D00E] shrink-0 mt-0.5" />
                            <span>
                              ℹ️ Không rõ ngày trên ảnh (Vui lòng chụp rõ ngày trên màn hình bước chân)
                              {ocrResult.steps
                                ? ` · Đọc được ${ocrResult.steps.toLocaleString()} bước`
                                : ''}
                            </span>
                          </div>
                        )}
                        {ocrResult.fallbackNotice && (
                          <div className="px-2.5 py-2 rounded-lg bg-[#F9D00E]/10 border border-[#F9D00E]/30 text-[11px] text-[#F9E8C4] flex items-center justify-between gap-2">
                            <span>⚡ {ocrResult.fallbackNotice}</span>
                            {pendingAiDataUrlRef.current && (
                              <button
                                type="button"
                                onClick={handleRetryAiScan}
                                className="shrink-0 underline text-[#F9D00E] hover:text-[#FFE047] font-semibold cursor-pointer"
                              >
                                Quét lại AI
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ) : null}

                    {/* Mathematical Post-Filter Anomaly Warning (> 35,000 steps OR > 400% daily target) */}
                    {isAnomalousStepCount && ocrDetectedSteps !== null && !isScanningOcr && (
                      <div className="p-3.5 rounded-xl bg-[#E10E75]/15 border border-[#E10E75]/60 text-xs text-[#F9E8C4] space-y-2.5">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-[#E10E75] shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div className="font-bold text-[#F2F4F8]">
                              ⚠️ Cảnh báo số bước bất thường:{' '}
                              <span className="font-mono text-[#F9D00E]">
                                {ocrDetectedSteps.toLocaleString()} bước
                              </span>{' '}
                              ({detectedPctOfTarget}% mục tiêu ngày)
                            </div>
                            <p className="text-[#D5DCE8] leading-relaxed">
                              Số bước vượt ngưỡng kiểm tra an toàn (<strong>&gt; 35.000 bước/ngày</strong> hoặc <strong>&gt; 400% mục tiêu</strong>), có thể do AI đọc nhầm hoặc ghép chuỗi giờ/ngày trên mặt đồng hồ. Vui lòng kiểm tra kỹ ảnh trước khi nộp!
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="min-h-[40px] px-3 rounded-lg bg-[#0F1115] hover:bg-[#1D212B] border border-[#F9D00E]/60 text-xs font-semibold text-[#F9E8C4] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-[#F9D00E]" />
                            <span>Chụp / Đổi ảnh rõ hơn</span>
                          </button>

                          <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[11px] text-[#F2F4F8] bg-[#0F1115]/80 px-3 py-2 rounded-lg border border-[#262A34]">
                            <input
                              type="checkbox"
                              checked={anomalyConfirmed}
                              onChange={(e) => setAnomalyConfirmed(e.target.checked)}
                              className="accent-[#E10E75] w-4 h-4 cursor-pointer"
                            />
                            <span>
                              Tôi xác nhận thực tế là{' '}
                              <strong className="font-mono text-[#F9D00E]">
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
                    className="w-full min-h-[108px] px-4 py-4 rounded-xl border border-dashed border-[#00ADE3]/45 hover:border-[#00ADE3] bg-[#0B0D10] flex flex-col items-center justify-center gap-2 text-xs text-[#D5DCE8] hover:text-white transition-colors cursor-pointer"
                  >
                    <Camera className="w-6 h-6 text-[#00ADE3]" />
                    <span className="font-medium text-center">
                      {isCompressing
                        ? 'Đang tối ưu ảnh 1280px sắc nét cho AI...'
                        : 'Tải ảnh màn hình bước chân hoặc mặt đồng hồ (1280px HD cho AI)'}
                    </span>
                    <span className="text-[11px] text-[#9AA3B5]">
                      Hỗ trợ Garmin, Mi Band, Apple Watch, Garmin Connect, Apple Health, Samsung Health...
                    </span>
                  </button>
                )}
              </div>

              {/* Locked Read-Only Step Count Field (100% Evidence-Only Anti-Cheat) */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                  <label htmlFor="steps-input" className="text-xs font-medium text-[#9AA3B5]">
                    {t.today.stepsInputLabel}
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#F9D00E]">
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
                    value={
                      parsedSteps > 0
                        ? parsedSteps.toLocaleString('en-US')
                        : ''
                    }
                    onChange={() => {}}
                    placeholder="Chờ AI đọc từ ảnh Evidence..."
                    aria-readonly="true"
                    className="w-full min-h-[50px] pl-4 pr-11 rounded-xl bg-[#0B0D10] border border-[#262A34] text-2xl font-bold font-mono tabular-nums text-[#F2F4F8] placeholder:text-sm placeholder:font-sans placeholder:font-normal placeholder:text-[#6B7280] cursor-not-allowed select-none opacity-95"
                  />
                  <Lock
                    className="w-4 h-4 text-[#6B7280] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>

                <p className="mt-1.5 text-[11px] text-[#9AA3B5] leading-relaxed">
                  {canSubmitEvidence
                    ? `AI OCR đã trích xuất ${ocrDetectedSteps?.toLocaleString()} bước từ ảnh bằng chứng — sẵn sàng nộp lên Cloud.`
                    : member.todaySteps > 0 && proofPreview && !ocrFailedUnreadable
                    ? `Đã ghi nhận ${member.todaySteps.toLocaleString()} bước hôm nay. Bấm "Đổi ảnh khác" ở góc trên để cập nhật thêm bước mới.`
                    : 'Không cho phép nhập tay thủ công để đảm bảo công bằng 100%. Nếu có sự cố kỹ thuật, liên hệ Admin Alex trong Admin Panel.'}
                </p>
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#9AA3B5] font-mono tabular-nums">
                <span>Preview: {draftBreakdown.percent}%</span>
                <span
                  className={draftBreakdown.totalTodayPts > 0 ? 'text-[#8FC341] font-semibold' : ''}
                >
                  {draftBreakdown.totalTodayPts >= 0 ? '+' : ''}
                  {draftBreakdown.totalTodayPts} PTS
                </span>
              </div>
              <button
                type="submit"
                disabled={isSubmitting || !canSubmitEvidence}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#8FC341] hover:bg-[#9FD351] disabled:bg-[#262A34] disabled:text-[#6B7280] disabled:opacity-80 disabled:cursor-not-allowed active:scale-[0.99] text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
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
                    ? 'Đang tối ưu ảnh 1280px...'
                    : isScanningOcr
                    ? 'Gemini AI đang đọc số bước...'
                    : justSubmitted
                    ? t.today.passedStatus
                    : isAnomalousStepCount && !anomalyConfirmed
                    ? 'Cần xác nhận số bước bất thường phía trên'
                    : !canSubmitEvidence
                    ? member.todaySteps > 0
                      ? 'Tải ảnh Evidence mới để cập nhật bước'
                      : 'Tải ảnh Evidence để mở khóa nộp bước'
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
      <section className="bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#262A34]">
          <h3 className="text-base font-semibold text-[#F2F4F8]">{t.today.ptsBreakdownTitle}</h3>
          <span className="text-sm font-bold font-mono tabular-nums text-[#F9D00E]">
            {liveBreakdown.totalTodayPts >= 0 ? '+' : ''}
            {liveBreakdown.totalTodayPts} PTS
          </span>
        </div>

        <div className="divide-y divide-[#262A34]">
          <PtsRow
            label={t.today.basePassRow}
            detail={
              liveBreakdown.passed
                ? `${liveBreakdown.percent}% ≥ 100%`
                : `${liveBreakdown.percent}% / 100%`
            }
            value={liveBreakdown.basePassPts}
            accent="#8FC341"
          />
          <PtsRow
            label={`${t.today.tierBonusRow} · ${tierInfo.name}`}
            detail={tierInfo.bonusLabel}
            value={liveBreakdown.tierBonusPts}
            accent={tierCfg.accentColor}
          />
          <PtsRow
            label={t.today.breakthroughRow}
            detail={
              liveBreakdown.percent >= 120
                ? `+${liveBreakdown.percent - 100}%`
                : '120% / 140% / 160%'
            }
            value={liveBreakdown.breakthroughPts}
            accent="#F9D00E"
          />
          <PtsRow
            label={t.today.goldenHourRow}
            detail={
              member.todaySubmittedHour !== undefined
                ? `${String(member.todaySubmittedHour).padStart(2, '0')}:00`
                : localTime.formattedTime
            }
            value={liveBreakdown.goldenHourPts}
            accent="#F9D00E"
          />
          <PtsRow
            label={t.today.teamBonusRow}
            detail={`${teamPassedCount}/${teamTotalCount} (${Math.round(teamPassRate * 100)}%)`}
            value={liveBreakdown.teamBonusPts}
            accent="#E10E75"
          />
          <PtsRow
            label={t.today.weeklyStreakRow}
            detail={`${member.weekPassDays}/7 ${t.progress.daysUnit}`}
            value={liveBreakdown.weeklyStreakPts}
            accent="#8FC341"
          />
          <PtsRow
            label={t.today.badgeUnlockRow}
            detail={`${member.unlockedBadgeIds.length}/12`}
            value={liveBreakdown.badgeBonusPts}
            accent="#00ADE3"
          />
          <div className="py-3 flex items-center justify-between gap-4 text-sm">
            <div className="min-w-0">
              <div className="text-[#D5DCE8]">{t.today.penaltyRow}</div>
              {liveBreakdown.isRookieGrace && (
                <div className="text-xs text-[#8FC341] mt-0.5">
                  🌱 Tân binh (Miễn trừ điểm 3 ngày đầu · Ngày {rookieDayNum}/3)
                </div>
              )}
              {liveBreakdown.isFrozenToday && (
                <div className="text-xs text-[#00ADE3] mt-0.5">
                  ❄️ Chế độ Đóng Băng đang bật (Miễn trừ -5 PTS & bảo lưu Streak)
                </div>
              )}
              {member.shieldActiveToday && (
                <div className="text-xs text-[#8FC341] flex items-center gap-1 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{t.today.shieldProtectedNote}</span>
                </div>
              )}
            </div>
            <span
              className={`font-mono font-semibold tabular-nums shrink-0 ${
                liveBreakdown.penaltyPts < 0 ? 'text-[#E10E75]' : 'text-[#6B7280]'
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
            className="px-4 sm:px-6 py-3.5 bg-[#0F1115]/90 border-b border-[#262A34] flex items-center justify-between gap-3 shrink-0"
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
              onClick={(e) => e.stopPropagation()}
              className="w-auto max-w-full max-h-[84dvh] object-contain rounded-xl border border-[#262A34] shadow-2xl bg-[#0B0D10]"
            />
          </div>
        </div>
      )}
    </div>
  );
};

const PtsRow: React.FC<{
  label: string;
  detail: string;
  value: number;
  accent: string;
}> = ({ label, detail, value, accent }) => {
  return (
    <div className="py-3 flex items-center justify-between gap-4 text-sm">
      <div className="min-w-0">
        <div className="text-[#D5DCE8] truncate">{label}</div>
        <div className="text-xs text-[#9AA3B5] font-mono tabular-nums">{detail}</div>
      </div>
      <span
        style={{ color: value > 0 ? accent : '#6B7280' }}
        className="font-mono font-semibold tabular-nums shrink-0"
      >
        {value > 0 ? `+${value} PTS` : '0 PTS'}
      </span>
    </div>
  );
};
