import {
  ActivityEvent,
  AppState,
  BuddyPair,
  Member,
  MomentPost,
  MonthlyHistoryEntry,
  SquadId,
  TierId,
  WacomBadgeDef,
  WeeklyHistoryEntry,
} from '../types/wacom';
import { getISOWeekInfo } from '../utils/scoring';

export const WACOM_BADGES: WacomBadgeDef[] = [
  { id: 'first_step', iconType: 'cone_spark', accent: '#00ADE3', ptsReward: 15 },
  { id: 'golden_walker', iconType: 'sunrise_pen', accent: '#F9D00E', ptsReward: 15 },
  { id: 'rain_dancer', iconType: 'rain_walker', accent: '#00ADE3', ptsReward: 15 },
  { id: 'sun_shield', iconType: 'heat_shield', accent: '#E10E75', ptsReward: 15 },
  { id: 'streak_7', iconType: 'streak_7', accent: '#8FC341', ptsReward: 15 },
  { id: 'overdrive_160', iconType: 'breakthrough_160', accent: '#E10E75', ptsReward: 15 },
  { id: 'warrior_soul', iconType: 'squad_magenta', accent: '#E10E75', ptsReward: 15 },
  { id: 'squad_pillar', iconType: 'squad_cyan', accent: '#00ADE3', ptsReward: 15 },
  { id: 'buddy_guardian', iconType: 'buddy_shield', accent: '#8FC341', ptsReward: 15 },
  { id: 'trail_artist', iconType: 'photo_story', accent: '#F9D00E', ptsReward: 15 },
  { id: 'ten_k_club', iconType: 'squad_green', accent: '#8FC341', ptsReward: 15 },
  { id: 'wacom_legend', iconType: 'year_legend', accent: '#F9E8C4', ptsReward: 15 },
];

export const GENERATED_MOMENT_IMAGES = {
  sunriseBridge: '/src/assets/images/moment_sunrise_bridge_1796725935819.jpg',
  parkCanopy: '/src/assets/images/moment_park_canopy_1796725935836.jpg',
  eveningSkyline: '/src/assets/images/moment_evening_skyline_1796725937544.jpg',
  rainCoffee: '/src/assets/images/moment_rain_coffee_1796725937667.jpg',
};

function makeWeeklyHistory(baseSteps: number, seedOffset: number, currentWeek: number, currentYear: number): WeeklyHistoryEntry[] {
  const entries: WeeklyHistoryEntry[] = [];
  const startW = Math.max(1, currentWeek - 7);
  for (let w = startW; w <= currentWeek; w++) {
    const wave = Math.sin((w + seedOffset) * 1.15);
    const weeklyTarget = Math.round(baseSteps * 7);
    const factor = 0.88 + (wave + 1) * 0.16;
    const steps = Math.round(weeklyTarget * factor);
    const passDays = Math.min(7, Math.max(4, Math.round(5 + wave * 2)));
    const pts = passDays * 14 + (passDays === 7 ? 20 : 0);
    entries.push({
      isoWeek: w,
      year: currentYear,
      steps,
      target: weeklyTarget,
      pts,
      passDays,
    });
  }
  return entries;
}

function makeMonthlyHistory(baseSteps: number, seedOffset: number, currentYear: number): MonthlyHistoryEntry[] {
  const entries: MonthlyHistoryEntry[] = [];
  for (let m = 1; m <= 12; m++) {
    const wave = Math.cos((m + seedOffset) * 0.8);
    const target = baseSteps * 30;
    const steps = Math.round(target * (0.9 + (wave + 1) * 0.14));
    const pts = Math.round(280 + (wave + 1) * 110);
    entries.push({
      month: m,
      year: currentYear,
      steps,
      target,
      pts,
    });
  }
  return entries;
}

