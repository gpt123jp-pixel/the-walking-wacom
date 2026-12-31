import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Clock,
  Eye,
  EyeOff,
  Flag,
  Flame,
  Gift,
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
import { Language, Member, SharePayload, ThemeMode } from '../../types/wacom';
import { formatDateKeyDM } from '../../utils/scoring';
import { BattlePrizesSection } from './BattlePrizesSection';
import { BattleRulesSection } from './BattleRulesSection';
import {
  BATTLE_DAILY_EFFECTIVE_CAP,
  computeBattleStandings,
  findMemberBattleTeam,
  formatCompactBattleSteps,
  getBattleDayNumber,
  getMemberBattleMultiplier,
  getMultiplierBadgeText,
  getStageDateBounds,
  isFogUnlockedForDate,
  isPureSystemAdmin,
  maskBottomUpForViewer,
  maskStandingsForViewer,
  resolveActiveBattleStage,
  resolveTeamsWithMembers,
} from './rules';
import { TeamBattleCountdownBanner } from './TeamBattleCountdownBanner';
import {
  BattleMaskedMemberScore,
  BottomUpLineupDoc,
  TeamBattleLifecycle,
  TeamBattleStage,
  TeamBattleStateConfig,
} from './types';

type BattleSubTab = 'arena' | 'prizes' | 'rules';

