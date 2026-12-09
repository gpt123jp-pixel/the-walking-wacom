import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Cloud,
  Download,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Shield,
  Sliders,
  Snowflake,
  Square,
  Trash2,
  Unlock,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ANOMALY_PCT_THRESHOLD,
  ANOMALY_STEPS_THRESHOLD,
  MAX_DAILY_STEPS,
  MIN_BASE_STEPS,
} from '../config/gameRules';
import { Translations } from '../i18n/translations';
import { isProtectedRootAlexMember } from '../lib/firestoreSync';
import { AccessRole, FreezeRequest, Member, WeatherData } from '../types/wacom';
import { hashPin, isValidPinFormat } from '../utils/deviceAuth';
import {
  calculateMemberTodayBreakdown,
  expandDateRange,
  formatJoinedDateDDMMYYYY,
  getDaysSinceJoined,
  getMonthlyFrozenCount,
  getTodayTargetSteps,
  isMemberFrozenOnDate,
  isRookieGracePeriod,
} from '../utils/scoring';
import { MemberAvatar } from './WacomLogo';

export interface AdminConsoleModalProps {
  t: Translations;
  members: Member[];
  activeMember: Member | null;
  weather: WeatherData;
  todayDateKey: string;
  currentWeekKey: string;
  syncStatus: 'connecting' | 'live' | 'error';
  syncError: string | null;
  onClose: () => void;
  onOpenAddMember: () => void;
  onSeedCloud: () => Promise<void>;
  onSwitchMember: (memberId: string) => void;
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
  onAdminResetPin: (memberId: string, newPinHash: string) => Promise<void>;
  onAdminSaveSpecialLimits: (
    memberId: string,
    patch: {
      customFreezeQuota?: number;
      customBaseFlexPct?: number;
      adminUnlockedWeekKey?: string;
      weeklyEditCount?: number;
    }
  ) => Promise<void>;
  onAdminSetFreezeDates: (memberId: string, nextFrozenDates: string[]) => Promise<void>;
  onAdminReviewFreezeRequest: (
    member: Member,
    request: FreezeRequest,
    approve: boolean
  ) => Promise<void>;
  onAdminEditTodaySteps: (member: Member, newSteps: number) => Promise<void>;
  onExportBackupJson: () => Promise<void>;
  onResetSingleMember: (member: Member) => Promise<void>;
  onResetGlobalSeason: (options: { deleteMoments: boolean }) => Promise<void>;
  onDeleteMembers: (membersToDelete: Member[]) => Promise<void>;
  onResetToOnboarding: () => void;
}

type AdminSection = 'members' | 'freeze' | 'season';

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

