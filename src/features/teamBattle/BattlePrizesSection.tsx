import React, { useEffect, useState } from 'react';
import { Award, Crown, Gift, Lock, Scale, Trophy, X, ZoomIn } from 'lucide-react';
import { TeamAvatar } from '../../components/TeamAvatar';
import { UserAvatar } from '../../components/UserAvatar';
import { Language, Member } from '../../types/wacom';
import { DEFAULT_PRIZE_POSTER_URL } from './rules';
import { BattleAwardWinner, BattleSeasonSummary, TeamBattleStage } from './types';

interface BattlePrizesSectionProps {
  stage: TeamBattleStage;
  seasonSummary: BattleSeasonSummary;
  posterUrl?: string;
  members: Member[];
  fogActive: boolean;
  canSeeThroughFog: boolean;
  unlockDaysList: number[];
  language: Language;
}

interface PrizeTierMeta {
  key: BattleAwardWinner['awardKey'];
  badgeVi: string;
  badgeEn: string;
  titleVi: string;
  titleEn: string;
  criteriaVi: string;
  criteriaEn: string;
  giftVi: string;
  giftEn: string;
  emoji: string;
  accentClass: string;
  ringColor: string;
}

const MAIN_PRIZE_TIERS: ReadonlyArray<PrizeTierMeta> = [
  {
    key: 'golden_boot',
    badgeVi: 'GIẢI ĐẶC BIỆT',
    badgeEn: 'GRAND PRIZE',
    titleVi: 'Chiếc Giày Vàng Wacom',
    titleEn: 'Wacom Golden Boot',
    criteriaVi: 'Người bước nhiều nhất thuộc Đội Vô Địch (Wacom chân dẻo)',
    criteriaEn: 'Top walker inside the Champion Team (Wacom Chân Dẻo)',
    giftVi: 'Nồi lẩu nướng hấp 2 tầng Tapuho TMP99 + Set yến chưng cao cấp Happy Day',
    giftEn: 'Tapuho TMP99 2-Tier Hotpot/Grill/Steamer + Happy Day Premium Bird’s Nest Gift Set',
    emoji: '👟',
    accentClass: 'bg-brand-amber/12 border-brand-amber/50',
    ringColor: '#F9D00E',
  },
  {
    key: 'backbone_gold',
    badgeVi: 'GIẢI 1',
    badgeEn: '1ST PRIZE',
    titleVi: 'Sống Lưng Vàng Wacom',
    titleEn: 'Wacom Gold Backbone',
    criteriaVi: 'Top 3 cá nhân xuất sắc nhất toàn giải (trừ người đạt Chiếc Giày Vàng)',
    criteriaEn: 'Top 3 individual walkers across the league (excluding Golden Boot winner)',
    giftVi: 'Nồi inox cao cấp Tapuho EP1601 + Hộp quà bánh kẹo Tết cao cấp',
    giftEn: 'Tapuho EP1601 High-Class Stainless Pot + Premium Tet Confectionery Gift Box',
    emoji: '🥇',
    accentClass: 'bg-brand-cyan/10 border-brand-cyan/40',
    ringColor: '#00ADE3',
  },
  {
    key: 'backbone_silver',
    badgeVi: 'GIẢI 2',
    badgeEn: '2ND PRIZE',
    titleVi: 'Sống Lưng Bạc Wacom',
    titleEn: 'Wacom Silver Backbone',
    criteriaVi: 'Top 3 cá nhân xuất sắc nhất toàn giải (trừ người đạt Chiếc Giày Vàng)',
    criteriaEn: 'Top 3 individual walkers across the league (excluding Golden Boot winner)',
    giftVi: 'Set yến chưng cao cấp Happy Day + Nồi lẩu LocknLock',
    giftEn: 'Happy Day Premium Bird’s Nest Gift Set + LocknLock Hotpot',
    emoji: '🥈',
    accentClass: 'bg-surface-sub border-line-strong',
    ringColor: '#94A3B8',
  },
  {
    key: 'backbone_bronze',
    badgeVi: 'GIẢI 3',
    badgeEn: '3RD PRIZE',
    titleVi: 'Sống Lưng Đồng Wacom',
    titleEn: 'Wacom Bronze Backbone',
    criteriaVi: 'Top 3 cá nhân xuất sắc nhất toàn giải (trừ người đạt Chiếc Giày Vàng)',
    criteriaEn: 'Top 3 individual walkers across the league (excluding Golden Boot winner)',
    giftVi: 'Set gia vị nhà bếp (hạt nêm Knorr, tương ớt, dầu ăn/nước mắm, bột chiên...) + Chảo nấu ăn',
    giftEn: 'Kitchen Seasoning Set (Knorr, chili sauce, cooking oil/fish sauce...) + Frying Pan',
    emoji: '🥉',
    accentClass: 'bg-surface-sub border-line',
    ringColor: '#D97706',
  },
  {
    key: 'female_best_runner',
    badgeVi: 'GIẢI 4',
    badgeEn: '4TH PRIZE',
    titleVi: 'Nữ Runner Xuất Sắc Wacom',
    titleEn: 'Wacom Best Female Runner',
    criteriaVi: 'Nữ VĐV có tổng bước quy đổi cao nhất ngoài 4 giải trên (không trùng lặp giải)',
    criteriaEn: 'Top female runner by cumulative effective steps excluding the 4 winners above',
    giftVi: 'Bộ đồ gia dụng thiết yếu (Nước giặt Surf 2.9kg, nước rửa chén Sutiki, nước mắm Nam Ngư, gia vị...)',
    giftEn: 'Home Essentials Pack (Surf 2.9kg detergent, Sutiki dishwashing liquid, Nam Ngu fish sauce & seasonings)',
    emoji: '🌸',
    accentClass: 'bg-brand-magenta/10 border-brand-magenta/40',
    ringColor: '#E10E75',
  },
];

