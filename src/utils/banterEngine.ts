import { BanterScenario, Language, Member } from '../types/wacom';

export interface BanterEvaluationInput {
  actor: Member;
  allMembers: Member[];
  todayDateKey: string;
  currentHour: number;
  previousRankByMemberId: Map<string, number>;
  nextRankByMemberId: Map<string, number>;
  nextPercentByMemberId: Map<string, number>;
  previousTop1Id?: string;
  actorPreviouslyPassed: boolean;
  actorNowPassed: boolean;
  frozenMemberIds: Set<string>;
}

export interface GeneratedBanter {
  scenario: BanterScenario;
  targetMemberId?: string;
  banterTexts: Record<Language, string>;
}

const COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes anti-spam cooldown per member
const COOLDOWN_STORAGE_PREFIX = 'wacom_banter_last_';

export function canMemberPostBanterNow(
  memberId: string,
  recentActivities: Array<{ type: string; memberId: string; timestamp: string }>
): boolean {
  const now = Date.now();
  try {
    const raw = localStorage.getItem(`${COOLDOWN_STORAGE_PREFIX}${memberId}`);
    if (raw) {
      const lastTs = Number(raw);
      if (Number.isFinite(lastTs) && now - lastTs < COOLDOWN_MS) {
        return false;
      }
    }
  } catch {
    // Ignore localStorage failures in private browsing
  }

  // Also check Firestore live activity stream so cooldown holds across devices
  for (const act of recentActivities) {
    if (act.type === 'cross_banter' && act.memberId === memberId) {
      const ts = Date.parse(act.timestamp);
      if (!Number.isNaN(ts) && now - ts < COOLDOWN_MS) {
        return false;
      }
    }
  }
  return true;
}

export function markMemberBanterPosted(memberId: string): void {
  try {
    localStorage.setItem(`${COOLDOWN_STORAGE_PREFIX}${memberId}`, String(Date.now()));
  } catch {
    // Ignore
  }
}

