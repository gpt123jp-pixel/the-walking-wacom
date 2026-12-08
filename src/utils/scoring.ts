import {
  Member,
  ScoreBreakdown,
  TierConfig,
  TierId,
  WeatherData,
} from '../types/wacom';

export const TIER_CONFIGS: Record<TierId, TierConfig> = {
  chill: {
    id: 'chill',
    minPct: 0,
    maxPct: 2,
    defaultPct: 1,
    passBonus: 1,
    accentColor: '#8FC341',
  },
  wellness: {
    id: 'wellness',
    minPct: 3,
    maxPct: 4,
    defaultPct: 3.5,
    passBonus: 2,
    accentColor: '#00ADE3',
  },
  standard: {
    id: 'standard',
    minPct: 5,
    maxPct: 6,
    defaultPct: 5.5,
    passBonus: 3,
    accentColor: '#F9D00E',
  },
  warrior: {
    id: 'warrior',
    minPct: 7,
    maxPct: 10,
    defaultPct: 8.5,
    passBonus: 4,
    accentColor: '#E10E75',
  },
};

export const TIER_ORDER: TierId[] = ['chill', 'wellness', 'standard', 'warrior'];

/**
 * ISO-8601 week number calculation (W1 - W52/53, clamped cleanly to 1-52 for display reset on new year)
 */
export function getISOWeekInfo(date: Date = new Date()): {
  isoWeek: number;
  isoYear: number;
  label: string;
} {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const rawWeek = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const isoWeek = Math.min(52, Math.max(1, rawWeek));
  const isoYear = temp.getUTCFullYear();
  return {
    isoWeek,
    isoYear,
    label: `W${isoWeek}`,
  };
}

/**
 * Get YYYY-MM-DD and local hour/minute/seconds in a target IANA timezone
 */
export function getLocalTimeInTimezone(timezone: string): {
  dateKey: string;
  hour: number;
  minute: number;
  formattedTime: string;
  countdownToMidnight: string;
} {
  const now = new Date();
  let tz = timezone;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
  } catch {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';
  }

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = parseInt(get('hour'), 10) % 24;
  const minute = parseInt(get('minute'), 10);
  const second = parseInt(get('second'), 10);

  const secondsElapsed = hour * 3600 + minute * 60 + second;
  const secondsLeft = Math.max(0, 86400 - secondsElapsed);
  const hLeft = String(Math.floor(secondsLeft / 3600)).padStart(2, '0');
  const mLeft = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, '0');
  const sLeft = String(secondsLeft % 60).padStart(2, '0');

  return {
    dateKey: `${year}-${month}-${day}`,
    hour,
    minute,
    formattedTime: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    countdownToMidnight: `${hLeft}:${mLeft}:${sLeft}`,
  };
}

/**
 * Calculate a member's base daily target for the current week (before weather adjustment)
 */
export function getMemberWeeklyBaseTarget(member: Member): number {
  const tierCfg = TIER_CONFIGS[member.currentTier];
  const growthPct = member.tierGrowthPct ?? tierCfg.defaultPct;
  return Math.round(member.week1Capacity * (1 + growthPct / 100));
}

/**
 * Calculate Today's Step Target after GPS weather adjustment (-30% rain or >35C, +5% nice)
 */
export function getTodayTargetSteps(member: Member, weather: WeatherData): number {
  const base = getMemberWeeklyBaseTarget(member);
  return Math.max(500, Math.round(base * weather.multiplier));
}

/**
 * Check if a member passes today's target
 */
export function isMemberPassedToday(member: Member, weather: WeatherData): boolean {
  const target = getTodayTargetSteps(member, weather);
  return member.todaySteps >= target;
}

/**
 * Compute 1-based day index since joinedAtDate (Day 1 = join date, Day 2 = next day, Day 3 = 3rd day).
 * Returns 99 when joinedAtDate is not set (legacy member).
 */
export function getDaysSinceJoined(joinedAtDate?: string, currentDateKey?: string): number {
  if (!joinedAtDate) return 99;
  const parseDateUtc = (key: string): number | null => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
    if (!match) return null;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  };
  const joinUtc = parseDateUtc(joinedAtDate);
  if (joinUtc === null) return 99;
  const todayKey =
    currentDateKey ||
    new Intl.DateTimeFormat('en-CA', {
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh',
    }).format(new Date());
  const todayUtc = parseDateUtc(todayKey);
  if (todayUtc === null) return 99;
  const diffDays = Math.floor((todayUtc - joinUtc) / 86400000);
  return Math.max(1, diffDays + 1);
}

