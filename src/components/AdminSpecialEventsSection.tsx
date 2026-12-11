import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  Plus,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { EVENT_TEAM_COLORS } from '../config/gameRules';
import {
  fetchTeamDailyLogsForRange,
  FirestoreDailyLogDoc,
} from '../lib/firestoreSync';
import {
  Member,
  SpecialEvent,
  SpecialEventScoringMode,
  SpecialEventStatus,
  SpecialEventTeam,
  WeatherData,
} from '../types/wacom';
import { computeEventTeamStandings } from './SpecialEventArena';
import { MemberAvatar } from './WacomLogo';

interface AdminSpecialEventsSectionProps {
  events: SpecialEvent[];
  members: Member[];
  weather: WeatherData;
  todayDateKey: string;
  teamPassRate: number;
  adminName: string;
  onSaveEvent: (event: SpecialEvent) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
  onAwardChampions: (params: {
    eventId: string;
    winnerTeamId: string;
    winnerTeamName: string;
    winnerMemberIds: string[];
    bonusPts: number;
    eventName: string;
  }) => Promise<void>;
}

const DEFAULT_TEAM_NAMES = [
  'Đội Cyan Tia Chớp',
  'Đội Magenta Bứt Phá',
  'Đội Green Bền Bỉ',
  'Đội Yellow Ánh Dương',
  'Đội Purple Huyền Bí',
  'Đội Cam Hỏa Lực',
  'Đội Ngọc Lục Bảo',
  'Đội Xanh Đại Dương',
];

