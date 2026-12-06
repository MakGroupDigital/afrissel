import React, { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getVideoPosterURL } from '../lib/cloudinary';
import {
  ChartColumn,
  Check,
  ChevronDown,
  CirclePlus,
  Download,
  Eye,
  EyeOff,
  Flag,
  Gauge,
  Gift,
  LayoutGrid,
  Link2,
  Lock,
  Megaphone,
  MessageCircle,
  Pause,
  Pencil,
  Pin,
  Play,
  Send,
  Share2,
  Square,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { AfriZiaIcon } from '../components/AfriZiaIcon';
import { AfriZiaLoadingState } from '../components/AfriZiaLottie';
import {
  AfriMarketComment,
  AfriMarketContent,
  formatMarketPrice,
  formatMarketTime,
  getContentDisplayTitle,
  toCheckoutProduct,
  useAfriMarket
} from '../hooks/useAfriMarket';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { useAppStore } from '../store/useAppStore';
import { cn } from '../lib/utils';
import { shareVillageDealToAfriChat } from '../domains/commerce';
import { AFRIZIA_ICON_TRANSPARENT, AFRIZIA_NAME_LOGO } from '../lib/branding';
import { showComingSoon, showFlash } from '../store/useNotificationCenter';
import { toFrenchPublishError } from '../lib/publishErrors';
import type { AfriZiaUserProfile } from '../hooks/useFirebaseAuth';

type QuickPanel = 'cart' | 'orders' | 'following' | null;
type FeedFilter = 'live' | 'for-you' | 'following' | 'paid' | 'friends';
const ABC_SOUND_PREF_KEY = 'afrisell:abc-sound-enabled';
const ABC_FAVORITES_KEY = 'afrisell:abc-favorites';
const MARKET_BUSINESS_CATEGORY_IDS = new Set(['commerce']);
const MARKET_BUSINESS_SERVICE_IDS = new Set(['store', 'supplier', 'producer']);

const getFavoriteStorageKey = (uid?: string) => `${ABC_FAVORITES_KEY}:${uid || 'guest'}`;

const hasMarketBusinessAccount = (profile?: AfriZiaUserProfile | null) => {
  if (!profile) return false;
  const accounts = [
    profile.businessAccount,
    ...Object.values(profile.businessAccounts || {})
  ].filter(Boolean);

  return accounts.some((account) => (
    MARKET_BUSINESS_CATEGORY_IDS.has(account?.categoryId || '') ||
    MARKET_BUSINESS_SERVICE_IDS.has(account?.serviceId || '') ||
    profile.primaryRole === 'seller'
  ));
};

const getLinkedProductPrice = (content: AfriMarketContent, product?: AfriMarketContent) => (
  product
    ? formatMarketPrice(product.villagePrice || product.price, product.currency)
    : formatMarketPrice(content.linkedProductVillagePrice || content.linkedProductPrice, content.linkedProductCurrency || content.currency)
);

const getLinkedActionLabel = (content: AfriMarketContent, product?: AfriMarketContent) => {
  const source = product || content;
  const text = [
    source.target,
    source.offerModule,
    source.category,
    source.title
  ].join(' ').toLowerCase();

  if (text.includes('event') || text.includes('événement') || text.includes('evenement') || text.includes('immobilier') || text.includes('hotel') || text.includes('hôtel')) {
    return 'Réserver';
  }
  if (source.target === 'offer' || text.includes('service') || text.includes('freelance') || text.includes('safari') || text.includes('restauration')) {
    return 'Commander';
  }
  return 'Acheter';
};

const textFeedStyles: Record<string, string> = {
  emerald: 'bg-[radial-gradient(circle_at_80%_10%,rgba(21,234,62,0.34),transparent_34%),linear-gradient(135deg,#061107,#102815)] text-white',
  lime: 'bg-[linear-gradient(135deg,#15EA3E,#D7FF4F)] text-black',
  graphite: 'bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.16),transparent_26%),linear-gradient(135deg,#050505,#1D1F1D)] text-white',
  sunset: 'bg-[linear-gradient(135deg,#FF7A1A,#151006)] text-white',
  clean: 'bg-[linear-gradient(135deg,#F8FFF9,#DDF8E4)] text-[#071007]'
};

const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2];
const FOLLOW_PREFS_KEY = 'afrizia:abc-follow-prefs';
const HIDDEN_CONTENT_KEY = 'afrizia:abc-not-interested';
type FollowPreference = 'all' | 'featured' | 'favorites';
const followPreferenceLabels: Record<FollowPreference, string> = {
  all: 'Tous',
  featured: 'À la Une',
  favorites: 'Mes préférés'
};

