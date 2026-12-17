import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Cloud,
  Download,
  Eye,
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
  Sparkles,
  Square,
  Swords,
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
import { FirestoreDailyLogDoc, isProtectedRootAlexMember } from '../lib/firestoreSync';
import { AccessRole, FreezeRequest, Member, SpecialEvent, WeatherData } from '../types/wacom';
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
import { AdminSpecialEventsSection } from './AdminSpecialEventsSection';
import { UserAvatar } from './UserAvatar';
import { MemberAvatar } from './WacomLogo';
import { AdminTeamBattlePanel } from '../features/teamBattle/AdminTeamBattlePanel';
import { ensureTeamBattleRosterSeeded } from '../features/teamBattle/firestoreBattleSync';
import { isNewSeededRosterMember } from '../features/teamBattle/rules';
import { TeamBattleLifecycle, TeamBattleStateConfig } from '../features/teamBattle/types';

export interface AdminConsoleModalProps {
  t: Translations;
  members: Member[];
  activeMember: Member | null;
  impersonatedMemberId: string | null;
  weather: WeatherData;
  todayDateKey: string;
  currentWeekKey: string;
  syncStatus: 'connecting' | 'live' | 'error';
  syncError: string | null;
  onClose: () => void;
  onOpenAddMember: () => void;
  onSeedCloud: () => Promise<void>;
  onImpersonateMember: (memberId: string) => void;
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
  specialEvents: SpecialEvent[];
  teamPassRate: number;
  onSaveSpecialEvent: (event: SpecialEvent) => Promise<void>;
  onDeleteSpecialEvent: (eventId: string) => Promise<void>;
  onAwardSpecialEventChampions: (params: {
    eventId: string;
    winnerTeamId: string;
    winnerTeamName: string;
    winnerMemberIds: string[];
    bonusPts: number;
    eventName: string;
  }) => Promise<void>;
  teamBattleConfig?: TeamBattleStateConfig;
  teamBattleLifecycle?: TeamBattleLifecycle;
  battleLogs?: FirestoreDailyLogDoc[];
  onRefreshBattleLogs?: () => Promise<void>;
  onNotify?: (msg: string) => void;
}