function createEmptyEvent(todayDateKey: string, adminName: string): SpecialEvent {
  const startDt = `${todayDateKey}T06:00`;
  const d = new Date(`${todayDateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  const endDateKey = d.toISOString().slice(0, 10);
  const endDt = `${endDateKey}T23:59`;

  return {
    id: `evt_${Date.now()}`,
    name: '',
    description: '',
    startTime: startDt,
    endTime: endDt,
    status: 'draft',
    numTeams: 2,
    maxMembersPerTeam: 8,
    scoringMode: 'avg_pts',
    ptsMultiplier: 1.5,
    championBonusPts: 30,
    championAwarded: false,
    teams: [
      { id: 'team_1', name: DEFAULT_TEAM_NAMES[0], color: EVENT_TEAM_COLORS[0], memberIds: [] },
      { id: 'team_2', name: DEFAULT_TEAM_NAMES[1], color: EVENT_TEAM_COLORS[1], memberIds: [] },
    ],
    createdBy: adminName,
  };
}

export const AdminSpecialEventsSection: React.FC<AdminSpecialEventsSectionProps> = ({
  events,
  members,
  weather,
  todayDateKey,
  teamPassRate,
  adminName,
  onSaveEvent,
  onDeleteEvent,
  onAwardChampions,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(events[0]?.id ?? null);
  const [draft, setDraft] = useState<SpecialEvent>(() =>
    events[0]
      ? {
          ...events[0],
          teams: events[0].teams.map((t) => ({ ...t, memberIds: [...t.memberIds] })),
        }
      : createEmptyEvent(todayDateKey, adminName)
  );
  const [saving, setSaving] = useState(false);
  const [awarding, setAwarding] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [previewLogs, setPreviewLogs] = useState<FirestoreDailyLogDoc[]>([]);

  const activeExisting = useMemo(
    () => events.find((e) => e.id === selectedId) || null,
    [events, selectedId]
  );

  const selectEventForEdit = (ev: SpecialEvent) => {
    setSelectedId(ev.id);
    setDraft({
      ...ev,
      teams: ev.teams.map((t) => ({ ...t, memberIds: [...t.memberIds] })),
    });
    setFeedback('');
  };

  const handleStartNewEvent = () => {
    const fresh = createEmptyEvent(todayDateKey, adminName);
    setSelectedId(null);
    setDraft(fresh);
    setFeedback('');
  };

  useEffect(() => {
    if (!draft.startTime || !draft.endTime) return;
    let cancelled = false;
    fetchTeamDailyLogsForRange({
      startDate: draft.startTime.slice(0, 10),
      endDate: draft.endTime.slice(0, 10),
      maxDocs: 1200,
    })
      .then((logs) => {
        if (!cancelled) setPreviewLogs(logs);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [draft.id, draft.startTime, draft.endTime]);

  const liveStandings = useMemo(
    () =>
      computeEventTeamStandings({
        event: draft,
        members,
        eventLogs: previewLogs,
        weather,
        todayDateKey,
        teamPassRate,
      }),
    [draft, members, previewLogs, weather, todayDateKey, teamPassRate]
  );

  const handleChangeNumTeams = (count: number) => {
    const clamped = Math.max(2, Math.min(8, count));
    setDraft((prev) => {
      const nextTeams: SpecialEventTeam[] = [];
      for (let i = 0; i < clamped; i++) {
        if (prev.teams[i]) {
          nextTeams.push({ ...prev.teams[i], memberIds: [...prev.teams[i].memberIds] });
        } else {
          nextTeams.push({
            id: `team_${i + 1}`,
            name: DEFAULT_TEAM_NAMES[i] || `Đội ${i + 1}`,
            color: EVENT_TEAM_COLORS[i % EVENT_TEAM_COLORS.length],
            memberIds: [],
          });
        }
      }
      return { ...prev, numTeams: clamped, teams: nextTeams };
    });
  };

  // Mode 1: Auto-Balance Snake-Draft Shuffle
  const handleAutoBalanceShuffle = () => {
    setDraft((prev) => {
      const nTeams = prev.teams.length;
      if (nTeams < 2) return prev;

      const scored = members.map((m) => ({
        member: m,
        strength: m.baseCareerPts * 10 + m.week1Capacity + Math.random() * 600,
      }));
      scored.sort((a, b) => b.strength - a.strength);

      const buckets: string[][] = Array.from({ length: nTeams }, () => []);
      scored.forEach(({ member }, idx) => {
        const round = Math.floor(idx / nTeams);
        const slot = round % 2 === 0 ? idx % nTeams : nTeams - 1 - (idx % nTeams);
        if (buckets[slot].length < prev.maxMembersPerTeam) {
          buckets[slot].push(member.id);
        } else {
          const openBucket = buckets.find((b) => b.length < prev.maxMembersPerTeam);
          if (openBucket) openBucket.push(member.id);
        }
      });

      const nextTeams = prev.teams.map((t, i) => ({
        ...t,
        memberIds: buckets[i],
      }));
      return { ...prev, teams: nextTeams };
    });
    setFeedback('🎲 Đã chia đội cân bằng tự động theo phong độ thành viên!');
  };

  // Mode 2: Manual Assign / Transfer member to a specific team
  const handleAssignMemberToTeam = (memberId: string, targetTeamId: string) => {
    setDraft((prev) => {
      if (targetTeamId) {
        const target = prev.teams.find((t) => t.id === targetTeamId);
        if (
          target &&
          !target.memberIds.includes(memberId) &&
          target.memberIds.length >= prev.maxMembersPerTeam
        ) {
          setFeedback(`⚠️ ${target.name} đã đủ tối đa ${prev.maxMembersPerTeam} thành viên.`);
          return prev;
        }
      }
      const nextTeams = prev.teams.map((t) => {
        const without = t.memberIds.filter((id) => id !== memberId);
        if (t.id === targetTeamId) {
          return { ...t, memberIds: [...without, memberId] };
        }
        return { ...t, memberIds: without };
      });
      return { ...prev, teams: nextTeams };
    });
  };

  const memberTeamMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of draft.teams) {
      for (const uid of t.memberIds) {
        map.set(uid, t.id);
      }
    }
    return map;
  }, [draft.teams]);

  const handleSave = async (statusOverride?: SpecialEventStatus) => {
    if (!draft.name.trim()) {
      setFeedback('Vui lòng nhập Tên Event Đặc Biệt trước khi lưu.');
      return;
    }
    setSaving(true);
    setFeedback('');
    try {
      const toSave: SpecialEvent = {
        ...draft,
        status: statusOverride ?? draft.status,
      };
      await onSaveEvent(toSave);
      setDraft(toSave);
      setSelectedId(toSave.id);
      setFeedback(
        statusOverride === 'active'
          ? '🚀 Đã kích hoạt Event! Đấu trường Live đang hiển thị trên Tab Bảng Tin.'
          : statusOverride === 'paused'
          ? '⏸️ Đã tạm dừng Event.'
          : statusOverride === 'ended'
          ? '🏁 Đã kết thúc Event.'
          : '✅ Đã lưu cấu hình Event Đặc Biệt lên Cloud Firestore!'
      );
    } catch {
      setFeedback('❌ Không thể lưu Event Đặc Biệt.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (eventId: string) => {
    setSaving(true);
    setFeedback('');
    try {
      await onDeleteEvent(eventId);
      const remaining = events.filter((e) => e.id !== eventId);
      if (remaining[0]) {
        selectEventForEdit(remaining[0]);
      } else {
        handleStartNewEvent();
      }
      setFeedback('🗑️ Đã xóa Event Đặc Biệt.');
    } catch {
      setFeedback('❌ Không thể xóa Event.');
    } finally {
      setSaving(false);
    }
  };

  const handleAwardWinner = async () => {
    const winner = liveStandings[0];
    if (!winner || winner.memberIds.length === 0) {
      setFeedback('Chưa có đội dẫn đầu hoặc đội chưa có thành viên để trao thưởng.');
      return;
    }
    setAwarding(true);
    setFeedback('');
    try {
      await onSaveEvent(draft);
      await onAwardChampions({
        eventId: draft.id,
        winnerTeamId: winner.teamId,
        winnerTeamName: winner.name,
        winnerMemberIds: winner.memberIds,
        bonusPts: draft.championBonusPts,
        eventName: draft.name || 'Special Event',
      });
      setDraft((prev) => ({
        ...prev,
        status: 'ended',
        championAwarded: true,
        championTeamId: winner.teamId,
        championTeamName: winner.name,
      }));
      setFeedback(
        `🏆 Đã trao +${draft.championBonusPts} PTS cho ${winner.memberIds.length} thành viên đội vô địch "${winner.name}"!`
      );
    } catch {
      setFeedback('❌ Lỗi khi trao thưởng đội vô địch.');
    } finally {
      setAwarding(false);
    }
  };

  const statusBadge = (st: SpecialEventStatus) => {
    if (st === 'active') return 'bg-brand-green/15 text-brand-green border-brand-green/40';
    if (st === 'paused') return 'bg-brand-amber/15 text-brand-amber border-brand-amber/40';
    if (st === 'ended') return 'bg-surface-card text-ink-muted border-line';
    return 'bg-brand-cyan/15 text-brand-cyan border-brand-cyan/40';
  };

  return (
    <div className="space-y-4">
      {/* Top Event Selector Bar */}
      <div className="p-3.5 rounded-xl bg-surface-sub border border-line flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {events.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => selectEventForEdit(ev)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                draft.id === ev.id
                  ? 'bg-brand-amber/20 border-brand-amber text-ink'
                  : 'bg-surface-card border-line text-ink-muted hover:text-ink'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  ev.status === 'active'
                    ? 'bg-brand-green'
                    : ev.status === 'paused'
                    ? 'bg-brand-amber'
                    : 'bg-ink-faint'
                }`}
              />
              <span className="truncate max-w-[150px]">{ev.name}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleStartNewEvent}
          className="min-h-[36px] px-3 rounded-lg bg-brand-cyan hover:opacity-90 text-white dark:text-[#0F1115] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Tạo Event mới</span>
        </button>
      </div>

      {/* 1. Event Info & Schedule */}
      <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-xs font-bold uppercase tracking-wide text-ink-gold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-brand-amber" />
            <span>1. Thông Tin &amp; Thời Gian Event (GMT+7)</span>
          </h3>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border uppercase ${statusBadge(
              draft.status
            )}`}
          >
            {draft.status}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="text-[11px] font-medium text-ink-muted">Tên Event Đặc Biệt</label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
              placeholder="VD: Giải Tiếp Sức Giáng Sinh Wacom"
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line focus:border-brand-cyan focus:outline-none text-sm text-ink"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="text-[11px] font-medium text-ink-muted">
              Mô tả / Phần thưởng hấp dẫn
            </label>
            <input
              type="text"
              value={draft.description}
              onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
              placeholder="VD: Đội hạng nhất nhận Voucher trà sữa + 30 PTS bảng tổng sắp!"
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line focus:border-brand-cyan focus:outline-none text-sm text-ink"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-ink-muted">
              Bắt đầu (Giờ VN GMT+7)
            </label>
            <input
              type="datetime-local"
              value={draft.startTime.slice(0, 16)}
              onChange={(e) => setDraft((p) => ({ ...p, startTime: e.target.value }))}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line focus:border-brand-cyan focus:outline-none text-xs font-mono text-ink"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-ink-muted">
              Kết thúc (Giờ VN GMT+7)
            </label>
            <input
              type="datetime-local"
              value={draft.endTime.slice(0, 16)}
              onChange={(e) => setDraft((p) => ({ ...p, endTime: e.target.value }))}
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line focus:border-brand-cyan focus:outline-none text-xs font-mono text-ink"
            />
          </div>
        </div>
      </div>

      {/* 2. Scoring Criteria & Bonus Multiplier */}
      <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wide text-ink-gold flex items-center gap-1.5">
          <Trophy className="w-4 h-4 text-brand-amber" />
          <span>2. Luật Tính Điểm &amp; Thưởng Event</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[11px] font-medium text-ink-muted">Tiêu chí xếp hạng đội</label>
            <select
              value={draft.scoringMode}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  scoringMode: e.target.value as SpecialEventScoringMode,
                }))
              }
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line text-xs text-ink"
            >
              <option value="avg_pts">Điểm TB / Thành viên (PTS)</option>
              <option value="total_pts">Tổng điểm tích lũy đội (PTS)</option>
              <option value="total_steps">Tổng bước chân toàn đội</option>
              <option value="avg_pass_pct">Tỷ lệ % PASS trung bình</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-medium text-ink-muted">Hệ số nhân điểm Event</label>
            <select
              value={draft.ptsMultiplier}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  ptsMultiplier: Number(e.target.value) as 1 | 1.5 | 2,
                }))
              }
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line text-xs font-mono text-ink"
            >
              <option value={1}>x1 (Chuẩn)</option>
              <option value={1.5}>x1.5 PTS</option>
              <option value={2}>x2 PTS (Bùng nổ)</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-medium text-ink-muted">
              Thưởng Đội Vô Địch (+PTS/người)
            </label>
            <input
              type="number"
              min={0}
              max={500}
              step={5}
              value={draft.championBonusPts}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  championBonusPts: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                }))
              }
              className="mt-1 w-full min-h-[40px] px-3 rounded-xl bg-surface-card border border-line text-xs font-mono text-ink"
            />
          </div>
        </div>
      </div>

      {/* 3. Flexible Team Builder (2–8 Teams + Auto-Balance Shuffle + Manual Assign) */}
      <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-ink-gold flex items-center gap-1.5">
            <Users className="w-4 h-4 text-brand-cyan" />
            <span>3. Chia Đội Linh Hoạt (2 – 8 Đội)</span>
          </h3>

          <button
            type="button"
            onClick={handleAutoBalanceShuffle}
            className="min-h-[36px] px-3 rounded-lg bg-brand-magenta/15 hover:bg-brand-magenta/25 border border-brand-magenta/40 text-xs font-semibold text-brand-magenta inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>Chia cân bằng tự động</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-medium text-ink-muted">Số lượng đội (2–8)</label>
            <select
              value={draft.numTeams}
              onChange={(e) => handleChangeNumTeams(Number(e.target.value))}
              className="mt-1 w-full min-h-[38px] px-3 rounded-xl bg-surface-card border border-line text-xs font-mono text-ink"
            >
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n} đội
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-medium text-ink-muted">
              Tối đa thành viên / đội
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={draft.maxMembersPerTeam}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  maxMembersPerTeam: Math.max(1, Math.min(50, Number(e.target.value) || 6)),
                }))
              }
              className="mt-1 w-full min-h-[38px] px-3 rounded-xl bg-surface-card border border-line text-xs font-mono text-ink"
            />
          </div>
        </div>

        {/* Team Names & Colors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {draft.teams.map((team, idx) => (
            <div
              key={team.id}
              className="p-2.5 rounded-xl bg-surface-card border border-line space-y-2"
            >
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: team.color }}
                />
                <input
                  type="text"
                  value={team.name}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      teams: p.teams.map((t, i) =>
                        i === idx ? { ...t, name: e.target.value } : t
                      ),
                    }))
                  }
                  className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-surface-sub border border-line text-xs font-semibold text-ink focus:border-brand-cyan focus:outline-none"
                />
                <span className="text-[11px] font-mono text-ink-muted shrink-0">
                  {team.memberIds.length}/{draft.maxMembersPerTeam}
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {EVENT_TEAM_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        teams: p.teams.map((t, i) => (i === idx ? { ...t, color: hex } : t)),
                      }))
                    }
                    style={{ backgroundColor: hex }}
                    className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                      team.color.toUpperCase() === hex.toUpperCase()
                        ? 'ring-2 ring-offset-1 ring-offset-surface-card ring-ink scale-110'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                    aria-label={`Chọn màu ${hex}`}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Manual Member-to-Team Assignment List */}
        <div className="pt-2 border-t border-line">
          <div className="text-[11px] font-semibold text-ink-muted mb-2">
            Phân bổ / Luân chuyển thủ công ({members.length} thành viên):
          </div>
          <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
            {members.map((m) => {
              const assignedId = memberTeamMap.get(m.id) || '';
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface-card border border-line"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MemberAvatar member={m} size={24} />
                    <span className="text-xs font-medium text-ink truncate">{m.name}</span>
                  </div>
                  <select
                    value={assignedId}
                    onChange={(e) => handleAssignMemberToTeam(m.id, e.target.value)}
                    className="min-h-[30px] px-2 rounded-lg bg-surface-sub border border-line text-[11px] text-ink max-w-[160px]"
                  >
                    <option value="">— Chưa xếp đội —</option>
                    {draft.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.memberIds.length})
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Preview & Champion Bonus Awarding */}
      {liveStandings.length > 0 && (
        <div className="p-4 rounded-xl bg-surface-sub border border-brand-amber/35 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs font-bold text-ink-gold">
              🏆 Bảng Tạm Tính &amp; Trao Thưởng Đội Vô Địch
            </div>
            {draft.championAwarded && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-green">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Đã trao thưởng: {draft.championTeamName}
              </span>
            )}
          </div>
          <div className="space-y-1.5">
            {liveStandings.slice(0, 4).map((s, idx) => (
              <div
                key={s.teamId}
                className="flex items-center justify-between text-xs font-mono bg-surface-card px-3 py-1.5 rounded-lg border border-line"
              >
                <span className="flex items-center gap-2 truncate">
                  <span className="font-bold text-ink-gold">#{idx + 1}</span>
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="font-sans font-semibold text-ink truncate">{s.name}</span>
                </span>
                <span style={{ color: s.color }} className="font-bold shrink-0">
                  {s.scoreLabel}
                </span>
              </div>
            ))}
          </div>
          {!draft.championAwarded && draft.championBonusPts > 0 && (
            <button
              type="button"
              disabled={awarding || saving}
              onClick={handleAwardWinner}
              className="w-full min-h-[40px] px-4 rounded-xl bg-brand-amber/20 hover:bg-brand-amber/30 border border-brand-amber/50 text-xs font-bold text-ink-gold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-brand-amber" />
              <span>
                {awarding
                  ? 'Đang cộng điểm...'
                  : `Chốt giải & Trao +${draft.championBonusPts} PTS cho ${
                      liveStandings[0]?.name || 'Đội #1'
                    }`}
              </span>
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div className="text-xs font-medium text-brand-green bg-brand-green/10 border border-brand-green/30 rounded-xl px-3.5 py-2.5">
          {feedback}
        </div>
      )}

      {/* Action Buttons: Save / Activate / Pause / End / Delete */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSave()}
          className="min-h-[42px] px-4 rounded-xl bg-brand-cyan hover:opacity-90 disabled:opacity-50 text-white dark:text-[#0F1115] text-xs font-bold cursor-pointer"
        >
          {saving ? 'Đang lưu...' : 'Lưu cấu hình'}
        </button>

        {draft.status !== 'active' && (
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('active')}
            className="min-h-[42px] px-3.5 rounded-xl bg-brand-green/15 hover:bg-brand-green/25 border border-brand-green/45 text-xs font-bold text-brand-green inline-flex items-center gap-1.5 cursor-pointer"
          >
            <PlayCircle className="w-4 h-4" />
            <span>Kích hoạt Live</span>
          </button>
        )}

        {draft.status === 'active' && (
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('paused')}
            className="min-h-[42px] px-3.5 rounded-xl bg-brand-amber/15 hover:bg-brand-amber/25 border border-brand-amber/45 text-xs font-bold text-brand-amber inline-flex items-center gap-1.5 cursor-pointer"
          >
            <PauseCircle className="w-4 h-4" />
            <span>Tạm dừng</span>
          </button>
        )}

        {draft.status !== 'ended' && (
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('ended')}
            className="min-h-[42px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            <span>Kết thúc</span>
          </button>
        )}

        {activeExisting && (
          <button
            type="button"
            disabled={saving}
            onClick={() => handleDelete(activeExisting.id)}
            className="min-h-[42px] px-3 rounded-xl bg-brand-magenta/10 hover:bg-brand-magenta/20 border border-brand-magenta/35 text-xs font-semibold text-brand-magenta inline-flex items-center gap-1.5 cursor-pointer ml-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa Event</span>
          </button>
        )}
      </div>
    </div>
  );
};