export function createInitialAppState(): AppState {
  const { isoWeek, isoYear } = getISOWeekInfo();
  const todayKey = new Date().toISOString().slice(0, 10);

  const memberSeeds: Array<{
    id: string;
    name: string;
    role: string;
    initials: string;
    avatarColor: string;
    squad: SquadId;
    week1Capacity: number;
    currentTier: TierId;
    tierGrowthPct: number;
    todaySteps: number;
    todaySubmittedHour?: number;
    todayProofImage?: string;
    streakDays: number;
    weekPassDays: number;
    consecutiveMissedDays: number;
    shieldsRemaining: number;
    baseCareerPts: number;
    bestSingleDayPct: number;
    momentsLikesReceived: number;
    unlockedBadgeIds: string[];
    isAdmin?: boolean;
  }> = [
    {
      id: 'm1',
      name: 'Alex Truong',
      role: 'Team Lead · Admin',
      initials: 'AT',
      avatarColor: '#00ADE3',
      squad: 'cyan',
      week1Capacity: 6500,
      currentTier: 'standard',
      tierGrowthPct: 5.5,
      todaySteps: 5200, // Slightly under target so active user can immediately test submitting & triggering Team Bonus 80%!
      todaySubmittedHour: 17,
      streakDays: 9,
      weekPassDays: 6, // One more PASS unlocks 7/7 weekly streak +20 PTS!
      consecutiveMissedDays: 0,
      shieldsRemaining: 2,
      baseCareerPts: 412,
      bestSingleDayPct: 164,
      momentsLikesReceived: 24,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'streak_7', 'squad_pillar', 'trail_artist', 'wacom_legend'],
      isAdmin: true,
    },
    {
      id: 'm2',
      name: 'Minh Thư',
      role: 'UX Designer',
      initials: 'MT',
      avatarColor: '#E10E75',
      squad: 'magenta',
      week1Capacity: 7000,
      currentTier: 'warrior',
      tierGrowthPct: 8.5,
      todaySteps: 12450,
      todaySubmittedHour: 18,
      todayProofImage: GENERATED_MOMENT_IMAGES.sunriseBridge,
      streakDays: 14,
      weekPassDays: 7,
      consecutiveMissedDays: 0,
      shieldsRemaining: 2,
      baseCareerPts: 468,
      bestSingleDayPct: 172,
      momentsLikesReceived: 38,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'streak_7', 'overdrive_160', 'warrior_soul', 'ten_k_club', 'trail_artist', 'wacom_legend'],
    },
    {
      id: 'm3',
      name: 'Kenji Sato',
      role: 'Hardware QA',
      initials: 'KS',
      avatarColor: '#8FC341',
      squad: 'green',
      week1Capacity: 6000,
      currentTier: 'standard',
      tierGrowthPct: 5.0,
      todaySteps: 9850,
      todaySubmittedHour: 17,
      todayProofImage: GENERATED_MOMENT_IMAGES.parkCanopy,
      streakDays: 18,
      weekPassDays: 7,
      consecutiveMissedDays: 0,
      shieldsRemaining: 1,
      baseCareerPts: 445,
      bestSingleDayPct: 158,
      momentsLikesReceived: 19,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'rain_dancer', 'streak_7', 'squad_pillar', 'wacom_legend'],
    },
    {
      id: 'm4',
      name: 'Linh Chi',
      role: 'Brand Artist',
      initials: 'LC',
      avatarColor: '#F9D00E',
      squad: 'cyan',
      week1Capacity: 5200,
      currentTier: 'wellness',
      tierGrowthPct: 3.5,
      todaySteps: 9640,
      todaySubmittedHour: 19,
      todayProofImage: GENERATED_MOMENT_IMAGES.eveningSkyline,
      streakDays: 11,
      weekPassDays: 6,
      consecutiveMissedDays: 0,
      shieldsRemaining: 2,
      baseCareerPts: 392,
      bestSingleDayPct: 184,
      momentsLikesReceived: 44,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'overdrive_160', 'trail_artist', 'squad_pillar'],
    },
    {
      id: 'm5',
      name: 'Hoàng Nam',
      role: 'Mobile Eng',
      initials: 'HN',
      avatarColor: '#00ADE3',
      squad: 'cyan',
      week1Capacity: 8000,
      currentTier: 'warrior',
      tierGrowthPct: 9.0,
      todaySteps: 11420,
      todaySubmittedHour: 16,
      streakDays: 12,
      weekPassDays: 6,
      consecutiveMissedDays: 0,
      shieldsRemaining: 2,
      baseCareerPts: 454,
      bestSingleDayPct: 162,
      momentsLikesReceived: 15,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'warrior_soul', 'ten_k_club', 'streak_7', 'wacom_legend'],
    },
    {
      id: 'm6',
      name: 'Mei-Ling Zhou',
      role: 'Product Ops',
      initials: 'MZ',
      avatarColor: '#E10E75',
      squad: 'magenta',
      week1Capacity: 4800,
      currentTier: 'chill',
      tierGrowthPct: 1.5,
      todaySteps: 6180,
      todaySubmittedHour: 18,
      streakDays: 8,
      weekPassDays: 5,
      consecutiveMissedDays: 0,
      shieldsRemaining: 2,
      baseCareerPts: 336,
      bestSingleDayPct: 141,
      momentsLikesReceived: 27,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'rain_dancer', 'trail_artist'],
    },
    {
      id: 'm7',
      name: 'Tuấn Kiệt',
      role: 'Firmware Dev',
      initials: 'TK',
      avatarColor: '#8FC341',
      squad: 'green',
      week1Capacity: 6800,
      currentTier: 'standard',
      tierGrowthPct: 6.0,
      todaySteps: 8920,
      todaySubmittedHour: 19,
      streakDays: 6,
      weekPassDays: 5,
      consecutiveMissedDays: 0,
      shieldsRemaining: 1,
      baseCareerPts: 368,
      bestSingleDayPct: 148,
      momentsLikesReceived: 12,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'sun_shield', 'squad_pillar'],
    },
    {
      id: 'm8',
      name: 'Yuki Tanaka',
      role: 'Creative Lead',
      initials: 'YT',
      avatarColor: '#F9D00E',
      squad: 'magenta',
      week1Capacity: 5500,
      currentTier: 'wellness',
      tierGrowthPct: 4.0,
      todaySteps: 7410,
      todaySubmittedHour: 17,
      todayProofImage: GENERATED_MOMENT_IMAGES.rainCoffee,
      streakDays: 10,
      weekPassDays: 6,
      consecutiveMissedDays: 0,
      shieldsRemaining: 2,
      baseCareerPts: 389,
      bestSingleDayPct: 152,
      momentsLikesReceived: 31,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'rain_dancer', 'streak_7', 'trail_artist'],
    },
    {
      id: 'm9',
      name: 'Gia Huy',
      role: 'Sales APAC',
      initials: 'GH',
      avatarColor: '#00ADE3',
      squad: 'cyan',
      week1Capacity: 5000,
      currentTier: 'chill',
      tierGrowthPct: 1.0,
      todaySteps: 6320,
      todaySubmittedHour: 20, // Late window example
      streakDays: 5,
      weekPassDays: 5,
      consecutiveMissedDays: 0,
      shieldsRemaining: 2,
      baseCareerPts: 298,
      bestSingleDayPct: 136,
      momentsLikesReceived: 9,
      unlockedBadgeIds: ['first_step', 'squad_pillar'],
    },
    {
      id: 'm10',
      name: 'Bảo Ngọc',
      role: 'Marketing',
      initials: 'BN',
      avatarColor: '#E10E75',
      squad: 'magenta',
      week1Capacity: 6200,
      currentTier: 'standard',
      tierGrowthPct: 5.5,
      todaySteps: 8290,
      todaySubmittedHour: 18,
      streakDays: 7,
      weekPassDays: 7,
      consecutiveMissedDays: 0,
      shieldsRemaining: 2,
      baseCareerPts: 374,
      bestSingleDayPct: 144,
      momentsLikesReceived: 22,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'streak_7', 'squad_pillar'],
    },
    {
      id: 'm11',
      name: 'Đức Thịnh',
      role: 'Support Eng',
      initials: 'ĐT',
      avatarColor: '#8FC341',
      squad: 'green',
      week1Capacity: 4500,
      currentTier: 'wellness',
      tierGrowthPct: 3.0,
      todaySteps: 0, // Missed 2 days example so Season 2 Guardian Shield can be tested!
      streakDays: 0,
      weekPassDays: 3,
      consecutiveMissedDays: 2,
      shieldsRemaining: 1,
      baseCareerPts: 264,
      bestSingleDayPct: 129,
      momentsLikesReceived: 7,
      unlockedBadgeIds: ['first_step'],
    },
    {
      id: 'm12',
      name: 'Hana Pham',
      role: 'HR & Culture',
      initials: 'HP',
      avatarColor: '#F9D00E',
      squad: 'green',
      week1Capacity: 5800,
      currentTier: 'warrior',
      tierGrowthPct: 7.5,
      todaySteps: 3100, // In progress today -> 9/12 PASS right now (75%), so submitting Alex pushes team to 10/12 (83% >= 80% Team Bonus!)
      todaySubmittedHour: 15,
      streakDays: 4,
      weekPassDays: 4,
      consecutiveMissedDays: 0,
      shieldsRemaining: 2,
      baseCareerPts: 318,
      bestSingleDayPct: 146,
      momentsLikesReceived: 18,
      unlockedBadgeIds: ['first_step', 'golden_walker', 'warrior_soul'],
    },
  ];

  const members: Member[] = memberSeeds.map((seed, idx) => ({
    ...seed,
    weeklyTierMap: { [isoWeek]: seed.currentTier },
    todaySubmittedAt: seed.todaySteps > 0 ? new Date(Date.now() - (idx + 1) * 18 * 60000).toISOString() : undefined,
    shieldActiveToday: false,
    weeklyHistory: makeWeeklyHistory(seed.week1Capacity, idx + 1, isoWeek, isoYear),
    monthlyHistory: makeMonthlyHistory(seed.week1Capacity, idx + 1, isoYear),
  }));

  const moments: MomentPost[] = [
    {
      id: 'mom1',
      memberId: 'm2',
      imageUrl: GENERATED_MOMENT_IMAGES.sunriseBridge,
      imageSizeKB: 92,
      caption: 'Bình minh trên cầu đi bộ sáng nay quá đã! Vừa hoàn thành 12.450 bước trước giờ họp 9h.',
      location: 'Cầu Đi Bộ Bờ Sông',
      stepsTag: 12450,
      createdAt: new Date(Date.now() - 2 * 3600000).toISOString(),
      likedByIds: ['m1', 'm3', 'm4', 'm5', 'm8', 'm10'],
    },
    {
      id: 'mom2',
      memberId: 'm3',
      imageUrl: GENERATED_MOMENT_IMAGES.parkCanopy,
      imageSizeKB: 88,
      caption: 'Tán cây xanh mát rượi dưới nắng sớm. Ai rảnh cuối tuần ra cung này chạy bộ cùng Squad Green nhé!',
      location: 'Đường Chạy Công Viên Trung Tâm',
      stepsTag: 9850,
      createdAt: new Date(Date.now() - 4 * 3600000).toISOString(),
      likedByIds: ['m1', 'm2', 'm7', 'm12'],
    },
    {
      id: 'mom3',
      memberId: 'm4',
      imageUrl: GENERATED_MOMENT_IMAGES.eveningSkyline,
      imageSizeKB: 95,
      caption: 'Hoàng hôn xanh bên bờ sông — chốt kèo Giờ Vàng <20:00 nhẹ nhàng 9.640 bước cùng ánh đèn thành phố.',
      location: 'Waterfront Promenade',
      stepsTag: 9640,
      createdAt: new Date(Date.now() - 7 * 3600000).toISOString(),
      likedByIds: ['m1', 'm2', 'm5', 'm6', 'm8', 'm9', 'm10'],
    },
    {
      id: 'mom4',
      memberId: 'm8',
      imageUrl: GENERATED_MOMENT_IMAGES.rainCoffee,
      imageSizeKB: 84,
      caption: 'Sau cơn mưa chiều mặt đá sáng bóng, không khí mát lạnh. Đi bộ 7.410 bước rồi ghé làm ly cà phê nóng.',
      location: 'Phố Đi Bộ Công Viên Cũ',
      stepsTag: 7410,
      createdAt: new Date(Date.now() - 12 * 3600000).toISOString(),
      likedByIds: ['m2', 'm4', 'm6', 'm10', 'm12'],
    },
  ];

  const activities: ActivityEvent[] = [
    {
      id: 'act1',
      type: 'step_submit',
      memberId: 'm2',
      timestamp: new Date(Date.now() - 25 * 60000).toISOString(),
      steps: 12450,
      percent: 156,
      pts: 20,
      imageUrl: GENERATED_MOMENT_IMAGES.sunriseBridge,
    },
    {
      id: 'act2',
      type: 'moment_post',
      memberId: 'm4',
      timestamp: new Date(Date.now() - 52 * 60000).toISOString(),
      steps: 9640,
      imageUrl: GENERATED_MOMENT_IMAGES.eveningSkyline,
    },
    {
      id: 'act3',
      type: 'step_submit',
      memberId: 'm5',
      timestamp: new Date(Date.now() - 95 * 60000).toISOString(),
      steps: 11420,
      percent: 124,
      pts: 18,
    },
    {
      id: 'act4',
      type: 'badge_unlock',
      memberId: 'm3',
      timestamp: new Date(Date.now() - 140 * 60000).toISOString(),
      badgeId: 'streak_7',
      pts: 15,
    },
    {
      id: 'act5',
      type: 'step_submit',
      memberId: 'm8',
      timestamp: new Date(Date.now() - 190 * 60000).toISOString(),
      steps: 7410,
      percent: 123,
      pts: 16,
      imageUrl: GENERATED_MOMENT_IMAGES.rainCoffee,
    },
  ];

  const buddyPairs: BuddyPair[] = [
    { id: 'bp1', name: 'Cyan Sketchers', memberAId: 'm1', memberBId: 'm4', shieldUsedCount: 1, accent: '#00ADE3' },
    { id: 'bp2', name: 'Magenta Sprinters', memberAId: 'm2', memberBId: 'm6', shieldUsedCount: 0, accent: '#E10E75' },
    { id: 'bp3', name: 'Green Guardians', memberAId: 'm3', memberBId: 'm11', shieldUsedCount: 1, accent: '#8FC341' },
    { id: 'bp4', name: 'Golden Striders', memberAId: 'm5', memberBId: 'm9', shieldUsedCount: 0, accent: '#F9D00E' },
    { id: 'bp5', name: 'Sunset Ink Duo', memberAId: 'm7', memberBId: 'm12', shieldUsedCount: 0, accent: '#00ADE3' },
    { id: 'bp6', name: 'Studio Walkers', memberAId: 'm8', memberBId: 'm10', shieldUsedCount: 2, accent: '#E10E75' },
  ];

  return {
    language: 'VN',
    activeTab: 'today',
    activeSeason: 'season0',
    activeMemberId: 'm1',
    members,
    moments,
    activities,
    buddyPairs,
    rsvpMeetupIds: ['nice'],
    lastResetDateKey: todayKey,
  };
}