interface BattleTabProps {
  lifecycle: TeamBattleLifecycle;
  config: TeamBattleStateConfig;
  members: Member[];
  activeMember: Member;
  /** True ONLY when logged in directly as `admin_sys` (Alex defaults to Fair Player View!) */
  canSeeThroughFog: boolean;
  battleLogs: FirestoreDailyLogDoc[];
  bottomUpLineups?: Record<string, BottomUpLineupDoc>;
  loadingLogs: boolean;
  todayDateKey: string;
  currentHour?: number;
  language?: Language;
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
    bottomUpLineups = {},
    loadingLogs,
    todayDateKey,
    currentHour = 12,
    language = 'VN',
    theme,
    onShare,
  }) => {
    const isEn = language === 'EN';
    const defaultStage = resolveActiveBattleStage(config, todayDateKey);
    const [viewStage, setViewStage] = useState<TeamBattleStage>(defaultStage);
    const prevDefaultStageRef = useRef<TeamBattleStage>(defaultStage);
    useEffect(() => {
      if (prevDefaultStageRef.current !== defaultStage) {
        prevDefaultStageRef.current = defaultStage;
        setViewStage(defaultStage);
      }
    }, [defaultStage]);
    const [activeSubTab, setActiveSubTab] = useState<BattleSubTab>('arena');
    const [chartMode, setChartMode] = useState<'stacked' | 'total'>('stacked');
    const [scopeDate, setScopeDate] = useState<string>('ALL');
    const [selectedSegment, setSelectedSegment] = useState<BattleMaskedMemberScore | null>(null);
    const [hoveredSegment, setHoveredSegment] = useState<BattleMaskedMemberScore | null>(null);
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

    const effectiveSelectedDate = scopeDate === 'ALL' ? 'ALL' : scopeDate;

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
            lockedDateKey: null,
            standings: [],
            goldenBoot: null,
            backboneAwards: [],
            femaleBestRunner: null,
          },
          bottomUpDay: {
            dateKey: todayDateKey,
            sourceDateKey: todayDateKey,
            isApplicableStage: false,
            isOpeningDay: false,
            isWaitingForLock: false,
            isPersisted: false,
            teams: [],
          },
          computedLineupForToday: null,
          availableDates: [],
          lockedDateKey: null,
        };
      }
      return computeBattleStandings({
        config,
        stage: viewStage,
        members,
        logs: battleLogs,
        selectedDateKey: effectiveSelectedDate,
        todayDateKey,
        currentHour,
        persistedBottomUpLineups: bottomUpLineups,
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
      currentHour,
      bottomUpLineups,
    ]);

    const rawActiveStandings =
      effectiveSelectedDate === 'ALL'
        ? battleMetrics.seasonStandings
        : battleMetrics.dayStandings;

    // Fog of War Data-Layer Hardening: rival teams have strictly `null` step counts & alphabetical roster!
    const maskedStandings = useMemo(
      () =>
        maskStandingsForViewer({
          standings: rawActiveStandings,
          fogActive,
          canSeeThroughFog,
          viewerTeamId: viewerTeam?.id ?? null,
        }),
      [rawActiveStandings, fogActive, canSeeThroughFog, viewerTeam?.id]
    );

    const maskedBottomUpTeams = useMemo(
      () =>
        maskBottomUpForViewer({
          teams: battleMetrics.bottomUpDay.teams,
          fogActive,
          canSeeThroughFog,
          viewerTeamId: viewerTeam?.id ?? null,
        }),
      [battleMetrics.bottomUpDay.teams, fogActive, canSeeThroughFog, viewerTeam?.id]
    );

    const activeHiddenTeam = useMemo(() => {
      if (!activeHiddenTeamId) return null;
      const found = maskedStandings.find((t) => t.teamId === activeHiddenTeamId) ?? null;
      return found && found.isMasked ? found : null;
    }, [activeHiddenTeamId, maskedStandings]);

    const currentDayNum = getBattleDayNumber(config, viewStage, todayDateKey);
    const unlockDaysList =
      viewStage === 'main'
        ? config.customUnlockDayNumbers.main
        : config.customUnlockDayNumbers.demo;

    const maxVisibleSteps = useMemo(() => {
      const vals = maskedStandings.map((t) => {
        if (t.isMasked) return 0;
        const v =
          effectiveSelectedDate === 'ALL' ? t.cumulativeEffectiveSteps : t.dayEffectiveSteps;
        return v ?? 0;
      });
      return Math.max(10000, ...vals);
    }, [maskedStandings, effectiveSelectedDate]);

    const handleShareBattleChart = async () => {
      const { buildTeamBattleChartCanvas } = await import('./TeamBattleChartShare');
      const scopeLabel =
        effectiveSelectedDate === 'ALL'
          ? `Tổng tích lũy · ${stageBounds.label}`
          : `Ngày ${formatDateKeyDM(effectiveSelectedDate)} · ${stageBounds.label}`;
      const canvas = await buildTeamBattleChartCanvas({
        title: `Wacom Team Battle (${chartMode === 'stacked' ? 'Cột Cộng Dồn' : 'Cột Tổng'})`,
        subtitle: scopeLabel,
        standings: rawActiveStandings,
        chartMode,
        fogActive,
        viewerTeamId: viewerTeam?.id ?? null,
        canSeeAll: canSeeThroughFog,
        scopeIsSeason: effectiveSelectedDate === 'ALL',
        theme,
      });
      onShare({
        title: `Wacom Team Battle · ${scopeLabel}`,
        highlight: `${maskedStandings[0]?.teamName || 'Team Battle'} dẫn đầu`,
        summary: 'The Walking Wacom — Main Event Team Battle',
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
                  <span>ĐẤU TRƯỜNG TẠM KHÓA ĐẾN GIỜ KHAI MẠC</span>
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-ink">
                  Bảng Xếp Hạng &amp; Biểu Đồ Thi Đấu Sắp Mở Khóa
                </h2>
              </div>
              <div className="text-xs font-mono text-ink-muted">
                Trần quy đổi: {BATTLE_DAILY_EFFECTIVE_CAP.toLocaleString('en-US')} bước/ngày · Chính 20–15–10 + Bottom-Up +6/+4/+2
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
                  21 thành viên chia 3 đội × 7 người. Điểm Chính 20–15–10 + Trận Phụ Bottom-Up 4v4v4 (+6/+4/+2).
                </p>
              </div>
              <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-1.5">
                <div className="font-semibold text-ink">Hệ số ưu tiên &amp; Chốt sổ 09:00 AM</div>
                <div className="font-mono text-brand-green">Nữ kết hôn ×1.6 · Nữ độc thân ×1.3</div>
                <p className="text-ink-muted leading-relaxed">
                  Trần sau nhân hệ số: 15.000 bước/ngày. Nộp bù hôm qua trước 09:00 AM GMT+7.
                </p>
              </div>
            </div>
          </section>

          {/* 4 Demo Teams Roster Preview */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-bold text-ink flex items-center gap-2">
                <Users className="w-4 h-4 text-brand-cyan" />
                <span>Danh Sách Chia Đội — Khởi Động</span>
              </h3>
              <span className="text-xs text-ink-muted">Nhận diện đồng đội trước giờ khai mạc</span>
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
                        <div className="min-w-0">
                          <h4 className="font-bold text-ink text-base truncate">
                            {team.name}
                            {isMyTeam && (
                              <span className="ml-1.5 text-xs font-semibold text-brand-cyan">
                                · Đội của bạn
                              </span>
                            )}
                          </h4>
                          {team.slogan && (
                            <div className="text-[11px] text-ink-muted italic truncate">
                              “{team.slogan}”
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="text-xs font-mono text-ink-muted shrink-0">
                        {Math.max(team.memberNames.length, team.resolvedMembers.length)} thành viên
                      </span>
                    </div>

                    <div className="divide-y divide-line/60">
                      {team.memberNames.map((canonicalName) => {
                        const matched = team.resolvedMembers.find(
                          (m) =>
                            m.name.toLowerCase().includes(canonicalName.toLowerCase()) ||
                            (canonicalName === 'Toàn' && m.name.toLowerCase().includes('toàn')) ||
                            (canonicalName === 'Peter Nguyen' && m.name.toLowerCase().includes('peter'))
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
                              </div>
                            </div>

                            <span
                              className={`text-xs font-mono tabular-nums shrink-0 ${
                                mult > 1 ? 'text-brand-magenta font-bold' : 'text-ink-muted'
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

          <BattlePrizesSection
            stage="main"
            seasonSummary={battleMetrics.seasonSummary}
            posterUrl={config.prizePosterUrl}
            members={members}
            fogActive={false}
            canSeeThroughFog={true}
            unlockDaysList={config.customUnlockDayNumbers.main}
            language={language}
          />
          <BattleRulesSection language={language} />
        </div>
      );
    }

    // =========================================================================
    // PHASE 2: LIVE TEAM BATTLE ARENA (MAIN EVENT & DEMO)
    // =========================================================================
    return (
      <div className="space-y-6">
        {/* Top Stage Control Bar, Sub-Tab Switcher & Fog of War Status */}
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
                {isEn ? 'Wacom Team Battle Arena' : 'Đấu Trường Wacom Team Battle'}
              </h2>
            </div>

            {/* Stage Selector & Share Button */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-1 rounded-xl bg-surface-sub border border-line">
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
                  Main Event (3 Đội × 7)
                </button>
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

          {/* Battle Sub-Navigation Bar (Arena / Prizes & Poster / Bilingual Rules) */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {(
              [
                ['arena', Swords, isEn ? 'Arena & Bottom-Up' : '⚔️ Đấu Trường & Bottom-Up'],
                ['prizes', Gift, isEn ? 'Prizes & Poster (5 Awards)' : '🎁 Poster & 5 Giải Thưởng'],
                ['rules', BookOpen, isEn ? 'Rules (VN / EN)' : '📖 Thể Lệ (VN / EN)'],
              ] as const
            ).map(([tabKey, IconComp, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveSubTab(tabKey)}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeSubTab === tabKey
                    ? 'bg-brand-amber text-[#14161A] border-brand-amber shadow-xs'
                    : 'bg-surface-sub border-line text-ink-muted hover:text-ink hover:bg-surface-hover'
                }`}
              >
                <IconComp className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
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
                    <strong>Chế độ Quản trị Admin (X-Ray):</strong> Đang xem xuyên Sương mù chiến
                    thuật toàn bộ các đội.
                  </>
                ) : fogActive ? (
                  <>
                    <strong>🔒 Sương Mù Chiến Thuật đang kích hoạt:</strong> Chỉ hiển thị bước quy
                    đổi đội bạn (<strong>{viewerTeam?.name || 'Chưa xếp đội'}</strong>); bước chân
                    đội đối thủ được ẩn hoàn toàn ở tầng dữ liệu (vẫn công khai Điểm Chính 20/15/10,
                    Bonus Bottom-Up +6/+4/+2 &amp; danh sách đội hình).
                  </>
                ) : (
                  <>
                    <strong>🔓 Ngày Sương Tan Công Khai:</strong> Toàn bộ số bước quy đổi của tất cả
                    các đội đang được mở công khai!
                  </>
                )}
              </span>
            </div>
            <div className="text-[11px] font-mono shrink-0 text-ink-muted">
              Mở khóa: Ngày {unlockDaysList.join(', ')}
              {currentDayNum >= 1 && currentDayNum <= stageBounds.totalDays
                ? ` · Hôm nay: N${currentDayNum}/${stageBounds.totalDays}`
                : ''}
            </div>
          </div>

          {/* Day Filter Scroller + Stacked / Total Toggle (shown on Arena sub-tab) */}
          {activeSubTab === 'arena' && (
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
                  {isEn ? 'Full Season' : 'Cả mùa giải'}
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
                      title={`Ngày ${dayNum} (${formatDateKeyDM(dk)})${
                        isUnlock ? ' — Ngày sương tan công khai' : ''
                      }`}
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
          )}
        </section>

        {/* SUB-TAB: PRIZES FOCUSED VIEW */}
        {activeSubTab === 'prizes' && (
          <BattlePrizesSection
            stage={viewStage}
            seasonSummary={battleMetrics.seasonSummary}
            posterUrl={config.prizePosterUrl}
            members={members}
            fogActive={fogActive}
            canSeeThroughFog={canSeeThroughFog}
            unlockDaysList={unlockDaysList}
            language={language}
          />
        )}

        {/* SUB-TAB: BILINGUAL RULES (VN / EN) */}
        {activeSubTab === 'rules' && <BattleRulesSection language={language} />}

        {/* SUB-TAB: MAIN ARENA + STANDINGS + BOTTOM-UP 4v4v4 + PRIZES */}
        {activeSubTab === 'arena' && (
          <>
            {/* 1. Main Interactive Stacked / Total Team Comparison Chart */}
            <section
              ref={battleChartRef}
              className="bg-surface-card border border-line rounded-2xl p-4 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-ink">
                    Biểu Đồ So Sánh Đội (
                    {chartMode === 'stacked' ? 'Cột Cộng Dồn Chi Tiết' : 'Tổng Bước Quy Đổi'})
                  </h3>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Trần quy đổi sau nhân hệ số:{' '}
                    <span className="font-mono text-ink">
                      min(round(rawSteps × hệ số), 15.000)
                    </span>
                    . Rê chuột hoặc chạm cột để xem thành viên.
                  </p>
                </div>
                {loadingLogs && (
                  <span className="text-xs font-mono text-brand-cyan">Đang đồng bộ dữ liệu...</span>
                )}
              </div>

              {/* Live Interactive Tooltip Bar */}
              <div className="min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-sub border border-line flex flex-wrap items-center justify-between gap-2 text-xs">
                {activeTooltipSegment && !activeTooltipSegment.isMasked ? (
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
                          {(activeTooltipSegment.effectiveSteps ?? 0).toLocaleString('en-US')} bước
                        </strong>{' '}
                        ({activeTooltipSegment.contributionPct ?? 0}% đóng góp)
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-ink-muted">
                      Bước thô: {(activeTooltipSegment.rawSteps ?? 0).toLocaleString('en-US')} · Hệ
                      số ×{activeTooltipSegment.multiplier}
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
                          Đội hình {activeHiddenTeam.teamName} ({activeHiddenTeam.memberCount} thành
                          viên)
                        </span>
                      </div>
                      <span className="text-[11px] font-mono font-semibold text-brand-amber shrink-0">
                        🔒 Đang ẩn thành tích
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeHiddenTeam.members.map((m) => (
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
                      Chạm hoặc rê chuột vào từng tầng màu (hoặc cột đội đối thủ 🔒) để xem đội hình
                      và chi tiết.
                    </span>
                  </span>
                )}
              </div>

              {/* Bar Chart Canvas Area */}
              <div className="pt-6 pb-2">
                <div
                  className={`grid gap-3 sm:gap-6 items-end h-[300px] sm:h-[340px] border-b border-line pb-1 ${
                    maskedStandings.length <= 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
                  }`}
                >
                  {maskedStandings.map((team, teamIdx) => {
                    const isHidden = team.isMasked;
                    const val = isHidden
                      ? 0
                      : (effectiveSelectedDate === 'ALL'
                          ? team.cumulativeEffectiveSteps
                          : team.dayEffectiveSteps) ?? 0;
                    const heightPct =
                      val > 0
                        ? Math.max(12, Math.min(92, Math.round((val / maxVisibleSteps) * 90)))
                        : 4;
                    const isHiddenTooltipOpen = isHidden && activeHiddenTeamId === team.teamId;
                    const hiddenTooltipAlignClass =
                      teamIdx === 0
                        ? 'left-0'
                        : teamIdx === maskedStandings.length - 1
                        ? 'right-0'
                        : 'left-1/2 -translate-x-1/2';

                    const scopePts =
                      effectiveSelectedDate === 'ALL'
                        ? team.cumulativeRankPoints
                        : team.dayRankPoints;

                    return (
                      <div
                        key={team.teamId}
                        className="relative h-full flex flex-col items-center justify-end gap-1.5 min-w-0"
                      >
                        {/* Floating Pop-up Tooltip for Hidden Opponent Team (Roster only, steps strictly null) */}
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
                                🔒 Ẩn thành tích
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {team.members.map((m) => (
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
                              setHoveredHiddenTeamId((prev) =>
                                prev === team.teamId ? null : prev
                              )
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
                              {effectiveSelectedDate === 'ALL'
                                ? `${scopePts}đ chốt mùa`
                                : scopePts > 0
                                ? `${scopePts}đ tạm tính`
                                : '0đ · Chờ cập nhật'}
                            </span>
                            {effectiveSelectedDate === 'ALL' && team.todayRankPoints > 0 && (
                              <span className="text-[10px] font-mono text-brand-amber mt-0.5">
                                Hôm nay: +{team.todayRankPoints}đ
                              </span>
                            )}
                            <span className="text-[10px] text-brand-cyan font-medium mt-1">
                              👥 {team.memberCount} TV · Xem tên
                            </span>
                          </button>
                        ) : chartMode === 'stacked' && val > 0 ? (
                          <div
                            style={{ height: `${heightPct}%` }}
                            className="w-full max-w-[144px] flex flex-col-reverse rounded-t-xl overflow-hidden border border-line/60 shadow-xs"
                          >
                            {team.members.map((seg) => {
                              const eff = seg.effectiveSteps ?? 0;
                              if (eff <= 0) return null;
                              const segPctOfBar = Math.max(4, (eff / val) * 100);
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
                                    isSelected
                                      ? 'ring-2 ring-inset ring-white brightness-110'
                                      : 'hover:brightness-105'
                                  }`}
                                  title={`${seg.name}: ${eff.toLocaleString('en-US')} bước (${
                                    seg.contributionPct ?? 0
                                  }% đóng góp)`}
                                >
                                  {segPctOfBar >= 11 && (
                                    <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate drop-shadow-xs">
                                      {seg.name.split(' ')[0]} • {formatCompactBattleSteps(eff)}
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

                {/* X-Axis Team Labels + Slogan */}
                <div
                  className={`grid gap-3 sm:gap-6 pt-3 ${
                    maskedStandings.length <= 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
                  }`}
                >
                  {maskedStandings.map((team) => {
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
                          <TeamAvatar teamId={team.teamId} teamName={team.teamName} size="xs" />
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

            {/* 2. 3-Column Standings Table (Điểm Chính | Bonus Bottom-Up | Tổng Điểm) + Daily Bottom-Up 4v4v4 Card */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: 3-Column Team Standings + Roster */}
              <div className="lg:col-span-7 bg-surface-card border border-line rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-ink flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-brand-amber shrink-0" />
                      <span>
                        {effectiveSelectedDate === 'ALL'
                          ? `Bảng Tổng Sắp Mùa Giải (${maskedStandings.length} Đội)`
                          : effectiveSelectedDate === todayDateKey
                          ? `Điểm Tạm Tính Hôm Nay (${formatDateKeyDM(todayDateKey)})`
                          : `Bảng Điểm Ngày ${formatDateKeyDM(effectiveSelectedDate)}`}
                      </span>
                    </h3>
                    <span className="text-[11px] font-mono font-semibold text-ink-muted">
                      {viewStage === 'main'
                        ? 'Chính 20–15–10 + 4v4v4 +6/+4/+2'
                        : 'Demo 4–3–2–1đ'}
                    </span>
                  </div>

                  {/* Transparent 09:00 AM Lock Status Label */}
                  <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-sub border border-line text-[11px] font-mono text-ink-body">
                    <span>
                      {battleMetrics.lockedDateKey ? (
                        <>
                          🔒 Điểm tổng cả mùa tính đến hết ngày{' '}
                          <strong className="text-ink-gold">
                            {formatDateKeyDM(battleMetrics.lockedDateKey)}
                          </strong>{' '}
                          (chốt lúc 09:00 AM)
                        </>
                      ) : (
                        <>
                          🔒 Điểm tổng cả mùa chưa chốt sổ (chốt lần đầu lúc{' '}
                          <strong className="text-ink-gold">09:00 AM</strong> sáng mai)
                        </>
                      )}
                    </span>
                  </div>

                  {effectiveSelectedDate === todayDateKey && (
                    <p className="text-[11px] text-ink-muted leading-relaxed">
                      ⚡ Đang xem <strong className="text-brand-cyan">Điểm ngày (Real-Time)</strong>{' '}
                      cập nhật trực tiếp theo bước nộp trong ngày — chưa cộng dồn vào Điểm tổng cả
                      mùa cho đến 09:00 AM sáng mai.
                    </p>
                  )}
                </div>

                {/* 3-Column Summary Header */}
                {viewStage === 'main' && (
                  <div className="grid grid-cols-12 gap-2 px-3 py-2 rounded-xl bg-surface-sub border border-line text-[10px] font-mono font-bold uppercase tracking-wider text-ink-muted">
                    <div className="col-span-5">Đội thi đấu</div>
                    <div className="col-span-2 text-right">Chính</div>
                    <div className="col-span-2 text-right">4v4v4</div>
                    <div className="col-span-3 text-right text-ink-gold">
                      {effectiveSelectedDate === 'ALL'
                        ? 'Tổng mùa'
                        : effectiveSelectedDate === todayDateKey
                        ? 'Tạm tính'
                        : 'Tổng ngày'}
                    </div>
                  </div>
                )}

                <div className="divide-y divide-line">
                  {maskedStandings.map((team) => {
                    const isHidden = team.isMasked;
                    const isMyTeam = team.teamId === viewerTeam?.id;
                    const displaySteps = isHidden
                      ? null
                      : effectiveSelectedDate === 'ALL'
                      ? team.cumulativeEffectiveSteps
                      : team.dayEffectiveSteps;
                    const displayRawSteps = isHidden
                      ? null
                      : effectiveSelectedDate === 'ALL'
                      ? team.cumulativeRawSteps
                      : team.dayRawSteps;
                    const displayMainPts =
                      effectiveSelectedDate === 'ALL'
                        ? team.cumulativeMainPoints
                        : team.dayMainPoints;
                    const displayBuPts =
                      effectiveSelectedDate === 'ALL'
                        ? team.cumulativeBottomUpPoints
                        : team.dayBottomUpPoints;
                    const displayTotalPts =
                      effectiveSelectedDate === 'ALL'
                        ? team.cumulativeRankPoints
                        : team.dayRankPoints;
                    const showMainTieBreak =
                      effectiveSelectedDate !== 'ALL' && team.dayMainTieBreakerApplied;
                    const showBuTieBreak =
                      effectiveSelectedDate !== 'ALL' && team.dayBottomUpTieBreakerApplied;
                    const showRawStepsLine =
                      !isHidden &&
                      displayRawSteps !== null &&
                      displayRawSteps > 0 &&
                      (canSeeThroughFog || showMainTieBreak);
                    const isWaitingForSteps =
                      displayTotalPts === 0 && (displaySteps === null || displaySteps === 0);
                    const isTodayWithinStage =
                      todayDateKey >= stageBounds.startDate && todayDateKey <= stageBounds.endDate;

                    return (
                      <div key={team.teamId} className="py-3.5 space-y-2.5">
                        {viewStage === 'main' ? (
                          <div className="grid grid-cols-12 gap-2 items-center px-1">
                            <div className="col-span-5 flex items-center gap-2 min-w-0">
                              <span
                                className={`font-mono font-bold text-sm w-5 shrink-0 ${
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
                              <div className="min-w-0">
                                <div
                                  style={{ color: team.teamColor }}
                                  className="font-bold text-sm truncate"
                                >
                                  {team.teamName}
                                  {isMyTeam && (
                                    <span className="ml-1 text-[11px] font-medium text-brand-cyan">
                                      ★
                                    </span>
                                  )}
                                </div>
                                {effectiveSelectedDate === 'ALL' && isTodayWithinStage ? (
                                  <div className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-brand-cyan/10 border border-brand-cyan/30 text-[10px] font-mono text-brand-cyan max-w-full truncate">
                                    <span>Hôm nay (tạm tính): +{team.todayRankPoints}đ</span>
                                  </div>
                                ) : effectiveSelectedDate === todayDateKey ? (
                                  <div className="mt-0.5 text-[10px] font-mono text-ink-muted truncate">
                                    Tổng mùa (đã chốt):{' '}
                                    <strong className="text-ink-gold">
                                      {team.cumulativeRankPoints}đ
                                    </strong>
                                  </div>
                                ) : team.teamSlogan ? (
                                  <div className="text-[11px] text-ink-muted italic truncate">
                                    “{team.teamSlogan}”
                                  </div>
                                ) : null}
                              </div>
                            </div>

                            <div className="col-span-2 text-right font-mono tabular-nums text-xs font-semibold text-ink">
                              <div>{displayMainPts}đ</div>
                              {showMainTieBreak && (
                                <div className="mt-0.5 text-[9px] font-sans font-semibold text-brand-amber leading-tight">
                                  (Xét chỉ số phụ: Bước thô)
                                </div>
                              )}
                            </div>

                            <div className="col-span-2 text-right font-mono tabular-nums text-xs font-semibold text-brand-green">
                              <div>+{displayBuPts}đ</div>
                              {showBuTieBreak && (
                                <div className="mt-0.5 text-[9px] font-sans font-semibold text-brand-amber leading-tight">
                                  (Xét chỉ số phụ: Bước thô)
                                </div>
                              )}
                            </div>

                            <div className="col-span-3 text-right font-mono tabular-nums">
                              <div className="text-sm font-extrabold text-ink-gold">
                                {effectiveSelectedDate === todayDateKey && displayTotalPts > 0
                                  ? `+${displayTotalPts}đ`
                                  : `${displayTotalPts}đ`}
                              </div>
                              <div className="text-[10px] text-ink-muted truncate">
                                {isHidden
                                  ? '🔒 Ẩn bước'
                                  : isWaitingForSteps
                                  ? '— Chờ cập nhật'
                                  : `${(displaySteps ?? 0).toLocaleString('en-US')} b`}
                              </div>
                              {showRawStepsLine && (
                                <div className="text-[9px] text-ink-faint truncate">
                                  Thô: {displayRawSteps.toLocaleString('en-US')}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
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
                                  {displayTotalPts} điểm
                                </span>
                                {showMainTieBreak && (
                                  <span className="text-[10px] font-sans font-semibold text-brand-amber">
                                    (Xét chỉ số phụ: Bước thô)
                                  </span>
                                )}
                                {isWaitingForSteps && (
                                  <span className="text-[11px] font-sans font-normal text-ink-muted">
                                    — Chờ cập nhật
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-ink-muted">
                                {isHidden
                                  ? '🔒 Bước quy đổi đang ẩn'
                                  : `${(displaySteps ?? 0).toLocaleString('en-US')} bước`}
                              </div>
                              {showRawStepsLine && (
                                <div className="text-[10px] text-ink-faint">
                                  Bước thô: {displayRawSteps.toLocaleString('en-US')}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Individual roster breakdown (strictly sanitized on Fog days) */}
                        <div className="pl-7 space-y-1">
                          {team.members.map((m) => (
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
                                      segmentColor: m.segmentColor,
                                    }
                                  }
                                  size="xs"
                                  ringColor={m.segmentColor}
                                />
                                <span className="text-ink-body font-medium truncate">{m.name}</span>
                                {m.multiplier > 1 && (
                                  <span className="text-[11px] font-mono text-brand-magenta shrink-0">
                                    ×{m.multiplier}
                                  </span>
                                )}
                              </div>
                              {m.isMasked ? (
                                <span className="text-[11px] font-mono text-ink-muted shrink-0">
                                  🔒 Đang ẩn thành tích
                                </span>
                              ) : (
                                <span className="font-mono tabular-nums text-ink shrink-0">
                                  {(m.effectiveSteps ?? 0).toLocaleString('en-US')} (
                                  {m.contributionPct ?? 0}%)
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

              {/* Right: Daily Bottom-Up (4 vs 4 vs 4) Match Card */}
              <div className="lg:col-span-5 bg-surface-card border border-brand-magenta/35 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-line">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-brand-magenta">
                      <Flame className="w-3.5 h-3.5" />
                      <span>TRẬN ĐẤU PHỤ HÀNG NGÀY · +6 / +4 / +2 ĐIỂM</span>
                    </div>
                    <h3 className="mt-0.5 text-base font-bold text-ink">
                      ⚔️ Bottom-Up (4 vs 4 vs 4) · {formatDateKeyDM(battleMetrics.bottomUpDay.dateKey)}
                    </h3>
                  </div>
                </div>

                {viewStage !== 'main' ? (
                  <div className="p-4 rounded-xl bg-surface-sub border border-line text-xs text-ink-muted leading-relaxed">
                    Trận đấu phụ <strong>Bottom-Up 4 vs 4 vs 4 (+6 / +4 / +2 điểm)</strong> áp dụng
                    chính thức cho <strong>Main Event (28/12/2026 – 20/01/2027)</strong>. Hãy chuyển
                    sang tab <strong>Main Event (3 Đội × 7)</strong> để theo dõi!
                  </div>
                ) : battleMetrics.bottomUpDay.isOpeningDay ? (
                  <div className="p-4 rounded-xl bg-brand-amber/10 border border-brand-amber/40 text-xs text-ink-gold space-y-2">
                    <div className="font-bold text-sm flex items-center gap-2">
                      <Flag className="w-4 h-4 text-brand-amber shrink-0" />
                      <span>🏁 Ngày mở màn — Chưa áp dụng trận đấu phụ Bottom-Up</span>
                    </div>
                    <p className="text-ink-muted leading-relaxed">
                      Ngày <strong>28/12/2026</strong> chỉ tính điểm Trận Đấu Chính 7 vs 7 vs 7
                      (20đ – 15đ – 10đ). Từ <strong>09:00 AM sáng 29/12</strong>, hệ thống sẽ tự động
                      lọc 4 thành viên <strong>Rank 4 → Rank 7</strong> của mỗi đội để mở màn trận
                      đấu phụ Bottom-Up!
                    </p>
                  </div>
                ) : battleMetrics.bottomUpDay.isWaitingForLock ? (
                  <div className="p-4 rounded-xl bg-brand-cyan/10 border border-brand-cyan/35 text-xs space-y-2">
                    <div className="font-bold text-sm text-ink flex items-center gap-2">
                      <Clock className="w-4 h-4 text-brand-cyan shrink-0" />
                      <span>⏳ Đang chờ chốt sổ 09:00 AM GMT+7</span>
                    </div>
                    <p className="text-ink-muted leading-relaxed">
                      Cửa sổ nộp bù ngày{' '}
                      <strong className="text-ink">
                        {formatDateKeyDM(battleMetrics.bottomUpDay.sourceDateKey)}
                      </strong>{' '}
                      vẫn đang mở đến <strong>09:00 AM</strong>. Đúng 09:00 AM, hệ thống sẽ tự động
                      khóa bảng xếp hạng ngày hôm qua và công bố công khai 4 đại diện{' '}
                      <strong>Rank 4 → Rank 7</strong> của cả 3 đội cho trận Bottom-Up hôm nay!
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-[11px] text-ink-muted leading-relaxed">
                      4 đại diện <strong>Rank 4 → Rank 7</strong> được lọc tự động từ kết quả chốt sổ
                      ngày{' '}
                      <strong className="text-ink">
                        {formatDateKeyDM(battleMetrics.bottomUpDay.sourceDateKey)}
                      </strong>{' '}
                      lúc 09:00 AM. Công khai danh sách đại diện &amp; điểm thưởng mỗi ngày.
                    </p>

                    {maskedBottomUpTeams.map((team) => {
                      const isMyTeam = team.teamId === viewerTeam?.id;
                      const showBuRaw =
                        !team.isMasked &&
                        team.totalRawSteps !== null &&
                        team.totalRawSteps > 0 &&
                        (canSeeThroughFog || team.tieBreakerApplied);
                      return (
                        <div
                          key={team.teamId}
                          style={{ borderColor: isMyTeam ? `${team.teamColor}88` : undefined }}
                          className="p-3.5 rounded-xl bg-surface-sub border border-line space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`font-mono font-bold text-xs w-5 shrink-0 ${
                                  team.rank > 0 ? 'text-ink-gold' : 'text-ink-faint'
                                }`}
                              >
                                {team.rank > 0 ? `#${team.rank}` : '—'}
                              </span>
                              <TeamAvatar
                                teamId={team.teamId}
                                teamName={team.teamName}
                                size="xs"
                                showRing={isMyTeam}
                              />
                              <span
                                style={{ color: team.teamColor }}
                                className="text-xs sm:text-sm font-bold truncate"
                              >
                                {team.teamName}
                                {isMyTeam ? ' (Đội bạn)' : ''}
                              </span>
                            </div>

                            <div className="text-right font-mono tabular-nums shrink-0 flex flex-col items-end">
                              <span
                                className={`text-xs font-extrabold px-2 py-0.5 rounded-lg border ${
                                  team.bonusPoints > 0
                                    ? 'bg-brand-green/15 border-brand-green/40 text-brand-green'
                                    : 'bg-surface-card border-line text-ink-muted'
                                }`}
                              >
                                {team.bonusPoints > 0 ? `+${team.bonusPoints}đ` : '+0đ'}
                              </span>
                              {team.tieBreakerApplied && (
                                <span className="mt-0.5 text-[10px] font-sans font-semibold text-brand-amber">
                                  (Xét chỉ số phụ: Bước thô)
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-[11px] font-mono text-ink-muted flex items-center justify-between gap-2">
                            <span>Tổng 4 đại diện hôm nay:</span>
                            <span className="font-bold text-ink text-right">
                              {team.isMasked ? (
                                '🔒 Đang ẩn thành tích'
                              ) : (
                                <>
                                  {(team.totalEffectiveSteps ?? 0).toLocaleString('en-US')} bước QĐ
                                  {showBuRaw && team.totalRawSteps !== null && (
                                    <span className="ml-1.5 font-normal text-ink-muted">
                                      · Thô: {team.totalRawSteps.toLocaleString('en-US')}
                                    </span>
                                  )}
                                </>
                              )}
                            </span>
                          </div>

                          <div className="divide-y divide-line/60">
                            {team.members.length === 0 ? (
                              <div className="py-1.5 text-[11px] text-ink-faint italic">
                                Chưa đủ danh sách thành viên trong đội này
                              </div>
                            ) : (
                              team.members.map((rep) => (
                                <div
                                  key={rep.memberId}
                                  className="py-1.5 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="px-1.5 py-0.5 rounded bg-surface-card border border-line text-[10px] font-mono font-bold text-ink-muted shrink-0">
                                      R{rep.prevDayRank}
                                    </span>
                                    <UserAvatar
                                      user={
                                        memberById.get(rep.memberId) ?? {
                                          id: rep.memberId,
                                          name: rep.name,
                                          avatarUrl: rep.avatarUrl,
                                          teamColor: team.teamColor,
                                        }
                                      }
                                      size="xs"
                                      ringColor={team.teamColor}
                                    />
                                    <span className="font-medium text-ink truncate">{rep.name}</span>
                                    {rep.multiplier > 1 && (
                                      <span className="text-[10px] font-mono text-brand-magenta shrink-0">
                                        ×{rep.multiplier}
                                      </span>
                                    )}
                                  </div>

                                  {rep.isMasked ? (
                                    <span className="text-[10px] font-mono text-ink-muted shrink-0">
                                      🔒 Ẩn
                                    </span>
                                  ) : (
                                    <span className="font-mono font-semibold text-ink tabular-nums shrink-0">
                                      {(rep.dayEffectiveSteps ?? 0).toLocaleString('en-US')}
                                    </span>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* 3. Official Prize Poster & 5 Individual Awards right on Arena tab */}
            <BattlePrizesSection
              stage={viewStage}
              seasonSummary={battleMetrics.seasonSummary}
              posterUrl={config.prizePosterUrl}
              members={members}
              fogActive={fogActive}
              canSeeThroughFog={canSeeThroughFog}
              unlockDaysList={unlockDaysList}
              language={language}
            />
          </>
        )}
      </div>
    );
  }
);