/**
 * 3-Day Rookie Grace Period: Days 1, 2, 3 from joinedAtDate are exempt from the -5 PTS 2-day miss penalty.
 * Starting Day 4 onward, the -5 PTS penalty officially applies.
 */
export function isRookieGracePeriod(joinedAtDate?: string, currentDateKey?: string): boolean {
  if (!joinedAtDate) return false;
  return getDaysSinceJoined(joinedAtDate, currentDateKey) <= 3;
}

/**
 * Format YYYY-MM-DD as DD/MM/YYYY for UI display
 */
export function formatJoinedDateDDMMYYYY(joinedAtDate?: string): string {
  if (!joinedAtDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(joinedAtDate.trim());
  if (!match) return joinedAtDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Compute full gamification PTS breakdown for a member today
 */
export function calculateMemberTodayBreakdown(
  member: Member,
  weather: WeatherData,
  teamPassRate: number,
  stepsOverride?: number,
  submittedHourOverride?: number,
  newlyUnlockedBadgesCount: number = 0,
  currentDateKey?: string
): ScoreBreakdown {
  const target = getTodayTargetSteps(member, weather);
  const steps = stepsOverride !== undefined ? stepsOverride : member.todaySteps;
  const ratio = target > 0 ? steps / target : 0;
  const percent = Math.round(ratio * 100);
  const passed = steps >= target;

  const basePassPts = passed ? 10 : 0;
  const tierBonusPts = passed ? TIER_CONFIGS[member.currentTier].passBonus : 0;

  // Breakthrough: +2 PTS for each +20% above 100% (120% -> +2, 140% -> +4, 160%+ -> +6 max)
  const excessRatio = Math.max(0, ratio - 1);
  const breakthroughSteps = Math.floor(excessRatio / 0.2 + 1e-9);
  const breakthroughPts = passed ? Math.min(6, breakthroughSteps * 2) : 0;

  // Golden Hour: submitted before 20:00 local time and PASS -> +2 PTS
  const hour =
    submittedHourOverride !== undefined
      ? submittedHourOverride
      : member.todaySubmittedHour ?? 18;
  const goldenHourPts = passed && hour < 20 ? 2 : 0;

  // Team Bonus: +3 PTS/person if >= 80% team PASS today
  const teamBonusPts = teamPassRate >= 0.8 ? 3 : 0;

  // Weekly 7/7 streak PASS: +20 PTS
  const effectiveWeekPassDays = passed
    ? Math.min(7, member.todaySteps >= target ? member.weekPassDays : member.weekPassDays + 1)
    : member.weekPassDays;
  const weeklyStreakPts = passed && effectiveWeekPassDays >= 7 ? 20 : 0;

  // Newly unlocked badges: +15 PTS each
  const badgeBonusPts = newlyUnlockedBadgesCount * 15;

  // 2-day consecutive miss penalty: -5 PTS
  // Waived if Season 2 Shield is active, if member logged steps today, or during 3-Day Rookie Grace Period (Days 1-3)
  const rookieGrace = isRookieGracePeriod(member.joinedAtDate, currentDateKey);
  const penaltyPts =
    steps === 0 && member.consecutiveMissedDays >= 2 && !member.shieldActiveToday && !rookieGrace
      ? -5
      : 0;

  const totalTodayPts =
    basePassPts +
    tierBonusPts +
    breakthroughPts +
    goldenHourPts +
    teamBonusPts +
    weeklyStreakPts +
    badgeBonusPts +
    penaltyPts;

  return {
    passed,
    ratio,
    percent,
    basePassPts,
    tierBonusPts,
    breakthroughPts,
    goldenHourPts,
    teamBonusPts,
    weeklyStreakPts,
    badgeBonusPts,
    penaltyPts,
    isRookieGrace: rookieGrace,
    totalTodayPts,
  };
}

/**
 * Total cumulative points for leaderboard (career base + today's live PTS)
 */
export function getMemberTotalPts(
  member: Member,
  weather: WeatherData,
  teamPassRate: number,
  currentDateKey?: string
): number {
  const todayBreakdown = calculateMemberTodayBreakdown(
    member,
    weather,
    teamPassRate,
    undefined,
    undefined,
    0,
    currentDateKey
  );
  return Math.max(0, member.baseCareerPts + todayBreakdown.totalTodayPts);
}

/**
 * Evaluate which badges a member has earned after an action
 */
export function evaluateEarnedBadgeIds(
  member: Member,
  weather: WeatherData,
  teamPassRate: number,
  hasPostedMoment: boolean
): string[] {
  const unlocked = new Set(member.unlockedBadgeIds);
  const target = getTodayTargetSteps(member, weather);
  const ratio = target > 0 ? member.todaySteps / target : 0;
  const passed = member.todaySteps >= target;

  if (passed) {
    unlocked.add('first_step');
    if ((member.todaySubmittedHour ?? 18) < 20) unlocked.add('golden_walker');
    if (weather.isRain) unlocked.add('rain_dancer');
    if (weather.isExtremeHeat) unlocked.add('sun_shield');
    if (ratio >= 1.6) unlocked.add('overdrive_160');
    if (member.currentTier === 'warrior') unlocked.add('warrior_soul');
  }
  if (member.weekPassDays >= 7 || member.streakDays >= 7) unlocked.add('streak_7');
  if (teamPassRate >= 0.8 && passed) unlocked.add('squad_pillar');
  if (member.todaySteps >= 10000) unlocked.add('ten_k_club');
  if (hasPostedMoment) unlocked.add('trail_artist');
  if (getMemberTotalPts(member, weather, teamPassRate) >= 400) unlocked.add('wacom_legend');

  return Array.from(unlocked);
}

/**
 * Build weather data object from temperature / weatherCode / precipitation
 */
export function buildWeatherData(params: {
  temperature: number;
  weatherCode: number;
  precipitation: number;
  windSpeed: number;
  timezone: string;
  locationName: string;
  isSimulated?: boolean;
  simCondition?: 'live' | 'nice' | 'rain' | 'heat';
}): WeatherData {
  const isRain = params.weatherCode >= 51 || params.precipitation > 0.1;
  const isExtremeHeat = params.temperature > 35;
  const isAdverse = isRain || isExtremeHeat;
  return {
    ...params,
    isRain,
    isExtremeHeat,
    isAdverse,
    modifierPct: isAdverse ? -30 : 5,
    multiplier: isAdverse ? 0.7 : 1.05,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Fetch real weather from Open-Meteo API using device GPS (graceful fallback to Ho Chi Minh City)
 */
export async function fetchGPSWeather(): Promise<WeatherData> {
  const defaultLat = 10.7769;
  const defaultLon = 106.7009;
  let lat = defaultLat;
  let lon = defaultLon;
  let locationName = 'Ho Chi Minh City';

  const getPosition = (): Promise<GeolocationPosition> =>
    new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        reject(new Error('No geolocation'));
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        timeout: 4500,
        maximumAge: 300000,
      });
    });

  try {
    const pos = await getPosition();
    lat = pos.coords.latitude;
    lon = pos.coords.longitude;
    locationName = `GPS (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`;
  } catch {
    // Fallback gracefully when GPS permission is denied or unavailable in preview
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,precipitation,wind_speed_10m&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Open-Meteo HTTP error');
    const data = await res.json();
    const current = data.current || {};
    const tz = data.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';
    if (locationName.startsWith('GPS') && typeof tz === 'string' && tz.includes('/')) {
      const cityPart = tz.split('/').pop()?.replace(/_/g, ' ');
      if (cityPart) locationName = cityPart;
    }

    return buildWeatherData({
      temperature: Number(current.temperature_2m ?? 29.5),
      weatherCode: Number(current.weather_code ?? 1),
      precipitation: Number(current.precipitation ?? 0),
      windSpeed: Number(current.wind_speed_10m ?? 8.2),
      timezone: tz,
      locationName,
      isSimulated: false,
      simCondition: 'live',
    });
  } catch {
    const fallbackTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';
    return buildWeatherData({
      temperature: 29.4,
      weatherCode: 1,
      precipitation: 0,
      windSpeed: 9.0,
      timezone: fallbackTz,
      locationName,
      isSimulated: false,
      simCondition: 'live',
    });
  }
}

