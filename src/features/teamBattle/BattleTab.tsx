import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Share2,
  Shield,
  Swords,
  Trophy,
  Unlock,
  Users,
} from 'lucide-react';
import { TeamAvatar } from '../../components/TeamAvatar';
import { UserAvatar } from '../../components/UserAvatar';
import { FirestoreDailyLogDoc } from '../../lib/firestoreSync';
import { Member, SharePayload, ThemeMode } from '../../types/wacom';
import { formatDateKeyDM } from '../../utils/scoring';
import {
  BATTLE_DAILY_RAW_CAP,
  computeBattleStandings,
  findMemberBattleTeam,
  formatCompactBattleSteps,
  getBattleDayNumber,
  getMemberBattleMultiplier,
  getMultiplierBadgeText,
  getStageDateBounds,
  isFogUnlockedForDate,
  isPureSystemAdmin,
  resolveActiveBattleStage,
  resolveTeamsWithMembers,
} from './rules';
import { TeamBattleCountdownBanner } from './TeamBattleCountdownBanner';
import {
  BattleMemberScore,
  TeamBattleLifecycle,
  TeamBattleStage,
  TeamBattleStateConfig,
} from './types';

interface BattleTabProps {
  lifecycle: TeamBattleLifecycle;
  config: TeamBattleStateConfig;
  members: Member[];
  activeMember: Member;
  /** True ONLY when logged in directly as `admin_sys` (Alex defaults to Fair Player View!) */
  canSeeThroughFog: boolean;
  battleLogs: FirestoreDailyLogDoc[];
  loadingLogs: boolean;
  todayDateKey: string;
  theme: ThemeMode;
  onShare: (payload: SharePayload) => void;
}

