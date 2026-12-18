import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FlaskConical,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Shuffle,
  Swords,
  UserPlus,
} from 'lucide-react';
import { TeamAvatar } from '../../components/TeamAvatar';
import { UserAvatar } from '../../components/UserAvatar';
import { FirestoreDailyLogDoc } from '../../lib/firestoreSync';
import { Member } from '../../types/wacom';
import {
  adminUpdateMemberBattleDayRawSteps,
  ensureTeamBattleRosterSeeded,
  publishTeamBattleFinaleIfMissing,
  returnToWeb100WithPersonalSync,
  saveTeamBattleState,
  syncMondayAutoStepBaseDuringEvent,
} from './firestoreBattleSync';
import {
  ADMIN_SYS_ID,
  computeBattleStandings,
  EXISTING_17_CANONICAL_NAMES,
  findMemberByCanonicalName,
  getMemberBattleMultiplier,
  isPureSystemAdmin,
  MISSING_3_ACCOUNTS,
  resolveActiveBattleStage,
  resolveTeamsWithMembers,
  runSnakeDraftMainTeams,
} from './rules';
import {
  TeamBattleFogOverride,
  TeamBattleLifecycle,
  TeamBattleMultiplier,
  TeamBattleStage,
  TeamBattleStateConfig,
  TeamBattleTeamConfig,
} from './types';

interface AdminTeamBattlePanelProps {
  config: TeamBattleStateConfig;
  lifecycle: TeamBattleLifecycle;
  members: Member[];
  battleLogs: FirestoreDailyLogDoc[];
  todayDateKey: string;
  currentWeekKey: string;
  onRefreshBattleLogs: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const AdminTeamBattlePanel: React.FC<AdminTeamBattlePanelProps> = ({
  config,
  lifecycle,
  members,
  battleLogs,
  todayDateKey,
  currentWeekKey,
  onRefreshBattleLogs,
  onNotify,
}) => {
  const playableMembers = useMemo(
    () => members.filter((m) => !isPureSystemAdmin(m)),
    [members]
  );
  const hasAdminSys = useMemo(
    () => members.some((m) => m.id === ADMIN_SYS_ID),
    [members]
  );

  const activeStage: TeamBattleStage = resolveActiveBattleStage(config, todayDateKey);
  const resolvedStageTeams = useMemo(
    () => resolveTeamsWithMembers(config, activeStage, playableMembers),
    [config, activeStage, playableMembers]
  );

  // Local form states
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmReturnWeb100, setConfirmReturnWeb100] = useState(false);

  const [demoUnlockInput, setDemoUnlockInput] = useState(
    (config.customUnlockDayNumbers?.demo || [3, 6, 9, 10]).join(', ')
  );
  const [mainUnlockInput, setMainUnlockInput] = useState(
    (config.customUnlockDayNumbers?.main || [3, 6, 9, 12, 15, 18, 21, 24]).join(', ')
  );

  // Edit rawSteps by date
  const [editMemberId, setEditMemberId] = useState<string>(playableMembers[0]?.id || '');
  const [editDateKey, setEditDateKey] = useState<string>(todayDateKey);
  const [editRawSteps, setEditRawSteps] = useState<string>('10000');

  // Audit status of 17 existing + 3 missing accounts
  const rosterAudit = useMemo(() => {
    const existingAudit = EXISTING_17_CANONICAL_NAMES.map((cname) => {
      const matched = findMemberByCanonicalName(playableMembers, cname);
      return { canonical: cname, matched };
    });
    const missingAudit = MISSING_3_ACCOUNTS.map((item) => {
      const matched = findMemberByCanonicalName(playableMembers, item.name);
      return { ...item, matched };
    });
    return { existingAudit, missingAudit };
  }, [playableMembers]);

