import React, { useEffect, useState } from 'react';
import { ArrowRight, Swords } from 'lucide-react';
import { OFFICIAL_TEAMS, TeamAvatar } from '../../components/TeamAvatar';
import { EVENT_LAUNCH_ISO_GMT7 } from './rules';

interface TeamBattleCountdownBannerProps {
  onOpenBattleTab: () => void;
  compact?: boolean;
}

interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

function computeLaunchCountdown(): CountdownParts {
  const targetMs = new Date(EVENT_LAUNCH_ISO_GMT7).getTime();
  const diff = Math.max(0, targetMs - Date.now());
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds, expired: false };
}

export const TeamBattleCountdownBanner: React.FC<TeamBattleCountdownBannerProps> = React.memo(
  ({ onOpenBattleTab, compact = false }) => {
    const [parts, setParts] = useState<CountdownParts>(() => computeLaunchCountdown());

    useEffect(() => {
      const id = window.setInterval(() => {
        setParts(computeLaunchCountdown());
      }, 1000);
      return () => window.clearInterval(id);
    }, []);

    const pad = (n: number) => String(n).padStart(2, '0');

    return (
      <section
        aria-label="Đếm ngược Wacom Team Battle"
        className="bg-surface-card border border-brand-amber/45 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-none"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-brand-amber font-semibold">
              <Swords className="w-4 h-4 shrink-0" />
              <span>COMING SOON · 00:00 NGÀY 17/12/2026 (GMT+7)</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-ink tracking-tight text-balance">
              ⚔️ GIẢI ĐẤU WACOM TEAM BATTLE — COMING SOON
            </h2>
            {!compact && (
              <p className="text-xs text-ink-muted leading-relaxed">
                Giai đoạn Demo 4 đội (17/12 – 26/12) sắp khai mạc. Hiện tại anh em vẫn nộp ảnh bước chân và tích điểm Web 1.00 bình thường.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {([1, 2, 3, 4] as const).map((slot) => {
                const team = OFFICIAL_TEAMS[slot];
                return (
                  <span
                    key={team.id}
                    style={{
                      color: team.color,
                      borderColor: `${team.color}44`,
                      backgroundColor: `${team.color}14`,
                    }}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[11px] font-bold"
                  >
                    <TeamAvatar teamId={slot} teamName={team.name} size="xs" />
                    <span>{team.name}</span>
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2 font-mono tabular-nums">
              {[
                { label: 'Ngày', val: pad(parts.days) },
                { label: 'Giờ', val: pad(parts.hours) },
                { label: 'Phút', val: pad(parts.minutes) },
                { label: 'Giây', val: pad(parts.seconds) },
              ].map((unit) => (
                <div
                  key={unit.label}
                  className="min-w-[54px] sm:min-w-[60px] px-2 py-2 rounded-xl bg-surface-sub border border-line text-center"
                >
                  <div className="text-lg sm:text-xl font-bold text-ink-gold leading-none">
                    {unit.val}
                  </div>
                  <div className="text-[10px] text-ink-muted mt-1">{unit.label}</div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenBattleTab}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-brand-amber hover:opacity-90 text-white dark:text-[#0F1115] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-opacity"
            >
              <span>Xem đội hình</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      </section>
    );
  }
);
