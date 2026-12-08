import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Cloud,
  CloudRain,
  Copy,
  Download,
  Flame,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Shield,
  Sun,
  UserCog,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  AccessRole,
  Member,
  SharePayload,
  SquadId,
  TierId,
  WeatherData,
} from '../types/wacom';
import { compressImageFile, TIER_CONFIGS, TIER_ORDER } from '../utils/scoring';
import { MemberAvatar } from './WacomLogo';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({ title, subtitle, onClose, children }) => (
  <div
    className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
    onClick={onClose}
    role="dialog"
    aria-modal="true"
  >
    <div
      className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto bg-[#171A21] border-t sm:border border-[#262A34] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="w-10 h-1 bg-[#262A34] rounded-full mx-auto mb-4 sm:hidden" />

      <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#262A34]">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[#F2F4F8]">{title}</h2>
          {subtitle && <p className="text-xs text-[#9AA3B5] mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#9AA3B5] hover:text-[#F2F4F8] hover:bg-[#0F1115] cursor-pointer shrink-0"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="pt-4">{children}</div>
    </div>
  </div>
);

/**
 * 1. Quick Registration Modal (+) — Direct Cloud Firestore Self-Onboarding
 */
export const QuickRegisterModal: React.FC<{
  t: Translations;
  googleEmail?: string | null;
  onGoogleSignIn: () => Promise<{ displayName?: string | null; photoURL?: string | null } | null>;
  onClose: () => void;
  onCreateMember: (data: {
    name: string;
    avatarUrl?: string;
    week1Capacity: number;
    tier: TierId;
    squad: SquadId;
  }) => Promise<void>;
}> = ({ t, googleEmail, onGoogleSignIn, onClose, onCreateMember }) => {
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState('5000');
  const [tier, setTier] = useState<TierId>('standard');
  const [squad, setSquad] = useState<SquadId>('cyan');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [avatarKB, setAvatarKB] = useState<number | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await compressImageFile(file, 640, 75);
      setAvatarUrl(res.dataUrl);
      setAvatarKB(res.sizeKB);
    } catch {
      // ignore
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
      setErrorMsg('Google Sign-In chưa hoàn tất. Bạn có thể tạo hồ sơ trực tiếp bên dưới.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const numCap = parseInt(capacity, 10) || 0;
    if (!trimmed) {
      setErrorMsg(t.modals.displayNamePlaceholder);
      return;
    }
    if (numCap < 1000) {
      setErrorMsg(t.modals.minStepsNote);
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      await onCreateMember({
        name: trimmed,
        avatarUrl,
        week1Capacity: numCap,
        tier,
        squad,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể ghi lên Cloud Firestore. Kiểm tra Firestore Rules.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      title={t.modals.registerTitle}
      subtitle={t.modals.registerSubtitle}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Optional Google Sign-In Bar */}
        <div className="p-3 rounded-xl bg-[#0F1115] border border-[#262A34] flex items-center justify-between gap-3">
          <div className="min-w-0 text-xs">
            <div className="font-medium text-[#F2F4F8]">
              {googleEmail ? googleEmail : 'Cloud Firestore · Anonymous / Google Sign-In'}
            </div>
            <div className="text-[11px] text-[#9AA3B5]">
              Lưu trực tiếp vào collection users/{'{userId}'} (tên Alex tự cấp quyền Admin)
            </div>
          </div>
          {!googleEmail && (
            <button
              type="button"
              onClick={handleGoogleClick}
              disabled={googleBusy}
              className="min-h-[38px] px-3 rounded-lg bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-xs font-semibold text-[#F9E8C4] flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5 text-[#00ADE3]" />
              <span>{googleBusy ? '...' : 'Google'}</span>
            </button>
          )}
        </div>

        {/* Avatar Picker (<80KB Base64) */}
        <div className="flex items-center gap-4">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarUpload}
            className="hidden"
          />
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt="Avatar preview"
              className="w-16 h-16 rounded-full object-cover border border-[#00ADE3]"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-[#0F1115] border border-[#262A34] flex items-center justify-center text-[#00ADE3]">
              <UserPlus className="w-6 h-6" />
            </div>
          )}
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-medium text-[#F2F4F8] flex items-center gap-2 cursor-pointer"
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

        {/* Display Name */}
        <div>
          <label className="block text-xs font-medium text-[#9AA3B5] mb-1.5">
            {t.modals.displayNameLabel}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrorMsg('');
            }}
            placeholder={t.modals.displayNamePlaceholder}
            required
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-sm text-[#F2F4F8]"
          />
        </div>

        {/* Week 1 Capacity (min 1,000) */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label className="font-medium text-[#9AA3B5]">{t.modals.week1CapacityLabel}</label>
            <span className="font-mono text-[#F9D00E]">{t.modals.minStepsNote}</span>
          </div>
          <input
            type="number"
            inputMode="numeric"
            min={1000}
            max={50000}
            step={100}
            value={capacity}
            onChange={(e) => {
              setCapacity(e.target.value);
              setErrorMsg('');
            }}
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-base font-mono font-bold tabular-nums text-[#F2F4F8]"
          />
        </div>

        {/* 4 Competitive Tiers */}
        <div>
          <label className="block text-xs font-medium text-[#9AA3B5] mb-2">
            {t.modals.selectTierLabel}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {TIER_ORDER.map((tid) => {
              const cfg = TIER_CONFIGS[tid];
              const copy = t.tiers[tid];
              const selected = tier === tid;
              return (
                <button
                  key={tid}
                  type="button"
                  onClick={() => setTier(tid)}
                  style={selected ? { borderColor: cfg.accentColor } : undefined}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    selected ? 'bg-[#0F1115]' : 'bg-[#0F1115]/45 border-[#262A34] hover:border-[#3A4152]'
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
                  <div className="mt-1 text-xs font-mono text-[#8FC341]">{copy.bonusLabel}</div>
                </button>
              );
            })}
          </div>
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
                className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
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

        {errorMsg && <p className="text-xs text-[#E10E75]">{errorMsg}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] rounded-xl bg-[#00ADE3] hover:bg-[#19BCEF] disabled:opacity-50 text-[#0F1115] font-bold text-sm cursor-pointer"
        >
          {submitting ? 'Đang đồng bộ Cloud...' : t.modals.createAccBtn}
        </button>
      </form>
    </ModalShell>
  );
};

/**
 * 2. Weekly Tier Selector Modal (⚡)
 */
export const WeeklyTierModal: React.FC<{
  t: Translations;
  member: Member;
  weather: WeatherData;
  isoWeekLabel: string;
  onClose: () => void;
  onSaveTier: (tier: TierId, growthPct: number, newAvatarUrl?: string) => void;
  onResetToOnboarding?: () => void;
}> = ({ t, member, weather, isoWeekLabel, onClose, onSaveTier, onResetToOnboarding }) => {
  const [selectedTier, setSelectedTier] = useState<TierId>(member.currentTier);
  const [growthPct, setGrowthPct] = useState<number>(member.tierGrowthPct);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(member.avatarUrl);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  const cfg = TIER_CONFIGS[selectedTier];
  const projectedBase = Math.round(member.week1Capacity * (1 + growthPct / 100));
  const projectedToday = Math.max(500, Math.round(projectedBase * weather.multiplier));

  const handleSelectTier = (tid: TierId) => {
    setSelectedTier(tid);
    setGrowthPct(TIER_CONFIGS[tid].defaultPct);
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await compressImageFile(file, 640, 75);
      setAvatarUrl(res.dataUrl);
    } catch {
      // ignore
    }
  };

  return (
    <ModalShell
      title={`${t.modals.tierModalTitle} (${isoWeekLabel})`}
      subtitle={t.modals.tierModalSubtitle}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#262A34]">
          <div className="flex items-center gap-3 min-w-0">
            <MemberAvatar member={{ ...member, avatarUrl }} size={44} />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#F2F4F8] truncate">{member.name}</div>
              <div className="text-xs text-[#9AA3B5] font-mono tabular-nums">
                Base: {member.week1Capacity.toLocaleString()} {t.weather.stepsUnit}
              </div>
            </div>
          </div>
          <input
            ref={avatarFileRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => avatarFileRef.current?.click()}
            className="min-h-[38px] px-3 rounded-lg bg-[#0F1115] border border-[#262A34] hover:border-[#00ADE3] text-xs text-[#D5DCE8] cursor-pointer whitespace-nowrap"
          >
            {t.modals.changeAvatar.split(' ')[0]} Avatar
          </button>
        </div>

        <div className="space-y-2.5">
          {TIER_ORDER.map((tid) => {
            const tierCfg = TIER_CONFIGS[tid];
            const copy = t.tiers[tid];
            const active = selectedTier === tid;

            return (
              <button
                key={tid}
                type="button"
                onClick={() => handleSelectTier(tid)}
                style={active ? { borderColor: tierCfg.accentColor } : undefined}
                className={`w-full p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  active ? 'bg-[#0F1115]' : 'bg-[#0F1115]/45 border-[#262A34] hover:border-[#3A4152]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Zap style={{ color: tierCfg.accentColor }} className="w-4 h-4 shrink-0" />
                    <span className="text-sm font-bold text-[#F2F4F8]">{copy.name}</span>
                    <span className="text-xs font-mono text-[#9AA3B5]">({copy.range})</span>
                  </div>
                  <span style={{ color: tierCfg.accentColor }} className="text-xs font-mono font-bold">
                    {copy.bonusLabel}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#9AA3B5]">{copy.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="p-4 rounded-xl bg-[#0F1115] border border-[#262A34] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#9AA3B5]">
              {t.tiers[selectedTier].name} ({cfg.minPct}% – +{cfg.maxPct}%)
            </span>
            <span style={{ color: cfg.accentColor }} className="font-mono font-bold tabular-nums">
              +{growthPct.toFixed(1)}%
            </span>
          </div>
          <input
            type="range"
            min={cfg.minPct}
            max={cfg.maxPct}
            step={0.5}
            value={growthPct}
            onChange={(e) => setGrowthPct(parseFloat(e.target.value))}
            className="w-full accent-[#00ADE3] cursor-pointer"
          />
          <div className="pt-1 flex items-center justify-between text-xs font-mono tabular-nums text-[#D5DCE8]">
            <span>
              {t.weather.baseCapacity}: {projectedBase.toLocaleString()}
            </span>
            <span className="text-[#F9E8C4] font-semibold">
              {t.weather.todayTarget}: {projectedToday.toLocaleString()}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onSaveTier(selectedTier, growthPct, avatarUrl);
            onClose();
          }}
          className="w-full min-h-[48px] rounded-xl bg-[#F9D00E] hover:bg-[#FFE047] text-[#0F1115] font-bold text-sm cursor-pointer"
        >
          {t.modals.saveTierBtn}
        </button>

        {onResetToOnboarding && (
          <div className="pt-2 border-t border-[#262A34]">
            <button
              type="button"
              onClick={() => {
                onClose();
                onResetToOnboarding();
              }}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-medium text-[#D5DCE8] flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-[#E10E75] shrink-0" />
              <span>{t.onboarding.logoutToOnboarding}</span>
            </button>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/**
 * 3. Admin Settings Modal (Alex + Co-Admin RBAC — 100% Cloud Firestore Live)
 */
export const AdminModal: React.FC<{
  t: Translations;
  members: Member[];
  activeMember: Member | null;
  weather: WeatherData;
  syncStatus: 'connecting' | 'live' | 'error';
  syncError: string | null;
  googleEmail?: string | null;
  onGoogleSignIn: () => Promise<unknown>;
  onSeedCloud: () => Promise<void>;
  onAdminUpdateMember: (
    memberId: string,
    patch: {
      accessRole: AccessRole;
      week1Capacity: number;
      baseCareerPts: number;
      streakDays: number;
      shieldsRemaining: number;
    }
  ) => Promise<void>;
  onClose: () => void;
  onSwitchMember: (memberId: string) => void;
  onSimulateWeather: (mode: 'live' | 'nice' | 'rain' | 'heat') => void;
  onResetToOnboarding?: () => void;
}> = ({
  t,
  members,
  activeMember,
  weather,
  syncStatus,
  syncError,
  googleEmail,
  onGoogleSignIn,
  onSeedCloud,
  onAdminUpdateMember,
  onClose,
  onSwitchMember,
  onSimulateWeather,
  onResetToOnboarding,
}) => {
  const activeSim = weather.simCondition || 'live';
  const canManageRoles =
    !activeMember ||
    activeMember.accessRole === 'admin' ||
    activeMember.accessRole === 'co_admin' ||
    Boolean(activeMember.isAdmin) ||
    activeMember.name.toLowerCase().includes('alex');

  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<AccessRole>('member');
  const [editBaseSteps, setEditBaseSteps] = useState('5000');
  const [editPts, setEditPts] = useState('0');
  const [editStreak, setEditStreak] = useState('0');
  const [editShields, setEditShields] = useState('2');
  const [savingEdit, setSavingEdit] = useState(false);
  const [seedingCloud, setSeedingCloud] = useState(false);

  const openEditorFor = (m: Member) => {
    setEditingMemberId(m.id);
    setEditRole(m.accessRole || (m.isAdmin ? 'admin' : 'member'));
    setEditBaseSteps(String(m.week1Capacity));
    setEditPts(String(m.baseCareerPts));
    setEditStreak(String(m.streakDays));
    setEditShields(String(m.shieldsRemaining));
  };

  const handleSaveMemberEdit = async () => {
    if (!editingMemberId) return;
    setSavingEdit(true);
    try {
      await onAdminUpdateMember(editingMemberId, {
        accessRole: editRole,
        week1Capacity: Math.max(1000, parseInt(editBaseSteps, 10) || 1000),
        baseCareerPts: Math.max(0, parseInt(editPts, 10) || 0),
        streakDays: Math.max(0, parseInt(editStreak, 10) || 0),
        shieldsRemaining: Math.max(0, parseInt(editShields, 10) || 0),
      });
      setEditingMemberId(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSeedClick = async () => {
    setSeedingCloud(true);
    try {
      await onSeedCloud();
    } finally {
      setSeedingCloud(false);
    }
  };

  return (
    <ModalShell
      title={t.modals.adminTitle}
      subtitle="Cloud Firestore Real-time · projectId: the-walking-wacom"
      onClose={onClose}
    >
      <div className="space-y-5">
        {/* Live Sync & Auth Summary */}
        <div className="p-3.5 rounded-xl bg-[#0F1115] border border-[#262A34] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F2F4F8]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  syncStatus === 'live'
                    ? 'bg-[#8FC341]'
                    : syncStatus === 'error'
                    ? 'bg-[#E10E75]'
                    : 'bg-[#F9D00E]'
                }`}
              />
              <span>
                {syncStatus === 'live'
                  ? 'Live Sync · Cloud Firestore (Spark 0đ)'
                  : syncStatus === 'error'
                  ? 'Firestore Error'
                  : 'Connecting to Cloud Firestore...'}
              </span>
            </div>
            <div className="text-[11px] text-[#9AA3B5] font-mono mt-0.5 truncate">
              {syncError
                ? syncError
                : googleEmail
                ? `Google: ${googleEmail}`
                : activeMember
                ? `${activeMember.name} (${activeMember.accessRole || 'member'})`
                : 'No member selected'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onGoogleSignIn().catch(() => {})}
            className="min-h-[38px] px-3 rounded-lg bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-xs font-medium text-[#F9E8C4] flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5 text-[#00ADE3]" />
            <span>{googleEmail ? 'Switch Google' : 'Google Sign-In'}</span>
          </button>
        </div>

        {/* Weather GPS Simulator */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#F9E8C4]">{t.modals.weatherSimulator}</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['live', t.modals.simLive, <RefreshCw key="l" className="w-3.5 h-3.5" />],
                ['nice', t.modals.simNice, <Sun key="n" className="w-3.5 h-3.5 text-[#F9D00E]" />],
                ['rain', t.modals.simRain, <CloudRain key="r" className="w-3.5 h-3.5 text-[#00ADE3]" />],
                ['heat', t.modals.simHeat, <Flame key="h" className="w-3.5 h-3.5 text-[#E10E75]" />],
              ] as ['live' | 'nice' | 'rain' | 'heat', string, React.ReactNode][]
            ).map(([mode, label, icon]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onSimulateWeather(mode)}
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                  activeSim === mode
                    ? 'bg-[#00ADE3]/15 border-[#00ADE3] text-[#F2F4F8]'
                    : 'bg-[#0F1115] border-[#262A34] text-[#9AA3B5] hover:text-[#F2F4F8]'
                }`}
              >
                {icon}
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Member Role (member | co_admin | admin) & Stats Editor */}
        {editingMemberId && canManageRoles && (
          <div className="p-4 rounded-xl bg-[#0F1115] border border-[#00ADE3]/50 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#00ADE3] flex items-center gap-1.5">
                <UserCog className="w-4 h-4" />
                <span>Edit: {members.find((m) => m.id === editingMemberId)?.name}</span>
              </span>
              <button
                type="button"
                onClick={() => setEditingMemberId(null)}
                className="text-xs text-[#9AA3B5] hover:text-[#F2F4F8] cursor-pointer"
              >
                {t.modals.close}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['member', 'co_admin', 'admin'] as AccessRole[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setEditRole(r)}
                  className={`min-h-[36px] rounded-lg border text-xs font-mono font-semibold cursor-pointer ${
                    editRole === r
                      ? 'bg-[#00ADE3] text-[#0F1115] border-[#00ADE3]'
                      : 'bg-[#171A21] text-[#9AA3B5] border-[#262A34]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="text-[#9AA3B5] block mb-1">Base Steps (≥1000)</label>
                <input
                  type="number"
                  min={1000}
                  value={editBaseSteps}
                  onChange={(e) => setEditBaseSteps(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#171A21] border border-[#262A34] font-mono text-[#F2F4F8]"
                />
              </div>
              <div>
                <label className="text-[#9AA3B5] block mb-1">Total PTS</label>
                <input
                  type="number"
                  min={0}
                  value={editPts}
                  onChange={(e) => setEditPts(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#171A21] border border-[#262A34] font-mono text-[#F2F4F8]"
                />
              </div>
              <div>
                <label className="text-[#9AA3B5] block mb-1">Streak Days</label>
                <input
                  type="number"
                  min={0}
                  value={editStreak}
                  onChange={(e) => setEditStreak(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#171A21] border border-[#262A34] font-mono text-[#F2F4F8]"
                />
              </div>
              <div>
                <label className="text-[#9AA3B5] block mb-1">Shields Count</label>
                <input
                  type="number"
                  min={0}
                  value={editShields}
                  onChange={(e) => setEditShields(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#171A21] border border-[#262A34] font-mono text-[#F2F4F8]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveMemberEdit}
              disabled={savingEdit}
              className="w-full min-h-[40px] rounded-lg bg-[#8FC341] hover:bg-[#9FD351] text-[#0F1115] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingEdit ? 'Saving to Firestore...' : 'Save Role & Stats'}</span>
            </button>
          </div>
        )}

        {/* Cloud Members List */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#F9E8C4]">
            Cloud Firestore Members ({members.length})
          </div>
          {members.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#0F1115] border border-[#262A34] text-xs text-[#9AA3B5] text-center">
              Chưa có thành viên nào trong collection <span className="font-mono text-[#F9E8C4]">users</span> trên Cloud Firestore.
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-[#262A34] rounded-xl border border-[#262A34] bg-[#0F1115]">
              {members.map((m) => {
                const selected = m.id === activeMember?.id;
                const roleLabel = m.accessRole || (m.isAdmin ? 'admin' : 'member');
                return (
                  <div
                    key={m.id}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      selected ? 'bg-[#00ADE3]/10' : 'hover:bg-[#171A21]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSwitchMember(m.id);
                        onClose();
                      }}
                      className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      <MemberAvatar member={m} size={32} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium text-[#F2F4F8] truncate">
                            {m.name}
                          </span>
                          {roleLabel !== 'member' && (
                            <span className="text-[10px] font-mono text-[#E10E75] shrink-0">
                              {roleLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-[#9AA3B5]">
                          {t.tiers[m.currentTier].name} · {m.todaySteps.toLocaleString()} {t.weather.stepsUnit}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {canManageRoles && (
                        <button
                          type="button"
                          onClick={() => openEditorFor(m)}
                          className="min-h-[34px] px-2 rounded-lg bg-[#171A21] hover:border-[#00ADE3] border border-[#262A34] text-[11px] font-mono text-[#D5DCE8] cursor-pointer"
                          title="Edit role & metrics"
                        >
                          Edit
                        </button>
                      )}
                      {selected && <Check className="w-4 h-4 text-[#00ADE3]" />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cloud Firestore Utility Action & Return to Onboarding Screen */}
        <div className="pt-2 border-t border-[#262A34] space-y-2">
          {canManageRoles && (
            <button
              type="button"
              onClick={handleSeedClick}
              disabled={seedingCloud}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#00ADE3]/15 hover:bg-[#00ADE3]/25 border border-[#00ADE3]/40 text-xs font-semibold text-[#00ADE3] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Cloud className="w-4 h-4 shrink-0" />
              <span>
                {seedingCloud
                  ? 'Đang ghi 12 thành viên lên Cloud Firestore...'
                  : 'Khởi tạo 12 thành viên mẫu trực tiếp lên Cloud Firestore'}
              </span>
            </button>
          )}
          {onResetToOnboarding && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onResetToOnboarding();
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-medium text-[#D5DCE8] flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-[#E10E75] shrink-0" />
              <span>{t.onboarding.logoutToOnboarding}</span>
            </button>
          )}
        </div>
      </div>
    </ModalShell>
  );
};

/**
 * 4. Open Share Modal (Zalo / Microsoft Teams + Optional Achievement PNG)
 */
export const ShareModal: React.FC<{
  t: Translations;
  payload: SharePayload;
  onClose: () => void;
}> = ({ t, payload, onClose }) => {
  const [copiedTarget, setCopiedTarget] = useState<'zalo' | 'teams' | null>(null);

  const buildShareText = (platform: 'zalo' | 'teams') => {
    const header = platform === 'zalo' ? `[The Walking Wacom]` : `**The Walking Wacom**`;
    const lines = [
      `${header} ${payload.title}`,
      payload.highlight ? `${payload.highlight}` : '',
      payload.summary,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleCopy = async (platform: 'zalo' | 'teams') => {
    const text = buildShareText(platform);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedTarget(platform);
    window.setTimeout(() => setCopiedTarget(null), 2600);
  };

  const handleDownloadPng = () => {
    if (!payload.imageDataUrl) return;
    const link = document.createElement('a');
    link.href = payload.imageDataUrl;
    link.download = `TheWalkingWacom_Card.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <ModalShell title={t.modals.shareModalTitle} onClose={onClose}>
      <div className="space-y-4">
        {payload.imageDataUrl && (
          <div className="rounded-xl overflow-hidden border border-[#262A34] bg-[#0F1115]">
            <img
              src={payload.imageDataUrl}
              alt="Achievement Card Preview"
              className="w-full max-h-64 object-contain"
            />
          </div>
        )}

        <div className="p-4 rounded-xl bg-[#0F1115] border border-[#262A34] space-y-1.5 text-sm">
          <div className="font-semibold text-[#F9E8C4]">{payload.title}</div>
          {payload.highlight && <div className="font-mono text-[#00ADE3]">{payload.highlight}</div>}
          <p className="text-xs text-[#D5DCE8] leading-relaxed">{payload.summary}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleCopy('zalo')}
            className="min-h-[46px] px-4 rounded-xl bg-[#00ADE3] hover:bg-[#19BCEF] text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {copiedTarget === 'zalo' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{t.modals.copyForZalo}</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopy('teams')}
            className="min-h-[46px] px-4 rounded-xl bg-[#E10E75] hover:bg-[#F12286] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {copiedTarget === 'teams' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{t.modals.copyForTeams}</span>
          </button>
        </div>

        {payload.imageDataUrl && (
          <button
            type="button"
            onClick={handleDownloadPng}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-sm font-medium text-[#F2F4F8] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#8FC341]" />
            <span>{t.modals.downloadCardPng}</span>
          </button>
        )}

        {copiedTarget && (
          <p className="text-xs text-center text-[#8FC341] font-medium">{t.modals.copiedSuccess}</p>
        )}
      </div>
    </ModalShell>
  );
};