/**
 * Compress any uploaded image via HTML5 <canvas> (maxWidth: 640px, quality: 0.65, image/jpeg)
 * creating a Data URL (~50KB - 80KB) safe to store directly inside a Firestore document (<1MB limit).
 */
export function compressImageFile(
  file: File,
  maxWidth: number = 640,
  targetKB: number = 78
): Promise<{ dataUrl: string; sizeKB: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.round(img.width * scale);
        const targetH = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }

        ctx.fillStyle = '#0F1115';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Start at 0.65 JPEG quality and step down if needed to guarantee <80KB
        let quality = 0.65;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        let sizeKB = Math.round((dataUrl.length * 3) / 4 / 1024);

        while (sizeKB > targetKB && quality > 0.32) {
          quality = Math.max(0.32, Number((quality - 0.07).toFixed(2)));
          dataUrl = canvas.toDataURL('image/jpeg', quality);
          sizeKB = Math.round((dataUrl.length * 3) / 4 / 1024);
        }

        resolve({ dataUrl, sizeKB, width: targetW, height: targetH });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Generate a high-resolution shareable Wacom Achievement Card as .PNG via HTML5 <canvas>
 */
export function generateAchievementCardPNG(params: {
  member: Member;
  weather: WeatherData;
  breakdown: ScoreBreakdown;
  isoWeekLabel: string;
  tierName: string;
  dateKey: string;
  totalCareerPts: number;
}): string {
  const { member, weather, breakdown, isoWeekLabel, tierName, dateKey, totalCareerPts } = params;
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Base dark background
  ctx.fillStyle = '#0F1115';
  ctx.fillRect(0, 0, W, H);

  // Subtle top Wacom 4-color bar
  const barColors = ['#00ADE3', '#E10E75', '#8FC341', '#F9D00E'];
  barColors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect((W / 4) * i, 0, W / 4, 10);
  });

  // Outer refined card frame
  ctx.strokeStyle = '#262A34';
  ctx.lineWidth = 3;
  roundRect(ctx, 48, 52, W - 96, H - 104, 32);
  ctx.fillStyle = '#171A21';
  ctx.fill();
  ctx.stroke();

  // Parchment official 5-cone radial Wacom sketch logo badge
  ctx.save();
  roundRect(ctx, 96, 98, 96, 96, 20);
  ctx.fillStyle = '#F6E3BA';
  ctx.fill();
  ctx.strokeStyle = '#C9B182';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Draw official 5 radial Wacom cones converging at center (144, 146.5)
  const logoCones = [
    { angleDeg: -92, L: 29.4, rx: 10.0, ry: 5.4, color: '#F9D00E' },
    { angleDeg: -19, L: 30.6, rx: 10.5, ry: 5.8, color: '#00ADE3' },
    { angleDeg: 50, L: 28.5, rx: 9.7, ry: 5.5, color: '#7B429B' },
    { angleDeg: 124, L: 29.7, rx: 10.2, ry: 5.7, color: '#E10E75' },
    { angleDeg: -162, L: 28.8, rx: 9.9, ry: 5.4, color: '#8FC341' },
  ];

  ctx.translate(144, 146.5);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  logoCones.forEach((c) => {
    ctx.save();
    ctx.rotate((c.angleDeg * Math.PI) / 180);
    const xt = c.L - (c.ry * c.ry) / c.L;
    const yt = c.rx * Math.sqrt(Math.max(0.05, 1 - (c.ry / c.L) * (c.ry / c.L)));

    // Shaded silver-graphite cone body
    const coneGrad = ctx.createLinearGradient(0, -c.rx, 0, c.rx);
    coneGrad.addColorStop(0, '#F7F1E2');
    coneGrad.addColorStop(0.5, '#D7CEBC');
    coneGrad.addColorStop(1, '#9C9280');
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(xt, -yt);
    ctx.lineTo(c.L, 0);
    ctx.lineTo(xt, yt);
    ctx.closePath();
    ctx.fillStyle = coneGrad;
    ctx.fill();

    // Pencil edge outlines
    ctx.strokeStyle = '#2B241B';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(xt, -yt);
    ctx.moveTo(0, 0);
    ctx.lineTo(xt, yt);
    ctx.stroke();

    // Vibrant colored elliptical base cap
    ctx.beginPath();
    ctx.ellipse(c.L, 0, c.ry, c.rx, 0, 0, Math.PI * 2);
    ctx.fillStyle = c.color;
    ctx.fill();
    ctx.strokeStyle = '#2B241B';
    ctx.lineWidth = 1.9;
    ctx.stroke();
    ctx.restore();
  });

  // Center apex hub
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = '#2B241B';
  ctx.fill();
  ctx.restore();

  // Brand title in Caveat cream-gold
  ctx.fillStyle = '#F9E8C4';
  ctx.font = '700 68px Caveat, cursive';
  ctx.fillText('The Walking Wacom', 216, 152);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`You Never Walk Alone  ·  ${isoWeekLabel}  ·  ${dateKey}`, 218, 190);

  // Member Header Block
  ctx.fillStyle = '#0F1115';
  roundRect(ctx, 96, 238, W - 192, 148, 22);
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Member monogram circle
  ctx.beginPath();
  ctx.arc(168, 312, 44, 0, Math.PI * 2);
  ctx.fillStyle = member.avatarColor;
  ctx.fill();
  ctx.fillStyle = '#0F1115';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(member.initials, 168, 323);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#F2F4F8';
  ctx.font = '700 38px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(member.name, 236, 304);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${tierName}  ·  Squad ${member.squad.toUpperCase()}  ·  Streak ${member.streakDays}d`,
    236,
    346
  );

  // Big Step Hero Number
  const targetSteps = getTodayTargetSteps(member, weather);
  ctx.fillStyle = breakdown.passed ? '#8FC341' : '#00ADE3';
  ctx.font = '700 116px "JetBrains Mono", monospace';
  ctx.fillText(member.todaySteps.toLocaleString('en-US'), 96, 520);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `/ ${targetSteps.toLocaleString('en-US')} steps  (${breakdown.percent}%)  ·  ${
      breakdown.passed ? 'PASS' : 'IN PROGRESS'
    }`,
    98,
    568
  );

  // Progress bar
  roundRect(ctx, 96, 600, W - 192, 26, 13);
  ctx.fillStyle = '#262A34';
  ctx.fill();
  const fillW = Math.max(26, Math.min(1, breakdown.ratio) * (W - 192));
  roundRect(ctx, 96, 600, fillW, 26, 13);
  ctx.fillStyle = breakdown.passed ? '#8FC341' : '#00ADE3';
  ctx.fill();

  // Weather line
  ctx.fillStyle = '#D5DCE8';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  const weatherModStr = weather.modifierPct > 0 ? `+${weather.modifierPct}%` : `${weather.modifierPct}%`;
  ctx.fillText(
    `GPS Weather: ${weather.locationName}  ·  ${weather.temperature.toFixed(1)}°C  ·  Target Factor ${weatherModStr}`,
    96,
    676
  );

  // PTS Breakdown table
  ctx.fillStyle = '#0F1115';
  roundRect(ctx, 96, 718, W - 192, 420, 24);
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.stroke();

  ctx.fillStyle = '#F9E8C4';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('GAMIFICATION PTS BREAKDOWN', 132, 772);

  const rows: [string, string, string][] = [
    ['Base PASS (>=100%)', `+${breakdown.basePassPts} PTS`, breakdown.basePassPts > 0 ? '#8FC341' : '#64748B'],
    [`Tier Bonus (${tierName})`, `+${breakdown.tierBonusPts} PTS`, breakdown.tierBonusPts > 0 ? '#00ADE3' : '#64748B'],
    ['Breakthrough (+2 per +20%)', `+${breakdown.breakthroughPts} PTS`, breakdown.breakthroughPts > 0 ? '#F9D00E' : '#64748B'],
    ['Golden Hour (< 20:00)', `+${breakdown.goldenHourPts} PTS`, breakdown.goldenHourPts > 0 ? '#F9D00E' : '#64748B'],
    ['Team Bonus (>=80% Group PASS)', `+${breakdown.teamBonusPts} PTS`, breakdown.teamBonusPts > 0 ? '#E10E75' : '#64748B'],
    ['Weekly 7/7 Streak & Badges', `+${breakdown.weeklyStreakPts + breakdown.badgeBonusPts} PTS`, '#8FC341'],
  ];

  rows.forEach(([label, val, color], idx) => {
    const y = 828 + idx * 48;
    ctx.fillStyle = '#C7D0DF';
    ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, 132, y);

    ctx.fillStyle = color;
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(val, W - 132, y);
    ctx.textAlign = 'left';
  });

  // Total Footer inside breakdown
  ctx.strokeStyle = '#262A34';
  ctx.beginPath();
  ctx.moveTo(132, 1108);
  ctx.lineTo(W - 132, 1108);
  ctx.stroke();

  // Bottom Summary Bar
  ctx.fillStyle = '#F2F4F8';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`TODAY: ${breakdown.totalTodayPts >= 0 ? '+' : ''}${breakdown.totalTodayPts} PTS`, 96, 1212);

  ctx.fillStyle = '#00ADE3';
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`CAREER: ${totalCareerPts} PTS`, W - 96, 1212);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom · Internal Wellness Community · You Never Walk Alone', 96, 1262);

  return canvas.toDataURL('image/png');
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}
