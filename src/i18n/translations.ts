import { Language, SeasonId, TierId } from '../types/wacom';

export interface Translations {
  slogan: string;
  weekPrefix: string;
  tabs: {
    today: string;
    progress: string;
    feed: string;
    moments: string;
  };
  header: {
    addMember: string;
    selectTier: string;
    admin: string;
  };
  tiers: Record<
    TierId,
    {
      name: string;
      range: string;
      desc: string;
      bonusLabel: string;
    }
  >;
  weather: {
    gpsWeather: string;
    localTime: string;
    resetIn: string;
    rainCondition: string;
    heatCondition: string;
    niceCondition: string;
    adverseNote: string;
    niceNote: string;
    refreshGps: string;
    todayTarget: string;
    baseCapacity: string;
    weatherAdjust: string;
    stepsUnit: string;
  };
  today: {
    yourProgress: string;
    passedStatus: string;
    inProgressStatus: string;
    remainingSteps: string;
    exceededBy: string;
    submitHeading: string;
    stepsInputLabel: string;
    proofPhotoLabel: string;
    uploadProofHint: string;
    compressedInfo: string;
    goldenHourActive: string;
    lateWindowActive: string;
    submitBtn: string;
    updateBtn: string;
    ptsBreakdownTitle: string;
    basePassRow: string;
    tierBonusRow: string;
    breakthroughRow: string;
    goldenHourRow: string;
    teamBonusRow: string;
    weeklyStreakRow: string;
    badgeUnlockRow: string;
    penaltyRow: string;
    shieldProtectedNote: string;
    totalPtsLabel: string;
    exportPngBtn: string;
    shareResultBtn: string;
    teamProgressShort: string;
    quickAdd: string;
  };
  progress: {
    personalReport: string;
    viewWeek: string;
    viewMonth: string;
    viewYear: string;
    isoWeekLabel: string;
    totalSteps: string;
    avgDaily: string;
    totalPts: string;
    currentStreak: string;
    daysUnit: string;
    badgesTitle: string;
    badgesSubtitle: string;
    unlockedCount: string;
    unlocked: string;
    locked: string;
    shareChart: string;
  };
  feed: {
    teamOverview: string;
    resetMidnightNote: string;
    teamBonusUnlocked: string;
    teamBonusNeeded: string;
    seasonRoadmap: string;
    seasons: Record<
      SeasonId,
      {
        dateTag: string;
        title: string;
        subtitle: string;
        desc: string;
      }
    >;
    squadBattleTitle: string;
    squadCyan: string;
    squadMagenta: string;
    squadGreen: string;
    buddyPairsTitle: string;
    deployShieldBtn: string;
    shieldActiveLabel: string;
    shieldsLeft: string;
    liveActivityTitle: string;
    honorsTitle: string;
    honors: {
      mvp: { title: string; subtitle: string };
      endurance: { title: string; subtitle: string };
      comeback: { title: string; subtitle: string };
      inspiration: { title: string; subtitle: string };
    };
    leaderboardTitle: string;
    filterAll: string;
    shareSlogan: string;
    shareZalo: string;
    shareTeams: string;
    stepSubmittedText: string;
    badgeUnlockedText: string;
    momentPostedText: string;
    shieldSavedText: string;
    memberJoinedText: string;
  };
  moments: {
    title: string;
    subtitle: string;
    newMomentBtn: string;
    captionPlaceholder: string;
    locationPlaceholder: string;
    stepsTagLabel: string;
    postBtn: string;
    cancelBtn: string;
    uploadPhoto: string;
    weekendTitle: string;
    weatherMatched: string;
    rsvpJoin: string;
    rsvpJoined: string;
    likesLabel: string;
    meetups: {
      nice: { title: string; time: string; place: string; desc: string };
      heat: { title: string; time: string; place: string; desc: string };
      rain: { title: string; time: string; place: string; desc: string };
    };
  };
  modals: {
    registerTitle: string;
    registerSubtitle: string;
    avatarLabel: string;
    changeAvatar: string;
    displayNameLabel: string;
    displayNamePlaceholder: string;
    week1CapacityLabel: string;
    minStepsNote: string;
    selectTierLabel: string;
    selectSquadLabel: string;
    createAccBtn: string;
    tierModalTitle: string;
    tierModalSubtitle: string;
    saveTierBtn: string;
    adminTitle: string;
    adminSubtitle: string;
    switchActiveUser: string;
    weatherSimulator: string;
    simLive: string;
    simNice: string;
    simRain: string;
    simHeat: string;
    triggerMidnightReset: string;
    restoreDemoData: string;
    shareModalTitle: string;
    copyForZalo: string;
    copyForTeams: string;
    copiedSuccess: string;
    downloadCardPng: string;
    close: string;
  };
  badges: Record<string, { name: string; desc: string }>;
  onboarding: {
    welcomeTitle: string;
    welcomeSubtitle: string;
    gateNotice: string;
    step1Title: string;
    step2Title: string;
    step3Title: string;
    quickPresetsLabel: string;
    growthSliderLabel: string;
    previewTitle: string;
    week1TargetLabel: string;
    todayWeatherTargetLabel: string;
    unlocksTitle: string;
    unlockItems: string[];
    completeBtn: string;
    savingBtn: string;
    returningToggle: string;
    returningHint: string;
    selectExistingBtn: string;
    googleSyncLabel: string;
    googleSyncDesc: string;
    nameRequiredErr: string;
    minStepsErr: string;
    logoutToOnboarding: string;
  };
  newWeekBanner: {
    title: string;
    keptPrefix: string;
    changeTierBtn: string;
    keepTierBtn: string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  VN: {
    slogan: 'You Never Walk Alone',
    weekPrefix: 'W',
    tabs: {
      today: 'Hôm Nay',
      progress: 'Tiến Độ',
      feed: 'Bảng Tin',
      moments: 'Khoảnh Khắc',
    },
    header: {
      addMember: 'Thêm thành viên',
      selectTier: 'Chọn Hệ tuần',
      admin: 'Admin (Alex)',
    },
    tiers: {
      chill: {
        name: 'Chill Guy',
        range: '0% – +2%',
        desc: 'Giữ nhịp nhẹ nhàng, tạo thói quen đều đặn mỗi ngày.',
        bonusLabel: '+1 PTS/ngày PASS',
      },
      wellness: {
        name: 'Dưỡng Sinh',
        range: '+3% – +4%',
        desc: 'Tăng trưởng êm ái, bền bỉ cho sức khỏe tim mạch.',
        bonusLabel: '+2 PTS/ngày PASS',
      },
      standard: {
        name: 'Tiêu Chuẩn',
        range: '+5% – +6%',
        desc: 'Nhịp độ cân bằng chuẩn Wacom, chinh phục mục tiêu đều.',
        bonusLabel: '+3 PTS/ngày PASS',
      },
      warrior: {
        name: 'Chiến Thần',
        range: '+7% – +10%',
        desc: 'Bứt phá giới hạn tối đa, săn điểm thưởng cao nhất.',
        bonusLabel: '+4 PTS/ngày PASS',
      },
    },
    weather: {
      gpsWeather: 'Thời tiết TP. Bắc Ninh',
      localTime: 'Giờ TP. Bắc Ninh (GMT+7)',
      resetIn: 'Reset sau',
      rainCondition: 'Trời có mưa',
      heatCondition: 'Nắng nóng >35°C',
      niceCondition: 'Trời mát thuận lợi',
      adverseNote: 'Thông tin thời tiết tham khảo · Không làm thay đổi Mục Tiêu Hôm Nay',
      niceNote: 'Thời tiết TP. Bắc Ninh lý tưởng để ra ngoài đi bộ & gắn kết cùng team',
      refreshGps: 'Cập nhật thời tiết Bắc Ninh',
      todayTarget: 'Mục Tiêu Hôm Nay',
      baseCapacity: 'Step Base',
      weatherAdjust: 'Công thức chuẩn',
      stepsUnit: 'bước',
    },
    today: {
      yourProgress: 'Tiến độ hôm nay',
      passedStatus: 'ĐÃ PASS MỤC TIÊU',
      inProgressStatus: 'Đang chinh phục',
      remainingSteps: 'Còn thiếu',
      exceededBy: 'Vượt mục tiêu',
      submitHeading: 'Nộp số bước & ảnh bằng chứng',
      stepsInputLabel: 'Số bước chân hôm nay',
      proofPhotoLabel: 'Ảnh bằng chứng (tự nén 640px <80KB)',
      uploadProofHint: 'Chọn ảnh màn hình đồng hồ / app đếm bước',
      compressedInfo: 'Đã nén tự động',
      goldenHourActive: 'Giờ Vàng (< 20:00): PASS được thưởng +2 PTS',
      lateWindowActive: 'Khung nộp bổ sung (20:00 – 23:59): Không tính Giờ Vàng',
      submitBtn: 'Nộp bước ngay',
      updateBtn: 'Cập nhật số bước',
      ptsBreakdownTitle: 'Chi tiết điểm PTS hôm nay',
      basePassRow: 'Đạt ≥ 100% mục tiêu (PASS)',
      tierBonusRow: 'Thưởng Hệ thi đấu',
      breakthroughRow: 'Điểm Bứt Phá (+2 mỗi +20%, tối đa +6)',
      goldenHourRow: 'Thưởng Giờ Vàng (< 20:00)',
      teamBonusRow: 'Team Bonus (≥ 80% cả nhóm PASS)',
      weeklyStreakRow: 'Chuỗi tuần 7/7 PASS',
      badgeUnlockRow: 'Mở khóa Huy hiệu Wacom (+15/huy hiệu)',
      penaltyRow: 'Phạt bỏ trống 2 ngày liên tiếp',
      shieldProtectedNote: 'Đã được Khiên Cứu Bồ bảo vệ (-0 PTS)',
      totalPtsLabel: 'Tổng PTS nhận được',
      exportPngBtn: 'Xuất Thẻ Thành Tích .PNG',
      shareResultBtn: 'Chia sẻ Zalo / Teams',
      teamProgressShort: 'Nhóm PASS hôm nay',
      quickAdd: 'Cộng nhanh',
    },
    progress: {
      personalReport: 'Báo cáo bước chân cá nhân',
      viewWeek: 'Tuần (W1–W52)',
      viewMonth: 'Tháng',
      viewYear: 'Năm',
      isoWeekLabel: 'Tuần ISO hiện tại',
      totalSteps: 'Tổng bước chân',
      avgDaily: 'Trung bình/ngày',
      totalPts: 'Tổng điểm tích lũy',
      currentStreak: 'Chuỗi PASS liên tiếp',
      daysUnit: 'ngày',
      badgesTitle: 'Bộ sưu tập 12 Huy hiệu Wacom',
      badgesSubtitle: 'Mỗi huy hiệu mở khóa cộng ngay +15 PTS vào bảng tổng sắp',
      unlockedCount: 'Đã mở khóa',
      unlocked: 'Đã đạt',
      locked: 'Chưa mở',
      shareChart: 'Share biểu đồ',
    },
    feed: {
      teamOverview: 'Tổng quan bước chân cả nhóm',
      resetMidnightNote: 'Tự động reset lúc 00:00 theo giờ TP. Bắc Ninh (GMT+7)',
      teamBonusUnlocked: 'ĐÃ KÍCH HOẠT TEAM BONUS (+3 PTS/người)',
      teamBonusNeeded: 'Cần thêm thành viên PASS để chạm mốc 80%',
      seasonRoadmap: 'Lộ trình 3 Season Wacom',
      seasons: {
        season0: {
          dateTag: 'T12/2026',
          title: 'Season 0: Trial (Lớp 1)',
          subtitle: 'Khởi động & xây thói quen cá nhân',
          desc: 'Làm quen công thức Step Base × (1 + %Hệ), AI OCR kiểm chứng ảnh và duy trì chuỗi PASS đầu tiên cùng anh em Wacom tại TP. Bắc Ninh.',
        },
        season1: {
          dateTag: 'T01/2027',
          title: 'Season 1: Squad Battle',
          subtitle: 'Đại chiến 3 đội màu Cyan · Magenta · Green',
          desc: 'Chia 3 màu mực đặc trưng của Wacom thi đua tổng điểm và tỷ lệ PASS đồng đội mỗi tuần.',
        },
        season2: {
          dateTag: 'T02/2027',
          title: 'Season 2: Khiên Cứu Bồ & Cặp Đôi',
          subtitle: 'Ghép cặp đồng hành & bảo vệ chuỗi',
          desc: 'Mỗi thành viên ghép cặp Buddy. Khi đồng đội bận rộn, bạn có thể bật Khiên Cứu Bồ xóa phạt -5 PTS.',
        },
      },
      squadBattleTitle: 'Bảng chiến sự 3 Squad Wacom',
      squadCyan: 'Squad Cyan',
      squadMagenta: 'Squad Magenta',
      squadGreen: 'Squad Green',
      buddyPairsTitle: 'Cặp đôi đồng hành & Khiên Cứu Bồ',
      deployShieldBtn: 'Bật Khiên Cứu Bồ',
      shieldActiveLabel: 'Khiên đang bảo vệ',
      shieldsLeft: 'khiên còn lại',
      liveActivityTitle: 'Luồng cập nhật trực tiếp',
      honorsTitle: '4 Hạng Mục Vinh Danh',
      honors: {
        mvp: { title: 'MVP Tổng Điểm', subtitle: 'Dẫn đầu tổng điểm PTS' },
        endurance: { title: 'Chiến Binh Bền Bỉ', subtitle: 'Chuỗi ngày PASS dài nhất' },
        comeback: { title: 'Cú Lội Ngược Dòng', subtitle: 'Tỷ lệ vượt mục tiêu cao nhất' },
        inspiration: { title: 'Người Truyền Cảm Hứng', subtitle: 'Nhiều tim Khoảnh Khắc nhất' },
      },
      leaderboardTitle: 'Bảng xếp hạng đa tầng',
      filterAll: 'Tất cả',
      shareSlogan: 'Share Slogan',
      shareZalo: 'Share Zalo',
      shareTeams: 'Share Teams',
      stepSubmittedText: 'vừa nộp',
      badgeUnlockedText: 'mở khóa huy hiệu',
      momentPostedText: 'vừa đăng khoảnh khắc mới',
      shieldSavedText: 'đã bật Khiên Cứu Bồ bảo vệ',
      memberJoinedText: 'gia nhập The Walking Wacom',
    },
    moments: {
      title: 'Khoảnh Khắc Đường Chạy',
      subtitle: 'Chia sẻ khung cảnh bước chân đẹp nhất & rủ đồng đội đi bộ cuối tuần',
      newMomentBtn: 'Đăng ảnh mới',
      captionPlaceholder: 'Cảm xúc trên cung đường hôm nay của bạn...',
      locationPlaceholder: 'Địa điểm (VD: Hồ Điều Hòa Văn Miếu, TP. Bắc Ninh)',
      stepsTagLabel: 'Số bước đi kèm',
      postBtn: 'Đăng lên tường',
      cancelBtn: 'Hủy',
      uploadPhoto: 'Tải ảnh phong cảnh (tự nén 600px ~55KB)',
      weekendTitle: 'Gợi ý kèo đi bộ & ăn nhậu cuối tuần · TP. Bắc Ninh',
      weatherMatched: 'Theo thời tiết TP. Bắc Ninh',
      rsvpJoin: 'Chốt kèo đi chung',
      rsvpJoined: 'Đã tham gia kèo',
      likesLabel: 'lượt thích',
      meetups: {
        nice: {
          title: 'Đi bộ 5km Hồ Điều Hòa Văn Miếu & Cà Phê Phố Nguyễn Gia Thiều',
          time: 'Thứ 7 · 06:30 – 09:00',
          place: 'Hồ Điều Hòa Văn Miếu → Phố Nguyễn Gia Thiều, TP. Bắc Ninh',
          desc: 'Trời Bắc Ninh đẹp lý tưởng! Cả hội dạo quanh Hồ Điều Hòa Văn Miếu đón gió sớm, check-in nhóm rồi kéo qua Phố Nguyễn Gia Thiều cà phê & ăn sáng gắn kết.',
        },
        heat: {
          title: 'Dạo mát chiều Công Viên Nguyễn Văn Cừ & Kèo Bia Hơi Kinh Bắc',
          time: 'Chủ Nhật · 17:30 – 20:30',
          place: 'Công viên Nguyễn Văn Cừ → Khu ẩm thực Kinh Bắc, TP. Bắc Ninh',
          desc: 'Tránh nắng gắt ban ngày, anh em tập trung đi bộ dưới tán cây mát Công viên Nguyễn Văn Cừ lúc hoàng hôn rồi làm kèo ăn nhậu giải nhiệt tại Kinh Bắc.',
        },
        rain: {
          title: 'Kèo Lẩu Nóng / Cà Phê Ấm Áp Phố Nguyễn Gia Thiều & Đi Bộ Có Mái Che',
          time: 'Thứ 7 · 18:00 – 20:30',
          place: 'Trung tâm Văn hóa Kinh Bắc & Phố Nguyễn Gia Thiều, TP. Bắc Ninh',
          desc: 'Trời Bắc Ninh có mưa vẫn gắn kết! Đi bộ nhẹ khu vực có mái che gần Kinh Bắc rồi tụ họp ăn lẩu nóng, cà phê trò chuyện cuối tuần.',
        },
      },
    },
    modals: {
      registerTitle: 'Lập Acc Siêu Tốc',
      registerSubtitle: 'Không cần mã mời — Tạo hồ sơ và tham gia bước chân ngay',
      avatarLabel: 'Ảnh đại diện (Avatar)',
      changeAvatar: 'Tải / đổi ảnh đại diện',
      displayNameLabel: 'Tên hiển thị',
      displayNamePlaceholder: 'VD: Minh Anh (Design)',
      week1CapacityLabel: 'Năng lực bước chân tuần đầu',
      minStepsNote: 'Tối thiểu 1.000 bước/ngày',
      selectTierLabel: 'Chọn 1 trong 4 Hệ thi đấu',
      selectSquadLabel: 'Chọn màu Squad (Season 1)',
      createAccBtn: 'Tạo tài khoản & Vào ngay',
      tierModalTitle: 'Chọn Hệ Thi Đấu Tuần',
      tierModalSubtitle: 'Áp dụng cho tuần ISO hiện tại, tự tính lại mục tiêu hôm nay',
      saveTierBtn: 'Xác nhận Hệ tuần',
      adminTitle: 'Bảng Điều Khiển Admin (Alex)',
      adminSubtitle: 'Chuyển tài khoản demo, kiểm thử thời tiết GPS và quản trị dữ liệu',
      switchActiveUser: 'Đổi thành viên đang trải nghiệm',
      weatherSimulator: 'Giả lập điều kiện thời tiết GPS (Demo nhanh)',
      simLive: 'GPS Thực (Open-Meteo)',
      simNice: 'Trời Đẹp (+5%)',
      simRain: 'Trời Mưa (-30%)',
      simHeat: 'Nắng >35°C (-30%)',
      triggerMidnightReset: 'Mô phỏng Reset 00:00 (Qua ngày mới)',
      restoreDemoData: 'Khôi phục dữ liệu mẫu 12 thành viên',
      shareModalTitle: 'Chia sẻ lên Zalo / Microsoft Teams',
      copyForZalo: 'Sao chép gửi Zalo',
      copyForTeams: 'Sao chép gửi Teams',
      copiedSuccess: 'Đã sao chép nội dung! Dán ngay vào Zalo hoặc Teams.',
      downloadCardPng: 'Tải Thẻ Thành Tích .PNG',
      close: 'Đóng',
    },
    badges: {
      first_step: { name: 'Nét Bút Khởi Đầu', desc: 'Hoàn thành ngày PASS đầu tiên cùng Wacom' },
      golden_walker: { name: 'Người Giữ Giờ Vàng', desc: 'Nộp bước PASS trước 20:00 giờ địa phương' },
      rain_dancer: { name: 'Vượt Mưa Không Ngại', desc: 'Đạt PASS trong ngày thời tiết có mưa' },
      sun_shield: { name: 'Chinh Phục Nắng Gắt', desc: 'Đạt PASS khi nhiệt độ ngoài trời > 35°C' },
      streak_7: { name: 'Chuỗi Vàng 7/7', desc: 'Đạt đủ 7/7 ngày PASS liên tiếp trong 1 tuần' },
      overdrive_160: { name: 'Bứt Phá 160%', desc: 'Vượt mức ≥ 160% mục tiêu ngày (+6 PTS tối đa)' },
      warrior_soul: { name: 'Tinh Thần Chiến Thần', desc: 'Đăng ký và PASS ở Hệ Chiến Thần (+7–10%)' },
      squad_pillar: { name: 'Trụ Cột Đồng Đội', desc: 'Cùng cả nhóm chạm mốc ≥ 80% PASS (Team Bonus)' },
      buddy_guardian: { name: 'Khiên Cứu Bồ', desc: 'Kích hoạt Khiên bảo vệ đồng đội Season 2' },
      trail_artist: { name: 'Nghệ Sĩ Đường Chạy', desc: 'Chia sẻ khoảnh khắc phong cảnh trên tab Moments' },
      ten_k_club: { name: 'Câu Lạc Bộ 10K', desc: 'Chinh phục ≥ 10.000 bước chân trong một ngày' },
      wacom_legend: { name: 'Huyền Thoại 52 Tuần', desc: 'Tích lũy trên 400 PTS trong hành trình năm' },
    },
    onboarding: {
      welcomeTitle: 'Thiết lập hồ sơ bước chân đầu tiên',
      welcomeSubtitle:
        'Nhập năng lực bước chân cơ bản và chốt mục tiêu tuần đầu tiên để mở khóa Trang chủ và toàn bộ tính năng cùng đội Wacom.',
      gateNotice: 'Hoàn thành 3 mục bên dưới để bắt đầu hành trình',
      step1Title: '01. Thông tin tài khoản',
      step2Title: '02. Năng lực bước chân cơ bản',
      step3Title: '03. Set up Target tuần đầu tiên',
      quickPresetsLabel: 'Chọn nhanh mức cơ bản',
      growthSliderLabel: 'Tỷ lệ tăng trưởng tuần đầu',
      previewTitle: 'Dự kiến mục tiêu tuần đầu',
      week1TargetLabel: 'Target chuẩn tuần đầu',
      todayWeatherTargetLabel: 'Mục Tiêu Hôm Nay (Minh bạch)',
      unlocksTitle: 'Mở khóa ngay sau khi hoàn tất',
      unlockItems: [
        'Tab Hôm Nay: Nộp bước chân, ảnh bằng chứng & xuất Thẻ .PNG',
        'Tab Tiến Độ: Biểu đồ W1–W52, Tháng/Năm & 12 Huy hiệu Wacom',
        'Tab Bảng Tin: Bảng xếp hạng cả đội & Lộ trình 3 Season',
        'Tab Khoảnh Khắc: Chia sẻ cung đường & chốt kèo cuối tuần',
      ],
      completeBtn: 'Hoàn tất thiết lập & Vào Trang Chủ',
      savingBtn: 'Đang lưu hồ sơ lên Cloud...',
      returningToggle: 'Đã có tài khoản từ trước? Chọn hồ sơ hoặc đăng nhập Google',
      returningHint: 'Chọn hồ sơ của bạn trên Cloud Firestore để tiếp tục ngay:',
      selectExistingBtn: 'Vào tài khoản này',
      googleSyncLabel: 'Liên kết Google (tùy chọn)',
      googleSyncDesc: 'Tự đồng bộ tài khoản nếu bạn mở app trên thiết bị khác',
      nameRequiredErr: 'Vui lòng nhập tên hiển thị (tối thiểu 2 ký tự).',
      minStepsErr: 'Năng lực bước chân cơ bản tối thiểu là 1.000 bước/ngày.',
      logoutToOnboarding: 'Quay lại màn hình Lập Acc (Người mới)',
    },
    newWeekBanner: {
      title: 'Chào tuần mới',
      keptPrefix: 'Hệ tuần trước đang được giữ nguyên:',
      changeTierBtn: 'Đổi Hệ tuần',
      keepTierBtn: 'Giữ Hệ hiện tại',
    },
  },
  EN: {
    slogan: 'You Never Walk Alone',
    weekPrefix: 'W',
    tabs: {
      today: 'Today',
      progress: 'Progress',
      feed: 'Feed',
      moments: 'Moments',
    },
    header: {
      addMember: 'Add Member',
      selectTier: 'Weekly Tier',
      admin: 'Admin (Alex)',
    },
    tiers: {
      chill: {
        name: 'Chill Guy',
        range: '0% – +2%',
        desc: 'Easy pace to build an effortless daily walking habit.',
        bonusLabel: '+1 PTS/PASS day',
      },
      wellness: {
        name: 'Wellness',
        range: '+3% – +4%',
        desc: 'Gentle progression for sustainable daily energy.',
        bonusLabel: '+2 PTS/PASS day',
      },
      standard: {
        name: 'Standard',
        range: '+5% – +6%',
        desc: 'Balanced Wacom rhythm for consistent weekly gains.',
        bonusLabel: '+3 PTS/PASS day',
      },
      warrior: {
        name: 'Warrior',
        range: '+7% – +10%',
        desc: 'Push peak intensity for maximum daily tier points.',
        bonusLabel: '+4 PTS/PASS day',
      },
    },
    weather: {
      gpsWeather: 'TP. Bắc Ninh Weather',
      localTime: 'TP. Bắc Ninh Time (GMT+7)',
      resetIn: 'Resets in',
      rainCondition: 'Rainy',
      heatCondition: 'Hot >35°C',
      niceCondition: 'Clear & Pleasant',
      adverseNote: 'Informational weather only · Does not change daily step target',
      niceNote: 'Great TP. Bắc Ninh weather for an outdoor walk & team coffee',
      refreshGps: 'Refresh Bắc Ninh Weather',
      todayTarget: "Today's Target",
      baseCapacity: 'Step Base',
      weatherAdjust: 'Standard Formula',
      stepsUnit: 'steps',
    },
    today: {
      yourProgress: "Today's Progress",
      passedStatus: 'TARGET PASSED',
      inProgressStatus: 'In Progress',
      remainingSteps: 'Remaining',
      exceededBy: 'Exceeded by',
      submitHeading: 'Log Steps & Proof Photo',
      stepsInputLabel: "Today's Step Count",
      proofPhotoLabel: 'Proof Photo (auto-compressed 640px <80KB)',
      uploadProofHint: 'Upload step tracker screenshot or walk photo',
      compressedInfo: 'Auto-compressed',
      goldenHourActive: 'Golden Hour (< 20:00): PASS earns +2 PTS',
      lateWindowActive: 'Late Window (20:00 – 23:59): Still counts, no Golden Hour',
      submitBtn: 'Submit Steps',
      updateBtn: 'Update Steps',
      ptsBreakdownTitle: "Today's PTS Breakdown",
      basePassRow: 'Reach ≥ 100% Target (PASS)',
      tierBonusRow: 'Tier Bonus',
      breakthroughRow: 'Breakthrough (+2 per +20%, max +6)',
      goldenHourRow: 'Golden Hour Bonus (< 20:00)',
      teamBonusRow: 'Team Bonus (≥ 80% team PASS)',
      weeklyStreakRow: '7/7 Weekly Streak PASS',
      badgeUnlockRow: 'Wacom Badge Unlock (+15/badge)',
      penaltyRow: '2-Day Consecutive Miss Penalty',
      shieldProtectedNote: 'Protected by Buddy Shield (-0 PTS)',
      totalPtsLabel: 'Total PTS Earned',
      exportPngBtn: 'Export Achievement .PNG',
      shareResultBtn: 'Share Zalo / Teams',
      teamProgressShort: 'Team PASS Today',
      quickAdd: 'Quick Add',
    },
    progress: {
      personalReport: 'Personal Step Report',
      viewWeek: 'Week (W1–W52)',
      viewMonth: 'Month',
      viewYear: 'Year',
      isoWeekLabel: 'Current ISO Week',
      totalSteps: 'Total Steps',
      avgDaily: 'Daily Avg',
      totalPts: 'Cumulative PTS',
      currentStreak: 'PASS Streak',
      daysUnit: 'days',
      badgesTitle: '12 Wacom Badges Collection',
      badgesSubtitle: 'Each unlocked badge awards +15 PTS instantly',
      unlockedCount: 'Unlocked',
      unlocked: 'Unlocked',
      locked: 'Locked',
      shareChart: 'Share Chart',
    },
    feed: {
      teamOverview: 'Team Daily Overview',
      resetMidnightNote: 'Auto-resets at 00:00 GPS local timezone',
      teamBonusUnlocked: 'TEAM BONUS ACTIVE (+3 PTS/member)',
      teamBonusNeeded: 'More PASS members needed to reach 80%',
      seasonRoadmap: '3-Season Roadmap',
      seasons: {
        season0: {
          dateTag: 'Dec 2026',
          title: 'Season 0: Trial (Layer 1)',
          subtitle: 'Foundation & daily consistency',
          desc: 'Master GPS weather targets, scoring rules, and build your first daily streak with 12 pioneer walkers.',
        },
        season1: {
          dateTag: 'Jan 2027',
          title: 'Season 1: Squad Battle',
          subtitle: 'Cyan · Magenta · Green 3-Color Clash',
          desc: 'Compete across three iconic Wacom ink squads in weekly total points and team pass rates.',
        },
        season2: {
          dateTag: 'Feb 2027',
          title: 'Season 2: Buddy Shield & Pairs',
          subtitle: 'Partner accountability & streak shields',
          desc: 'Pair up in duos. Deploy a Guardian Shield to protect your partner from a -5 PTS missed-day penalty.',
        },
      },
      squadBattleTitle: '3-Color Wacom Squad Standings',
      squadCyan: 'Cyan Squad',
      squadMagenta: 'Magenta Squad',
      squadGreen: 'Green Squad',
      buddyPairsTitle: 'Buddy Pairs & Guardian Shields',
      deployShieldBtn: 'Deploy Shield',
      shieldActiveLabel: 'Shield Active',
      shieldsLeft: 'shields left',
      liveActivityTitle: 'Live Activity Stream',
      honorsTitle: '4 Hall of Honors Awards',
      honors: {
        mvp: { title: 'Total PTS MVP', subtitle: 'Highest cumulative points' },
        endurance: { title: 'Endurance Warrior', subtitle: 'Longest active PASS streak' },
        comeback: { title: 'Ultimate Comeback', subtitle: 'Highest single-day % surge' },
        inspiration: { title: 'Team Inspiration', subtitle: 'Most Moments hearts received' },
      },
      leaderboardTitle: 'Multi-Tier Leaderboard',
      filterAll: 'All',
      shareSlogan: 'Share Slogan',
      shareZalo: 'Share Zalo',
      shareTeams: 'Share Teams',
      stepSubmittedText: 'logged',
      badgeUnlockedText: 'unlocked badge',
      momentPostedText: 'shared a new trail moment',
      shieldSavedText: 'deployed Guardian Shield for',
      memberJoinedText: 'joined The Walking Wacom',
    },
    moments: {
      title: 'Trail Moments',
      subtitle: 'Share your scenic routes and plan weather-matched weekend walks',
      newMomentBtn: 'Post Moment',
      captionPlaceholder: 'Share a story from your walk today...',
      locationPlaceholder: 'Location (e.g. Van Mieu Lake, Bac Ninh)',
      stepsTagLabel: 'Steps tag',
      postBtn: 'Publish Moment',
      cancelBtn: 'Cancel',
      uploadPhoto: 'Upload scenic photo (auto-compressed 600px ~55KB)',
      weekendTitle: 'TP. Bắc Ninh Weekend Walk & Hangout Ideas',
      weatherMatched: 'TP. Bắc Ninh Live Weather',
      rsvpJoin: 'Join Meetup',
      rsvpJoined: 'Joined',
      likesLabel: 'likes',
      meetups: {
        nice: {
          title: '5K Van Mieu Lake Walk & Nguyen Gia Thieu Coffee',
          time: 'Sat · 06:30 – 09:00',
          place: 'Hồ Điều Hòa Văn Miếu → Phố Nguyễn Gia Thiều, TP. Bắc Ninh',
          desc: 'Crisp Bac Ninh morning! Loop Van Mieu Regulating Lake together then head to Nguyen Gia Thieu Street for coffee & breakfast.',
        },
        heat: {
          title: 'Nguyen Van Cu Park Sunset Stroll & Kinh Bac Dinner',
          time: 'Sun · 17:30 – 20:30',
          place: 'Công viên Nguyễn Văn Cừ → Kinh Bắc, TP. Bắc Ninh',
          desc: 'Skip the midday heat with a breezy sunset loop at Nguyen Van Cu Park followed by chilled drinks & dinner in Kinh Bac.',
        },
        rain: {
          title: 'Kinh Bac Covered Walk & Warm Hotpot on Nguyen Gia Thieu',
          time: 'Sat · 18:00 – 20:30',
          place: 'Trung tâm Văn hóa Kinh Bắc & Phố Nguyễn Gia Thiều, TP. Bắc Ninh',
          desc: 'Rainy day bonding in Bac Ninh! Easy covered walk near Kinh Bac followed by warm hotpot & coffee with the team.',
        },
      },
    },
    modals: {
      registerTitle: 'Express Sign-Up',
      registerSubtitle: 'No invite code needed — create your profile and start walking',
      avatarLabel: 'Profile Avatar',
      changeAvatar: 'Upload / Change Avatar',
      displayNameLabel: 'Display Name',
      displayNamePlaceholder: 'e.g. Alex Truong (Design)',
      week1CapacityLabel: 'Week 1 Base Step Capacity',
      minStepsNote: 'Minimum 1,000 steps/day',
      selectTierLabel: 'Choose 1 of 4 Competitive Tiers',
      selectSquadLabel: 'Select Wacom Squad (Season 1)',
      createAccBtn: 'Create Profile & Join',
      tierModalTitle: 'Select Weekly Tier',
      tierModalSubtitle: "Updates your current ISO week tier and recalculates today's target",
      saveTierBtn: 'Save Weekly Tier',
      adminTitle: 'Admin Console (Alex)',
      adminSubtitle: 'Switch demo member, simulate GPS weather, and manage season data',
      switchActiveUser: 'Switch Active Member',
      weatherSimulator: 'GPS Weather Override (Quick Test)',
      simLive: 'Live GPS (Open-Meteo)',
      simNice: 'Clear (+5%)',
      simRain: 'Rainy (-30%)',
      simHeat: 'Heat >35°C (-30%)',
      triggerMidnightReset: 'Simulate 00:00 Daily Reset',
      restoreDemoData: 'Reset 12-Member Sample Data',
      shareModalTitle: 'Share to Zalo / Microsoft Teams',
      copyForZalo: 'Copy for Zalo',
      copyForTeams: 'Copy for Teams',
      copiedSuccess: 'Copied! Paste directly into Zalo or Microsoft Teams.',
      downloadCardPng: 'Download Achievement .PNG',
      close: 'Close',
    },
    badges: {
      first_step: { name: 'First Sketch Stroke', desc: 'Complete your first PASS day with Wacom' },
      golden_walker: { name: 'Golden Hour Keeper', desc: 'Submit a PASS log before 20:00 local time' },
      rain_dancer: { name: 'Rain Trail Walker', desc: 'Hit PASS on a rainy GPS weather day' },
      sun_shield: { name: 'Solar Challenger', desc: 'Hit PASS when temperature exceeds 35°C' },
      streak_7: { name: 'Perfect 7/7 Streak', desc: 'Achieve 7 consecutive PASS days in a week' },
      overdrive_160: { name: '160% Overdrive', desc: 'Reach ≥ 160% of daily target (+6 max breakthrough)' },
      warrior_soul: { name: 'Warrior Spirit', desc: 'Compete and PASS in the Warrior tier (+7–10%)' },
      squad_pillar: { name: 'Team Pillar', desc: 'Contribute to an ≥ 80% Team Bonus day' },
      buddy_guardian: { name: 'Buddy Guardian', desc: 'Deploy a Guardian Shield in Season 2' },
      trail_artist: { name: 'Trail Storyteller', desc: 'Post a scenic walk photo in Moments' },
      ten_k_club: { name: '10K Step Club', desc: 'Log 10,000+ steps in a single day' },
      wacom_legend: { name: '52-Week Legend', desc: 'Accumulate 400+ total PTS across the year' },
    },
    onboarding: {
      welcomeTitle: 'Set up your walker profile',
      welcomeSubtitle:
        'Enter your baseline walking capacity and lock in your Week 1 target to unlock the Home dashboard and all team features.',
      gateNotice: 'Complete these 3 setup steps to enter the app',
      step1Title: '01. Account Profile',
      step2Title: '02. Baseline Daily Step Capacity',
      step3Title: '03. Set Up Week 1 Target',
      quickPresetsLabel: 'Quick baseline presets',
      growthSliderLabel: 'Week 1 target growth rate',
      previewTitle: 'Your Week 1 Target Preview',
      week1TargetLabel: 'Week 1 base target',
      todayWeatherTargetLabel: "Today's target (with GPS weather)",
      unlocksTitle: 'Unlocks immediately after setup',
      unlockItems: [
        'Today Tab: Log steps, proof photos & export Achievement .PNG',
        'Progress Tab: W1–W52 charts, Monthly/Yearly reports & 12 Badges',
        'Feed Tab: Live team bar chart, leaderboard & 3-Season roadmap',
        'Moments Tab: Scenic trail gallery & weather-matched meetups',
      ],
      completeBtn: 'Complete Setup & Enter Home',
      savingBtn: 'Saving profile to Cloud...',
      returningToggle: 'Already have an account? Sign in with Google or select profile',
      returningHint: 'Pick your existing Cloud Firestore profile to continue:',
      selectExistingBtn: 'Enter as this member',
      googleSyncLabel: 'Link Google Account (optional)',
      googleSyncDesc: 'Sync your profile seamlessly across devices',
      nameRequiredErr: 'Please enter a display name (at least 2 characters).',
      minStepsErr: 'Baseline step capacity must be at least 1,000 steps/day.',
      logoutToOnboarding: 'Sign out to New User Setup Screen',
    },
    newWeekBanner: {
      title: 'Welcome to new week',
      keptPrefix: 'Your previous tier is kept active:',
      changeTierBtn: 'Change Tier',
      keepTierBtn: 'Keep Current',
    },
  },
  ZH: {
    slogan: 'You Never Walk Alone',
    weekPrefix: 'W',
    tabs: {
      today: '今日',
      progress: '进度',
      feed: '动态',
      moments: '瞬间',
    },
    header: {
      addMember: '添加成员',
      selectTier: '选择周等级',
      admin: '管理 (Alex)',
    },
    tiers: {
      chill: {
        name: '佛系漫步',
        range: '0% – +2%',
        desc: '轻松保持节奏，养成每日步行好习惯。',
        bonusLabel: '+1 PTS/达标日',
      },
      wellness: {
        name: '养生健走',
        range: '+3% – +4%',
        desc: '温和稳步提升，持续增强心肺活力。',
        bonusLabel: '+2 PTS/达标日',
      },
      standard: {
        name: '标准进阶',
        range: '+5% – +6%',
        desc: 'Wacom 平衡节奏，稳健达成每周目标。',
        bonusLabel: '+3 PTS/达标日',
      },
      warrior: {
        name: '战神突破',
        range: '+7% – +10%',
        desc: '挑战极限增量，赢取最高每日等级加成。',
        bonusLabel: '+4 PTS/达标日',
      },
    },
    weather: {
      gpsWeather: '北宁市天气',
      localTime: '北宁市时间 (GMT+7)',
      resetIn: '距离重置',
      rainCondition: '降雨天气',
      heatCondition: '高温 >35°C',
      niceCondition: '天气晴好',
      adverseNote: '天气仅供参考 · 不影响今日固定步数目标',
      niceNote: '北宁天气宜人，适合一起散步与周末聚餐',
      refreshGps: '刷新北宁天气',
      todayTarget: '今日步数目标',
      baseCapacity: '基础步数',
      weatherAdjust: '标准公式',
      stepsUnit: '步',
    },
    today: {
      yourProgress: '今日完成度',
      passedStatus: '今日已达标 PASS',
      inProgressStatus: '进行中',
      remainingSteps: '还差',
      exceededBy: '已超出',
      submitHeading: '提交步数与凭证照片',
      stepsInputLabel: '今日步数',
      proofPhotoLabel: '凭证照片（自动压缩至 640px <80KB）',
      uploadProofHint: '上传计步截图或徒步风景照',
      compressedInfo: '已自动压缩',
      goldenHourActive: '黄金时段 (< 20:00)：达标额外 +2 PTS',
      lateWindowActive: '补交时段 (20:00 – 23:59)：正常计分，无黄金加成',
      submitBtn: '立即提交步数',
      updateBtn: '更新今日步数',
      ptsBreakdownTitle: '今日积分明细',
      basePassRow: '达成 ≥ 100% 目标 (PASS)',
      tierBonusRow: '竞速等级奖励',
      breakthroughRow: '突破奖励（每超 +20% 得 +2，上限 +6）',
      goldenHourRow: '黄金时段奖励 (< 20:00)',
      teamBonusRow: '团队奖励（≥ 80% 成员达标）',
      weeklyStreakRow: '全周 7/7 连续达标',
      badgeUnlockRow: '解锁 Wacom 徽章 (+15/枚)',
      penaltyRow: '连续 2 天缺席扣分',
      shieldProtectedNote: '已由护盾保护 (-0 PTS)',
      totalPtsLabel: '今日总计积分',
      exportPngBtn: '导出成就卡片 .PNG',
      shareResultBtn: '分享至 Zalo / Teams',
      teamProgressShort: '今日团队达标',
      quickAdd: '快捷增加',
    },
    progress: {
      personalReport: '个人步数报表',
      viewWeek: '周 (W1–W52)',
      viewMonth: '月',
      viewYear: '年',
      isoWeekLabel: '当前 ISO 周数',
      totalSteps: '累计步数',
      avgDaily: '日均步数',
      totalPts: '累计总积分',
      currentStreak: '连续达标',
      daysUnit: '天',
      badgesTitle: '12 枚 Wacom 专属徽章',
      badgesSubtitle: '每解锁一枚徽章立得 +15 PTS',
      unlockedCount: '已解锁',
      unlocked: '已获得',
      locked: '未解锁',
      shareChart: '分享图表',
    },
    feed: {
      teamOverview: '团队今日步数总览',
      resetMidnightNote: '按 GPS 当地时区 00:00 自动清零',
      teamBonusUnlocked: '团队奖励已激活 (+3 PTS/人)',
      teamBonusNeeded: '距离 80% 团队达标线还需更多伙伴',
      seasonRoadmap: '3 赛季路线图',
      seasons: {
        season0: {
          dateTag: '2026年12月',
          title: 'Season 0: 试运行（第一阶段）',
          subtitle: '个人习惯养成与规则熟悉',
          desc: '12 位先锋成员共同熟悉 GPS 天气系数、积分规则并建立首个连胜记录。',
        },
        season1: {
          dateTag: '2027年01月',
          title: 'Season 1: 三色战队赛',
          subtitle: '青 Cyan · 品红 Magenta · 绿 Green 对决',
          desc: '以 Wacom 经典三原色分队，每周角逐战队总积分与团队达标率。',
        },
        season2: {
          dateTag: '2027年02月',
          title: 'Season 2: 搭档与护盾',
          subtitle: '双人结伴与守护护盾',
          desc: '两两结成步行搭档，伙伴忙碌时可开启守护护盾抵消 -5 PTS 缺席扣分。',
        },
      },
      squadBattleTitle: 'Wacom 三色战队战况',
      squadCyan: '青色战队 Cyan',
      squadMagenta: '品红战队 Magenta',
      squadGreen: '绿色战队 Green',
      buddyPairsTitle: '步行搭档与守护护盾',
      deployShieldBtn: '开启守护护盾',
      shieldActiveLabel: '护盾生效中',
      shieldsLeft: '剩余护盾',
      liveActivityTitle: '实时动态流',
      honorsTitle: '四大荣誉榜单',
      honors: {
        mvp: { title: '总积分 MVP', subtitle: '累计积分榜首' },
        endurance: { title: '毅力战士', subtitle: '最长连续 PASS 纪录' },
        comeback: { title: '逆袭之星', subtitle: '单日最高超额完成率' },
        inspiration: { title: '灵感领航员', subtitle: '瞬间墙获赞最多' },
      },
      leaderboardTitle: '多维排行榜',
      filterAll: '全部',
      shareSlogan: '分享口号',
      shareZalo: '分享 Zalo',
      shareTeams: '分享 Teams',
      stepSubmittedText: '刚提交了',
      badgeUnlockedText: '解锁了徽章',
      momentPostedText: '发布了新的路跑瞬间',
      shieldSavedText: '开启护盾保护了',
      memberJoinedText: '加入了 The Walking Wacom',
    },
    moments: {
      title: '步履瞬间墙',
      subtitle: '自由分享沿途风景，按天气相约周末团队健走',
      newMomentBtn: '发布照片',
      captionPlaceholder: '记录今天徒步路上的风景与心情...',
      locationPlaceholder: '地点（例：文庙调节湖，北宁市）',
      stepsTagLabel: '关联步数',
      postBtn: '立即发布',
      cancelBtn: '取消',
      uploadPhoto: '上传风景照（自动压缩 600px ~55KB）',
      weekendTitle: '北宁市周末步行与聚餐推荐',
      weatherMatched: '北宁市实时天气',
      rsvpJoin: '报名同行',
      rsvpJoined: '已报名',
      likesLabel: '次点赞',
      meetups: {
        nice: {
          title: '文庙调节湖 5KM 晨走 + 阮嘉韶街咖啡',
          time: '周六 · 06:30 – 09:00',
          place: 'Hồ Điều Hòa Văn Miếu → Phố Nguyễn Gia Thiều, TP. Bắc Ninh',
          desc: '北宁晴朗好天气！环文庙调节湖漫步 5 公里，随后到阮嘉韶街一起喝咖啡吃早茶。',
        },
        heat: {
          title: '阮文渠公园傍晚漫步 + 京北美食小聚',
          time: '周日 · 17:30 – 20:30',
          place: 'Công viên Nguyễn Văn Cừ → Kinh Bắc, TP. Bắc Ninh',
          desc: '避开午间烈日，傍晚在阮文渠公园树荫下打卡，结束后在京北聚餐畅聊。',
        },
        rain: {
          title: '京北文化中心遮雨漫步 + 阮嘉韶街热锅聚餐',
          time: '周六 · 18:00 – 20:30',
          place: 'Trung tâm Văn hóa Kinh Bắc & Phố Nguyễn Gia Thiều, TP. Bắc Ninh',
          desc: '下雨也不断联！在京北遮雨长廊轻松走步，随后到阮嘉韶街吃热锅喝咖啡。',
        },
      },
    },
    modals: {
      registerTitle: '极速创建账号',
      registerSubtitle: '无需邀请码 — 填写信息即刻开启步行挑战',
      avatarLabel: '个人头像',
      changeAvatar: '上传 / 更换头像',
      displayNameLabel: '显示名称',
      displayNamePlaceholder: '例：林晓明 (UI)',
      week1CapacityLabel: '首周基础步数能力',
      minStepsNote: '最低 1,000 步/天',
      selectTierLabel: '选择 4 大竞速等级之一',
      selectSquadLabel: '选择所属战队 (Season 1)',
      createAccBtn: '创建并立即加入',
      tierModalTitle: '选择本周竞速等级',
      tierModalSubtitle: '应用于当前 ISO 周，并实时更新今日目标',
      saveTierBtn: '保存周等级',
      adminTitle: '管理员面板 (Alex)',
      adminSubtitle: '切换体验成员、模拟天气条件与管理数据',
      switchActiveUser: '切换当前体验成员',
      weatherSimulator: 'GPS 天气模拟（快速演示）',
      simLive: '实时 GPS (Open-Meteo)',
      simNice: '晴好 (+5%)',
      simRain: '雨天 (-30%)',
      simHeat: '高温 >35°C (-30%)',
      triggerMidnightReset: '模拟 00:00 跨日重置',
      restoreDemoData: '恢复 12 位示例成员数据',
      shareModalTitle: '分享至 Zalo / Microsoft Teams',
      copyForZalo: '复制发送 Zalo',
      copyForTeams: '复制发送 Teams',
      copiedSuccess: '已复制文案！可直接粘贴至 Zalo 或 Teams。',
      downloadCardPng: '下载成就卡片 .PNG',
      close: '关闭',
    },
    badges: {
      first_step: { name: '初笔启程', desc: '完成在 Wacom 的首个 PASS 达标日' },
      golden_walker: { name: '黄金时段守护者', desc: '当地时间 20:00 前提交并达标' },
      rain_dancer: { name: '雨中行者', desc: '在降雨天气下坚持完成 PASS' },
      sun_shield: { name: '烈日先锋', desc: '在 >35°C 高温日成功达标' },
      streak_7: { name: '七日金链', desc: '单周达成 7/7 连续 PASS' },
      overdrive_160: { name: '160% 极限突破', desc: '单日完成率 ≥ 160% 拿满突破分' },
      warrior_soul: { name: '战神之魂', desc: '在战神等级 (+7–10%) 成功达标' },
      squad_pillar: { name: '团队支柱', desc: '与团队共同触发 ≥ 80% 团队奖励' },
      buddy_guardian: { name: '最佳护盾', desc: '在 Season 2 为搭档开启守护护盾' },
      trail_artist: { name: '路跑摄影师', desc: '在瞬间墙发布步履风景照片' },
      ten_k_club: { name: '万步俱乐部', desc: '单日行走达到 10,000 步以上' },
      wacom_legend: { name: '52 周传奇', desc: '年度累计积分突破 400 PTS' },
    },
    onboarding: {
      welcomeTitle: '创建您的专属步行档案',
      welcomeSubtitle:
        '填写基础步数能力并设定首周目标，完成初始化后即可进入主页并解锁全部团队功能。',
      gateNotice: '完成以下 3 项基础配置后即可开启挑战',
      step1Title: '01. 个人账号信息',
      step2Title: '02. 基础日步数能力',
      step3Title: '03. 设定首周目标 (Target)',
      quickPresetsLabel: '快捷选择基础步数',
      growthSliderLabel: '首周目标增幅',
      previewTitle: '首周目标实时预览',
      week1TargetLabel: '首周标准日目标',
      todayWeatherTargetLabel: '今日目标（已结合 GPS 天气）',
      unlocksTitle: '完成设置后立即解锁',
      unlockItems: [
        '今日页：提交步数、凭证照片并导出成就卡片 .PNG',
        '进度页：W1–W52 周报、月/年统计与 12 枚 Wacom 徽章',
        '动态页：团队实时柱状图、多维榜与 3 赛季路线图',
        '瞬间页：分享沿途风景与周末天气团建',
      ],
      completeBtn: '完成设置并进入主页',
      savingBtn: '正在同步至云端...',
      returningToggle: '已有账号？使用 Google 登录或选择已有档案',
      returningHint: '在云端成员列表中选择您的档案继续：',
      selectExistingBtn: '进入该账号',
      googleSyncLabel: '绑定 Google 账号（可选）',
      googleSyncDesc: '支持多设备自动同步个人数据',
      nameRequiredErr: '请输入显示名称（至少 2 个字符）。',
      minStepsErr: '基础步数能力最低为 1,000 步/天。',
      logoutToOnboarding: '退出并返回新用户注册引导页',
    },
    newWeekBanner: {
      title: '欢迎进入新一周',
      keptPrefix: '已自动沿用上周等级：',
      changeTierBtn: '调整周等级',
      keepTierBtn: '保持当前等级',
    },
  },
  JA: {
    slogan: 'You Never Walk Alone',
    weekPrefix: 'W',
    tabs: {
      today: '今日',
      progress: '進捗',
      feed: 'フィード',
      moments: 'モーメント',
    },
    header: {
      addMember: 'メンバー追加',
      selectTier: '週間クラス',
      admin: '管理 (Alex)',
    },
    tiers: {
      chill: {
        name: 'チルガイ',
        range: '0% – +2%',
        desc: '無理のないペースで毎日の歩行習慣を定着。',
        bonusLabel: '+1 PTS/PASS日',
      },
      wellness: {
        name: 'ウェルネス',
        range: '+3% – +4%',
        desc: '穏やかな伸び率で健やかなコンディション維持。',
        bonusLabel: '+2 PTS/PASS日',
      },
      standard: {
        name: 'スタンダード',
        range: '+5% – +6%',
        desc: 'Wacom標準のリズムで着実にステップアップ。',
        bonusLabel: '+3 PTS/PASS日',
      },
      warrior: {
        name: 'ウォーリアー',
        range: '+7% – +10%',
        desc: '限界へ挑み、最大のクラスボーナスを獲得。',
        bonusLabel: '+4 PTS/PASS日',
      },
    },
    weather: {
      gpsWeather: 'バクニン市の天気',
      localTime: 'バクニン現地時刻 (GMT+7)',
      resetIn: 'リセットまで',
      rainCondition: '雨天',
      heatCondition: '猛暑 >35°C',
      niceCondition: '晴れ・快適',
      adverseNote: '天気は参考表示のみ・本日の歩数目標は変更されません',
      niceNote: 'バクニンの気持ちよい天気！散歩や週末の親睦に最適',
      refreshGps: 'バクニン天気を更新',
      todayTarget: '本日の目標',
      baseCapacity: 'Step Base',
      weatherAdjust: '標準計算式',
      stepsUnit: '歩',
    },
    today: {
      yourProgress: '本日の進捗',
      passedStatus: '目標達成 PASS',
      inProgressStatus: 'チャレンジ中',
      remainingSteps: 'あと',
      exceededBy: '目標超過',
      submitHeading: '歩数と証明写真を提出',
      stepsInputLabel: '本日の歩数',
      proofPhotoLabel: '証明写真（自動圧縮 640px <80KB）',
      uploadProofHint: '歩数計スクショや散歩写真をアップロード',
      compressedInfo: '自動圧縮済み',
      goldenHourActive: 'ゴールデンタイム (< 20:00)：PASSで +2 PTS',
      lateWindowActive: '延長受付 (20:00 – 23:59)：記録可能（ゴールデン対象外）',
      submitBtn: '歩数を提出',
      updateBtn: '歩数を更新',
      ptsBreakdownTitle: '本日の獲得PTS内訳',
      basePassRow: '目標 ≥ 100% 達成 (PASS)',
      tierBonusRow: 'クラスボーナス',
      breakthroughRow: '突破ボーナス（+20%毎に +2、最大 +6）',
      goldenHourRow: 'ゴールデンタイム (< 20:00)',
      teamBonusRow: 'チームボーナス（80%以上PASS）',
      weeklyStreakRow: '週間 7/7 連続PASS',
      badgeUnlockRow: 'Wacomバッジ獲得 (+15/個)',
      penaltyRow: '2日連続未記録ペナルティ',
      shieldProtectedNote: 'バディシールドで保護済み (-0 PTS)',
      totalPtsLabel: '合計獲得 PTS',
      exportPngBtn: '実績カード .PNG 書き出し',
      shareResultBtn: 'Zalo / Teams で共有',
      teamProgressShort: '本日のチーム達成',
      quickAdd: 'クイック加算',
    },
    progress: {
      personalReport: '個人歩数レポート',
      viewWeek: '週 (W1–W52)',
      viewMonth: '月',
      viewYear: '年',
      isoWeekLabel: '現在のISO週',
      totalSteps: '合計歩数',
      avgDaily: '1日平均',
      totalPts: '累計ポイント',
      currentStreak: '連続PASS',
      daysUnit: '日',
      badgesTitle: 'Wacom 12種バッジコレクション',
      badgesSubtitle: 'バッジ解除ごとに +15 PTS を即時加算',
      unlockedCount: '獲得済み',
      unlocked: '獲得済',
      locked: '未獲得',
      shareChart: 'グラフを共有',
    },
    feed: {
      teamOverview: 'チーム全体デイリーチャート',
      resetMidnightNote: 'GPS現地タイムゾーン 00:00 に自動リセット',
      teamBonusUnlocked: 'チームボーナス発動中 (+3 PTS/人)',
      teamBonusNeeded: '80% 達成まであと少し',
      seasonRoadmap: '3シーズン・ロードマップ',
      seasons: {
        season0: {
          dateTag: '2026年12月',
          title: 'Season 0: トライアル (第1層)',
          subtitle: '習慣化とルール習得',
          desc: 'GPS天気補正と採点システムに慣れ、12名の初期メンバーで最初の連続記録を築きます。',
        },
        season1: {
          dateTag: '2027年01月',
          title: 'Season 1: スクワッドバトル',
          subtitle: 'Cyan · Magenta · Green 3色対抗戦',
          desc: 'Wacomを象徴する3カラーチームに分かれ、週間合計PTSと達成率を競います。',
        },
        season2: {
          dateTag: '2027年02月',
          title: 'Season 2: バディ＆守護シールド',
          subtitle: 'ペア伴走とペナルティ防御',
          desc: '2人1組のバディを結成。忙しい相棒をシールドで守り -5 PTS ペナルティを防ぎます。',
        },
      },
      squadBattleTitle: 'Wacom 3カラー対抗戦',
      squadCyan: 'Cyan チーム',
      squadMagenta: 'Magenta チーム',
      squadGreen: 'Green チーム',
      buddyPairsTitle: 'バディペア＆守護シールド',
      deployShieldBtn: 'シールド発動',
      shieldActiveLabel: 'シールド保護中',
      shieldsLeft: '残りシールド',
      liveActivityTitle: 'ライブアクティビティ',
      honorsTitle: '4部門アワード表彰',
      honors: {
        mvp: { title: '総合PTS MVP', subtitle: '累計ポイント首位' },
        endurance: { title: '継続の鉄人', subtitle: '最長PASSストリーク' },
        comeback: { title: '大逆転ブレイク', subtitle: '単日最高達成率' },
        inspiration: { title: 'インスピレーション賞', subtitle: 'モーメント最多いいね' },
      },
      leaderboardTitle: '多層ランキング',
      filterAll: '全員',
      shareSlogan: 'スローガン共有',
      shareZalo: 'Zalo共有',
      shareTeams: 'Teams共有',
      stepSubmittedText: 'が記録を提出',
      badgeUnlockedText: 'がバッジを獲得',
      momentPostedText: 'が新しい風景を投稿',
      shieldSavedText: 'がシールドで保護',
      memberJoinedText: 'が参加しました',
    },
    moments: {
      title: 'トレイル・モーメント',
      subtitle: '散歩道の風景を共有し、天気に合わせた週末ウォークを計画',
      newMomentBtn: '写真を投稿',
      captionPlaceholder: '今日の散歩道でのひとコマ...',
      locationPlaceholder: '場所（例：文廟調節湖・バクニン市）',
      stepsTagLabel: '歩数タグ',
      postBtn: '投稿する',
      cancelBtn: 'キャンセル',
      uploadPhoto: '風景写真をアップロード（600px ~55KB自動圧縮）',
      weekendTitle: 'バクニン市・週末ウォーク＆交流会提案',
      weatherMatched: 'バクニン市リアルタイム天気',
      rsvpJoin: '参加する',
      rsvpJoined: '参加予定',
      likesLabel: 'いいね',
      meetups: {
        nice: {
          title: '文廟調節湖 5km 朝ウォーク＆グエンザティエウ通りカフェ',
          time: '土曜 · 06:30 – 09:00',
          place: 'Hồ Điều Hòa Văn Miếu → Phố Nguyễn Gia Thiều, TP. Bắc Ninh',
          desc: '気持ちよいバクニンの朝！文廟調節湖を1周したあと、グエンザティエウ通りでコーヒー＆朝食会。',
        },
        heat: {
          title: 'グエンバンクー公園の夕涼みウォーク＆キンバック食事会',
          time: '日曜 · 17:30 – 20:30',
          place: 'Công viên Nguyễn Văn Cừ → Kinh Bắc, TP. Bắc Ninh',
          desc: '日中の暑さを避けて夕方の木陰コースを歩き、キンバックで乾杯＆交流会。',
        },
        rain: {
          title: 'キンバック屋根付きウォーク＆グエンザティエウ通り鍋会',
          time: '土曜 · 18:00 – 20:30',
          place: 'Trung tâm Văn hóa Kinh Bắc & Phố Nguyễn Gia Thiều, TP. Bắc Ninh',
          desc: '雨の日でも絆を深めよう！屋根付きエリアで軽く歩いた後、温かい鍋やカフェで語らいましょう。',
        },
      },
    },
    modals: {
      registerTitle: 'クイックアカウント登録',
      registerSubtitle: '招待コード不要 — すぐにプロフィールを作成して参加',
      avatarLabel: 'アバター画像',
      changeAvatar: '写真をアップロード / 変更',
      displayNameLabel: '表示名',
      displayNamePlaceholder: '例：Kenji Sato (Product)',
      week1CapacityLabel: '初週ベース歩数',
      minStepsNote: '最低 1,000 歩/日',
      selectTierLabel: '4つの競走クラスから選択',
      selectSquadLabel: '所属スクワッド (Season 1)',
      createAccBtn: '登録してすぐ開始',
      tierModalTitle: '週間クラス選択',
      tierModalSubtitle: '現在のISO週に適用し、本日の目標を再計算します',
      saveTierBtn: 'クラスを保存',
      adminTitle: '管理者パネル (Alex)',
      adminSubtitle: 'デモメンバー切替・GPS天気シミュレーター・データ管理',
      switchActiveUser: '操作メンバーを切り替え',
      weatherSimulator: 'GPS天気シミュレーター（テスト用）',
      simLive: '実GPS (Open-Meteo)',
      simNice: '晴天 (+5%)',
      simRain: '雨天 (-30%)',
      simHeat: '猛暑 >35°C (-30%)',
      triggerMidnightReset: '00:00 日次リセットをシミュレート',
      restoreDemoData: '12名のサンプルデータを復元',
      shareModalTitle: 'Zalo / Microsoft Teams へ共有',
      copyForZalo: 'Zalo用にコピー',
      copyForTeams: 'Teams用にコピー',
      copiedSuccess: 'コピーしました！Zalo や Teams に貼り付けてください。',
      downloadCardPng: '実績カード .PNG を保存',
      close: '閉じる',
    },
    badges: {
      first_step: { name: '最初の一筆', desc: 'Wacomで最初のPASSを達成' },
      golden_walker: { name: 'ゴールデンキーパー', desc: '現地20:00前にPASS提出' },
      rain_dancer: { name: '雨天ウォーカー', desc: '雨の日に目標PASSを達成' },
      sun_shield: { name: '猛暑チャレンジャー', desc: '35°C超の日にPASSを達成' },
      streak_7: { name: 'パーフェクト7/7', desc: '1週間すべて連続PASS達成' },
      overdrive_160: { name: '160% 突破', desc: '日次目標の160%以上を達成 (+6 PTS)' },
      warrior_soul: { name: '戦士の魂', desc: 'ウォーリアークラス (+7–10%) でPASS' },
      squad_pillar: { name: 'チームの柱', desc: 'チーム80%以上PASSに貢献' },
      buddy_guardian: { name: '守護者シールド', desc: 'Season 2でバディをシールド保護' },
      trail_artist: { name: 'トレイル写真家', desc: 'モーメントに風景写真を投稿' },
      ten_k_club: { name: '10K クラブ', desc: '1日に10,000歩以上を記録' },
      wacom_legend: { name: '52週レジェンド', desc: '年間累計 400 PTS 以上を獲得' },
    },
    onboarding: {
      welcomeTitle: '最初のプロフィールと目標を設定',
      welcomeSubtitle:
        '基本の歩数能力と初週ターゲットを設定すると、ホームページとすべてのチーム機能が解放されます。',
      gateNotice: '以下の3ステップを完了してスタートしましょう',
      step1Title: '01. アカウント情報',
      step2Title: '02. 基本の歩数能力（1日あたり）',
      step3Title: '03. 初週ターゲット設定',
      quickPresetsLabel: 'プリセットから選択',
      growthSliderLabel: '初週の目標伸び率',
      previewTitle: '初週ターゲットのプレビュー',
      week1TargetLabel: '初週ベース目標',
      todayWeatherTargetLabel: '本日の目標（GPS天気補正後）',
      unlocksTitle: '設定完了後に解放される機能',
      unlockItems: [
        '今日タブ：歩数・証明写真の提出と実績 .PNG 出力',
        '進捗タブ：W1–W52グラフ、月間/年間レポート＆12バッジ',
        'フィードタブ：チーム全体チャート＆3シーズン進行',
        'モーメントタブ：散歩風景の共有＆週末ミートアップ',
      ],
      completeBtn: '設定を完了してホームへ進む',
      savingBtn: 'クラウドに保存中...',
      returningToggle: 'すでにアカウントをお持ちですか？Googleログイン / 既存プロフィール選択',
      returningHint: 'クラウド上の既存プロフィールを選択して続行できます：',
      selectExistingBtn: 'このアカウントで入る',
      googleSyncLabel: 'Googleアカウント連携（任意）',
      googleSyncDesc: '別デバイスからでもプロフィールを自動同期',
      nameRequiredErr: '表示名を入力してください（2文字以上）。',
      minStepsErr: '基本歩数能力は最低 1,000 歩/日以上が必要です。',
      logoutToOnboarding: 'ログアウトして初回登録画面へ戻る',
    },
    newWeekBanner: {
      title: '新しい週がスタート',
      keptPrefix: '先週のクラスをそのまま継続中：',
      changeTierBtn: 'クラスを変更',
      keepTierBtn: 'このまま維持',
    },
  },
};
