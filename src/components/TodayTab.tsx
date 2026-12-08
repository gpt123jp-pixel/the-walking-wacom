import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  CloudRain,
  Download,
  Flame,
  MapPin,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Member, ScoreBreakdown, SharePayload, WeatherData } from '../types/wacom';
import {
  calculateMemberTodayBreakdown,
  compressImageFile,
  formatJoinedDateDDMMYYYY,
  generateAchievementCardPNG,
  getDaysSinceJoined,
  getMemberTotalPts,
  getMemberWeeklyBaseTarget,
  getTodayTargetSteps,
  isRookieGracePeriod,
  TIER_CONFIGS,
} from '../utils/scoring';
import { MemberAvatar, ResilientImage } from './WacomLogo';

interface TodayTabProps {
  t: Translations;
  member: Member;
  weather: WeatherData;
  isoWeekLabel: string;
  localTime: {
    dateKey: string;
    hour: number;
    formattedTime: string;
    countdownToMidnight: string;
  };
  teamPassedCount: number;
  teamTotalCount: number;
  isRefreshingWeather: boolean;
  onRefreshWeather: () => void;
  onSubmitSteps: (steps: number, proofImage?: string, proofSizeKB?: number) => void;
  onOpenTierModal: () => void;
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
  isRefreshingWeather,
  onRefreshWeather,
  onSubmitSteps,
  onOpenTierModal,
  onShare,
}) => {
  const [stepsInput, setStepsInput] = useState<string>(String(member.todaySteps || ''));
  const [proofPreview, setProofPreview] = useState<string | undefined>(member.todayProofImage);
  const [proofSizeKB, setProofSizeKB] = useState<number | undefined>(member.todayProofSizeKB);
  const [isCompressing, setIsCompressing] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setStepsInput(String(member.todaySteps || ''));
    setProofPreview(member.todayProofImage);
    setProofSizeKB(member.todayProofSizeKB);
  }, [member.id, member.todaySteps, member.todayProofImage, member.todayProofSizeKB]);

  const weeklyBaseTarget = getMemberWeeklyBaseTarget(member);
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

  // Preview breakdown for what the user is typing right now
  const draftPassed = parsedSteps >= todayTarget;
  const projectedTeamPassRate =
    teamTotalCount > 0
      ? (teamPassedCount + (draftPassed && !liveBreakdown.passed ? 1 : !draftPassed && liveBreakdown.passed ? -1 : 0)) /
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

  const isGoldenHourNow = localTime.hour < 20;
  const tierInfo = t.tiers[member.currentTier];
  const tierCfg = TIER_CONFIGS[member.currentTier];
  const joinedFormatted = formatJoinedDateDDMMYYYY(member.joinedAtDate);
  const inRookieGrace = isRookieGracePeriod(member.joinedAtDate, localTime.dateKey);
  const rookieDayNum = getDaysSinceJoined(member.joinedAtDate, localTime.dateKey);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCompressing(true);
    try {
      const compressed = await compressImageFile(file, 640, 78);
      setProofPreview(compressed.dataUrl);
      setProofSizeKB(compressed.sizeKB);
    } catch {
      // ignore invalid file
    } finally {
      setIsCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmitSteps(parsedSteps, proofPreview, proofSizeKB);
    setJustSubmitted(true);
    window.setTimeout(() => setJustSubmitted(false), 2400);
  };

  const handleQuickAdd = (delta: number) => {
    const next = Math.max(0, parsedSteps + delta);
    setStepsInput(String(next));
  };

  const handleExportPng = () => {
    const totalCareerPts = getMemberTotalPts(member, weather, teamPassRate);
    const dataUrl = generateAchievementCardPNG({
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
    const totalCareerPts = getMemberTotalPts(member, weather, teamPassRate);
    const cardPng = generateAchievementCardPNG({
      member,
      weather,
      breakdown: liveBreakdown,
      isoWeekLabel,
      tierName: tierInfo.name,
      dateKey: localTime.dateKey,
      totalCareerPts,
    });
    onShare({
      title: `The Walking Wacom · ${isoWeekLabel} (${localTime.dateKey})`,
      highlight: `${member.name}: ${member.todaySteps.toLocaleString()} / ${todayTarget.toLocaleString()} ${t.weather.stepsUnit} (${liveBreakdown.percent}%)`,
      summary: `${liveBreakdown.passed ? 'PASS' : t.today.inProgressStatus} · +${liveBreakdown.totalTodayPts} PTS (${tierInfo.name}) · ${weather.locationName} ${weather.temperature.toFixed(1)}°C · "${t.slogan}"`,
      imageDataUrl: cardPng,
    });
  };

  const progressVisualPct = Math.min(100, Math.round((member.todaySteps / Math.max(1, todayTarget)) * 100));
  const stepsRemaining = Math.max(0, todayTarget - member.todaySteps);
  const stepsExceeded = Math.max(0, member.todaySteps - todayTarget);

  const weatherLabel = weather.isRain
    ? t.weather.rainCondition
    : weather.isExtremeHeat
    ? t.weather.heatCondition
    : t.weather.niceCondition;

  return (
    <div className="space-y-6">
      {/* Top 2-column desktop / single-column mobile hero */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Focal Anchor Card: GPS Weather & Today's Target + Live Progress */}
        <section className="lg:col-span-7 bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            {/* Member & Slogan Quiet Metadata Row (Zero pills!) */}
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#262A34]">
              <div className="flex items-center gap-3 min-w-0">
                <MemberAvatar member={member} size={42} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-[#F2F4F8] truncate">{member.name}</h2>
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
                  {inRookieGrace && (
                    <div className="mt-1 text-xs font-medium text-[#8FC341]">
                      🌱 Tân binh (Miễn trừ điểm 3 ngày đầu · Ngày {rookieDayNum}/3)
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onRefreshWeather}
                disabled={isRefreshingWeather}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9AA3B5] hover:text-[#00ADE3] hover:bg-[#0F1115] transition-colors cursor-pointer shrink-0"
                title={t.weather.refreshGps}
                aria-label={t.weather.refreshGps}
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshingWeather ? 'animate-spin text-[#00ADE3]' : ''}`} />
              </button>
            </div>

            {/* GPS Weather + Target Telemetry */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 py-5 border-b border-[#262A34]">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-[#9AA3B5]">
                  <MapPin className="w-3.5 h-3.5 text-[#00ADE3] shrink-0" />
                  <span className="truncate">{weather.locationName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{localTime.formattedTime}</span>
                </div>
                <div className="flex items-baseline gap-3">
                  <div className="flex items-center gap-2">
                    {weather.isRain ? (
                      <CloudRain className="w-6 h-6 text-[#00ADE3]" />
                    ) : weather.isExtremeHeat ? (
                      <Flame className="w-6 h-6 text-[#E10E75]" />
                    ) : (
                      <Sun className="w-6 h-6 text-[#F9D00E]" />
                    )}
                    <span className="text-3xl font-bold font-mono tabular-nums text-[#F2F4F8]">
                      {weather.temperature.toFixed(1)}°C
                    </span>
                  </div>
                  <span className="text-sm font-medium text-[#D5DCE8]">{weatherLabel}</span>
                </div>
                <p
                  className={`text-xs leading-relaxed ${
                    weather.isAdverse ? 'text-[#00ADE3]' : 'text-[#8FC341]'
                  }`}
                >
                  {weather.isAdverse ? t.weather.adverseNote : t.weather.niceNote}
                </p>
              </div>

              <div className="sm:border-l sm:border-[#262A34] sm:pl-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-xs text-[#9AA3B5]">
                    <span>{t.weather.todayTarget}</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        weather.isAdverse ? 'text-[#00ADE3]' : 'text-[#8FC341]'
                      }`}
                    >
                      {weather.modifierPct > 0 ? `+${weather.modifierPct}%` : `${weather.modifierPct}%`}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-[#F9E8C4]">
                      {todayTarget.toLocaleString()}
                    </span>
                    <span className="text-xs text-[#9AA3B5]">{t.weather.stepsUnit}</span>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-2 text-xs text-[#9AA3B5] font-mono tabular-nums">
                  <span>
                    {t.weather.baseCapacity}: {weeklyBaseTarget.toLocaleString()}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t.weather.resetIn} {localTime.countdownToMidnight}
                  </span>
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
                      liveBreakdown.passed ? 'text-[#8FC341]' : 'text-[#00ADE3]'
                    }`}
                  >
                    {liveBreakdown.passed ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <TrendingUp className="w-4 h-4" />
                    )}
                    <span>{liveBreakdown.passed ? t.today.passedStatus : t.today.inProgressStatus}</span>
                  </div>
                  <div className="text-xs text-[#9AA3B5] font-mono tabular-nums mt-0.5">
                    {liveBreakdown.passed
                      ? `${t.today.exceededBy} +${stepsExceeded.toLocaleString()}`
                      : `${t.today.remainingSteps} ${stepsRemaining.toLocaleString()}`}
                  </div>
                </div>
              </div>

              {/* Clean progress bar with 100% / 120% / 140% / 160% tick marks */}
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
                  <span className={teamPassRate >= 0.8 ? 'text-[#8FC341] font-semibold' : 'text-[#F2F4F8] font-semibold'}>
                    {teamPassedCount}/{teamTotalCount} ({Math.round(teamPassRate * 100)}%)
                  </span>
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

        {/* Step Submission & Proof Upload Card */}
        <section className="lg:col-span-5 bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <form onSubmit={handleSubmit} className="space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#F2F4F8]">{t.today.submitHeading}</h3>
                <span className="text-xs font-mono tabular-nums text-[#9AA3B5]">{localTime.formattedTime}</span>
              </div>

              {/* Golden Hour vs Late Window Notice */}
              <div
                className={`flex items-start gap-2.5 text-xs leading-relaxed py-2.5 px-3 rounded-xl border ${
                  isGoldenHourNow
                    ? 'bg-[#F9D00E]/8 border-[#F9D00E]/25 text-[#F9E8C4]'
                    : 'bg-[#0F1115] border-[#262A34] text-[#9AA3B5]'
                }`}
              >
                <Clock className={`w-4 h-4 mt-0.5 shrink-0 ${isGoldenHourNow ? 'text-[#F9D00E]' : 'text-[#9AA3B5]'}`} />
                <span>{isGoldenHourNow ? t.today.goldenHourActive : t.today.lateWindowActive}</span>
              </div>

              {/* Step Count Numeric Input */}
              <div>
                <label htmlFor="steps-input" className="block text-xs font-medium text-[#9AA3B5] mb-1.5">
                  {t.today.stepsInputLabel}
                </label>
                <input
                  id="steps-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100000}
                  value={stepsInput}
                  onChange={(e) => setStepsInput(e.target.value)}
                  placeholder={String(todayTarget)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-2xl font-bold font-mono tabular-nums text-[#F2F4F8] transition-colors"
                />
                {/* Quick step presets for mobile ergonomics */}
                <div className="mt-2 flex items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => handleQuickAdd(1000)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-mono tabular-nums text-[#D5DCE8] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    +1,000
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAdd(2500)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-mono tabular-nums text-[#D5DCE8] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    +2,500
                  </button>
                  <button
                    type="button"
                    onClick={() => setStepsInput(String(todayTarget))}
                    className="min-h-[36px] px-3 rounded-lg bg-[#0F1115] hover:bg-[#1D212B] border border-[#8FC341]/40 text-xs font-mono tabular-nums text-[#8FC341] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    100% ({todayTarget.toLocaleString()})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStepsInput(String(Math.round(todayTarget * 1.6)))}
                    className="min-h-[36px] px-3 rounded-lg bg-[#0F1115] hover:bg-[#1D212B] border border-[#E10E75]/40 text-xs font-mono tabular-nums text-[#E10E75] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    160%
                  </button>
                </div>
              </div>

              {/* Auto-compressed 800px Proof Photo Upload */}
              <div>
                <div className="flex items-center justify-between text-xs text-[#9AA3B5] mb-1.5">
                  <span>{t.today.proofPhotoLabel}</span>
                  {proofSizeKB !== undefined && (
                    <span className="font-mono tabular-nums text-[#8FC341]">
                      640px · {proofSizeKB} KB
                    </span>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {proofPreview ? (
                  <div className="relative rounded-xl overflow-hidden border border-[#262A34] bg-[#0F1115]">
                    <ResilientImage
                      src={proofPreview}
                      alt="Step proof"
                      className="w-full h-36 object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-between">
                      <span className="text-xs text-[#F2F4F8] font-mono tabular-nums">
                        {t.today.compressedInfo} · {proofSizeKB ?? 85} KB
                      </span>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-[#171A21]/90 border border-[#262A34] text-xs font-medium text-[#F2F4F8] hover:border-[#00ADE3] cursor-pointer"
                      >
                        {t.modals.changeAvatar.split(' ')[0]}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isCompressing}
                    className="w-full min-h-[84px] px-4 py-3 rounded-xl border border-dashed border-[#262A34] hover:border-[#00ADE3] bg-[#0F1115] flex flex-col items-center justify-center gap-1.5 text-xs text-[#9AA3B5] hover:text-[#F2F4F8] transition-colors cursor-pointer"
                  >
                    <Camera className="w-5 h-5 text-[#00ADE3]" />
                    <span>{isCompressing ? 'Compressing 640px (<80KB)...' : t.today.uploadProofHint}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#9AA3B5] font-mono tabular-nums">
                <span>Preview: {draftBreakdown.percent}%</span>
                <span className={draftBreakdown.totalTodayPts > 0 ? 'text-[#8FC341] font-semibold' : ''}>
                  {draftBreakdown.totalTodayPts >= 0 ? '+' : ''}
                  {draftBreakdown.totalTodayPts} PTS
                </span>
              </div>
              <button
                type="submit"
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#8FC341] hover:bg-[#9FD351] active:scale-[0.99] text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {justSubmitted
                    ? t.today.passedStatus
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
            detail={liveBreakdown.passed ? `${liveBreakdown.percent}% ≥ 100%` : `${liveBreakdown.percent}% / 100%`}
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
