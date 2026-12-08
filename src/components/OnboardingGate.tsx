import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Flame,
  Footprints,
  LogIn,
  Sun,
  Target,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Member, SquadId, TierId, WeatherData } from '../types/wacom';
import { compressImageFile, TIER_CONFIGS, TIER_ORDER } from '../utils/scoring';
import { MemberAvatar, WacomFiveConesLogo } from './WacomLogo';

interface OnboardingGateProps {
  t: Translations;
  weather: WeatherData;
  isoWeekLabel: string;
  existingMembers: Member[];
  googleEmail?: string | null;
  onGoogleSignIn: () => Promise<{ displayName?: string | null; photoURL?: string | null } | null>;
  onCompleteOnboarding: (data: {
    name: string;
    avatarUrl?: string;
    week1Capacity: number;
    tier: TierId;
    tierGrowthPct: number;
    squad: SquadId;
  }) => Promise<void>;
  onSelectExistingMember: (memberId: string) => void;
}

const STEP_PRESETS = [1000, 3000, 5000, 8000];

export const OnboardingGate: React.FC<OnboardingGateProps> = ({
  t,
  weather,
  isoWeekLabel,
  existingMembers,
  googleEmail,
  onGoogleSignIn,
  onCompleteOnboarding,
  onSelectExistingMember,
}) => {
  const [name, setName] = useState('');
  const [capacityStr, setCapacityStr] = useState('5000');
  const [tier, setTier] = useState<TierId>('standard');
  const [growthPct, setGrowthPct] = useState<number>(TIER_CONFIGS.standard.defaultPct);
  const [squad, setSquad] = useState<SquadId>('cyan');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [avatarKB, setAvatarKB] = useState<number | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [showReturning, setShowReturning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const numericCapacity = Math.max(0, parseInt(capacityStr, 10) || 0);
  const effectiveCapacity = Math.max(1000, numericCapacity);
  const tierCfg = TIER_CONFIGS[tier];
  const week1DailyTarget = Math.round(effectiveCapacity * (1 + growthPct / 100));
  const todayWeatherTarget = Math.max(500, Math.round(week1DailyTarget * weather.multiplier));

  const isFormReady = name.trim().length >= 2 && numericCapacity >= 1000 && !submitting;

  const handleSelectTier = (tid: TierId) => {
    setTier(tid);
    setGrowthPct(TIER_CONFIGS[tid].defaultPct);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await compressImageFile(file, 640, 75);
      setAvatarUrl(res.dataUrl);
      setAvatarKB(res.sizeKB);
    } catch {
      // ignore invalid image
    }
  };

  const handleGoogleClick = async () => {
    setGoogleBusy(true);
    setErrorMsg('');
    try {
      const info = await onGoogleSignIn();
      if (info?.displayName && !name.trim()) {
        setName(info.displayName);
      }
    } catch {
      setErrorMsg('Google Sign-In chưa hoàn tất. Bạn vẫn có thể lập tài khoản trực tiếp bên dưới.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setErrorMsg(t.onboarding.nameRequiredErr);
      return;
    }
    if (numericCapacity < 1000) {
      setErrorMsg(t.onboarding.minStepsErr);
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      await onCompleteOnboarding({
        name: trimmed,
        avatarUrl,
        week1Capacity: numericCapacity,
        tier,
        tierGrowthPct: growthPct,
        squad,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể lưu hồ sơ lên Cloud Firestore. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const weatherBadgeIcon = weather.isRain ? (
    <CloudRain className="w-4 h-4 text-[#00ADE3] shrink-0" />
  ) : weather.isExtremeHeat ? (
    <Flame className="w-4 h-4 text-[#E10E75] shrink-0" />
  ) : (
    <Sun className="w-4 h-4 text-[#F9D00E] shrink-0" />
  );

  const weatherPctLabel =
    weather.multiplier < 1
      ? `${Math.round((weather.multiplier - 1) * 100)}%`
      : `+${Math.round((weather.multiplier - 1) * 100)}%`;

  return (
    <div className="w-full max-w-5xl mx-auto py-3 sm:py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Welcome Hero + Real-Time Week 1 Target Preview */}
        <div className="lg:col-span-5 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center gap-3.5">
              <WacomFiveConesLogo size={54} />
              <div>
                <h1 className="font-handwritten text-3xl sm:text-4xl font-bold text-[#F9E8C4] leading-tight">
                  The Walking Wacom
                </h1>
                <p className="text-xs font-medium text-[#9AA3B5] tracking-wide">
                  {t.slogan} · {isoWeekLabel}
                </p>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <h2 className="text-xl sm:text-2xl font-bold text-[#F2F4F8] text-balance">
                {t.onboarding.welcomeTitle}
              </h2>
              <p className="text-sm text-[#9AA3B5] leading-relaxed">
                {t.onboarding.welcomeSubtitle}
              </p>
            </div>
          </div>

          {/* Live Calculated Week 1 Target Summary Card */}
          <div className="bg-[#171A21] border border-[#262A34] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F9E8C4]">
                <Target className="w-4 h-4 text-[#00ADE3] shrink-0" />
                <span>
                  {t.onboarding.previewTitle} ({isoWeekLabel})
                </span>
              </div>
              <span
                style={{ color: tierCfg.accentColor }}
                className="text-xs font-mono font-bold whitespace-nowrap"
              >
                {t.tiers[tier].name}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-[#0F1115] border border-[#262A34]">
                <div className="text-[11px] text-[#9AA3B5]">{t.onboarding.week1TargetLabel}</div>
                <div className="mt-1 text-xl font-mono font-bold tabular-nums text-[#F2F4F8]">
                  {week1DailyTarget.toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#8FC341]">
                  +{growthPct.toFixed(1)}% · {t.tiers[tier].bonusLabel}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0F1115] border border-[#262A34]">
                <div className="text-[11px] text-[#9AA3B5]">
                  {t.onboarding.todayWeatherTargetLabel}
                </div>
                <div className="mt-1 text-xl font-mono font-bold tabular-nums text-[#00ADE3]">
                  {todayWeatherTarget.toLocaleString()}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono text-[#D5DCE8]">
                  {weatherBadgeIcon}
                  <span className="truncate">
                    {Math.round(weather.temperature)}°C ({weatherPctLabel})
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#262A34] space-y-2.5">
              <div className="text-xs font-semibold text-[#D5DCE8]">
                {t.onboarding.unlocksTitle}
              </div>
              <ul className="space-y-2">
                {t.onboarding.unlockItems.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-[#9AA3B5]">
                    <CheckCircle2 className="w-4 h-4 text-[#8FC341] shrink-0 mt-0.5" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Right Column: Required Initial Account + Capacity + Week 1 Target Form */}
        <div className="lg:col-span-7 space-y-4">
          <form
            onSubmit={handleSubmit}
            className="bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6 space-y-6"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#262A34]">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#F2F4F8]">
                  {t.onboarding.gateNotice}
                </div>
                <div className="text-xs text-[#9AA3B5] mt-0.5">
                  {t.modals.registerSubtitle}
                </div>
              </div>
              {!googleEmail ? (
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  disabled={googleBusy}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-semibold text-[#F9E8C4] flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#00ADE3]" />
                  <span>{googleBusy ? '...' : 'Google'}</span>
                </button>
              ) : (
                <span className="text-xs font-mono text-[#8FC341] truncate max-w-[160px]">
                  {googleEmail}
                </span>
              )}
            </div>

            {/* Section 01: Account Info (Avatar + Display Name) */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-[#F9E8C4]">{t.onboarding.step1Title}</h3>

              <div className="flex items-center gap-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Avatar preview"
                    className="w-16 h-16 rounded-full object-cover border border-[#00ADE3] shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-[#0F1115] border border-[#262A34] flex items-center justify-center text-[#00ADE3] shrink-0">
                    <UserPlus className="w-6 h-6" />
                  </div>
                )}
                <div className="space-y-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-medium text-[#F2F4F8] flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-4 h-4 text-[#00ADE3]" />
                    <span>{t.modals.changeAvatar}</span>
                  </button>
                  {avatarKB && (
                    <div className="text-[11px] font-mono text-[#8FC341]">
                      640px JPEG · {avatarKB} KB (&lt;80KB)
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="onboarding-display-name"
                  className="block text-xs font-medium text-[#D5DCE8] mb-1.5"
                >
                  {t.modals.displayNameLabel} <span className="text-[#E10E75]">*</span>
                </label>
                <input
                  id="onboarding-display-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder={t.modals.displayNamePlaceholder}
                  required
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-sm text-[#F2F4F8]"
                />
              </div>
            </section>

            {/* Section 02: Basic Daily Step Capacity */}
            <section className="space-y-3 pt-4 border-t border-[#262A34]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#F9E8C4] flex items-center gap-1.5">
                  <Footprints className="w-4 h-4 text-[#00ADE3]" />
                  <span>{t.onboarding.step2Title}</span>
                </h3>
                <span className="text-xs font-mono text-[#F9D00E] whitespace-nowrap">
                  {t.modals.minStepsNote}
                </span>
              </div>

              <div>
                <input
                  id="onboarding-base-steps"
                  type="number"
                  inputMode="numeric"
                  min={1000}
                  max={50000}
                  step={100}
                  value={capacityStr}
                  onChange={(e) => {
                    setCapacityStr(e.target.value);
                    setErrorMsg('');
                  }}
                  required
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-lg font-mono font-bold tabular-nums text-[#F2F4F8]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-[#9AA3B5]">{t.onboarding.quickPresetsLabel}</div>
                <div className="grid grid-cols-4 gap-2">
                  {STEP_PRESETS.map((preset) => {
                    const active = numericCapacity === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setCapacityStr(String(preset));
                          setErrorMsg('');
                        }}
                        className={`min-h-[44px] rounded-xl border text-xs font-mono font-bold tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#00ADE3]/15 border-[#00ADE3] text-[#00ADE3]'
                            : 'bg-[#0F1115] border-[#262A34] text-[#D5DCE8] hover:border-[#3A4152]'
                        }`}
                      >
                        {preset.toLocaleString()}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Section 03: Week 1 Target & Competitive Tier Setup */}
            <section className="space-y-4 pt-4 border-t border-[#262A34]">
              <h3 className="text-sm font-semibold text-[#F9E8C4] flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-[#F9D00E]" />
                <span>
                  {t.onboarding.step3Title} ({isoWeekLabel})
                </span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TIER_ORDER.map((tid) => {
                  const cfg = TIER_CONFIGS[tid];
                  const copy = t.tiers[tid];
                  const selected = tier === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => handleSelectTier(tid)}
                      style={selected ? { borderColor: cfg.accentColor } : undefined}
                      className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#0F1115]'
                          : 'bg-[#0F1115]/45 border-[#262A34] hover:border-[#3A4152]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span style={{ color: cfg.accentColor }} className="text-sm font-bold">
                          {copy.name}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-[#F9E8C4]">
                          {copy.range}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#9AA3B5] leading-snug">{copy.desc}</p>
                      <div className="mt-1.5 text-xs font-mono font-semibold text-[#8FC341]">
                        {copy.bonusLabel}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Target Growth Fine-Tuning Slider */}
              <div className="p-4 rounded-xl bg-[#0F1115] border border-[#262A34] space-y-2">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-[#9AA3B5]">{t.onboarding.growthSliderLabel}</span>
                  <span
                    style={{ color: tierCfg.accentColor }}
                    className="font-mono font-bold tabular-nums"
                  >
                    +{growthPct.toFixed(1)}% ({week1DailyTarget.toLocaleString()}{' '}
                    {t.weather.stepsUnit})
                  </span>
                </div>
                <input
                  type="range"
                  min={tierCfg.minPct}
                  max={tierCfg.maxPct}
                  step={0.5}
                  value={growthPct}
                  onChange={(e) => setGrowthPct(parseFloat(e.target.value))}
                  className="w-full accent-[#00ADE3] cursor-pointer"
                />
              </div>

              {/* Squad Picker */}
              <div>
                <label className="block text-xs font-medium text-[#9AA3B5] mb-2">
                  {t.modals.selectSquadLabel}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['cyan', 'Cyan', '#00ADE3'],
                      ['magenta', 'Magenta', '#E10E75'],
                      ['green', 'Green', '#8FC341'],
                    ] as [SquadId, string, string][]
                  ).map(([sid, label, color]) => (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => setSquad(sid)}
                      style={squad === sid ? { borderColor: color, color } : undefined}
                      className={`min-h-[44px] rounded-xl border text-xs font-semibold cursor-pointer ${
                        squad === sid
                          ? 'bg-[#0F1115]'
                          : 'bg-[#0F1115]/45 border-[#262A34] text-[#9AA3B5]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-[#E10E75]">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={!isFormReady}
              className="w-full min-h-[50px] px-5 rounded-xl bg-[#00ADE3] hover:bg-[#19BCEF] disabled:opacity-45 disabled:cursor-not-allowed text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>{submitting ? t.onboarding.savingBtn : t.onboarding.completeBtn}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </form>

          {/* Secondary Returning Member / Existing Profile Selector */}
          <div className="bg-[#171A21] border border-[#262A34] rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowReturning((v) => !v)}
              className="w-full min-h-[48px] px-5 py-3 flex items-center justify-between gap-2 text-xs font-medium text-[#9AA3B5] hover:text-[#F2F4F8] cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#00ADE3] shrink-0" />
                <span>{t.onboarding.returningToggle}</span>
              </span>
              {showReturning ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>

            {showReturning && (
              <div className="px-5 pb-5 pt-2 border-t border-[#262A34] space-y-3">
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0F1115] border border-[#262A34]">
                  <div className="min-w-0 text-xs">
                    <div className="font-medium text-[#F2F4F8]">{t.onboarding.googleSyncLabel}</div>
                    <div className="text-[11px] text-[#9AA3B5]">{t.onboarding.googleSyncDesc}</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleGoogleClick}
                    disabled={googleBusy}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-xs font-semibold text-[#F9E8C4] flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <LogIn className="w-3.5 h-3.5 text-[#00ADE3]" />
                    <span>{googleBusy ? '...' : 'Google Sign-In'}</span>
                  </button>
                </div>

                {existingMembers.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs text-[#9AA3B5]">{t.onboarding.returningHint}</div>
                    <div className="max-h-52 overflow-y-auto divide-y divide-[#262A34] rounded-xl border border-[#262A34] bg-[#0F1115]">
                      {existingMembers.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onSelectExistingMember(m.id)}
                          className="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#171A21] text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MemberAvatar member={m} size={32} />
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[#F2F4F8] truncate">
                                {m.name}
                              </div>
                              <div className="text-[11px] font-mono text-[#9AA3B5]">
                                {m.week1Capacity.toLocaleString()} {t.weather.stepsUnit} ·{' '}
                                {t.tiers[m.currentTier].name}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-[#00ADE3] whitespace-nowrap shrink-0">
                            {t.onboarding.selectExistingBtn}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
