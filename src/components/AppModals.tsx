import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  Share2,
  ShieldCheck,
  Snowflake,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { fetchMemberDailyLogsHistory } from '../lib/firestoreSync';
import { Member, SharePayload, SquadId, TierId } from '../types/wacom';
import { hashPin, isValidPinFormat } from '../utils/deviceAuth';
import {
  compressAvatarFile,
  expandDateRange,
  formatJoinedDateDDMMYYYY,
  getMondayEditWindowCountdown,
  getMonthlyFrozenCount,
  getStepBaseFlexRange,
  getWeeklyEditStatus,
  LocalTimeInfo,
  TIER_CONFIGS,
  TIER_ORDER,
} from '../utils/scoring';
import { getMemberChartColor } from '../config/gameRules';
import { PWAInstallButton } from './PWAInstallButton';
import { WacomColorPicker } from './WacomColorPicker';
import { UserAvatar } from './UserAvatar';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({ title, subtitle, onClose, children }) => (
  <div
    className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
    onClick={onClose}
    role="dialog"
    aria-modal="true"
  >
    <div
      className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto bg-surface-card border-t sm:border border-line rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="w-10 h-1 bg-line rounded-full mx-auto mb-4 sm:hidden" />

      <div className="flex items-start justify-between gap-3 pb-4 border-b border-line">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          {subtitle && <p className="text-xs text-ink-muted mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-sub cursor-pointer shrink-0"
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
 * 1. Personal Profile Modal (Opened via Home Header Profile Badge — replaces `+` button)
 */
export const ProfileModal: React.FC<{
  t: Translations;
  member: Member;
  todayDateKey: string;
  onClose: () => void;
  onUpdateAvatar: (avatarUrl: string) => Promise<void>;
  onUpdateChartColor?: (hex: string) => Promise<void>;
  onLinkGoogle: () => Promise<void>;
  onUpdatePin: (newPinHash: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}> = ({
  t,
  member,
  todayDateKey,
  onClose,
  onUpdateAvatar,
  onUpdateChartColor,
  onLinkGoogle,
  onUpdatePin,
  onSignOut,
}) => {
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(member.avatarUrl);
  const [avatarKB, setAvatarKB] = useState<number | undefined>(undefined);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);

  const [newPin, setNewPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [feedback, setFeedback] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const activeChartColor = getMemberChartColor(member);

  const joinedFormatted = formatJoinedDateDDMMYYYY(member.joinedAtDate);
  const monthKey = todayDateKey.slice(0, 7);
  const usedFreeze = getMonthlyFrozenCount(member, monthKey);
  const freezeQuota = member.customFreezeQuota ?? 3;

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSavingAvatar(true);
    setFeedback('');
    try {
      const res = await compressAvatarFile(file);
      setAvatarUrl(res.dataUrl);
      setAvatarKB(res.sizeKB);
      await onUpdateAvatar(res.dataUrl);
      setFeedback(`Đã cập nhật Avatar (240×240px · ${res.sizeKB} KB)`);
    } catch {
      setFeedback('Không thể cập nhật ảnh đại diện.');
    } finally {
      setSavingAvatar(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleGoogleLink = async () => {
    setLinkingGoogle(true);
    setFeedback('');
    try {
      await onLinkGoogle();
      setFeedback('Đã liên kết Google thành công — đăng nhập đa thiết bị chỉ với 1 chạm!');
    } catch {
      setFeedback('Liên kết Google chưa hoàn tất.');
    } finally {
      setLinkingGoogle(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidPinFormat(newPin)) {
      setFeedback('Mã PIN phải gồm đúng 4 chữ số.');
      return;
    }
    setSavingPin(true);
    setFeedback('');
    try {
      const hashed = await hashPin(newPin, member.id);
      await onUpdatePin(hashed);
      setNewPin('');
      setFeedback('Đã lưu Mã PIN 4 số mới lên Cloud Firestore.');
    } catch {
      setFeedback('Không thể cập nhật Mã PIN.');
    } finally {
      setSavingPin(false);
    }
  };

  return (
    <ModalShell
      title="Hồ Sơ Cá Nhân"
      subtitle={`Thành viên The Walking Wacom${joinedFormatted ? ` · Gia nhập ${joinedFormatted}` : ''}`}
      onClose={onClose}
    >
      <div className="space-y-5">
        {/* Avatar & Basic Identity */}
        <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-surface-sub border border-line">
          <div className="flex items-center gap-3.5 min-w-0">
            <UserAvatar user={{ ...member, avatarUrl }} size={54} showRing />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-bold text-ink truncate">{member.name}</span>
                {member.accessRole === 'admin' && (
                  <span className="text-[10px] font-mono font-bold text-brand-magenta">ADMIN</span>
                )}
              </div>
              <div className="text-xs font-mono text-ink-muted mt-0.5">
                Base {member.week1Capacity.toLocaleString()} · {t.tiers[member.currentTier].name}
              </div>
              <div className="text-[11px] font-mono text-brand-cyan mt-0.5">
                ❄️ Đóng băng tháng này: {usedFreeze}/{freezeQuota} ngày · Biên độ ±
                {member.customBaseFlexPct && member.customBaseFlexPct >= 100
                  ? 'Không giới hạn'
                  : `${member.customBaseFlexPct ?? 15}%`}
              </div>
            </div>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={savingAvatar}
            onClick={() => fileRef.current?.click()}
            className="min-h-[40px] px-3 rounded-xl bg-surface-card hover:border-brand-cyan border border-line text-xs font-medium text-ink flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5 text-brand-cyan" />
            <span>{savingAvatar ? '...' : 'Đổi ảnh'}</span>
          </button>
        </div>

        {avatarKB && (
          <div className="text-[11px] font-mono text-brand-green -mt-3 px-1">
            Ảnh nén chuẩn 240×240px JPEG ({avatarKB} KB)
          </div>
        )}

        {/* Wacom 5-Color Chart Bar Picker */}
        {onUpdateChartColor && (
          <div className="p-4 rounded-2xl bg-surface-sub border border-line space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-xs font-semibold text-ink-gold">
                  🎨 Màu cột biểu đồ cá nhân &amp; bảng đội
                </div>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  Đồng bộ 5 màu Wacom lên Biểu đồ Tiến Độ, Tổng Quan Đội và ảnh Share .PNG.
                </p>
              </div>
              <WacomColorPicker
                value={activeChartColor}
                size="md"
                onChange={(hex) => {
                  onUpdateChartColor(hex)
                    .then(() => setFeedback(`Đã đổi màu biểu đồ Wacom (${hex}).`))
                    .catch(() => setFeedback('Không thể lưu màu biểu đồ.'));
                }}
              />
            </div>
          </div>
        )}

        {/* Multi-device Google Sync */}
        <div className="p-4 rounded-2xl bg-surface-sub border border-line space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-gold">
              <ShieldCheck className="w-4 h-4 text-brand-green" />
              <span>Đồng bộ đa thiết bị (Google)</span>
            </div>
            <span
              className={`text-[11px] font-mono font-semibold ${
                member.googleEmail ? 'text-brand-green' : 'text-ink-muted'
              }`}
            >
              {member.googleEmail ? 'Đã liên kết' : 'Chưa liên kết'}
            </span>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            {member.googleEmail
              ? `Đang liên kết với ${member.googleEmail}. Khi đổi điện thoại, bấm "Đăng nhập nhanh bằng Google" để vào ngay tài khoản này.`
              : 'Liên kết tài khoản Google để đăng nhập 1 chạm trên điện thoại mới hoặc máy tính.'}
          </p>
          <button
            type="button"
            disabled={linkingGoogle}
            onClick={handleGoogleLink}
            className="w-full min-h-[42px] px-4 rounded-xl bg-surface-card hover:bg-surface-hover border border-brand-cyan/45 text-xs font-semibold text-brand-cyan flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>
              {linkingGoogle
                ? 'Đang liên kết...'
                : member.googleEmail
                ? 'Đổi tài khoản Google liên kết'
                : 'Liên kết Google ngay'}
            </span>
          </button>
        </div>

        {/* 4-Digit PIN Setup / Change */}
        <form
          onSubmit={handleSavePin}
          className="p-4 rounded-2xl bg-surface-sub border border-line space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-gold">
              <KeyRound className="w-4 h-4 text-brand-amber" />
              <span>Mã PIN 4 số bảo vệ tài khoản</span>
            </div>
            <span className="text-[11px] font-mono text-ink-muted">
              {member.pinHash ? 'Đã kích hoạt' : 'Chưa đặt'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder={member.pinHash ? 'Nhập PIN mới (4 số)' : 'Đặt PIN 4 số...'}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-surface-card border border-line focus:border-brand-cyan focus:outline-none text-base font-mono tracking-[0.35em] text-center text-ink"
            />
            <button
              type="submit"
              disabled={savingPin || !isValidPinFormat(newPin)}
              className="min-h-[44px] px-4 rounded-xl bg-brand-amber hover:opacity-90 disabled:opacity-45 text-white dark:text-[#0F1115] font-bold text-xs cursor-pointer whitespace-nowrap"
            >
              {savingPin ? '...' : 'Lưu PIN'}
            </button>
          </div>
        </form>

        {feedback && (
          <div className="text-xs font-medium text-brand-green bg-brand-green/10 border border-brand-green/30 rounded-xl px-3.5 py-2.5">
            {feedback}
          </div>
        )}

        {/* PWA Home Screen Install Button */}
        <PWAInstallButton />

        {/* Sign Out */}
        <div className="pt-2 border-t border-line">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="w-full min-h-[46px] px-4 rounded-xl bg-brand-magenta/15 hover:bg-brand-magenta/25 border border-brand-magenta/45 text-xs font-bold text-ink flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-brand-magenta" />
            <span>Đăng xuất / Chuyển tài khoản</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/**
 * 2. Player Freeze Request Modal (❄️ Xin Đóng Băng / Nghỉ Phép)
 */
const FREEZE_REASONS = [
  'Ốm / Khám bệnh',
  'Công tác xa',
  'Bận việc gia đình',
  'Chấn thương nhẹ',
];

export const FreezeRequestModal: React.FC<{
  member: Member;
  todayDateKey: string;
  monthKey: string;
  onClose: () => void;
  onSubmitFreeze: (params: {
    startDate: string;
    endDate: string;
    dates: string[];
    reason: string;
  }) => Promise<{ autoApproved: boolean }>;
}> = ({ member, todayDateKey, monthKey, onClose, onSubmitFreeze }) => {
  const [startDate, setStartDate] = useState(todayDateKey);
  const [endDate, setEndDate] = useState(todayDateKey);
  const [reason, setReason] = useState(FREEZE_REASONS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const dates = useMemo(() => expandDateRange(startDate, endDate, 14), [startDate, endDate]);
  const quota = member.customFreezeQuota ?? 3;
  const usedInMonth = getMonthlyFrozenCount(member, monthKey);
  const existingSet = useMemo(() => new Set(member.frozenDates || []), [member.frozenDates]);
  const newDaysInMonth = dates.filter((d) => !existingSet.has(d) && d.startsWith(monthKey)).length;
  const willAutoApprove = usedInMonth + newDaysInMonth <= quota;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dates.length === 0) {
      setErrorMsg('Vui lòng chọn ngày đóng băng hợp lệ.');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Vui lòng nhập lý do xin đóng băng.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      await onSubmitFreeze({
        startDate,
        endDate: endDate >= startDate ? endDate : startDate,
        dates,
        reason: reason.trim(),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể gửi yêu cầu đóng băng.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      title="❄️ Xin Đóng Băng / Nghỉ Phép"
      subtitle="Bảo lưu chuỗi Streak, miễn trừ -5 PTS và không làm ảnh hưởng tỷ lệ PASS ≥80% của cả đội."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3.5 rounded-xl bg-surface-sub border border-brand-cyan/35 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-ink-muted">Hạn mức tự duyệt trong tháng ({monthKey}):</span>
            <span className="font-mono font-bold text-brand-cyan">
              Đã dùng {usedInMonth} / {quota} ngày
            </span>
          </div>
          <div className={willAutoApprove ? 'text-brand-green' : 'text-brand-amber'}>
            {willAutoApprove
              ? `Trong hạn mức (${dates.length} ngày) → Hệ thống tự động kích hoạt ngay!`
              : `Vượt hạn mức ${quota} ngày/tháng → Yêu cầu sẽ gửi tới Admin Alex phê duyệt.`}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1.5">Từ ngày</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl bg-surface-sub border border-line text-base sm:text-sm font-mono text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1.5">Đến ngày</label>
            <input
              type="date"
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-surface-sub border border-line text-base sm:text-sm font-mono text-ink"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-ink-muted">Lý do nghỉ phép</label>
          <div className="flex flex-wrap gap-1.5">
            {FREEZE_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className={`min-h-[40px] px-3 rounded-lg border text-xs cursor-pointer ${
                  reason === preset
                    ? 'bg-brand-cyan/15 border-brand-cyan text-brand-cyan font-semibold'
                    : 'bg-surface-sub border-line text-ink-muted'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Nhập lý do chi tiết..."
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base sm:text-sm text-ink"
          />
        </div>

        {member.frozenDates && member.frozenDates.length > 0 && (
          <div className="text-[11px] font-mono text-ink-muted">
            Các ngày đang đóng băng: {member.frozenDates.slice(-5).join(', ')}
          </div>
        )}

        {errorMsg && <p className="text-xs text-brand-magenta">{errorMsg}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] rounded-xl bg-brand-cyan hover:opacity-90 disabled:opacity-50 text-white dark:text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Snowflake className="w-4 h-4" />
          <span>
            {submitting
              ? 'Đang xử lý...'
              : willAutoApprove
              ? `Kích hoạt Đóng Băng (${dates.length} ngày)`
              : `Gửi Admin Alex duyệt (${dates.length} ngày)`}
          </span>
        </button>
      </form>
    </ModalShell>
  );
};

/**
 * 3. Admin-Only Add Member Modal (Used exclusively inside Admin Console)
 */
export const QuickRegisterModal: React.FC<{
  t: Translations;
  onClose: () => void;
  onCreateMember: (data: {
    name: string;
    avatarUrl?: string;
    week1Capacity: number;
    tier: TierId;
    squad: SquadId;
    pin?: string;
  }) => Promise<void>;
}> = ({ t, onClose, onCreateMember }) => {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('1234');
  const [capacity, setCapacity] = useState('5000');
  const [tier, setTier] = useState<TierId>('standard');
  const [squad, setSquad] = useState<SquadId>('cyan');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [avatarKB, setAvatarKB] = useState<number | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await compressAvatarFile(file);
      setAvatarUrl(res.dataUrl);
      setAvatarKB(res.sizeKB);
    } catch {
      // ignore
    } finally {
      if (fileRef.current) fileRef.current.value = '';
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
    if (pin && !isValidPinFormat(pin)) {
      setErrorMsg('Mã PIN khởi tạo phải gồm đúng 4 chữ số (hoặc để trống).');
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
        pin: pin || undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể ghi lên Cloud Firestore. Kiểm tra Firestore Rules.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      title="Admin · Thêm Thành Viên Mới"
      subtitle="Tạo trực tiếp vào Cloud Firestore users (bỏ qua khóa 1 máy = 1 acc)."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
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
              loading="lazy"
              decoding="async"
              className="w-16 h-16 rounded-full object-cover border border-brand-cyan"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-surface-sub border border-line flex items-center justify-center text-brand-cyan">
              <UserPlus className="w-6 h-6" />
            </div>
          )}
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[40px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-medium text-ink flex items-center gap-2 cursor-pointer"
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

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7">
            <label className="block text-xs font-medium text-ink-muted mb-1.5">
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
              className="w-full min-h-[46px] px-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base sm:text-sm text-ink"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-ink-muted mb-1.5">
              PIN khởi tạo (4 số)
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="1234"
              className="w-full min-h-[46px] px-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base font-mono tracking-[0.3em] text-center text-ink"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label className="font-medium text-ink-muted">{t.modals.week1CapacityLabel}</label>
            <span className="font-mono text-brand-amber">{t.modals.minStepsNote}</span>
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
            className="w-full min-h-[46px] px-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base font-mono font-bold tabular-nums text-ink"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-ink-muted mb-2">
            {t.modals.selectTierLabel}
          </label>
          <div className="grid grid-cols-2 gap-2.5">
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
                  <div className="mt-1 text-xs font-mono text-brand-green">{copy.bonusLabel}</div>
                </button>
              );
            })}
          </div>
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
                className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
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

        {errorMsg && <p className="text-xs text-brand-magenta">{errorMsg}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] rounded-xl bg-brand-cyan hover:opacity-90 disabled:opacity-50 text-white dark:text-[#0F1115] font-bold text-sm cursor-pointer"
        >
          {submitting ? 'Đang đồng bộ Cloud...' : t.modals.createAccBtn}
        </button>
      </form>
    </ModalShell>
  );
};

/**
 * 4. Weekly Tier & Step Base Anchor Modal (⚡)
 * - Step Base ±15% (or Admin customBaseFlexPct) anchored to previous week's actual daily average
 * - Monday Window (00:00–23:59) + max 2 edits/week (or Rookie first 3 days / Admin unlock)
 */
export const WeeklyTierModal: React.FC<{
  t: Translations;
  member: Member;
  localTime: LocalTimeInfo;
  onClose: () => void;
  onSaveTier: (params: {
    tier: TierId;
    growthPct: number;
    newBaseSteps: number;
    prevWeekAvgSteps?: number;
    newAvatarUrl?: string;
  }) => Promise<void>;
}> = ({ t, member, localTime, onClose, onSaveTier }) => {
  const [selectedTier, setSelectedTier] = useState<TierId>(member.currentTier);
  const [growthPct, setGrowthPct] = useState<number>(member.tierGrowthPct);
  const [baseStepsStr, setBaseStepsStr] = useState<string>(String(member.week1Capacity));
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(member.avatarUrl);
  const [fetchedPrevAvg, setFetchedPrevAvg] = useState<number | null>(
    member.prevWeekAvgSteps ?? null
  );
  const [loadingPrevAvg, setLoadingPrevAvg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const avatarFileRef = useRef<HTMLInputElement>(null);

  const frozenDatesKey = (member.frozenDates || []).join(',');

  // On-demand fetch of member's previous week average (excluding frozen days)
  useEffect(() => {
    let cancelled = false;
    setLoadingPrevAvg(true);
    fetchMemberDailyLogsHistory({
      userId: member.id,
      baseSteps: member.week1Capacity,
      currentIsoWeek: localTime.isoWeek,
      currentIsoYear: localTime.isoYear,
      frozenDates: frozenDatesKey ? frozenDatesKey.split(',') : [],
      joinedAtDate: member.joinedAtDate,
    })
      .then((res) => {
        if (!cancelled && res.prevWeekAvgSteps !== null) {
          setFetchedPrevAvg(res.prevWeekAvgSteps);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPrevAvg(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    member.id,
    member.week1Capacity,
    frozenDatesKey,
    member.joinedAtDate,
    localTime.isoWeek,
    localTime.isoYear,
  ]);

  const flexRange = useMemo(
    () => getStepBaseFlexRange(member, fetchedPrevAvg ?? undefined),
    [member, fetchedPrevAvg]
  );

  const [windowCountdown, setWindowCountdown] = useState(() => getMondayEditWindowCountdown());

  useEffect(() => {
    const id = window.setInterval(() => {
      setWindowCountdown(getMondayEditWindowCountdown());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const editStatus = useMemo(
    () => getWeeklyEditStatus(member, localTime),
    // Also recompute right when the live 1s countdown flips open -> closed at 20:01 Monday
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [member, localTime, windowCountdown.isOpen]
  );

  const numericBase = Math.max(0, parseInt(baseStepsStr, 10) || 0);
  const isBaseInRange =
    numericBase >= flexRange.minAllowed && numericBase <= flexRange.maxAllowed;

  const cfg = TIER_CONFIGS[selectedTier];
  const projectedBase = Math.round(Math.max(1000, numericBase) * (1 + growthPct / 100));
  const projectedToday = projectedBase;

  const handleSelectTier = (tid: TierId) => {
    if (!editStatus.canEdit) return;
    setSelectedTier(tid);
    setGrowthPct(TIER_CONFIGS[tid].defaultPct);
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await compressAvatarFile(file);
      setAvatarUrl(res.dataUrl);
    } catch {
      // ignore
    } finally {
      if (avatarFileRef.current) avatarFileRef.current.value = '';
    }
  };

  const handleSave = async () => {
    if (!editStatus.canEdit) return;
    if (!isBaseInRange) {
      setErrorMsg(
        `Step Base tuần này phải nằm trong khoảng ${flexRange.minAllowed.toLocaleString()} – ${flexRange.maxAllowed.toLocaleString()} bước.`
      );
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await onSaveTier({
        tier: selectedTier,
        growthPct,
        newBaseSteps: numericBase,
        prevWeekAvgSteps: fetchedPrevAvg ?? undefined,
        newAvatarUrl: avatarUrl,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu mục tiêu tuần.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={`${t.modals.tierModalTitle} (${localTime.isoWeekLabel})`}
      subtitle="Điều chỉnh Step Base (±15% so với TB tuần trước) & Hệ tuần vào Thứ Hai 00:00 – 20:00 GMT+7 (tối đa 2 lần)."
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Monday 00:00–20:00 GMT+7 Edit Window Status Banner + Live Countdown */}
        {editStatus.canEdit ? (
          <div className="p-3.5 rounded-xl bg-brand-green/10 border border-brand-green/35 text-xs text-brand-green space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                {editStatus.reason === 'admin_unlocked'
                  ? '🔓 Admin Alex đã mở khóa sửa mục tiêu tuần cho bạn'
                  : editStatus.reason === 'rookie'
                  ? '🌱 Tân binh 3 ngày đầu — được phép tinh chỉnh mục tiêu tuần'
                  : '📅 Khung giờ Thứ Hai (00:00 – 20:00 GMT+7) đang mở'}
              </span>
              <span className="font-mono font-bold shrink-0">
                Còn {editStatus.remainingEdits}/2 lần sửa
              </span>
            </div>
            {editStatus.reason === 'monday' && windowCountdown.isOpen && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-brand-green/20 text-[11px] font-mono tabular-nums text-ink-body">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-brand-amber shrink-0" />
                  <span>Tự động khóa cứng lúc 20:01 tối Thứ Hai</span>
                </span>
                <span className="font-bold text-brand-amber shrink-0">
                  ⏳ Còn {windowCountdown.countdownText}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-brand-magenta/12 border border-brand-magenta/45 text-xs text-ink flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-brand-magenta shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="font-bold text-ink-gold">🔒 Đã chốt mục tiêu tuần</div>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] text-brand-cyan">
                  <Clock className="w-3 h-3 shrink-0" />
                  Mở lại sau: {windowCountdown.countdownText}
                </span>
              </div>
              <p className="text-ink-muted leading-relaxed">
                {editStatus.reason === 'locked_limit'
                  ? 'Bạn đã sử dụng hết 2 lần chỉnh sửa trong ngày Thứ Hai. Hẹn 00:00 Thứ Hai tuần sau hoặc liên hệ Admin Alex nếu cần mở khóa đặc biệt.'
                  : editStatus.reason === 'locked_cutoff'
                  ? 'Đã quá 20:00 tối Thứ Hai (GMT+7) — hệ thống khóa cứng mục tiêu tuần từ 20:01 Thứ Hai đến hết 23:59 Chủ Nhật. Liên hệ Admin Alex nếu cần hỗ trợ đặc biệt.'
                  : 'Mục tiêu Step Base & Hệ tuần chỉ mở chỉnh sửa từ 00:00 đến 20:00 Thứ Hai (GMT+7) và khóa cứng đến hết Chủ Nhật. Liên hệ Admin Alex nếu bạn có tình huống đặc biệt.'}
              </p>
            </div>
          </div>
        )}

        {/* Avatar & Summary Row */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-line">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar user={{ ...member, avatarUrl }} size="lg" showRing />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink truncate">{member.name}</div>
              <div className="text-xs text-ink-muted font-mono tabular-nums">
                Hiện tại: {member.week1Capacity.toLocaleString()} {t.weather.stepsUnit}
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
            className="min-h-[40px] px-3 rounded-lg bg-surface-sub border border-line hover:border-brand-cyan text-xs text-ink-body cursor-pointer whitespace-nowrap"
          >
            Đổi Avatar
          </button>
        </div>

        {/* Step Base ±15% Anchor Input */}
        <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="weekly-step-base" className="font-semibold text-ink-gold">
              Step Base tuần {localTime.isoWeekLabel}
            </label>
            <span className="font-mono text-brand-cyan">
              {flexRange.isUnlimited ? 'Admin: Không giới hạn' : `Biên độ ±${flexRange.flexPct}%`}
            </span>
          </div>

          <input
            id="weekly-step-base"
            type="number"
            inputMode="numeric"
            disabled={!editStatus.canEdit}
            min={flexRange.minAllowed}
            max={flexRange.maxAllowed}
            step={100}
            value={baseStepsStr}
            onChange={(e) => {
              setBaseStepsStr(e.target.value);
              setErrorMsg('');
            }}
            className="w-full min-h-[46px] px-4 rounded-xl bg-surface-card border border-line focus:border-brand-cyan disabled:opacity-55 focus:outline-none text-lg font-mono font-bold tabular-nums text-ink"
          />

          <p className="text-[11px] text-ink-muted leading-relaxed font-mono">
            {loadingPrevAvg
              ? 'Đang tải trung bình bước tuần trước...'
              : flexRange.isUnlimited
              ? `Tuần trước TB: ${flexRange.prevWeekAvg.toLocaleString()} bước/ngày → Admin đã mở biên độ tự do (tối thiểu 1,000 bước).`
              : `Tuần trước TB: ${flexRange.prevWeekAvg.toLocaleString()} bước/ngày → Tuần này được chọn từ ${flexRange.minAllowed.toLocaleString()} đến ${flexRange.maxAllowed.toLocaleString()} bước (±${flexRange.flexPct}%).`}
          </p>
        </div>

        {/* 4 Competitive Tiers */}
        <div className="space-y-2">
          {TIER_ORDER.map((tid) => {
            const tierCfg = TIER_CONFIGS[tid];
            const copy = t.tiers[tid];
            const active = selectedTier === tid;

            return (
              <button
                key={tid}
                type="button"
                disabled={!editStatus.canEdit}
                onClick={() => handleSelectTier(tid)}
                style={active ? { borderColor: tierCfg.accentColor } : undefined}
                className={`w-full p-3.5 rounded-xl border text-left transition-all ${
                  editStatus.canEdit ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'
                } ${
                  active
                    ? 'bg-surface-sub'
                    : 'bg-surface-sub/55 border-line hover:border-line-strong'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Zap style={{ color: tierCfg.accentColor }} className="w-4 h-4 shrink-0" />
                    <span className="text-sm font-bold text-ink">{copy.name}</span>
                    <span className="text-xs font-mono text-ink-muted">({copy.range})</span>
                  </div>
                  <span style={{ color: tierCfg.accentColor }} className="text-xs font-mono font-bold">
                    {copy.bonusLabel}
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-muted">{copy.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Growth Fine-Tuning Slider */}
        <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-ink-muted">
              {t.tiers[selectedTier].name} ({cfg.minPct}% – +{cfg.maxPct}%)
            </span>
            <span style={{ color: cfg.accentColor }} className="font-mono font-bold tabular-nums">
              +{growthPct.toFixed(1)}%
            </span>
          </div>
          <input
            type="range"
            disabled={!editStatus.canEdit}
            min={cfg.minPct}
            max={cfg.maxPct}
            step={0.5}
            value={growthPct}
            onChange={(e) => setGrowthPct(parseFloat(e.target.value))}
            className="w-full accent-[#00ADE3] cursor-pointer disabled:opacity-50"
          />
          <div className="pt-1 flex items-center justify-between text-xs font-mono tabular-nums text-ink-body">
            <span>
              Base {Math.max(1000, numericBase).toLocaleString()} × (1 + {growthPct.toFixed(1)}%)
            </span>
            <span className="text-ink-gold font-semibold">
              {t.weather.todayTarget}: {projectedToday.toLocaleString()}
            </span>
          </div>
        </div>

        {errorMsg && <p className="text-xs font-medium text-brand-magenta">{errorMsg}</p>}

        <button
          type="button"
          disabled={!editStatus.canEdit || !isBaseInRange || saving}
          onClick={handleSave}
          className="w-full min-h-[48px] rounded-xl bg-brand-amber hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed text-white dark:text-[#0F1115] font-bold text-sm cursor-pointer"
        >
          {saving
            ? 'Đang lưu lên Cloud...'
            : editStatus.canEdit
            ? t.modals.saveTierBtn
            : '🔒 Đã chốt mục tiêu tuần'}
        </button>
      </div>
    </ModalShell>
  );
};

/**
 * 5. Smart Zalo & System Share Preview Modal (.PNG Card Export, Auto-Clipboard & 3 Quick Actions)
 */
export const ShareModal: React.FC<{
  t: Translations;
  payload: SharePayload;
  onClose: () => void;
}> = ({ t, payload, onClose }) => {
  const [copiedToClipboard, setCopiedToClipboard] = useState<boolean>(
    Boolean(payload.copiedToClipboard)
  );
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'copy' | 'system' | null>(null);

  useEffect(() => {
    setCopiedToClipboard(Boolean(payload.copiedToClipboard));
    setStatusFeedback(null);
  }, [payload]);

  const resolvePngBlob = async (): Promise<Blob | null> => {
    if (payload.pngBlob) return payload.pngBlob;
    if (payload.imageDataUrl) {
      const res = await fetch(payload.imageDataUrl);
      return res.blob();
    }
    return null;
  };

  const handleCopyAgain = async () => {
    setBusyAction('copy');
    try {
      const blob = await resolvePngBlob();
      if (!blob) return;
      const { copyPngBlobToClipboard } = await import('../utils/shareOneTap');
      const ok = await copyPngBlobToClipboard(blob);
      setCopiedToClipboard(ok);
      setStatusFeedback(
        ok
          ? '✅ Đã Copy ảnh vào bộ nhớ tạm — Mở Zalo và nhấn Ctrl + V để dán ngay!'
          : 'Trình duyệt không cấp quyền Clipboard. Bạn hãy dùng nút Tải ảnh (.PNG) nhé.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPng = async () => {
    const fileName = payload.fileName || 'TheWalkingWacom_Card.png';
    if (payload.pngBlob) {
      const { downloadPngBlob } = await import('../utils/shareOneTap');
      downloadPngBlob(payload.pngBlob, fileName);
      setStatusFeedback('⬇️ Đã tải ảnh thành tích .PNG về máy!');
      return;
    }
    if (!payload.imageDataUrl) return;
    const link = document.createElement('a');
    link.href = payload.imageDataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setStatusFeedback('⬇️ Đã tải ảnh thành tích .PNG về máy!');
  };

  const handleSystemShare = async () => {
    setBusyAction('system');
    try {
      const blob = await resolvePngBlob();
      if (!blob) return;
      const { sharePngViaSystemSheet } = await import('../utils/shareOneTap');
      const outcome = await sharePngViaSystemSheet(
        blob,
        payload.fileName || 'TheWalkingWacom_Card.png'
      );
      if (outcome === 'shared') {
        setStatusFeedback('📤 Đã mở Bảng Share Hệ Thống!');
      } else if (outcome === 'cancelled') {
        setStatusFeedback('Đã đóng Bảng Share Hệ Thống.');
      } else {
        setStatusFeedback(
          'Trình duyệt máy tính này không hỗ trợ Bảng Share file. Hãy dán trực tiếp (Ctrl + V) vào Zalo hoặc Microsoft Teams!'
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <ModalShell
      title={t.modals.shareModalTitle}
      subtitle="Chia sẻ nhanh ảnh .PNG sắc nét vào nhóm Zalo / Microsoft Teams"
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Crisp .PNG Preview */}
        {payload.imageDataUrl && (
          <div className="rounded-xl overflow-hidden border border-line bg-surface-sub p-1.5">
            <img
              src={payload.imageDataUrl}
              alt="Xem trước ảnh chia sẻ .PNG"
              loading="lazy"
              decoding="async"
              className="w-full max-h-72 object-contain rounded-lg mx-auto"
            />
          </div>
        )}

        {/* Green Clipboard Auto-Copy Confirmation Badge */}
        {copiedToClipboard ? (
          <div className="p-3 rounded-xl bg-brand-green/14 border border-brand-green/45 flex items-start gap-2.5 text-xs text-brand-green font-medium leading-relaxed">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              ✅ Đã tự động Copy ảnh vào bộ nhớ tạm — Chỉ cần vào nhóm Zalo bấm{' '}
              <strong className="font-mono">Ctrl + V</strong> để gửi ngay!
            </span>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-surface-sub border border-line flex items-center justify-between gap-2.5 text-xs text-ink-body">
            <span>Trình duyệt cần bạn bấm để Copy ảnh vào bộ nhớ tạm:</span>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleCopyAgain}
              className="min-h-[34px] px-3 rounded-lg bg-brand-green text-white dark:text-[#0F1115] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy ảnh</span>
            </button>
          </div>
        )}

        {/* 3 Quick Action Buttons */}
        <div className="space-y-2.5">
          {/* 1. Open Zalo Web / PC */}
          <a
            href="https://chat.zalo.me/"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#0068FF] hover:opacity-95 text-white font-bold text-sm flex items-center justify-center gap-2 transition-opacity"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>💬 Mở Zalo Web / PC</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
          </a>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* 2. Download .PNG */}
            <button
              type="button"
              onClick={() => {
                handleDownloadPng().catch(() => {});
              }}
              className="w-full min-h-[44px] px-4 rounded-xl bg-brand-green/15 hover:bg-brand-green/25 border border-brand-green/45 text-brand-green font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>⬇️ Tải ảnh (.PNG)</span>
            </button>

            {/* 3. System Share Sheet (Teams / Outlook) */}
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                handleSystemShare().catch(() => {});
              }}
              className="w-full min-h-[44px] px-4 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-ink font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
            >
              <Share2 className="w-4 h-4 text-brand-cyan shrink-0" />
              <span>
                {busyAction === 'system' ? 'Đang mở...' : '📤 Bảng Share Hệ Thống'}
              </span>
            </button>
          </div>
        </div>

        {statusFeedback && (
          <p className="text-xs text-center text-brand-cyan font-medium">{statusFeedback}</p>
        )}
      </div>
    </ModalShell>
  );
};
