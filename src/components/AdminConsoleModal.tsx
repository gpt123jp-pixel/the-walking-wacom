import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Cloud,
  CloudRain,
  Flame,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Square,
  Sun,
  Trash2,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { isAlexAdminName } from '../lib/firestoreSync';
import { AccessRole, Member, WeatherData } from '../types/wacom';
import {
  formatJoinedDateDDMMYYYY,
  getDaysSinceJoined,
  isRookieGracePeriod,
} from '../utils/scoring';
import { MemberAvatar } from './WacomLogo';

export interface AdminConsoleModalProps {
  t: Translations;
  members: Member[];
  activeMember: Member | null;
  weather: WeatherData;
  todayDateKey: string;
  syncStatus: 'connecting' | 'live' | 'error';
  syncError: string | null;
  googleEmail?: string | null;
  onClose: () => void;
  onOpenAddMember: () => void;
  onGoogleSignIn: () => Promise<unknown>;
  onSeedCloud: () => Promise<void>;
  onSwitchMember: (memberId: string) => void;
  onSimulateWeather: (mode: 'live' | 'nice' | 'rain' | 'heat') => void;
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
  onResetSingleMember: (member: Member) => Promise<void>;
  onResetGlobalSeason: (options: { deleteMoments: boolean }) => Promise<void>;
  onDeleteMembers: (membersToDelete: Member[]) => Promise<void>;
  onResetToOnboarding: () => void;
}

type AdminSection = 'members' | 'season';

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

/**
 * Protect the root Admin Alex account from accidental deletion (swipe or bulk delete)
 */