const FLEX_OPTIONS = [
  { value: 15, label: '±15% (Mặc định)' },
  { value: 30, label: '±30%' },
  { value: 50, label: '±50%' },
  { value: 100, label: 'Tự do (Không giới hạn)' },
];

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({
  t,
  members,
  activeMember,
  weather,
  todayDateKey,
  currentWeekKey,
  syncStatus,
  syncError,
  onClose,
  onOpenAddMember,
  onSeedCloud,
  onSwitchMember,
  onAdminUpdateMember,
  onAdminResetPin,
  onAdminSaveSpecialLimits,
  onAdminSetFreezeDates,
  onAdminReviewFreezeRequest,
  onAdminEditTodaySteps,
  onExportBackupJson,
  onResetSingleMember,
  onResetGlobalSeason,
  onDeleteMembers,
  onResetToOnboarding,
}) => {
  const [section, setSection] = useState<AdminSection>('members');
  const [searchQuery, setSearchQuery] = useState('');

  // Multi-select & Swipe state
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [swipedMemberId, setSwipedMemberId] = useState<string | null>(null);

  // Inline Quick Edit Today's Steps (Admin Alex quick correction)
  const [stepEditTarget, setStepEditTarget] = useState<Member | null>(null);
  const [stepEditValue, setStepEditValue] = useState('');
  const [savingStepEdit, setSavingStepEdit] = useState(false);

  // Inline Role/Stats Editor
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<AccessRole>('member');
  const [editBaseSteps, setEditBaseSteps] = useState('5000');
  const [editPts, setEditPts] = useState('0');
  const [editStreak, setEditStreak] = useState('0');
  const [editShields, setEditShields] = useState('2');
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline PIN Reset
  const [pinResetTarget, setPinResetTarget] = useState<Member | null>(null);
  const [pinResetValue, setPinResetValue] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Admin Direct Freeze Form
  const [freezeTargetId, setFreezeTargetId] = useState<string>(members[0]?.id || '');
  const [freezeStart, setFreezeStart] = useState<string>(todayDateKey);
  const [freezeEnd, setFreezeEnd] = useState<string>(todayDateKey);
  const [savingFreeze, setSavingFreeze] = useState(false);

  // Global Season Reset & Backup
  const [resetKeyword, setResetKeyword] = useState('');
  const [deleteMomentsOnReset, setDeleteMomentsOnReset] = useState(false);
  const [runningGlobalReset, setRunningGlobalReset] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);

  // Misc async states
  const [seedingCloud, setSeedingCloud] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const monthKey = todayDateKey.slice(0, 7);

  const pendingFreezeList = useMemo(() => {
    const items: Array<{ member: Member; req: FreezeRequest }> = [];
    for (const m of members) {
      for (const req of m.pendingFreezeRequests || []) {
        if (req.status === 'pending') {
          items.push({ member: m, req });
        }
      }
    }
    return items;
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.accessRole || 'member').toLowerCase().includes(q)
    );
  }, [members, searchQuery]);

  const deletableVisibleMembers = useMemo(
    () => filteredMembers.filter((m) => !isProtectedRootAlexMember(m)),
    [filteredMembers]
  );

  const allDeletableSelected =
    deletableVisibleMembers.length > 0 &&
    deletableVisibleMembers.every((m) => selectedIds.includes(m.id));

  const toggleSelectOne = (member: Member) => {
    if (isProtectedRootAlexMember(member)) return;
    setSelectedIds((prev) =>
      prev.includes(member.id) ? prev.filter((id) => id !== member.id) : [...prev, member.id]
    );
  };

  const handleToggleSelectAll = () => {
    if (allDeletableSelected) {
      setSelectedIds([]);
    } else {
      setMultiSelectMode(true);
      setSelectedIds(deletableVisibleMembers.map((m) => m.id));
    }
  };

  const openStepEditorFor = (m: Member) => {
    setSwipedMemberId(null);
    setPinResetTarget(null);
    setEditingMemberId(null);
    setStepEditTarget(m);
    setStepEditValue(String(m.todaySteps || 0));
  };

  const handleSaveStepEdit = async () => {
    if (!stepEditTarget) return;
    const parsed = Math.max(
      0,
      Math.min(MAX_DAILY_STEPS, parseInt(stepEditValue.replace(/[^0-9]/g, ''), 10) || 0)
    );
    setSavingStepEdit(true);
    try {
      await onAdminEditTodaySteps(stepEditTarget, parsed);
      setStepEditTarget(null);
      setStepEditValue('');
    } finally {
      setSavingStepEdit(false);
    }
  };

  const stepEditPreview = useMemo(() => {
    if (!stepEditTarget) return null;
    const parsed = Math.max(
      0,
      Math.min(MAX_DAILY_STEPS, parseInt(stepEditValue.replace(/[^0-9]/g, ''), 10) || 0)
    );
    const targetSteps = getTodayTargetSteps(stepEditTarget, weather);
    const activeMembers = members.filter((m) => !isMemberFrozenOnDate(m, todayDateKey));
    const passedCount = activeMembers.filter((m) => {
      const mTarget = getTodayTargetSteps(m, weather);
      const mSteps = m.id === stepEditTarget.id ? parsed : m.todaySteps;
      return mSteps >= mTarget;
    }).length;
    const projectedTeamRate = activeMembers.length > 0 ? passedCount / activeMembers.length : 0;
    const breakdown = calculateMemberTodayBreakdown(
      stepEditTarget,
      weather,
      projectedTeamRate,
      parsed,
      stepEditTarget.todaySubmittedHour ?? 18,
      0,
      todayDateKey
    );
    return { parsed, targetSteps, breakdown };
  }, [stepEditTarget, stepEditValue, weather, members, todayDateKey]);

  const openEditorFor = (m: Member) => {
    setSwipedMemberId(null);
    setPinResetTarget(null);
    setStepEditTarget(null);
    setEditingMemberId(m.id);
    setEditRole(m.accessRole || (m.isAdmin ? 'admin' : 'member'));
    setEditBaseSteps(String(m.week1Capacity));
    setEditPts(String(m.baseCareerPts));
    setEditStreak(String(m.streakDays));
    setEditShields(String(m.shieldsRemaining));
  };

  const editingTargetMember = members.find((m) => m.id === editingMemberId) || null;
  const editingTargetIsRootAlex = editingTargetMember
    ? isProtectedRootAlexMember(editingTargetMember)
    : false;

  const handleSaveMemberEdit = async () => {
    if (!editingMemberId) return;
    setSavingEdit(true);
    try {
      await onAdminUpdateMember(editingMemberId, {
        accessRole: editingTargetIsRootAlex ? 'admin' : editRole,
        week1Capacity: Math.max(MIN_BASE_STEPS, parseInt(editBaseSteps, 10) || MIN_BASE_STEPS),
        baseCareerPts: Math.max(0, parseInt(editPts, 10) || 0),
        streakDays: Math.max(0, parseInt(editStreak, 10) || 0),
        shieldsRemaining: Math.max(0, parseInt(editShields, 10) || 0),
      });
      setEditingMemberId(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSavePinReset = async (clearPin: boolean) => {
    if (!pinResetTarget) return;
    if (!clearPin && !isValidPinFormat(pinResetValue)) return;
    setSavingPin(true);
    try {
      const nextHash = clearPin ? '' : await hashPin(pinResetValue, pinResetTarget.id);
      await onAdminResetPin(pinResetTarget.id, nextHash);
      setPinResetTarget(null);
      setPinResetValue('');
    } finally {
      setSavingPin(false);
    }
  };

  const handleDirectAdminFreeze = async (addMode: boolean) => {
    const target = members.find((m) => m.id === freezeTargetId) || members[0];
    if (!target) return;
    const rangeDates = expandDateRange(freezeStart, freezeEnd, 31);
    if (rangeDates.length === 0) return;

    setSavingFreeze(true);
    try {
      const existing = new Set(target.frozenDates || []);
      if (addMode) {
        rangeDates.forEach((d) => existing.add(d));
      } else {
        rangeDates.forEach((d) => existing.delete(d));
      }
      await onAdminSetFreezeDates(target.id, Array.from(existing).sort());
    } finally {
      setSavingFreeze(false);
    }
  };

  const handleBackupClick = async () => {
    setExportingBackup(true);
    try {
      await onExportBackupJson();
    } finally {
      setExportingBackup(false);
    }
  };

  const requestResetSingleMember = (member: Member) => {
    setSwipedMemberId(null);
    setConfirmDialog({
      title: `Reset điểm cá nhân · ${member.name}`,
      description: `Đặt lại toàn bộ điểm (totalPts, monthlyPts, currentStreak = 0), xóa lịch sử dailyLogs của riêng ${member.name} và cập nhật ngày gia nhập thành hôm nay (${formatJoinedDateDDMMYYYY(
        todayDateKey
      )}) để hưởng lại 3 ngày đầu miễn trừ điểm.`,
      confirmLabel: 'Xác nhận Reset điểm',
      danger: true,
      onConfirm: async () => {
        await onResetSingleMember(member);
      },
    });
  };

  const requestDeleteSingleMember = (member: Member) => {
    if (isProtectedRootAlexMember(member)) return;
    setConfirmDialog({
      title: `Xóa vĩnh viễn · ${member.name}`,
      description: `Xóa vĩnh viễn tài khoản "${member.name}" khỏi Cloud Firestore (users) cùng toàn bộ lịch sử bước chân (dailyLogs). Hành động này không thể hoàn tác.`,
      confirmLabel: 'Xóa vĩnh viễn',
      danger: true,
      onConfirm: async () => {
        await onDeleteMembers([member]);
        setSwipedMemberId(null);
        setSelectedIds((prev) => prev.filter((id) => id !== member.id));
      },
    });
  };

  const requestBulkDelete = () => {
    const targets = members.filter(
      (m) => selectedIds.includes(m.id) && !isProtectedRootAlexMember(m)
    );
    if (targets.length === 0) return;

    setConfirmDialog({
      title: `Xóa hàng loạt (${targets.length} thành viên)`,
      description: `Hệ thống sẽ chạy Firestore writeBatch xóa vĩnh viễn ${targets.length} thành viên đã chọn cùng toàn bộ dailyLogs liên quan (${targets
        .slice(0, 4)
        .map((m) => m.name)
        .join(', ')}${targets.length > 4 ? ` và ${targets.length - 4} người khác` : ''}). Tài khoản gốc Alex luôn được khóa bảo vệ.`,
      confirmLabel: `Xóa ${targets.length} thành viên`,
      danger: true,
      onConfirm: async () => {
        await onDeleteMembers(targets);
        setSelectedIds([]);
        setMultiSelectMode(false);
      },
    });
  };

  const handleGlobalResetSubmit = async () => {
    if (resetKeyword.trim().toUpperCase() !== 'RESET') return;
    setConfirmDialog({
      title: 'Xác nhận bước cuối: Reset Dữ Liệu Toàn Hội',
      description: `Đặt lại điểm = 0, chuỗi = 0, khiên = 0, xóa ngày đóng băng và đặt ngày gia nhập = hôm nay (${formatJoinedDateDDMMYYYY(
        todayDateKey
      )}) cho toàn bộ ${members.length} thành viên, đồng thời xóa sạch dailyLogs & activityFeed${
        deleteMomentsOnReset ? ' và xóa toàn bộ ảnh Moments' : ' (giữ lại ảnh Moments)'
      }. Danh sách tài khoản, Avatar, PIN, tên và Step Base vẫn được giữ nguyên.`,
      confirmLabel: 'Thực thi Reset Toàn Hội',
      danger: true,
      onConfirm: async () => {
        setRunningGlobalReset(true);
        try {
          await onResetGlobalSeason({ deleteMoments: deleteMomentsOnReset });
          setResetKeyword('');
        } finally {
          setRunningGlobalReset(false);
        }
      },
    });
  };

  const runConfirmAction = async () => {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    try {
      await confirmDialog.onConfirm();
      setConfirmDialog(null);
    } finally {
      setConfirmBusy(false);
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
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quản Trị Hội (Admin Console)"
    >
      <div className="w-full h-full sm:h-[94dvh] sm:max-w-5xl bg-[#171A21] sm:border border-[#262A34] sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* Top Admin Console Bar */}
        <header className="px-4 sm:px-6 py-4 bg-[#0F1115] border-b border-[#262A34] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E10E75]/15 border border-[#E10E75]/40 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-[#E10E75]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-[#F9E8C4] truncate">
                  🛡️ Admin Panel · Quản Trị Hội
                </h2>
                <span
                  className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold whitespace-nowrap ${
                    syncStatus === 'live'
                      ? 'text-[#8FC341]'
                      : syncStatus === 'error'
                      ? 'text-[#E10E75]'
                      : 'text-[#F9D00E]'
                  }`}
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
                  {syncStatus === 'live' ? 'Live Sync' : syncStatus === 'error' ? 'Error' : 'Syncing'}
                </span>
              </div>
              <p className="text-xs text-[#9AA3B5] truncate font-mono">
                Admin gốc: {activeMember?.name} · {members.length} thành viên trên Cloud
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBackupClick}
              disabled={exportingBackup}
              className="hidden md:inline-flex min-h-[42px] px-3.5 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#00ADE3]/45 text-xs font-semibold text-[#00ADE3] items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Xuất Backup toàn bộ dữ liệu Firestore (.JSON)"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{exportingBackup ? 'Đang xuất...' : 'Backup .JSON'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddMember}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#8FC341] hover:bg-[#9FD351] text-[#0F1115] font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">+ Thêm thành viên mới</span>
              <span className="sm:hidden">+ Thêm</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-[#9AA3B5] hover:text-[#F2F4F8] cursor-pointer"
              aria-label="Đóng bảng Admin"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* 3-Tab Sub-Navigation */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#0F1115]/70 border-b border-[#262A34] flex items-center justify-between gap-2 overflow-x-auto shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#171A21] border border-[#262A34] shrink-0">
            <button
              type="button"
              onClick={() => setSection('members')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'members'
                  ? 'bg-[#00ADE3] text-[#0F1115]'
                  : 'text-[#9AA3B5] hover:text-[#F2F4F8]'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Thành viên ({members.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('freeze')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'freeze'
                  ? 'bg-[#F9D00E] text-[#0F1115]'
                  : 'text-[#9AA3B5] hover:text-[#F2F4F8]'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5 shrink-0" />
              <span>
                ❄️ Đóng băng & Giới hạn
                {pendingFreezeList.length > 0 ? ` (${pendingFreezeList.length})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSection('season')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'season'
                  ? 'bg-[#E10E75] text-white'
                  : 'text-[#9AA3B5] hover:text-[#F2F4F8]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Reset & Backup</span>
            </button>
          </div>
        </div>

        {/* Scrollable Workspace */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 pb-28 space-y-5">
          {syncError && (
            <div className="p-3.5 rounded-xl bg-[#E10E75]/10 border border-[#E10E75]/40 text-xs text-[#F2F4F8] font-mono">
              {syncError}
            </div>
          )}

          {/* TAB 1: MEMBERS MANAGEMENT (Quyền 2 & 3) */}
          {section === 'members' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#9AA3B5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên thành viên hoặc vai trò..."
                    className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-base sm:text-sm text-[#F2F4F8]"
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setMultiSelectMode((prev) => {
                        if (prev) setSelectedIds([]);
                        return !prev;
                      });
                      setSwipedMemberId(null);
                    }}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      multiSelectMode
                        ? 'bg-[#00ADE3]/15 border-[#00ADE3] text-[#00ADE3]'
                        : 'bg-[#0F1115] border-[#262A34] text-[#D5DCE8] hover:border-[#3A4152]'
                    }`}
                  >
                    <CheckSquare className="w-4 h-4 shrink-0" />
                    <span>{multiSelectMode ? 'Xong chọn nhiều' : 'Chọn nhiều'}</span>
                  </button>

                  {multiSelectMode && (
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-semibold text-[#F9E8C4] cursor-pointer whitespace-nowrap"
                    >
                      {allDeletableSelected
                        ? 'Bỏ chọn tất cả'
                        : `Chọn tất cả (${deletableVisibleMembers.length})`}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9AA3B5]">
                <span>
                  Mẹo:{' '}
                  <strong className="text-[#D5DCE8]">
                    Chạm giữ (~300ms) và gạt ngang sang trái
                  </strong>{' '}
                  để mở nút Xóa nhanh, hoặc bật{' '}
                  <strong className="text-[#D5DCE8]">Chọn nhiều</strong> để xóa hàng loạt.
                </span>
                <span className="font-mono text-[#8FC341]">
                  🔒 Admin gốc Alex được khóa bảo vệ tuyệt đối
                </span>
              </div>

              {/* Inline Quick Edit Today's Steps Panel (✏️ Sửa bước) */}
              {stepEditTarget && stepEditPreview && (
                <div className="p-4 rounded-2xl bg-[#0F1115] border border-[#8FC341]/55 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#8FC341] flex items-center gap-1.5">
                      <Pencil className="w-4 h-4" />
                      <span>
                        ✏️ Sửa nhanh số bước hôm nay · {stepEditTarget.name}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStepEditTarget(null);
                        setStepEditValue('');
                      }}
                      className="text-xs text-[#9AA3B5] hover:text-white cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#9AA3B5]">
                    <span>
                      Hiện tại:{' '}
                      <strong className="text-[#F2F4F8]">
                        {stepEditTarget.todaySteps.toLocaleString()} bước
                      </strong>
                    </span>
                    <span>
                      Target hôm nay:{' '}
                      <strong className="text-[#F9E8C4]">
                        {stepEditPreview.targetSteps.toLocaleString()} bước
                      </strong>
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={200000}
                      value={stepEditValue}
                      onChange={(e) => setStepEditValue(e.target.value)}
                      placeholder="Nhập số bước chính xác (vd: 3621)"
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#171A21] border border-[#262A34] focus:border-[#8FC341] focus:outline-none text-base font-mono font-bold tabular-nums text-[#F2F4F8]"
                    />
                    <button
                      type="button"
                      disabled={savingStepEdit}
                      onClick={handleSaveStepEdit}
                      className="min-h-[44px] px-4 rounded-xl bg-[#8FC341] hover:bg-[#9FD351] disabled:opacity-50 text-[#0F1115] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {savingStepEdit ? 'Đang tính lại PTS...' : 'Lưu bước & Tính lại PTS'}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#171A21] border border-[#262A34] text-xs font-mono tabular-nums">
                    <span className="text-[#9AA3B5]">
                      Tính lại % Target:{' '}
                      <strong
                        className={
                          stepEditPreview.breakdown.passed ? 'text-[#8FC341]' : 'text-[#F9D00E]'
                        }
                      >
                        {stepEditPreview.breakdown.percent}%{' '}
                        {stepEditPreview.breakdown.passed ? '(PASS)' : '(Chưa đạt)'}
                      </strong>
                    </span>
                    <span className="text-[#9AA3B5]">
                      Điểm PTS hôm nay:{' '}
                      <strong className="text-[#00ADE3]">
                        {stepEditPreview.breakdown.totalTodayPts >= 0 ? '+' : ''}
                        {stepEditPreview.breakdown.totalTodayPts} PTS
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Inline PIN Reset Panel */}
              {pinResetTarget && (
                <div className="p-4 rounded-2xl bg-[#0F1115] border border-[#F9D00E]/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F9D00E] flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4" />
                      <span>Đặt lại Mã PIN 4 số cho {pinResetTarget.name}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPinResetTarget(null);
                        setPinResetValue('');
                      }}
                      className="text-xs text-[#9AA3B5] hover:text-white cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={pinResetValue}
                      onChange={(e) =>
                        setPinResetValue(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="Nhập 4 số PIN mới (vd: 2026)"
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#171A21] border border-[#262A34] focus:border-[#F9D00E] focus:outline-none text-base font-mono tracking-[0.35em] text-center text-[#F2F4F8]"
                    />
                    <button
                      type="button"
                      disabled={savingPin || !isValidPinFormat(pinResetValue)}
                      onClick={() => handleSavePinReset(false)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#F9D00E] hover:bg-[#FFE047] disabled:opacity-45 text-[#0F1115] font-bold text-xs cursor-pointer whitespace-nowrap"
                    >
                      {savingPin ? '...' : 'Lưu PIN mới'}
                    </button>
                    <button
                      type="button"
                      disabled={savingPin}
                      onClick={() => handleSavePinReset(true)}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#171A21] border border-[#262A34] hover:border-[#E10E75] text-xs font-medium text-[#D5DCE8] cursor-pointer whitespace-nowrap"
                    >
                      Xóa PIN (Cho tự đặt lại)
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Role & Stats Editor */}
              {editingMemberId && editingTargetMember && (
                <div className="p-4 rounded-2xl bg-[#0F1115] border border-[#00ADE3]/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#00ADE3] flex items-center gap-1.5">
                      <UserCog className="w-4 h-4" />
                      <span>
                        Chỉnh sửa: {editingTargetMember.name}
                        {editingTargetIsRootAlex ? ' (🔒 Admin Gốc)' : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingMemberId(null)}
                      className="text-xs text-[#9AA3B5] hover:text-[#F2F4F8] cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(['member', 'co_admin', 'admin'] as AccessRole[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        disabled={editingTargetIsRootAlex}
                        onClick={() => setEditRole(r)}
                        className={`min-h-[40px] rounded-xl border text-xs font-mono font-semibold ${
                          editingTargetIsRootAlex ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                        } ${
                          (editingTargetIsRootAlex ? 'admin' : editRole) === r
                            ? 'bg-[#00ADE3] text-[#0F1115] border-[#00ADE3]'
                            : 'bg-[#171A21] text-[#9AA3B5] border-[#262A34]'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div>
                      <label className="text-[#9AA3B5] block mb-1">Base Steps (≥1000)</label>
                      <input
                        type="number"
                        min={MIN_BASE_STEPS}
                        value={editBaseSteps}
                        onChange={(e) => setEditBaseSteps(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] text-base sm:text-sm font-mono text-[#F2F4F8]"
                      />
                    </div>
                    <div>
                      <label className="text-[#9AA3B5] block mb-1">Total PTS</label>
                      <input
                        type="number"
                        min={0}
                        value={editPts}
                        onChange={(e) => setEditPts(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] text-base sm:text-sm font-mono text-[#F2F4F8]"
                      />
                    </div>
                    <div>
                      <label className="text-[#9AA3B5] block mb-1">Streak Days</label>
                      <input
                        type="number"
                        min={0}
                        value={editStreak}
                        onChange={(e) => setEditStreak(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] text-base sm:text-sm font-mono text-[#F2F4F8]"
                      />
                    </div>
                    <div>
                      <label className="text-[#9AA3B5] block mb-1">Shields</label>
                      <input
                        type="number"
                        min={0}
                        value={editShields}
                        onChange={(e) => setEditShields(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] text-base sm:text-sm font-mono text-[#F2F4F8]"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveMemberEdit}
                    disabled={savingEdit}
                    className="w-full min-h-[44px] rounded-xl bg-[#8FC341] hover:bg-[#9FD351] text-[#0F1115] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingEdit ? 'Đang lưu Firestore...' : 'Lưu vai trò & chỉ số'}</span>
                  </button>
                </div>
              )}

              {/* Members Roster */}
              {filteredMembers.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#0F1115] border border-[#262A34] text-center text-sm text-[#9AA3B5]">
                  Không tìm thấy thành viên phù hợp trên Cloud Firestore.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredMembers.map((m) => {
                    const isProtected = isProtectedRootAlexMember(m);
                    const isCurrentUser = m.id === activeMember?.id;
                    const isSelected = selectedIds.includes(m.id);
                    const isSwiped = swipedMemberId === m.id;
                    return (
                      <SwipeableMemberRow
                        key={m.id}
                        member={m}
                        t={t}
                        weather={weather}
                        todayDateKey={todayDateKey}
                        isProtected={isProtected}
                        isCurrentUser={isCurrentUser}
                        multiSelectMode={multiSelectMode}
                        isSelected={isSelected}
                        isSwipedOpen={isSwiped}
                        onSwipeOpenChange={(open) =>
                          setSwipedMemberId(
                            open ? m.id : swipedMemberId === m.id ? null : swipedMemberId
                          )
                        }
                        onToggleSelect={() => toggleSelectOne(m)}
                        onSwitchMember={() => {
                          onSwitchMember(m.id);
                          onClose();
                        }}
                        onEditTodaySteps={() => openStepEditorFor(m)}
                        onEdit={() => openEditorFor(m)}
                        onResetPin={() => {
                          setEditingMemberId(null);
                          setStepEditTarget(null);
                          setPinResetTarget(m);
                          setPinResetValue('');
                        }}
                        onResetPoints={() => requestResetSingleMember(m)}
                        onDelete={() => requestDeleteSingleMember(m)}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: FREEZE MODE & SPECIAL LIMITS MANAGEMENT (Quyền 4) */}
          {section === 'freeze' && (
            <div className="space-y-5">
              {/* Pending Freeze Approval Queue */}
              <section className="p-5 rounded-2xl bg-[#0F1115] border border-[#F9D00E]/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#F9E8C4] flex items-center gap-2">
                    <Snowflake className="w-4 h-4 text-[#00ADE3]" />
                    <span>Yêu cầu Đóng Băng vượt hạn mức chờ duyệt ({pendingFreezeList.length})</span>
                  </h3>
                </div>

                {pendingFreezeList.length === 0 ? (
                  <p className="text-xs text-[#9AA3B5]">
                    Hiện chưa có yêu cầu đóng băng vượt hạn mức nào đang chờ duyệt.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {pendingFreezeList.map(({ member, req }) => (
                      <div
                        key={req.id}
                        className="p-3.5 rounded-xl bg-[#171A21] border border-[#262A34] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <MemberAvatar member={member} size={34} />
                          <div className="min-w-0 text-xs">
                            <div className="font-semibold text-[#F2F4F8]">{member.name}</div>
                            <div className="font-mono text-[#00ADE3] mt-0.5">
                              {req.startDate}
                              {req.endDate !== req.startDate ? ` → ${req.endDate}` : ''} (
                              {req.dates.length} ngày)
                            </div>
                            <div className="text-[#9AA3B5] mt-0.5">Lý do: {req.reason}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onAdminReviewFreezeRequest(member, req, true)}
                            className="min-h-[40px] px-3.5 rounded-lg bg-[#8FC341] hover:bg-[#9FD351] text-[#0F1115] font-bold text-xs cursor-pointer"
                          >
                            Duyệt ❄️
                          </button>
                          <button
                            type="button"
                            onClick={() => onAdminReviewFreezeRequest(member, req, false)}
                            className="min-h-[40px] px-3.5 rounded-lg bg-[#171A21] border border-[#E10E75]/50 text-[#E10E75] font-semibold text-xs cursor-pointer"
                          >
                            Từ chối
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Direct Admin Freeze Toggle */}
              <section className="p-5 rounded-2xl bg-[#0F1115] border border-[#262A34] space-y-3">
                <h3 className="text-sm font-bold text-[#F9E8C4] flex items-center gap-2">
                  <Snowflake className="w-4 h-4 text-[#00ADE3]" />
                  <span>Bật / Tắt Đóng Băng trực tiếp cho thành viên</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={freezeTargetId}
                    onChange={(e) => setFreezeTargetId(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] text-base sm:text-sm text-[#F2F4F8]"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (❄️ {getMonthlyFrozenCount(m, monthKey)}/{m.customFreezeQuota ?? 3})
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={freezeStart}
                    onChange={(e) => {
                      setFreezeStart(e.target.value);
                      if (e.target.value > freezeEnd) setFreezeEnd(e.target.value);
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] text-base sm:text-sm font-mono text-[#F2F4F8]"
                  />
                  <input
                    type="date"
                    min={freezeStart}
                    value={freezeEnd}
                    onChange={(e) => setFreezeEnd(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] text-base sm:text-sm font-mono text-[#F2F4F8]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingFreeze}
                    onClick={() => handleDirectAdminFreeze(true)}
                    className="min-h-[42px] px-4 rounded-xl bg-[#00ADE3] hover:bg-[#19BCEF] text-[#0F1115] font-bold text-xs cursor-pointer"
                  >
                    + Bật Đóng Băng khoảng ngày này
                  </button>
                  <button
                    type="button"
                    disabled={savingFreeze}
                    onClick={() => handleDirectAdminFreeze(false)}
                    className="min-h-[42px] px-4 rounded-xl bg-[#171A21] border border-[#262A34] hover:border-[#E10E75] text-xs font-medium text-[#D5DCE8] cursor-pointer"
                  >
                    Gỡ Đóng Băng khoảng ngày này
                  </button>
                </div>
              </section>

              {/* Per-Member Special Limits: Freeze Quota, Step Base Flex %, Unlock Weekly Edit */}
              <section className="p-5 rounded-2xl bg-[#0F1115] border border-[#262A34] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#F9E8C4] flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-[#8FC341]" />
                    <span>Hạn mức Đóng Băng, Biên độ Step Base & Mở khóa sửa tuần ({currentWeekKey})</span>
                  </h3>
                </div>

                <div className="divide-y divide-[#262A34]">
                  {members.map((m) => {
                    const usedFreeze = getMonthlyFrozenCount(m, monthKey);
                    const quota = m.customFreezeQuota ?? 3;
                    const flexPct = m.customBaseFlexPct ?? 15;
                    const isUnlocked = m.adminUnlockedWeekKey === currentWeekKey;
                    const isFrozenNow = isMemberFrozenOnDate(m, todayDateKey);

                    return (
                      <div
                        key={m.id}
                        className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <MemberAvatar member={m} size={34} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#F2F4F8] truncate">
                                {m.name}
                              </span>
                              {isFrozenNow && (
                                <span className="text-[11px] font-mono text-[#00ADE3]">
                                  ❄️ Đóng băng hôm nay
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-[#9AA3B5]">
                              Đóng băng tháng {monthKey}: {usedFreeze}/{quota} ngày · Sửa tuần:{' '}
                              {m.weeklyEditWeekKey === currentWeekKey ? m.weeklyEditCount || 0 : 0}/2
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {/* Freeze Quota Picker */}
                          <div className="flex items-center gap-1.5 text-xs bg-[#171A21] border border-[#262A34] rounded-xl px-2.5 py-1.5">
                            <span className="text-[#9AA3B5]">❄️ Quota:</span>
                            <select
                              value={quota}
                              onChange={(e) =>
                                onAdminSaveSpecialLimits(m.id, {
                                  customFreezeQuota: Number(e.target.value),
                                })
                              }
                              className="bg-transparent font-mono font-bold text-[#00ADE3] focus:outline-none cursor-pointer"
                            >
                              {[0, 1, 2, 3, 5, 7, 10, 15, 31].map((q) => (
                                <option key={q} value={q} className="bg-[#171A21] text-white">
                                  {q} ngày/tháng
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Step Base Flex % Picker */}
                          <div className="flex items-center gap-1.5 text-xs bg-[#171A21] border border-[#262A34] rounded-xl px-2.5 py-1.5">
                            <span className="text-[#9AA3B5]">Base:</span>
                            <select
                              value={flexPct >= 100 ? 100 : flexPct}
                              onChange={(e) =>
                                onAdminSaveSpecialLimits(m.id, {
                                  customBaseFlexPct: Number(e.target.value),
                                })
                              }
                              className="bg-transparent font-mono font-bold text-[#8FC341] focus:outline-none cursor-pointer"
                            >
                              {FLEX_OPTIONS.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  className="bg-[#171A21] text-white"
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Unlock Weekly Edit Window */}
                          <button
                            type="button"
                            onClick={() =>
                              onAdminSaveSpecialLimits(m.id, {
                                adminUnlockedWeekKey: isUnlocked ? '' : currentWeekKey,
                                weeklyEditCount: 0,
                              })
                            }
                            className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                              isUnlocked
                                ? 'bg-[#8FC341]/15 border-[#8FC341] text-[#8FC341]'
                                : 'bg-[#171A21] border-[#262A34] hover:border-[#F9D00E] text-[#F9E8C4]'
                            }`}
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>{isUnlocked ? 'Đã mở khóa tuần' : 'Mở khóa sửa tuần'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* TAB 3: GLOBAL RESET & JSON BACKUP (Quyền 1 & Quyền 5) */}
          {section === 'season' && (
            <div className="space-y-6">
              {/* Quyền 5: Export Full JSON Backup */}
              <section className="p-5 sm:p-6 rounded-2xl bg-[#0F1115] border border-[#00ADE3]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-[#F9E8C4] flex items-center gap-2">
                    <Download className="w-5 h-5 text-[#00ADE3]" />
                    <span>Sao lưu toàn bộ dữ liệu Cloud Firestore (.JSON)</span>
                  </h3>
                  <p className="text-xs text-[#9AA3B5] leading-relaxed">
                    Tải xuống bản sao lưu đầy đủ gồm danh sách thành viên (users), nhật ký bước
                    (dailyLogs), bảng tin (activityFeed) và khoảnh khắc (moments) trước mỗi lần chốt
                    tháng hoặc Reset mùa giải.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exportingBackup}
                  onClick={handleBackupClick}
                  className="min-h-[48px] px-5 rounded-xl bg-[#00ADE3] hover:bg-[#19BCEF] disabled:opacity-50 text-[#0F1115] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {exportingBackup ? 'Đang tải Backup...' : '📥 Xuất Backup Dữ Liệu (.JSON)'}
                  </span>
                </button>
              </section>

              {/* Quyền 1: Global Season Reset */}
              <section className="p-5 sm:p-6 rounded-2xl bg-[#0F1115] border border-[#E10E75]/50 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#E10E75]/15 border border-[#E10E75]/40 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5 text-[#E10E75]" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-[#F2F4F8]">
                      Reset Dữ Liệu Toàn Hội (Global Season Reset)
                    </h3>
                    <p className="text-xs text-[#9AA3B5] leading-relaxed">
                      Đặt lại{' '}
                      <span className="font-mono text-[#F9E8C4]">
                        totalPts, monthlyPts, currentStreak, maxStreak, shieldsCount = 0
                      </span>
                      , làm sạch ngày đóng băng, cập nhật{' '}
                      <span className="font-mono text-[#8FC341]">joinedAt = hôm nay</span> (kích
                      hoạt lại 3 ngày miễn trừ) và xóa toàn bộ{' '}
                      <span className="font-mono text-[#F9E8C4]">dailyLogs</span> &{' '}
                      <span className="font-mono text-[#F9E8C4]">activityFeed</span>.
                    </p>
                    <p className="text-xs text-[#8FC341]">
                      Giữ nguyên 100% tài khoản, Avatar, Mã PIN, Google liên kết và Step Base.
                    </p>
                  </div>
                </div>

                <label className="flex items-center gap-3 p-3.5 rounded-xl bg-[#171A21] border border-[#262A34] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteMomentsOnReset}
                    onChange={(e) => setDeleteMomentsOnReset(e.target.checked)}
                    className="w-4 h-4 accent-[#E10E75] cursor-pointer"
                  />
                  <div className="text-xs">
                    <div className="font-medium text-[#F2F4F8]">
                      Xóa luôn toàn bộ ảnh Khoảnh Khắc (moments)
                    </div>
                    <div className="text-[#9AA3B5]">
                      Bỏ tick để giữ lại kỷ niệm đường chạy cũ của đội
                    </div>
                  </div>
                </label>

                <div className="space-y-2 pt-1">
                  <label
                    htmlFor="global-reset-keyword"
                    className="block text-xs font-medium text-[#D5DCE8]"
                  >
                    Nhập chính xác chữ{' '}
                    <span className="font-mono font-bold text-[#F9D00E]">RESET</span> để mở khóa nút
                    thực thi:
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      id="global-reset-keyword"
                      type="text"
                      value={resetKeyword}
                      onChange={(e) => setResetKeyword(e.target.value)}
                      placeholder="Nhập chữ RESET..."
                      className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#171A21] border border-[#262A34] focus:border-[#E10E75] focus:outline-none text-base sm:text-sm font-mono uppercase tracking-wider text-[#F2F4F8]"
                    />
                    <button
                      type="button"
                      disabled={resetKeyword.trim().toUpperCase() !== 'RESET' || runningGlobalReset}
                      onClick={handleGlobalResetSubmit}
                      className="min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EA580C] hover:from-[#EF4444] hover:to-[#F97316] disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4 shrink-0" />
                      <span>
                        {runningGlobalReset ? 'Đang Reset Cloud...' : 'Reset Dữ Liệu Toàn Hội'}
                      </span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Fixed TP. Bac Ninh Status & Utility Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className="p-5 rounded-2xl bg-[#0F1115] border border-[#262A34] space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F9E8C4]">
                    <MapPin className="w-4 h-4 text-[#E10E75]" />
                    <span>Khu vực cố định & Công thức Mục tiêu</span>
                  </div>
                  <div className="space-y-1.5 text-xs text-[#9AA3B5] font-mono">
                    <div className="text-[#F2F4F8] font-semibold">
                      📍 TP. Bắc Ninh (21.1861° N, 106.0763° E · GMT+7)
                    </div>
                    <div>
                      Thời tiết tham khảo: {weather.temperature.toFixed(1)}°C (Không ảnh hưởng Target)
                    </div>
                    <div className="text-[#8FC341]">
                      Target = Step Base × (1 + %Hệ đầu tuần)
                    </div>
                  </div>
                </section>

                <section className="p-5 rounded-2xl bg-[#0F1115] border border-[#262A34] space-y-3">
                  <div className="text-xs font-semibold text-[#F9E8C4]">
                    Tiện ích Cloud Firestore & Phiên đăng nhập
                  </div>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={handleSeedClick}
                      disabled={seedingCloud}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#00ADE3]/15 hover:bg-[#00ADE3]/25 border border-[#00ADE3]/40 text-xs font-semibold text-[#00ADE3] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Cloud className="w-4 h-4 shrink-0" />
                      <span>
                        {seedingCloud
                          ? 'Đang ghi thành viên mẫu lên Cloud...'
                          : 'Khởi tạo danh sách thành viên mẫu lên Cloud'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onResetToOnboarding();
                      }}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-xs font-medium text-[#D5DCE8] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 text-[#E10E75] shrink-0" />
                      <span>Đăng xuất / Chuyển tài khoản</span>
                    </button>
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>

        {/* Floating Bulk Delete Bar */}
        {section === 'members' && selectedIds.length > 0 && (
          <div className="px-4 sm:px-6 py-3.5 bg-[#0F1115] border-t border-[#E10E75]/45 flex items-center justify-between gap-3 shrink-0">
            <div className="text-xs sm:text-sm text-[#F2F4F8] font-medium">
              Đã chọn{' '}
              <span className="font-mono font-bold text-[#F9E8C4]">{selectedIds.length}</span> thành
              viên
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#171A21] border border-[#262A34] text-xs font-medium text-[#9AA3B5] hover:text-[#F2F4F8] cursor-pointer whitespace-nowrap"
              >
                Bỏ chọn
              </button>
              <button
                type="button"
                onClick={requestBulkDelete}
                className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#EF4444] text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-lg"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Xóa đã chọn ({selectedIds.length})</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Safe 2-Step Confirmation Modal Overlay */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !confirmBusy && setConfirmDialog(null)}
        >
          <div
            className="w-full max-w-md bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-[#EF4444]" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[#F2F4F8]">{confirmDialog.title}</h3>
                <p className="text-xs text-[#9AA3B5] leading-relaxed">
                  {confirmDialog.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] text-xs font-medium text-[#D5DCE8] hover:text-white cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={runConfirmAction}
                className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#EF4444] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {confirmBusy ? 'Đang thực thi...' : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const SwipeableMemberRow: React.FC<{
  member: Member;
  t: Translations;
  weather: WeatherData;
  todayDateKey: string;
  isProtected: boolean;
  isCurrentUser: boolean;
  multiSelectMode: boolean;
  isSelected: boolean;
  isSwipedOpen: boolean;
  onSwipeOpenChange: (open: boolean) => void;
  onToggleSelect: () => void;
  onSwitchMember: () => void;
  onEditTodaySteps: () => void;
  onEdit: () => void;
  onResetPin: () => void;
  onResetPoints: () => void;
  onDelete: () => void;
}> = ({
  member,
  t,
  weather,
  todayDateKey,
  isProtected,
  isCurrentUser,
  multiSelectMode,
  isSelected,
  isSwipedOpen,
  onSwipeOpenChange,
  onToggleSelect,
  onSwitchMember,
  onEditTodaySteps,
  onEdit,
  onResetPin,
  onResetPoints,
  onDelete,
}) => {
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const [longPressArmed, setLongPressArmed] = useState(false);

  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const armedRef = useRef(false);
  const draggingRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const currentTranslateX = dragOffset !== null ? dragOffset : isSwipedOpen ? -96 : 0;

  const clearLongPressTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isProtected || multiSelectMode) return;
    if ((e.target as HTMLElement).closest('button, input, a')) return;

    startPosRef.current = { x: e.clientX, y: e.clientY };
    armedRef.current = isSwipedOpen;
    draggingRef.current = false;

    clearLongPressTimer();
    timerRef.current = window.setTimeout(() => {
      armedRef.current = true;
      setLongPressArmed(true);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(14);
        } catch {
          // ignore
        }
      }
    }, 280);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startPosRef.current || isProtected || multiSelectMode) return;
    const dx = e.clientX - startPosRef.current.x;
    const dy = e.clientY - startPosRef.current.y;

    if (!draggingRef.current && Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
      clearLongPressTimer();
      armedRef.current = false;
      setLongPressArmed(false);
      startPosRef.current = null;
      return;
    }

    if (armedRef.current || (dx < -18 && Math.abs(dx) > Math.abs(dy) * 1.4)) {
      draggingRef.current = true;
      const base = isSwipedOpen ? -96 : 0;
      const next = Math.max(-108, Math.min(0, base + dx));
      setDragOffset(next);
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    setLongPressArmed(false);
    if (draggingRef.current && dragOffset !== null) {
      onSwipeOpenChange(dragOffset <= -44);
    }
    setDragOffset(null);
    startPosRef.current = null;
    armedRef.current = false;
    draggingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const roleLabel = member.accessRole || (member.isAdmin ? 'admin' : 'member');
  const joinedFormatted = formatJoinedDateDDMMYYYY(member.joinedAtDate);
  const inRookieGrace = isRookieGracePeriod(member.joinedAtDate, todayDateKey);
  const rookieDayNum = getDaysSinceJoined(member.joinedAtDate, todayDateKey);
  const frozenToday = isMemberFrozenOnDate(member, todayDateKey);
  const todayTarget = getTodayTargetSteps(member, weather);
  const todayPct = todayTarget > 0 ? Math.round((member.todaySteps / todayTarget) * 100) : 0;
  const hasAnomalousTodaySteps =
    member.todaySteps > ANOMALY_STEPS_THRESHOLD || todayPct > ANOMALY_PCT_THRESHOLD;

  return (
    <div className="relative rounded-2xl overflow-hidden bg-[#DC2626] select-none">
      {!isProtected && (
        <div className="absolute inset-y-0 right-0 w-24 flex items-center justify-center bg-[#DC2626]">
          <button
            type="button"
            onClick={onDelete}
            className="w-full h-full flex flex-col items-center justify-center gap-1 text-white font-bold text-xs cursor-pointer hover:bg-[#EF4444] transition-colors"
            aria-label={`Xóa ${member.name}`}
          >
            <Trash2 className="w-4 h-4" />
            <span>Xóa</span>
          </button>
        </div>
      )}

      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          transform: `translateX(${currentTranslateX}px)`,
          transition:
            dragOffset !== null ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
          touchAction: 'pan-y',
        }}
        className={`relative z-10 p-3.5 sm:p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          longPressArmed
            ? 'bg-[#1D212B] border-[#E10E75]'
            : isSelected
            ? 'bg-[#0F1115] border-[#00ADE3]'
            : isCurrentUser
            ? 'bg-[#0F1115] border-[#00ADE3]/50'
            : 'bg-[#0F1115] border-[#262A34]'
        }`}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
          {multiSelectMode && (
            <button
              type="button"
              disabled={isProtected}
              onClick={onToggleSelect}
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0 ${
                isProtected ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
              }`}
              title={isProtected ? 'Tài khoản gốc Alex được bảo vệ' : 'Chọn thành viên'}
            >
              {isProtected ? (
                <Lock className="w-4 h-4 text-[#F9D00E]" />
              ) : isSelected ? (
                <CheckSquare className="w-5 h-5 text-[#00ADE3]" />
              ) : (
                <Square className="w-5 h-5 text-[#6B7280]" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={multiSelectMode ? onToggleSelect : onSwitchMember}
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
          >
            <MemberAvatar member={member} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-sm font-semibold text-[#F2F4F8] truncate">
                  {member.name}
                </span>
                {roleLabel !== 'member' && (
                  <span className="text-[11px] font-mono font-semibold text-[#E10E75]">
                    {roleLabel}
                  </span>
                )}
                {isProtected && (
                  <span className="text-[11px] font-mono text-[#F9D00E] inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Admin Gốc
                  </span>
                )}
                {frozenToday && (
                  <span className="text-[11px] font-mono text-[#00ADE3]">❄️ Đóng băng</span>
                )}
                {isCurrentUser && (
                  <span className="text-[11px] font-mono text-[#00ADE3] inline-flex items-center gap-0.5">
                    <Check className="w-3 h-3" /> Đang dùng
                  </span>
                )}
              </div>

              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-[#9AA3B5]">
                <span
                  className={
                    hasAnomalousTodaySteps
                      ? 'text-[#E10E75] font-bold'
                      : member.todaySteps > 0
                      ? 'text-[#00ADE3] font-semibold'
                      : ''
                  }
                >
                  Hôm nay: {member.todaySteps.toLocaleString()} ({todayPct}%)
                  {hasAnomalousTodaySteps ? ' ⚠️' : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span>{t.tiers[member.currentTier].name}</span>
                <span aria-hidden="true">·</span>
                <span>Base {member.week1Capacity.toLocaleString()}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#F9D00E]">{member.baseCareerPts} PTS</span>
                <span aria-hidden="true">·</span>
                <span>Streak {member.streakDays}d</span>
                {joinedFormatted && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Gia nhập: {joinedFormatted}</span>
                  </>
                )}
                {inRookieGrace && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#8FC341]">🌱 Tân binh ({rookieDayNum}/3)</span>
                  </>
                )}
              </div>
            </div>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={onEditTodaySteps}
            className="min-h-[40px] px-2.5 rounded-xl bg-[#8FC341]/15 hover:bg-[#8FC341]/25 border border-[#8FC341]/55 text-xs font-semibold text-[#8FC341] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Sửa trực tiếp số bước hôm nay và tự động tính lại % Target + điểm PTS"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            <span>Sửa bước</span>
          </button>

          <button
            type="button"
            onClick={onResetPin}
            className="min-h-[40px] px-2.5 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] hover:border-[#F9D00E] text-xs font-medium text-[#D5DCE8] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Đặt lại Mã PIN 4 số"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#F9D00E] shrink-0" />
            <span>PIN</span>
          </button>

          <button
            type="button"
            onClick={onResetPoints}
            className="min-h-[40px] px-2.5 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#F9D00E]/40 text-xs font-semibold text-[#F9D00E] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Reset điểm & đặt lại 3 ngày đầu tân binh cho riêng thành viên này"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Reset điểm</span>
          </button>

          <button
            type="button"
            onClick={onEdit}
            className="min-h-[40px] px-2.5 rounded-xl bg-[#171A21] hover:border-[#00ADE3] border border-[#262A34] text-xs font-medium text-[#D5DCE8] cursor-pointer whitespace-nowrap"
          >
            Sửa
          </button>
        </div>
      </div>
    </div>
  );
};