function pickRandom<T>(arr: T[], count: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

/**
 * Evaluate the 4 humorous cross-banter scenarios when a member logs/updates steps,
 * returning localized messages in all 4 app languages (VN | EN | ZH | JA).
 */
export function evaluateCrossBanter(input: BanterEvaluationInput): GeneratedBanter | null {
  const {
    actor,
    allMembers,
    currentHour,
    nextRankByMemberId,
    nextPercentByMemberId,
    previousTop1Id,
    actorPreviouslyPassed,
    actorNowPassed,
    frozenMemberIds,
  } = input;

  if (allMembers.length < 2) return null;

  const actorPct = nextPercentByMemberId.get(actor.id) ?? 0;
  if (actorPct <= 0) return null;

  const sortedByNextRank = [...allMembers].sort(
    (a, b) => (nextRankByMemberId.get(a.id) ?? 999) - (nextRankByMemberId.get(b.id) ?? 999)
  );
  const actorRank = nextRankByMemberId.get(actor.id) ?? 999;

  // SCENARIO 1: Top 1 & Top 2 battle (Dethroning OR extending lead at Top 1)
  if (actorRank === 1) {
    const prevTop1 =
      previousTop1Id && previousTop1Id !== actor.id
        ? allMembers.find((m) => m.id === previousTop1Id)
        : undefined;
    const top2 = sortedByNextRank[1];

    if (prevTop1) {
      return {
        scenario: 'top_battle',
        targetMemberId: prevTop1.id,
        banterTexts: {
          VN: `👑 ĐẢO CHÍNH NGOẠN MỤC! ${actor.name} vừa vượt mặt ${prevTop1.name} để chiếm ghế nóng hôm nay (${actorPct}%). ${prevTop1.name} ơi, chuẩn bị phản công chưa?`,
          EN: `👑 PLOT TWIST! ${actor.name} just dethroned ${prevTop1.name} to claim the #1 hot seat today (${actorPct}%). Ready for a comeback, ${prevTop1.name}?`,
          ZH: `👑 惊天逆转！${actor.name} 刚刚超越 ${prevTop1.name} 登上今日榜首（${actorPct}%）。${prevTop1.name}，准备好反击了吗？`,
          JA: `👑 下剋上発生！${actor.name}さんが${prevTop1.name}さんを抜いて本日1位（${actorPct}%）に浮上！${prevTop1.name}さん、反撃の準備はOK？`,
        },
      };
    }

    if (top2 && actorPct >= 100) {
      return {
        scenario: 'top_battle',
        targetMemberId: top2.id,
        banterTexts: {
          VN: `🏔️ ${actor.name} đã chạm mốc ${actorPct}% và ngoái lại nhắn nhủ: "${top2.name} ơi, trên đỉnh gió mát lắm, bao giờ mới leo tới nơi?"`,
          EN: `🏔️ ${actor.name} just hit ${actorPct}% and called down from the summit: "Hey ${top2.name}, the view is breezy up here — when are you joining?"`,
          ZH: `🏔️ ${actor.name} 已达成 ${actorPct}%，回头喊话：“${top2.name}，山顶风真凉快，什么时候爬上来？”`,
          JA: `🏔️ ${actor.name}さんが${actorPct}%到達！山頂から一言：「${top2.name}さん、頂上は涼しいよ〜いつ登ってくるの？」`,
        },
      };
    }
  }

  // SCENARIO 4: Golden Hour urgency (19:00–19:59 GMT+7)
  if (currentHour === 19) {
    const sleepers = allMembers.filter(
      (m) => m.id !== actor.id && m.todaySteps === 0 && !frozenMemberIds.has(m.id)
    );
    if (sleepers.length > 0) {
      const target = pickRandom(sleepers, 1)[0];
      return {
        scenario: 'golden_hour',
        targetMemberId: target.id,
        banterTexts: {
          VN: `⏰ Sắp hết Giờ Vàng +2 PTS rồi! ${actor.name} đã chốt đơn (${actorPct}%), còn ${target.name} đang giấu bài chờ 23:55 tung chiêu cuối à?`,
          EN: `⏰ Golden Hour (+2 PTS) is closing soon! ${actor.name} locked in ${actorPct}%, while ${target.name} is still hiding their secret weapon for 23:55?`,
          ZH: `⏰ 黄金时段 +2 PTS 即将截止！${actor.name} 已打卡（${actorPct}%），${target.name} 是在藏大招等 23:55 绝杀吗？`,
          JA: `⏰ ゴールデンアワー(+2 PTS)終了間近！${actor.name}さんは${actorPct}%で確定、${target.name}さんは23:55の必殺技を温存中？`,
        },
      };
    }
  }

  // SCENARIO 2: Newly PASSED (>=100%) nudging 1–2 random 0-step non-frozen teammates
  if (actorNowPassed && !actorPreviouslyPassed) {
    const sleepers = allMembers.filter(
      (m) => m.id !== actor.id && m.todaySteps === 0 && !frozenMemberIds.has(m.id)
    );
    if (sleepers.length > 0) {
      const picked = pickRandom(sleepers, Math.min(2, sleepers.length));
      const names = picked.map((m) => m.name).join(', ');
      return {
        scenario: 'pass_nudge',
        targetMemberId: picked[0].id,
        banterTexts: {
          VN: `🏃‍♂️ ${actor.name} đã cán đích ${actorPct}% rồi! Hội "tàu ngầm" (${names}) ơi, giày chạy để đóng bụi rồi kìa, lên sóng thôi!`,
          EN: `🏃‍♂️ ${actor.name} just crossed the finish line at ${actorPct}%! Submarine squad (${names}), your sneakers are collecting dust — time to surface!`,
          ZH: `🏃‍♂️ ${actor.name} 已顺利达标 ${actorPct}%！“潜水小队”（${names}），跑鞋都要落灰啦，快出来冒泡吧！`,
          JA: `🏃‍♂️ ${actor.name}さんが${actorPct}%でゴール！潜水チーム（${names}）の皆さん、シューズが埃をかぶってますよ〜浮上しましょう！`,
        },
      };
    }
  }

  // SCENARIO 3: Neck-and-neck rank chase (#K vs #K+1)
  const behind = sortedByNextRank[actorRank]; // 0-indexed: actorRank is #K+1
  if (behind && behind.id !== actor.id) {
    const behindPct = nextPercentByMemberId.get(behind.id) ?? 0;
    const gapPct = Math.max(1, Math.abs(actorPct - behindPct));
    if (gapPct <= 25) {
      return {
        scenario: 'rank_chase',
        targetMemberId: behind.id,
        banterTexts: {
          VN: `⚡ ${actor.name} vừa nhích lên hạng #${actorRank}, bỏ cách ${behind.name} đúng ${gapPct}% — đi thêm 1 vòng trà sữa nữa là đổi ngôi ngay!`,
          EN: `⚡ ${actor.name} just moved into #${actorRank}, leading ${behind.name} by just ${gapPct}% — one bubble-tea walk could flip the table!`,
          ZH: `⚡ ${actor.name} 刚升至第 #${actorRank} 名，仅领先 ${behind.name} ${gapPct}% — 再去买杯奶茶散个步就能反超啦！`,
          JA: `⚡ ${actor.name}さんが#${actorRank}位に浮上、${behind.name}さんとの差はわずか${gapPct}%！タピオカ買いに1周歩けば逆転かも！`,
        },
      };
    }
  }

  // Fallback nudge if passed and someone is behind
  if (actorNowPassed && behind && behind.id !== actor.id) {
    const behindPct = nextPercentByMemberId.get(behind.id) ?? 0;
    const gapPct = Math.max(1, actorPct - behindPct);
    return {
      scenario: 'rank_chase',
      targetMemberId: behind.id,
      banterTexts: {
        VN: `🔥 ${actor.name} giữ vững hạng #${actorRank} với ${actorPct}%, tạm dẫn trước ${behind.name} ${gapPct}%. Ai sẽ bứt tốc tiếp theo đây?`,
        EN: `🔥 ${actor.name} holds #${actorRank} at ${actorPct}%, staying ${gapPct}% ahead of ${behind.name}. Who's sprinting next?`,
        ZH: `🔥 ${actor.name} 以 ${actorPct}% 稳居第 #${actorRank} 名，领先 ${behind.name} ${gapPct}%。下一位加速冲刺的会是谁？`,
        JA: `🔥 ${actor.name}さんが${actorPct}%で#${actorRank}位をキープ、${behind.name}さんを${gapPct}%リード中！次にスパートするのは誰？`,
      },
    };
  }

  return null;
}