export const BattlePrizesSection: React.FC<BattlePrizesSectionProps> = React.memo(
  ({
    stage,
    seasonSummary,
    posterUrl,
    members,
    fogActive,
    canSeeThroughFog,
    unlockDaysList,
    language,
  }) => {
    const [lightboxOpen, setLightboxOpen] = useState(false);
    const isEn = language === 'EN';
    const resolvedPoster = posterUrl?.trim() || DEFAULT_PRIZE_POSTER_URL;
    const memberById = new Map(members.map((m) => [m.id, m]));

    useEffect(() => {
      if (!lightboxOpen) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setLightboxOpen(false);
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [lightboxOpen]);

    const winnerByKey: Partial<Record<BattleAwardWinner['awardKey'], BattleAwardWinner | null>> = {
      golden_boot: seasonSummary.goldenBoot,
      backbone_gold: seasonSummary.backboneAwards[0] ?? null,
      backbone_silver: seasonSummary.backboneAwards[1] ?? null,
      backbone_bronze: seasonSummary.backboneAwards[2] ?? null,
      female_best_runner: seasonSummary.femaleBestRunner,
    };

    const championTeam = seasonSummary.standings.find(
      (t) => t.rank === 1 && (t.cumulativeRankPoints > 0 || t.cumulativeEffectiveSteps > 0)
    );
    const hideWinnersForFog = fogActive && !canSeeThroughFog;

    return (
      <section className="bg-surface-card border border-brand-amber/40 rounded-2xl p-4 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-line">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-brand-amber">
              <Gift className="w-3.5 h-3.5" />
              <span>
                {isEn
                  ? 'OFFICIAL MAIN EVENT PRIZE POOL (28/12/2026 – 20/01/2027)'
                  : 'CƠ CẤU GIẢI THƯỞNG & VINH DANH CHÍNH THỨC (28/12 – 20/01)'}
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-ink flex items-center gap-2">
              <Award className="w-5 h-5 text-brand-amber shrink-0" />
              <span>
                {isEn
                  ? '5 Individual Prizes & Champion Team Honors'
                  : 'Hệ Thống 5 Giải Cá Nhân & Cúp Vô Địch Đồng Đội'}
              </span>
            </h3>
          </div>
          <div className="text-left sm:text-right space-y-0.5 shrink-0">
            <div className="text-xs font-mono text-ink-muted">
              {isEn
                ? 'Primary: Cumulative capped steps (max 15,000/day)'
                : 'Xét chính: Tổng bước quy đổi tích lũy (trần 15.000/ngày)'}
            </div>
            <div className="text-[11px] font-mono text-brand-cyan inline-flex items-center gap-1">
              <Scale className="w-3 h-3 shrink-0" />
              <span>
                {isEn
                  ? 'Tie-breaker: Higher uncapped raw steps'
                  : 'Đồng hạng: Xét chỉ số phụ Tổng bước thô không trần'}
              </span>
            </div>
          </div>
        </div>

        {/* Poster + Champion Team Hero Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Official Prize Poster with Tap-to-Zoom Lightbox */}
          <div className="lg:col-span-5 space-y-2.5">
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="group relative w-full rounded-2xl overflow-hidden border-2 border-brand-amber/45 bg-surface-sub block cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-amber shadow-sm"
              aria-label={isEn ? 'Zoom official prize poster' : 'Phóng to Poster giải thưởng'}
            >
              <img
                src={resolvedPoster}
                alt={
                  isEn
                    ? 'The Walking Wacom Official Prize Poster'
                    : 'Poster Giải Thưởng Chính Thức The Walking Wacom'
                }
                className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                loading="lazy"
                decoding="async"
              />
              <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/75 text-white text-xs font-semibold backdrop-blur-sm">
                <ZoomIn className="w-3.5 h-3.5 text-brand-amber" />
                <span>{isEn ? 'Tap to zoom' : 'Chạm phóng to'}</span>
              </span>
            </button>

            {/* Champion Team Card (Wacom chân dẻo) */}
            <div className="p-4 rounded-xl bg-brand-cyan/10 border border-brand-cyan/35 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-brand-cyan inline-flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>
                    {isEn ? 'Champion Team · Wacom Chân Dẻo' : '🏆 Vô Địch Đồng Đội · Wacom chân dẻo'}
                  </span>
                </span>
                <span className="text-[11px] font-mono text-ink-muted">
                  {seasonSummary.lockedDateKey
                    ? isEn
                      ? `🔒 Locked ${seasonSummary.lockedDateKey.slice(8, 10)}/${seasonSummary.lockedDateKey.slice(5, 7)} (09:00 AM)`
                      : `🔒 Chốt ${seasonSummary.lockedDateKey.slice(8, 10)}/${seasonSummary.lockedDateKey.slice(5, 7)} (09:00 AM)`
                    : isEn
                    ? '🔒 Locks at 09:00 AM'
                    : '🔒 Chốt sổ 09:00 AM'}
                </span>
              </div>
              {championTeam ? (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamAvatar
                      teamId={championTeam.teamId}
                      teamName={championTeam.teamName}
                      size="md"
                      showRing
                    />
                    <div className="min-w-0">
                      <div
                        style={{ color: championTeam.teamColor }}
                        className="text-sm font-bold truncate"
                      >
                        {championTeam.teamName}
                      </div>
                      {championTeam.teamSlogan && (
                        <div className="text-[11px] text-ink-muted italic truncate">
                          “{championTeam.teamSlogan}”
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-base font-bold text-ink-gold">
                      {championTeam.cumulativeRankPoints}đ
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {hideWinnersForFog
                        ? isEn
                          ? '🔒 Steps hidden'
                          : '🔒 Ẩn bước QĐ'
                        : `${championTeam.cumulativeEffectiveSteps.toLocaleString('en-US')} ${
                            isEn ? 'steps' : 'bước'
                          }`}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-ink-muted">
                  {isEn ? 'Waiting for opening day scores...' : 'Đang chờ các đội khởi động bước chân đầu tiên...'}
                </div>
              )}
            </div>
          </div>

          {/* 5 Official Individual Award Cards */}
          <div className="lg:col-span-7 space-y-3">
            {hideWinnersForFog && (
              <div className="p-3 rounded-xl bg-brand-amber/10 border border-brand-amber/35 text-xs text-ink-gold flex items-start gap-2">
                <Lock className="w-4 h-4 text-brand-amber shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  {isEn ? (
                    <>
                      <strong>Fog of War Active:</strong> Individual leaders &amp; step totals unlock
                      publicly on Unlock Days ({unlockDaysList.join(', ')}) and finalize at 06:00 AM
                      after the tournament ends.
                    </>
                  ) : (
                    <>
                      <strong>Đang bật Sương Mù Chiến Thuật:</strong> Danh sách ứng viên &amp; bước
                      tích lũy của 5 giải cá nhân sẽ hé lộ công khai vào các Ngày sương tan (Ngày{' '}
                      {unlockDaysList.join(', ')}) và chốt giải lúc 06:00 AM sau ngày kết thúc.
                    </>
                  )}
                </span>
              </div>
            )}

            {MAIN_PRIZE_TIERS.filter((tier) =>
              stage === 'demo' ? tier.key !== 'female_best_runner' : true
            ).map((tier) => {
              const winner = winnerByKey[tier.key] ?? null;
              const liveMember = winner ? memberById.get(winner.memberId) : undefined;
              return (
                <div
                  key={tier.key}
                  className={`p-3.5 sm:p-4 rounded-xl border ${tier.accentClass} space-y-2`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base leading-none">{tier.emoji}</span>
                        <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-surface-card border border-line text-ink">
                          {isEn ? tier.badgeEn : tier.badgeVi}
                        </span>
                        <h4 className="text-sm sm:text-base font-bold text-ink">
                          {isEn ? tier.titleEn : tier.titleVi}
                        </h4>
                      </div>
                      <p className="text-[11px] text-ink-muted">
                        {isEn ? tier.criteriaEn : tier.criteriaVi}
                      </p>
                    </div>

                    {/* Current Leader Pill (Fog-safe) */}
                    {hideWinnersForFog ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-card border border-line text-[11px] font-mono text-ink-muted shrink-0">
                        <Lock className="w-3 h-3 text-brand-amber" />
                        <span>{isEn ? 'Hidden (Fog)' : 'Ẩn (Sương mù)'}</span>
                      </span>
                    ) : winner ? (
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-surface-card border border-line shrink-0">
                        <UserAvatar
                          user={
                            liveMember ?? {
                              id: winner.memberId,
                              name: winner.name,
                              avatarUrl: winner.avatarUrl,
                              teamColor: winner.teamColor,
                            }
                          }
                          size="xs"
                          showRing
                          ringColor={tier.ringColor}
                        />
                        <div className="text-left leading-tight">
                          <div className="text-xs font-bold text-ink flex items-center gap-1">
                            {tier.key === 'golden_boot' && (
                              <Crown className="w-3 h-3 text-brand-amber shrink-0" />
                            )}
                            <span>{winner.name}</span>
                          </div>
                          <div className="text-[10px] font-mono text-ink-gold">
                            {winner.totalEffectiveSteps.toLocaleString('en-US')}{' '}
                            {isEn ? 'eff.' : 'bước QĐ'} · {winner.teamName}
                          </div>
                          {winner.totalRawSteps !== winner.totalEffectiveSteps && (
                            <div className="text-[10px] font-mono text-ink-muted">
                              {isEn ? 'Raw:' : 'Thô:'} {winner.totalRawSteps.toLocaleString('en-US')}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[11px] font-mono text-ink-faint shrink-0">
                        {isEn ? 'Awaiting data' : 'Chờ dữ liệu'}
                      </span>
                    )}
                  </div>

                  {/* Transparent Tie-Breaker Breakdown when >=2 players tie on totalEffectiveSteps */}
                  {!hideWinnersForFog && winner?.tieBreakerApplied && (
                    <div className="px-3 py-2 rounded-lg bg-brand-cyan/10 border border-brand-cyan/35 text-[11px] space-y-1">
                      <div className="font-bold text-brand-cyan flex items-center gap-1.5 flex-wrap">
                        <Scale className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isEn
                            ? '(Tie-breaker applied: Uncapped raw steps)'
                            : '(Xét chỉ số phụ: Tổng bước thô không trần)'}
                        </span>
                      </div>
                      <div className="text-ink-muted font-mono leading-relaxed">
                        <span className="text-ink font-semibold">
                          {winner.name}: {winner.totalRawSteps.toLocaleString('en-US')}{' '}
                          {isEn ? 'raw' : 'bước thô'}
                        </span>
                        {winner.tiedPeers && winner.tiedPeers.length > 0 && (
                          <>
                            {' '}
                            vs{' '}
                            {winner.tiedPeers
                              .map(
                                (p) =>
                                  `${p.name} (${p.totalRawSteps.toLocaleString('en-US')} ${
                                    isEn ? 'raw' : 'bước thô'
                                  })`
                              )
                              .join(' · ')}
                          </>
                        )}{' '}
                        — {isEn ? 'tied at' : 'cùng'}{' '}
                        {winner.totalEffectiveSteps.toLocaleString('en-US')}{' '}
                        {isEn ? 'eff. steps' : 'bước QĐ'}.
                      </div>
                    </div>
                  )}

                  {/* Official Gift Description */}
                  <div className="flex items-start gap-2 pt-1.5 border-t border-line/60 text-xs text-ink-body">
                    <Gift className="w-3.5 h-3.5 text-brand-amber shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      <strong className="text-ink">{isEn ? 'Prize:' : 'Phần thưởng:'}</strong>{' '}
                      {isEn ? tier.giftEn : tier.giftVi}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Honor Board Rule Footnote */}
            <div className="px-3.5 py-2.5 rounded-xl bg-surface-sub border border-line text-[11px] text-ink-muted flex items-start gap-2 leading-relaxed">
              <Scale className="w-3.5 h-3.5 text-brand-cyan shrink-0 mt-0.5" />
              <span>
                {isEn
                  ? 'Ranked by daily 15,000-capped effective steps and the Champion Team locked at 09:00 AM. Sole tie-breaker: Uncapped total raw steps.'
                  : 'Xét theo điểm có chặn trần 15.000/ngày và Đội Vô Địch chốt sổ lúc 09:00 AM. Nếu đồng điểm xét chỉ số phụ duy nhất: Tổng bước thô không trần.'}
              </span>
            </div>
          </div>
        </div>

        {/* Fullscreen Poster Lightbox Modal */}
        {lightboxOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Official Prize Poster' : 'Poster Giải Thưởng Chính Thức'}
            onClick={() => setLightboxOpen(false)}
            className="fixed inset-0 z-50 bg-black/88 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-3xl w-full max-h-[90vh] flex flex-col items-center"
            >
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="absolute -top-3 -right-2 z-10 min-h-[40px] min-w-[40px] rounded-full bg-surface-card border border-line text-ink hover:bg-surface-hover flex items-center justify-center shadow-lg cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={resolvedPoster}
                alt="The Walking Wacom Official Prize Poster"
                loading="lazy"
                decoding="async"
                className="max-h-[85vh] w-auto max-w-full rounded-2xl object-contain border border-white/15 shadow-2xl"
              />
            </div>
          </div>
        )}
      </section>
    );
  }
);