  const missingCount =
    (hasAdminSys ? 0 : 1) + rosterAudit.missingAudit.filter((m) => !m.matched).length;

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
    } catch (err) {
      console.error(err);
      onNotify('Có lỗi khi lưu Cloud Firestore. Vui lòng thử lại.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetMode = (mode: TeamBattleStateConfig['mode']) =>
    runAction(`mode_${mode}`, async () => {
      await saveTeamBattleState({ mode });
      if (mode === 'test_live') {
        onNotify('🧪 Đã bật Test Mode — Đấu trường Team Battle LIVE ngay lập tức!');
      } else if (mode === 'auto') {
        onNotify('⏱️ Đã chuyển sang chế độ Tự động theo lịch 17/12/2026 GMT+7.');
      }
      await onRefreshBattleLogs();
    });

  const handleConfirmReturnWeb100 = () =>
    runAction('return_web_100', async () => {
      const { syncedMembers } = await returnToWeb100WithPersonalSync({
        members,
        config,
      });
      setConfirmReturnWeb100(false);
      onNotify(
        `🔄 Đã trở về Web 1.00 nguyên bản & đồng bộ bước chân cá nhân cho ${syncedMembers} thành viên (Zero Data Loss)!`
      );
    });

  const handleProvisionMissingAccounts = () =>
    runAction('provision', async () => {
      const res = await ensureTeamBattleRosterSeeded(todayDateKey);
      const parts: string[] = [];
      if (res.createdAdminSys) parts.push('tài khoản Admin (admin_sys)');
      if (res.createdPlayers.length > 0) {
        parts.push(`tài khoản mới: ${res.createdPlayers.join(', ')}`);
      }
      if (parts.length === 0) {
        onNotify(
          `✅ Toàn bộ Admin (admin_sys) và 20 tài khoản thi đấu (bao gồm Charlie, Kent, Richard) đều đã sẵn sàng trên Cloud!`
        );
      } else {
        onNotify(
          `✅ Đã đồng bộ & tạo mới ${parts.join(' & ')} mà không ảnh hưởng 17 tài khoản cũ!`
        );
      }
    });

  const handleChangeStage = (stage: TeamBattleStage) =>
    runAction(`stage_${stage}`, async () => {
      await saveTeamBattleState({ activeStage: stage });
      onNotify(
        stage === 'demo'
          ? 'Đã chuyển giai đoạn sang Demo (4 đội × 5 người).'
          : 'Đã chuyển giai đoạn sang Main Event (3 đội × 7 người).'
      );
      await onRefreshBattleLogs();
    });

  const handleChangeFogOverride = (fog: TeamBattleFogOverride) =>
    runAction(`fog_${fog}`, async () => {
      await saveTeamBattleState({ manualFogOverride: fog });
      onNotify(
        fog === 'force_open'
          ? '🔓 Đã mở công khai toàn bộ Sương Mù Chiến Thuật!'
          : fog === 'force_fog'
          ? '🔒 Đã bật chế độ Sương Mù Chiến Thuật cho toàn giải!'
          : '⏱️ Đã trả Sương Mù về chu kỳ mở khóa tự động 3 ngày.'
      );
    });

  const handleSaveUnlockDays = () =>
    runAction('unlock_days', async () => {
      const parseNums = (raw: string, fallback: number[]) => {
        const nums = raw
          .split(/[,;\s]+/)
          .map((x) => parseInt(x.trim(), 10))
          .filter((n) => Number.isFinite(n) && n >= 1 && n <= 31);
        return nums.length > 0 ? Array.from(new Set(nums)).sort((a, b) => a - b) : fallback;
      };
      const demoNums = parseNums(demoUnlockInput, [3, 6, 9, 10]);
      const mainNums = parseNums(mainUnlockInput, [3, 6, 9, 12, 15, 18, 21, 24]);
      await saveTeamBattleState({
        customUnlockDayNumbers: { demo: demoNums, main: mainNums },
      });
      setDemoUnlockInput(demoNums.join(', '));
      setMainUnlockInput(mainNums.join(', '));
      onNotify(`✅ Đã lưu lịch ngày mở khóa Sương Mù (Demo: ${demoNums.join(', ')}).`);
    });

  const handleRunSnakeDraft = () =>
    runAction('snake_draft', async () => {
      const drafted = runSnakeDraftMainTeams({
        members: playableMembers,
        demoLogs: battleLogs,
        config,
      });
      await saveTeamBattleState({
        mainTeams: drafted,
      });
      onNotify(
        `🐍 Đã chạy Snake Draft chia đều ${playableMembers.length} thành viên vào 3 đội Main Event!`
      );
    });

  const handleSyncMondayStepBase = () =>
    runAction('monday_sync', async () => {
      const res = await syncMondayAutoStepBaseDuringEvent({
        members,
        todayDateKey,
        currentWeekKey,
        config,
        forceRun: true,
      });
      onNotify(
        `🔄 Đã đồng bộ Step Base tự động từ TB tuần trước cho ${res.updatedCount} thành viên!`
      );
    });

  const handlePublishFinaleNow = () =>
    runAction('publish_finale', async () => {
      const computed = computeBattleStandings({
        config,
        stage: activeStage,
        members: playableMembers,
        logs: battleLogs,
        selectedDateKey: 'ALL',
        todayDateKey,
      });
      const created = await publishTeamBattleFinaleIfMissing(computed.seasonSummary);
      onNotify(
        created
          ? '📢 Đã xuất Bản Tin Tổng Kết Chung Cuộc lên Bảng Tin!'
          : 'ℹ️ Bản Tin Tổng Kết Chung Cuộc của giai đoạn này đã được xuất trước đó.'
      );
    });

  const handleSaveBattleSteps = () =>
    runAction('save_steps', async () => {
      const target = playableMembers.find((m) => m.id === editMemberId);
      if (!target) return;
      const parsed = Math.max(0, parseInt(editRawSteps.replace(/\D/g, ''), 10) || 0);
      await adminUpdateMemberBattleDayRawSteps({
        member: target,
        logDate: editDateKey,
        newRawSteps: parsed,
      });
      await onRefreshBattleLogs();
      onNotify(
        `✅ Đã cập nhật ${parsed.toLocaleString('en-US')} bước gốc cho ${target.name} ngày ${editDateKey}!`
      );
    });

  const handleTransferMemberTeam = (member: Member, newTeamId: string) =>
    runAction(`transfer_${member.id}`, async () => {
      const currentResolved = resolveTeamsWithMembers(config, activeStage, playableMembers);
      const updatedTeams: TeamBattleTeamConfig[] = currentResolved.map((team) => {
        const filteredIds = team.resolvedMembers
          .map((m) => m.id)
          .filter((id) => id !== member.id);
        const filteredNames = team.resolvedMembers
          .filter((m) => m.id !== member.id)
          .map((m) => m.name);

        if (team.id === newTeamId) {
          filteredIds.push(member.id);
          filteredNames.push(member.name);
        }

        return {
          id: team.id,
          name: team.name,
          color: team.color,
          memberIds: filteredIds,
          memberNames: filteredNames,
        };
      });

      await saveTeamBattleState(
        activeStage === 'main' ? { mainTeams: updatedTeams } : { demoTeams: updatedTeams }
      );
      const teamName = updatedTeams.find((t) => t.id === newTeamId)?.name || newTeamId;
      onNotify(`✅ Đã chuyển ${member.name} sang ${teamName}!`);
    });

  const handleUpdateMultiplier = (member: Member, multiplier: TeamBattleMultiplier) =>
    runAction(`mult_${member.id}`, async () => {
      await saveTeamBattleState({
        multipliersByMemberId: {
          ...(config.multipliersByMemberId || {}),
          [member.id]: multiplier,
        },
      });
      onNotify(`✅ Đã cập nhật hệ số ${member.name} thành ×${multiplier}.`);
    });

  const memberCurrentTeamMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of resolvedStageTeams) {
      for (const m of t.resolvedMembers) {
        map.set(m.id, t.id);
      }
    }
    return map;
  }, [resolvedStageTeams]);

  return (
    <div className="space-y-5">
      {/* 1. Lifecycle Master Switcher */}
      <section className="p-5 rounded-2xl bg-surface-sub border border-brand-amber/40 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink-gold flex items-center gap-2">
              <Swords className="w-5 h-5 text-brand-amber" />
              <span>Điều Khiển Trạng Thái Team Battle (systemConfig/teamBattleState)</span>
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Trạng thái hiển thị hiện tại:{' '}
              <strong className="font-mono text-ink">
                {lifecycle === 'live'
                  ? '🔴 LIVE EVENT'
                  : lifecycle === 'coming_soon'
                  ? '🟡 COMING SOON (Đếm ngược)'
                  : '⚪ WEB 1.00 NGUYÊN BẢN'}
              </strong>{' '}
              · Mode: <span className="font-mono text-brand-cyan">{config.mode}</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => handleSetMode('test_live')}
            className={`min-h-[46px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
              config.mode === 'test_live'
                ? 'bg-brand-green text-white dark:text-[#0F1115] border-brand-green'
                : 'bg-surface-card border-line hover:border-brand-green text-ink'
            }`}
          >
            <FlaskConical className="w-4 h-4 shrink-0" />
            <span>{busyKey === 'mode_test_live' ? 'Đang bật...' : '🧪 Bật Test Event'}</span>
          </button>

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => handleSetMode('auto')}
            className={`min-h-[46px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
              config.mode === 'auto'
                ? 'bg-brand-cyan text-white dark:text-[#0F1115] border-brand-cyan'
                : 'bg-surface-card border-line hover:border-brand-cyan text-ink'
            }`}
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            <span>
              {busyKey === 'mode_auto' ? 'Đang lưu...' : '⏱️ Tự động (17/12 GMT+7)'}
            </span>
          </button>

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => setConfirmReturnWeb100(true)}
            className={`min-h-[46px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
              config.mode === 'web_1_00'
                ? 'bg-brand-magenta text-white border-brand-magenta'
                : 'bg-surface-card border-brand-magenta/45 hover:bg-brand-magenta/10 text-brand-magenta'
            }`}
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>🔄 Trở về Web 1.00</span>
          </button>
        </div>

        {/* Inline confirmation banner for Return to Web 1.00 */}
        {confirmReturnWeb100 && (
          <div className="p-4 rounded-xl bg-brand-magenta/10 border border-brand-magenta/45 space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-ink">
              <AlertTriangle className="w-4 h-4 text-brand-magenta shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>Xác nhận trở về Web 1.00:</strong> Hệ thống sẽ ẩn Tab ⚔️ Battle, khôi phục
                thanh điều hướng 4 Tab Web 1.00 gốc và tự động đồng bộ toàn bộ bước chân cá nhân
                phát sinh trong giải vào thống kê chính thức (tuyệt đối không xóa dữ liệu nào).
              </div>
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setConfirmReturnWeb100(false)}
                className="min-h-[40px] px-3.5 rounded-lg bg-surface-card border border-line text-xs font-medium text-ink-muted cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={handleConfirmReturnWeb100}
                className="min-h-[40px] px-4 rounded-lg bg-brand-magenta text-white text-xs font-bold cursor-pointer"
              >
                {busyKey === 'return_web_100'
                  ? 'Đang đồng bộ & chuyển...'
                  : 'Xác nhận Trở về Web 1.00'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Account Audit & Additive Provisioning (Zero Data Loss) */}
      <section className="p-5 rounded-2xl bg-surface-sub border border-line space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-brand-green" />
              <span>Kiểm Soát 20 Tài Khoản Thi Đấu & Tài Khoản Admin Độc Lập</span>
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Giữ nguyên 100% 17 tài khoản hiện có (khớp <strong>Toàn / Toàn Ròm</strong> không tạo
              trùng) và chỉ bổ sung tài khoản còn thiếu.
            </p>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={handleProvisionMissingAccounts}
            className="min-h-[44px] px-4 rounded-xl bg-brand-green hover:opacity-90 disabled:opacity-50 text-white dark:text-[#0F1115] font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>
              {busyKey === 'provision'
                ? 'Đang đồng bộ 3 Acc...'
                : missingCount > 0
                ? '➕ Đồng bộ & Tạo 3 Acc Mới (Charlie, Kent, Richard)'
                : '✅ Đồng bộ lại 3 Acc Mới (Đã đủ Admin + 20 Acc)'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div
            className={`p-3 rounded-xl border flex items-center justify-between ${
              hasAdminSys
                ? 'bg-brand-green/10 border-brand-green/40'
                : 'bg-brand-amber/10 border-brand-amber/40'
            }`}
          >
            <span className="font-semibold text-ink">🛡️ Admin Hệ Thống (admin_sys)</span>
            <span
              className={`font-mono font-bold ${
                hasAdminSys ? 'text-brand-green' : 'text-brand-amber'
              }`}
            >
              {hasAdminSys ? 'Đã sẵn sàng' : 'Chưa tạo'}
            </span>
          </div>

          {rosterAudit.missingAudit.map((acc) => (
            <div
              key={acc.name}
              className={`p-3 rounded-xl border flex items-center justify-between ${
                acc.matched
                  ? 'bg-brand-green/10 border-brand-green/40'
                  : 'bg-brand-amber/10 border-brand-amber/40'
              }`}
            >
              <span className="font-semibold text-ink inline-flex items-center gap-2 min-w-0">
                <UserAvatar
                  user={
                    acc.matched ?? {
                      name: acc.name,
                      teamId: acc.teamId,
                    }
                  }
                  size="sm"
                />
                <span className="truncate">{acc.name}</span>
                <span className="px-1.5 py-0.5 rounded bg-brand-green/15 border border-brand-green/40 text-[10px] font-bold text-brand-green shrink-0">
                  Mới
                </span>
                <span className="inline-flex items-center gap-1 text-ink-muted font-normal shrink-0">
                  (
                  <TeamAvatar teamId={acc.teamId} size="xs" />
                  <span>{acc.teamId === 'team_1' ? 'Happy Feets' : 'Baby Sharks'}</span>)
                </span>
              </span>
              <span
                className={`font-mono font-bold ${
                  acc.matched ? 'text-brand-green' : 'text-brand-amber'
                }`}
              >
                {acc.matched ? `Đã có (${acc.matched.name})` : 'Cần tạo mới'}
              </span>
            </div>
          ))}
        </div>

        <div className="text-[11px] text-ink-muted">
          <strong className="text-ink">17 tài khoản hiện hữu được bảo toàn:</strong>{' '}
          {rosterAudit.existingAudit
            .map((e) =>
              e.matched
                ? `${e.matched.name} ✓`
                : `${e.canonical} (chưa thấy)`
            )
            .join(' · ')}
        </div>
      </section>

      {/* 3. Stage, Fog of War & Special Automation Triggers */}
      <section className="p-5 rounded-2xl bg-surface-sub border border-line space-y-4">
        <h3 className="text-sm font-bold text-ink">
          ⚙️ Giai Đoạn, Sương Mù Chiến Thuật & Tự Động Hóa
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Stage toggle */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink-muted">Giai đoạn giải đấu</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => handleChangeStage('demo')}
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                  activeStage === 'demo'
                    ? 'bg-brand-cyan text-white dark:text-[#0F1115] border-brand-cyan'
                    : 'bg-surface-card border-line text-ink-muted hover:text-ink'
                }`}
              >
                GĐ 1: Demo (4 Đội)
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => handleChangeStage('main')}
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                  activeStage === 'main'
                    ? 'bg-brand-cyan text-white dark:text-[#0F1115] border-brand-cyan'
                    : 'bg-surface-card border-line text-ink-muted hover:text-ink'
                }`}
              >
                GĐ 2: Main (3 Đội)
              </button>
            </div>
          </div>

          {/* Fog override */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink-muted">
              Ghi đè Sương Mù Chiến Thuật (Fog of War)
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['auto', 'Tự động', null],
                  ['force_open', 'Mở hết', Eye],
                  ['force_fog', 'Bật Mù', EyeOff],
                ] as const
              ).map(([val, label, IconComp]) => (
                <button
                  key={val}
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => handleChangeFogOverride(val)}
                  className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                    config.manualFogOverride === val
                      ? 'bg-brand-amber text-[#14161A] border-brand-amber'
                      : 'bg-surface-card border-line text-ink-muted hover:text-ink'
                  }`}
                >
                  {IconComp && <IconComp className="w-3.5 h-3.5 shrink-0" />}
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Custom Unlock Days */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold text-ink-muted mb-1">
              Ngày mở khóa Demo (1–10)
            </label>
            <input
              type="text"
              value={demoUnlockInput}
              onChange={(e) => setDemoUnlockInput(e.target.value)}
              placeholder="3, 6, 9, 10"
              className="w-full min-h-[44px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-xs font-mono text-ink"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold text-ink-muted mb-1">
              Ngày mở khóa Main (1–24)
            </label>
            <input
              type="text"
              value={mainUnlockInput}
              onChange={(e) => setMainUnlockInput(e.target.value)}
              placeholder="3, 6, 9, 12, 15, 18, 21, 24"
              className="w-full min-h-[44px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-xs font-mono text-ink"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={handleSaveUnlockDays}
              className="w-full min-h-[44px] px-3 rounded-xl bg-brand-cyan text-white dark:text-[#0F1115] font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Lưu</span>
            </button>
          </div>
        </div>

        {/* One-tap Automation Triggers */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={handleRunSnakeDraft}
            className="min-h-[44px] px-3.5 rounded-xl bg-surface-card hover:bg-surface-hover border border-brand-green/50 text-xs font-semibold text-brand-green inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Shuffle className="w-4 h-4" />
            <span>
              {busyKey === 'snake_draft'
                ? 'Đang chạy Draft...'
                : '🐍 Chạy Snake Draft (3 Đội Main)'}
            </span>
          </button>

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={handleSyncMondayStepBase}
            className="min-h-[44px] px-3.5 rounded-xl bg-surface-card hover:bg-surface-hover border border-brand-cyan/50 text-xs font-semibold text-brand-cyan inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>
              {busyKey === 'monday_sync'
                ? 'Đang đồng bộ...'
                : '🔄 Đồng bộ Step Base Thứ Hai'}
            </span>
          </button>

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={handlePublishFinaleNow}
            className="min-h-[44px] px-3.5 rounded-xl bg-surface-card hover:bg-surface-hover border border-brand-amber/50 text-xs font-semibold text-brand-amber inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Megaphone className="w-4 h-4" />
            <span>
              {busyKey === 'publish_finale'
                ? 'Đang xuất...'
                : '📢 Xuất Tổng Kết 06:00 AM'}
            </span>
          </button>
        </div>
      </section>

      {/* 4. Edit Raw Steps by Date (writes directly to dailyLogs) */}
      <section className="p-5 rounded-2xl bg-surface-sub border border-line space-y-3">
        <h3 className="text-sm font-bold text-ink">
          ✏️ Chỉnh Sửa Số Bước Gốc (rawSteps) Theo Ngày Bất Kỳ
        </h3>
        <p className="text-xs text-ink-muted">
          Ghi trực tiếp vào nhật ký chính thức <span className="font-mono">dailyLogs</span> — tự động
          cập nhật cả Biểu đồ Tiến Độ cá nhân lẫn Bảng điểm Đội (có áp trần 15.000 × hệ số).
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <select
            value={editMemberId}
            onChange={(e) => setEditMemberId(e.target.value)}
            className="sm:col-span-4 min-h-[44px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-xs text-ink"
          >
            {playableMembers.map((m) => (
              <option key={m.id} value={m.id} className="bg-surface-card text-ink">
                {m.name} (×{getMemberBattleMultiplier(m, config)})
              </option>
            ))}
          </select>

          <input
            type="date"
            value={editDateKey}
            onChange={(e) => setEditDateKey(e.target.value)}
            className="sm:col-span-3 min-h-[44px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-xs font-mono text-ink"
          />

          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={200000}
            value={editRawSteps}
            onChange={(e) => setEditRawSteps(e.target.value)}
            placeholder="Số bước gốc"
            className="sm:col-span-3 min-h-[44px] px-3 rounded-xl bg-surface-card border border-line text-base sm:text-xs font-mono font-bold text-ink"
          />

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={handleSaveBattleSteps}
            className="sm:col-span-2 min-h-[44px] px-3 rounded-xl bg-brand-green text-white dark:text-[#0F1115] font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{busyKey === 'save_steps' ? '...' : 'Lưu'}</span>
          </button>
        </div>
      </section>

      {/* 5. Per-Member Team Transfer & Multiplier Matrix */}
      <section className="p-5 rounded-2xl bg-surface-sub border border-line space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">
            👥 Điều Chuyển Đội ({activeStage === 'demo' ? '4 Đội Demo' : '3 Đội Main'}) &amp; Hệ Số
            Nhân (×1.0 / ×1.3 / ×1.6)
          </h3>
          <span className="text-xs font-mono text-ink-muted">
            {playableMembers.length} VĐV (đã ẩn admin_sys)
          </span>
        </div>

        {/* Team Roster Quick Overview with Wacom Doodle Avatars */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {resolvedStageTeams.map((team) => (
            <div
              key={team.id}
              className="px-2.5 py-2 rounded-xl bg-surface-card border border-line flex items-center justify-between gap-2 min-w-0"
            >
              <div className="flex items-center gap-2 min-w-0">
                <TeamAvatar teamId={team.id} teamName={team.name} size="xs" />
                <span
                  style={{ color: team.color }}
                  className="text-xs font-bold truncate"
                >
                  {team.name}
                </span>
              </div>
              <span className="text-[11px] font-mono text-ink-muted shrink-0">
                {team.resolvedMembers.length} TV
              </span>
            </div>
          ))}
        </div>

        <div className="divide-y divide-line">
          {playableMembers.map((m) => {
            const currentTeamId = memberCurrentTeamMap.get(m.id) || '';
            const currentMult = getMemberBattleMultiplier(m, config);

            return (
              <div
                key={m.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar
                    user={{ ...m, teamId: currentTeamId || undefined }}
                    size="md"
                    showRing={currentMult > 1}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">{m.name}</div>
                    <div className="text-[11px] font-mono text-ink-muted truncate">
                      Hôm nay: {m.todaySteps.toLocaleString('en-US')} bước gốc · Base:{' '}
                      {m.week1Capacity.toLocaleString('en-US')}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-1.5 pl-2 pr-1 rounded-xl bg-surface-card border border-line">
                    <TeamAvatar teamId={currentTeamId || undefined} size="xs" />
                    <select
                      value={currentTeamId}
                      disabled={busyKey !== null}
                      onChange={(e) => handleTransferMemberTeam(m, e.target.value)}
                      className="min-h-[38px] pr-2 bg-transparent text-base sm:text-xs font-semibold text-ink cursor-pointer focus:outline-none"
                      aria-label={`Chọn đội cho ${m.name}`}
                    >
                      <option value="">-- Chưa xếp đội --</option>
                      {resolvedStageTeams.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="inline-flex items-center p-0.5 rounded-xl bg-surface-card border border-line">
                    {([1, 1.3, 1.6] as TeamBattleMultiplier[]).map((mult) => (
                      <button
                        key={mult}
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => handleUpdateMultiplier(m, mult)}
                        className={`min-h-[36px] px-2.5 rounded-lg text-xs font-mono font-bold cursor-pointer transition-colors ${
                          currentMult === mult
                            ? mult === 1.6
                              ? 'bg-brand-magenta text-white'
                              : mult === 1.3
                              ? 'bg-brand-amber text-[#14161A]'
                              : 'bg-brand-cyan text-white dark:text-[#0F1115]'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        ×{mult}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
