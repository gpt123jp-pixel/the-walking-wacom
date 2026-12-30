import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Flame, Share2, Sparkles, Trophy, Users } from 'lucide-react';
import {
  fetchTeamDailyLogsForRange,
  FirestoreDailyLogDoc,
} from '../lib/firestoreSync';
import {
  Member,
  SharePayload,
  SpecialEvent,
  SpecialEventScoringMode,
  ThemeMode,
  WeatherData,
} from '../types/wacom';
import {
  calculateDailyPts,
  calculateTodayTarget,
  formatEventCountdown,
} from '../utils/scoring';
import { UserAvatar } from './UserAvatar';

interface SpecialEventArenaProps {
  events: SpecialEvent[];
  members: Member[];
  weather: WeatherData;
  todayDateKey: string;
  teamPassRate: number;
  theme: ThemeMode;
  onShare: (payload: SharePayload) => void;
}

const SCORING_MODE_LABELS: Record<SpecialEventScoringMode, string> = {
  avg_pts: 'Điểm TB / Thành viên (PTS)',
  total_pts: 'Tổng điểm tích lũy đội (PTS)',
  total_steps: 'Tổng bước chân toàn đội',
  avg_pass_pct: 'Tỷ lệ % PASS trung bình',
};

export interface ComputedTeamStanding {
  teamId: string;
  name: string;
  color: string;
  memberIds: string[];
  members: Member[];
  score: number;
  scoreLabel: string;
  totalSteps: number;
  totalPts: number;
  avgPassPct: number;
  memberStats: Array<{
    member: Member;
    steps: number;
    pts: number;
    avgPct: number;
  }>;
}

export function computeEventTeamStandings(params: {
  event: SpecialEvent;
  members: Member[];
  eventLogs: FirestoreDailyLogDoc[];
  weather: WeatherData;
  todayDateKey: string;
  teamPassRate: number;
}): ComputedTeamStanding[] {
  const { event, members, eventLogs, weather, todayDateKey, teamPassRate } = params;
  const memberById = new Map(members.map((m) => [m.id, m]));
  const startDateKey = (event.startTime || todayDateKey).slice(0, 10);
  const endDateKey = (event.endTime || todayDateKey).slice(0, 10);
  const includesToday = todayDateKey >= startDateKey && todayDateKey <= endDateKey;

  // Group logs by userId -> dateKey -> log
  const logsByUser = new Map<string, Map<string, { steps: number; pts: number; pct: number }>>();
  for (const log of eventLogs) {
    if (!log.userId || !log.logDate) continue;
    if (log.logDate < startDateKey || log.logDate > endDateKey) continue;
    let userMap = logsByUser.get(log.userId);
    if (!userMap) {
      userMap = new Map();
      logsByUser.set(log.userId, userMap);
    }
    userMap.set(log.logDate, {
      steps: Number(log.steps) || 0,
      pts: Number(log.ptsEarned) || 0,
      pct: Number(log.pctAchieved) || 0,
    });
  }

  // Overlay today's live state if today is inside the event window
  if (includesToday) {
    for (const m of members) {
      const target = calculateTodayTarget(m);
      const livePct = target > 0 ? Math.round((m.todaySteps / target) * 100) : 0;
      const liveBreakdown = calculateDailyPts(
        m,
        weather,
        teamPassRate,
        undefined,
        undefined,
        0,
        todayDateKey
      );
      let userMap = logsByUser.get(m.id);
      if (!userMap) {
        userMap = new Map();
        logsByUser.set(m.id, userMap);
      }
      const existing = userMap.get(todayDateKey);
      if (m.todaySteps > 0 || existing) {
        userMap.set(todayDateKey, {
          steps: Math.max(m.todaySteps, existing?.steps ?? 0),
          pts:
            m.todaySteps > 0
              ? Math.max(liveBreakdown.totalTodayPts, existing?.pts ?? 0)
              : existing?.pts ?? 0,
          pct: Math.max(livePct, existing?.pct ?? 0),
        });
      }
    }
  }

  const mult = event.ptsMultiplier || 1;

  const standings: ComputedTeamStanding[] = event.teams.map((team) => {
    const teamMembers = team.memberIds
      .map((id) => memberById.get(id))
      .filter((m): m is Member => Boolean(m));

    const memberStats = teamMembers.map((m) => {
      const userDates = logsByUser.get(m.id);
      let steps = 0;
      let pts = 0;
      let pctSum = 0;
      let days = 0;
      if (userDates) {
        for (const rec of userDates.values()) {
          steps += rec.steps;
          pts += rec.pts;
          pctSum += rec.pct;
          days += 1;
        }
      }
      const multipliedPts = Math.round(pts * mult * 10) / 10;
      return {
        member: m,
        steps,
        pts: multipliedPts,
        avgPct: days > 0 ? Math.round(pctSum / days) : 0,
      };
    });

    const totalSteps = memberStats.reduce((s, x) => s + x.steps, 0);
    const totalPts = Math.round(memberStats.reduce((s, x) => s + x.pts, 0) * 10) / 10;
    const count = Math.max(1, teamMembers.length);
    const avgPts = Math.round((totalPts / count) * 10) / 10;
    const avgPassPct = Math.round(
      memberStats.reduce((s, x) => s + x.avgPct, 0) / count
    );

    let score = avgPts;
    let scoreLabel = `${avgPts.toFixed(1)} PTS/TV`;
    if (event.scoringMode === 'total_pts') {
      score = totalPts;
      scoreLabel = `${totalPts} PTS`;
    } else if (event.scoringMode === 'total_steps') {
      score = totalSteps;
      scoreLabel = `${totalSteps.toLocaleString()} bước`;
    } else if (event.scoringMode === 'avg_pass_pct') {
      score = avgPassPct;
      scoreLabel = `${avgPassPct}% TB`;
    }

    return {
      teamId: team.id,
      name: team.name,
      color: team.color,
      memberIds: team.memberIds,
      members: teamMembers,
      score,
      scoreLabel,
      totalSteps,
      totalPts,
      avgPassPct,
      memberStats: memberStats.sort((a, b) => b.pts - a.pts || b.steps - a.steps),
    };
  });

  return standings.sort((a, b) => b.score - a.score || b.totalSteps - a.totalSteps);
}

