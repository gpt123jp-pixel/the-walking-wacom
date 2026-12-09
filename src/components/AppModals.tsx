import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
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
  getMonthlyFrozenCount,
  getStepBaseFlexRange,
  getWeeklyEditStatus,
  LocalTimeInfo,
  TIER_CONFIGS,
  TIER_ORDER,
} from '../utils/scoring';
import { shareOneTapToZaloTeams } from '../utils/shareOneTap';
import { PWAInstallButton } from './PWAInstallButton';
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
 * 1. Personal Profile Modal (Opened via Home Header Profile Badge — replaces `+` button)
 */
export const ProfileModal: React.FC<{
  t: Translations;
  member: Member;
  todayDateKey: string;
  onClose: () => void;
  onUpdateAvatar: (avatarUrl: string) => Promise<void>;
  onLinkGoogle: () => Promise<void>;
  onUpdatePin: (newPinHash: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}> = ({
  t,
  member,
  todayDateKey,
  onClose,
  onUpdateAvatar,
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
        <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-[#0F1115] border border-[#262A34]">
          <div className="flex items-center gap-3.5 min-w-0">
            <MemberAvatar member={{ ...member, avatarUrl }} size={54} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-bold text-[#F2F4F8] truncate">{member.name}</span>
                {member.accessRole === 'admin' && (
                  <span className="text-[10px] font-mono font-bold text-[#E10E75]">ADMIN</span>
                )}
              </div>
              <div className="text-xs font-mono text-[#9AA3B5] mt-0.5">
                Base {member.week1Capacity.toLocaleString()} · {t.tiers[member.currentTier].name}
              </div>
              <div className="text-[11px] font-mono text-[#00ADE3] mt-0.5">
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
            className="min-h-[40px] px-3 rounded-xl bg-[#171A21] hover:border-[#00ADE3] border border-[#262A34] text-xs font-medium text-[#F2F4F8] flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5 text-[#00ADE3]" />
            <span>{savingAvatar ? '...' : 'Đổi ảnh'}</span>
          </button>
        </div>

        {avatarKB && (
          <div className="text-[11px] font-mono text-[#8FC341] -mt-3 px-1">
            Ảnh nén chuẩn 240×240px JPEG ({avatarKB} KB)
          </div>
        )}

        {/* Multi-device Google Sync */}
        <div className="p-4 rounded-2xl bg-[#0F1115] border border-[#262A34] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F9E8C4]">
              <ShieldCheck className="w-4 h-4 text-[#8FC341]" />
              <span>Đồng bộ đa thiết bị (Google)</span>
            </div>
            <span
              className={`text-[11px] font-mono font-semibold ${
                member.googleEmail ? 'text-[#8FC341]' : 'text-[#9AA3B5]'
              }`}
            >
              {member.googleEmail ? 'Đã liên kết' : 'Chưa liên kết'}
            </span>
          </div>
          <p className="text-xs text-[#9AA3B5] leading-relaxed">
            {member.googleEmail
              ? `Đang liên kết với ${member.googleEmail}. Khi đổi điện thoại, bấm "Đăng nhập nhanh bằng Google" để vào ngay tài khoản này.`
              : 'Liên kết tài khoản Google để đăng nhập 1 chạm trên điện thoại mới hoặc máy tính.'}
          </p>
          <button
            type="button"
            disabled={linkingGoogle}
            onClick={handleGoogleLink}
            className="w-full min-h-[42px] px-4 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#00ADE3]/45 text-xs font-semibold text-[#00ADE3] flex items-center justify-center gap-2 cursor-pointer"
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
          className="p-4 rounded-2xl bg-[#0F1115] border border-[#262A34] space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F9E8C4]">
              <KeyRound className="w-4 h-4 text-[#F9D00E]" />
              <span>Mã PIN 4 số bảo vệ tài khoản</span>
            </div>
            <span className="text-[11px] font-mono text-[#9AA3B5]">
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
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#171A21] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-base font-mono tracking-[0.35em] text-center text-[#F2F4F8]"
            />
            <button
              type="submit"
              disabled={savingPin || !isValidPinFormat(newPin)}
              className="min-h-[44px] px-4 rounded-xl bg-[#F9D00E] hover:bg-[#FFE047] disabled:opacity-45 text-[#0F1115] font-bold text-xs cursor-pointer whitespace-nowrap"
            >
              {savingPin ? '...' : 'Lưu PIN'}
            </button>
          </div>
        </form>

        {feedback && (
          <div className="text-xs font-medium text-[#8FC341] bg-[#8FC341]/10 border border-[#8FC341]/30 rounded-xl px-3.5 py-2.5">
            {feedback}
          </div>
        )}

        {/* PWA Home Screen Install Button */}
        <PWAInstallButton />

        {/* Sign Out */}
        <div className="pt-2 border-t border-[#262A34]">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#E10E75]/15 hover:bg-[#E10E75]/25 border border-[#E10E75]/45 text-xs font-bold text-[#F2F4F8] flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#E10E75]" />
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
        <div className="p-3.5 rounded-xl bg-[#0F1115] border border-[#00ADE3]/35 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#9AA3B5]">Hạn mức tự duyệt trong tháng ({monthKey}):</span>
            <span className="font-mono font-bold text-[#00ADE3]">
              Đã dùng {usedInMonth} / {quota} ngày
            </span>
          </div>
          <div className={willAutoApprove ? 'text-[#8FC341]' : 'text-[#F9D00E]'}>
            {willAutoApprove
              ? `Trong hạn mức (${dates.length} ngày) → Hệ thống tự động kích hoạt ngay!`
              : `Vượt hạn mức ${quota} ngày/tháng → Yêu cầu sẽ gửi tới Admin Alex phê duyệt.`}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#9AA3B5] mb-1.5">Từ ngày</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#0F1115] border border-[#262A34] text-base sm:text-sm font-mono text-[#F2F4F8]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#9AA3B5] mb-1.5">Đến ngày</label>
            <input
              type="date"
              min={startDate}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#0F1115] border border-[#262A34] text-base sm:text-sm font-mono text-[#F2F4F8]"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#9AA3B5]">Lý do nghỉ phép</label>
          <div className="flex flex-wrap gap-1.5">
            {FREEZE_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className={`min-h-[40px] px-3 rounded-lg border text-xs cursor-pointer ${
                  reason === preset
                    ? 'bg-[#00ADE3]/15 border-[#00ADE3] text-[#00ADE3] font-semibold'
                    : 'bg-[#0F1115] border-[#262A34] text-[#9AA3B5]'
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
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-base sm:text-sm text-[#F2F4F8]"
          />
        </div>

        {member.frozenDates && member.frozenDates.length > 0 && (
          <div className="text-[11px] font-mono text-[#9AA3B5]">
            Các ngày đang đóng băng: {member.frozenDates.slice(-5).join(', ')}
          </div>
        )}

        {errorMsg && <p className="text-xs text-[#E10E75]">{errorMsg}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] rounded-xl bg-[#00ADE3] hover:bg-[#19BCEF] disabled:opacity-50 text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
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
                240×240px JPEG · {avatarKB} KB
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7">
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
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-base sm:text-sm text-[#F2F4F8]"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-[#9AA3B5] mb-1.5">
              PIN khởi tạo (4 số)
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="1234"
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-base font-mono tracking-[0.3em] text-center text-[#F2F4F8]"
            />
          </div>
        </div>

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

        <div>
          <label className="block text-xs font-medium text-[#9AA3B5] mb-2">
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
                  <div className="mt-1 text-xs font-mono text-[#8FC341]">{copy.bonusLabel}</div>
                </button>
              );
            })}
          </div>
        </div>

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

  // On-demand fetch of member's previous week average (excluding frozen days)
  useEffect(() => {
    let cancelled = false;
    setLoadingPrevAvg(true);
    fetchMemberDailyLogsHistory({
      userId: member.id,
      baseSteps: member.week1Capacity,
      currentIsoWeek: localTime.isoWeek,
      currentIsoYear: localTime.isoYear,
      frozenDates: member.frozenDates,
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
    member.frozenDates,
    member.joinedAtDate,
    localTime.isoWeek,
    localTime.isoYear,
  ]);

  const flexRange = useMemo(
    () => getStepBaseFlexRange(member, fetchedPrevAvg ?? undefined),
    [member, fetchedPrevAvg]
  );

  const editStatus = useMemo(() => getWeeklyEditStatus(member, localTime), [member, localTime]);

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
      subtitle="Điều chỉnh Step Base (±15% so với TB tuần trước) & Hệ tuần vào Thứ Hai (tối đa 2 lần/tuần)."
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Monday Edit Window Status Banner */}
        {editStatus.canEdit ? (
          <div className="p-3 rounded-xl bg-[#8FC341]/10 border border-[#8FC341]/35 text-xs text-[#8FC341] flex items-center justify-between gap-2">
            <span>
              {editStatus.reason === 'admin_unlocked'
                ? '🔓 Admin Alex đã mở khóa sửa mục tiêu tuần cho bạn'
                : editStatus.reason === 'rookie'
                ? '🌱 Tân binh 3 ngày đầu — được phép tinh chỉnh mục tiêu tuần'
                : '📅 Khung giờ Thứ Hai (00:00–23:59) đang mở'}
            </span>
            <span className="font-mono font-bold shrink-0">
              Còn {editStatus.remainingEdits}/2 lần sửa
            </span>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-[#E10E75]/12 border border-[#E10E75]/45 text-xs text-[#F2F4F8] flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#E10E75] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-[#F9E8C4]">🔒 Đã chốt mục tiêu tuần</div>
              <p className="text-[#9AA3B5] leading-relaxed">
                {editStatus.reason === 'locked_limit'
                  ? 'Bạn đã sử dụng hết 2 lần chỉnh sửa trong tuần này. Hẹn Thứ Hai tuần sau hoặc liên hệ Admin Alex nếu cần mở khóa đặc biệt.'
                  : 'Mục tiêu Step Base & Hệ tuần chỉ mở chỉnh sửa vào Thứ Hai (00:00–23:59). Liên hệ Admin Alex nếu bạn có tình huống đặc biệt cần mở khóa.'}
              </p>
            </div>
          </div>
        )}

        {/* Avatar & Summary Row */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#262A34]">
          <div className="flex items-center gap-3 min-w-0">
            <MemberAvatar member={{ ...member, avatarUrl }} size={44} />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#F2F4F8] truncate">{member.name}</div>
              <div className="text-xs text-[#9AA3B5] font-mono tabular-nums">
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
            className="min-h-[40px] px-3 rounded-lg bg-[#0F1115] border border-[#262A34] hover:border-[#00ADE3] text-xs text-[#D5DCE8] cursor-pointer whitespace-nowrap"
          >
            Đổi Avatar
          </button>
        </div>

        {/* Step Base ±15% Anchor Input */}
        <div className="p-4 rounded-xl bg-[#0F1115] border border-[#262A34] space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="weekly-step-base" className="font-semibold text-[#F9E8C4]">
              Step Base tuần {localTime.isoWeekLabel}
            </label>
            <span className="font-mono text-[#00ADE3]">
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
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#171A21] border border-[#262A34] focus:border-[#00ADE3] disabled:opacity-55 focus:outline-none text-lg font-mono font-bold tabular-nums text-[#F2F4F8]"
          />

          <p className="text-[11px] text-[#9AA3B5] leading-relaxed font-mono">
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
                    ? 'bg-[#0F1115]'
                    : 'bg-[#0F1115]/45 border-[#262A34] hover:border-[#3A4152]'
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

        {/* Growth Fine-Tuning Slider */}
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
            disabled={!editStatus.canEdit}
            min={cfg.minPct}
            max={cfg.maxPct}
            step={0.5}
            value={growthPct}
            onChange={(e) => setGrowthPct(parseFloat(e.target.value))}
            className="w-full accent-[#00ADE3] cursor-pointer disabled:opacity-50"
          />
          <div className="pt-1 flex items-center justify-between text-xs font-mono tabular-nums text-[#D5DCE8]">
            <span>
              Base {Math.max(1000, numericBase).toLocaleString()} × (1 + {growthPct.toFixed(1)}%)
            </span>
            <span className="text-[#F9E8C4] font-semibold">
              {t.weather.todayTarget}: {projectedToday.toLocaleString()}
            </span>
          </div>
        </div>

        {errorMsg && <p className="text-xs font-medium text-[#E10E75]">{errorMsg}</p>}

        <button
          type="button"
          disabled={!editStatus.canEdit || !isBaseInRange || saving}
          onClick={handleSave}
          className="w-full min-h-[48px] rounded-xl bg-[#F9D00E] hover:bg-[#FFE047] disabled:opacity-45 disabled:cursor-not-allowed text-[#0F1115] font-bold text-sm cursor-pointer"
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
 * 5. Open Share Modal (Zalo / Microsoft Teams + Optional Achievement PNG)
 */
export const ShareModal: React.FC<{
  t: Translations;
  payload: SharePayload;
  onClose: () => void;
}> = ({ t, payload, onClose }) => {
  const [copiedTarget, setCopiedTarget] = useState<'zalo' | 'teams' | null>(null);
  const [oneTapFeedback, setOneTapFeedback] = useState<string | null>(null);
  const [sharingOneTap, setSharingOneTap] = useState(false);

  const buildShareText = (platform: 'zalo' | 'teams') => {
    const header = platform === 'zalo' ? `[The Walking Wacom]` : `**The Walking Wacom**`;
    const lines = [
      `${header} ${payload.title}`,
      payload.highlight ? `${payload.highlight}` : '',
      payload.summary,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleOneTapShare = async () => {
    setSharingOneTap(true);
    try {
      const res = await shareOneTapToZaloTeams({
        payload,
        canvas: payload.canvas,
        fileName: payload.fileName,
      });
      setOneTapFeedback(res.message);
    } finally {
      setSharingOneTap(false);
    }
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
    link.download = payload.fileName || `TheWalkingWacom_Card.png`;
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

        <button
          type="button"
          disabled={sharingOneTap}
          onClick={handleOneTapShare}
          className="w-full min-h-[48px] px-4 rounded-xl bg-[#8FC341] hover:bg-[#9FD351] disabled:opacity-50 text-[#0F1115] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
          <span>
            {sharingOneTap
              ? 'Đang tạo ảnh .PNG...'
              : 'Chia sẻ 1 chạm kèm ảnh .PNG (Zalo / Teams)'}
          </span>
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleCopy('zalo')}
            className="min-h-[44px] px-4 rounded-xl bg-[#00ADE3] hover:bg-[#19BCEF] text-[#0F1115] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            {copiedTarget === 'zalo' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{t.modals.copyForZalo}</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopy('teams')}
            className="min-h-[44px] px-4 rounded-xl bg-[#E10E75] hover:bg-[#F12286] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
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

        {oneTapFeedback && (
          <p className="text-xs text-center text-[#8FC341] font-medium">{oneTapFeedback}</p>
        )}

        {copiedTarget && (
          <p className="text-xs text-center text-[#8FC341] font-medium">{t.modals.copiedSuccess}</p>
        )}
      </div>
    </ModalShell>
  );
};
