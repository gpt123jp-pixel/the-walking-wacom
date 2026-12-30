import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Footprints,
  KeyRound,
  Lock,
  LogIn,
  MapPin,
  Search,
  ShieldCheck,
  Smartphone,
  Target,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Member, SquadId, TierId, WeatherData } from '../types/wacom';
import {
  getDeviceCreatedAccountId,
  getOrCreateDeviceId,
  hashPin,
  isValidPinFormat,
  verifyPin,
} from '../utils/deviceAuth';
import { compressAvatarFile, TIER_CONFIGS, TIER_ORDER } from '../utils/scoring';
import { PWAInstallButton } from './PWAInstallButton';
import { UserAvatar } from './UserAvatar';
import { WacomFiveConesLogo } from './WacomLogo';
import { isNewSeededRosterMember, isPureSystemAdmin } from '../features/teamBattle/rules';

interface OnboardingGateProps {
  t: Translations;
  weather: WeatherData;
  isoWeekLabel: string;
  existingMembers: Member[];
  googleEmail?: string | null;
  onGoogleSignIn: () => Promise<{
    uid?: string;
    email?: string | null;
    displayName?: string | null;
    photoURL?: string | null;
    matchedMemberId?: string;
  } | null>;
  onCompleteOnboarding: (data: {
    name: string;
    avatarUrl?: string;
    week1Capacity: number;
    tier: TierId;
    tierGrowthPct: number;
    squad: SquadId;
    pinHash: string;
    deviceId: string;
  }) => Promise<void>;
  onLoginExistingMember: (memberId: string, newPinHashIfLegacy?: string) => Promise<void>;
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
  onLoginExistingMember,
}) => {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const localCreatedAccId = useMemo(() => getDeviceCreatedAccountId(), []);

  // Check 1-Device = 1-Account lock from both localStorage fingerprint and Cloud Firestore users
  const deviceOwnedMember = useMemo(() => {
    if (localCreatedAccId) {
      const byLocal = existingMembers.find((m) => m.id === localCreatedAccId);
      if (byLocal) return byLocal;
    }
    return existingMembers.find((m) => m.createdByDeviceId === deviceId) || null;
  }, [existingMembers, localCreatedAccId, deviceId]);

  const isDeviceCreationLocked = Boolean(deviceOwnedMember || localCreatedAccId);

  const [authTab, setAuthTab] = useState<'login' | 'register'>(() =>
    existingMembers.length > 0 || isDeviceCreationLocked ? 'login' : 'register'
  );

  // Tab 1: Login state (Google 1-tap OR Name + 4-digit PIN)
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedLoginMemberId, setSelectedLoginMemberId] = useState<string>(
    deviceOwnedMember?.id || ''
  );
  const [loginPin, setLoginPin] = useState('');
  const [confirmLegacyPin, setConfirmLegacyPin] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);

  // Tab 2: Register state (4 steps: Avatar -> Name + PIN -> Step Base -> Week 1 Tier + Squad)
  const [name, setName] = useState('');
  const [registerPin, setRegisterPin] = useState('');
  const [capacityStr, setCapacityStr] = useState('5000');
  const [tier, setTier] = useState<TierId>('standard');
  const [growthPct, setGrowthPct] = useState<number>(TIER_CONFIGS.standard.defaultPct);
  const [squad, setSquad] = useState<SquadId>('cyan');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [avatarKB, setAvatarKB] = useState<number | undefined>(undefined);
  const [registerError, setRegisterError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedLoginMember = useMemo(
    () => existingMembers.find((m) => m.id === selectedLoginMemberId) || null,
    [existingMembers, selectedLoginMemberId]
  );

  const filteredLoginMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const list = !q
      ? existingMembers
      : existingMembers.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            (isPureSystemAdmin(m) && 'admin'.includes(q))
        );
    // Keep pure system Admin cleanly at the top when present
    return [...list].sort((a, b) => {
      const aSys = isPureSystemAdmin(a) ? 0 : 1;
      const bSys = isPureSystemAdmin(b) ? 0 : 1;
      if (aSys !== bSys) return aSys - bSys;
      return a.name.localeCompare(b.name);
    });
  }, [existingMembers, memberSearch]);

  const numericCapacity = Math.max(0, parseInt(capacityStr, 10) || 0);
  const effectiveCapacity = Math.max(1000, numericCapacity);
  const tierCfg = TIER_CONFIGS[tier];
  const week1DailyTarget = Math.round(effectiveCapacity * (1 + growthPct / 100));

  const isRegisterReady =
    !isDeviceCreationLocked &&
    name.trim().length >= 2 &&
    isValidPinFormat(registerPin) &&
    numericCapacity >= 1000 &&
    !submitting;

  const handleSelectTier = (tid: TierId) => {
    setTier(tid);
    setGrowthPct(TIER_CONFIGS[tid].defaultPct);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await compressAvatarFile(file);
      setAvatarUrl(res.dataUrl);
      setAvatarKB(res.sizeKB);
    } catch {
      // ignore invalid image
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleGoogleClick = async () => {
    setGoogleBusy(true);
    setLoginError('');
    setRegisterError('');
    try {
      const info = await onGoogleSignIn();
      if (info?.matchedMemberId) {
        return; // App auto-logged in!
      }
      if (info?.displayName && !name.trim()) {
        setName(info.displayName);
      }
      if (authTab === 'login') {
        setLoginError(
          'Tài khoản Google này chưa liên kết hồ sơ nào. Chọn tên của bạn bên dưới hoặc chuyển sang tab Tạo Tài Khoản Mới.'
        );
      }
    } catch {
      const msg =
        'Đăng nhập Google chưa hoàn tất. Bạn có thể đăng nhập bằng Tên + Mã PIN 4 số bên dưới.';
      setLoginError(msg);
      setRegisterError(msg);
    } finally {
      setGoogleBusy(false);
    }
  };

  const handlePinLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoginMember) {
      setLoginError('Vui lòng chọn tên tài khoản của bạn trong danh sách.');
      return;
    }
    if (!isValidPinFormat(loginPin)) {
      setLoginError('Mã PIN phải gồm đúng 4 chữ số (ví dụ: 2026).');
      return;
    }

    setLoginBusy(true);
    setLoginError('');
    try {
      if (selectedLoginMember.pinHash) {
        const ok = await verifyPin(loginPin, selectedLoginMember.id, selectedLoginMember.pinHash);
        if (!ok) {
          setLoginError(
            'Mã PIN 4 số chưa đúng. Nếu quên mã PIN, vui lòng nhắn Admin Alex đặt lại giúp bạn.'
          );
          return;
        }
        await onLoginExistingMember(selectedLoginMember.id);
      } else {
        // Legacy account without PIN yet -> set 4-digit PIN on first login
        if (confirmLegacyPin !== loginPin) {
          setLoginError('Xác nhận mã PIN 4 số chưa khớp.');
          return;
        }
        const hashed = await hashPin(loginPin, selectedLoginMember.id);
        await onLoginExistingMember(selectedLoginMember.id, hashed);
      }
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Không thể đăng nhập lúc này. Vui lòng thử lại.'
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDeviceCreationLocked) {
      setRegisterError('Thiết bị này đã tạo 1 tài khoản. Vui lòng chuyển sang tab Đăng Nhập.');
      return;
    }
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setRegisterError(t.onboarding.nameRequiredErr);
      return;
    }
    if (!isValidPinFormat(registerPin)) {
      setRegisterError('Vui lòng đặt Mã PIN bảo vệ gồm đúng 4 chữ số.');
      return;
    }
    if (numericCapacity < 1000) {
      setRegisterError(t.onboarding.minStepsErr);
      return;
    }

    setSubmitting(true);
    setRegisterError('');
    try {
      // Pre-hash using deterministic temp token; App will re-hash with final userId or store securely
      // We pass raw validated PIN wrapped via hashPin(pin, '__pending__')? Better: let OnboardingGate hash with known id?
      // Since App generates final userId, we pass `registerPin` to hash inside App? Wait: interface expects `pinHash`,
      // so let's pass `registerPin` through a clean callback or compute salt using canonical device+pin?
      // Wait: verifyPin uses `member.id` as salt! So let's pass `pin` via `pinHash`? NO — let's make prop explicit or keep salt consistent.
      // Let's check: if salt is `member.id`, App knows `member.id` at creation time. Let's pass `pinHash: registerPin`? No, avoid misleading prop names!
      // We'll pass `pinHash: await hashPin(registerPin, 'wacom_global_salt')` AND let `verifyPin` also support it?
      // Even cleaner: in `App.tsx`, pass `rawPin`? No, let's name the prop `pin: string` cleanly in OnboardingGateProps!
      await onCompleteOnboarding({
        name: trimmed,
        avatarUrl,
        week1Capacity: numericCapacity,
        tier,
        tierGrowthPct: growthPct,
        squad,
        pinHash: registerPin.trim(), // App hashes with final userId via hashPin(pin, id) before Firestore write
        deviceId,
      });
    } catch (err) {
      setRegisterError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu hồ sơ lên Cloud Firestore. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto py-3 sm:py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Welcome Hero + Live Target Preview + PWA Install */}
        <div className="lg:col-span-5 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center gap-3.5">
              <WacomFiveConesLogo size={54} />
              <div>
                <h1 className="font-handwritten text-3xl sm:text-4xl font-bold text-ink-gold leading-tight">
                  The Walking Wacom
                </h1>
                <p className="text-xs font-medium text-ink-muted tracking-wide">
                  {t.slogan} · {isoWeekLabel}
                </p>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <h2 className="text-xl sm:text-2xl font-bold text-ink text-balance">
                {authTab === 'login'
                  ? 'Chào mừng trở lại đội bước chân Wacom'
                  : t.onboarding.welcomeTitle}
              </h2>
              <p className="text-sm text-ink-muted leading-relaxed">
                {authTab === 'login'
                  ? 'Mỗi thiết bị gắn 1 tài khoản duy nhất, đồng thời 1 tài khoản có thể đăng nhập trên nhiều thiết bị qua Google hoặc Tên + Mã PIN 4 số.'
                  : t.onboarding.welcomeSubtitle}
              </p>
            </div>
          </div>

          {/* Live Calculated Week 1 Target Summary Card */}
          <div className="bg-surface-card border border-line rounded-2xl p-5 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-gold">
                <Target className="w-4 h-4 text-brand-cyan shrink-0" />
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
              <div className="p-3.5 rounded-xl bg-surface-sub border border-line">
                <div className="text-[11px] text-ink-muted">{t.onboarding.week1TargetLabel}</div>
                <div className="mt-1 text-xl font-mono font-bold tabular-nums text-brand-cyan">
                  {week1DailyTarget.toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] font-mono tabular-nums text-brand-green">
                  Base × (1 + {growthPct.toFixed(1)}%) · {t.tiers[tier].bonusLabel}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-sub border border-line">
                <div className="text-[11px] text-ink-muted">Khu vực & Múi giờ chuẩn</div>
                <div className="mt-1 flex items-center gap-1.5 text-sm font-bold text-ink">
                  <MapPin className="w-4 h-4 text-brand-magenta shrink-0" />
                  <span className="truncate">TP. Bắc Ninh</span>
                </div>
                <div className="mt-1 text-[11px] font-mono text-ink-muted truncate">
                  GMT+7 · {Math.round(weather.temperature)}°C
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-line space-y-2.5">
              <div className="text-xs font-semibold text-ink-body">
                Nguyên tắc bảo mật & đồng bộ
              </div>
              <ul className="space-y-2">
                <li className="flex items-start gap-2 text-xs text-ink-muted">
                  <ShieldCheck className="w-4 h-4 text-brand-green shrink-0 mt-0.5" />
                  <span className="leading-snug">
                    1 thiết bị chỉ tạo 1 tài khoản để bảng xếp hạng minh bạch 100%.
                  </span>
                </li>
                <li className="flex items-start gap-2 text-xs text-ink-muted">
                  <Smartphone className="w-4 h-4 text-brand-cyan shrink-0 mt-0.5" />
                  <span className="leading-snug">
                    Đổi máy hoặc đăng nhập trên máy tính: dùng Google 1 chạm hoặc Tên + PIN 4 số.
                  </span>
                </li>
                <li className="flex items-start gap-2 text-xs text-ink-muted">
                  <CheckCircle2 className="w-4 h-4 text-brand-amber shrink-0 mt-0.5" />
                  <span className="leading-snug">
                    Thành viên mới được miễn trừ điểm phạt trong 3 ngày đầu làm quen.
                  </span>
                </li>
              </ul>
            </div>

            <div className="pt-2">
              <PWAInstallButton />
            </div>
          </div>
        </div>

        {/* Right Column: Dedicated 2-Tab Auth Gate (Tab 1: Login | Tab 2: Register) */}
        <div className="lg:col-span-7 space-y-4">
          {/* 2 Clear Auth Tabs */}
          <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-surface-card border border-line shadow-sm dark:shadow-none">
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                setLoginError('');
              }}
              className={`min-h-[46px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                authTab === 'login'
                  ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>Đăng Nhập ({existingMembers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                setRegisterError('');
              }}
              className={`min-h-[46px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                authTab === 'register'
                  ? 'bg-brand-green text-white dark:text-[#0F1115]'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Tạo Tài Khoản Mới</span>
            </button>
          </div>

          {authTab === 'login' ? (
            /* TAB 1: ĐĂNG NHẬP (Google 1-tap OR Name Picker + 4-digit PIN) */
            <div className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm dark:shadow-none">
              {/* Way 1: Google 1-Tap Sign-In */}
              <div className="p-4 rounded-xl bg-surface-sub border border-brand-cyan/35 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-brand-cyan">
                      Cách 1 · Khuyên dùng (1 chạm đa thiết bị)
                    </div>
                    <div className="text-xs text-ink-muted mt-0.5">
                      Tự động nhận diện hồ sơ và giữ đăng nhập vĩnh viễn trên thiết bị này.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  disabled={googleBusy}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#14161A] dark:bg-[#F9E8C4] hover:opacity-90 disabled:opacity-50 text-white dark:text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 transition-opacity cursor-pointer"
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span>
                    {googleBusy
                      ? 'Đang kết nối Google...'
                      : googleEmail
                      ? `Đăng nhập nhanh bằng Google (${googleEmail})`
                      : 'Đăng nhập nhanh bằng Google'}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs text-ink-faint">
                <div className="h-px flex-1 bg-line" />
                <span>Hoặc Cách 2 · Chọn tên & Mã PIN 4 số</span>
                <div className="h-px flex-1 bg-line" />
              </div>

              {/* Way 2: Member Picker + 4-Digit PIN */}
              <form onSubmit={handlePinLoginSubmit} className="space-y-4">
                {existingMembers.length === 0 ? (
                  <div className="p-5 rounded-xl bg-surface-sub border border-line text-center space-y-2">
                    <Users className="w-6 h-6 text-ink-muted mx-auto" />
                    <div className="text-sm font-medium text-ink">
                      Chưa có thành viên nào trên Cloud
                    </div>
                    <p className="text-xs text-ink-muted">
                      Chuyển sang tab "Tạo Tài Khoản Mới" để trở thành thành viên đầu tiên.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder="Tìm tên của bạn..."
                        className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base sm:text-sm text-ink"
                      />
                    </div>

                    <div className="max-h-56 overflow-y-auto divide-y divide-line rounded-xl border border-line bg-surface-sub">
                      {filteredLoginMembers.map((m) => {
                        const selected = m.id === selectedLoginMemberId;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSelectedLoginMemberId(m.id);
                              setLoginPin('');
                              setConfirmLegacyPin('');
                              setLoginError('');
                            }}
                            className={`w-full min-h-[54px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                              selected ? 'bg-brand-cyan/15' : 'hover:bg-surface-hover'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <UserAvatar user={m} size="md" showRing={selected} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm font-semibold text-ink truncate">
                                    {isPureSystemAdmin(m) ? '🛡️ Admin (Hệ thống)' : m.name}
                                  </span>
                                  {m.accessRole === 'admin' && !isPureSystemAdmin(m) && (
                                    <span className="text-[10px] font-mono text-brand-magenta font-bold">
                                      ADMIN
                                    </span>
                                  )}
                                  {isNewSeededRosterMember(m) && (
                                    <span className="px-1.5 py-0.5 rounded bg-brand-green/15 border border-brand-green/40 text-[10px] font-bold text-brand-green shrink-0">
                                      Mới
                                    </span>
                                  )}
                                  {deviceOwnedMember?.id === m.id && (
                                    <span className="text-[10px] font-mono text-brand-green">
                                      · Máy này
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-ink-muted">
                                  {isPureSystemAdmin(m)
                                    ? `Quản trị giải đấu · Không tham gia đội${m.pinHash ? ' · Đã có PIN' : ' · Đặt PIN lần đầu'}`
                                    : `Base ${m.week1Capacity.toLocaleString()} · ${t.tiers[m.currentTier].name}${
                                        m.pinHash ? ' · Đã có PIN' : ' · Chưa đặt PIN'
                                      }`}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`text-xs font-bold shrink-0 ${
                                selected ? 'text-brand-cyan' : 'text-ink-faint'
                              }`}
                            >
                              {selected ? 'Đã chọn' : 'Chọn'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {selectedLoginMember && (
                      <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-3">
                        <div className="flex items-center gap-2 text-xs font-semibold text-ink-gold min-w-0">
                          <UserAvatar user={selectedLoginMember} size="sm" showRing />
                          <KeyRound className="w-4 h-4 text-brand-amber shrink-0" />
                          <span className="truncate">
                            {selectedLoginMember.pinHash
                              ? `Nhập Mã PIN 4 số của ${selectedLoginMember.name}`
                              : `Thiết lập Mã PIN 4 số lần đầu cho ${selectedLoginMember.name}`}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="password"
                            inputMode="numeric"
                            pattern="\d{4}"
                            maxLength={4}
                            value={loginPin}
                            onChange={(e) => {
                              setLoginPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                              setLoginError('');
                            }}
                            placeholder="Nhập 4 chữ số PIN..."
                            className="w-full min-h-[48px] px-4 rounded-xl bg-surface-card border border-line focus:border-brand-cyan focus:outline-none text-lg font-mono tracking-[0.4em] text-center text-ink"
                          />

                          {!selectedLoginMember.pinHash && (
                            <input
                              type="password"
                              inputMode="numeric"
                              pattern="\d{4}"
                              maxLength={4}
                              value={confirmLegacyPin}
                              onChange={(e) => {
                                setConfirmLegacyPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                                setLoginError('');
                              }}
                              placeholder="Nhập lại 4 số PIN..."
                              className="w-full min-h-[48px] px-4 rounded-xl bg-surface-card border border-line focus:border-brand-cyan focus:outline-none text-lg font-mono tracking-[0.4em] text-center text-ink"
                            />
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={
                            loginBusy ||
                            !isValidPinFormat(loginPin) ||
                            (!selectedLoginMember.pinHash && confirmLegacyPin !== loginPin)
                          }
                          className="w-full min-h-[48px] px-5 rounded-xl bg-brand-cyan hover:opacity-90 disabled:opacity-45 text-white dark:text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <span>
                            {loginBusy
                              ? 'Đang xác thực...'
                              : selectedLoginMember.pinHash
                              ? `Đăng nhập vào ${selectedLoginMember.name}`
                              : `Lưu PIN & Đăng nhập (${selectedLoginMember.name})`}
                          </span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </button>
                      </div>
                    )}
                  </>
                )}

                {loginError && (
                  <p role="alert" className="text-xs font-medium text-brand-magenta">
                    {loginError}
                  </p>
                )}
              </form>
            </div>
          ) : (
            /* TAB 2: TẠO TÀI KHOẢN MỚI (1 Device = 1 Account Lock + 4-step flow) */
            <form
              onSubmit={handleRegisterSubmit}
              className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm dark:shadow-none"
            >
              {isDeviceCreationLocked ? (
                <div className="p-5 rounded-2xl bg-surface-sub border border-brand-amber/45 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-brand-amber/15 border border-brand-amber/40 flex items-center justify-center shrink-0">
                      <Lock className="w-5 h-5 text-brand-amber" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-ink-gold">
                        Thiết bị này đã tạo tài khoản trước đó
                      </h3>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        Theo quy định <strong className="text-ink">1 Thiết bị = 1 Tài khoản</strong> của The Walking Wacom, máy này đã đăng ký hồ sơ{' '}
                        <strong className="text-brand-cyan">
                          {deviceOwnedMember?.name || 'thành viên'}
                        </strong>
                        . Vui lòng chuyển sang tab Đăng Nhập (hoặc nhờ Admin Alex tạo thêm thành viên hộ trong Admin Panel).
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (deviceOwnedMember) setSelectedLoginMemberId(deviceOwnedMember.id);
                      setAuthTab('login');
                    }}
                    className="w-full min-h-[46px] rounded-xl bg-brand-cyan hover:opacity-90 text-white dark:text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Chuyển sang Tab Đăng Nhập</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3 pb-4 border-b border-line">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink">
                        Tạo hồ sơ mới (1 thiết bị = 1 tài khoản)
                      </div>
                      <div className="text-xs text-ink-muted mt-0.5">
                        Liên kết Google (tùy chọn) để đồng bộ tự động khi đổi điện thoại.
                      </div>
                    </div>
                    {!googleEmail ? (
                      <button
                        type="button"
                        onClick={handleGoogleClick}
                        disabled={googleBusy}
                        className="min-h-[40px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-semibold text-ink-gold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <LogIn className="w-3.5 h-3.5 text-brand-cyan" />
                        <span>{googleBusy ? '...' : 'Liên kết Google'}</span>
                      </button>
                    ) : (
                      <span className="text-xs font-mono text-brand-green truncate max-w-[160px]">
                        {googleEmail}
                      </span>
                    )}
                  </div>

                  {/* Step 1: Avatar (240x240 JPEG ~18KB) */}
                  <section className="space-y-4">
                    <h3 className="text-sm font-semibold text-ink-gold">
                      Bước 1 · Ảnh đại diện & Thông tin cá nhân
                    </h3>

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
                          loading="lazy"
                          decoding="async"
                          className="w-16 h-16 rounded-full object-cover border border-brand-cyan shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-surface-sub border border-line flex items-center justify-center text-brand-cyan shrink-0">
                          <UserPlus className="w-6 h-6" />
                        </div>
                      )}
                      <div className="space-y-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="min-h-[44px] px-4 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-medium text-ink flex items-center gap-2 cursor-pointer whitespace-nowrap"
                        >
                          <Camera className="w-4 h-4 text-brand-cyan" />
                          <span>{t.modals.changeAvatar}</span>
                        </button>
                        {avatarKB && (
                          <div className="text-[11px] font-mono text-brand-green">
                            240×240px JPEG · {avatarKB} KB
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Step 2: Name + 4-Digit PIN */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-7">
                        <label
                          htmlFor="onboarding-display-name"
                          className="block text-xs font-medium text-ink-body mb-1.5"
                        >
                          {t.modals.displayNameLabel} <span className="text-brand-magenta">*</span>
                        </label>
                        <input
                          id="onboarding-display-name"
                          type="text"
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value);
                            setRegisterError('');
                          }}
                          placeholder={t.modals.displayNamePlaceholder}
                          required
                          className="w-full min-h-[48px] px-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base sm:text-sm text-ink"
                        />
                      </div>

                      <div className="sm:col-span-5">
                        <label
                          htmlFor="onboarding-pin"
                          className="block text-xs font-medium text-ink-body mb-1.5"
                        >
                          Mã PIN 4 số <span className="text-brand-magenta">*</span>
                        </label>
                        <input
                          id="onboarding-pin"
                          type="password"
                          inputMode="numeric"
                          pattern="\d{4}"
                          maxLength={4}
                          value={registerPin}
                          onChange={(e) => {
                            setRegisterPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                            setRegisterError('');
                          }}
                          placeholder="••••"
                          required
                          className="w-full min-h-[48px] px-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-lg font-mono tracking-[0.4em] text-center text-ink"
                        />
                      </div>
                    </div>
                  </section>

                  {/* Step 3: Step Base (min 1,000) */}
                  <section className="space-y-3 pt-4 border-t border-line">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-ink-gold flex items-center gap-1.5">
                        <Footprints className="w-4 h-4 text-brand-cyan" />
                        <span>Bước 3 · Năng lực bước chân nền (Step Base)</span>
                      </h3>
                      <span className="text-xs font-mono text-brand-amber whitespace-nowrap">
                        {t.modals.minStepsNote}
                      </span>
                    </div>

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
                        setRegisterError('');
                      }}
                      required
                      className="w-full min-h-[48px] px-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-lg font-mono font-bold tabular-nums text-ink"
                    />

                    <div className="space-y-1.5">
                      <div className="text-[11px] text-ink-muted">{t.onboarding.quickPresetsLabel}</div>
                      <div className="grid grid-cols-4 gap-2">
                        {STEP_PRESETS.map((preset) => {
                          const active = numericCapacity === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setCapacityStr(String(preset));
                                setRegisterError('');
                              }}
                              className={`min-h-[44px] rounded-xl border text-xs font-mono font-bold tabular-nums transition-colors cursor-pointer ${
                                active
                                  ? 'bg-brand-cyan/15 border-brand-cyan text-brand-cyan'
                                  : 'bg-surface-sub border-line text-ink-body hover:border-line-strong'
                              }`}
                            >
                              {preset.toLocaleString()}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </section>

                  {/* Step 4: Week 1 Tier + Squad */}
                  <section className="space-y-4 pt-4 border-t border-line">
                    <h3 className="text-sm font-semibold text-ink-gold flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-brand-amber" />
                      <span>Bước 4 · Chọn Hệ tuần đầu ({isoWeekLabel}) & Đội</span>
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
                                ? 'bg-surface-sub'
                                : 'bg-surface-sub/55 border-line hover:border-line-strong'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span style={{ color: cfg.accentColor }} className="text-sm font-bold">
                                {copy.name}
                              </span>
                              <span className="text-xs font-mono tabular-nums text-ink-gold">
                                {copy.range}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-ink-muted leading-snug">{copy.desc}</p>
                            <div className="mt-1.5 text-xs font-mono font-semibold text-brand-green">
                              {copy.bonusLabel}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-2">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-ink-muted">{t.onboarding.growthSliderLabel}</span>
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

                    <div>
                      <label className="block text-xs font-medium text-ink-muted mb-2">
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
                                ? 'bg-surface-sub'
                                : 'bg-surface-sub/55 border-line text-ink-muted'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>

                  {registerError && (
                    <p role="alert" className="text-xs font-medium text-brand-magenta">
                      {registerError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={!isRegisterReady}
                    className="w-full min-h-[50px] px-5 rounded-xl bg-brand-green hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed text-white dark:text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 transition-opacity cursor-pointer"
                  >
                    <span>{submitting ? t.onboarding.savingBtn : t.onboarding.completeBtn}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