type AdminSection = 'members' | 'battle' | 'freeze' | 'events' | 'season';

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
  impersonatedMemberId,
  weather,
  todayDateKey,
  currentWeekKey,
  syncStatus,
  syncError,
  onClose,
  onOpenAddMember,
  onSeedCloud,
  onImpersonateMember,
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
  specialEvents,
  teamPassRate,
  onSaveSpecialEvent,
  onDeleteSpecialEvent,
  onAwardSpecialEventChampions,
  teamBattleConfig,
  teamBattleLifecycle,
  battleLogs = [],
  onRefreshBattleLogs,
  onNotify,
}) => {
  const [section, setSection] = useState<AdminSection>('members');
  const [searchQuery, setSearchQuery] = useState('');
  const isRootAlex = Boolean(
    activeMember && (isProtectedRootAlexMember(activeMember) || activeMember.accessRole === 'admin')
  );
  const activeSpecialEventsCount = useMemo(
    () => specialEvents.filter((ev) => ev.status === 'active').length,
    [specialEvents]
  );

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
  const [seedingMissing3, setSeedingMissing3] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const handleSeedMissing3Accounts = async () => {
    setSeedingMissing3(true);
    try {
      const res = await ensureTeamBattleRosterSeeded(todayDateKey);
      const createdList: string[] = [];
      if (res.createdAdminSys) createdList.push('Admin (admin_sys)');
      if (res.createdPlayers.length > 0) createdList.push(...res.createdPlayers);
      if (createdList.length > 0) {
        onNotify?.(
          `✅ Đã đồng bộ & tạo mới ${createdList.length} tài khoản trên Firestore: ${createdList.join(', ')} (Tổng ${res.totalUsersAfterSeed} acc, giữ nguyên 17 acc cũ).`
        );
      } else {
        onNotify?.(
          `✅ Cả 3 tài khoản Charlie, Kent, Richard và Admin (admin_sys) đều đã có sẵn trên Firestore (${res.totalUsersAfterSeed} acc)!`
        );
      }
    } catch {
      onNotify?.('Không thể đồng bộ 3 tài khoản mới lên Cloud Firestore. Vui lòng thử lại.');
    } finally {
      setSeedingMissing3(false);
    }
  };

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
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quản Trị Hội (Admin Console)"
    >
      <div className="w-full h-full sm:h-[94dvh] sm:max-w-5xl bg-surface-card sm:border border-line sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* Top Admin Console Bar */}
        <header className="px-4 sm:px-6 py-4 bg-surface-sub border-b border-line flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-magenta/15 border border-brand-magenta/40 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-brand-magenta" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-ink-gold truncate">
                  🛡️ Admin Panel · Quản Trị Hội
                </h2>
                <span
                  className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold whitespace-nowrap ${
                    syncStatus === 'live'
                      ? 'text-brand-green'
                      : syncStatus === 'error'
                      ? 'text-brand-magenta'
                      : 'text-brand-amber'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      syncStatus === 'live'
                        ? 'bg-brand-green'
                        : syncStatus === 'error'
                        ? 'bg-brand-magenta'
                        : 'bg-brand-amber'
                    }`}
                  />
                  {syncStatus === 'live' ? 'Live Sync' : syncStatus === 'error' ? 'Error' : 'Syncing'}
                </span>
              </div>
              <p className="text-xs text-ink-muted truncate font-mono">
                Admin gốc: {activeMember?.name} · {members.length} thành viên trên Cloud
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBackupClick}
              disabled={exportingBackup}
              className="hidden md:inline-flex min-h-[42px] px-3.5 rounded-xl bg-surface-card hover:bg-surface-hover border border-brand-cyan/45 text-xs font-semibold text-brand-cyan items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Xuất Backup toàn bộ dữ liệu Firestore (.JSON)"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{exportingBackup ? 'Đang xuất...' : 'Backup .JSON'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddMember}
              className="min-h-[42px] px-3.5 rounded-xl bg-brand-green hover:opacity-90 text-white dark:text-[#0F1115] font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">+ Thêm thành viên mới</span>
              <span className="sm:hidden">+ Thêm</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-surface-card hover:bg-surface-hover border border-line text-ink-muted hover:text-ink cursor-pointer"
              aria-label="Đóng bảng Admin"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* 3-Tab Sub-Navigation */}
        <div className="px-4 sm:px-6 py-2.5 bg-surface-sub/70 border-b border-line flex items-center justify-between gap-2 overflow-x-auto shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-surface-card border border-line shrink-0">
            <button
              type="button"
              onClick={() => setSection('members')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'members'
                  ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Thành viên ({members.length})</span>
            </button>

            {teamBattleConfig && teamBattleLifecycle && (
              <button
                type="button"
                onClick={() => setSection('battle')}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  section === 'battle'
                    ? 'bg-brand-amber text-[#14161A]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span>⚔️ Team Battle</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSection('freeze')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'freeze'
                  ? 'bg-brand-amber text-white dark:text-[#0F1115]'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5 shrink-0" />
              <span>
                ❄️ Đóng băng & Giới hạn
                {pendingFreezeList.length > 0 ? ` (${pendingFreezeList.length})` : ''}
              </span>
            </button>

            {isRootAlex && (
              <button
                type="button"
                onClick={() => setSection('events')}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  section === 'events'
                    ? 'bg-brand-green text-white dark:text-[#0F1115]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  🎪 Event Đặc Biệt
                  {activeSpecialEventsCount > 0 ? ` (${activeSpecialEventsCount})` : ''}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSection('season')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'season'
                  ? 'bg-brand-magenta text-white'
                  : 'text-ink-muted hover:text-ink'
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
            <div className="p-3.5 rounded-xl bg-brand-magenta/10 border border-brand-magenta/40 text-xs text-ink font-mono">
              {syncError}
            </div>
          )}

          {/* TAB 1: MEMBERS MANAGEMENT (Quyền 2 & 3 + View-As Impersonation) */}
          {section === 'members' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên thành viên hoặc vai trò..."
                    className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base sm:text-sm text-ink"
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={seedingMissing3}
                    onClick={() => {
                      handleSeedMissing3Accounts().catch(() => {});
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-brand-green/15 hover:bg-brand-green/25 border border-brand-green/45 text-brand-green text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <UserPlus className="w-4 h-4 shrink-0" />
                    <span>
                      {seedingMissing3
                        ? 'Đang đồng bộ 3 Acc...'
                        : '➕ Đồng bộ & Tạo 3 Acc Mới (Charlie, Kent, Richard)'}
                    </span>
                  </button>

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
                        ? 'bg-brand-cyan/15 border-brand-cyan text-brand-cyan'
                        : 'bg-surface-sub border-line text-ink-body hover:border-line-strong'
                    }`}
                  >
                    <CheckSquare className="w-4 h-4 shrink-0" />
                    <span>{multiSelectMode ? 'Xong chọn nhiều' : 'Chọn nhiều'}</span>
                  </button>

                  {multiSelectMode && (
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      className="min-h-[44px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-semibold text-ink-gold cursor-pointer whitespace-nowrap"
                    >
                      {allDeletableSelected
                        ? 'Bỏ chọn tất cả'
                        : `Chọn tất cả (${deletableVisibleMembers.length})`}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>
                  Mẹo:{' '}
                  <strong className="text-ink-body">
                    Bấm "👁️ Truy cập acc"
                  </strong>{' '}
                  để xem & thao tác dưới quyền thành viên (giữ nguyên phiên Admin Alex), hoặc{' '}
                  <strong className="text-ink-body">gạt ngang sang trái</strong> để mở nút Xóa nhanh.
                </span>
                <span className="font-mono text-brand-green">
                  🔒 Admin gốc Alex được khóa bảo vệ tuyệt đối
                </span>
              </div>

              {/* Inline Quick Edit Today's Steps Panel (✏️ Sửa bước) */}
              {stepEditTarget && stepEditPreview && (
                <div className="p-4 rounded-2xl bg-surface-sub border border-brand-green/55 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-brand-green flex items-center gap-2 min-w-0">
                      <UserAvatar user={stepEditTarget} size="sm" />
                      <Pencil className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        ✏️ Sửa nhanh số bước hôm nay · {stepEditTarget.name}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStepEditTarget(null);
                        setStepEditValue('');
                      }}
                      className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-muted">
                    <span>
                      Hiện tại:{' '}
                      <strong className="text-ink">
                        {stepEditTarget.todaySteps.toLocaleString()} bước
                      </strong>
                    </span>
                    <span>
                      Target hôm nay:{' '}
                      <strong className="text-ink-gold">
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
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-surface-card border border-line focus:border-brand-green focus:outline-none text-base font-mono font-bold tabular-nums text-ink"
                    />
                    <button
                      type="button"
                      disabled={savingStepEdit}
                      onClick={handleSaveStepEdit}
                      className="min-h-[44px] px-4 rounded-xl bg-brand-green hover:opacity-90 disabled:opacity-50 text-white dark:text-[#0F1115] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {savingStepEdit ? 'Đang tính lại PTS...' : 'Lưu bước & Tính lại PTS'}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-card border border-line text-xs font-mono tabular-nums">
                    <span className="text-ink-muted">
                      Tính lại % Target:{' '}
                      <strong
                        className={
                          stepEditPreview.breakdown.passed ? 'text-brand-green' : 'text-brand-amber'
                        }
                      >
                        {stepEditPreview.breakdown.percent}%{' '}
                        {stepEditPreview.breakdown.passed ? '(PASS)' : '(Chưa đạt)'}
                      </strong>
                    </span>
                    <span className="text-ink-muted">
                      Điểm PTS hôm nay:{' '}
                      <strong className="text-brand-cyan">
                        {stepEditPreview.breakdown.totalTodayPts >= 0 ? '+' : ''}
                        {stepEditPreview.breakdown.totalTodayPts} PTS
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              {/* Inline PIN Reset Panel */}
              {pinResetTarget && (
                <div className="p-4 rounded-2xl bg-surface-sub border border-brand-amber/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-brand-amber flex items-center gap-2 min-w-0">
                      <UserAvatar user={pinResetTarget} size="sm" />
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Đặt lại Mã PIN 4 số cho {pinResetTarget.name}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPinResetTarget(null);
                        setPinResetValue('');
                      }}
                      className="text-xs text-ink-muted hover:text-ink cursor-pointer"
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
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-surface-card border border-line focus:border-brand-amber focus:outline-none text-base font-mono tracking-[0.35em] text-center text-ink"
                    />
                    <button
                      type="button"
                      disabled={savingPin || !isValidPinFormat(pinResetValue)}
                      onClick={() => handleSavePinReset(false)}
                      className="min-h-[44px] px-4 rounded-xl bg-brand-amber hover:opacity-90 disabled:opacity-45 text-white dark:text-[#0F1115] font-bold text-xs cursor-pointer whitespace-nowrap"
                    >
                      {savingPin ? '...' : 'Lưu PIN mới'}
                    </button>
                    <button
                      type="button"
                      disabled={savingPin}
                      onClick={() => handleSavePinReset(true)}
                      className="min-h-[44px] px-3.5 rounded-xl bg-surface-card border border-line hover:border-brand-magenta text-xs font-medium text-ink-body cursor-pointer whitespace-nowrap"
                    >
                      Xóa PIN (Cho tự đặt lại)
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Role & Stats Editor */}
              {editingMemberId && editingTargetMember && (
                <div className="p-4 rounded-2xl bg-surface-sub border border-brand-cyan/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-brand-cyan flex items-center gap-2 min-w-0">
                      <UserAvatar user={editingTargetMember} size="sm" showRing />
                      <UserCog className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Chỉnh sửa: {editingTargetMember.name}
                        {editingTargetIsRootAlex ? ' (🔒 Admin Gốc)' : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingMemberId(null)}
                      className="text-xs text-ink-muted hover:text-ink cursor-pointer"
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
                            ? 'bg-brand-cyan text-white dark:text-[#0F1115] border-brand-cyan'
                            : 'bg-surface-card text-ink-muted border-line'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div>
                      <label className="text-ink-muted block mb-1">Base Steps (≥1000)</label>
                      <input
                        type="number"
                        min={MIN_BASE_STEPS}
                        value={editBaseSteps}
                        onChange={(e) => setEditBaseSteps(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-sm font-mono text-ink"
                      />
                    </div>
                    <div>
                      <label className="text-ink-muted block mb-1">Total PTS</label>
                      <input
                        type="number"
                        min={0}
                        value={editPts}
                        onChange={(e) => setEditPts(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-sm font-mono text-ink"
                      />
                    </div>
                    <div>
                      <label className="text-ink-muted block mb-1">Streak Days</label>
                      <input
                        type="number"
                        min={0}
                        value={editStreak}
                        onChange={(e) => setEditStreak(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-sm font-mono text-ink"
                      />
                    </div>
                    <div>
                      <label className="text-ink-muted block mb-1">Shields</label>
                      <input
                        type="number"
                        min={0}
                        value={editShields}
                        onChange={(e) => setEditShields(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-sm font-mono text-ink"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveMemberEdit}
                    disabled={savingEdit}
                    className="w-full min-h-[44px] rounded-xl bg-brand-green hover:opacity-90 text-white dark:text-[#0F1115] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingEdit ? 'Đang lưu Firestore...' : 'Lưu vai trò & chỉ số'}</span>
                  </button>
                </div>
              )}

              {/* Members Roster */}
              {filteredMembers.length === 0 ? (
                <div className="p-8 rounded-2xl bg-surface-sub border border-line text-center text-sm text-ink-muted">
                  Không tìm thấy thành viên phù hợp trên Cloud Firestore.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredMembers.map((m) => {
                    const isProtected = isProtectedRootAlexMember(m);
                    const isRootSelf = m.id === activeMember?.id;
                    const isImpersonated = impersonatedMemberId === m.id;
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
                        isRootSelf={isRootSelf}
                        isImpersonated={isImpersonated}
                        hasActiveImpersonation={Boolean(impersonatedMemberId)}
                        multiSelectMode={multiSelectMode}
                        isSelected={isSelected}
                        isSwipedOpen={isSwiped}
                        onSwipeOpenChange={(open) =>
                          setSwipedMemberId(
                            open ? m.id : swipedMemberId === m.id ? null : swipedMemberId
                          )
                        }
                        onToggleSelect={() => toggleSelectOne(m)}
                        onImpersonate={() => {
                          onImpersonateMember(m.id);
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

          {/* TAB 1B: SUPER ADMIN TEAM BATTLE CONSOLE */}
          {section === 'battle' && teamBattleConfig && teamBattleLifecycle && (
            <AdminTeamBattlePanel
              config={teamBattleConfig}
              lifecycle={teamBattleLifecycle}
              members={members}
              battleLogs={battleLogs}
              todayDateKey={todayDateKey}
              currentWeekKey={currentWeekKey}
              onRefreshBattleLogs={onRefreshBattleLogs || (async () => {})}
              onNotify={onNotify || (() => {})}
            />
          )}

          {/* TAB 2: FREEZE MODE & SPECIAL LIMITS MANAGEMENT (Quyền 4) */}
          {section === 'freeze' && (
            <div className="space-y-5">
              {/* Pending Freeze Approval Queue */}
              <section className="p-5 rounded-2xl bg-surface-sub border border-brand-amber/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-ink-gold flex items-center gap-2">
                    <Snowflake className="w-4 h-4 text-brand-cyan" />
                    <span>Yêu cầu Đóng Băng vượt hạn mức chờ duyệt ({pendingFreezeList.length})</span>
                  </h3>
                </div>

                {pendingFreezeList.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    Hiện chưa có yêu cầu đóng băng vượt hạn mức nào đang chờ duyệt.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {pendingFreezeList.map(({ member, req }) => (
                      <div
                        key={req.id}
                        className="p-3.5 rounded-xl bg-surface-card border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <MemberAvatar member={member} size={34} />
                          <div className="min-w-0 text-xs">
                            <div className="font-semibold text-ink">{member.name}</div>
                            <div className="font-mono text-brand-cyan mt-0.5">
                              {req.startDate}
                              {req.endDate !== req.startDate ? ` → ${req.endDate}` : ''} (
                              {req.dates.length} ngày)
                            </div>
                            <div className="text-ink-muted mt-0.5">Lý do: {req.reason}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onAdminReviewFreezeRequest(member, req, true)}
                            className="min-h-[40px] px-3.5 rounded-lg bg-brand-green hover:opacity-90 text-white dark:text-[#0F1115] font-bold text-xs cursor-pointer"
                          >
                            Duyệt ❄️
                          </button>
                          <button
                            type="button"
                            onClick={() => onAdminReviewFreezeRequest(member, req, false)}
                            className="min-h-[40px] px-3.5 rounded-lg bg-surface-card border border-brand-magenta/50 text-brand-magenta font-semibold text-xs cursor-pointer"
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
              <section className="p-5 rounded-2xl bg-surface-sub border border-line space-y-3">
                <h3 className="text-sm font-bold text-ink-gold flex items-center gap-2">
                  <Snowflake className="w-4 h-4 text-brand-cyan" />
                  <span>Bật / Tắt Đóng Băng trực tiếp cho thành viên</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={freezeTargetId}
                    onChange={(e) => setFreezeTargetId(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-sm text-ink"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id} className="bg-surface-card text-ink">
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
                    className="min-h-[44px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-sm font-mono text-ink"
                  />
                  <input
                    type="date"
                    min={freezeStart}
                    value={freezeEnd}
                    onChange={(e) => setFreezeEnd(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-sm font-mono text-ink"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingFreeze}
                    onClick={() => handleDirectAdminFreeze(true)}
                    className="min-h-[42px] px-4 rounded-xl bg-brand-cyan hover:opacity-90 text-white dark:text-[#0F1115] font-bold text-xs cursor-pointer"
                  >
                    + Bật Đóng Băng khoảng ngày này
                  </button>
                  <button
                    type="button"
                    disabled={savingFreeze}
                    onClick={() => handleDirectAdminFreeze(false)}
                    className="min-h-[42px] px-4 rounded-xl bg-surface-card border border-line hover:border-brand-magenta text-xs font-medium text-ink-body cursor-pointer"
                  >
                    Gỡ Đóng Băng khoảng ngày này
                  </button>
                </div>
              </section>

              {/* Per-Member Special Limits: Freeze Quota, Step Base Flex %, Unlock Weekly Edit */}
              <section className="p-5 rounded-2xl bg-surface-sub border border-line space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-ink-gold flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-brand-green" />
                    <span>Hạn mức Đóng Băng, Biên độ Step Base & Mở khóa sửa tuần ({currentWeekKey})</span>
                  </h3>
                </div>

                <div className="divide-y divide-line">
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
                              <span className="text-sm font-semibold text-ink truncate">
                                {m.name}
                              </span>
                              {isFrozenNow && (
                                <span className="text-[11px] font-mono text-brand-cyan">
                                  ❄️ Đóng băng hôm nay
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-ink-muted">
                              Đóng băng tháng {monthKey}: {usedFreeze}/{quota} ngày · Sửa tuần:{' '}
                              {m.weeklyEditWeekKey === currentWeekKey ? m.weeklyEditCount || 0 : 0}/2
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {/* Freeze Quota Picker */}
                          <div className="flex items-center gap-1.5 text-xs bg-surface-card border border-line rounded-xl px-2.5 py-1.5">
                            <span className="text-ink-muted">❄️ Quota:</span>
                            <select
                              value={quota}
                              onChange={(e) =>
                                onAdminSaveSpecialLimits(m.id, {
                                  customFreezeQuota: Number(e.target.value),
                                })
                              }
                              className="bg-transparent font-mono font-bold text-brand-cyan focus:outline-none cursor-pointer"
                            >
                              {[0, 1, 2, 3, 5, 7, 10, 15, 31].map((q) => (
                                <option key={q} value={q} className="bg-surface-card text-ink">
                                  {q} ngày/tháng
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Step Base Flex % Picker */}
                          <div className="flex items-center gap-1.5 text-xs bg-surface-card border border-line rounded-xl px-2.5 py-1.5">
                            <span className="text-ink-muted">Base:</span>
                            <select
                              value={flexPct >= 100 ? 100 : flexPct}
                              onChange={(e) =>
                                onAdminSaveSpecialLimits(m.id, {
                                  customBaseFlexPct: Number(e.target.value),
                                })
                              }
                              className="bg-transparent font-mono font-bold text-brand-green focus:outline-none cursor-pointer"
                            >
                              {FLEX_OPTIONS.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  className="bg-surface-card text-ink"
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
                                ? 'bg-brand-green/15 border-brand-green text-brand-green'
                                : 'bg-surface-card border-line hover:border-brand-amber text-ink-gold'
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
              <section className="p-5 sm:p-6 rounded-2xl bg-surface-sub border border-brand-cyan/45 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-ink-gold flex items-center gap-2">
                    <Download className="w-5 h-5 text-brand-cyan" />
                    <span>Sao lưu toàn bộ dữ liệu Cloud Firestore (.JSON)</span>
                  </h3>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Tải xuống bản sao lưu đầy đủ gồm danh sách thành viên (users), nhật ký bước
                    (dailyLogs), bảng tin (activityFeed) và khoảnh khắc (moments) trước mỗi lần chốt
                    tháng hoặc Reset mùa giải.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exportingBackup}
                  onClick={handleBackupClick}
                  className="min-h-[48px] px-5 rounded-xl bg-brand-cyan hover:opacity-90 disabled:opacity-50 text-white dark:text-[#0F1115] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {exportingBackup ? 'Đang tải Backup...' : '📥 Xuất Backup Dữ Liệu (.JSON)'}
                  </span>
                </button>
              </section>

              {/* Quyền 1: Global Season Reset */}
              <section className="p-5 sm:p-6 rounded-2xl bg-surface-sub border border-brand-magenta/50 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-magenta/15 border border-brand-magenta/40 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5 text-brand-magenta" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-ink">
                      Reset Dữ Liệu Toàn Hội (Global Season Reset)
                    </h3>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      Đặt lại{' '}
                      <span className="font-mono text-ink-gold">
                        totalPts, monthlyPts, currentStreak, maxStreak, shieldsCount = 0
                      </span>
                      , làm sạch ngày đóng băng, cập nhật{' '}
                      <span className="font-mono text-brand-green">joinedAt = hôm nay</span> (kích
                      hoạt lại 3 ngày miễn trừ) và xóa toàn bộ{' '}
                      <span className="font-mono text-ink-gold">dailyLogs</span> &{' '}
                      <span className="font-mono text-ink-gold">activityFeed</span>.
                    </p>
                    <p className="text-xs text-brand-green">
                      Giữ nguyên 100% tài khoản, Avatar, Mã PIN, Google liên kết và Step Base.
                    </p>
                  </div>
                </div>

                <label className="flex items-center gap-3 p-3.5 rounded-xl bg-surface-card border border-line cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteMomentsOnReset}
                    onChange={(e) => setDeleteMomentsOnReset(e.target.checked)}
                    className="w-4 h-4 accent-[#E10E75] cursor-pointer"
                  />
                  <div className="text-xs">
                    <div className="font-medium text-ink">
                      Xóa luôn toàn bộ ảnh Khoảnh Khắc (moments)
                    </div>
                    <div className="text-ink-muted">
                      Bỏ tick để giữ lại kỷ niệm đường chạy cũ của đội
                    </div>
                  </div>
                </label>

                <div className="space-y-2 pt-1">
                  <label
                    htmlFor="global-reset-keyword"
                    className="block text-xs font-medium text-ink-body"
                  >
                    Nhập chính xác chữ{' '}
                    <span className="font-mono font-bold text-brand-amber">RESET</span> để mở khóa nút
                    thực thi:
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      id="global-reset-keyword"
                      type="text"
                      value={resetKeyword}
                      onChange={(e) => setResetKeyword(e.target.value)}
                      placeholder="Nhập chữ RESET..."
                      className="flex-1 min-h-[46px] px-4 rounded-xl bg-surface-card border border-line focus:border-brand-magenta focus:outline-none text-base sm:text-sm font-mono uppercase tracking-wider text-ink"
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
                <section className="p-5 rounded-2xl bg-surface-sub border border-line space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-gold">
                    <MapPin className="w-4 h-4 text-brand-magenta" />
                    <span>Khu vực cố định & Công thức Mục tiêu</span>
                  </div>
                  <div className="space-y-1.5 text-xs text-ink-muted font-mono">
                    <div className="text-ink font-semibold">
                      📍 TP. Bắc Ninh (21.1861° N, 106.0763° E · GMT+7)
                    </div>
                    <div>
                      Thời tiết tham khảo: {weather.temperature.toFixed(1)}°C (Không ảnh hưởng Target)
                    </div>
                    <div className="text-brand-green">
                      Target = Step Base × (1 + %Hệ đầu tuần)
                    </div>
                  </div>
                </section>

                <section className="p-5 rounded-2xl bg-surface-sub border border-line space-y-3">
                  <div className="text-xs font-semibold text-ink-gold">
                    Tiện ích Cloud Firestore & Phiên đăng nhập
                  </div>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={handleSeedClick}
                      disabled={seedingCloud}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-brand-cyan/15 hover:bg-brand-cyan/25 border border-brand-cyan/40 text-xs font-semibold text-brand-cyan flex items-center justify-center gap-2 cursor-pointer"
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
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-surface-card hover:bg-surface-hover border border-line text-xs font-medium text-ink-body flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 text-brand-magenta shrink-0" />
                      <span>Đăng xuất / Chuyển tài khoản</span>
                    </button>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* TAB 4: SPECIAL EVENTS ARENA (Root Admin Alex Only) */}
          {section === 'events' && isRootAlex && (
            <AdminSpecialEventsSection
              events={specialEvents}
              members={members}
              weather={weather}
              todayDateKey={todayDateKey}
              teamPassRate={teamPassRate}
              adminName={activeMember?.name || 'Alex'}
              onSaveEvent={onSaveSpecialEvent}
              onDeleteEvent={onDeleteSpecialEvent}
              onAwardChampions={onAwardSpecialEventChampions}
            />
          )}
        </div>

        {/* Floating Bulk Delete Bar */}
        {section === 'members' && selectedIds.length > 0 && (
          <div className="px-4 sm:px-6 py-3.5 bg-surface-sub border-t border-brand-magenta/45 flex items-center justify-between gap-3 shrink-0">
            <div className="text-xs sm:text-sm text-ink font-medium">
              Đã chọn{' '}
              <span className="font-mono font-bold text-ink-gold">{selectedIds.length}</span> thành
              viên
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="min-h-[44px] px-3.5 rounded-xl bg-surface-card border border-line text-xs font-medium text-ink-muted hover:text-ink cursor-pointer whitespace-nowrap"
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
            className="w-full max-w-md bg-surface-card border border-line rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-[#EF4444]" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-ink">{confirmDialog.title}</h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  {confirmDialog.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="min-h-[44px] px-4 rounded-xl bg-surface-sub border border-line text-xs font-medium text-ink-body hover:text-ink cursor-pointer"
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
  isRootSelf: boolean;
  isImpersonated: boolean;
  hasActiveImpersonation: boolean;
  multiSelectMode: boolean;
  isSelected: boolean;
  isSwipedOpen: boolean;
  onSwipeOpenChange: (open: boolean) => void;
  onToggleSelect: () => void;
  onImpersonate: () => void;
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
  isRootSelf,
  isImpersonated,
  hasActiveImpersonation,
  multiSelectMode,
  isSelected,
  isSwipedOpen,
  onSwipeOpenChange,
  onToggleSelect,
  onImpersonate,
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
            ? 'bg-surface-hover border-brand-magenta'
            : isImpersonated
            ? 'bg-surface-sub border-brand-magenta ring-1 ring-brand-magenta/40'
            : isSelected
            ? 'bg-surface-sub border-brand-cyan'
            : isRootSelf
            ? 'bg-surface-sub border-brand-cyan/50'
            : 'bg-surface-sub border-line'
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
                <Lock className="w-4 h-4 text-brand-amber" />
              ) : isSelected ? (
                <CheckSquare className="w-5 h-5 text-brand-cyan" />
              ) : (
                <Square className="w-5 h-5 text-ink-faint" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={multiSelectMode ? onToggleSelect : onImpersonate}
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
          >
            <MemberAvatar member={member} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-sm font-semibold text-ink truncate">
                  {member.name}
                </span>
                {isNewSeededRosterMember(member) && (
                  <span className="px-1.5 py-0.5 rounded bg-brand-green/15 border border-brand-green/40 text-[10px] font-bold text-brand-green">
                    Mới
                  </span>
                )}
                {roleLabel !== 'member' && (
                  <span className="text-[11px] font-mono font-semibold text-brand-magenta">
                    {roleLabel}
                  </span>
                )}
                {isProtected && (
                  <span className="text-[11px] font-mono text-brand-amber inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Admin Gốc
                  </span>
                )}
                {frozenToday && (
                  <span className="text-[11px] font-mono text-brand-cyan">❄️ Đóng băng</span>
                )}
                {isImpersonated && (
                  <span className="text-[11px] font-mono font-bold text-brand-magenta inline-flex items-center gap-0.5">
                    <Eye className="w-3 h-3" /> Đang xem dưới quyền
                  </span>
                )}
                {isRootSelf && !hasActiveImpersonation && (
                  <span className="text-[11px] font-mono text-brand-cyan inline-flex items-center gap-0.5">
                    <Check className="w-3 h-3" /> Đang dùng
                  </span>
                )}
              </div>

              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-ink-muted">
                <span
                  className={
                    hasAnomalousTodaySteps
                      ? 'text-brand-magenta font-bold'
                      : member.todaySteps > 0
                      ? 'text-brand-cyan font-semibold'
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
                <span className="text-brand-amber">{member.baseCareerPts} PTS</span>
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
                    <span className="text-brand-green">🌱 Tân binh ({rookieDayNum}/3)</span>
                  </>
                )}
              </div>
            </div>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-end sm:self-center">
          {/* Admin Quick View-As / Impersonate button */}
          {(!isRootSelf || hasActiveImpersonation) && (
            <button
              type="button"
              onClick={onImpersonate}
              className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                isImpersonated
                  ? 'bg-brand-magenta text-white border-brand-magenta'
                  : isRootSelf
                  ? 'bg-brand-cyan text-white dark:text-[#0F1115] border-brand-cyan'
                  : 'bg-brand-cyan/15 hover:bg-brand-cyan/25 border-brand-cyan/55 text-brand-cyan'
              }`}
              title={
                isRootSelf
                  ? 'Quay về tài khoản gốc Admin Alex'
                  : `Xem và thao tác giao diện dưới quyền ${member.name} mà vẫn giữ nguyên phiên Admin Alex`
              }
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isRootSelf ? '↩️ Về acc Alex' : isImpersonated ? 'Đang xem' : '👁️ Truy cập acc'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onEditTodaySteps}
            className="min-h-[40px] px-2.5 rounded-xl bg-brand-green/15 hover:bg-brand-green/25 border border-brand-green/55 text-xs font-semibold text-brand-green flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Sửa trực tiếp số bước hôm nay và tự động tính lại % Target + điểm PTS"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            <span>Sửa bước</span>
          </button>

          <button
            type="button"
            onClick={onResetPin}
            className="min-h-[40px] px-2.5 rounded-xl bg-surface-card hover:bg-surface-hover border border-line hover:border-brand-amber text-xs font-medium text-ink-body flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Đặt lại Mã PIN 4 số"
          >
            <KeyRound className="w-3.5 h-3.5 text-brand-amber shrink-0" />
            <span>PIN</span>
          </button>

          <button
            type="button"
            onClick={onResetPoints}
            className="min-h-[40px] px-2.5 rounded-xl bg-surface-card hover:bg-surface-hover border border-brand-amber/40 text-xs font-semibold text-brand-amber flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Reset điểm & đặt lại 3 ngày đầu tân binh cho riêng thành viên này"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Reset điểm</span>
          </button>

          <button
            type="button"
            onClick={onEdit}
            className="min-h-[40px] px-2.5 rounded-xl bg-surface-card hover:border-brand-cyan border border-line text-xs font-medium text-ink-body cursor-pointer whitespace-nowrap"
          >
            Sửa
          </button>
        </div>
      </div>
    </div>
  );
};