const SingleEventArenaCard: React.FC<{
  event: SpecialEvent;
  members: Member[];
  weather: WeatherData;
  todayDateKey: string;
  teamPassRate: number;
  theme: ThemeMode;
  onShare: (payload: SharePayload) => void;
}> = React.memo(({ event, members, weather, todayDateKey, teamPassRate, theme, onShare }) => {
  const [eventLogs, setEventLogs] = useState<FirestoreDailyLogDoc[]>([]);
  const [countdown, setCountdown] = useState(() => formatEventCountdown(event.endTime));
  const [showRosters, setShowRosters] = useState(false);

  const startDateKey = (event.startTime || todayDateKey).slice(0, 10);
  const endDateKey = (event.endTime || todayDateKey).slice(0, 10);

  // Live 1-second GMT+7 countdown timer
  useEffect(() => {
    setCountdown(formatEventCountdown(event.endTime));
    const timer = window.setInterval(() => {
      setCountdown(formatEventCountdown(event.endTime));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [event.endTime]);

  // Fetch dailyLogs within event date span (closed days from 24h cache, Base64 stripped)
  useEffect(() => {
    let cancelled = false;
    fetchTeamDailyLogsForRange({
      startDate: startDateKey,
      endDate: endDateKey,
      todayDateKey,
      stripProofImages: true,
      maxDocs: 1200,
    })
      .then((logs) => {
        if (!cancelled) setEventLogs(logs);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [startDateKey, endDateKey, todayDateKey]);

  const standings = useMemo(
    () =>
      computeEventTeamStandings({
        event,
        members,
        eventLogs,
        weather,
        todayDateKey,
        teamPassRate,
      }),
    [event, members, eventLogs, weather, todayDateKey, teamPassRate]
  );

  const maxScore = useMemo(
    () => Math.max(1, ...standings.map((s) => s.score)),
    [standings]
  );
  const ruleLabel = SCORING_MODE_LABELS[event.scoringMode];
  const multiplierLabel = event.ptsMultiplier > 1 ? `x${event.ptsMultiplier} PTS` : undefined;

  const handleShareArena = async () => {
    const { buildSpecialEventLeaderboardCanvas } = await import('../utils/shareOneTap');
    const canvas = await buildSpecialEventLeaderboardCanvas({
      eventName: event.name,
      description: event.description,
      ruleLabel,
      countdownText: countdown.expired ? 'Đã kết thúc' : `Còn ${countdown.text}`,
      multiplierLabel,
      championBonusPts: event.championBonusPts,
      teams: standings.map((s, idx) => ({
        rank: idx + 1,
        name: s.name,
        color: s.color,
        score: s.score,
        scoreLabel: s.scoreLabel,
        memberCount: s.members.length,
        totalSteps: s.totalSteps,
      })),
      theme,
    });
    onShare({
      title: `🎪 ${event.name}`,
      highlight: standings[0]
        ? `Dẫn đầu: ${standings[0].name} (${standings[0].scoreLabel})`
        : event.name,
      summary: `${ruleLabel} · ${event.description || 'The Walking Wacom Special Event'}`,
      canvas,
      theme,
      fileName: `TheWalkingWacom_Event_${event.id}.png`,
    });
  };

  return (
    <section className="relative overflow-hidden bg-surface-card border-2 border-brand-amber/60 rounded-2xl p-5 sm:p-6 shadow-lg">
      {/* Top Wacom Event Ribbon */}
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#00ADE3] via-[#E10E75] via-[#F9D00E] to-[#8FC341]" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-line">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-brand-magenta/15 border border-brand-magenta/40 text-[11px] font-bold text-brand-magenta uppercase tracking-wide">
              <Flame className="w-3 h-3" />
              Đấu Trường Event Live
            </span>
            {multiplierLabel && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-amber/15 border border-brand-amber/40 text-[11px] font-mono font-bold text-brand-amber">
                <Sparkles className="w-3 h-3" />
                {multiplierLabel}
              </span>
            )}
            {event.championBonusPts > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-green/15 border border-brand-green/35 text-[11px] font-mono font-bold text-brand-green">
                <Trophy className="w-3 h-3" />
                +{event.championBonusPts} PTS Vô địch
              </span>
            )}
          </div>

          <h2 className="mt-2 text-lg sm:text-xl font-bold text-ink">{event.name}</h2>
          {event.description && (
            <p className="mt-1 text-xs sm:text-sm text-ink-body leading-relaxed">
              {event.description}
            </p>
          )}
          <div className="mt-1.5 flex items-center gap-2.5 flex-wrap text-[11px] font-mono text-ink-muted">
            <span>Luật chấm: {ruleLabel}</span>
            <span>·</span>
            <span>
              {startDateKey} → {endDateKey}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div className="px-3 py-2 rounded-xl bg-surface-sub border border-line text-right">
            <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
              <Clock className="w-3 h-3 text-brand-cyan" />
              <span>{countdown.expired ? 'Đã hết giờ' : 'Đếm ngược'}</span>
            </div>
            <div className="text-sm font-mono font-bold tabular-nums text-ink-gold mt-0.5">
              {countdown.expired ? '00:00:00' : countdown.text}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              handleShareArena().catch(() => {});
            }}
            className="min-h-[42px] px-3.5 rounded-xl bg-brand-cyan/15 hover:bg-brand-cyan/25 border border-brand-cyan/40 text-xs font-semibold text-brand-cyan flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share BXH</span>
          </button>
        </div>
      </div>

      {/* Live Team Comparison Bar Chart */}
      <div className="mt-4 space-y-3">
        {standings.map((team, idx) => {
          const widthPct = Math.max(6, Math.round((team.score / maxScore) * 100));
          const isLeader = idx === 0 && team.score > 0;
          return (
            <div
              key={team.teamId}
              className={`p-3 rounded-xl bg-surface-sub border transition-colors ${
                isLeader ? 'border-brand-amber/60' : 'border-line'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                      idx === 0
                        ? 'bg-brand-amber/20 text-brand-amber'
                        : 'bg-surface-card text-ink-muted'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: team.color }}
                  />
                  <span className="text-sm font-bold text-ink truncate">{team.name}</span>
                  <span className="text-[11px] font-mono text-ink-muted shrink-0">
                    ({team.members.length} TV)
                  </span>
                </div>

                <div className="flex items-center gap-2.5 font-mono tabular-nums shrink-0">
                  <span className="text-[11px] text-ink-muted hidden sm:inline">
                    {team.totalSteps.toLocaleString()} bước
                  </span>
                  <span
                    className="text-xs sm:text-sm font-bold"
                    style={{ color: team.color }}
                  >
                    {team.scoreLabel}
                  </span>
                </div>
              </div>

              <div className="w-full h-3 rounded-full bg-surface-card overflow-hidden border border-line/60">
                <div
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: team.color,
                  }}
                  className="h-full rounded-full transition-all duration-500"
                />
              </div>

              {/* Compact Avatar Strip */}
              {team.members.length > 0 && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center -space-x-1.5 overflow-hidden">
                    {team.members.slice(0, 8).map((m) => (
                      <div key={m.id} title={m.name} className="ring-2 ring-surface-sub rounded-full">
                        <UserAvatar user={m} size={22} />
                      </div>
                    ))}
                    {team.members.length > 8 && (
                      <span className="pl-2.5 text-[10px] font-mono text-ink-muted">
                        +{team.members.length - 8}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-ink-muted">
                    TB PASS {team.avgPassPct}% · {team.totalPts} PTS
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Expandable Team Rosters */}
      <div className="mt-4 pt-3 border-t border-line flex items-center justify-between">
        <button
          type="button"
          onClick={() => setShowRosters((v) => !v)}
          className="text-xs font-semibold text-brand-cyan hover:underline inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Users className="w-3.5 h-3.5" />
          <span>{showRosters ? 'Ẩn chi tiết từng đội' : 'Xem danh sách thành viên các đội'}</span>
        </button>
        <span className="text-[11px] font-mono text-ink-muted">
          {standings.length} đội · Đồng bộ Cloud Realtime
        </span>
      </div>

      {showRosters && (
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {standings.map((team) => (
            <div
              key={team.teamId}
              className="p-3 rounded-xl bg-surface-sub border border-line space-y-2"
            >
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-line/70">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: team.color }}
                  />
                  <span className="text-xs font-bold text-ink truncate">{team.name}</span>
                </div>
                <span className="text-[11px] font-mono font-bold" style={{ color: team.color }}>
                  {team.scoreLabel}
                </span>
              </div>
              {team.memberStats.length === 0 ? (
                <p className="text-[11px] text-ink-muted italic">Chưa có thành viên</p>
              ) : (
                <div className="space-y-1.5">
                  {team.memberStats.map((ms) => (
                    <div
                      key={ms.member.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar user={ms.member} size={22} />
                        <span className="text-ink-body truncate">{ms.member.name}</span>
                      </div>
                      <span className="font-mono text-[11px] text-ink-muted shrink-0">
                        {ms.steps.toLocaleString()} · {ms.pts} PTS
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
});

export const SpecialEventArena: React.FC<SpecialEventArenaProps> = React.memo((props) => {
  const activeEvents = useMemo(
    () => props.events.filter((ev) => ev.status === 'active'),
    [props.events]
  );

  if (activeEvents.length === 0) return null;

  return (
    <div className="space-y-4">
      {activeEvents.map((ev) => (
        <SingleEventArenaCard
          key={ev.id}
          event={ev}
          members={props.members}
          weather={props.weather}
          todayDateKey={props.todayDateKey}
          teamPassRate={props.teamPassRate}
          theme={props.theme}
          onShare={props.onShare}
        />
      ))}
    </div>
  );
});
