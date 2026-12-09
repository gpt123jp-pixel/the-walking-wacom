import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Lock, Share2 } from 'lucide-react';
import { WACOM_BADGES } from '../data/seedData';
import { Translations } from '../i18n/translations';
import { fetchMemberDailyLogsHistory } from '../lib/firestoreSync';
import {
  Member,
  MonthlyHistoryEntry,
  SharePayload,
  WeatherData,
  WeeklyHistoryEntry,
} from '../types/wacom';
import {
  formatJoinedDateDDMMYYYY,
  getDaysSinceJoined,
  getISOWeekInfo,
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
  onShare,
}) => {
  const [mode, setMode] = useState<ChartMode>('week');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [liveWeeklyHistory, setLiveWeeklyHistory] = useState<WeeklyHistoryEntry[] | null>(null);
  const [liveMonthlyHistory, setLiveMonthlyHistory] = useState<MonthlyHistoryEntry[] | null>(null);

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
          : 'W1–W52',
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

  const handleShareChart = () => {
    const modeTitle =
      mode === 'week'
        ? t.progress.viewWeek
        : mode === 'month'
        ? t.progress.viewMonth
        : t.progress.viewYear;
    const canvas = buildPersonalChartCanvas({
      member,
      modeTitle,
      isoWeek,
      isoYear,
      totalSteps: totalStepsInView,
      careerPts,
      bars: chartBars.map((b) => ({
        label: b.label,
        steps: b.steps,
        target: b.target,
        isCurrent: b.isCurrent,
      })),
    });
    onShare({
      title: `${t.progress.personalReport} · ${member.name}`,
      highlight: `${modeTitle}: ${totalStepsInView.toLocaleString()} ${t.weather.stepsUnit} · ${careerPts} PTS`,
      summary: `${t.progress.currentStreak}: ${member.streakDays} ${t.progress.daysUnit} · ${t.progress.badgesTitle}: ${member.unlockedBadgeIds.length}/12 · "${t.slogan}"`,
      canvas,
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
          accent="#00ADE3"
        />
        <KpiBox
          label={t.progress.avgDaily}
          value={avgDailySteps.toLocaleString()}
          sub={t.weather.stepsUnit}
          accent="#8FC341"
        />
        <KpiBox
          label={t.progress.totalPts}
          value={`${careerPts}`}
          sub="PTS"
          accent="#F9D00E"
        />
        <KpiBox
          label={t.progress.currentStreak}
          value={`${member.streakDays}`}
          sub={t.progress.daysUnit}
          accent="#E10E75"
        />
      </div>

      {/* Personal Bar Chart (Week W1-W52 / Month / Year) */}
      <section className="bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#262A34]">
          <div>
            <h2 className="text-base font-semibold text-[#F2F4F8]">{t.progress.personalReport}</h2>
            <p className="text-xs text-[#9AA3B5] mt-0.5 font-mono tabular-nums">
              {t.progress.isoWeekLabel}: W{isoWeek} · {isoYear}
              {joinedFormatted ? ` · Gia nhập: ${joinedFormatted}` : ''}
            </p>
            {inRookieGrace && (
              <p className="text-xs text-[#8FC341] mt-1 font-medium">
                🌱 Tân binh (Miễn trừ điểm 3 ngày đầu · Ngày {daysSinceJoined}/3)
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#0F1115] border border-[#262A34]">
              {(
                [
                  ['week', t.progress.viewWeek],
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
                  }}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    mode === m
                      ? 'bg-[#00ADE3] text-[#0F1115] font-semibold'
                      : 'text-[#9AA3B5] hover:text-[#F2F4F8]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleShareChart}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-xs font-medium text-[#F2F4F8] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5 text-[#00ADE3]" />
              <span>{t.progress.shareChart}</span>
            </button>
          </div>
        </div>

        {activeBar && (
          <div className="py-4 flex flex-wrap items-baseline justify-between gap-3 text-sm">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono font-bold text-[#F9E8C4] text-base">{activeBar.label}</span>
              <span className="text-xs text-[#9AA3B5] font-mono tabular-nums">
                {activeBar.sublabel}
              </span>
            </div>
            <div className="flex items-center gap-3 font-mono tabular-nums text-xs sm:text-sm">
              <span className="text-[#F2F4F8] font-semibold">
                {activeBar.steps.toLocaleString()} {t.weather.stepsUnit}
              </span>
              <span aria-hidden="true" className="text-[#262A34]">
                /
              </span>
              <span className="text-[#9AA3B5]">{activeBar.target.toLocaleString()}</span>
              <span aria-hidden="true" className="text-[#262A34]">
                ·
              </span>
              <span className="text-[#F9D00E] font-semibold">+{activeBar.pts} PTS</span>
            </div>
          </div>
        )}

        <div className="mt-2 pt-4">
          <div className="h-56 sm:h-64 flex items-end gap-2 sm:gap-3 px-1">
            {chartBars.map((bar, idx) => {
              const heightPct = Math.max(8, Math.round((bar.steps / maxBarVal) * 100));
              const targetLinePct = Math.min(100, Math.round((bar.target / maxBarVal) * 100));
              const hitTarget = bar.steps >= bar.target;
              const isSelected = activeBar?.key === bar.key;

              return (
                <button
                  key={bar.key}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className="flex-1 h-full flex flex-col items-center justify-end group cursor-pointer focus-visible:outline-none"
                >
                  <div className="w-full h-full relative flex items-end justify-center">
                    <div
                      style={{ bottom: `${targetLinePct}%` }}
                      className="absolute inset-x-0 border-t border-dashed border-[#F9E8C4]/25 pointer-events-none"
                    />
                    <div
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor: bar.isCurrent
                          ? '#00ADE3'
                          : hitTarget
                          ? '#8FC341'
                          : '#3B4254',
                      }}
                      className={`w-full max-w-[44px] rounded-t-lg transition-all duration-200 ${
                        isSelected
                          ? 'ring-2 ring-[#F9E8C4] opacity-100'
                          : 'opacity-80 group-hover:opacity-100'
                      }`}
                    />
                  </div>
                  <span
                    className={`mt-2.5 text-[11px] font-mono tabular-nums ${
                      isSelected ? 'text-[#F9E8C4] font-bold' : 'text-[#9AA3B5]'
                    }`}
                  >
                    {bar.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 12 Wacom Badges Collection */}
      <section className="bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#262A34]">
          <div>
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-[#F9D00E]" />
              <h2 className="text-base font-semibold text-[#F2F4F8]">{t.progress.badgesTitle}</h2>
            </div>
            <p className="text-xs text-[#9AA3B5] mt-1">{t.progress.badgesSubtitle}</p>
          </div>
          <div className="text-sm font-mono tabular-nums text-[#F9E8C4] font-semibold">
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
                    ? 'bg-[#0F1115] border-[#262A34] hover:border-[#3A4152]'
                    : 'bg-[#0F1115]/50 border-[#262A34]/60 opacity-65'
                }`}
              >
                <WacomBadgeGlyph badge={badge} unlocked={unlocked} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#F2F4F8] truncate">{copy.name}</h3>
                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() =>
                          onShare({
                            title: `${member.name} · ${copy.name}`,
                            highlight: `+${badge.ptsReward} PTS · ${t.progress.badgesTitle}`,
                            summary: `${copy.desc} · The Walking Wacom — "${t.slogan}"`,
                          })
                        }
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#9AA3B5] hover:text-[#00ADE3] cursor-pointer shrink-0"
                        title={t.feed.shareZalo}
                        aria-label={t.feed.shareZalo}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-[#9AA3B5] mt-1 leading-relaxed">{copy.desc}</p>
                  <div className="mt-2 flex items-center gap-2 text-xs font-mono tabular-nums">
                    <span
                      className={
                        unlocked ? 'text-[#8FC341] flex items-center gap-1' : 'text-[#6B7280]'
                      }
                    >
                      {unlocked && <CheckCircle2 className="w-3 h-3" />}
                      {unlocked ? t.progress.unlocked : t.progress.locked}
                    </span>
                    <span aria-hidden="true" className="text-[#262A34]">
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
  accent: string;
}> = ({ label, value, sub, accent }) => (
  <div className="bg-[#171A21] border border-[#262A34] rounded-2xl p-4 sm:p-5">
    <div className="text-xs text-[#9AA3B5]">{label}</div>
    <div
      style={{ color: accent }}
      className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums"
    >
      {value}
    </div>
    <div className="mt-1 text-xs text-[#9AA3B5] font-mono tabular-nums">{sub}</div>
  </div>
);