function isProtectedRootAlex(m: Member): boolean {
  return isAlexAdminName(m.name) && (m.accessRole === 'admin' || Boolean(m.isAdmin));
}

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({
  t,
  members,
  activeMember,
  weather,
  todayDateKey,
  syncStatus,
  syncError,
  googleEmail,
  onClose,
  onOpenAddMember,
  onGoogleSignIn,
  onSeedCloud,
  onSwitchMember,
  onSimulateWeather,
  onAdminUpdateMember,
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

  // Inline Member Role/Stats Editor
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<AccessRole>('member');
  const [editBaseSteps, setEditBaseSteps] = useState('5000');
  const [editPts, setEditPts] = useState('0');
  const [editStreak, setEditStreak] = useState('0');
  const [editShields, setEditShields] = useState('2');
  const [savingEdit, setSavingEdit] = useState(false);

  // Global Season Reset state (2-step safety with RESET keyword)
  const [resetKeyword, setResetKeyword] = useState('');
  const [deleteMomentsOnReset, setDeleteMomentsOnReset] = useState(false);
  const [runningGlobalReset, setRunningGlobalReset] = useState(false);

  // Misc async states
  const [seedingCloud, setSeedingCloud] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const activeSim = weather.simCondition || 'live';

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
    () => filteredMembers.filter((m) => !isProtectedRootAlex(m)),
    [filteredMembers]
  );

  const allDeletableSelected =
    deletableVisibleMembers.length > 0 &&
    deletableVisibleMembers.every((m) => selectedIds.includes(m.id));

  const toggleSelectOne = (member: Member) => {
    if (isProtectedRootAlex(member)) return;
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

  const openEditorFor = (m: Member) => {
    setSwipedMemberId(null);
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

  const requestResetSingleMember = (member: Member) => {
    setSwipedMemberId(null);
    setConfirmDialog({
      title: `Reset điểm cá nhân · ${member.name}`,
      description: `Đặt lại toàn bộ điểm (totalPts, monthlyPts, currentStreak = 0), xóa lịch sử dailyLogs của riêng ${member.name} và cập nhật ngày gia nhập thành hôm nay (${formatJoinedDateDDMMYYYY(todayDateKey)}) để hưởng lại 3 ngày đầu miễn trừ điểm. Không ảnh hưởng đến thành viên khác.`,
      confirmLabel: 'Xác nhận Reset điểm',
      danger: true,
      onConfirm: async () => {
        await onResetSingleMember(member);
      },
    });
  };

  const requestDeleteSingleMember = (member: Member) => {
    if (isProtectedRootAlex(member)) return;
    setConfirmDialog({
      title: `Xóa vĩnh viễn · ${member.name}`,
      description: `Xóa vĩnh viễn tài khoản "${member.name}" khỏi Cloud Firestore (users) cùng toàn bộ lịch sử bước chân (dailyLogs) của thành viên này. Hành động này không thể hoàn tác.`,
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
      (m) => selectedIds.includes(m.id) && !isProtectedRootAlex(m)
    );
    if (targets.length === 0) return;

    setConfirmDialog({
      title: `Xóa hàng loạt (${targets.length} thành viên)`,
      description: `Hệ thống sẽ chạy Firestore writeBatch xóa vĩnh viễn ${targets.length} thành viên đã chọn cùng toàn bộ dailyLogs liên quan (${targets
        .slice(0, 4)
        .map((m) => m.name)
        .join(', ')}${targets.length > 4 ? ` và ${targets.length - 4} người khác` : ''}). Tài khoản gốc Alex luôn được bảo vệ.`,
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
      description: `Đặt lại điểm = 0, chuỗi = 0, khiên = 0 và ngày gia nhập = hôm nay (${formatJoinedDateDDMMYYYY(todayDateKey)}) cho toàn bộ ${members.length} thành viên, đồng thời xóa sạch dailyLogs & activityFeed${
        deleteMomentsOnReset ? ' và xóa toàn bộ ảnh Moments' : ' (giữ lại ảnh Moments)'
      }. Danh sách tài khoản, Avatar, tên và năng lực bước chân nền vẫn được giữ nguyên.`,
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
        {/* Top Full-Screen Admin Console Bar */}
        <header className="px-4 sm:px-6 py-4 bg-[#0F1115] border-b border-[#262A34] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E10E75]/15 border border-[#E10E75]/40 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-[#E10E75]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-[#F9E8C4] truncate">
                  Quản Trị Hội (Admin Console)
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
                {activeMember?.name} ({activeMember?.accessRole || 'admin'}) · {members.length} thành viên trên Cloud
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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

        {/* Sub-navigation Tabs inside Admin Console */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#0F1115]/70 border-b border-[#262A34] flex items-center justify-between gap-3 shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#171A21] border border-[#262A34]">
            <button
              type="button"
              onClick={() => setSection('members')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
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
              onClick={() => setSection('season')}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                section === 'season'
                  ? 'bg-[#E10E75] text-white'
                  : 'text-[#9AA3B5] hover:text-[#F2F4F8]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Reset Toàn Hội & Công cụ</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onGoogleSignIn().catch(() => {})}
            className="hidden md:inline-flex min-h-[38px] px-3 rounded-lg bg-[#171A21] hover:bg-[#1D212B] border border-[#262A34] text-xs font-medium text-[#F9E8C4] items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5 text-[#00ADE3]" />
            <span>{googleEmail ? googleEmail : 'Liên kết Google'}</span>
          </button>
        </div>

        {/* Scrollable Console Workspace */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 pb-28 space-y-5">
          {syncError && (
            <div className="p-3.5 rounded-xl bg-[#E10E75]/10 border border-[#E10E75]/40 text-xs text-[#F2F4F8] font-mono">
              {syncError}
            </div>
          )}

          {section === 'members' ? (
            <div className="space-y-4">
              {/* Top Member Management Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#9AA3B5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên thành viên hoặc vai trò..."
                    className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-sm text-[#F2F4F8]"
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

              {/* Gesture Hint */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9AA3B5]">
                <span>
                  Mẹo: <strong className="text-[#D5DCE8]">Chạm giữ (~300ms) và gạt ngang sang trái</strong> trên thẻ thành viên để mở nút Xóa nhanh, hoặc dùng chế độ <strong className="text-[#D5DCE8]">Chọn nhiều</strong>.
                </span>
                <span className="font-mono text-[#8FC341]">
                  Tài khoản gốc Alex luôn được khóa chống xóa nhầm
                </span>
              </div>

              {/* Inline Role & Stats Editor */}
              {editingMemberId && (
                <div className="p-4 rounded-2xl bg-[#0F1115] border border-[#00ADE3]/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#00ADE3] flex items-center gap-1.5">
                      <UserCog className="w-4 h-4" />
                      <span>
                        Chỉnh sửa: {members.find((m) => m.id === editingMemberId)?.name}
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
                        onClick={() => setEditRole(r)}
                        className={`min-h-[40px] rounded-xl border text-xs font-mono font-semibold cursor-pointer ${
                          editRole === r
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
                        min={1000}
                        value={editBaseSteps}
                        onChange={(e) => setEditBaseSteps(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] font-mono text-[#F2F4F8]"
                      />
                    </div>
                    <div>
                      <label className="text-[#9AA3B5] block mb-1">Total PTS</label>
                      <input
                        type="number"
                        min={0}
                        value={editPts}
                        onChange={(e) => setEditPts(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] font-mono text-[#F2F4F8]"
                      />
                    </div>
                    <div>
                      <label className="text-[#9AA3B5] block mb-1">Streak Days</label>
                      <input
                        type="number"
                        min={0}
                        value={editStreak}
                        onChange={(e) => setEditStreak(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] font-mono text-[#F2F4F8]"
                      />
                    </div>
                    <div>
                      <label className="text-[#9AA3B5] block mb-1">Shields</label>
                      <input
                        type="number"
                        min={0}
                        value={editShields}
                        onChange={(e) => setEditShields(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#171A21] border border-[#262A34] font-mono text-[#F2F4F8]"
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

              {/* Members Roster with Long-Press + Swipe Left + Multi-Select */}
              {filteredMembers.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#0F1115] border border-[#262A34] text-center text-sm text-[#9AA3B5]">
                  Không tìm thấy thành viên phù hợp trên Cloud Firestore.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredMembers.map((m) => {
                    const isProtected = isProtectedRootAlex(m);
                    const isCurrentUser = m.id === activeMember?.id;
                    const isSelected = selectedIds.includes(m.id);
                    const isSwiped = swipedMemberId === m.id;
                    return (
                      <SwipeableMemberRow
                        key={m.id}
                        member={m}
                        t={t}
                        todayDateKey={todayDateKey}
                        isProtected={isProtected}
                        isCurrentUser={isCurrentUser}
                        multiSelectMode={multiSelectMode}
                        isSelected={isSelected}
                        isSwipedOpen={isSwiped}
                        onSwipeOpenChange={(open) =>
                          setSwipedMemberId(open ? m.id : swipedMemberId === m.id ? null : swipedMemberId)
                        }
                        onToggleSelect={() => toggleSelectOne(m)}
                        onSwitchMember={() => {
                          onSwitchMember(m.id);
                          onClose();
                        }}
                        onEdit={() => openEditorFor(m)}
                        onResetPoints={() => requestResetSingleMember(m)}
                        onDelete={() => requestDeleteSingleMember(m)}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Section 2: Global Season Reset (Quyền 1) & System Tools */
            <div className="space-y-6">
              {/* Global Season Reset Card */}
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
                      Chuẩn bị bắt đầu mùa giải mới cho cả đội trên Cloud Firestore. Toàn bộ{' '}
                      <span className="font-mono text-[#F9E8C4]">
                        totalPts, monthlyPts, currentStreak, maxStreak, shieldsCount
                      </span>{' '}
                      của tất cả thành viên sẽ đặt về <span className="font-mono text-[#E10E75]">0</span>, cập nhật{' '}
                      <span className="font-mono text-[#8FC341]">joinedAt = hôm nay</span> (kích hoạt lại 3 ngày đầu miễn trừ điểm), đồng thời xóa toàn bộ{' '}
                      <span className="font-mono text-[#F9E8C4]">dailyLogs</span> &{' '}
                      <span className="font-mono text-[#F9E8C4]">activityFeed</span>.
                    </p>
                    <p className="text-xs text-[#8FC341]">
                      Giữ nguyên 100% tài khoản, Avatar, Tên hiển thị, Vai trò và Năng lực bước chân nền (baseSteps).
                    </p>
                  </div>
                </div>

                {/* Optional Moments Delete Checkbox */}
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

                {/* Step 1: Type RESET to unlock */}
                <div className="space-y-2 pt-1">
                  <label
                    htmlFor="global-reset-keyword"
                    className="block text-xs font-medium text-[#D5DCE8]"
                  >
                    Nhập chính xác chữ <span className="font-mono font-bold text-[#F9D00E]">RESET</span> để mở khóa nút thực thi:
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      id="global-reset-keyword"
                      type="text"
                      value={resetKeyword}
                      onChange={(e) => setResetKeyword(e.target.value)}
                      placeholder="Nhập chữ RESET..."
                      className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#171A21] border border-[#262A34] focus:border-[#E10E75] focus:outline-none text-sm font-mono uppercase tracking-wider text-[#F2F4F8]"
                    />
                    <button
                      type="button"
                      disabled={resetKeyword.trim().toUpperCase() !== 'RESET' || runningGlobalReset}
                      onClick={handleGlobalResetSubmit}
                      className="min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EA580C] hover:from-[#EF4444] hover:to-[#F97316] disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4 shrink-0" />
                      <span>
                        {runningGlobalReset
                          ? 'Đang Reset Cloud...'
                          : 'Reset Dữ Liệu Toàn Hội'}
                      </span>
                    </button>
                  </div>
                </div>
              </section>

              {/* GPS Weather Simulator & Utility Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className="p-5 rounded-2xl bg-[#0F1115] border border-[#262A34] space-y-3">
                  <div className="text-xs font-semibold text-[#F9E8C4]">
                    {t.modals.weatherSimulator}
                  </div>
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
                        className={`min-h-[44px] px-3 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                          activeSim === mode
                            ? 'bg-[#00ADE3]/15 border-[#00ADE3] text-[#F2F4F8]'
                            : 'bg-[#171A21] border-[#262A34] text-[#9AA3B5] hover:text-[#F2F4F8]'
                        }`}
                      >
                        {icon}
                        <span className="truncate">{label}</span>
                      </button>
                    ))}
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
                          ? 'Đang ghi 12 thành viên lên Cloud...'
                          : 'Khởi tạo 12 thành viên mẫu lên Cloud Firestore'}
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
                      <span>{t.onboarding.logoutToOnboarding}</span>
                    </button>
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>

        {/* Floating Bulk Delete Action Bar (Visible when >= 1 member selected) */}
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
                <span>Xóa đã chọn ({selectedIds.length} thành viên)</span>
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

/**
 * Interactive Member Row supporting:
 * - Touch & Mouse Long-Press (~300ms) + Swipe Left to reveal vivid red Delete action
 * - Multi-select checkbox (auto-locked for root Admin Alex)
 * - Quick "Reset điểm" (Single Member Reset) & "Sửa" actions
 */
const SwipeableMemberRow: React.FC<{
  member: Member;
  t: Translations;
  todayDateKey: string;
  isProtected: boolean;
  isCurrentUser: boolean;
  multiSelectMode: boolean;
  isSelected: boolean;
  isSwipedOpen: boolean;
  onSwipeOpenChange: (open: boolean) => void;
  onToggleSelect: () => void;
  onSwitchMember: () => void;
  onEdit: () => void;
  onResetPoints: () => void;
  onDelete: () => void;
}> = ({
  member,
  t,
  todayDateKey,
  isProtected,
  isCurrentUser,
  multiSelectMode,
  isSelected,
  isSwipedOpen,
  onSwipeOpenChange,
  onToggleSelect,
  onSwitchMember,
  onEdit,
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

    // Cancel long-press arm if scrolling vertically
    if (!draggingRef.current && Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
      clearLongPressTimer();
      armedRef.current = false;
      setLongPressArmed(false);
      startPosRef.current = null;
      return;
    }

    // Begin swipe drag once long-press armed (~300ms) OR intentional horizontal drag left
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

  return (
    <div className="relative rounded-2xl overflow-hidden bg-[#DC2626] select-none">
      {/* Revealed Right-Side Vivid Red Delete Action (behind foreground card) */}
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

      {/* Foreground Draggable Member Card */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          transform: `translateX(${currentTranslateX}px)`,
          transition: dragOffset !== null ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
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
        {/* Left: Checkbox (when multi-select) + Avatar + Member Info */}
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
          {multiSelectMode && (
            <button
              type="button"
              disabled={isProtected}
              onClick={onToggleSelect}
              className={`min-h-[40px] min-w-[36px] flex items-center justify-center shrink-0 ${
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
                    <Lock className="w-3 h-3" /> Gốc
                  </span>
                )}
                {isCurrentUser && (
                  <span className="text-[11px] font-mono text-[#00ADE3] inline-flex items-center gap-0.5">
                    <Check className="w-3 h-3" /> Đang dùng
                  </span>
                )}
              </div>

              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-[#9AA3B5]">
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

        {/* Right: Single Member Reset ("Reset điểm") + Edit + Optional Swipe Hint */}
        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={onResetPoints}
            className="min-h-[38px] px-3 rounded-xl bg-[#171A21] hover:bg-[#1D212B] border border-[#F9D00E]/40 text-xs font-semibold text-[#F9D00E] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Reset điểm & đặt lại 3 ngày đầu tân binh cho riêng thành viên này"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Reset điểm</span>
          </button>

          <button
            type="button"
            onClick={onEdit}
            className="min-h-[38px] px-3 rounded-xl bg-[#171A21] hover:border-[#00ADE3] border border-[#262A34] text-xs font-mono text-[#D5DCE8] cursor-pointer whitespace-nowrap"
          >
            Sửa
          </button>
        </div>
      </div>
    </div>
  );
};
