import React, { useEffect, useState } from 'react';
import { BookOpen, Clock, EyeOff, Gift, Scale, ShieldCheck, Swords, Users } from 'lucide-react';
import { Language } from '../../types/wacom';

interface BattleRulesSectionProps {
  language: Language;
}

export const BattleRulesSection: React.FC<BattleRulesSectionProps> = React.memo(({ language }) => {
  const [ruleLang, setRuleLang] = useState<'VN' | 'EN'>(language === 'EN' ? 'EN' : 'VN');

  useEffect(() => {
    setRuleLang(language === 'EN' ? 'EN' : 'VN');
  }, [language]);

  const isEn = ruleLang === 'EN';

  return (
    <section className="bg-surface-card border border-line rounded-2xl p-4 sm:p-6 space-y-5">
      {/* Header + VN/EN Quick Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-brand-cyan">
            <BookOpen className="w-3.5 h-3.5" />
            <span>
              {isEn
                ? 'OFFICIAL RULEBOOK · MAIN EVENT (28/12/2026 – 20/01/2027)'
                : 'THỂ LỆ CHÍNH THỨC · MAIN EVENT (28/12/2026 – 20/01/2027)'}
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-bold text-ink">
            {isEn
              ? 'The Walking Wacom — Main Event Competition Rules'
              : 'Thể Lệ Thi Đấu Chính Thức — The Walking Wacom Main Event'}
          </h3>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-surface-sub border border-line self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setRuleLang('VN')}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-mono font-bold cursor-pointer transition-colors ${
              !isEn
                ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            🇻🇳 Tiếng Việt
          </button>
          <button
            type="button"
            onClick={() => setRuleLang('EN')}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-mono font-bold cursor-pointer transition-colors ${
              isEn
                ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            🇬🇧 English
          </button>
        </div>
      </div>

      {/* Rules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
        {/* 1. Structure & Roster */}
        <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Users className="w-4 h-4 text-brand-cyan shrink-0" />
            <span>
              {isEn ? '1. Tournament Format & 21-Player Roster' : '1. Quy Mô & Thời Gian Thi Đấu'}
            </span>
          </div>
          <ul className="space-y-1.5 text-ink-muted list-disc pl-4">
            {isEn ? (
              <>
                <li>
                  <strong className="text-ink">Duration:</strong> 24 consecutive days from{' '}
                  <span className="font-mono text-ink">28/12/2026</span> to{' '}
                  <span className="font-mono text-ink">20/01/2027</span> (GMT+7).
                </li>
                <li>
                  <strong className="text-ink">Format:</strong> 21 players divided into{' '}
                  <strong className="text-ink">3 balanced teams × 7 members</strong> (drawn live on
                  the morning of 28/12/2026).
                </li>
                <li>
                  <strong className="text-ink">Personal Progress:</strong> All raw steps continue to
                  sync directly to your personal Progress chart with zero data loss.
                </li>
              </>
            ) : (
              <>
                <li>
                  <strong className="text-ink">Thời gian:</strong> 24 ngày liên tục từ{' '}
                  <span className="font-mono text-ink">28/12/2026</span> đến{' '}
                  <span className="font-mono text-ink">20/01/2027</span> (múi giờ GMT+7).
                </li>
                <li>
                  <strong className="text-ink">Quy mô:</strong> 21 thành viên chia làm{' '}
                  <strong className="text-ink">3 đội × 7 người</strong> theo kết quả bốc thăm trực
                  tiếp sáng 28/12/2026.
                </li>
                <li>
                  <strong className="text-ink">Bảo toàn dữ liệu:</strong> Bước chân gốc (rawSteps)
                  vượt trần vẫn được lưu trọn vẹn trên Tab Tiến Độ cá nhân.
                </li>
              </>
            )}
          </ul>
        </div>

        {/* 2. Post-Multiplier 15,000 Cap */}
        <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Scale className="w-4 h-4 text-brand-green shrink-0" />
            <span>
              {isEn ? '2. Daily Cap (Post-Multiplier 15,000)' : '2. Hệ Số Ưu Tiên & Trần 15.000 Bước'}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-surface-card border border-line font-mono text-[11px] text-ink-gold">
            effectiveSteps = min(round(rawSteps × multiplier), 15,000)
          </div>
          <ul className="space-y-1.5 text-ink-muted list-disc pl-4">
            {isEn ? (
              <>
                <li>
                  <strong className="text-ink">Multipliers:</strong> Male{' '}
                  <span className="font-mono text-ink">×1.0</span> · Single Female (Mia){' '}
                  <span className="font-mono text-brand-amber">×1.3</span> · Married Female (Tracy,
                  Lucy, Wendy, Hannah) <span className="font-mono text-brand-magenta">×1.6</span>.
                </li>
                <li>
                  <strong className="text-ink">Fair Post-Multiplier Cap:</strong> Every player
                  contributes a strict maximum of{' '}
                  <strong className="text-ink">15,000 effective steps/day</strong> toward team
                  battles and individual awards.
                </li>
                <li>
                  <strong className="text-ink">Tie-Breaker (Uncapped Raw Steps):</strong> Whenever
                  ≥2 players tie on capped effective steps (e.g., hitting the 15,000/day cap), the
                  single tie-breaker is higher uncapped{' '}
                  <span className="font-mono text-ink">rawSteps</span> — applied to both the 5
                  Individual Awards and daily Rank 1→7 Bottom-Up seeding.
                </li>
              </>
            ) : (
              <>
                <li>
                  <strong className="text-ink">Hệ số nhân:</strong> Nam{' '}
                  <span className="font-mono text-ink">×1.0</span> · Nữ độc thân (Mia){' '}
                  <span className="font-mono text-brand-amber">×1.3</span> · Nữ đã kết hôn (Tracy,
                  Lucy, Wendy, Hannah) <span className="font-mono text-brand-magenta">×1.6</span>.
                </li>
                <li>
                  <strong className="text-ink">Trần sau nhân hệ số:</strong> Mọi thành viên (cả Nam
                  và Nữ) đóng góp tối đa đúng{' '}
                  <strong className="text-ink">15.000 bước quy đổi/ngày</strong> cho cả bảng đội lẫn
                  xét 5 giải thưởng cá nhân.
                </li>
                <li>
                  <strong className="text-ink">Phân xử đồng hạng (Tie-Breaker):</strong> Khi có từ 2
                  người bằng điểm quy đổi (đặc biệt khi cùng chạm trần 15.000/ngày), chỉ số phụ duy
                  nhất là <strong className="text-ink">Tổng bước thô không trần</strong> (
                  <span className="font-mono text-ink">rawSteps</span>) — ai bước thực tế cao hơn sẽ
                  xếp trên (áp dụng cho cả 5 Giải cá nhân &amp; xếp Hạng 1→7 chọn nhóm Bottom-Up).
                </li>
              </>
            )}
          </ul>
        </div>

        {/* 3. Main 7v7v7 + Bottom-Up 4v4v4 Scoring */}
        <div className="p-4 rounded-xl bg-surface-sub border border-brand-amber/35 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Swords className="w-4 h-4 text-brand-amber shrink-0" />
            <span>
              {isEn
                ? '3. Dual Scoring: Main 7v7v7 + Bottom-Up 4v4v4'
                : '3. Cơ Chế Tính Điểm Kép: Chính (7v7v7) + Bottom-Up (4v4v4)'}
            </span>
          </div>
          <ul className="space-y-1.5 text-ink-muted list-disc pl-4">
            {isEn ? (
              <>
                <li>
                  <strong className="text-ink">Main Match (7 vs 7 vs 7):</strong> Total effective
                  steps of all 7 members. Rank 1 = <strong className="text-ink-gold">20 pts</strong>,
                  Rank 2 = <strong className="text-ink">15 pts</strong>, Rank 3 ={' '}
                  <strong className="text-ink">10 pts</strong> (0 steps = 0 pts).
                </li>
                <li>
                  <strong className="text-ink">Bottom-Up Side Match (4 vs 4 vs 4):</strong> Skipped on
                  Opening Day (<span className="font-mono">28/12</span>). Starting{' '}
                  <span className="font-mono">29/12</span>, each team’s{' '}
                  <strong className="text-ink">Rank 4–7 players from Day D−1</strong> compete on Day
                  D for bonus points: Rank 1 = <strong className="text-brand-green">+6 pts</strong>,
                  Rank 2 = <strong className="text-ink">+4 pts</strong>, Rank 3 ={' '}
                  <strong className="text-ink">+2 pts</strong>.
                </li>
                <li>
                  <strong className="text-ink">Daily Total:</strong> Max double win ={' '}
                  <span className="font-mono font-bold text-ink-gold">26 pts</span>; min active ={' '}
                  <span className="font-mono">12 pts</span>.
                </li>
                <li>
                  <strong className="text-ink">Team Tie-Breaker (Main &amp; Bottom-Up):</strong> If
                  2 teams tie on total effective steps (<span className="font-mono text-ink">effectiveSteps</span>)
                  at the 09:00 AM cutoff, the team with higher total uncapped raw steps (
                  <span className="font-mono text-ink">Σ rawSteps</span>) ranks higher.
                </li>
              </>
            ) : (
              <>
                <li>
                  <strong className="text-ink">Trận Đấu Chính (7 vs 7 vs 7):</strong> Tổng bước quy
                  đổi cả 7 thành viên. Hạng 1 = <strong className="text-ink-gold">20đ</strong> · Hạng
                  2 = <strong className="text-ink">15đ</strong> · Hạng 3 ={' '}
                  <strong className="text-ink">10đ</strong> (0 bước = 0 điểm).
                </li>
                <li>
                  <strong className="text-ink">Trận Đấu Phụ Bottom-Up (4 vs 4 vs 4):</strong> Không
                  áp dụng ngày mở màn <span className="font-mono">28/12</span>. Từ{' '}
                  <span className="font-mono">29/12</span>, 4 thành viên xếp{' '}
                  <strong className="text-ink">Hạng 4 → 7 ngày D−1</strong> của mỗi đội thi đấu tính
                  điểm thưởng ngày D: Hạng 1 = <strong className="text-brand-green">+6đ</strong> ·
                  Hạng 2 = <strong className="text-ink">+4đ</strong> · Hạng 3 ={' '}
                  <strong className="text-ink">+2đ</strong>.
                </li>
                <li>
                  <strong className="text-ink">Tổng điểm ngày:</strong> Thắng kép tối đa{' '}
                  <span className="font-mono font-bold text-ink-gold">26đ</span>; thua kép tối thiểu{' '}
                  <span className="font-mono">12đ</span> (khi đã có bước chân).
                </li>
                <li>
                  <strong className="text-ink">Phân xử đồng hạng đội:</strong> Nếu 2 đội bằng nhau về
                  tổng bước quy đổi (<span className="font-mono text-ink">effectiveSteps</span>) khi
                  chốt sổ 09:00 AM, đội có tổng bước thô thực tế (
                  <span className="font-mono text-ink">Σ rawSteps</span>) cao hơn sẽ xếp trên.
                </li>
              </>
            )}
          </ul>
        </div>

        {/* 4. 09:00 AM Cutoff & Auto-Publish */}
        <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Clock className="w-4 h-4 text-brand-magenta shrink-0" />
            <span>
              {isEn
                ? '4. 09:00 AM Cutoff & Bottom-Up Lineup Reveal'
                : '4. Hạn Nộp Bù 09:00 AM & Công Bố Đội Hình Bottom-Up'}
            </span>
          </div>
          <ul className="space-y-1.5 text-ink-muted list-disc pl-4">
            {isEn ? (
              <>
                <li>
                  <strong className="text-ink">Before 09:00 AM (GMT+7):</strong> Yesterday’s backfill
                  uploads are flagged valid (<span className="font-mono">isValidForTeamScore: true</span>)
                  and count fully toward yesterday’s Main &amp; Bottom-Up team scores.
                </li>
                <li>
                  <strong className="text-ink">At / After 09:00 AM:</strong> Yesterday’s scores lock
                  permanently. Late backfills still save to personal Progress logs, but are excluded
                  from Team Battle scoring (<span className="font-mono">isValidForTeamScore: false</span>).
                </li>
                <li>
                  <strong className="text-ink">09:00 AM Season Lock &amp; Reveal:</strong> Today’s
                  points update in real time for daily racing, while official{' '}
                  <strong className="text-ink">Season Total Points</strong> lock strictly once per
                  day after 09:00 AM (never mixing provisional today points). The 4 Bottom-Up
                  representatives also reveal at 09:00 AM.
                </li>
              </>
            ) : (
              <>
                <li>
                  <strong className="text-ink">Trước 09:00 AM (GMT+7):</strong> Ảnh nộp bù cho ngày
                  hôm qua được gắn cờ hợp lệ (<span className="font-mono">isValidForTeamScore: true</span>),
                  tính đầy đủ cho cả Trận Chính &amp; Trận Phụ ngày hôm qua.
                </li>
                <li>
                  <strong className="text-ink">Từ 09:00 AM trở đi:</strong> Chốt sổ điểm đội ngày hôm
                  qua. Ảnh nộp bù sau 09:00 vẫn lưu vào Tab Tiến Độ cá nhân nhưng{' '}
                  <strong className="text-ink">không cộng điểm đội</strong> (
                  <span className="font-mono">isValidForTeamScore: false</span>).
                </li>
                <li>
                  <strong className="text-ink">Chốt điểm mùa &amp; Công bố 09:00 AM:</strong> Điểm
                  ngày hôm nay vẫn cập nhật <strong className="text-ink">Real-Time</strong> (tạm
                  tính), còn <strong className="text-ink">Điểm tổng cả mùa</strong> chỉ chốt duy
                  nhất 1 lần/ngày sau 09:00 AM (tuyệt đối không cộng dồn điểm tạm tính chưa chốt
                  sổ), đồng thời công bố 4 đại diện Bottom-Up mỗi sáng.
                </li>
              </>
            )}
          </ul>
        </div>

        {/* 5. Fog of War & 8 Unlock Dates */}
        <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <EyeOff className="w-4 h-4 text-brand-amber shrink-0" />
            <span>
              {isEn ? '5. Tactical Fog of War & 8 Unlock Days' : '5. Luật Sương Mù Chiến Thuật & 8 Ngày Sương Tan'}
            </span>
          </div>
          <ul className="space-y-1.5 text-ink-muted list-disc pl-4">
            {isEn ? (
              <>
                <li>
                  <strong className="text-ink">Always Public:</strong> Daily Main points (20/15/10),
                  Bottom-Up bonus (+6/+4/+2), cumulative points, team rosters, and the 4 Bottom-Up
                  reps (after 09:00 AM).
                </li>
                <li>
                  <strong className="text-ink">Masked on Fog Days:</strong> Rival teams’ step counts
                  and % contributions are strictly sanitized (<span className="font-mono">🔒 Hidden</span>)
                  for all non-Admin players.
                </li>
                <li>
                  <strong className="text-ink">8 Unlock Days (Days 3, 6, 9, 12, 15, 18, 21, 24):</strong>{' '}
                  <span className="font-mono text-ink">
                    30/12 · 02/01 · 05/01 · 08/01 · 11/01 · 14/01 · 17/01 · 20/01
                  </span>
                </li>
              </>
            ) : (
              <>
                <li>
                  <strong className="text-ink">Luôn công khai hàng ngày:</strong> Điểm Trận Chính
                  (20/15/10), Điểm Thưởng Bottom-Up (+6/+4/+2), Tổng điểm tích lũy, tên thành viên các
                  đội và danh sách 4 đại diện Bottom-Up sau 09:00 AM.
                </li>
                <li>
                  <strong className="text-ink">Bảo mật tuyệt đối ngày Sương mù:</strong> Dữ liệu bước
                  chân đội đối thủ được ẩn hoàn toàn (<span className="font-mono">🔒 Đang ẩn thành tích</span>).
                </li>
                <li>
                  <strong className="text-ink">8 Ngày Sương Tan (Ngày 3, 6, 9, 12, 15, 18, 21, 24):</strong>{' '}
                  <span className="font-mono text-ink">
                    30/12 · 02/01 · 05/01 · 08/01 · 11/01 · 14/01 · 17/01 · 20/01
                  </span>
                </li>
              </>
            )}
          </ul>
        </div>

        {/* 6. 5 Individual Awards & Champion Team */}
        <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Gift className="w-4 h-4 text-brand-magenta shrink-0" />
            <span>
              {isEn ? '6. Official Awards & Anti-Cheat Policy' : '6. 5 Giải Cá Nhân & Quy Tắc Công Bằng'}
            </span>
          </div>
          <ul className="space-y-1.5 text-ink-muted list-disc pl-4">
            {isEn ? (
              <>
                <li>
                  <strong className="text-ink">Team Champion (Wacom Chân Dẻo):</strong> Highest
                  09:00 AM locked cumulative season points (Main + Bottom-Up); tie-breaker is total
                  team effective steps.
                </li>
                <li>
                  <strong className="text-ink">5 Non-Overlapping Individual Prizes:</strong> Grand
                  Prize (<strong className="text-ink">Golden Boot</strong> — top walker inside the
                  Champion Team), 1st–2nd–3rd (<strong className="text-ink">Gold–Silver–Bronze Backbone</strong>{' '}
                  — Top 3 walkers across the entire league excluding Golden Boot), and 4th (Best
                  Female Runner excluding the 4 winners above). Ranked by 15,000/day capped
                  effective steps; sole tie-breaker is uncapped{' '}
                  <span className="font-mono">rawSteps</span>.
                </li>
                <li>
                  <strong className="text-ink">AI Vision Verification:</strong> Valid proof photos
                  verified by Gemini AI Vision ensure fair play across all 21 Wacom walkers.
                </li>
              </>
            ) : (
              <>
                <li>
                  <strong className="text-ink">Vô Địch Đồng Đội (Wacom chân dẻo):</strong> Đội đứng
                  Hạng 1 Bảng Tổng Sắp Mùa Giải theo điểm đã chốt sổ 09:00 AM (nếu bằng điểm xét
                  tổng bước quy đổi cả mùa của đội).
                </li>
                <li>
                  <strong className="text-ink">5 Giải Cá Nhân (không trùng lặp):</strong> Giải Đặc
                  Biệt (<strong className="text-ink">Chiếc Giày Vàng Wacom</strong> — Người bước
                  nhiều nhất thuộc Đội Vô Địch), Giải 1–2–3 (
                  <strong className="text-ink">Sống Lưng Vàng–Bạc–Đồng</strong> — Top 3 cá nhân xuất
                  sắc nhất toàn giải trừ người đạt Chiếc Giày Vàng) và Giải 4 (Nữ Runner Xuất Sắc
                  nhất ngoài 4 giải trên). Nếu đồng điểm xét chỉ số phụ duy nhất:{' '}
                  <strong className="text-ink">Tổng bước thô không trần</strong>.
                </li>
                <li>
                  <strong className="text-ink">Xác thực AI Vision:</strong> Ảnh minh chứng đồng hồ /
                  app sức khỏe hợp lệ đảm bảo minh bạch tuyệt đối cho cả 21 thành viên.
                </li>
              </>
            )}
          </ul>
        </div>
      </div>

      {/* Footer fair-play note */}
      <div className="pt-2 border-t border-line flex items-center gap-2 text-[11px] text-ink-muted">
        <ShieldCheck className="w-4 h-4 text-brand-green shrink-0" />
        <span>
          {isEn
            ? 'Final day (20/01/2027) locks strictly at 23:59 GMT+7. Official season awards broadcast at 06:00 AM on 21/01/2027.'
            : 'Ngày chung kết 20/01/2027 chốt sổ dứt điểm lúc 23:59 (GMT+7). Bản tin tổng kết trao giải phát sóng công khai lúc 06:00 AM sáng 21/01/2027.'}
        </span>
      </div>
    </section>
  );
});