export const BattleTab: React.FC<BattleTabProps> = React.memo(
  ({
    lifecycle,
    config,
    members,
    activeMember,
    canSeeThroughFog,
    battleLogs,
    loadingLogs,
    todayDateKey,
    theme,
    onShare,
  }) => {
    const defaultStage = resolveActiveBattleStage(config, todayDateKey);
    const [viewStage, setViewStage] = useState<TeamBattleStage>(defaultStage);
    const [chartMode, setChartMode] = useState<'stacked' | 'total'>('stacked');
    const [scopeDate, setScopeDate] = useState<string>('ALL');
    const [selectedSegment, setSelectedSegment] = useState<BattleMemberScore | null>(null);
    const [hoveredSegment, setHoveredSegment] = useState<BattleMemberScore | null>(null);
    const [selectedHiddenTeamId, setSelectedHiddenTeamId] = useState<string | null>(null);
    const [hoveredHiddenTeamId, setHoveredHiddenTeamId] = useState<string | null>(null);

    const activeTooltipSegment = hoveredSegment ?? selectedSegment;
    const activeHiddenTeamId = hoveredHiddenTeamId ?? selectedHiddenTeamId;
    const memberById = useMemo(
      () => new Map(members.map((m) => [m.id, m])),
      [members]
    );

    const stageBounds = useMemo(
      () => getStageDateBounds(config, viewStage),
      [config, viewStage]
    );

    const battleChartRef = useRef<HTMLElement>(null);

    useEffect(() => {
      if (!selectedSegment && !selectedHiddenTeamId) return;
      const handleOutsidePointerDown = (e: PointerEvent) => {
        if (battleChartRef.current && !battleChartRef.current.contains(e.target as Node)) {
          setSelectedSegment(null);
          setSelectedHiddenTeamId(null);
        }
      };
      document.addEventListener('pointerdown', handleOutsidePointerDown);
      return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
    }, [selectedSegment, selectedHiddenTeamId]);

    const demoTeamsResolved = useMemo(
      () => (lifecycle === 'coming_soon' ? resolveTeamsWithMembers(config, 'demo', members) : []),
      [lifecycle, config, members]
    );

    const viewerTeam = useMemo(
      () =>
        isPureSystemAdmin(activeMember)
          ? null
          : findMemberBattleTeam(config, viewStage, members, activeMember.id),
      [activeMember, config, members, viewStage]
    );

    const effectiveSelectedDate = useMemo(() => {
      if (scopeDate === 'ALL') return 'ALL';
      return scopeDate;
    }, [scopeDate]);

    const fogCheckDate =
      effectiveSelectedDate === 'ALL' ? todayDateKey : effectiveSelectedDate;
    const isFogUnlocked = useMemo(
      () => isFogUnlockedForDate(config, viewStage, fogCheckDate),
      [config, viewStage, fogCheckDate]
    );
    const fogActive = !isFogUnlocked;

    const battleMetrics = useMemo(() => {
      if (lifecycle === 'coming_soon') {
        return {
          dayStandings: [],
          seasonStandings: [],
          dailyMvps: [],
          seasonSummary: {
            stage: viewStage,
            stageLabel: stageBounds.label,
            startDate: stageBounds.startDate,
            endDate: stageBounds.endDate,
            standings: [],
            goldenBoot: null,
            backboneAwards: [],
          },
          availableDates: [],
        };
      }
      return computeBattleStandings({
        config,
        stage: viewStage,
        members,
        logs: battleLogs,
        selectedDateKey: effectiveSelectedDate,
        todayDateKey,
      });
    }, [
      lifecycle,
      config,
      viewStage,
      stageBounds.label,
      stageBounds.startDate,
      stageBounds.endDate,
      members,
      battleLogs,
      effectiveSelectedDate,
      todayDateKey,
    ]);

    const activeStandings =
      effectiveSelectedDate === 'ALL'
        ? battleMetrics.seasonStandings
        : battleMetrics.dayStandings;

    // Alphabetical member lists per team so opponent rosters under Fog of War NEVER leak step ranking order
    const alphabeticalMembersByTeamId = useMemo(() => {
      const map = new Map<string, BattleMemberScore[]>();
      for (const team of activeStandings) {
        map.set(
          team.teamId,
          [...team.membersDescending].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
        );
      }
      return map;
    }, [activeStandings]);

    const activeHiddenTeam = useMemo(() => {
      if (!activeHiddenTeamId || !fogActive || canSeeThroughFog) return null;
      const found = activeStandings.find((t) => t.teamId === activeHiddenTeamId) ?? null;
      if (!found || found.teamId === viewerTeam?.id) return null;
      return found;
    }, [activeHiddenTeamId, fogActive, canSeeThroughFog, activeStandings, viewerTeam?.id]);

    const currentDayNum = getBattleDayNumber(config, viewStage, todayDateKey);
    const unlockDaysList =
      viewStage === 'main'
        ? config.customUnlockDayNumbers.main
        : config.customUnlockDayNumbers.demo;

    const maxVisibleSteps = useMemo(() => {
      const vals = activeStandings.map((t) => {
        const hidden = fogActive && !canSeeThroughFog && t.teamId !== viewerTeam?.id;
        if (hidden) return 0;
        return effectiveSelectedDate === 'ALL'
          ? t.cumulativeEffectiveSteps
          : t.dayEffectiveSteps;
      });
      return Math.max(10000, ...vals);
    }, [activeStandings, fogActive, canSeeThroughFog, viewerTeam?.id, effectiveSelectedDate]);

    const handleShareBattleChart = async () => {
      const { buildTeamBattleChartCanvas } = await import('./TeamBattleChartShare');
      const scopeLabel =
        effectiveSelectedDate === 'ALL'
          ? `Tổng tích lũy · ${stageBounds.label}`
          : `Ngày ${formatDateKeyDM(effectiveSelectedDate)} · ${stageBounds.label}`;
      const canvas = await buildTeamBattleChartCanvas({
        title: `Wacom Team Battle (${chartMode === 'stacked' ? 'Cột Cộng Dồn' : 'Cột Tổng'})`,
        subtitle: scopeLabel,
        standings: activeStandings,
        chartMode,
        fogActive,
        viewerTeamId: viewerTeam?.id ?? null,
        canSeeAll: canSeeThroughFog,
        scopeIsSeason: effectiveSelectedDate === 'ALL',
        theme,
      });
      onShare({
        title: `Wacom Team Battle · ${scopeLabel}`,
        highlight: `${activeStandings[0]?.teamName || 'Team Battle'} dẫn đầu`,
        summary: 'The Walking Wacom — Team Battle',
        imageDataUrl: canvas.toDataURL('image/png'),
        canvas,
        theme,
        fileName: `Wacom_TeamBattle_${viewStage}_${effectiveSelectedDate}.png`,
      });
    };

    // =========================================================================
    // PHASE 1: COMING SOON SCREEN (Before 00:00 17/12/2026 GMT+7)
    // =========================================================================
    if (lifecycle === 'coming_soon') {
      return (
        <div className="space-y-6">
          <TeamBattleCountdownBanner onOpenBattleTab={() => {}} compact />

          {/* Locked Arena Preview */}
          <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-mono text-brand-amber font-semibold">
                  <Lock className="w-3.5 h-3.5" />
                  <span>ĐẤU TRƯỜNG TẠM KHÓA ĐẾN 00:00 NGÀY 17/12/2026</span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-ink">
                  Bảng Xếp Hạng &amp; Biểu Đồ Thi Đấu Sắp Mở Khóa
                </h2>
              </div>
              <div className="text-xs font-mono text-ink-muted">
                Trần ngày: {BATTLE_DAILY_RAW_CAP.toLocaleString('en-US')} bước thô · Điểm ngày: 4 – 3 – 2 – 1
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-1.5">
                <div className="font-semibold text-ink">Giai đoạn 1 · Demo (10 ngày)</div>
                <div className="font-mono text-ink-gold">17/12/2026 – 26/12/2026</div>
                <p className="text-ink-muted leading-relaxed">
                  4 đội × 5 thành viên (20 người). Mở khóa sương mù công khai vào Ngày 3, 6, 9 và 10.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-1.5">
                <div className="font-semibold text-ink">Giai đoạn 2 · Main Event (24 ngày)</div>
                <div className="font-mono text-brand-cyan">28/12/2026 – 20/01/2027</div>
                <p className="text-ink-muted leading-relaxed">
                  27/12 chạy Snake Draft chia 21 người thành 3 đội × 7 người. Mở khóa sương mù chu kỳ 3 ngày (3, 6, 9, 12, 15, 18, 21, 24).
                </p>
              </div>
              <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-1.5">
                <div className="font-semibold text-ink">Hệ số ưu tiên &amp; Nộp bù 18:00</div>
                <div className="font-mono text-brand-green">Nữ đã kết hôn ×1.6 · Nữ độc thân ×1.3</div>
                <p className="text-ink-muted leading-relaxed">
                  Nam ×1.0. Cho phép nộp bù ảnh Hôm qua trước 18:00 GMT+7 (riêng ngày cuối chốt sổ 23:59).
                </p>
              </div>
            </div>
          </section>

          {/* 4 Demo Teams Roster Preview */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-bold text-ink flex items-center gap-2">
                <Users className="w-4 h-4 text-brand-cyan" />
                <span>Danh Sách Chia 4 Đội — Giai Đoạn Demo (20 Thành Viên)</span>
              </h3>
              <span className="text-xs text-ink-muted">
                Nhận diện đồng đội trước giờ khai mạc
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {demoTeamsResolved.map((team) => {
                const isMyTeam = team.resolvedMembers.some((m) => m.id === activeMember.id);
                return (
                  <div
                    key={team.id}
                    className={`bg-surface-card rounded-2xl p-4 sm:p-5 border transition-colors ${
                      isMyTeam ? 'border-brand-cyan ring-1 ring-brand-cyan/30' : 'border-line'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-line">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamAvatar
                          teamId={team.id}
                          teamName={team.name}
                          size="md"
                          showRing={isMyTeam}
                        />
                        <h4 className="font-bold text-ink text-base truncate">{team.name}</h4>
                        {isMyTeam && (
                          <span className="text-xs font-semibold text-brand-cyan shrink-0">· Đội của bạn</span>
                        )}
                      </div>
                      <span className="text-xs font-mono text-ink-muted">
                        {Math.max(team.memberNames.length, team.resolvedMembers.length)} thành viên
                      </span>
                    </div>

                    <div className="divide-y divide-line/60">
                      {team.memberNames.map((canonicalName) => {
                        const matched = team.resolvedMembers.find(
                          (m) =>
                            m.name.toLowerCase().includes(canonicalName.toLowerCase()) ||
                            (canonicalName === 'Toàn' && m.name.toLowerCase().includes('toàn'))
                        );
                        const mult = matched
                          ? getMemberBattleMultiplier(matched, config)
                          : getMemberBattleMultiplier({ id: '', name: canonicalName }, config);
                        const isMe = matched?.id === activeMember.id;

                        return (
                          <div
                            key={`${team.id}_${canonicalName}`}
                            className="py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <UserAvatar
                                user={
                                  matched ?? {
                                    name: canonicalName,
                                    teamColor: team.color,
                                  }
                                }
                                size="md"
                                showRing={isMe}
                                ringColor={team.color}
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-ink truncate">
                                  {matched ? matched.name : canonicalName}
                                  {isMe && (
                                    <span className="ml-1.5 text-xs font-medium text-brand-cyan">
                                      (Bạn)
                                    </span>
                                  )}
                                </div>
                                {!matched && (
                                  <div className="text-[11px] text-ink-muted">
                                    Sẵn sàng kích hoạt acc mới
                                  </div>
                                )}
                              </div>
                            </div>

                            <span
                              className={`text-xs font-mono tabular-nums shrink-0 ${
                                mult > 1
                                  ? 'text-brand-magenta font-bold'
                                  : 'text-ink-muted'
                              }`}
                            >
                              {getMultiplierBadgeText(mult)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      );
    }

    // =========================================================================
    // PHASE 2: LIVE TEAM BATTLE ARENA
    // =========================================================================
    return (
      <div className="space-y-6">
        {/* Top Stage Control Bar & Fog of War Status */}
        <section className="bg-surface-card border border-line rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <Swords className="w-4 h-4 text-brand-magenta shrink-0" />
                <span className="font-bold text-brand-magenta">LIVE ARENA</span>
                <span className="text-ink-faint">·</span>
                <span className="text-ink-muted">{stageBounds.label}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-ink">
                Đấu Trường Wacom Team Battle
              </h2>
            </div>

            {/* Stage Selector & Share Button */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-1 rounded-xl bg-surface-sub border border-line">
                <button
                  type="button"
                  onClick={() => {
                    setViewStage('demo');
                    setScopeDate('ALL');
                    setSelectedSegment(null);
                    setSelectedHiddenTeamId(null);
                    setHoveredHiddenTeamId(null);
                  }}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    viewStage === 'demo'
                      ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Demo (4 Đội)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewStage('main');
                    setScopeDate('ALL');
                    setSelectedSegment(null);
                    setSelectedHiddenTeamId(null);
                    setHoveredHiddenTeamId(null);
                  }}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    viewStage === 'main'
                      ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Main Event (3 Đội)
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  handleShareBattleChart().catch(() => {});
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-semibold text-ink-gold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Share2 className="w-4 h-4 text-brand-amber shrink-0" />
                <span>📲 Share .PNG</span>
              </button>
            </div>
          </div>

          {/* Fog of War Status Strip */}
          <div
            className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              canSeeThroughFog
                ? 'bg-brand-magenta/10 border-brand-magenta/35 text-ink'
                : fogActive
                ? 'bg-brand-amber/10 border-brand-amber/35 text-ink-gold'
                : 'bg-brand-green/10 border-brand-green/35 text-brand-green'
            }`}
          >
            <div className="flex items-start sm:items-center gap-2">
              {canSeeThroughFog ? (
                <Shield className="w-4 h-4 text-brand-magenta shrink-0 mt-0.5 sm:mt-0" />
              ) : fogActive ? (
                <EyeOff className="w-4 h-4 text-brand-amber shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <Unlock className="w-4 h-4 text-brand-green shrink-0 mt-0.5 sm:mt-0" />
              )}
              <span>
                {canSeeThroughFog ? (
                  <>
                    <strong>Chế độ Quản trị Admin (X-Ray):</strong> Đang xem xuyên Sương mù chiến thuật toàn bộ các đội.
                  </>
                ) : fogActive ? (
                  <>
                    <strong>🔒 Sương Mù Chiến Thuật đang kích hoạt:</strong> Bạn chỉ thấy bước quy đổi của đội mình (
                    <strong>{viewerTeam?.name || 'Chưa xếp đội'}</strong>); số bước đội đối thủ được ẩn (vẫn hiện điểm xếp hạng sau khi chốt ngày).
                  </>
                ) : (
                  <>
                    <strong>🔓 Ngày Mở Khóa Công Khai:</strong> Toàn bộ số bước quy đổi của tất cả các đội đang được mở công khai hôm nay!
                  </>
                )}
              </span>
            </div>
            <div className="text-[11px] font-mono shrink-0 text-ink-muted">
              Lịch mở khóa: Ngày {unlockDaysList.join(', ')}
              {currentDayNum >= 1 && currentDayNum <= stageBounds.totalDays
                ? ` · Hôm nay: Ngày ${currentDayNum}/${stageBounds.totalDays}`
                : ''}
            </div>
          </div>

          {/* Day Filter Scroller + Stacked / Total Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
              <button
                type="button"
                onClick={() => {
                  setScopeDate('ALL');
                  setSelectedSegment(null);
                  setSelectedHiddenTeamId(null);
                  setHoveredHiddenTeamId(null);
                }}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                  effectiveSelectedDate === 'ALL'
                    ? 'bg-ink text-surface-app'
                    : 'bg-surface-sub text-ink-muted hover:text-ink border border-line'
                }`}
              >
                Cả mùa giải
              </button>
              {battleMetrics.availableDates.map((dk, idx) => {
                const dayNum = idx + 1;
                const isUnlock = unlockDaysList.includes(dayNum);
                const active = effectiveSelectedDate === dk;
                return (
                  <button
                    key={dk}
                    type="button"
                    onClick={() => {
                      setScopeDate(dk);
                      setSelectedSegment(null);
                      setSelectedHiddenTeamId(null);
                      setHoveredHiddenTeamId(null);
                    }}
                    className={`min-h-[38px] px-2.5 rounded-lg text-xs font-mono shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'bg-brand-cyan text-white dark:text-[#0F1115] font-bold'
                        : 'bg-surface-sub text-ink-muted hover:text-ink border border-line'
                    }`}
                    title={`Ngày ${dayNum} (${formatDateKeyDM(dk)})${isUnlock ? ' — Mở khóa công khai' : ''}`}
                  >
                    N{dayNum} {isUnlock ? '🔓' : ''}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex p-1 rounded-xl bg-surface-sub border border-line shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setChartMode('stacked')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  chartMode === 'stacked'
                    ? 'bg-surface-card text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Cột Cộng Dồn</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setChartMode('total');
                  setSelectedSegment(null);
                }}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  chartMode === 'total'
                    ? 'bg-surface-card text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Cột Tổng</span>
              </button>
            </div>
          </div>
        </section>

        {/* Main Interactive Stacked / Total Team Comparison Chart */}
        <section
          ref={battleChartRef}
          className="bg-surface-card border border-line rounded-2xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-ink">
                Biểu Đồ So Sánh Đội ({chartMode === 'stacked' ? 'Cột Cộng Dồn Chi Tiết' : 'Tổng Bước Quy Đổi'})
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                {chartMode === 'stacked'
                  ? 'Sắp xếp từ dưới lên trên theo đóng góp giảm dần. Rê chuột hoặc chạm vào từng tầng màu để xem chi tiết.'
                  : 'Tổng bước quy đổi (trần 15.000 bước thô/ngày × hệ số ưu tiên).'}
              </p>
            </div>
            {loadingLogs && (
              <span className="text-xs font-mono text-brand-cyan">Đang đồng bộ dữ liệu...</span>
            )}
          </div>

          {/* Live Interactive Tooltip Bar (Always legible on both Mobile Touch & Desktop Hover) */}
          <div className="min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-sub border border-line flex flex-wrap items-center justify-between gap-2 text-xs">
            {activeTooltipSegment ? (
              <>
                <div className="flex items-center gap-2 font-semibold text-ink min-w-0">
                  <UserAvatar
                    user={
                      memberById.get(activeTooltipSegment.memberId) ?? {
                        id: activeTooltipSegment.memberId,
                        name: activeTooltipSegment.name,
                        avatarUrl: activeTooltipSegment.avatarUrl,
                        segmentColor: activeTooltipSegment.segmentColor,
                      }
                    }
                    size="sm"
                    showRing
                    ringColor={activeTooltipSegment.segmentColor}
                  />
                  <span className="inline-flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="truncate">{activeTooltipSegment.name}</span>
                    <span className="inline-flex items-center gap-1 text-ink-muted shrink-0">
                      (
                      <TeamAvatar
                        teamId={activeTooltipSegment.teamId}
                        teamName={activeTooltipSegment.teamName}
                        size="xs"
                      />
                      <span>{activeTooltipSegment.teamName}</span>):
                    </span>{' '}
                    <strong className="font-mono text-ink-gold">
                      {activeTooltipSegment.effectiveSteps.toLocaleString('en-US')} bước
                    </strong>{' '}
                    ({activeTooltipSegment.contributionPct}% đóng góp)
                  </span>
                </div>
                <span className="font-mono text-[11px] text-ink-muted">
                  Bước thô: {activeTooltipSegment.rawSteps.toLocaleString('en-US')} · Hệ số ×
                  {activeTooltipSegment.multiplier}
                </span>
              </>
            ) : activeHiddenTeam ? (
              <div className="w-full space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-ink min-w-0">
                    <TeamAvatar
                      teamId={activeHiddenTeam.teamId}
                      teamName={activeHiddenTeam.teamName}
                      size="xs"
                    />
                    <span className="truncate">
                      Đội hình {activeHiddenTeam.teamName} ({activeHiddenTeam.memberCount} thành viên)
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-brand-amber shrink-0">
                    🔒 Đang ẩn thành tích
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(alphabeticalMembersByTeamId.get(activeHiddenTeam.teamId) || []).map((m) => (
                    <span
                      key={m.memberId}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-surface-card border border-line text-[11px] font-medium text-ink max-w-full"
                    >
                      <UserAvatar
                        user={
                          memberById.get(m.memberId) ?? {
                            id: m.memberId,
                            name: m.name,
                            avatarUrl: m.avatarUrl,
                            teamColor: activeHiddenTeam.teamColor,
                          }
                        }
                        size="xs"
                        ringColor={activeHiddenTeam.teamColor}
                      />
                      <span className="truncate">{m.name}</span>
                      {m.multiplier > 1 && (
                        <span className="text-[10px] font-mono font-bold text-brand-magenta shrink-0">
                          ×{m.multiplier}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <span className="text-ink-muted flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-brand-cyan shrink-0" />
                <span>
                  Chạm hoặc rê chuột vào từng tầng màu (hoặc cột đội đối thủ 🔒) để xem danh sách thành viên và chi tiết.
                </span>
              </span>
            )}
          </div>

          {/* Bar Chart Canvas Area */}
          <div className="pt-6 pb-2">
            <div
              className={`grid gap-3 sm:gap-6 items-end h-[300px] sm:h-[340px] border-b border-line pb-1 ${
                activeStandings.length <= 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {activeStandings.map((team, teamIdx) => {
                const isHidden =
                  fogActive && !canSeeThroughFog && team.teamId !== viewerTeam?.id;
                const val =
                  effectiveSelectedDate === 'ALL'
                    ? team.cumulativeEffectiveSteps
                    : team.dayEffectiveSteps;
                const heightPct =
                  val > 0 ? Math.max(12, Math.min(92, Math.round((val / maxVisibleSteps) * 90))) : 4;
                const isHiddenTooltipOpen = isHidden && activeHiddenTeamId === team.teamId;
                const hiddenRoster = isHidden
                  ? alphabeticalMembersByTeamId.get(team.teamId) || []
                  : [];
                const hiddenTooltipAlignClass =
                  teamIdx === 0
                    ? 'left-0'
                    : teamIdx === activeStandings.length - 1
                    ? 'right-0'
                    : 'left-1/2 -translate-x-1/2';

                return (
                  <div
                    key={team.teamId}
                    className="relative h-full flex flex-col items-center justify-end gap-1.5 min-w-0"
                  >
                    {/* Floating Pop-up Tooltip for Hidden Opponent Team (Shows Roster, Masks Steps & %) */}
                    {isHiddenTooltipOpen && (
                      <div
                        role="tooltip"
                        className={`absolute bottom-[calc(44%+34px)] ${hiddenTooltipAlignClass} z-40 w-56 sm:w-64 pointer-events-none rounded-xl bg-surface-card/98 backdrop-blur-md border border-line-strong shadow-2xl p-3 text-left space-y-2`}
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-line">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <TeamAvatar
                              teamId={team.teamId}
                              teamName={team.teamName}
                              size="xs"
                            />
                            <span className="text-xs font-bold text-ink truncate">
                              {team.teamName}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono font-semibold text-brand-amber shrink-0">
                            🔒 Đang ẩn thành tích
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {hiddenRoster.map((m) => (
                            <div
                              key={m.memberId}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <UserAvatar
                                  user={
                                    memberById.get(m.memberId) ?? {
                                      id: m.memberId,
                                      name: m.name,
                                      avatarUrl: m.avatarUrl,
                                      teamColor: team.teamColor,
                                    }
                                  }
                                  size="xs"
                                  ringColor={team.teamColor}
                                />
                                <span className="font-medium text-ink truncate">{m.name}</span>
                                {m.multiplier > 1 && (
                                  <span className="text-[10px] font-mono font-bold text-brand-magenta shrink-0">
                                    ×{m.multiplier}
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] font-mono text-ink-muted shrink-0">
                                🔒 Ẩn
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Top Value Label */}
                    <div className="text-xs sm:text-sm font-mono font-bold tabular-nums text-ink truncate max-w-full">
                      {isHidden ? '🔒 Ẩn' : val.toLocaleString('en-US')}
                    </div>

                    {/* Bar Column */}
                    {isHidden ? (
                      <button
                        type="button"
                        onMouseEnter={() => {
                          setHoveredSegment(null);
                          setHoveredHiddenTeamId(team.teamId);
                        }}
                        onMouseLeave={() =>
                          setHoveredHiddenTeamId((prev) => (prev === team.teamId ? null : prev))
                        }
                        onClick={() => {
                          setSelectedSegment(null);
                          setSelectedHiddenTeamId((prev) =>
                            prev === team.teamId ? null : team.teamId
                          );
                        }}
                        aria-label={`Xem danh sách thành viên ${team.teamName} (đang ẩn thành tích)`}
                        className={`w-full max-w-[132px] h-[44%] rounded-t-xl border-2 border-dashed flex flex-col items-center justify-center p-2 text-center select-none cursor-pointer transition-colors focus-visible:outline-none ${
                          isHiddenTooltipOpen
                            ? 'border-brand-amber bg-brand-amber/12 ring-2 ring-brand-amber/40'
                            : 'border-line-strong bg-surface-sub/80 hover:border-brand-amber/70 hover:bg-surface-hover/70'
                        }`}
                      >
                        <Lock className="w-5 h-5 text-brand-amber mb-1" />
                        <span className="text-xs font-bold text-ink-gold">🔒 Ẩn</span>
                        <span className="text-[11px] font-mono text-ink-muted mt-0.5">
                          {(effectiveSelectedDate === 'ALL'
                            ? team.cumulativeRankPoints
                            : team.dayRankPoints) > 0
                            ? `${
                                effectiveSelectedDate === 'ALL'
                                  ? team.cumulativeRankPoints
                                  : team.dayRankPoints
                              }đ hạng`
                            : '0đ · Chờ cập nhật'}
                        </span>
                        <span className="text-[10px] text-brand-cyan font-medium mt-1">
                          👥 {team.memberCount} TV · Xem tên
                        </span>
                      </button>
                    ) : chartMode === 'stacked' && val > 0 ? (
                      /* Stacked bar rendered flex-col-reverse so index 0 (highest) sits at BOTTOM! */
                      <div
                        style={{ height: `${heightPct}%` }}
                        className="w-full max-w-[144px] flex flex-col-reverse rounded-t-xl overflow-hidden border border-line/60 shadow-xs"
                      >
                        {team.membersDescending.map((seg) => {
                          if (seg.effectiveSteps <= 0) return null;
                          const segPctOfBar = Math.max(
                            4,
                            (seg.effectiveSteps / val) * 100
                          );
                          const isSelected = activeTooltipSegment?.memberId === seg.memberId;
                          return (
                            <button
                              key={seg.memberId}
                              type="button"
                              onMouseEnter={() => setHoveredSegment(seg)}
                              onMouseLeave={() => setHoveredSegment(null)}
                              onClick={() =>
                                setSelectedSegment((prev) =>
                                  prev?.memberId === seg.memberId ? null : seg
                                )
                              }
                              style={{
                                height: `${segPctOfBar}%`,
                                backgroundColor: seg.segmentColor,
                              }}
                              className={`w-full relative flex items-center justify-center px-1 text-white border-t border-black/15 dark:border-black/35 cursor-pointer transition-opacity overflow-hidden focus-visible:outline-none ${
                                isSelected ? 'ring-2 ring-inset ring-white brightness-110' : 'hover:brightness-105'
                              }`}
                              title={`${seg.name}: ${seg.effectiveSteps.toLocaleString('en-US')} bước (${seg.contributionPct}% đóng góp)`}
                            >
                              {segPctOfBar >= 11 && (
                                <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate drop-shadow-xs">
                                  {seg.name.split(' ')[0]} • {formatCompactBattleSteps(seg.effectiveSteps)}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div
                        style={{
                          height: `${heightPct}%`,
                          backgroundColor: team.teamColor,
                        }}
                        className="w-full max-w-[132px] rounded-t-xl transition-all"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {/* X-Axis Team Labels */}
            <div
              className={`grid gap-3 sm:gap-6 pt-3 ${
                activeStandings.length <= 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {activeStandings.map((team) => {
                const isMyTeam = team.teamId === viewerTeam?.id;
                const scopePts =
                  effectiveSelectedDate === 'ALL'
                    ? team.cumulativeRankPoints
                    : team.dayRankPoints;
                return (
                  <div key={team.teamId} className="text-center min-w-0">
                    <div
                      className="inline-flex items-center justify-center gap-1.5 max-w-full text-xs sm:text-sm font-bold"
                      style={{ color: team.teamColor }}
                    >
                      <TeamAvatar
                        teamId={team.teamId}
                        teamName={team.teamName}
                        size="xs"
                      />
                      <span className="truncate">
                        {team.teamName}
                        {isMyTeam ? ' ★' : ''}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-ink-muted">
                      {team.rank > 0 ? `#${team.rank}` : '—'} · {scopePts}đ
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Detailed Standings & Per-Team Breakdown */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-surface-card border border-line rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <Trophy className="w-4 h-4 text-brand-amber shrink-0" />
                <span>
                  Bảng Xếp Hạng Đội ({viewStage === 'demo' ? '4đ – 3đ – 2đ – 1đ' : '4đ – 2đ – 1đ'})
                </span>
              </h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                Điểm xếp hạng ngày sẽ tự động cập nhật theo thời gian thực khi các đội có bước chân
                (0 bước = 0 điểm) và chốt sổ chính thức sau 18:00 ngày kế tiếp.
              </p>
            </div>
            <div className="divide-y divide-line">
              {activeStandings.map((team) => {
                const isHidden =
                  fogActive && !canSeeThroughFog && team.teamId !== viewerTeam?.id;
                const isMyTeam = team.teamId === viewerTeam?.id;
                const displaySteps =
                  effectiveSelectedDate === 'ALL'
                    ? team.cumulativeEffectiveSteps
                    : team.dayEffectiveSteps;
                const displayPoints =
                  effectiveSelectedDate === 'ALL'
                    ? team.cumulativeRankPoints
                    : team.dayRankPoints;
                const isWaitingForSteps = displaySteps === 0 && displayPoints === 0;
                return (
                  <div key={team.teamId} className="py-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`font-mono font-bold text-sm w-6 shrink-0 ${
                            team.rank > 0 ? 'text-ink-gold' : 'text-ink-faint'
                          }`}
                        >
                          {team.rank > 0 ? `#${team.rank}` : '—'}
                        </span>
                        <TeamAvatar
                          teamId={team.teamId}
                          teamName={team.teamName}
                          size="sm"
                          showRing={isMyTeam}
                        />
                        <span className="font-bold text-sm text-ink truncate">
                          {team.teamName}
                          {isMyTeam && (
                            <span className="ml-1.5 text-xs font-medium text-brand-cyan">
                              (Đội bạn)
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-sm font-bold text-ink flex items-center justify-end gap-1.5 flex-wrap">
                          <span className={isWaitingForSteps ? 'text-ink-muted' : 'text-ink'}>
                            {displayPoints} điểm
                          </span>
                          {isWaitingForSteps && (
                            <span className="text-[11px] font-sans font-normal text-ink-muted">
                              — Chờ cập nhật
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {isHidden
                            ? '🔒 Bước quy đổi đang ẩn'
                            : `${displaySteps.toLocaleString('en-US')} bước`}
                        </div>
                      </div>
                    </div>

                    {/* Individual roster breakdown: full stats when unlocked/own team/Admin, alphabetical masked roster under Fog of War */}
                    <div className="pl-8 space-y-1.5">
                      {(isHidden
                        ? alphabeticalMembersByTeamId.get(team.teamId) || []
                        : team.membersDescending
                      ).map((m) => (
                        <div
                          key={m.memberId}
                          className="flex items-center justify-between gap-2 text-xs py-1"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <UserAvatar
                              user={
                                memberById.get(m.memberId) ?? {
                                  id: m.memberId,
                                  name: m.name,
                                  avatarUrl: m.avatarUrl,
                                  segmentColor: isHidden ? team.teamColor : m.segmentColor,
                                }
                              }
                              size="xs"
                              ringColor={isHidden ? team.teamColor : m.segmentColor}
                            />
                            <span className="text-ink-body font-medium truncate">{m.name}</span>
                            {m.multiplier > 1 && (
                              <span className="text-[11px] font-mono text-brand-magenta shrink-0">
                                ×{m.multiplier}
                              </span>
                            )}
                          </div>
                          {isHidden ? (
                            <span className="text-[11px] font-mono text-ink-muted shrink-0">
                              🔒 Đang ẩn thành tích
                            </span>
                          ) : (
                            <span className="font-mono tabular-nums text-ink shrink-0">
                              {m.effectiveSteps.toLocaleString('en-US')} ({m.contributionPct}%)
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Season Awards Preview (Wacom chân dẻo, Chiếc giày vàng Wacom, Sống lưng Vàng – Bạc – Đồng Wacom) */}
          <div className="lg:col-span-5 bg-surface-card border border-line rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <Award className="w-4 h-4 text-brand-amber" />
                <span>Cuộc Đua Danh Hiệu Mùa Giải</span>
              </h3>
              <Calendar className="w-4 h-4 text-ink-muted shrink-0" />
            </div>

            {fogActive && !canSeeThroughFog ? (
              <div className="p-4 rounded-xl bg-surface-sub border border-line text-xs text-ink-muted space-y-2">
                <div className="font-semibold text-ink-gold flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-brand-amber" />
                  <span>Ẩn tạm thời trong ngày Sương mù</span>
                </div>
                <p className="leading-relaxed">
                  Ứng viên <strong>🏆 Wacom chân dẻo</strong>,{' '}
                  <strong>👟 Chiếc giày vàng Wacom</strong> và bộ 3{' '}
                  <strong>🦴 Sống lưng Vàng – Bạc – Đồng Wacom</strong> sẽ hiển thị công khai vào các ngày mở khóa ({unlockDaysList.join(', ')}) và chốt chính thức lúc 06:00 AM sáng hôm sau khi kết thúc mùa giải.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Champion Team: Wacom chân dẻo */}
                {(() => {
                  const championTeam = battleMetrics.seasonSummary.standings.find(
                    (t) => t.rank === 1 && t.cumulativeEffectiveSteps > 0
                  );
                  return (
                    <div className="p-3.5 rounded-xl bg-brand-cyan/10 border border-brand-cyan/35 space-y-1">
                      <div className="text-xs font-semibold text-brand-cyan">
                        🏆 Ứng viên Wacom chân dẻo (Vô Địch Đồng Đội)
                      </div>
                      {championTeam ? (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamAvatar
                              teamId={championTeam.teamId}
                              teamName={championTeam.teamName}
                              size="sm"
                            />
                            <span className="text-sm font-bold text-ink truncate">
                              {championTeam.teamName}
                            </span>
                          </div>
                          <span className="font-mono font-bold text-xs text-ink-gold tabular-nums shrink-0">
                            {championTeam.cumulativeRankPoints}đ ·{' '}
                            {championTeam.cumulativeEffectiveSteps.toLocaleString('en-US')}
                          </span>
                        </div>
                      ) : (
                        <div className="text-xs text-ink-muted">Chưa có dữ liệu bước chân</div>
                      )}
                    </div>
                  );
                })()}

                {/* Golden Boot: Chiếc giày vàng Wacom */}
                <div className="p-3.5 rounded-xl bg-brand-amber/10 border border-brand-amber/35 space-y-1">
                  <div className="text-xs font-semibold text-brand-amber">
                    👟 Chiếc giày vàng Wacom (Golden Boot · Đội Vô Địch)
                  </div>
                  {battleMetrics.seasonSummary.goldenBoot ? (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          user={
                            memberById.get(battleMetrics.seasonSummary.goldenBoot.memberId) ?? {
                              id: battleMetrics.seasonSummary.goldenBoot.memberId,
                              name: battleMetrics.seasonSummary.goldenBoot.name,
                              teamColor: battleMetrics.seasonSummary.goldenBoot.teamColor,
                            }
                          }
                          size="sm"
                          showRing
                          ringColor="#F9D00E"
                        />
                        <span className="text-sm font-bold text-ink truncate">
                          {battleMetrics.seasonSummary.goldenBoot.name} (
                          {battleMetrics.seasonSummary.goldenBoot.teamName})
                        </span>
                      </div>
                      <span className="font-mono font-bold text-sm text-ink-gold tabular-nums shrink-0">
                        {battleMetrics.seasonSummary.goldenBoot.totalEffectiveSteps.toLocaleString(
                          'en-US'
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="text-xs text-ink-muted">Chưa có dữ liệu bước chân</div>
                  )}
                </div>

                {/* Backbone Trio: Sống lưng Vàng – Bạc – Đồng Wacom */}
                <div className="space-y-2">
                  <div>
                    <div className="text-xs font-semibold text-ink">
                      🦴 Sống lưng Vàng – Bạc – Đồng Wacom
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {viewStage === 'demo'
                        ? 'Demo (4 đội): Top 1 mỗi đội Hạng #2, #3, #4 xếp hạng cá nhân'
                        : 'Main Event (3 đội): Top 3 toàn giải còn lại (trừ Chiếc giày vàng Wacom)'}
                    </div>
                  </div>
                  {battleMetrics.seasonSummary.backboneAwards.length === 0 ? (
                    <div className="text-xs text-ink-muted">Chưa có dữ liệu bước chân</div>
                  ) : (
                    battleMetrics.seasonSummary.backboneAwards.map((award) => (
                      <div
                        key={award.awardKey}
                        className="p-3 rounded-xl bg-surface-sub border border-line flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <UserAvatar
                            user={
                              memberById.get(award.memberId) ?? {
                                id: award.memberId,
                                name: award.name,
                                teamColor: award.teamColor,
                              }
                            }
                            size="sm"
                            ringColor={award.teamColor}
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-ink truncate">
                              {award.emoji} {award.title}: {award.name}
                            </div>
                            <div className="text-ink-muted truncate">
                              {award.teamName} (Hạng #{award.teamRank})
                            </div>
                          </div>
                        </div>
                        <span className="font-mono font-bold text-ink tabular-nums shrink-0">
                          {award.totalEffectiveSteps.toLocaleString('en-US')}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }
);