const formatCount = (value?: number) => {
  const count = Number(value || 0);
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1).replace('.', ',')} M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(count >= 10_000 ? 0 : 1).replace('.', ',')} k`;
  return String(count);
};

const readJsonStore = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

// Le titre n'est affiché que s'il apporte une information (pas un simple début de description).
const getVisibleTitle = (content: AfriMarketContent) => {
  const title = (content.title || '').trim();
  if (!title) return '';
  const firstLine = (content.description || '').trim().split('\n')[0]?.trim() || '';
  if (firstLine && (firstLine === title || firstLine.startsWith(title))) return '';
  return title;
};

const getDownloadUrl = (url: string) => (
  url.includes('/upload/') && !url.includes('fl_attachment') ? url.replace('/upload/', '/upload/fl_attachment/') : url
);

function CreatorAvatar({ content }: { content: AfriMarketContent }) {
  const initials = content.authorName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'AF';

  return (
    <div className="h-10 w-10 overflow-hidden rounded-full border-2 border-white/80 bg-gray-900">
      {content.authorAvatar ? (
        <img loading="lazy" decoding="async" src={content.authorAvatar} alt={content.authorName} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#15EA3E]/10 text-[10px] font-black text-[#15EA3E]">
          {initials}
        </div>
      )}
    </div>
  );
}

/** Texte sur une seule ligne avec « voir plus » (titres et descriptions ABC). */
function ExpandableLine({ text, className }: { text: string; className?: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const textRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    const element = textRef.current;
    if (!element || expanded) return;
    setOverflowing(element.scrollWidth > element.clientWidth + 1 || text.includes('\n'));
  }, [expanded, text]);

  if (!text.trim()) return null;

  return (
    <div className="pointer-events-auto flex min-w-0 max-w-[94%] items-end gap-1" data-feed-control="true">
      <p
        ref={textRef}
        className={cn(className, expanded ? 'max-h-40 overflow-y-auto whitespace-pre-line pr-1 scrollbar-hide' : 'truncate')}
      >
        {text}
      </p>
      {(overflowing || expanded) && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setExpanded((current) => !current);
          }}
          className="shrink-0 text-[11px] font-black text-white/85 underline-offset-2 hover:underline"
        >
          {expanded ? 'voir moins' : 'voir plus'}
        </button>
      )}
    </div>
  );
}

function FeedMedia({
  content,
  videoRef,
  soundEnabled,
  isActive,
  shouldLoad = true,
  isPausedByUser,
  playbackRate,
  showProgress,
  onEnded
}: {
  content: AfriMarketContent;
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  soundEnabled: boolean;
  isActive: boolean;
  /** Faux pour les publications éloignées : pas de lecteur vidéo, seulement l'image de couverture. */
  shouldLoad?: boolean;
  isPausedByUser: boolean;
  playbackRate: number;
  showProgress: boolean;
  onEnded: () => void;
}) {
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoProgress, setVideoProgress] = useState(0);
  const firstMedia = content.media[0];
  const isVideo = firstMedia?.resourceType === 'video';
  const progressPercent = videoDuration ? Math.min((videoProgress / videoDuration) * 100, 100) : 0;

  const syncVideoProgress = () => {
    const video = videoRef.current;
    if (!video) return;
    setVideoDuration(Number.isFinite(video.duration) ? video.duration : 0);
    setVideoProgress(video.currentTime || 0);
  };

  const seekVideo = (event: ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    const nextTime = Number(event.target.value);
    setVideoProgress(nextTime);
    if (!video || !Number.isFinite(nextTime)) return;
    video.currentTime = nextTime;
  };

  const stopProgressControl = (event: React.SyntheticEvent) => {
    event.stopPropagation();
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isVideo) return undefined;

    video.muted = !soundEnabled || !isActive;

    if (isActive && !isPausedByUser) {
      void video.play().catch(() => {
        video.muted = true;
        void video.play().catch(() => undefined);
      });
    } else {
      video.pause();
    }

    return () => {
      video.pause();
    };
  }, [isActive, isPausedByUser, isVideo, shouldLoad, soundEnabled, firstMedia?.secureUrl, firstMedia?.mediaUrl, videoRef]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate, videoRef]);

  if (isVideo && !shouldLoad) {
    const poster = getVideoPosterURL(firstMedia.secureUrl || firstMedia.mediaUrl);
    return (
      <div className="relative h-full w-full bg-black">
        {poster && <img src={poster} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className="relative h-full w-full">
        <video
          ref={videoRef}
          src={firstMedia.secureUrl || firstMedia.mediaUrl}
          className="h-full w-full object-cover"
          autoPlay={isActive && !isPausedByUser}
          muted={!soundEnabled || !isActive}
          playsInline
          preload={isActive ? 'auto' : 'metadata'}
          controls={false}
          onLoadedMetadata={(event) => {
            event.currentTarget.playbackRate = playbackRate;
            syncVideoProgress();
          }}
          onDurationChange={syncVideoProgress}
          onTimeUpdate={syncVideoProgress}
          onEnded={onEnded}
        />
        {showProgress && (
          <div className="absolute inset-x-4 bottom-[132px] z-30" data-feed-control="true">
            <input
              type="range"
              min="0"
              max={videoDuration || 0}
              step="0.01"
              value={Math.min(videoProgress, videoDuration || videoProgress)}
              onChange={seekVideo}
              onClick={stopProgressControl}
              onPointerDown={stopProgressControl}
              onPointerMove={stopProgressControl}
              onTouchStart={stopProgressControl}
              className="abc-video-progress w-full"
              aria-label="Progression vidéo"
              style={{ '--abc-video-progress': `${progressPercent}%` } as React.CSSProperties}
            />
            <div className="mt-1 flex justify-between text-[10px] font-bold text-white/75 drop-shadow">
              <span>{formatPlaybackTime(videoProgress)}</span>
              <span>{formatPlaybackTime(videoDuration)}</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (content.coverURL) {
    return <img loading="lazy" decoding="async" src={content.coverURL} alt={content.title} className="h-full w-full object-cover" />;
  }

  return (
    <div className={cn('flex h-full w-full items-center justify-center px-8 text-center', textFeedStyles[content.textStyle || 'emerald'] || textFeedStyles.emerald)}>
      <div className="max-w-[300px]">
        <p className="text-[10px] font-black uppercase tracking-[0.24em] opacity-55">ABC Texte</p>
        {getVisibleTitle(content) && <h2 className="mt-5 text-2xl font-black leading-tight">{content.title}</h2>}
        <p className="mt-4 whitespace-pre-line text-base font-semibold leading-relaxed opacity-90">{content.description}</p>
      </div>
    </div>
  );
}

const formatPlaybackTime = (seconds: number) => {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return `${Math.floor(safe / 60)}:${String(Math.floor(safe % 60)).padStart(2, '0')}`;
};

function RailButton({
  label,
  count,
  active = false,
  onClick,
  children
}: {
  label: string;
  count?: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="group flex flex-col items-center gap-0.5"
      aria-label={label}
      title={label}
    >
      <span className={cn('drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)] transition-all duration-300', active ? 'scale-110 text-[#15EA3E]' : 'text-white group-hover:text-[#15EA3E]')}>
        {children}
      </span>
      {count !== undefined && (
        <span className={cn('min-h-[12px] text-[10px] font-bold drop-shadow', active ? 'text-[#15EA3E]' : 'text-white/85')}>{count}</span>
      )}
    </button>
  );
}

function FeedItem({
  content,
  linkedProduct,
  isOwnContent,
  isFollowed,
  followPreference,
  isLiked,
  isFavorited,
  isActive,
  shouldLoadMedia = true,
  soundEnabled,
  playbackRate,
  likeBurstActive,
  isChromeHidden,
  onBuy,
  onOpenProduct,
  onVillage,
  onFollow,
  onFollowPreference,
  onLike,
  onComment,
  onShare,
  onFavorite,
  onGift,
  onChat,
  onDelete,
  onCyclePlaybackRate,
  onToggleSound,
  onToggleChrome,
  onVisible
}: {
  key?: React.Key;
  content: AfriMarketContent;
  linkedProduct?: AfriMarketContent;
  isOwnContent: boolean;
  isFollowed: boolean;
  followPreference?: FollowPreference;
  isLiked: boolean;
  isFavorited: boolean;
  isActive: boolean;
  shouldLoadMedia?: boolean;
  soundEnabled: boolean;
  playbackRate: number;
  likeBurstActive: boolean;
  isChromeHidden: boolean;
  onBuy: () => void;
  onOpenProduct: () => void;
  onVillage: () => void;
  onFollow: () => void;
  onFollowPreference: (preference: FollowPreference) => void;
  onLike: () => void;
  onComment: () => void;
  onShare: () => void;
  onFavorite: () => void;
  onGift: () => void;
  onChat: () => void;
  onDelete: () => void;
  onCyclePlaybackRate: () => void;
  onToggleSound: () => void;
  onToggleChrome: () => void;
  onVisible: () => void;
}) {
  const itemRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const controlsTimerRef = useRef<number | null>(null);
  const endCardTimerRef = useRef<number | null>(null);
  const [isPausedByUser, setIsPausedByUser] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [showEndCard, setShowEndCard] = useState(false);
  const [followMenuOpen, setFollowMenuOpen] = useState(false);
  const isVideo = content.media[0]?.resourceType === 'video';
  const hasLinkedProduct = Boolean(content.linkedProductId);
  const productTitle = linkedProduct?.title || content.linkedProductTitle || 'Produit associé';
  const productPrice = getLinkedProductPrice(content, linkedProduct);
  const linkedActionLabel = getLinkedActionLabel(content, linkedProduct);
  const visibleTitle = getVisibleTitle(content);
  const username = `@${content.authorName.replace(/\s+/g, '')}`;
  const stopControlClick = (event: React.MouseEvent) => {
    event.stopPropagation();
  };

  const scheduleControlsHide = (paused: boolean) => {
    if (controlsTimerRef.current) window.clearTimeout(controlsTimerRef.current);
    if (paused) return;
    controlsTimerRef.current = window.setTimeout(() => setControlsVisible(false), 3200);
  };

  const revealControls = (paused = isPausedByUser) => {
    setControlsVisible(true);
    scheduleControlsHide(paused);
  };

  const togglePause = () => {
    setIsPausedByUser((current) => {
      const next = !current;
      setControlsVisible(true);
      scheduleControlsHide(next);
      return next;
    });
  };

  const stopVideo = () => {
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
    setIsPausedByUser(true);
    setControlsVisible(true);
    scheduleControlsHide(true);
  };

  const handleEnded = () => {
    // Écran de fin AfriZia + créateur, puis la vidéo reprend depuis le début.
    setShowEndCard(true);
    if (endCardTimerRef.current) window.clearTimeout(endCardTimerRef.current);
    endCardTimerRef.current = window.setTimeout(() => {
      setShowEndCard(false);
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = 0;
      if (isActive && !isPausedByUser) void video.play().catch(() => undefined);
    }, 2600);
  };

  const handleContentTap = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('a, button, input, textarea, select, [data-feed-control="true"]')) {
      return;
    }
    if (followMenuOpen) {
      setFollowMenuOpen(false);
      return;
    }

    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      onToggleChrome();
      return;
    }

    clickTimerRef.current = window.setTimeout(() => {
      if (isVideo) togglePause();
      clickTimerRef.current = null;
    }, 240);
  };

  useEffect(() => {
    const element = itemRef.current;
    if (!element) return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
          onVisible();
        }
      },
      {
        threshold: [0.65, 0.82]
      }
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [onVisible]);

  useEffect(() => {
    if (!isActive) {
      setIsPausedByUser(false);
      setControlsVisible(false);
      setShowEndCard(false);
      setFollowMenuOpen(false);
    }
  }, [isActive, content.id]);

  useEffect(() => () => {
    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    if (controlsTimerRef.current) window.clearTimeout(controlsTimerRef.current);
    if (endCardTimerRef.current) window.clearTimeout(endCardTimerRef.current);
  }, []);

  return (
    <article
      ref={itemRef}
      onClick={handleContentTap}
      className="relative flex h-full w-full snap-start items-center justify-center overflow-hidden bg-black"
    >
      <div className="absolute inset-0">
        <FeedMedia
          content={content}
          videoRef={videoRef}
          soundEnabled={soundEnabled}
          isActive={isActive}
          shouldLoad={shouldLoadMedia}
          isPausedByUser={isPausedByUser}
          playbackRate={playbackRate}
          showProgress={isVideo && controlsVisible && !isChromeHidden}
          onEnded={handleEnded}
        />
        {!isChromeHidden && <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.38),transparent_20%,transparent_55%,rgba(0,0,0,0.82))]" />}
      </div>

      {isPausedByUser && isVideo && !showEndCard && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-black/45 text-[#15EA3E] backdrop-blur-md">
            <AfriZiaIcon name="play" size={26} />
          </div>
        </div>
      )}

      {showEndCard && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black/88 backdrop-blur-sm abc-end-card">
          <img loading="lazy" decoding="async" src={AFRIZIA_ICON_TRANSPARENT} alt="" className="h-20 w-20 object-contain" />
          <img loading="lazy" decoding="async" src={AFRIZIA_NAME_LOGO} alt="AfriZia" className="mt-3 h-9 w-auto object-contain" />
          <p className="mt-5 text-sm font-black text-white">{username}</p>
          <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#15EA3E]">Créé sur AfriZia</p>
        </div>
      )}

      {isVideo && controlsVisible && !isChromeHidden && !showEndCard && (
        <div className="absolute inset-x-4 bottom-[86px] z-30 flex items-center justify-center gap-2" data-feed-control="true">
          <button type="button" onClick={(event) => { stopControlClick(event); togglePause(); }} className="flex h-9 items-center gap-1.5 rounded-full bg-black/60 px-3 text-[10px] font-black text-white backdrop-blur" aria-label={isPausedByUser ? 'Lire' : 'Pause'}>
            {isPausedByUser ? <Play size={14} /> : <Pause size={14} />}
            {isPausedByUser ? 'Lire' : 'Pause'}
          </button>
          <button type="button" onClick={(event) => { stopControlClick(event); stopVideo(); }} className="flex h-9 items-center gap-1.5 rounded-full bg-black/60 px-3 text-[10px] font-black text-white backdrop-blur" aria-label="Arrêter">
            <Square size={12} />
            Arrêter
          </button>
          <button type="button" onClick={(event) => { stopControlClick(event); onCyclePlaybackRate(); revealControls(); }} className="flex h-9 items-center gap-1.5 rounded-full bg-black/60 px-3 text-[10px] font-black text-white backdrop-blur" aria-label="Vitesse de lecture">
            <Gauge size={14} className="text-[#15EA3E]" />
            {String(playbackRate).replace('.', ',')}×
          </button>
          {isOwnContent && (
            <button type="button" onClick={(event) => { stopControlClick(event); onDelete(); }} className="flex h-9 items-center gap-1.5 rounded-full bg-red-500/75 px-3 text-[10px] font-black text-white backdrop-blur" aria-label="Supprimer">
              <Trash2 size={13} />
              Supprimer
            </button>
          )}
        </div>
      )}

      {!isChromeHidden && (
      <div className={cn('pointer-events-none absolute inset-0 z-10 flex flex-col justify-end px-4 pt-5 transition-[padding] duration-200', isVideo && controlsVisible ? 'pb-[172px]' : 'pb-[96px]')}>
        {isVideo && (
          <div className="pointer-events-auto absolute right-4 top-[4.6rem]">
            <button
              type="button"
              onClick={(event) => {
                stopControlClick(event);
                onToggleSound();
              }}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition-colors',
                soundEnabled
                  ? 'border-[#15EA3E]/40 bg-[#15EA3E]/15 text-[#15EA3E]'
                  : 'border-white/10 bg-black/45 text-white/70'
              )}
              aria-label={soundEnabled ? 'Couper le son' : 'Activer le son'}
            >
              <AfriZiaIcon name="signal" size={14} />
            </button>
          </div>
        )}

        <div className="mb-0 flex items-end justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="pointer-events-auto relative flex min-w-0 items-center gap-2" data-feed-control="true">
              <Link
                to={`/u/${content.authorId}`}
                onClick={stopControlClick}
                className="min-w-0 truncate text-[13px] font-black text-white drop-shadow active:text-[#15EA3E]"
              >
                {username}
              </Link>
              {!isOwnContent && (
                <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-white/70 bg-black/25 backdrop-blur">
                  <button
                    type="button"
                    onClick={(event) => {
                      stopControlClick(event);
                      if (!isFollowed) onFollow();
                      else setFollowMenuOpen((current) => !current);
                    }}
                    className={cn('px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wide', isFollowed ? 'text-[#15EA3E]' : 'text-white')}
                  >
                    {isFollowed ? 'Suivi' : 'Suivre'}
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      stopControlClick(event);
                      setFollowMenuOpen((current) => !current);
                    }}
                    className="border-l border-white/40 px-1 py-0.5 text-white"
                    aria-label="Préférences de suivi"
                  >
                    <ChevronDown size={12} />
                  </button>
                </div>
              )}
              {followMenuOpen && (
                <div className="absolute bottom-[calc(100%+6px)] left-0 z-40 w-48 overflow-hidden rounded-2xl border border-white/12 bg-[#0B0F0B]/96 p-1 shadow-[0_14px_34px_rgba(0,0,0,0.55)] backdrop-blur-xl">
                  <p className="px-3 pb-1 pt-2 text-[9px] font-black uppercase tracking-[0.16em] text-white/45">Voir de {username}</p>
                  {(Object.keys(followPreferenceLabels) as FollowPreference[]).map((preference) => (
                    <button
                      key={preference}
                      type="button"
                      onClick={(event) => {
                        stopControlClick(event);
                        onFollowPreference(preference);
                        setFollowMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-bold text-white active:bg-white/10"
                    >
                      {followPreferenceLabels[preference]}
                      {(followPreference || (isFollowed ? 'all' : '')) === preference && <Check size={14} className="text-[#15EA3E]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <p className="flex items-center gap-1.5 text-[10px] font-bold text-white/60 drop-shadow">
              {formatMarketTime(content.createdAt)}
              <span className="inline-flex items-center gap-0.5"><Eye size={11} /> {formatCount(content.viewsCount)} vues</span>
            </p>
            {visibleTitle && <ExpandableLine text={visibleTitle} className="text-[13px] font-bold leading-snug text-white drop-shadow" />}
            <ExpandableLine text={content.description} className="text-[12px] font-medium leading-snug text-white/86 drop-shadow" />
            {hasLinkedProduct && (
              <div className="pointer-events-auto mt-1 flex flex-wrap items-center gap-2">
                <span className="max-w-full truncate text-[11px] font-black uppercase tracking-wide text-[#15EA3E]">
                  {productTitle}
                </span>
                {productPrice ? (
                  <span className="rounded-full bg-white/10 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-white/70">
                    {productPrice}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={(event) => {
                    stopControlClick(event);
                    onBuy();
                  }}
                  className="rounded-full bg-[#15EA3E] px-3 py-1.5 text-[9px] font-black uppercase tracking-wider text-black active:scale-95"
                >
                  {linkedActionLabel}
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    stopControlClick(event);
                    onOpenProduct();
                  }}
                  className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[9px] font-black uppercase tracking-wider text-white active:scale-95"
                >
                  Détails
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    stopControlClick(event);
                    onVillage();
                  }}
                  className="rounded-full border border-[#15EA3E]/25 bg-[#15EA3E]/10 px-3 py-1.5 text-[9px] font-black uppercase tracking-wider text-[#15EA3E] active:scale-95"
                >
                  Prix Village
                </button>
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex flex-col items-center gap-3.5">
            <div className="relative mb-1" data-feed-control="true">
              <Link
                to={`/u/${content.authorId}`}
                onClick={stopControlClick}
                className="block active:scale-95"
                aria-label={`Voir le profil de ${content.authorName}`}
              >
                <CreatorAvatar content={content} />
              </Link>
              {!isOwnContent && (
                <button
                  type="button"
                  onClick={(event) => {
                    stopControlClick(event);
                    if (!isFollowed) onFollow();
                  }}
                  className={cn(
                    'absolute -bottom-2 left-1/2 flex h-[20px] w-[20px] -translate-x-1/2 items-center justify-center rounded-full text-[13px] font-black leading-none shadow-[0_0_10px_rgba(0,0,0,0.42)] transition-transform active:scale-90',
                    isFollowed ? 'bg-white text-[#0a9a2c]' : 'bg-[#15EA3E] text-black'
                  )}
                  aria-label={isFollowed ? 'Abonné' : 'S’abonner'}
                  title={isFollowed ? 'Abonné' : 'S’abonner'}
                >
                  {isFollowed ? <Check size={12} /> : '+'}
                </button>
              )}
            </div>
            <RailButton label="J’aime" count={formatCount(content.likesCount)} active={isLiked} onClick={onLike}>
              <AfriZiaIcon name="heart" size={27} className={isLiked ? 'drop-shadow-[0_0_12px_rgba(21,234,62,0.72)]' : ''} />
            </RailButton>
            <RailButton label="Commentaires" count={formatCount(content.commentsCount)} onClick={onComment}>
              <AfriZiaIcon name="comment" size={26} />
            </RailButton>
            <RailButton
              label={content.linkedProductId ? 'Ajouter au panier' : 'Favoris'}
              count={content.linkedProductId ? 'Panier' : formatCount(content.favoritesCount)}
              active={isFavorited}
              onClick={onFavorite}
            >
              <AfriZiaIcon name={content.linkedProductId ? 'cart' : 'star'} size={26} />
            </RailButton>
            <RailButton label="Partager" count={formatCount(content.sharesCount)} onClick={onShare}>
              <AfriZiaIcon name="share" size={25} />
            </RailButton>
            {!isOwnContent && (
              <>
                <RailButton label="Envoyer un cadeau" onClick={onGift}>
                  <Gift size={24} strokeWidth={2} />
                </RailButton>
                <RailButton label={`Discuter avec ${content.authorName}`} onClick={onChat}>
                  <MessageCircle size={24} strokeWidth={2} />
                </RailButton>
              </>
            )}
          </div>
        </div>

      </div>
      )}

      {likeBurstActive && (
        <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden abc-like-burst">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(21,234,62,0.38),rgba(21,234,62,0.14)_28%,rgba(0,0,0,0)_68%)]" />
          <div className="abc-like-ring absolute left-1/2 top-1/2 h-72 w-72 rounded-full border-2 border-[#15EA3E]/70" />
          <div className="abc-like-ring absolute left-1/2 top-1/2 h-48 w-48 rounded-full border border-[#15EA3E]/70 [animation-delay:90ms]" />
          <div className="abc-like-pop absolute left-1/2 top-1/2 flex h-24 w-24 items-center justify-center rounded-full bg-[#15EA3E] text-black shadow-[0_0_46px_rgba(21,234,62,0.88)]">
            <AfriZiaIcon name="heart" size={42} />
          </div>
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
            <span
              key={angle}
              className="abc-like-spark absolute left-1/2 top-1/2 h-3 w-3 rounded-full bg-[#15EA3E] shadow-[0_0_16px_rgba(21,234,62,0.95)]"
              style={{ '--spark-angle': `${angle}deg` } as React.CSSProperties}
            />
          ))}
        </div>
      )}
    </article>
  );
}

type ShareAction = {
  id: string;
  label: string;
  icon: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
};

/** Bouton Envoyer/Partager : plateformes + toutes les actions sur la vidéo. */
function ShareActionsSheet({
  content,
  isOwnContent,
  playbackRate,
  onClose,
  onSystemShare,
  onCopyLink,
  onSendToChat,
  onNotInterested,
  onCyclePlaybackRate,
  onAddToStory,
  onDelete
}: {
  content: AfriMarketContent | null;
  isOwnContent: boolean;
  playbackRate: number;
  onClose: () => void;
  onSystemShare: () => void;
  onCopyLink: () => void;
  onSendToChat: () => void;
  onNotInterested: () => void;
  onCyclePlaybackRate: () => void;
  onAddToStory: () => void;
  onDelete: () => void;
}) {
  const [showStats, setShowStats] = useState(false);

  useEffect(() => {
    setShowStats(false);
  }, [content?.id]);

  if (!content) return null;

  const shareUrl = `${window.location.origin}/feed?post=${content.id}`;
  const shareText = `${getContentDisplayTitle(content)} - AfriZia`;
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(shareText);
  const mediaUrl = content.media[0]?.secureUrl || content.media[0]?.mediaUrl || content.coverURL;
  const openExternal = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
    onClose();
  };

  const platforms = [
    { id: 'zikchat', label: 'ZikChat', icon: <Send size={20} />, tone: 'bg-[#15EA3E] text-black', onClick: onSendToChat },
    { id: 'whatsapp', label: 'WhatsApp', icon: <MessageCircle size={20} />, tone: 'bg-[#25D366] text-white', onClick: () => openExternal(`https://wa.me/?text=${encodedText}%20${encodedUrl}`) },
    { id: 'facebook', label: 'Facebook', icon: <span className="text-lg font-black">f</span>, tone: 'bg-[#1877F2] text-white', onClick: () => openExternal(`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`) },
    { id: 'telegram', label: 'Telegram', icon: <Send size={19} />, tone: 'bg-[#229ED9] text-white', onClick: () => openExternal(`https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`) },
    { id: 'link', label: 'Copier le lien', icon: <Link2 size={20} />, tone: 'bg-white/12 text-white', onClick: onCopyLink },
    { id: 'more', label: 'Plus', icon: <Share2 size={19} />, tone: 'bg-white/12 text-white', onClick: onSystemShare }
  ];

  const actions: ShareAction[] = [
    { id: 'report', label: 'Signaler', icon: <Flag size={19} />, onClick: () => showComingSoon('Signaler une publication') },
    { id: 'pin', label: 'Épingler', icon: <Pin size={19} />, onClick: () => showComingSoon('Épingler une vidéo') },
    { id: 'not-interested', label: 'Pas intéressé', icon: <EyeOff size={19} />, onClick: onNotInterested },
    { id: 'stats', label: 'Données analytiques', icon: <ChartColumn size={19} />, onClick: () => setShowStats((current) => !current) },
    { id: 'story', label: 'Ajouter à la Story', icon: <CirclePlus size={19} />, onClick: onAddToStory },
    { id: 'speed', label: `Vitesse ${String(playbackRate).replace('.', ',')}×`, icon: <Gauge size={19} />, onClick: onCyclePlaybackRate },
    { id: 'duo', label: 'Duo', icon: <Users size={19} />, onClick: () => showComingSoon('Le Duo') },
    { id: 'collage', label: 'Collage', icon: <LayoutGrid size={19} />, onClick: () => showComingSoon('Le Collage') },
    { id: 'edit', label: 'Modifier', icon: <Pencil size={19} />, onClick: () => showComingSoon('La modification d’une publication') },
    { id: 'ads', label: 'Paramètres publicitaires', icon: <Megaphone size={19} />, onClick: () => showComingSoon('Les paramètres publicitaires') },
    { id: 'privacy', label: 'Confidentialité', icon: <Lock size={19} />, onClick: () => showComingSoon('Les paramètres de confidentialité') },
    {
      id: 'download',
      label: 'Télécharger',
      icon: <Download size={19} />,
      onClick: () => {
        if (!mediaUrl) {
          showFlash('Aucun média à télécharger pour cette publication.', 'error');
          return;
        }
        window.open(getDownloadUrl(mediaUrl), '_blank', 'noopener,noreferrer');
        showFlash('Téléchargement lancé.', 'success');
      }
    },
    ...(isOwnContent ? [{ id: 'delete', label: 'Supprimer', icon: <Trash2 size={19} />, danger: true, onClick: onDelete }] : [])
  ];

  return (
    <div className="absolute inset-0 z-[60] flex items-end bg-black/55 backdrop-blur-[2px]" onClick={onClose}>
      <section className="max-h-[82%] w-full overflow-y-auto rounded-t-[1.8rem] border-t border-white/10 bg-[#0B0F0B] px-4 pb-8 pt-3 scrollbar-hide" onClick={(event) => event.stopPropagation()}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black text-white">Envoyer à</h2>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-white/55" aria-label="Fermer">
            <X size={17} />
          </button>
        </div>
        <div className="scrollbar-hide mt-3 flex gap-4 overflow-x-auto pb-1">
          {platforms.map((platform) => (
            <button key={platform.id} type="button" onClick={platform.onClick} className="flex w-16 shrink-0 flex-col items-center gap-1.5">
              <span className={cn('flex h-12 w-12 items-center justify-center rounded-full', platform.tone)}>{platform.icon}</span>
              <span className="w-full truncate text-center text-[10px] font-semibold text-white/75">{platform.label}</span>
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-4 gap-x-2 gap-y-4 border-t border-white/[0.07] pt-4">
          {actions.map((action) => (
            <button key={action.id} type="button" onClick={action.onClick} className="flex flex-col items-center gap-1.5 text-center">
              <span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', action.danger ? 'bg-red-500/15 text-red-300' : 'bg-white/[0.07] text-white')}>{action.icon}</span>
              <span className={cn('line-clamp-2 text-[10px] font-semibold leading-tight', action.danger ? 'text-red-300' : 'text-white/75')}>{action.label}</span>
            </button>
          ))}
        </div>
        {showStats && (
          <div className="mt-4 grid grid-cols-5 gap-1.5 rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/[0.06] p-3 text-center">
            {[
              ['Vues', content.viewsCount],
              ['J’aime', content.likesCount],
              ['Comment.', content.commentsCount],
              ['Partages', content.sharesCount],
              ['Favoris', content.favoritesCount]
            ].map(([label, value]) => (
              <div key={String(label)}>
                <p className="text-sm font-black text-white">{formatCount(Number(value || 0))}</p>
                <p className="mt-0.5 text-[8.5px] font-bold uppercase tracking-wide text-white/45">{label}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function CommentPanel({
  content,
  comments,
  onClose,
  onAddComment,
  watchComments
}: {
  content: AfriMarketContent | null;
  comments: AfriMarketComment[];
  onClose: () => void;
  onAddComment: (text: string) => Promise<void>;
  watchComments: (contentId: string) => () => void;
}) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!content) return undefined;
    return watchComments(content.id);
  }, [content?.id]);

  if (!content) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || sending) return;

    setSending(true);
    try {
      await onAddComment(draft);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="absolute inset-0 z-50 flex items-end bg-black/72 backdrop-blur-md">
      <section className="flex max-h-[78%] w-full flex-col rounded-t-[2rem] border-t border-gray-800 bg-black">
        <div className="flex items-center justify-between border-b border-gray-900 px-5 py-4">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#15EA3E]">Commentaires</p>
            <h2 className="mt-1 truncate text-sm font-black text-white">{content.title}</h2>
          </div>
          <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-800 text-gray-500">
            <AfriZiaIcon name="close" size={19} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {comments.length ? (
            <div className="space-y-3">
              {comments.map((comment) => (
                <div key={comment.id} className="rounded-2xl border border-gray-900 bg-[#050505] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-xs font-black text-white">{comment.authorName}</p>
                    <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-gray-600">
                      {formatMarketTime(comment.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-medium leading-relaxed text-gray-300">{comment.text}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex min-h-[190px] flex-col items-center justify-center text-center">
              <AfriZiaIcon name="comment" size={30} className="text-gray-700" />
              <p className="mt-3 text-sm font-black text-white">Aucun commentaire</p>
              <p className="mt-1 text-xs text-gray-500">Sois le premier à reagir.</p>
            </div>
          )}
        </div>

        <form onSubmit={submit} className="flex items-end gap-2 border-t border-gray-900 px-4 py-3">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Écrire un commentaire..."
            rows={1}
            className="max-h-[92px] min-h-11 flex-1 resize-none rounded-xl border border-gray-800 bg-[#050505] px-4 py-3 text-xs font-semibold text-white outline-none focus:border-[#15EA3E]/50"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#15EA3E] text-black disabled:bg-gray-800 disabled:text-gray-500"
            aria-label="Envoyer le commentaire"
          >
            <AfriZiaIcon name="send" size={18} />
          </button>
        </form>
      </section>
    </div>
  );
}

function QuickPanelSheet({
  panel,
  cart,
  followedCount,
  onClose,
  onCheckout,
  onRemove
}: {
  panel: QuickPanel;
  cart: ReturnType<typeof useAppStore.getState>['cart'];
  followedCount: number;
  onClose: () => void;
  onCheckout: (productId: string) => void;
  onRemove: (productId: string) => void;
}) {
  if (!panel) return null;

  const title = panel === 'cart' ? 'Panier ABC' : panel === 'orders' ? 'Commandes' : 'Suivis';
  const subtitle = panel === 'cart'
    ? `${cart.length} article${cart.length > 1 ? 's' : ''} ajoute${cart.length > 1 ? 's' : ''}`
    : panel === 'orders'
      ? 'Tes commandes apparaîtront ici.'
      : `${followedCount} profil${followedCount > 1 ? 's' : ''} suivi${followedCount > 1 ? 's' : ''}`;

  return (
    <div className="absolute inset-0 z-50 flex items-end bg-black/70 backdrop-blur-md">
      <section className="max-h-[72%] w-full overflow-y-auto rounded-t-[2rem] border-t border-gray-800 bg-black p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#15EA3E]">{subtitle}</p>
            <h2 className="mt-1 text-lg font-black text-white">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-800 text-gray-500">
            <AfriZiaIcon name="close" size={19} />
          </button>
        </div>

        {panel === 'cart' && (
          cart.length ? (
            <div className="space-y-3">
              {cart.map((product) => (
                <div key={product.id} className="flex gap-3 rounded-2xl border border-gray-900 bg-[#050505] p-3">
                  <img loading="lazy" decoding="async" src={product.imageUrl} alt={product.name} className="h-16 w-16 rounded-xl object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-black text-white">{product.name}</p>
                    <p className="mt-1 truncate text-[10px] font-bold uppercase tracking-wide text-gray-500">{product.seller}</p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onCheckout(product.id)}
                        className="rounded-xl bg-[#15EA3E] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-black"
                      >
                        Acheter
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove(product.id)}
                        className="rounded-xl border border-gray-800 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-gray-500"
                      >
                        Retirer
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex min-h-[170px] flex-col items-center justify-center text-center">
              <AfriZiaIcon name="market" size={30} className="text-gray-700" />
              <p className="mt-3 text-sm font-black text-white">Panier vide</p>
              <p className="mt-1 text-xs leading-relaxed text-gray-500">Like une vidéo ou publication vendable pour l'ajouter automatiquement.</p>
            </div>
          )
        )}

        {panel === 'orders' && (
          <div className="flex min-h-[170px] flex-col items-center justify-center text-center">
            <AfriZiaIcon name="check" size={30} className="text-gray-700" />
            <p className="mt-3 text-sm font-black text-white">Aucune commande</p>
            <p className="mt-1 text-xs leading-relaxed text-gray-500">Les commandes confirmees depuis ZikPay seront listees ici.</p>
          </div>
        )}

        {panel === 'following' && (
          <div className="flex min-h-[170px] flex-col items-center justify-center text-center">
            <AfriZiaIcon name="profile" size={30} className="text-gray-700" />
            <p className="mt-3 text-sm font-black text-white">{followedCount ? 'Profils suivis' : 'Aucun suivi'}</p>
            <p className="mt-1 text-xs leading-relaxed text-gray-500">
              {followedCount ? 'Tes médias suivis sont bien gardés.' : 'Appuie sur Suivre dans ABC pour garder un créateur ou vendeur.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

export default function VideoFeed() {
  const { user, profile } = useFirebaseAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    abcContents,
    marketProducts,
    followedAuthors,
    mutualAuthors,
    likedContents,
    commentsByContent,
    loading,
    error,
    followAuthor,
    toggleLike,
    watchComments,
    addComment,
    recordShare,
    recordView,
    recordFavorite,
    deleteContent
  } = useAfriMarket();
  const openCheckout = useAppStore((state) => state.openCheckout);
  const addToCart = useAppStore((state) => state.addToCart);
  const removeFromCart = useAppStore((state) => state.removeFromCart);
  const cart = useAppStore((state) => state.cart);
  const [shareContent, setShareContent] = useState<AfriMarketContent | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [followPreferences, setFollowPreferences] = useState<Record<string, FollowPreference>>(() => readJsonStore(FOLLOW_PREFS_KEY, {}));
  const [hiddenContentIds, setHiddenContentIds] = useState<Record<string, boolean>>(() => readJsonStore(HIDDEN_CONTENT_KEY, {}));
  const [commentContent, setCommentContent] = useState<AfriMarketContent | null>(null);
  const [isSoundEnabled, setIsSoundEnabled] = useState(() => (
    window.localStorage.getItem(ABC_SOUND_PREF_KEY) === '1'
  ));
  const [likeBurstContentId, setLikeBurstContentId] = useState('');
  const [isFeedChromeHidden, setIsFeedChromeHidden] = useState(false);
  const [quickPanel, setQuickPanel] = useState<QuickPanel>(null);
  const [activeContentId, setActiveContentId] = useState('');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('for-you');
  const [feedStatus, setFeedStatus] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [favoriteContentIds, setFavoriteContentIds] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(window.localStorage.getItem(getFavoriteStorageKey()) || '{}') as Record<string, boolean>;
    } catch {
      return {};
    }
  });
  const followedCount = Object.keys(followedAuthors).length;
  const canAssociateProduct = hasMarketBusinessAccount(profile);
  const ownedMarketProducts = useMemo(
    () => marketProducts.filter((product) => product.authorId === user?.uid),
    [marketProducts, user?.uid]
  );
  const marketProductsById = useMemo(
    () => Object.fromEntries(marketProducts.map((product) => [product.id, product])),
    [marketProducts]
  );
  const isPlaybackBlocked = Boolean(commentContent || quickPanel);
  const postIdFromUrl = new URLSearchParams(location.search).get('post') || '';

  const filteredContents = useMemo(() => {
    const nextContents = abcContents.filter((content) => {
      if (hiddenContentIds[content.id] && content.id !== postIdFromUrl) return false;
      if (feedFilter === 'live') return Boolean(content.isLive || content.liveStatus === 'live');
      if (feedFilter === 'paid') return Boolean(content.linkedProductId);
      if (feedFilter === 'following' || feedFilter === 'friends') {
        return feedFilter === 'friends'
          ? Boolean(mutualAuthors[content.authorId])
          : Boolean(followedAuthors[content.authorId]);
      }
      return true;
    });

    if (!postIdFromUrl) return nextContents;

    const sharedPost = nextContents.find((content) => content.id === postIdFromUrl);
    if (!sharedPost) return nextContents;
    return [sharedPost, ...nextContents.filter((content) => content.id !== postIdFromUrl)];
  }, [abcContents, feedFilter, followedAuthors, hiddenContentIds, mutualAuthors, postIdFromUrl]);
  const activeContentIndex = useMemo(() => filteredContents.findIndex((item) => item.id === activeContentId), [filteredContents, activeContentId]);

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];

    const contentResults = abcContents
      .filter((content) => [
        content.title,
        content.description,
        content.authorName,
        content.category,
        content.offerModule
      ].join(' ').toLowerCase().includes(query))
      .slice(0, 8)
      .map((content) => ({
        id: `post-${content.id}`,
        title: content.title,
        meta: `${content.authorName} - ${content.category || 'ABC'}`,
        image: content.coverURL || content.authorAvatar || '',
        route: `/feed?post=${content.id}`,
        type: content.linkedProductId ? 'Pub liée' : 'Publication'
      }));

    const authorResults = Array.from(
      new Map<string, AfriMarketContent>(
        abcContents
          .filter((content) => [content.authorName, content.description].join(' ').toLowerCase().includes(query))
          .map((content) => [content.authorId, content])
      ).values()
    )
      .slice(0, 5)
      .map((content) => ({
        id: `author-${content.authorId}`,
        title: content.authorName,
        meta: 'Utilisateur ABC',
        image: content.authorAvatar || '',
        route: `/u/${content.authorId}`,
        type: 'Profil'
      }));

    const productResults = marketProducts
      .filter((product) => [
        product.title,
        product.description,
        product.authorName,
        product.category,
        product.offerModule
      ].join(' ').toLowerCase().includes(query))
      .slice(0, 8)
      .map((product) => ({
        id: `product-${product.id}`,
        title: product.title,
        meta: `${product.target === 'offer' ? 'Offre' : 'Produit'} - ${formatMarketPrice(product.villagePrice || product.price, product.currency) || product.category}`,
        image: product.coverURL || '',
        route: `/market/${product.id}`,
        type: product.target === 'offer' ? 'Offre' : 'Produit'
      }));

    return [...authorResults, ...contentResults, ...productResults].slice(0, 14);
  }, [abcContents, marketProducts, searchQuery]);

  useEffect(() => {
    const wantsPublish = new URLSearchParams(location.search).get('publish') === '1';
    if (!wantsPublish) return;
    if (!user) {
      navigate('/login', { replace: true, state: { next: '/create?intent=media' } });
      return;
    }
    // Publication unique via AfriStudio (caméra, galerie, aperçu, envoi en arrière-plan).
    navigate('/create?intent=media', { replace: true });
  }, [location.search, navigate, user]);

  useEffect(() => {
    if (!activeContentId) return undefined;
    const content = abcContents.find((item) => item.id === activeContentId);
    if (!content) return undefined;
    // Une vue est comptée après 2 secondes de visionnage.
    const timer = window.setTimeout(() => void recordView(content), 2000);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeContentId]);

  useEffect(() => {
    window.localStorage.setItem(ABC_SOUND_PREF_KEY, isSoundEnabled ? '1' : '0');
  }, [isSoundEnabled]);

  useEffect(() => {
    try {
      const storedFavorites = JSON.parse(window.localStorage.getItem(getFavoriteStorageKey(user?.uid)) || '{}') as Record<string, boolean>;
      setFavoriteContentIds(storedFavorites);
    } catch {
      setFavoriteContentIds({});
    }
  }, [user?.uid]);

  useEffect(() => {
    if (!feedStatus) return undefined;
    const timer = window.setTimeout(() => setFeedStatus(''), 3200);
    return () => window.clearTimeout(timer);
  }, [feedStatus]);

  useEffect(() => {
    if (!filteredContents.length) {
      setActiveContentId('');
      return;
    }

    setActiveContentId((current) => (
      current && filteredContents.some((content) => content.id === current)
        ? current
        : filteredContents[0].id
    ));
  }, [filteredContents]);

  const getShareUrl = (content: AfriMarketContent) => `${window.location.origin}/feed?post=${content.id}`;

  const handleShare = async (content: AfriMarketContent) => {
    const shareUrl = getShareUrl(content);
    const displayTitle = getContentDisplayTitle(content);
    const shareText = `${displayTitle} - AfriZia`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: displayTitle,
          text: shareText,
          url: shareUrl
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showFlash('Lien copié.', 'success');
      }

      setShareContent(null);
      await recordShare(content);
    } catch (shareError) {
      console.error('Partage ABC impossible:', shareError);
    }
  };

  const copyShareLink = async (content: AfriMarketContent) => {
    try {
      await navigator.clipboard.writeText(getShareUrl(content));
      showFlash('Lien copié.', 'success');
      setShareContent(null);
      void recordShare(content).catch(() => undefined);
    } catch {
      showFlash('Copie impossible sur cet appareil.', 'error');
    }
  };

  const sendToZikChat = async (content: AfriMarketContent) => {
    try {
      await navigator.clipboard?.writeText(getShareUrl(content));
    } catch {
      // La copie peut être refusée : on ouvre quand même ZikChat.
    }
    setShareContent(null);
    void recordShare(content).catch(() => undefined);
    showFlash('Lien copié : colle-le dans la discussion de ton choix.', 'success');
    navigate('/chat');
  };

  const cyclePlaybackRate = () => {
    setPlaybackRate((current) => {
      const next = PLAYBACK_RATES[(PLAYBACK_RATES.indexOf(current) + 1) % PLAYBACK_RATES.length] || 1;
      showFlash(`Vitesse de lecture : ${String(next).replace('.', ',')}×`, 'info');
      return next;
    });
  };

  const markNotInterested = (content: AfriMarketContent) => {
    setHiddenContentIds((current) => {
      const next = { ...current, [content.id]: true };
      window.localStorage.setItem(HIDDEN_CONTENT_KEY, JSON.stringify(next));
      return next;
    });
    setShareContent(null);
    showFlash('Compris : tu verras moins de contenus de ce type.', 'success');
  };

  const setFollowPreference = (content: AfriMarketContent, preference: FollowPreference) => {
    if (!user) {
      navigate('/login', { state: { next: `/feed?post=${content.id}` } });
      return;
    }
    if (!followedAuthors[content.authorId]) void followAuthor(content);
    setFollowPreferences((current) => {
      const next = { ...current, [content.authorId]: preference };
      window.localStorage.setItem(FOLLOW_PREFS_KEY, JSON.stringify(next));
      return next;
    });
    showFlash(`${content.authorName} : ${followPreferenceLabels[preference]}.`, 'success');
  };

  const openCreatorChat = (content: AfriMarketContent) => {
    if (!user) {
      navigate('/login', { state: { next: `/feed?post=${content.id}` } });
      return;
    }
    navigate(`/chat?contact=${encodeURIComponent(content.authorId)}&name=${encodeURIComponent(content.authorName)}&status=${encodeURIComponent('Créateur ZikTok')}&avatar=${encodeURIComponent(content.authorAvatar || '')}`);
  };

  const removeContent = async (content: AfriMarketContent) => {
    if (!window.confirm('Supprimer définitivement cette publication ?')) return;
    try {
      await deleteContent(content);
      setShareContent(null);
      showFlash('Publication supprimée.', 'success');
    } catch (deleteError) {
      showFlash(toFrenchPublishError(deleteError, 'Suppression impossible pour le moment.'), 'error');
    }
  };

  const handleVillageShare = async (content: AfriMarketContent) => {
    if (!user) {
      navigate('/login', { state: { next: `/feed?post=${content.id}` } });
      return;
    }
    if (!content.linkedProductId) return;
    const linkedProduct = content.linkedProductId ? marketProductsById[content.linkedProductId] : undefined;
    const product = linkedProduct || content;

    setFeedStatus('');
    try {
      await shareVillageDealToAfriChat({
        user,
        profile,
        product: toCheckoutProduct(product)
      });
      setFeedStatus('Prix Village partage dans ZikChat.');
      navigate(`/chat?contact=${encodeURIComponent(content.authorId)}&name=${encodeURIComponent(content.authorName)}&status=${encodeURIComponent('Prix Village')}&avatar=${encodeURIComponent(content.authorAvatar || '')}`);
    } catch (shareError) {
      setFeedStatus(shareError instanceof Error ? shareError.message : 'Partage Prix Village impossible.');
    }
  };

  const handleLike = async (content: AfriMarketContent) => {
    const isAlreadyLiked = Boolean(likedContents[content.id]);
    if (!isAlreadyLiked) {
      setLikeBurstContentId(content.id);
      window.setTimeout(() => {
        setLikeBurstContentId((current) => current === content.id ? '' : current);
      }, 1350);
    }

    await toggleLike(content);
  };

  const handleFavorite = (content: AfriMarketContent) => {
    if (!user) {
      navigate('/login', { state: { next: `/feed?post=${content.id}` } });
      return;
    }

    if (content.linkedProductId) {
      const linkedProduct = marketProductsById[content.linkedProductId];
      if (!linkedProduct) {
        setFeedStatus('Produit ou offre associé introuvable.');
        return;
      }
      addToCart(toCheckoutProduct(linkedProduct));
      setQuickPanel('cart');
      setFeedStatus(linkedProduct.target === 'offer' ? 'Offre ajoutée au panier.' : 'Produit ajouté au panier.');
      return;
    }

    const willBeFavorite = !favoriteContentIds[content.id];
    setFavoriteContentIds((current) => {
      const next = {
        ...current,
        [content.id]: !current[content.id]
      };
      if (!next[content.id]) delete next[content.id];
      window.localStorage.setItem(getFavoriteStorageKey(user.uid), JSON.stringify(next));
      return next;
    });
    void recordFavorite(content, willBeFavorite);
    setFeedStatus(favoriteContentIds[content.id] ? 'Publication retirée des favoris.' : 'Publication ajoutée aux favoris.');
  };

  return (
    <div className="abc-feed-surface relative h-full w-full overflow-hidden bg-black">
      {!isFeedChromeHidden && (
      <div className="pointer-events-auto absolute inset-x-0 top-0 z-30 px-3 pt-5">
          <div className="flex items-center justify-between gap-1 bg-transparent p-1">
            {[
              { id: 'live' as FeedFilter, label: 'Live' },
              { id: 'for-you' as FeedFilter, label: 'Pour moi' },
              { id: 'following' as FeedFilter, label: 'Suivi' },
              { id: 'paid' as FeedFilter, label: 'Payant' },
              { id: 'friends' as FeedFilter, label: 'Amis' }
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFeedFilter(item.id)}
                className={cn(
                  'relative h-8 min-w-0 shrink px-2 text-[12px] font-black drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-colors',
                  feedFilter === item.id
                    ? 'text-white after:absolute after:bottom-0.5 after:left-1/2 after:h-[3px] after:w-5 after:-translate-x-1/2 after:rounded-full after:bg-[#15EA3E]'
                    : 'text-white/70'
                )}
              >
                {item.label}
              </button>
            ))}
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-colors active:bg-white/10"
            aria-label="Rechercher dans ABC"
          >
            <AfriZiaIcon name="search" size={16} />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!user) {
                navigate('/login', { state: { next: '/feed' } });
                return;
              }
              navigate('/notifications');
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-colors active:bg-white/10"
            aria-label="Notifications"
          >
            <AfriZiaIcon name="notifications" size={17} />
          </button>
          </div>
      </div>
      )}

      {isSearchOpen && (
        <div className="absolute inset-0 z-50 bg-black/82 px-4 pt-5 backdrop-blur-xl">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const firstResult = searchResults[0];
              if (!firstResult) return;
              setIsSearchOpen(false);
              setSearchQuery('');
              navigate(firstResult.route);
            }}
            className="rounded-[1.35rem] border border-[#15EA3E]/24 bg-[#050705] p-3 shadow-[0_18px_42px_rgba(0,0,0,0.48)]"
          >
            <div className="flex items-center gap-2">
              <AfriZiaIcon name="search" size={17} className="text-[#15EA3E]" />
              <input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                autoFocus
                placeholder="Rechercher contenu, utilisateur, produit..."
                className="h-10 min-w-0 flex-1 bg-transparent text-xs font-bold text-white outline-none placeholder:text-white/35"
              />
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setSearchQuery('');
                }}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-white/62"
                aria-label="Fermer la recherche"
              >
                <AfriZiaIcon name="close" size={14} />
              </button>
            </div>
          </form>

          <section className="mt-3 max-h-[calc(100%-5.5rem)] overflow-y-auto rounded-[1.35rem] border border-white/10 bg-[#050705]/94 p-2 scrollbar-hide">
            {searchQuery.trim() && searchResults.length ? (
              <div className="grid gap-1.5">
                {searchResults.map((result) => (
                  <button
                    key={result.id}
                    type="button"
                    onClick={() => {
                      setIsSearchOpen(false);
                      setSearchQuery('');
                      navigate(result.route);
                    }}
                    className="flex items-center gap-3 rounded-2xl p-2.5 text-left active:bg-white/[0.06]"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.05] text-[#15EA3E]">
                      {result.image ? <img loading="lazy" decoding="async" src={result.image} alt="" className="h-full w-full object-cover" /> : <AfriZiaIcon name="search" size={16} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-black text-white">{result.title}</span>
                      <span className="mt-0.5 block truncate text-[10px] font-bold text-white/42">{result.type} - {result.meta}</span>
                    </span>
                    <AfriZiaIcon name="arrow" size={13} className="text-[#15EA3E]" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex min-h-[180px] flex-col items-center justify-center text-center">
                <AfriZiaIcon name="search" size={28} className="text-white/20" />
                <p className="mt-3 text-sm font-black text-white">{searchQuery.trim() ? 'Aucun résultat' : 'Recherche ABC'}</p>
                <p className="mt-1 max-w-[240px] text-xs font-semibold leading-relaxed text-white/42">
                  Trouve une publication, un utilisateur, une publicité, un produit ou une offre.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {error && (
        <div className="absolute left-4 right-4 top-20 z-20 rounded-2xl border border-red-500/20 bg-red-500/10 p-3 text-xs font-semibold text-red-200">
          {error}
        </div>
      )}

      {feedStatus && (
        <div className={cn(
          'absolute left-4 right-4 top-20 z-20 rounded-2xl border p-3 text-xs font-semibold',
          feedStatus.includes('impossible') || feedStatus.includes('introuvable') || feedStatus.includes('pas encore disponible')
            ? 'border-red-500/20 bg-red-500/10 text-red-200'
            : 'border-[#15EA3E]/25 bg-[#15EA3E]/10 text-[#15EA3E]'
        )}>
          {feedStatus}
        </div>
      )}

      {loading ? (
        <AfriZiaLoadingState label="Chargement ABC" className="h-full px-10" />
      ) : filteredContents.length ? (
        <div className="h-full w-full snap-y snap-mandatory overflow-y-scroll scrollbar-hide">
          {filteredContents.map((content, index) => {
            const linkedProduct = content.linkedProductId ? marketProductsById[content.linkedProductId] : undefined;
            const productRoute = content.linkedProductId || linkedProduct ? `/market/${content.linkedProductId || linkedProduct?.id}` : `/market/${content.id}`;

            return (
            <FeedItem
              key={content.id}
              content={content}
              linkedProduct={linkedProduct}
              isOwnContent={content.authorId === user?.uid}
              isFollowed={Boolean(followedAuthors[content.authorId])}
              followPreference={followPreferences[content.authorId]}
              isLiked={Boolean(likedContents[content.id])}
              isFavorited={Boolean(content.linkedProductId ? cart.some((item) => item.id === content.linkedProductId) : favoriteContentIds[content.id])}
              isActive={!isPlaybackBlocked && activeContentId === content.id}
              shouldLoadMedia={activeContentIndex < 0 ? index < 2 : Math.abs(index - activeContentIndex) <= 1}
              soundEnabled={isSoundEnabled}
              playbackRate={playbackRate}
              likeBurstActive={likeBurstContentId === content.id}
              isChromeHidden={isFeedChromeHidden}
              onBuy={() => {
                const product = linkedProduct || (!content.linkedProductId ? content : null);
                if (product) {
                  openCheckout(toCheckoutProduct(product));
                } else {
                  navigate(productRoute);
                }
              }}
              onOpenProduct={() => navigate(productRoute)}
              onVillage={() => handleVillageShare(content)}
              onFollow={() => {
                if (!user) {
                  navigate('/login', { state: { next: `/feed?post=${content.id}` } });
                  return;
                }
                void followAuthor(content);
              }}
              onFollowPreference={(preference) => setFollowPreference(content, preference)}
              onLike={() => handleLike(content)}
              onComment={() => setCommentContent(content)}
              onShare={() => setShareContent(content)}
              onFavorite={() => handleFavorite(content)}
              onGift={() => showComingSoon('Les cadeaux (Gift)')}
              onChat={() => openCreatorChat(content)}
              onDelete={() => void removeContent(content)}
              onCyclePlaybackRate={cyclePlaybackRate}
              onToggleSound={() => setIsSoundEnabled((current) => !current)}
              onToggleChrome={() => setIsFeedChromeHidden((current) => !current)}
              onVisible={() => setActiveContentId(content.id)}
            />
            );
          })}
        </div>
      ) : (
        <div className="flex h-full flex-col items-center justify-center px-10 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-gray-800 bg-[#050505] text-[#15EA3E]">
            <AfriZiaIcon name="video" size={28} />
          </div>
          <h2 className="mt-5 text-lg font-black text-white">{feedFilter === 'live' ? 'Aucun live pour le moment' : 'Aucune publication'}</h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-500">
            {feedFilter === 'live'
              ? 'Les directs ABC seront disponibles dans une prochaine version.'
              : abcContents.length ? 'Aucune publication dans ce filtre.' : 'Ajoute une vidéo ou plusieurs photos.'}
          </p>
          <button
            type="button"
            onClick={() => {
              if (feedFilter === 'live') {
                setFeedStatus("La fonctionnalité Live ABC n'est pas encore disponible.");
                return;
              }
              if (!user) {
                navigate('/login', { state: { next: '/create?intent=media' } });
                return;
              }
              navigate('/create?intent=media');
            }}
            className="mt-5 rounded-2xl bg-[#15EA3E] px-5 py-3 text-xs font-black uppercase tracking-widest text-black"
          >
            {feedFilter === 'live' ? 'Lancer un live' : 'Publier'}
          </button>
        </div>
      )}

      <ShareActionsSheet
        content={shareContent}
        isOwnContent={Boolean(shareContent && shareContent.authorId === user?.uid)}
        playbackRate={playbackRate}
        onClose={() => setShareContent(null)}
        onSystemShare={() => shareContent && void handleShare(shareContent)}
        onCopyLink={() => shareContent && void copyShareLink(shareContent)}
        onSendToChat={() => shareContent && void sendToZikChat(shareContent)}
        onNotInterested={() => shareContent && markNotInterested(shareContent)}
        onCyclePlaybackRate={cyclePlaybackRate}
        onAddToStory={() => {
          setShareContent(null);
          showFlash('Choisis ton média pour l’ajouter à ta Story.', 'info');
          navigate('/chat?space=story');
        }}
        onDelete={() => shareContent && void removeContent(shareContent)}
      />

      <CommentPanel
        content={commentContent}
        comments={commentContent ? commentsByContent[commentContent.id] || [] : []}
        onClose={() => setCommentContent(null)}
        onAddComment={(text) => commentContent ? addComment(commentContent, text) : Promise.resolve()}
        watchComments={watchComments}
      />

      <QuickPanelSheet
        panel={quickPanel}
        cart={cart}
        followedCount={followedCount}
        onClose={() => setQuickPanel(null)}
        onCheckout={(productId) => {
          const product = cart.find((item) => item.id === productId);
          if (product) {
            setQuickPanel(null);
            openCheckout(product);
          }
        }}
        onRemove={removeFromCart}
      />
    </div>
  );
}
