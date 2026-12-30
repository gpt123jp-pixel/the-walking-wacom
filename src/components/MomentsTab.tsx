import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  ChevronDown,
  CloudRain,
  Flame,
  Heart,
  Loader2,
  MapPin,
  Plus,
  Share2,
  Sun,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Member, MomentPost, SharePayload, ThemeMode, WeatherData } from '../types/wacom';
import { compressProofOrMomentFile } from '../utils/scoring';
import { UserAvatar } from './UserAvatar';
import { ResilientImage } from './WacomLogo';

interface MomentsTabProps {
  t: Translations;
  moments: MomentPost[];
  members: Member[];
  activeMember: Member;
  weather: WeatherData;
  rsvpMeetupIds: string[];
  hasMoreMoments: boolean;
  theme: ThemeMode;
  onLoadMoreMoments: () => void;
  onCreateMoment: (data: {
    imageUrl: string;
    imageSizeKB?: number;
    caption: string;
    location: string;
    stepsTag: number;
  }) => Promise<void>;
  onToggleLike: (momentId: string) => void;
  onToggleRsvp: (meetupId: string) => void;
  onShare: (payload: SharePayload) => void;
}

export const MomentsTab: React.FC<MomentsTabProps> = React.memo(({
  t,
  moments,
  members,
  activeMember,
  weather,
  rsvpMeetupIds,
  hasMoreMoments,
  theme,
  onLoadMoreMoments,
  onCreateMoment,
  onToggleLike,
  onToggleRsvp,
  onShare,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [stepsTag, setStepsTag] = useState<string>(String(activeMember.todaySteps || 6500));
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [previewKB, setPreviewKB] = useState<number | undefined>(undefined);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  // Weather-matched weekend meetup selection
  const weatherMode: 'rain' | 'heat' | 'nice' = weather.isRain
    ? 'rain'
    : weather.isExtremeHeat
    ? 'heat'
    : 'nice';
  const suggestedMeetup = t.moments.meetups[weatherMode];
  const isRsvped = rsvpMeetupIds.includes(weatherMode);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCompressing(true);
    try {
      const result = await compressProofOrMomentFile(file);
      setPreviewUrl(result.dataUrl);
      setPreviewKB(result.sizeKB);
    } catch {
      // ignore
    } finally {
      setIsCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewUrl || !caption.trim() || isSubmitting) return;
    const payload = {
      imageUrl: previewUrl,
      imageSizeKB: previewKB,
      caption: caption.trim(),
      location: location.trim() || weather.locationName,
      stepsTag: Math.max(0, parseInt(stepsTag, 10) || 0),
    };
    // Instant 0ms Optimistic UI: clear & close composer immediately while Firestore syncs in background
    setCaption('');
    setLocation('');
    setPreviewUrl('');
    setPreviewKB(undefined);
    setComposerOpen(false);
    setIsSubmitting(true);
    Promise.resolve(onCreateMoment(payload)).finally(() => {
      setIsSubmitting(false);
    });
  };

  return (
    <div className="space-y-6">
      {/* TP. Bắc Ninh Weekend Walking & Hangout Card */}
      <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-sub border border-line font-mono text-ink-gold">
                {weatherMode === 'rain' ? (
                  <CloudRain className="w-3.5 h-3.5 text-brand-cyan" />
                ) : weatherMode === 'heat' ? (
                  <Flame className="w-3.5 h-3.5 text-brand-magenta" />
                ) : (
                  <Sun className="w-3.5 h-3.5 text-brand-amber" />
                )}
                <span>📍 TP. Bắc Ninh · {weather.temperature.toFixed(1)}°C</span>
              </span>
              <span className="text-ink-muted font-medium">{t.moments.weekendTitle}</span>
            </div>

            <h2 className="text-lg font-semibold text-ink">{suggestedMeetup.title}</h2>
            <p className="text-sm text-ink-body leading-relaxed">{suggestedMeetup.desc}</p>

            <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-brand-cyan" />
                {suggestedMeetup.time}
              </span>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-brand-green" />
                {suggestedMeetup.place}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleRsvp(weatherMode)}
              className={`min-h-[44px] px-4 py-2 rounded-xl font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                isRsvped
                  ? 'bg-brand-green/18 border border-brand-green/50 text-brand-green'
                  : 'bg-brand-green hover:opacity-90 text-white dark:text-[#0F1115]'
              }`}
            >
              {isRsvped && <Check className="w-4 h-4" />}
              <span>{isRsvped ? t.moments.rsvpJoined : t.moments.rsvpJoin}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onShare({
                  title: `${t.moments.weekendTitle} · ${weather.temperature.toFixed(1)}°C`,
                  highlight: `${suggestedMeetup.title} (${suggestedMeetup.time})`,
                  summary: `${suggestedMeetup.place} — ${suggestedMeetup.desc} · "${t.slogan}"`,
                  member: activeMember,
                  theme,
                  fileName: `TheWalkingWacom_BacNinh_Meetup.png`,
                })
              }
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-ink cursor-pointer"
              title="Chia sẻ ảnh .PNG lên Zalo / Teams"
              aria-label="Chia sẻ ảnh .PNG lên Zalo / Teams"
            >
              <Share2 className="w-4 h-4 text-brand-cyan" />
            </button>
          </div>
        </div>
      </section>

      {/* Moments Header + Post Composer Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">{t.moments.title}</h2>
          <p className="text-xs text-ink-muted mt-0.5">{t.moments.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => setComposerOpen((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-brand-cyan hover:opacity-90 text-white dark:text-[#0F1115] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{t.moments.newMomentBtn}</span>
        </button>
      </div>

      {/* Expandable New Moment Composer */}
      {composerOpen && (
        <form
          onSubmit={handlePublish}
          className="bg-surface-card border border-brand-cyan/50 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2 min-w-0">
            <UserAvatar user={activeMember} size="sm" showRing />
            <span className="text-xs font-semibold text-ink truncate">
              {activeMember.name}
            </span>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoUpload}
            className="hidden"
          />

          {previewUrl ? (
            <div className="relative rounded-xl overflow-hidden border border-line">
              <ResilientImage
                src={previewUrl}
                alt="Moment preview"
                className="w-full max-h-72 object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-between text-xs">
                <span className="font-mono text-[#8FC341]">
                  600px JPEG · {previewKB ?? 58} KB
                </span>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-[#171A21]/90 text-[#F2F4F8] border border-[#262A34] cursor-pointer"
                >
                  Đổi ảnh
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={isCompressing}
              className="w-full min-h-[120px] rounded-xl border border-dashed border-line hover:border-brand-cyan bg-surface-sub flex flex-col items-center justify-center gap-2 text-sm text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              <Camera className="w-6 h-6 text-brand-cyan" />
              <span>{isCompressing ? 'Đang nén ảnh 600px (~55KB)...' : t.moments.uploadPhoto}</span>
            </button>
          )}

          <textarea
            rows={2}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={t.moments.captionPlaceholder}
            required
            className="w-full px-4 py-3 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base sm:text-sm text-ink"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={t.moments.locationPlaceholder}
              className="min-h-[44px] px-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base sm:text-sm text-ink"
            />
            <input
              type="number"
              inputMode="numeric"
              value={stepsTag}
              onChange={(e) => setStepsTag(e.target.value)}
              placeholder={t.moments.stepsTagLabel}
              className="min-h-[44px] px-4 rounded-xl bg-surface-sub border border-line focus:border-brand-cyan focus:outline-none text-base sm:text-sm font-mono tabular-nums text-ink"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="min-h-[44px] px-4 rounded-xl bg-surface-sub border border-line text-sm text-ink-muted hover:text-ink cursor-pointer"
            >
              {t.moments.cancelBtn}
            </button>
            <button
              type="submit"
              disabled={!previewUrl || !caption.trim() || isSubmitting}
              className="min-h-[44px] px-5 rounded-xl bg-brand-green hover:opacity-90 disabled:opacity-45 text-white dark:text-[#0F1115] font-semibold text-sm flex items-center gap-1.5 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isSubmitting ? 'Đang đăng...' : t.moments.postBtn}</span>
            </button>
          </div>
        </form>
      )}

      {/* Photo Wall Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {moments.map((post) => {
          const author = memberMap.get(post.memberId);
          if (!author) return null;
          const liked = post.likedByIds.includes(activeMember.id);

          return (
            <article
              key={post.id}
              className="bg-surface-card border border-line rounded-2xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="relative aspect-[4/3] w-full bg-surface-sub overflow-hidden">
                  <ResilientImage
                    src={post.imageUrl}
                    alt={post.caption}
                    fallbackLabel={post.location}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-3.5 bg-gradient-to-t from-black/85 via-black/35 to-transparent flex items-end justify-between gap-3">
                    <div className="flex items-center gap-1.5 text-xs text-[#F2F4F8] truncate">
                      <MapPin className="w-3.5 h-3.5 text-[#00ADE3] shrink-0" />
                      <span className="truncate">{post.location}</span>
                    </div>
                    {post.stepsTag > 0 && (
                      <span className="text-xs font-mono font-semibold tabular-nums text-[#F9E8C4] shrink-0">
                        {post.stepsTag.toLocaleString()} {t.weather.stepsUnit}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar user={author} size="md" showRing />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">
                          {author.name}
                        </div>
                        <div className="text-xs text-ink-muted font-mono tabular-nums">
                          {author.role}
                        </div>
                      </div>
                    </div>
                    {post.imageSizeKB && (
                      <span className="text-[11px] font-mono text-ink-faint shrink-0">
                        {post.imageSizeKB} KB
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-ink-body leading-relaxed">{post.caption}</p>
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 border-t border-line flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleLike(post.id)}
                    className={`min-h-[44px] px-3 -ml-2 rounded-xl flex items-center gap-2 text-sm font-medium transition-colors cursor-pointer shrink-0 ${
                      liked ? 'text-brand-magenta' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                    <span className="font-mono tabular-nums">{post.likedByIds.length}</span>
                    <span className="text-xs">{t.moments.likesLabel}</span>
                  </button>
                  {post.likedByIds.length > 0 && (
                    <div className="hidden sm:flex items-center -space-x-1.5">
                      {post.likedByIds.slice(0, 3).map((uid) => {
                        const liker = memberMap.get(uid);
                        if (!liker) return null;
                        return (
                          <UserAvatar
                            key={uid}
                            user={liker}
                            size="xs"
                            className="ring-2 ring-surface-card"
                          />
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onShare({
                      title: `${author.name} · ${post.location}`,
                      highlight: `${post.stepsTag.toLocaleString()} ${t.weather.stepsUnit} · "${post.caption}"`,
                      summary: `The Walking Wacom Moments · TP. Bắc Ninh — "${t.slogan}"`,
                      imageDataUrl: post.imageUrl,
                      member: author,
                      theme,
                      fileName: `TheWalkingWacom_Moment_${author.name.replace(/\s+/g, '_')}.png`,
                    })
                  }
                  className="min-h-[44px] px-3 rounded-xl text-xs font-medium text-ink-body hover:text-brand-cyan flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 text-brand-cyan" />
                  <span>{t.feed.shareZalo} / Teams</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Pagination Load More ("Xem thêm") */}
      {hasMoreMoments && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onLoadMoreMoments}
            className="min-h-[46px] px-6 rounded-xl bg-surface-card hover:bg-surface-hover border border-line text-sm font-semibold text-ink-gold flex items-center gap-2 cursor-pointer"
          >
            <ChevronDown className="w-4 h-4 text-brand-cyan" />
            <span>Xem thêm khoảnh khắc</span>
          </button>
        </div>
      )}
    </div>
  );
});
