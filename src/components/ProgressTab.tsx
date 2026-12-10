import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Lock, Share2 } from 'lucide-react';
import { WACOM_BADGES } from '../data/seedData';
import { Translations } from '../i18n/translations';
import { fetchMemberDailyLogsHistory } from '../lib/firestoreSync';
import {
  Member,
  MonthlyHistoryEntry,
  SharePayload,
  ThemeMode,
  WeatherData,
  WeeklyHistoryEntry,
} from '../types/wacom';
import {
  formatJoinedDateDDMMYYYY,
  getDaysSinceJoined,
  getISOWeekInfo,
  getISOWeeksInYear,
  getMemberTotalPts,
  getMemberWeeklyBaseTarget,
  isRookieGracePeriod,
} from '../utils/scoring';
import { buildPersonalChartCanvas } from '../utils/shareOneTap';
import { WacomBadgeGlyph } from './WacomLogo';

interface ProgressTabProps {
  t: Translations;
  member: Member;
  weather: WeatherData;
  isoWeek: number;
  isoYear: number;
  todayDateKey: string;
  teamPassRate: number;
  theme: ThemeMode;
  onShare: (payload: SharePayload) => void;
}

type ChartMode = 'week' | 'month' | 'year';

export const ProgressTab: React.FC<ProgressTabProps> = ({
  t,
  member,
  weather,
  isoWeek,
  isoYear,
  todayDateKey,
  teamPassRate,
  theme,
  onShare,
}) => {
  const [mode, setMode] = useState<ChartMode>('week');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pinnedTooltipIndex, setPinnedTooltipIndex] = useState<number | null>(null);
  const [liveWeeklyHistory, setLiveWeeklyHistory] = useState<WeeklyHistoryEntry[] | null>(null);
  const [liveMonthlyHistory, setLiveMonthlyHistory] = useState<MonthlyHistoryEntry[] | null>(null);

  const activeTooltipIdx = pinnedTooltipIndex ?? hoveredIndex;

  // Close floating tooltip when tapping/clicking anywhere outside a chart bar
  useEffect(() => {
    if (pinnedTooltipIndex === null) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-progress-chart-bar]')) {
        setPinnedTooltipIndex(null);
        setHoveredIndex(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [pinnedTooltipIndex]);

  // On-demand load of member's historical dailyLogs ONLY when ProgressTab is opened
  useEffect(() => {
    let cancelled = false;
    fetchMemberDailyLogsHistory({
      userId: member.id,
      baseSteps: member.week1Capacity,
      currentIsoWeek: isoWeek,
      currentIsoYear: isoYear,
      frozenDates: member.frozenDates,
      joinedAtDate: member.joinedAtDate,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.weeklyHistory.length > 0) setLiveWeeklyHistory(res.weeklyHistory);
        if (res.monthlyHistory.length > 0) setLiveMonthlyHistory(res.monthlyHistory);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [member.id, member.week1Capacity, member.frozenDates, member.joinedAtDate, isoWeek, isoYear]);

  const joinMeta = useMemo(() => {
    if (!member.joinedAtDate) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(member.joinedAtDate.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const week = getISOWeekInfo(new Date(year, month - 1, day)).isoWeek;
    return { year, month, day, week };
  }, [member.joinedAtDate]);

  const joinedFormatted = formatJoinedDateDDMMYYYY(member.joinedAtDate);
  const inRookieGrace = isRookieGracePeriod(member.joinedAtDate, todayDateKey);
  const daysSinceJoined = getDaysSinceJoined(member.joinedAtDate, todayDateKey);

  const effectiveWeeklyHistory = liveWeeklyHistory ?? member.weeklyHistory;
  const effectiveMonthlyHistory = liveMonthlyHistory ?? member.monthlyHistory;

  const chartBars = useMemo(() => {
    const baseDaily = getMemberWeeklyBaseTarget(member);

    if (mode === 'week') {
      const filteredWeeks = effectiveWeeklyHistory.filter((item) => {
        if (!joinMeta) return true;
        if (item.year > joinMeta.year) return true;
        if (item.year === joinMeta.year) return item.isoWeek >= joinMeta.week;
        return false;
      });
      const sourceWeeks =
        filteredWeeks.length > 0
          ? filteredWeeks
          : [
              {
                isoWeek,
                year: isoYear,
                steps: member.todaySteps,
                target: baseDaily * 7,
                pts: getMemberTotalPts(member, weather, teamPassRate, todayDateKey),
                passDays: member.weekPassDays,
              },
            ];

      return sourceWeeks.map((item, idx) => {
        const isCurrent = item.isoWeek === isoWeek;
        const steps = isCurrent ? Math.max(item.steps, member.todaySteps) : item.steps;
        return {
          key: `W${item.isoWeek}`,
          label: `W${item.isoWeek}`,
          sublabel: `${isCurrent ? member.weekPassDays : item.passDays}/7 PASS`,
          steps,
          target: item.target,
          pts: item.pts,
          isCurrent,
          idx,
        };
      });
    }

    if (mode === 'month') {
      const currentMonth = Number(todayDateKey.slice(5, 7)) || new Date().getMonth() + 1;
      const filteredMonths = effectiveMonthlyHistory.filter((item) => {
        if (!joinMeta) return true;
        if (item.year > joinMeta.year) return true;
        if (item.year === joinMeta.year)
          return item.month >= joinMeta.month && item.month <= currentMonth;
        return false;
      });
      const sourceMonths =
        filteredMonths.length > 0
          ? filteredMonths
          : [
              {
                month: currentMonth,
                year: isoYear,
                steps: member.todaySteps,
                target: baseDaily * 30,
                pts: getMemberTotalPts(member, weather, teamPassRate, todayDateKey),
              },
            ];

      return sourceMonths.map((item, idx) => {
        const isCurrent = item.month === currentMonth;
        return {
          key: `M${item.month}`,
          label: `T${item.month}`,
          sublabel: `${item.year}`,
          steps: isCurrent ? Math.max(item.steps, member.todaySteps) : item.steps,
          target: item.target,
          pts: item.pts,
          isCurrent,
          idx,
        };
      });
    }

    const totalYearSteps = effectiveMonthlyHistory.reduce((acc, m) => acc + m.steps, 0);
    const totalYearPts = effectiveMonthlyHistory.reduce((acc, m) => acc + m.pts, 0);
    const startYear = joinMeta ? Math.max(isoYear - 2, joinMeta.year) : isoYear - 2;
    const years: Array<{
      key: string;
      label: string;
      sublabel: string;
      steps: number;
      target: number;
      pts: number;
      isCurrent: boolean;
      idx: number;
    }> = [];

    for (let y = startYear; y <= isoYear; y++) {
      const isCurrent = y === isoYear;
      years.push({
        key: `Y-${y}`,
        label: String(y),
        sublabel: isCurrent
          ? joinMeta && joinMeta.year === isoYear
            ? `W${joinMeta.week}–W${isoWeek}`
            : `W1–W${isoWeek}`
          : `W1–W${getISOWeeksInYear(y)}`,
        steps: isCurrent
          ? Math.max(totalYearSteps, member.todaySteps)
          : Math.round(totalYearSteps * (y === isoYear - 1 ? 0.89 : 0.72)),
        target: baseDaily * (isCurrent && member.joinedAtDate ? Math.max(1, daysSinceJoined) : 365),
        pts: isCurrent
          ? getMemberTotalPts(member, weather, teamPassRate, todayDateKey)
          : Math.round(totalYearPts * (y === isoYear - 1 ? 0.88 : 0.7)),
        isCurrent,
        idx: years.length,
      });
    }
    return years;
  }, [
    mode,
    member,
    effectiveWeeklyHistory,
    effectiveMonthlyHistory,
    isoWeek,
    isoYear,
    weather,
    teamPassRate,
    todayDateKey,
    joinMeta,
    daysSinceJoined,
  ]);

  const maxBarVal = Math.max(1, ...chartBars.map((b) => Math.max(b.steps, b.target)));
  const activeBar =
    selectedIndex !== null && chartBars[selectedIndex]
      ? chartBars[selectedIndex]
      : chartBars[chartBars.length - 1];

  const totalStepsInView = chartBars.reduce((acc, b) => acc + b.steps, 0);
  const activeDaysDivisor = member.joinedAtDate
    ? Math.max(1, daysSinceJoined)
    : mode === 'week'
    ? Math.max(1, chartBars.length * 7)
    : mode === 'month'
    ? Math.max(1, chartBars.length * 30)
    : Math.max(1, isoWeek * 7);
  const avgDailySteps = Math.round(totalStepsInView / activeDaysDivisor);
  const careerPts = getMemberTotalPts(member, weather, teamPassRate, todayDateKey);

  const totalWeeksInYear = getISOWeeksInYear(isoYear);
  const dynamicWeekViewLabel = t.progress.viewWeek.replace(/W5[23]/g, `W${totalWeeksInYear}`);

  const handleShareChart = async () => {
    const modeTitle =
      mode === 'week'
        ? dynamicWeekViewLabel
        : mode === 'month'
        ? t.progress.viewMonth
        : t.progress.viewYear;
    const canvas = await buildPersonalChartCanvas({
      member,
      modeTitle,
      isoWeek,
      isoYear,
      totalSteps: totalStepsInView,
      avgDailySteps,
      careerPts,
      bars: chartBars.map((b) => ({
        label: b.label,
        steps: b.steps,
        target: b.target,
        isCurrent: b.isCurrent,
      })),
      theme,
    });
    onShare({
      title: `${t.progress.personalReport} · ${member.name}`,
      highlight: `${modeTitle}: ${totalStepsInView.toLocaleString()} ${t.weather.stepsUnit} · ${careerPts} PTS`,
      summary: `${t.progress.currentStreak}: ${member.streakDays} ${t.progress.daysUnit} · ${t.progress.badgesTitle}: ${member.unlockedBadgeIds.length}/12 · "${t.slogan}"`,
      canvas,
      member,
      theme,
      fileName: `TheWalkingWacom_${member.name.replace(/\s+/g, '')}_${mode}.png`,
    });
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiBox
          label={t.progress.totalSteps}
          value={totalStepsInView.toLocaleString()}
          sub={mode === 'week' ? `W${chartBars[0]?.label.slice(1)}–W${isoWeek}` : String(isoYear)}
          accentClass="text-brand-cyan"
        />
        <KpiBox
          label={t.progress.avgDaily}
          value={avgDailySteps.toLocaleString()}
          sub={t.weather.stepsUnit}
          accentClass="text-brand-green"
        />
        <KpiBox
          label={t.progress.totalPts}
          value={`${careerPts}`}
          sub="PTS"
          accentClass="text-brand-amber"
        />
        <KpiBox
          label={t.progress.currentStreak}
          value={`${member.streakDays}`}
          sub={t.progress.daysUnit}
          accentClass="text-brand-magenta"
        />
      </div>

      {/* Personal Bar Chart (Week W1-W52 / Month / Year) */}
      <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-line">
          <div>
            <h2 className="text-base font-semibold text-ink">{t.progress.personalReport}</h2>
            <p className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
              {t.progress.isoWeekLabel}: W{isoWeek} · {isoYear}
              {joinedFormatted ? ` · Gia nhập: ${joinedFormatted}` : ''}
            </p>
            {inRookieGrace && (
              <p className="text-xs text-brand-green mt-1 font-medium">
                🌱 Tân binh (Miễn trừ điểm 3 ngày đầu · Ngày {daysSinceJoined}/3)
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center p-1 rounded-xl bg-surface-sub border border-line">
              {(
                [
                  ['week', dynamicWeekViewLabel],
                  ['month', t.progress.viewMonth],
                  ['year', t.progress.viewYear],
                ] as [ChartMode, string][]
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setSelectedIndex(null);
                    setPinnedTooltipIndex(null);
                    setHoveredIndex(null);
                  }}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    mode === m
                      ? 'bg-brand-cyan text-white dark:text-[#0F1115] font-semibold'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                handleShareChart().catch(() => {});
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-medium text-ink flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-brand-cyan" />
              <span>{t.progress.shareChart}</span>
            </button>
          </div>
        </div>

        {activeBar && (
          <div className="py-4 flex flex-wrap items-baseline justify-between gap-3 text-sm">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono font-bold text-ink-gold text-base">{activeBar.label}</span>
              <span className="text-xs text-ink-muted font-mono tabular-nums">
                {activeBar.sublabel}
              </span>
            </div>
            <div className="flex items-center gap-3 font-mono tabular-nums text-xs sm:text-sm">
              <span className="text-ink font-semibold">
                {activeBar.steps.toLocaleString()} {t.weather.stepsUnit}
              </span>
              <span aria-hidden="true" className="text-line-strong">
                /
              </span>
              <span className="text-ink-muted">{activeBar.target.toLocaleString()}</span>
              <span aria-hidden="true" className="text-line-strong">
                ·
              </span>
              <span className="text-brand-amber font-semibold">+{activeBar.pts} PTS</span>
            </div>
          </div>
        )}

        {/* Interactive Hover & Touch Personal Bar Chart */}
        <div
          className="mt-2 pt-24"
          onMouseLeave={() => {
            if (pinnedTooltipIndex === null) setHoveredIndex(null);
          }}
        >
          <div className="h-56 sm:h-64 flex items-end gap-2 sm:gap-3 px-1">
            {chartBars.map((bar, idx) => {
              const heightPct = Math.max(8, Math.round((bar.steps / maxBarVal) * 100));
              const targetLinePct = Math.min(100, Math.round((bar.target / maxBarVal) * 100));
              const hitTarget = bar.steps >= bar.target;
              const pctOfTarget =
                bar.target > 0 ? Math.round((bar.steps / bar.target) * 100) : 0;
              const isSelected = activeBar?.key === bar.key;
              const isTooltipOpen = activeTooltipIdx === idx;

              const barFillColor = bar.isCurrent
                ? theme === 'light'
                  ? '#008FB8'
                  : '#00ADE3'
                : hitTarget
                ? theme === 'light'
                  ? '#5D8A1E'
                  : '#8FC341'
                : theme === 'light'
                ? '#94A3B8'
                : '#3B4254';

              const tooltipAlignClass =
                chartBars.length <= 2
                  ? 'left-1/2 -translate-x-1/2'
                  : idx === 0
                  ? 'left-0 translate-x-0'
                  : idx === chartBars.length - 1
                  ? 'right-0 translate-x-0'
                  : 'left-1/2 -translate-x-1/2';

              return (
                <button
                  key={bar.key}
                  type="button"
                  data-progress-chart-bar
                  onMouseEnter={() => {
                    if (pinnedTooltipIndex === null) setHoveredIndex(idx);
                  }}
                  onClick={() => {
                    setSelectedIndex(idx);
                    setPinnedTooltipIndex((prev) => (prev === idx ? null : idx));
                    setHoveredIndex(idx);
                  }}
                  className="relative flex-1 h-full flex flex-col items-center justify-end group cursor-pointer focus-visible:outline-none select-none"
                >
                  {/* Floating Pop-up Tooltip */}
                  {isTooltipOpen && (
                    <div
                      role="tooltip"
                      className={`absolute bottom-[calc(100%+8px)] ${tooltipAlignClass} z-30 w-52 pointer-events-none rounded-xl bg-surface-card border border-line-strong shadow-xl px-3 py-2.5 text-left`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold font-mono text-ink-gold">
                          {bar.label}
                        </span>
                        <span className="text-[11px] font-mono text-ink-muted">
                          {bar.sublabel}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-mono tabular-nums text-ink-body">
                        {bar.steps.toLocaleString()} / {bar.target.toLocaleString()} bước
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span
                          className={
                            hitTarget
                              ? 'text-brand-green font-semibold'
                              : 'text-ink-muted'
                          }
                        >
                          {pctOfTarget}% mục tiêu
                        </span>
                        <span className="font-bold text-brand-amber">+{bar.pts} PTS</span>
                      </div>
                    </div>
                  )}

                  <div className="w-full h-full relative flex items-end justify-center">
                    <div
                      style={{ bottom: `${targetLinePct}%` }}
                      className="absolute inset-x-0 border-t border-dashed border-ink-gold/35 pointer-events-none"
                    />
                    <div
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor: barFillColor,
                      }}
                      className={`w-full max-w-[44px] rounded-t-lg transition-all duration-200 ${
                        isTooltipOpen
                          ? 'ring-2 ring-brand-cyan opacity-100 scale-[1.03]'
                          : isSelected
                          ? 'ring-2 ring-ink-gold opacity-100'
                          : 'opacity-85 group-hover:opacity-100'
                      }`}
                    />
                  </div>
                  <span
                    className={`mt-2.5 text-[11px] font-mono tabular-nums ${
                      isTooltipOpen
                        ? 'text-brand-cyan font-bold'
                        : isSelected
                        ? 'text-ink-gold font-bold'
                        : 'text-ink-muted'
                    }`}
                  >
                    {bar.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <p className="mt-2 text-[11px] text-ink-muted">
          Chạm hoặc rê chuột vào từng cột để xem chi tiết số bước thực tế / mục tiêu &amp; điểm PTS.
        </p>
      </section>

      {/* 12 Wacom Badges Collection */}
      <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-line">
          <div>
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-brand-amber" />
              <h2 className="text-base font-semibold text-ink">{t.progress.badgesTitle}</h2>
            </div>
            <p className="text-xs text-ink-muted mt-1">{t.progress.badgesSubtitle}</p>
          </div>
          <div className="text-sm font-mono tabular-nums text-ink-gold font-semibold">
            {t.progress.unlockedCount}: {member.unlockedBadgeIds.length} / {WACOM_BADGES.length}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {WACOM_BADGES.map((badge) => {
            const unlocked = member.unlockedBadgeIds.includes(badge.id);
            const copy = t.badges[badge.id] || { name: badge.id, desc: '' };

            return (
              <div
                key={badge.id}
                className={`p-4 rounded-xl border transition-colors flex items-start gap-3.5 ${
                  unlocked
                    ? 'bg-surface-sub border-line hover:border-line-strong'
                    : 'bg-surface-sub/55 border-line/70 opacity-65'
                }`}
              >
                <WacomBadgeGlyph badge={badge} unlocked={unlocked} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink truncate">{copy.name}</h3>
                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() =>
                          onShare({
                            title: `${member.name} · ${copy.name}`,
                            highlight: `+${badge.ptsReward} PTS · ${t.progress.badgesTitle}`,
                            summary: `${copy.desc} · The Walking Wacom — "${t.slogan}"`,
                            member,
                            theme,
                            fileName: `TheWalkingWacom_Badge_${badge.id}.png`,
                          })
                        }
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brand-cyan cursor-pointer shrink-0"
                        title={t.feed.shareZalo}
                        aria-label={t.feed.shareZalo}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-ink-faint shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">{copy.desc}</p>
                  <div className="mt-2 flex items-center gap-2 text-xs font-mono tabular-nums">
                    <span
                      className={
                        unlocked ? 'text-brand-green flex items-center gap-1' : 'text-ink-faint'
                      }
                    >
                      {unlocked && <CheckCircle2 className="w-3 h-3" />}
                      {unlocked ? t.progress.unlocked : t.progress.locked}
                    </span>
                    <span aria-hidden="true" className="text-line-strong">
                      ·
                    </span>
                    <span style={{ color: unlocked ? badge.accent : '#6B7280' }}>
                      +{badge.ptsReward} PTS
                    </span>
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

const KpiBox: React.FC<{
  label: string;
  value: string;
  sub: string;
  accentClass: string;
}> = ({ label, value, sub, accentClass }) => (
  <div className="bg-surface-card border border-line rounded-2xl p-4 sm:p-5">
    <div className="text-xs text-ink-muted">{label}</div>
    <div
      className={`mt-1.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums ${accentClass}`}
    >
      {value}
    </div>
    <div className="mt-1 text-xs text-ink-muted font-mono tabular-nums">{sub}</div>
  </div>
);
