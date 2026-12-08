import React, { useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  CloudRain,
  Flame,
  Heart,
  MapPin,
  Plus,
  Share2,
  Sun,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import { Member, MomentPost, SharePayload, WeatherData } from '../types/wacom';
import { compressImageFile } from '../utils/scoring';
import { MemberAvatar, ResilientImage } from './WacomLogo';

interface MomentsTabProps {
  t: Translations;
  moments: MomentPost[];
  members: Member[];
  activeMember: Member;
  weather: WeatherData;
  rsvpMeetupIds: string[];
  onCreateMoment: (data: {
    imageUrl: string;
    imageSizeKB?: number;
    caption: string;
    location: string;
    stepsTag: number;
  }) => void;
  onToggleLike: (momentId: string) => void;
  onToggleRsvp: (meetupId: string) => void;
  onShare: (payload: SharePayload) => void;
}

export const MomentsTab: React.FC<MomentsTabProps> = ({
  t,
  moments,
  members,
  activeMember,
  weather,
  rsvpMeetupIds,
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
  const fileRef = useRef<HTMLInputElement>(null);

  const memberMap = new Map(members.map((m) => [m.id, m]));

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
      const result = await compressImageFile(file, 640, 78);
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
    if (!previewUrl || !caption.trim()) return;
    onCreateMoment({
      imageUrl: previewUrl,
      imageSizeKB: previewKB,
      caption: caption.trim(),
      location: location.trim() || weather.locationName,
      stepsTag: Math.max(0, parseInt(stepsTag, 10) || 0),
    });
    setCaption('');
    setLocation('');
    setPreviewUrl('');
    setPreviewKB(undefined);
    setComposerOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Weather-Matched Weekend Meetup Card */}
      <section className="bg-[#171A21] border border-[#262A34] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 text-xs text-[#9AA3B5]">
              {weatherMode === 'rain' ? (
                <CloudRain className="w-4 h-4 text-[#00ADE3]" />
              ) : weatherMode === 'heat' ? (
                <Flame className="w-4 h-4 text-[#E10E75]" />
              ) : (
                <Sun className="w-4 h-4 text-[#F9D00E]" />
              )}
              <span>{t.moments.weekendTitle}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#F9E8C4]">
                {weather.temperature.toFixed(1)}°C ({t.moments.weatherMatched})
              </span>
            </div>

            <h2 className="text-lg font-semibold text-[#F2F4F8]">{suggestedMeetup.title}</h2>
            <p className="text-sm text-[#D5DCE8] leading-relaxed">{suggestedMeetup.desc}</p>

            <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#9AA3B5]">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[#00ADE3]" />
                {suggestedMeetup.time}
              </span>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#8FC341]" />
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
                  ? 'bg-[#8FC341]/18 border border-[#8FC341]/50 text-[#8FC341]'
                  : 'bg-[#8FC341] hover:bg-[#9FD351] text-[#0F1115]'
              }`}
            >
              {isRsvped && <Check className="w-4 h-4" />}
              <span>{isRsvped ? t.moments.rsvpJoined : t.moments.rsvpJoin}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onShare({
                  title: `${t.moments.weekendTitle} · The Walking Wacom`,
                  highlight: `${suggestedMeetup.title} (${suggestedMeetup.time})`,
                  summary: `${suggestedMeetup.place} — ${suggestedMeetup.desc} · "${t.slogan}"`,
                })
              }
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#0F1115] hover:bg-[#1D212B] border border-[#262A34] text-[#F2F4F8] cursor-pointer"
              title={t.feed.shareZalo}
              aria-label={t.feed.shareZalo}
            >
              <Share2 className="w-4 h-4 text-[#00ADE3]" />
            </button>
          </div>
        </div>
      </section>

      {/* Moments Header + Post Composer Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#F2F4F8]">{t.moments.title}</h2>
          <p className="text-xs text-[#9AA3B5] mt-0.5">{t.moments.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => setComposerOpen((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#00ADE3] hover:bg-[#19BCEF] text-[#0F1115] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{t.moments.newMomentBtn}</span>
        </button>
      </div>

      {/* Expandable New Moment Composer */}
      {composerOpen && (
        <form
          onSubmit={handlePublish}
          className="bg-[#171A21] border border-[#00ADE3]/50 rounded-2xl p-5 space-y-4"
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoUpload}
            className="hidden"
          />

          {previewUrl ? (
            <div className="relative rounded-xl overflow-hidden border border-[#262A34]">
              <ResilientImage
                src={previewUrl}
                alt="Moment preview"
                className="w-full max-h-72 object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-between text-xs">
                <span className="font-mono text-[#8FC341]">
                  640px · {previewKB ?? 68} KB
                </span>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-[#171A21]/90 text-[#F2F4F8] border border-[#262A34] cursor-pointer"
                >
                  {t.moments.uploadPhoto.split(' ')[0]}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={isCompressing}
              className="w-full min-h-[120px] rounded-xl border border-dashed border-[#262A34] hover:border-[#00ADE3] bg-[#0F1115] flex flex-col items-center justify-center gap-2 text-sm text-[#9AA3B5] hover:text-[#F2F4F8] transition-colors cursor-pointer"
            >
              <Camera className="w-6 h-6 text-[#00ADE3]" />
              <span>{isCompressing ? 'Compressing 640px (<80KB)...' : t.moments.uploadPhoto}</span>
            </button>
          )}

          <textarea
            rows={2}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={t.moments.captionPlaceholder}
            required
            className="w-full px-4 py-3 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-sm text-[#F2F4F8]"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={t.moments.locationPlaceholder}
              className="min-h-[44px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-sm text-[#F2F4F8]"
            />
            <input
              type="number"
              inputMode="numeric"
              value={stepsTag}
              onChange={(e) => setStepsTag(e.target.value)}
              placeholder={t.moments.stepsTagLabel}
              className="min-h-[44px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] focus:border-[#00ADE3] focus:outline-none text-sm font-mono tabular-nums text-[#F2F4F8]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="min-h-[44px] px-4 rounded-xl bg-[#0F1115] border border-[#262A34] text-sm text-[#9AA3B5] hover:text-[#F2F4F8] cursor-pointer"
            >
              {t.moments.cancelBtn}
            </button>
            <button
              type="submit"
              disabled={!previewUrl || !caption.trim()}
              className="min-h-[44px] px-5 rounded-xl bg-[#8FC341] hover:bg-[#9FD351] disabled:opacity-45 text-[#0F1115] font-semibold text-sm cursor-pointer"
            >
              {t.moments.postBtn}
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
              className="bg-[#171A21] border border-[#262A34] rounded-2xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                {/* Editorial Photo Frame with subtle bottom scrim for location/steps */}
                <div className="relative aspect-[4/3] w-full bg-[#0F1115] overflow-hidden">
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

                {/* Author + Caption */}
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MemberAvatar member={author} size={34} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#F2F4F8] truncate">
                          {author.name}
                        </div>
                        <div className="text-xs text-[#9AA3B5] font-mono tabular-nums">
                          {author.role}
                        </div>
                      </div>
                    </div>
                    {post.imageSizeKB && (
                      <span className="text-[11px] font-mono text-[#6B7280] shrink-0">
                        {post.imageSizeKB} KB
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-[#D5DCE8] leading-relaxed">{post.caption}</p>
                </div>
              </div>

              {/* Action Bar: Heart + Open Share */}
              <div className="px-4 sm:px-5 py-3 border-t border-[#262A34] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onToggleLike(post.id)}
                  className={`min-h-[44px] px-3 -ml-2 rounded-xl flex items-center gap-2 text-sm font-medium transition-colors cursor-pointer ${
                    liked ? 'text-[#E10E75]' : 'text-[#9AA3B5] hover:text-[#F2F4F8]'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${liked ? 'fill-[#E10E75]' : ''}`} />
                  <span className="font-mono tabular-nums">{post.likedByIds.length}</span>
                  <span className="text-xs">{t.moments.likesLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onShare({
                      title: `${author.name} · ${post.location}`,
                      highlight: `${post.stepsTag.toLocaleString()} ${t.weather.stepsUnit} · "${post.caption}"`,
                      summary: `The Walking Wacom Moments — "${t.slogan}"`,
                    })
                  }
                  className="min-h-[44px] px-3 rounded-xl text-xs font-medium text-[#D5DCE8] hover:text-[#00ADE3] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#00ADE3]" />
                  <span>{t.feed.shareZalo} / Teams</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
