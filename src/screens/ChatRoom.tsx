import React, { ChangeEvent, FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { get, off, onValue, push, ref, runTransaction, serverTimestamp, set, update } from 'firebase/database';
import { AfriZiaIcon, AfriZiaIconName } from '../components/AfriZiaIcon';
import { AfriZiaLoadingState } from '../components/AfriZiaLottie';
import { AfriChatContact, AfriChatMessage, AfriChatThread, formatChatTime, isChatPresenceVisible, setChatPresenceVisible, useAfriChat } from '../hooks/useAfriChat';
import { showComingSoon, showFlash } from '../store/useNotificationCenter';
import { shareLink } from '../lib/shareLink';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { isCloudinaryReady, uploadMediaToCloudinary } from '../lib/cloudinary';
import { realtimeDb } from '../lib/firebase';
import { getMediaFileKind } from '../lib/mediaFile';
import { cn } from '../lib/utils';

type ChatSpace = 'chat' | 'story' | 'village' | 'call';
type ChatFilter = 'all' | 'unread' | 'read' | 'groups' | 'contacts';

const translateAfriChatText = (value: string) => {
  const trimmedValue = value.trim();
  if (!trimmedValue) return '';

  const translated = trimmedValue
    .replace(/\bhello\b/gi, 'bonjour')
    .replace(/\bhi\b/gi, 'salut')
    .replace(/\bthanks\b/gi, 'merci')
    .replace(/\bthank you\b/gi, 'merci')
    .replace(/\bprice\b/gi, 'prix')
    .replace(/\bdelivery\b/gi, 'livraison')
    .replace(/\bpayment\b/gi, 'paiement')
    .replace(/\bproduct\b/gi, 'produit')
    .replace(/\border\b/gi, 'commande')
    .replace(/\bmarket\b/gi, 'marché')
    .replace(/\bshop\b/gi, 'boutique')
    .replace(/\bbonjour\b/gi, 'hello')
    .replace(/\bsalut\b/gi, 'hi')
    .replace(/\bmerci\b/gi, 'thanks')
    .replace(/\bprix\b/gi, 'price')
    .replace(/\blivraison\b/gi, 'delivery')
    .replace(/\bpaiement\b/gi, 'payment')
    .replace(/\bproduit\b/gi, 'product')
    .replace(/\bcommande\b/gi, 'order')
    .replace(/\bmarché\b/gi, 'market')
    .replace(/\bboutique\b/gi, 'shop');

  return translated === trimmedValue ? `[Traduction ZikChat]\n${trimmedValue}` : translated;
};

type ContactPickerContact = {
  name?: string[];
  tel?: string[];
  email?: string[];
};

type NavigatorWithContacts = Navigator & {
  contacts?: {
    select: (
      properties: Array<'name' | 'tel' | 'email'>,
      options?: { multiple?: boolean }
    ) => Promise<ContactPickerContact[]>;
  };
};

type ChatStory = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  caption: string;
  mediaUrl: string;
  resourceType: 'image' | 'video';
  createdAt: number;
  expiresAt: number;
  viewsCount?: number;
  kissesCount?: number;
};

type ContactRequest = {
  id: string;
  fromId: string;
  fromName: string;
  fromAvatar?: string;
  fromEmail?: string;
  fromPhone?: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt?: number;
};

type RawUserProfile = {
  uid?: string;
  email?: string;
  displayName?: string;
  businessName?: string;
  photoURL?: string;
  logoURL?: string;
  phone?: string;
  phoneLocal?: string;
  city?: string;
  country?: string;
};

type ContactSearchResult = {
  id: string;
  profile: RawUserProfile;
};

type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
};

type WindowWithBarcodeDetector = Window & {
  BarcodeDetector?: BarcodeDetectorConstructor;
};

const getThreadParticipantId = (thread: AfriChatThread, currentUserId?: string | null) => {
  if (!currentUserId) return '';
  if (thread.participantId && thread.participantId !== currentUserId && !thread.participantId.startsWith('device_')) {
    return thread.participantId;
  }
  if (thread.type && !['direct', 'support'].includes(thread.type)) return '';

  return thread.id
    .split('_')
    .find((part) => part && part !== currentUserId && !part.startsWith('device_')) || '';
};

const chatSpaces: Array<{ id: ChatSpace; label: string; icon: AfriZiaIconName }> = [
  { id: 'chat', label: 'Chat', icon: 'chat' },
  { id: 'story', label: 'Story', icon: 'video' },
  { id: 'village', label: 'Village', icon: 'hub' },
  { id: 'call', label: 'Appel', icon: 'phone' }
];

const getInitials = (value: string) => {
  const initials = value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return initials || 'AF';
};

const getChatActionErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    const message = record.message || record.code || record.error;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
};

function Avatar({ title, src, size = 'md' }: { title: string; src?: string; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <div className={cn(
      'relative shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-[#101010]',
      size === 'sm' && 'h-9 w-9 rounded-xl',
      size === 'md' && 'h-12 w-12',
      size === 'lg' && 'h-14 w-14'
    )}>
      {src ? (
        <img loading="lazy" decoding="async" src={src} alt={title} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#15EA3E]/10 text-xs font-black text-[#15EA3E]">
          {getInitials(title)}
        </div>
      )}
    </div>
  );
}

function EmptyState({ icon, title, body }: { icon: AfriZiaIconName; title: string; body: string }) {
  if (title === 'Chargement') {
    return <AfriZiaLoadingState label="Chargement des discussions" className="min-h-[260px]" />;
  }

  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center px-8 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-gray-800 bg-[#0A0A0A] text-gray-400">
        <AfriZiaIcon name={icon} size={24} />
      </div>
      <h3 className="text-sm font-black uppercase tracking-wide text-white">{title}</h3>
      <p className="mt-2 max-w-[260px] text-xs leading-relaxed text-gray-500">{body}</p>
    </div>
  );
}

function ChatSpaceIcon({ id, icon, active }: { id: ChatSpace; icon: AfriZiaIconName; active: boolean }) {
  return (
    <span className={cn(
      'relative flex h-8 w-8 items-center justify-center rounded-full transition-all',
      active ? 'text-[#15EA3E]' : 'text-white/42'
    )}>
      <AfriZiaIcon name={icon} size={18} />
    </span>
  );
}

const ZIK_AVATAR_TONES = ['is-green', 'is-blue', 'is-orange', 'is-purple', 'is-pink', 'is-yellow'];
const getZikAvatarTone = (seed: string) => {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  return ZIK_AVATAR_TONES[Math.abs(hash) % ZIK_AVATAR_TONES.length];
};
const isSquareThread = (thread: AfriChatThread) => ['group', 'village', 'kyaghanda', 'support'].includes(thread.type || '') || Boolean(thread.productId);
// Icône d'aperçu déduite du dernier message (vocal, facture, photo...).
const getThreadPreviewIcon = (text = ''): AfriZiaIconName | null => {
  const value = text.toLowerCase();
  if (!value) return null;
  if (value.includes('vocal')) return 'mic';
  if (/facture|paiement|payé|zikpay/.test(value)) return 'pay';
  if (/commande|livraison/.test(value)) return 'order';
  if (/photo|image/.test(value)) return 'gallery';
  if (/vidéo|video/.test(value)) return 'video';
  if (/position|localisation/.test(value)) return 'location';
  if (/fichier|document/.test(value)) return 'file';
  return null;
};

function ZikPinIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 4h6l-1 5 3 3v2H7v-2l3-3-1-5Z" />
      <path d="M12 14v6" />
    </svg>
  );
}

function ZikAvatar({ thread, size = 'md' }: { thread: AfriChatThread; size?: 'sm' | 'md' }) {
  return (
    <span className={cn('zikchat-avatar', size === 'sm' && 'is-sm', isSquareThread(thread) && 'is-square', !thread.avatarURL && getZikAvatarTone(thread.title || thread.id))}>
      {thread.avatarURL ? (
        <img loading="lazy" decoding="async" src={thread.avatarURL} alt={thread.title} />
      ) : thread.type === 'support' || (thread.productId && !thread.type) ? (
        <AfriZiaIcon name="cart" size={size === 'sm' ? 15 : 19} />
      ) : (
        getInitials(thread.title)
      )}
    </span>
  );
}

// Appui long (ou clic droit) pour épingler une discussion.
const useLongPress = (onLongPress?: () => void) => {
  const timer = React.useRef<number | null>(null);
  const fired = React.useRef(false);
  const clear = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    fired,
    handlers: onLongPress ? {
      onPointerDown: (event: React.PointerEvent) => {
        fired.current = false;
        clear();
        if (event.button !== 0) return;
        timer.current = window.setTimeout(() => {
          timer.current = null;
          fired.current = true;
          onLongPress();
        }, 550);
      },
      onPointerUp: clear,
      onPointerLeave: clear,
      onPointerCancel: clear,
      onContextMenu: (event: React.MouseEvent) => {
        event.preventDefault();
        // Sur Android l'appui long déclenche aussi contextmenu : une seule bascule.
        if (fired.current) return;
        clear();
        fired.current = true;
        onLongPress();
      }
    } : {}
  };
};

function ThreadRow({ thread, active, currentUserId, onOpen, pinned = false, onTogglePin }: { key?: React.Key; thread: AfriChatThread; active: boolean; currentUserId?: string; onOpen: () => void; pinned?: boolean; onTogglePin?: () => void }) {
  const unreadCount = Number(thread.unreadCount || 0);
  const isConnected = Boolean(thread.participantOnline);
  const isMineLastMessage = Boolean(currentUserId && thread.lastMessageSenderId === currentUserId);
  const lastMessageStatus = isMineLastMessage ? thread.lastMessageStatus : undefined;
  const previewIcon = getThreadPreviewIcon(thread.lastMessage);
  const { fired, handlers } = useLongPress(onTogglePin);

  return (
    <button
      type="button"
      onClick={() => {
        if (fired.current) {
          fired.current = false;
          return;
        }
        onOpen();
      }}
      {...handlers}
      className={cn('africhat-thread-row zikchat-row', active && 'is-active', unreadCount > 0 && 'is-unread')}
    >
      <span className="relative shrink-0">
        <ZikAvatar thread={thread} />
        {isConnected && <span className="zikchat-online" aria-label="En ligne" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="zikchat-row-name truncate">{thread.title}</span>
          {pinned && <span className="zikchat-row-pin" aria-label="Épinglée"><ZikPinIcon size={11} /></span>}
        </span>
        <span className="zikchat-row-preview mt-1 flex min-w-0 items-center gap-1.5">
          {previewIcon && <AfriZiaIcon name={previewIcon} size={13} className="shrink-0" />}
          <span className="truncate">{thread.lastMessage || 'Aucun message pour le moment'}</span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5 self-stretch py-0.5">
        <span className="zikchat-row-time">{formatChatTime(thread.lastMessageAt)}</span>
        {unreadCount > 0 ? (
          <span className="zikchat-badge">{unreadCount}</span>
        ) : lastMessageStatus ? (
          <span className={cn('zikchat-ticks', lastMessageStatus === 'read' && 'is-read')} aria-label={lastMessageStatus === 'read' ? 'Lu' : 'Envoyé'}>
            <MessageStatusTicks status={lastMessageStatus} />
          </span>
        ) : null}
      </span>
    </button>
  );
}

function PinnedThreadCard({ thread, featured, onOpen, onUnpin }: { key?: React.Key; thread: AfriChatThread; featured: boolean; onOpen: () => void; onUnpin: () => void }) {
  const previewIcon = getThreadPreviewIcon(thread.lastMessage);
  const { fired, handlers } = useLongPress(onUnpin);
  return (
    <button
      type="button"
      onClick={() => {
        if (fired.current) {
          fired.current = false;
          return;
        }
        onOpen();
      }}
      {...handlers}
      className={cn('zikchat-pin-card', featured && 'is-featured')}
    >
      <span className="flex items-start justify-between gap-2">
        <ZikAvatar thread={thread} size="sm" />
        <span className="zikchat-row-time">{formatChatTime(thread.lastMessageAt)}</span>
      </span>
      <span className="zikchat-pin-name mt-2.5 block truncate">{thread.title}</span>
      <span className="zikchat-row-preview mt-1 flex min-w-0 items-center gap-1">
        {previewIcon && <AfriZiaIcon name={previewIcon} size={12} className="shrink-0" />}
        <span className="truncate">{thread.lastMessage || 'Aucun message'}</span>
      </span>
    </button>
  );
}

function ContactRow({ contact, onOpen, disabled = false }: { key?: React.Key; contact: AfriChatContact; onOpen: () => void | Promise<void>; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={disabled}
      className={cn(
        'africhat-contact-row flex w-full items-center gap-3 rounded-2xl border border-gray-900 bg-[#050505] p-3 text-left transition-colors hover:border-gray-700 hover:bg-[#0A0A0A]',
        disabled && 'cursor-not-allowed opacity-55 hover:border-gray-900 hover:bg-[#050505]'
      )}
    >
      <Avatar title={contact.displayName} src={contact.avatarURL} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-black text-white">{contact.displayName}</p>
        <p className="mt-1 truncate text-xs text-gray-500">{contact.status || 'Disponible sur ZikChat'}</p>
      </div>
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#15EA3E]/10 text-[#15EA3E]">
        <AfriZiaIcon name={disabled ? 'check' : 'send'} size={17} />
      </div>
    </button>
  );
}

function MessageStatusTicks({ status }: { status?: AfriChatMessage['status'] }) {
  if (status === 'read') {
    return (
      <span className="relative inline-flex w-4 text-[#15EA3E]" aria-label="Lu">
        <AfriZiaIcon name="check" size={12} className="absolute left-0" />
        <AfriZiaIcon name="check" size={12} className="absolute left-1.5" />
      </span>
    );
  }

  if (status === 'delivered') {
    return (
      <span className="relative inline-flex w-4 text-white/48" aria-label="Envoye">
        <AfriZiaIcon name="check" size={12} className="absolute left-0" />
        <AfriZiaIcon name="check" size={12} className="absolute left-1.5" />
      </span>
    );
  }

  if (status === 'sent') {
    return (
      <span aria-label="Envoyé" className="inline-flex text-white/48">
        <AfriZiaIcon name="check" size={12} />
      </span>
    );
  }

  return (
    <span aria-label="En attente" className="inline-flex text-white/40">
      <AfriZiaIcon name="check" size={12} />
    </span>
  );
}

const linkPattern = /(https?:\/\/[^\s]+|\/chat\?village=[^\s]+)/g;

function MessageText({ text }: { text: string }) {
  const parts = text.split(linkPattern).filter(Boolean);

  return (
    <p className="africhat-message-text whitespace-pre-wrap text-[13px] font-medium leading-relaxed">
      {parts.map((part, index) => {
        const isLink = /^(https?:\/\/[^\s]+|\/chat\?village=[^\s]+)$/.test(part);
        if (!isLink) return <span key={`${part}-${index}`}>{part}</span>;

        return (
          <a
            key={`${part}-${index}`}
            href={part}
            className="font-black text-[#15EA3E] underline decoration-[#15EA3E]/35 underline-offset-4"
            target={part.startsWith('http') ? '_blank' : undefined}
            rel={part.startsWith('http') ? 'noreferrer' : undefined}
          >
            {part}
          </a>
        );
      })}
    </p>
  );
}

const formatAudioClock = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

// Message vocal façon WhatsApp : compact, avec la photo de l'expéditeur et la durée.
function VoiceLineMessage({ src, isMine, avatarURL, senderName }: { src: string; isMine: boolean; avatarURL?: string; senderName?: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const bars = [10, 18, 12, 22, 15, 26, 11, 20, 16, 24, 12, 19, 14, 23, 17, 12, 21, 15, 25, 11, 18, 13];

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play();
      return;
    }
    audio.pause();
  };

  const seek = (event: React.MouseEvent<HTMLButtonElement>) => {
    const audio = audioRef.current;
    if (!audio || !audio.duration) {
      togglePlay();
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    if (audio.paused) void audio.play();
  };

  return (
    <div className={cn(
      'africhat-voice-bubble flex w-[15.5rem] max-w-full items-center gap-2 rounded-2xl border px-2 py-2',
      isMine ? 'rounded-br-md border-[#15EA3E]/30 bg-[#0d2a14]' : 'rounded-bl-md border-white/10 bg-[#111611]'
    )}>
      <span className="relative shrink-0">
        {avatarURL ? (
          <img loading="lazy" decoding="async" src={avatarURL} alt="" className="h-10 w-10 rounded-full object-cover" />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#15EA3E]/15 text-sm font-black text-[#15EA3E]">
            {(senderName || 'A').slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#15EA3E] text-black">
          <AfriZiaIcon name="mic" size={9} />
        </span>
      </span>
      <button
        type="button"
        onClick={togglePlay}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#15EA3E] active:scale-95"
        aria-label={playing ? 'Mettre le vocal en pause' : 'Lire le vocal'}
      >
        {playing ? (
          <span className="flex gap-[3px]"><span className="h-3.5 w-[3px] rounded bg-current" /><span className="h-3.5 w-[3px] rounded bg-current" /></span>
        ) : (
          <AfriZiaIcon name="play" size={16} className="translate-x-[1px]" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={seek} className="flex h-7 w-full items-center gap-[2px]" aria-label="Avancer dans le vocal">
          {bars.map((height, index) => {
            const active = ((index + 0.5) / bars.length) * 100 <= progress;
            return (
              <span
                key={index}
                className={cn('w-[3px] rounded-full transition-colors', active ? 'bg-[#15EA3E]' : 'bg-white/28')}
                style={{ height: `${height}px` }}
              />
            );
          })}
        </button>
        <p className="mt-0.5 text-[10px] font-bold text-white/50">{formatAudioClock(playing || currentTime ? currentTime : duration)}</p>
      </div>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(event) => {
          const value = event.currentTarget.duration;
          if (Number.isFinite(value)) setDuration(value);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
        onTimeUpdate={(event) => {
          const audio = event.currentTarget;
          setCurrentTime(audio.currentTime);
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setDuration(audio.duration);
            setProgress((audio.currentTime / audio.duration) * 100);
          }
        }}
        className="hidden"
      />
    </div>
  );
}

// Réponse citée : le texte commence par « > Nom: extrait » puis une ligne vide.
const REPLY_PREFIX = '> ';
const splitReplyQuote = (text: string) => {
  if (!text?.startsWith(REPLY_PREFIX)) return { quote: '', body: text || '' };
  const separator = text.indexOf('\n\n');
  if (separator < 0) return { quote: '', body: text };
  return { quote: text.slice(REPLY_PREFIX.length, separator), body: text.slice(separator + 2) };
};

function MessageBubble({
  message,
  isMine,
  onOpenKiss,
  onOpenActions,
  selectionMode = false,
  selected = false,
  pinned = false,
  important = false,
  avatarURL,
  senderName
}: {
  key?: React.Key;
  message: AfriChatMessage;
  isMine: boolean;
  onOpenKiss?: () => void;
  onOpenActions?: () => void;
  selectionMode?: boolean;
  selected?: boolean;
  pinned?: boolean;
  important?: boolean;
  avatarURL?: string;
  senderName?: string;
}) {
  const [showTranslation, setShowTranslation] = useState(false);
  const { quote: replyQuote, body: messageBody } = splitReplyQuote(message.text);
  const canTranslate = Boolean(message.text?.trim()) && !['audio', 'kiss'].includes(message.type || 'text');
  const translatedText = canTranslate ? translateAfriChatText(message.text) : '';
  const messageBadge = message.type && message.type !== 'text' && message.type !== 'audio'
    ? {
      order: 'Commande',
      village_share: 'Prix Village',
      payment: 'Paiement',
      delivery: 'Safari',
      kyaghanda: 'Kyaghanda',
      system: 'Système',
      kiss: 'Bisous',
      image: 'Photo',
      video: 'Vidéo',
      audio: 'Vocal',
      file: 'Fichier',
      contact: 'Contact',
      location: 'Position'
    }[message.type]
    : '';
  const isKiss = message.type === 'kiss';
  const isImage = message.type === 'image' && message.mediaUrl;
  const isVideo = message.type === 'video' && message.mediaUrl;
  const isAudio = message.type === 'audio' && message.mediaUrl;
  const isFile = message.type === 'file';
  const isLocation = message.type === 'location';
  const badgeIcon: AfriZiaIconName = message.type === 'kiss'
    ? 'kiss'
    : message.type === 'payment'
      ? 'pay'
      : message.type === 'delivery'
        ? 'send'
        : message.type === 'order'
          ? 'order'
          : message.type === 'image'
            ? 'gallery'
            : message.type === 'video'
              ? 'video'
              : message.type === 'audio'
                ? 'mic'
                : message.type === 'file'
                  ? 'file'
                  : message.type === 'contact'
                    ? 'contact'
                    : message.type === 'location'
                      ? 'location'
                      : 'chat';

  const handleBubbleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (!selectionMode && target.closest('a, button, video, audio, input, textarea')) return;
    if (isKiss && !selectionMode) {
      onOpenKiss?.();
      return;
    }
    onOpenActions?.();
  };

  return (
    <div id={`msg-${message.id}`} className={cn('flex w-full scroll-mt-24 items-center gap-2', isMine ? 'justify-end' : 'justify-start')}>
      {selectionMode && (
        <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-[#15EA3E] bg-[#15EA3E] text-black' : 'border-white/30', isMine && 'order-first')}>
          {selected && <AfriZiaIcon name="check" size={11} />}
        </span>
      )}
      <div
        onClick={handleBubbleClick}
        onContextMenu={(event) => {
          event.preventDefault();
          onOpenActions?.();
        }}
        className={cn(
        isAudio ? 'max-w-[86%] px-0 py-0' : 'max-w-[82%] rounded-2xl border px-3.5 py-3',
        'cursor-pointer select-text text-left active:scale-[0.99]',
        selected && 'ring-2 ring-[#15EA3E]/70 ring-offset-2 ring-offset-black',
        isAudio
          ? ''
          : isMine
          ? 'rounded-br-md border-[#15EA3E]/30 bg-[#15EA3E]/12 text-white'
          : 'rounded-bl-md border-gray-800 bg-[#0A0A0A] text-gray-200'
      )}>
        {messageBadge && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-2 py-1 text-[9px] font-black uppercase tracking-[0.14em] text-[#15EA3E]">
            <AfriZiaIcon name={badgeIcon} size={12} />
            {messageBadge}
          </div>
        )}
        {isKiss ? (
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#15EA3E] text-black shadow-[0_0_26px_rgba(21,234,62,0.45)]">
              <AfriZiaIcon name="kiss" size={24} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-black">Bisous reçu</span>
              <span className="mt-0.5 block text-[10px] font-semibold text-white/45">{isMine ? 'Envoyé avec effet' : 'Appuie pour ouvrir l’effet'}</span>
            </span>
          </div>
        ) : isImage ? (
          <a href={message.mediaUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl border border-white/10 bg-black/30">
            <img loading="lazy" decoding="async" src={message.mediaUrl} alt={message.fileName || 'Photo ZikChat'} className="max-h-72 w-full object-cover" />
            {message.text && <span className="block px-3 py-2 text-[12px] font-semibold text-white/70">{message.text}</span>}
          </a>
        ) : isVideo ? (
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/30">
            <video src={message.mediaUrl} controls playsInline preload="metadata" className="max-h-72 w-full bg-black object-cover" />
            {message.text && <p className="px-3 py-2 text-[12px] font-semibold text-white/70">{message.text}</p>}
          </div>
        ) : isAudio ? (
          <VoiceLineMessage src={message.mediaUrl || ''} isMine={isMine} avatarURL={avatarURL} senderName={senderName} />
        ) : isFile ? (
          <a
            href={message.mediaUrl || undefined}
            download={message.fileName || true}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/25 p-3"
            onClick={(event) => {
              if (!message.mediaUrl) event.preventDefault();
            }}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/8 text-[#15EA3E]">
              <AfriZiaIcon name="file" size={18} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-black">{message.fileName || message.text}</span>
              <span className="mt-0.5 block text-[10px] font-semibold text-white/45">{message.mediaUrl ? 'Ouvrir ou télécharger' : message.mimeType || 'Document'}</span>
            </span>
          </a>
        ) : isLocation ? (
          <a href={message.text.replace('Position partagée: ', '')} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/25 p-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#15EA3E] text-black">
              <AfriZiaIcon name="location" size={18} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-black">Position partagée</span>
              <span className="mt-0.5 block truncate text-[10px] font-semibold text-white/45">Ouvrir la carte</span>
            </span>
          </a>
        ) : showTranslation && translatedText ? (
          <div className="space-y-2">
            <div className="rounded-xl border border-white/10 bg-black/16 p-2">
              <p className="mb-1 text-[9px] font-black uppercase tracking-[0.16em] text-white/35">Original</p>
              <MessageText text={message.text} />
            </div>
            <div className="rounded-xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-2">
              <p className="mb-1 text-[9px] font-black uppercase tracking-[0.16em] text-[#15EA3E]">Traduction</p>
              <MessageText text={translatedText} />
            </div>
          </div>
        ) : (
          <>
            {replyQuote && (
              <div className="mb-2 rounded-lg border-l-4 border-[#15EA3E] bg-black/25 px-2 py-1.5">
                <p className="line-clamp-3 text-[11px] font-semibold leading-snug text-white/60">{replyQuote}</p>
              </div>
            )}
            <MessageText text={messageBody} />
          </>
        )}
        {message.productId && (
          <p className="mt-2 rounded-xl bg-black/20 px-2 py-1 text-[10px] font-bold text-white/50">
            Produit: {message.productId}
          </p>
        )}
        <div className={cn('mt-2 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-[10px] font-bold uppercase tracking-wide', isMine ? 'text-[#15EA3E]/70' : 'text-gray-600')}>
          {canTranslate && (
            <button
              type="button"
              onClick={() => setShowTranslation((current) => !current)}
              className="mr-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-black/18 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-white/55"
            >
              <AfriZiaIcon name="language" size={11} />
              {showTranslation ? 'Masquer' : 'Traduire'}
            </button>
          )}
          {pinned && <span aria-label="Épinglé" title="Épinglé">📌</span>}
          {important && <AfriZiaIcon name="star" size={11} className="fill-current text-[#FFD84D]" />}
          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            {formatChatTime(message.createdAt)}
            {isMine && <MessageStatusTicks status={message.status} />}
          </span>
        </div>
      </div>
    </div>
  );
}

function KissEffectOverlay({ effectKey }: { effectKey: number }) {
  if (effectKey <= 0) return null;

  return (
    <div key={effectKey} className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <div className="absolute inset-0 bg-[#15EA3E]/10 animate-ping" />
      {Array.from({ length: 18 }).map((_, index) => (
        <div
          key={index}
          className="absolute flex h-9 w-9 items-center justify-center rounded-full bg-[#15EA3E] text-black shadow-[0_0_24px_rgba(21,234,62,0.78)]"
          style={{
            left: `${8 + ((index * 23) % 84)}%`,
            bottom: `${-10 - (index % 5) * 7}%`,
            animation: `story-kiss-float ${1300 + (index % 6) * 120}ms ease-out ${index * 38}ms forwards`
          }}
        >
          <AfriZiaIcon name="kiss" size={17} />
        </div>
      ))}
    </div>
  );
}

type ChatTextSize = 'sm' | 'md' | 'lg';
const CHAT_TEXT_SIZE_KEY = 'afrizia:chat-text-size';
const CHAT_PREFS_EVENT = 'afrizia-chat-prefs-change';
const readChatTextSize = (): ChatTextSize => {
  const value = window.localStorage.getItem(CHAT_TEXT_SIZE_KEY);
  return value === 'sm' || value === 'lg' ? value : 'md';
};

// Préférences locales par discussion (épinglés, importants, masqués, sourdine, effacement).
type ChatLocalPrefs = {
  pinned: Record<string, { messageId: string; text: string }>;
  important: Record<string, { threadId: string; threadTitle: string; text: string; createdAt: number }>;
  hidden: Record<string, true>;
  muted: Record<string, true>;
  clearedAt: Record<string, number>;
  pinnedThreads: Record<string, true>;
};
const CHAT_LOCAL_PREFS_KEY = 'afrizia:chat-local-prefs';
const emptyChatPrefs = (): ChatLocalPrefs => ({ pinned: {}, important: {}, hidden: {}, muted: {}, clearedAt: {}, pinnedThreads: {} });
const readChatLocalPrefs = (uid?: string): ChatLocalPrefs => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(`${CHAT_LOCAL_PREFS_KEY}:${uid || 'guest'}`) || '{}') as Partial<ChatLocalPrefs>;
    return { ...emptyChatPrefs(), ...parsed };
  } catch {
    return emptyChatPrefs();
  }
};

function ChatSettingsSheet({
  onClose,
  onOpenScanner,
  onNavigate,
  onInvite
}: {
  onClose: () => void;
  onOpenScanner: () => void;
  onNavigate: (path: string) => void;
  onInvite: () => void;
}) {
  const [presenceVisible, setPresenceVisibleState] = useState(isChatPresenceVisible);
  const [textSize, setTextSize] = useState<ChatTextSize>(readChatTextSize);
  const soon = (feature: string) => () => showComingSoon(feature);
  const go = (path: string) => () => {
    onClose();
    onNavigate(path);
  };

  const updateTextSize = (size: ChatTextSize) => {
    window.localStorage.setItem(CHAT_TEXT_SIZE_KEY, size);
    window.dispatchEvent(new Event(CHAT_PREFS_EVENT));
    setTextSize(size);
  };

  const groups: { title: string; items: { icon: AfriZiaIconName; title: string; body: string; action?: () => void; control?: React.ReactNode }[] }[] = [
    {
      title: 'Général',
      items: [
        { icon: 'language', title: 'Langue', body: 'Langue de l’application et des menus.', action: go('/profile?panel=app') },
        { icon: 'app', title: 'Thème', body: 'Mode clair ou sombre.', action: go('/profile?panel=app') }
      ]
    },
    {
      title: 'Paramètres du chat',
      items: [
        {
          icon: 'chat',
          title: 'Taille du texte',
          body: 'Taille des messages dans les discussions.',
          control: (
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {([['sm', 'Petit'], ['md', 'Moyen'], ['lg', 'Grand']] as [ChatTextSize, string][]).map(([size, label]) => (
                <button key={size} type="button" onClick={() => updateTextSize(size)} className={cn('rounded-lg py-1.5 text-[10px] font-black', textSize === size ? 'bg-[#15EA3E] text-black' : 'bg-white/[0.06] text-white/60')}>
                  {label}
                </button>
              ))}
            </div>
          )
        },
        { icon: 'edit', title: 'Police & espacement du texte', body: 'Police et interligne des messages.', action: soon('Police et espacement du texte') }
      ]
    },
    {
      title: 'Compte & confidentialité',
      items: [
        {
          icon: 'signal',
          title: 'Afficher ma connexion',
          body: presenceVisible ? 'Tes contacts voient quand tu es en ligne (et tu vois les leurs).' : 'Masquée : personne ne voit ta connexion, tu ne vois pas celle des autres.',
          action: () => {
            const next = !presenceVisible;
            setChatPresenceVisible(next);
            setPresenceVisibleState(next);
          },
          control: (
            <span className={cn('relative mt-2 inline-flex h-6 w-11 rounded-full transition-colors', presenceVisible ? 'bg-[#15EA3E]' : 'bg-white/15')}>
              <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform', presenceVisible ? 'translate-x-5' : 'translate-x-0.5')} />
            </span>
          )
        },
        { icon: 'shield', title: 'Confidentialité', body: 'Visibilité du profil, caméra, contacts, localisation.', action: go('/profile?panel=privacy') },
        { icon: 'account', title: 'Sécurité du compte', body: 'Notifications de sécurité, appareils, déconnexion.', action: go('/profile?panel=security') },
        { icon: 'close', title: 'Comptes bloqués', body: 'Personnes que tu as bloquées.', action: soon('Comptes bloqués') },
        { icon: 'clock', title: 'Messages éphémères', body: 'Messages qui disparaissent automatiquement.', action: soon('Messages éphémères') }
      ]
    },
    {
      title: 'Discussions & personnalisation',
      items: [
        { icon: 'gallery', title: 'Thèmes & fonds d’écran', body: 'Thème des discussions et fond d’écran.', action: soon('Thèmes et fonds d’écran') },
        { icon: 'app', title: 'Icône & thème de l’app', body: 'Personnaliser l’apparence de ZikChat.', action: soon('Icône et thème de l’app') },
        { icon: 'eye', title: 'Accessibilité', body: 'Contraste, animations, bannière des messages épinglés.', action: soon('Accessibilité') }
      ]
    },
    {
      title: 'Notifications & stockage',
      items: [
        { icon: 'notifications', title: 'Notifications', body: 'Sonneries des messages, groupes et appels.', action: go('/profile?panel=notifications') },
        { icon: 'offline', title: 'Stockage & données', body: 'Utilisation réseau, données hors ligne, cache.', action: go('/profile?panel=app') },
        { icon: 'file', title: 'Corbeille', body: 'Messages et médias supprimés récemment.', action: soon('Corbeille') }
      ]
    },
    {
      title: 'Aide',
      items: [
        { icon: 'scan', title: 'Scanner un utilisateur', body: 'Scanner un QR AfriZia pour ajouter un contact.', action: () => { onOpenScanner(); onClose(); } },
        { icon: 'contact', title: 'Inviter un nouveau contact', body: 'Partager ton lien ZikChat.', action: () => { onInvite(); onClose(); } },
        { icon: 'comment', title: 'Aide et commentaires', body: 'Signaler un bug, proposer une idée, évaluer AfriZia.', action: go('/profile?panel=support') }
      ]
    }
  ];

  return (
    <div className="absolute inset-0 z-50 flex items-end bg-black/55 backdrop-blur-sm" onClick={onClose}>
      <section onClick={(event) => event.stopPropagation()} className="max-h-[88%] w-full overflow-y-auto rounded-t-[2rem] border-t border-white/10 bg-[#050505] p-5 shadow-[0_-24px_60px_rgba(0,0,0,0.5)]">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#15EA3E]">ZikChat</p>
            <h2 className="mt-1 text-lg font-black text-white">Paramètres</h2>
          </div>
          <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-white/55" aria-label="Fermer">
            <AfriZiaIcon name="close" size={14} />
          </button>
        </div>
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.title}>
              <p className="mb-1.5 px-1 text-[9px] font-black uppercase tracking-[0.18em] text-white/40">{group.title}</p>
              <div className="grid gap-1.5">
                {group.items.map((item) => (
                  <div key={item.title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                    <button type="button" onClick={item.action} disabled={!item.action} className="flex w-full items-center gap-3 text-left disabled:cursor-default">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#15EA3E]/10 text-[#15EA3E]">
                        <AfriZiaIcon name={item.icon} size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-black text-white">{item.title}</span>
                        <span className="mt-0.5 block text-[10px] font-semibold leading-relaxed text-white/45">{item.body}</span>
                      </span>
                      {item.control && item.action ? item.control : null}
                    </button>
                    {item.control && !item.action ? item.control : null}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

type ChatSheetItem = { label: string; icon: AfriZiaIconName; onClick: () => void; danger?: boolean; hint?: string };

function ChatActionSheet({
  title,
  subtitle,
  items,
  onClose,
  children,
  columns = 1
}: {
  title: string;
  subtitle?: string;
  items?: ChatSheetItem[];
  onClose: () => void;
  children?: React.ReactNode;
  columns?: 1 | 4;
}) {
  return (
    <div className="absolute inset-0 z-[60] flex items-end bg-black/55 backdrop-blur-sm" onClick={onClose}>
      <section onClick={(event) => event.stopPropagation()} className="max-h-[85%] w-full overflow-y-auto rounded-t-[2rem] border-t border-white/10 bg-[#050505] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-24px_60px_rgba(0,0,0,0.5)]">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            {subtitle && <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#15EA3E]">{subtitle}</p>}
            <h2 className="mt-0.5 truncate text-base font-black text-white">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/55" aria-label="Fermer">
            <AfriZiaIcon name="close" size={14} />
          </button>
        </div>
        {items && items.length > 0 && (
          <div className={cn(columns === 4 ? 'grid grid-cols-4 gap-2' : 'grid gap-1')}>
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  onClose();
                  item.onClick();
                }}
                className={cn(
                  columns === 4
                    ? 'flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-1 py-3 text-center'
                    : 'flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-white/[0.05]',
                  item.danger ? 'text-red-300' : 'text-white'
                )}
              >
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', item.danger ? 'bg-red-500/10 text-red-300' : 'bg-[#15EA3E]/10 text-[#15EA3E]')}>
                  <AfriZiaIcon name={item.icon} size={16} />
                </span>
                <span className={cn('min-w-0', columns === 4 ? 'max-w-full truncate text-[9px] font-black' : 'flex-1 text-[13px] font-bold')}>{item.label}</span>
                {item.hint && columns === 1 && <span className="shrink-0 text-[10px] font-black text-white/40">{item.hint}</span>}
              </button>
            ))}
          </div>
        )}
        {children}
      </section>
    </div>
  );
}

const CHAT_EMOJIS = ['😀', '😂', '🥰', '😍', '😎', '🤔', '😢', '😡', '👍', '👏', '🙏', '💪', '🔥', '🎉', '❤️', '💚', '✅', '👋', '🤝', '💯', '😅', '😴', '🤩', '😇', '🛒', '💰', '📦', '🚚', '📍', '⏰'];
const SOCIAL_PREDEFINED_MESSAGES = ['Bonjour 👋', 'Merci beaucoup 🙏', 'D’accord ✅', 'J’arrive bientôt', 'On s’appelle ?', 'Bonne journée !'];

export default function ChatRoom() {
  const { user, profile } = useFirebaseAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    threads,
    contacts,
    messagesByThread,
    loading,
    error,
    watchThreadMessages,
    sendMessage,
    openDirectThread,
    createCommunityThread,
    markThreadRead
  } = useAfriChat();
  const [activeSpace, setActiveSpace] = useState<ChatSpace>(() => {
    // Raccourcis externes (ex. « Story » depuis Créer) : /chat?space=story|village|call
    const requested = new URLSearchParams(location.search).get('space');
    return requested === 'story' || requested === 'village' || requested === 'call' ? requested : 'chat';
  });
  const [activeThreadId, setActiveThreadId] = useState('');
  const [fallbackThread, setFallbackThread] = useState<AfriChatThread | null>(null);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [translationEnabled, setTranslationEnabled] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [draftTranslation, setDraftTranslation] = useState('');
  const [creatingThread, setCreatingThread] = useState('');
  const [actionStatus, setActionStatus] = useState('');
  const [actionStatusKind, setActionStatusKind] = useState<'error' | 'success'>('error');
  const [deviceContacts, setDeviceContacts] = useState<AfriChatContact[]>([]);
  const [contactsStatus, setContactsStatus] = useState('');
  const [importingContacts, setImportingContacts] = useState(false);
  const [incomingRequests, setIncomingRequests] = useState<ContactRequest[]>([]);
  const [manualContactValue, setManualContactValue] = useState('');
  const [manualLookupResult, setManualLookupResult] = useState<ContactSearchResult | null>(null);
  const [manualLookupLoading, setManualLookupLoading] = useState(false);
  const [addingContact, setAddingContact] = useState(false);
  const [showAddContactPanel, setShowAddContactPanel] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [qrStatus, setQrStatus] = useState('');
  const [stories, setStories] = useState<ChatStory[]>([]);
  const [storyFile, setStoryFile] = useState<File | null>(null);
  const [storyPreview, setStoryPreview] = useState('');
  const [storyCaption, setStoryCaption] = useState('');
  const [storyStatus, setStoryStatus] = useState('');
  const [storyPublishing, setStoryPublishing] = useState(false);
  const [activeStory, setActiveStory] = useState<ChatStory | null>(null);
  const [storyProgress, setStoryProgress] = useState(0);
  const [storyReply, setStoryReply] = useState('');
  const [storyReplyStatus, setStoryReplyStatus] = useState('');
  const [storyReplySending, setStoryReplySending] = useState(false);
  const [kissEffectKey, setKissEffectKey] = useState(0);
  const [showConversationPanel, setShowConversationPanel] = useState(false);
  const [showChatSettings, setShowChatSettings] = useState(false);
  const [villageInviteValue, setVillageInviteValue] = useState('');
  const [villageInviteLoading, setVillageInviteLoading] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voicePaused, setVoicePaused] = useState(false);
  const [voicePreviewBlob, setVoicePreviewBlob] = useState<Blob | null>(null);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState('');
  const [voiceElapsedSeconds, setVoiceElapsedSeconds] = useState(0);
  const [chatMode, setChatMode] = useState<'social' | 'pro'>('social');
  const [chatFilter, setChatFilter] = useState<ChatFilter>('all');
  const [chatPrefs, setChatPrefs] = useState<ChatLocalPrefs>(() => readChatLocalPrefs(user?.uid));
  const [chatTextSize, setChatTextSize] = useState<ChatTextSize>(readChatTextSize);
  const [messageActionTarget, setMessageActionTarget] = useState<AfriChatMessage | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; name: string; text: string } | null>(null);
  const [editingMessage, setEditingMessage] = useState<AfriChatMessage | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState<Record<string, true>>({});
  const [forwardMessages, setForwardMessages] = useState<AfriChatMessage[]>([]);
  const [chatSheet, setChatSheet] = useState<'plus' | 'more' | 'menu' | 'important' | 'call' | 'conversationMenu' | 'media' | 'villageNew' | null>(null);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [homeSearchOpen, setHomeSearchOpen] = useState(false);
  const [callTab, setCallTab] = useState<'calls' | 'schedule' | 'favorites' | 'history'>('calls');
  const [storyMenuOpen, setStoryMenuOpen] = useState(false);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const storyInputRef = useRef<HTMLInputElement | null>(null);
  const chatCameraInputRef = useRef<HTMLInputElement | null>(null);
  const chatGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceStopModeRef = useRef<'preview' | 'discard'>('preview');
  const viewedStoriesRef = useRef(new Set<string>());
  const qrVideoRef = useRef<HTMLVideoElement | null>(null);
  const qrStreamRef = useRef<MediaStream | null>(null);
  const qrScanTimerRef = useRef<number | null>(null);
  const actionStatusTimerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const contactRouteHandledRef = useRef('');

  const showActionStatus = (message: string, kind: 'error' | 'success' = 'error', autoHide = false) => {
    if (actionStatusTimerRef.current) {
      window.clearTimeout(actionStatusTimerRef.current);
      actionStatusTimerRef.current = null;
    }

    setActionStatusKind(kind);
    setActionStatus(message);

    if (autoHide) {
      actionStatusTimerRef.current = window.setTimeout(() => {
        setActionStatus('');
        actionStatusTimerRef.current = null;
      }, 2800);
    }
  };

  const clearActionStatus = () => {
    if (actionStatusTimerRef.current) {
      window.clearTimeout(actionStatusTimerRef.current);
      actionStatusTimerRef.current = null;
    }
    setActionStatus('');
  };

  const formatVoiceDuration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const restSeconds = seconds % 60;
    return `${minutes}:${String(restSeconds).padStart(2, '0')}`;
  };

  const clearVoicePreview = () => {
    setVoicePreviewBlob(null);
    setVoicePreviewUrl((currentUrl) => {
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      return '';
    });
  };

  const readFileAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });

  const stopVoiceStream = () => {
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
    voiceStreamRef.current = null;
  };

  const translateDraft = () => {
    if (!draft.trim()) {
      showActionStatus(
        translationEnabled ? 'Traduction désactivée.' : 'Écris un message puis appuie sur traduire.',
        'success',
        true
      );
      setTranslationEnabled((current) => !current);
      return;
    }

    setTranslationEnabled(true);
    setDraftTranslation(translateAfriChatText(draft));
    showActionStatus('Traduction prête. Choisis Original ou Traduit avant envoi.', 'success', true);
  };

  const activeThread = useMemo(
    () => threads.find((thread) => thread.id === activeThreadId) || (fallbackThread?.id === activeThreadId ? fallbackThread : null),
    [activeThreadId, fallbackThread, threads]
  );

  const messages = activeThread ? messagesByThread[activeThread.id] || [] : [];
  const isActiveVillage = activeThread?.type === 'village';
  const activeVillageInviteLink = activeThread?.inviteLink || (isActiveVillage ? `${window.location.origin}/chat?village=${encodeURIComponent(activeThread.id)}` : '');
  const normalizedQuery = query.trim().toLowerCase();
  const activeParticipantId = activeThread?.participantId && !activeThread.participantId.startsWith('device_')
    ? activeThread.participantId
    : '';
  const acceptedContactIds = useMemo(() => {
    const contactIds = contacts
      .filter((contact) => !contact.id.startsWith('device_') && !String(contact.status || '').toLowerCase().includes('demande'))
      .map((contact) => contact.id);
    const threadContactIds = threads
      .map((thread) => getThreadParticipantId(thread, user?.uid))
      .filter(Boolean);

    return new Set([...contactIds, ...threadContactIds]);
  }, [contacts, threads, user?.uid]);
  const visibleStories = useMemo(() => (
    stories.filter((story) => story.authorId === user?.uid || acceptedContactIds.has(story.authorId))
  ), [acceptedContactIds, stories, user?.uid]);

  const openStoryViewer = (story: ChatStory) => {
    setStoryProgress(0);
    setStoryReply('');
    setStoryReplyStatus('');
    setActiveStory(story);
  };

  const closeStoryViewer = () => {
    setStoryProgress(0);
    setStoryReply('');
    setStoryReplyStatus('');
    setActiveStory(null);
  };

  const goToNextStory = () => {
    if (!activeStory) return;
    const currentIndex = visibleStories.findIndex((story) => story.authorId === activeStory.authorId && story.id === activeStory.id);
    const nextStory = currentIndex >= 0 ? visibleStories[currentIndex + 1] : null;
    if (nextStory) {
      openStoryViewer(nextStory);
      return;
    }
    closeStoryViewer();
  };

  const filteredThreads = useMemo(() => {
    const directThreads = threads.filter((thread) => !thread.type || ['direct', 'support'].includes(thread.type));
    if (!normalizedQuery) return directThreads;

    return directThreads.filter((thread) => (
      thread.title.toLowerCase().includes(normalizedQuery) ||
      (thread.lastMessage || '').toLowerCase().includes(normalizedQuery)
    ));
  }, [normalizedQuery, threads]);

  const filteredKialandaThreads = useMemo(() => {
    const groupThreads = threads.filter((thread) => ['kyaghanda', 'group'].includes(thread.type || ''));
    if (!normalizedQuery) return groupThreads;

    return groupThreads.filter((thread) => (
      thread.title.toLowerCase().includes(normalizedQuery) ||
      (thread.lastMessage || '').toLowerCase().includes(normalizedQuery)
    ));
  }, [normalizedQuery, threads]);

  // Séparation des communications : le mode pro regroupe les discussions liées à un produit ou au support.
  const isBusinessConversation = (thread: AfriChatThread) => Boolean(thread.productId) || thread.type === 'support';
  const modeThreadCounts = useMemo(() => ({
    social: filteredThreads.filter((thread) => !isBusinessConversation(thread)).length,
    pro: filteredThreads.filter(isBusinessConversation).length
  }), [filteredThreads]);
  const visibleChatThreads = useMemo(() => {
    const modeThreads = filteredThreads.filter((thread) => (chatMode === 'pro' ? isBusinessConversation(thread) : !isBusinessConversation(thread)));
    if (chatFilter === 'unread') return modeThreads.filter((thread) => Number(thread.unreadCount || 0) > 0);
    if (chatFilter === 'read') return modeThreads.filter((thread) => thread.lastMessage && Number(thread.unreadCount || 0) === 0);
    if (chatFilter === 'groups') return filteredKialandaThreads;
    return modeThreads;
  }, [chatFilter, chatMode, filteredKialandaThreads, filteredThreads]);

  const filteredVillageThreads = useMemo(() => {
    const villageThreads = threads.filter((thread) => thread.type === 'village');
    if (!normalizedQuery) return villageThreads;

    return villageThreads.filter((thread) => (
      thread.title.toLowerCase().includes(normalizedQuery) ||
      (thread.lastMessage || '').toLowerCase().includes(normalizedQuery) ||
      (thread.status || '').toLowerCase().includes(normalizedQuery)
    ));
  }, [normalizedQuery, threads]);

  const filteredContacts = useMemo(() => {
    const mergedContacts = [
      ...deviceContacts,
      ...contacts.filter((contact) => !deviceContacts.some((deviceContact) => deviceContact.id === contact.id))
    ];

    if (!normalizedQuery) return mergedContacts;

    return mergedContacts.filter((contact) => (
      contact.displayName.toLowerCase().includes(normalizedQuery) ||
      (contact.status || '').toLowerCase().includes(normalizedQuery)
    ));
  }, [contacts, deviceContacts, normalizedQuery]);

  useEffect(() => {
    const storiesRef = ref(realtimeDb, 'chatStories');
    const unsubscribe = onValue(storiesRef, (snapshot) => {
      const data = snapshot.val() as Record<string, Record<string, ChatStory>> | null;
      const now = Date.now();
      const nextStories = Object.values(data || {})
        .flatMap((authorStories) => Object.entries(authorStories || {}).map(([id, story]) => ({ ...story, id })))
        .filter((story) => Number(story.expiresAt || 0) > now)
        .sort((first, second) => Number(second.createdAt || 0) - Number(first.createdAt || 0));
      setStories(nextStories);
    });

    return () => {
      unsubscribe();
      off(storiesRef);
    };
  }, []);

  useEffect(() => {
    if (!activeStory) return;
    const updatedStory = stories.find((story) => story.authorId === activeStory.authorId && story.id === activeStory.id);
    if (updatedStory && updatedStory !== activeStory) setActiveStory(updatedStory);
  }, [activeStory, stories]);

  const playKissEffect = () => {
    setKissEffectKey((current) => current + 1);
  };

  const registerStoryView = async (story: ChatStory) => {
    if (!user || !story.authorId || !story.id) return;
    const viewKey = `${story.authorId}:${story.id}:${user.uid}`;
    if (viewedStoriesRef.current.has(viewKey)) return;
    viewedStoriesRef.current.add(viewKey);

    let alreadyViewed = false;
    try {
      await runTransaction(ref(realtimeDb, `chatStoryViews/${story.authorId}/${story.id}/${user.uid}`), (current) => {
        alreadyViewed = Boolean(current);
        return current || {
          viewerId: user.uid,
          viewerName: profile?.displayName || user.displayName || 'Utilisateur AfriZia',
          viewedAt: Date.now()
        };
      });

      if (!alreadyViewed) {
        await runTransaction(ref(realtimeDb, `chatStories/${story.authorId}/${story.id}/viewsCount`), (current) => Number(current || 0) + 1);
      }
    } catch (viewError) {
      viewedStoriesRef.current.delete(viewKey);
      console.error('Comptage vue story impossible:', viewError);
    }
  };

  useEffect(() => {
    if (!activeStory) return;
    void registerStoryView(activeStory);
  // registerStoryView reads current auth/profile values; it is intentionally invoked on active story changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStory?.authorId, activeStory?.id]);

  useEffect(() => {
    if (!activeStory) return undefined;

    const duration = 15000;
    const startedAt = Date.now();
    setStoryProgress(0);

    const progressTimer = window.setInterval(() => {
      const nextProgress = Math.min(((Date.now() - startedAt) / duration) * 100, 100);
      setStoryProgress(nextProgress);
    }, 120);
    const nextTimer = window.setTimeout(() => {
      goToNextStory();
    }, duration);

    return () => {
      window.clearInterval(progressTimer);
      window.clearTimeout(nextTimer);
    };
  // Story progress restarts only when the active story identity changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStory?.authorId, activeStory?.id]);

  const sendStoryKiss = async (story: ChatStory) => {
    if (!user) {
      navigate('/login', { state: { next: '/chat' } });
      return;
    }

    playKissEffect();

    if (story.authorId === user.uid) return;

    try {
      const kissRef = push(ref(realtimeDb, `chatStoryKisses/${story.authorId}/${story.id}`));
      const contact: AfriChatContact = {
        id: story.authorId,
        displayName: story.authorName || 'Utilisateur AfriZia',
        avatarURL: story.authorAvatar,
        status: 'Story ZikChat'
      };
      const thread = await openDirectThread(contact);

      await update(ref(realtimeDb), {
        [`chatStoryKisses/${story.authorId}/${story.id}/${kissRef.key}`]: {
          id: kissRef.key,
          senderId: user.uid,
          senderName: profile?.displayName || user.displayName || 'Utilisateur AfriZia',
          createdAt: Date.now(),
          updatedAt: serverTimestamp()
        }
      });
      await runTransaction(ref(realtimeDb, `chatStories/${story.authorId}/${story.id}/kissesCount`), (current) => Number(current || 0) + 1);
      if (thread) {
        await sendMessage(thread, 'Bisous envoyé depuis ta story', { type: 'kiss' });
      }
    } catch (kissError) {
      console.error('Envoi bisous story impossible:', kissError);
    }
  };

  const submitStoryReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !activeStory || storyReplySending) return;

    const replyText = storyReply.trim();
    if (!replyText) return;

    if (activeStory.authorId === user.uid) {
      setStoryReplyStatus('Tu ne peux pas répondre à ta propre story.');
      return;
    }

    setStoryReplySending(true);
    setStoryReplyStatus('');
    try {
      const contact: AfriChatContact = {
        id: activeStory.authorId,
        displayName: activeStory.authorName || 'Utilisateur AfriZia',
        avatarURL: activeStory.authorAvatar,
        status: 'Story ZikChat'
      };
      const thread = await openDirectThread(contact);
      if (!thread) throw new Error('Discussion introuvable.');

      await sendMessage(thread, `Réponse à ta story: ${replyText}`, { type: 'text' });
      setFallbackThread(thread);
      setActiveThreadId(thread.id);
      setActiveSpace('chat');
      setStoryReply('');
      closeStoryViewer();
      showActionStatus('Réponse envoyée dans la conversation.', 'success', true);
    } catch (replyError) {
      setStoryReplyStatus(getChatActionErrorMessage(replyError, 'Réponse story impossible.'));
    } finally {
      setStoryReplySending(false);
    }
  };

  useEffect(() => {
    if (!user) return undefined;

    const requestsRef = ref(realtimeDb, `chatContactRequests/${user.uid}`);
    const unsubscribe = onValue(requestsRef, (snapshot) => {
      const data = snapshot.val() as Record<string, Omit<ContactRequest, 'id'>> | null;
      const nextRequests = Object.entries(data || {})
        .map(([id, request]) => ({ ...request, id }))
        .filter((request) => request.status === 'pending')
        .sort((first, second) => Number(second.createdAt || 0) - Number(first.createdAt || 0));
      setIncomingRequests(nextRequests);
    });

    return () => {
      unsubscribe();
      off(requestsRef);
    };
  }, [user]);

  useEffect(() => () => {
    if (storyPreview) URL.revokeObjectURL(storyPreview);
  }, [storyPreview]);

  useEffect(() => () => {
    if (actionStatusTimerRef.current) {
      window.clearTimeout(actionStatusTimerRef.current);
    }
  }, []);

  useEffect(() => () => {
    stopQrScanner();
    if (voiceRecorderRef.current && voiceRecorderRef.current.state !== 'inactive') {
      voiceStopModeRef.current = 'discard';
      voiceRecorderRef.current.stop();
    }
    stopVoiceStream();
  }, []);

  useEffect(() => () => {
    if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
  }, [voicePreviewUrl]);

  useEffect(() => {
    if (!recordingVoice || voicePaused) return undefined;

    const timer = window.setInterval(() => {
      setVoiceElapsedSeconds((current) => current + 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [recordingVoice, voicePaused]);

  useEffect(() => {
    if (!activeThreadId) return undefined;

    const unsubscribe = watchThreadMessages(activeThreadId);
    markThreadRead(activeThreadId).catch((readError) => {
      console.error('Marquage lecture ZikChat impossible:', readError);
    });

    return unsubscribe;
  }, [activeThreadId]);

  useEffect(() => {
    if (!activeThreadId || !user?.uid) return;
    const hasUnreadIncomingMessage = messages.some((message) => (
      message.senderId &&
      message.senderId !== user.uid &&
      message.status !== 'read'
    ));
    if (!hasUnreadIncomingMessage) return;

    const readTimer = window.setTimeout(() => {
      markThreadRead(activeThreadId).catch((readError) => {
        console.error('Marquage lecture ZikChat impossible:', readError);
      });
    }, 120);

    return () => window.clearTimeout(readTimer);
  }, [activeThreadId, messages, user?.uid]);

  useEffect(() => {
    const scrollTimer = window.setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
    }, 24);

    return () => window.clearTimeout(scrollTimer);
  }, [activeThreadId, messages.length]);

  const openThread = (thread: AfriChatThread) => {
    setFallbackThread(null);
    setActiveThreadId(thread.id);
  };

  const openContact = async (contact: AfriChatContact) => {
    if (!user) return;
    if (String(contact.status || '').toLowerCase().includes('demande')) {
      setContactsStatus('Cette discussion sera disponible quand la demande sera acceptée.');
      return;
    }

    const expectedThreadId = contact.threadId || [user.uid, contact.id].sort().join('_');
    const existingThread = threads.find((thread) => thread.id === expectedThreadId);

    if (existingThread) {
      openThread(existingThread);
      return;
    }

    try {
      const thread = await openDirectThread(contact);
      if (!thread) return;

      setFallbackThread(thread);
      setActiveThreadId(thread.id);
      clearActionStatus();
    } catch (contactError) {
      showActionStatus(getChatActionErrorMessage(contactError, 'Ouverture de la discussion impossible.'));
    }
  };

  useEffect(() => {
    if (!user) return;

    const params = new URLSearchParams(location.search);
    const contactId = params.get('contact');
    if (!contactId) return;

    const routeKey = `${user.uid}:${contactId}`;
    if (contactRouteHandledRef.current === routeKey) return;
    contactRouteHandledRef.current = routeKey;

    const contact: AfriChatContact = {
      id: contactId,
      displayName: params.get('name') || 'Freelance AfriZia',
      status: params.get('status') || 'Disponible sur AfriZia',
      avatarURL: params.get('avatar') || undefined
    };

    setActiveSpace('chat');
    void openContact(contact);
  }, [location.search, user?.uid]);

  useEffect(() => {
    if (!user) return;

    const params = new URLSearchParams(location.search);
    const villageId = params.get('village');
    if (!villageId) return;

    const routeKey = `${user.uid}:village:${villageId}`;
    if (contactRouteHandledRef.current === routeKey) return;

    const villageThread = threads.find((thread) => thread.id === villageId);
    if (!villageThread) {
      setActiveSpace('village');
      return;
    }

    contactRouteHandledRef.current = routeKey;
    setActiveSpace('village');
    openThread(villageThread);
  }, [location.search, threads, user?.uid]);

  useEffect(() => {
    const requested = new URLSearchParams(location.search).get('space');
    if (requested === 'story' || requested === 'village' || requested === 'call' || requested === 'chat') {
      setActiveSpace(requested);
    }
  }, [location.search]);

  const importDeviceContacts = async () => {
    const contactNavigator = navigator as NavigatorWithContacts;

    if (!contactNavigator.contacts?.select) {
      setContactsStatus('Import natif indisponible sur ce navigateur. Essaie sur Chrome Android ou un navigateur compatible.');
      return;
    }

    setImportingContacts(true);
    setContactsStatus('');

    try {
      const selectedContacts = await contactNavigator.contacts.select(['name', 'tel', 'email'], { multiple: true });
      const nextContacts = selectedContacts
        .map((contact, index): AfriChatContact | null => {
          const displayName = contact.name?.[0]?.trim() || contact.tel?.[0] || contact.email?.[0] || `Contact ${index + 1}`;
          const primaryValue = contact.tel?.[0] || contact.email?.[0] || displayName;
          const contactId = `device_${primaryValue.replace(/[^\w]+/g, '_').toLowerCase()}`;

          if (!primaryValue) return null;

          return {
            id: contactId,
            displayName,
            status: contact.tel?.[0] || contact.email?.[0] || 'Contact appareil'
          };
        })
        .filter((contact): contact is AfriChatContact => Boolean(contact));

      setDeviceContacts((current) => {
        const merged = [...current];
        nextContacts.forEach((contact) => {
          if (!merged.some((item) => item.id === contact.id)) merged.push(contact);
        });
        return merged.sort((first, second) => first.displayName.localeCompare(second.displayName));
      });
      setContactsStatus(nextContacts.length ? `${nextContacts.length} contact(s) importe(s).` : 'Aucun contact sélectionné.');
    } catch (contactError) {
      console.error('Import contacts appareil impossible:', contactError);
      setContactsStatus("Accès aux contacts annulé ou refusé par l'appareil.");
    } finally {
      setImportingContacts(false);
    }
  };

  const normalizeLookupValue = (value: string) => value.trim().toLowerCase();
  const normalizePhoneValue = (value: string) => value.replace(/[^\d+]/g, '');

  const extractContactIdentifier = (rawValue: string) => {
    const cleanValue = rawValue.trim();
    if (!cleanValue) return '';

    try {
      const url = new URL(cleanValue);
      const contact = url.searchParams.get('contact') || url.searchParams.get('user') || url.searchParams.get('uid');
      if (contact) return contact;
      const profileMatch = url.pathname.match(/\/u\/([^/]+)/);
      if (profileMatch?.[1]) return decodeURIComponent(profileMatch[1]);
    } catch {
      // Plain text QR payloads are supported below.
    }

    return cleanValue
      .replace(/^afrisell:(user|contact):/i, '')
      .replace(/^user:/i, '')
      .trim();
  };

  const findUserByIdentifier = async (identifier: string) => {
    const cleanIdentifier = extractContactIdentifier(identifier);
    if (!cleanIdentifier) return null;

    const directSnapshot = await get(ref(realtimeDb, `users/${cleanIdentifier}`));
    if (directSnapshot.exists()) {
      return { id: cleanIdentifier, profile: directSnapshot.val() as RawUserProfile };
    }

    const lookup = normalizeLookupValue(cleanIdentifier);
    const phoneLookup = normalizePhoneValue(cleanIdentifier);
    const usersSnapshot = await get(ref(realtimeDb, 'users'));
    const users = usersSnapshot.val() as Record<string, RawUserProfile> | null;
    const match = Object.entries(users || {}).find(([, candidate]) => {
      const email = normalizeLookupValue(candidate.email || '');
      const phone = normalizePhoneValue(candidate.phone || candidate.phoneLocal || '');
      return (
        Boolean(email && email === lookup) ||
        Boolean(phoneLookup && phone && phone.endsWith(phoneLookup.replace(/^\+/, ''))) ||
        Boolean(phoneLookup && phone === phoneLookup)
      );
    });

    return match ? { id: match[0], profile: match[1] } : null;
  };

  useEffect(() => {
    const cleanValue = manualContactValue.trim();
    if ((!showAddContactPanel && !showQrScanner) || cleanValue.length < 3) {
      setManualLookupResult(null);
      setManualLookupLoading(false);
      return undefined;
    }

    let active = true;
    setManualLookupLoading(true);
    const timer = window.setTimeout(() => {
      void findUserByIdentifier(cleanValue)
        .then((match) => {
          if (!active) return;
          setManualLookupResult(match);
        })
        .catch(() => {
          if (!active) return;
          setManualLookupResult(null);
        })
        .finally(() => {
          if (active) setManualLookupLoading(false);
        });
    }, 360);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [manualContactValue, showAddContactPanel, showQrScanner]);

  const requestChatContact = async (identifier: string, knownMatch?: ContactSearchResult | null) => {
    if (!user) return;
    const cleanIdentifier = extractContactIdentifier(identifier);
    if (!cleanIdentifier || addingContact) return;

    setAddingContact(true);
    setContactsStatus('');
    try {
      const match = knownMatch || await findUserByIdentifier(cleanIdentifier);
      if (!match) {
        setContactsStatus('Aucun utilisateur AfriZia trouvé avec cet identifiant.');
        return;
      }
      if (match.id === user.uid) {
        setContactsStatus("Tu ne peux pas t'ajouter toi-même.");
        return;
      }

      const displayName = match.profile.businessName || match.profile.displayName || 'Utilisateur AfriZia';
      const avatarURL = match.profile.logoURL || match.profile.photoURL || '';
      const currentUserName = profile?.displayName || user.displayName || 'Utilisateur AfriZia';
      const currentUserAvatar = profile?.photoURL || user.photoURL || '';
      const now = Date.now();
      const updates: Record<string, unknown> = {
        [`chatContactRequests/${match.id}/${user.uid}`]: {
          fromId: user.uid,
          fromName: currentUserName,
          fromAvatar: currentUserAvatar,
          fromEmail: profile?.email || user.email || '',
          fromPhone: profile?.phone || '',
          status: 'pending',
          createdAt: now,
          updatedAt: serverTimestamp()
        },
        [`chatContacts/${user.uid}/${match.id}`]: {
          id: match.id,
          displayName,
          avatarURL,
          status: 'Demande envoyée',
          requestStatus: 'pending',
          updatedAt: serverTimestamp()
        }
      };

      await update(ref(realtimeDb), updates);
      setManualContactValue('');
      setManualLookupResult(null);
      setShowAddContactPanel(false);
      setShowQrScanner(false);
      setContactsStatus('Demande envoyée. La discussion et les stories seront disponibles après acceptation.');
    } catch (addError) {
      setContactsStatus(getChatActionErrorMessage(addError, 'Ajout du contact impossible.'));
    } finally {
      setAddingContact(false);
    }
  };

  const inviteUserToActiveVillage = async () => {
    if (!user || !activeThread || activeThread.type !== 'village') return;
    const cleanIdentifier = extractContactIdentifier(villageInviteValue);
    if (!cleanIdentifier) {
      showActionStatus('Entre un email, un numéro ou un identifiant AfriZia.');
      return;
    }

    setVillageInviteLoading(true);
    clearActionStatus();
    try {
      const match = await findUserByIdentifier(cleanIdentifier);
      if (!match) {
        const inviteRef = push(ref(realtimeDb, `villageInvites/${activeThread.id}`));
        await set(inviteRef, {
          id: inviteRef.key,
          identifier: cleanIdentifier,
          invitedBy: user.uid,
          threadId: activeThread.id,
          productId: activeThread.productId || '',
          status: 'pending',
          createdAt: Date.now(),
          updatedAt: serverTimestamp()
        });
        setVillageInviteValue('');
        showActionStatus('Invitation enregistrée. Elle sera proposée dès que ce compte sera trouvé.', 'success', true);
        return;
      }

      if (match.id === user.uid) {
        showActionStatus("Tu es déjà membre de ce Village.");
        return;
      }

      const displayName = match.profile.businessName || match.profile.displayName || 'Utilisateur AfriZia';
      const avatarURL = match.profile.logoURL || match.profile.photoURL || '';
      const now = Date.now();
      const messageRef = push(ref(realtimeDb, `chatMessages/${activeThread.id}`));
      const messageId = messageRef.key || `invite_${now}`;
      const updates: Record<string, unknown> = {
        [`chatThreads/${activeThread.id}/members/${match.id}`]: true,
        [`chatThreads/${activeThread.id}/memberNames/${match.id}`]: displayName,
        [`userChats/${match.id}/${activeThread.id}`]: {
          threadId: activeThread.id,
          title: activeThread.title,
          avatarURL: activeThread.productImage || activeThread.avatarURL || '',
          type: 'village',
          status: 'Invitation Village',
          productId: activeThread.productId || '',
          productName: activeThread.productName || '',
          productImage: activeThread.productImage || activeThread.avatarURL || '',
          villagePrice: activeThread.villagePrice || 0,
          currency: activeThread.currency || 'USD',
          inviteLink: activeVillageInviteLink,
          lastMessage: `Invitation à rejoindre ${activeThread.title}.`,
          lastMessageAt: now,
          unreadCount: 1,
          updatedAt: serverTimestamp()
        },
        [`chatMessages/${activeThread.id}/${messageId}`]: {
          id: messageId,
          senderId: user.uid,
          text: `${displayName} a été invité dans le Village.`,
          type: 'system',
          createdAt: now,
          status: 'sent'
        }
      };

      if (activeThread.productId) {
        updates[`villageDeals/${activeThread.productId}/villages/${activeThread.id}/members/${match.id}`] = {
          uid: match.id,
          name: displayName,
          avatarURL,
          paymentStatus: 'invited',
          invitedBy: user.uid,
          joinedAt: now
        };
      }

      await update(ref(realtimeDb), updates);
      setVillageInviteValue('');
      showActionStatus(`${displayName} a été ajouté au Village.`, 'success', true);
    } catch (inviteError) {
      showActionStatus(getChatActionErrorMessage(inviteError, 'Invitation Village impossible.'));
    } finally {
      setVillageInviteLoading(false);
    }
  };

  const acceptContactRequest = async (request: ContactRequest) => {
    if (!user) return;

    const currentUserName = profile?.displayName || user.displayName || 'Utilisateur AfriZia';
    const currentUserAvatar = profile?.photoURL || user.photoURL || '';
    const updates: Record<string, unknown> = {
      [`chatContactRequests/${user.uid}/${request.fromId}/status`]: 'accepted',
      [`chatContactRequests/${user.uid}/${request.fromId}/acceptedAt`]: serverTimestamp(),
      [`chatContacts/${user.uid}/${request.fromId}`]: {
        id: request.fromId,
        displayName: request.fromName,
        avatarURL: request.fromAvatar || '',
        status: 'Contact ZikChat',
        requestStatus: 'accepted',
        updatedAt: serverTimestamp()
      },
      [`chatContacts/${request.fromId}/${user.uid}`]: {
        id: user.uid,
        displayName: currentUserName,
        avatarURL: currentUserAvatar,
        status: 'Contact ZikChat',
        requestStatus: 'accepted',
        updatedAt: serverTimestamp()
      }
    };

    try {
      await update(ref(realtimeDb), updates);
      setContactsStatus('Demande acceptée. Tu peux lancer la discussion.');
    } catch (acceptError) {
      setContactsStatus(getChatActionErrorMessage(acceptError, 'Acceptation impossible.'));
    }
  };

  const rejectContactRequest = async (request: ContactRequest) => {
    if (!user) return;
    try {
      await update(ref(realtimeDb), {
        [`chatContactRequests/${user.uid}/${request.fromId}/status`]: 'rejected',
        [`chatContactRequests/${user.uid}/${request.fromId}/rejectedAt`]: serverTimestamp()
      });
    } catch (rejectError) {
      setContactsStatus(getChatActionErrorMessage(rejectError, 'Refus impossible.'));
    }
  };

  const stopQrScanner = () => {
    if (qrScanTimerRef.current) {
      window.clearInterval(qrScanTimerRef.current);
      qrScanTimerRef.current = null;
    }
    qrStreamRef.current?.getTracks().forEach((track) => track.stop());
    qrStreamRef.current = null;
  };

  const startQrScanner = async () => {
    setShowQrScanner(true);
    setQrStatus('Ouverture caméra...');
    if (!navigator.mediaDevices?.getUserMedia) {
      setQrStatus('Caméra indisponible sur ce navigateur.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      qrStreamRef.current = stream;
      if (qrVideoRef.current) {
        qrVideoRef.current.srcObject = stream;
        await qrVideoRef.current.play().catch(() => undefined);
      }

      const BarcodeDetector = (window as WindowWithBarcodeDetector).BarcodeDetector;
      if (!BarcodeDetector) {
        setQrStatus("Caméra active. Si le QR n'est pas détecté, colle le code manuellement.");
        return;
      }

      const detector = new BarcodeDetector({ formats: ['qr_code'] });
      setQrStatus('Place le QR AfriZia dans le cadre.');
      qrScanTimerRef.current = window.setInterval(() => {
        const video = qrVideoRef.current;
        if (!video || !video.videoWidth) return;

        void detector.detect(video).then((codes) => {
          const rawValue = codes[0]?.rawValue;
          if (!rawValue) return;
          stopQrScanner();
          setQrStatus('QR détecté.');
          void requestChatContact(rawValue);
        }).catch(() => undefined);
      }, 700);
    } catch {
      setQrStatus('Autorise la caméra pour scanner un QR utilisateur.');
    }
  };

  const handleStoryFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    event.target.value = '';
    if (!file) return;

    if (!getMediaFileKind(file)) {
      setStoryStatus('Choisis une image ou une vidéo.');
      return;
    }

    if (storyPreview) URL.revokeObjectURL(storyPreview);
    setStoryFile(file);
    setStoryPreview(URL.createObjectURL(file));
    setStoryStatus('');
  };

  const publishStory = async () => {
    if (!user) {
      navigate('/login', { state: { next: '/chat' } });
      return;
    }
    if (!storyFile) {
      storyInputRef.current?.click();
      return;
    }
    if (!isCloudinaryReady()) {
      setStoryStatus('Cloudinary doit être configuré pour publier une story.');
      return;
    }

    setStoryPublishing(true);
    setStoryStatus('');
    try {
      const upload = await uploadMediaToCloudinary(storyFile, user.uid);
      const storyRef = push(ref(realtimeDb, `chatStories/${user.uid}`));
      const now = Date.now();
      await set(storyRef, {
        id: storyRef.key,
        authorId: user.uid,
        authorName: profile?.displayName || user.displayName || 'Utilisateur AfriZia',
        authorAvatar: profile?.photoURL || user.photoURL || '',
        caption: storyCaption.trim(),
        mediaUrl: upload.secureUrl || upload.mediaUrl,
        resourceType: upload.resourceType,
        createdAt: now,
        expiresAt: now + 24 * 60 * 60 * 1000
      });
      if (storyPreview) URL.revokeObjectURL(storyPreview);
      setStoryFile(null);
      setStoryPreview('');
      setStoryCaption('');
      setStoryStatus('Story publiee dans ZikChat.');
    } catch (storyError) {
      setStoryStatus(getChatActionErrorMessage(storyError, 'Publication story impossible.'));
    } finally {
      setStoryPublishing(false);
    }
  };

  const submitMessage = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!activeThread || !draft.trim() || sending) return;
    if (editingMessage) {
      await saveEditedMessage();
      return;
    }

    setSending(true);
    clearActionStatus();
    try {
      const outgoing = replyTo
        ? `${REPLY_PREFIX}${replyTo.name}: ${replyTo.text.replace(/\n+/g, ' ')}\n\n${draft.trim()}`
        : draft;
      await sendMessage(activeThread, outgoing);
      setReplyTo(null);
      setDraft('');
      setDraftTranslation('');
      setTranslationEnabled(false);
    } catch (messageError) {
      showActionStatus(getChatActionErrorMessage(messageError, 'Envoi du message impossible.'));
    } finally {
      setSending(false);
    }
  };

  const sendQuickMessage = async (type: AfriChatMessage['type'], text: string) => {
    if (!activeThread || sending) return;

    setSending(true);
    clearActionStatus();
    try {
      await sendMessage(activeThread, text, { type });
    } catch (messageError) {
      showActionStatus(getChatActionErrorMessage(messageError, 'Action ZikChat impossible.'));
    } finally {
      setSending(false);
    }
  };

  const sendVoiceClip = async (blob: Blob) => {
    if (!activeThread || !user) return;

    setAttaching(true);
    clearActionStatus();

    try {
      const mimeType = blob.type || 'audio/webm';
      const extension = mimeType.includes('mp4') || mimeType.includes('m4a') ? 'm4a' : 'webm';
      const file = new File([blob], `message-vocal-${Date.now()}.${extension}`, { type: mimeType });
      const audioUrl = file.size <= 1500 * 1024 ? await readFileAsDataUrl(file) : '';

      if (!audioUrl) {
        throw new Error('Message vocal trop long. Enregistre un vocal plus court.');
      }

      await sendMessage(activeThread, 'Message vocal', {
        type: 'audio',
        mediaUrl: audioUrl,
        fileName: file.name,
        mimeType
      });
      showActionStatus('Message vocal envoyé.', 'success', true);
    } catch (voiceError) {
      showActionStatus(getChatActionErrorMessage(voiceError, 'Envoi du message vocal impossible.'));
    } finally {
      setAttaching(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!activeThread || attaching || sending) return;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showActionStatus('L’enregistrement vocal n’est pas disponible sur cet appareil.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

      clearVoicePreview();
      voiceChunksRef.current = [];
      voiceStreamRef.current = stream;
      voiceRecorderRef.current = recorder;
      voiceStopModeRef.current = 'preview';

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          voiceChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const clipType = recorder.mimeType || 'audio/webm';
        const clip = new Blob(voiceChunksRef.current, { type: clipType });
        voiceChunksRef.current = [];
        voiceRecorderRef.current = null;
        setRecordingVoice(false);
        setVoicePaused(false);
        stopVoiceStream();

        if (voiceStopModeRef.current === 'discard') {
          voiceStopModeRef.current = 'preview';
          return;
        }

        if (!clip.size) {
          showActionStatus('Aucun son détecté dans ce message vocal.');
          return;
        }

        const previewUrl = URL.createObjectURL(clip);
        setVoicePreviewBlob(clip);
        setVoicePreviewUrl((currentUrl) => {
          if (currentUrl) URL.revokeObjectURL(currentUrl);
          return previewUrl;
        });
        showActionStatus('Vocal prêt. Écoute puis choisis envoyer, recommencer ou supprimer.', 'success', true);
      };

      recorder.start();
      setVoiceElapsedSeconds(0);
      setVoicePaused(false);
      setRecordingVoice(true);
      showActionStatus('Enregistrement vocal en cours.', 'success', true);
    } catch (voiceError) {
      setRecordingVoice(false);
      setVoicePaused(false);
      stopVoiceStream();
      showActionStatus(getChatActionErrorMessage(voiceError, 'Micro inaccessible. Vérifie l’autorisation audio.'));
    }
  };

  const finishVoiceRecording = () => {
    const recorder = voiceRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    voiceStopModeRef.current = 'preview';
    recorder.stop();
  };

  const toggleVoicePause = () => {
    const recorder = voiceRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;

    if (recorder.state === 'recording' && typeof recorder.pause === 'function') {
      recorder.pause();
      setVoicePaused(true);
      return;
    }

    if (recorder.state === 'paused' && typeof recorder.resume === 'function') {
      recorder.resume();
      setVoicePaused(false);
    }
  };

  const discardVoiceRecording = () => {
    const recorder = voiceRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      voiceStopModeRef.current = 'discard';
      recorder.stop();
    }
    voiceChunksRef.current = [];
    setRecordingVoice(false);
    setVoicePaused(false);
    setVoiceElapsedSeconds(0);
    clearVoicePreview();
    stopVoiceStream();
  };

  const restartVoiceRecording = async () => {
    discardVoiceRecording();
    await startVoiceRecording();
  };

  const sendVoicePreview = async () => {
    if (!voicePreviewBlob || attaching || sending) return;
    await sendVoiceClip(voicePreviewBlob);
    clearVoicePreview();
    setVoiceElapsedSeconds(0);
  };

  const handleVoiceButtonClick = async () => {
    if (recordingVoice) {
      finishVoiceRecording();
      return;
    }

    await startVoiceRecording();
  };

  const sendChatAttachment = async (file: File) => {
    if (!activeThread || !user || attaching) return;

    const mediaKind = getMediaFileKind(file);
    const isMedia = Boolean(mediaKind);
    setAttaching(true);
    clearActionStatus();

    try {
      if (isMedia) {
        const canUseLocalFallback = file.size <= 900 * 1024;
        const upload = isCloudinaryReady()
          ? await uploadMediaToCloudinary(file, user.uid)
          : null;
        const mediaUrl = upload?.mediaUrl || (canUseLocalFallback ? await readFileAsDataUrl(file) : '');
        if (!mediaUrl) {
          throw new Error('Fichier trop lourd pour l’envoi local. Active Cloudinary ou choisis un média plus léger.');
        }
        const messageType = (upload?.resourceType || mediaKind) === 'video' ? 'video' : 'image';
        await sendMessage(
          activeThread,
          `${messageType === 'video' ? 'Vidéo' : 'Photo'}: ${file.name}`,
          {
            type: messageType,
            mediaUrl,
            fileName: file.name,
            mimeType: file.type
          }
        );
        showActionStatus('Média envoyé dans la conversation.', 'success', true);
        return;
      }

      const fileUrl = file.size <= 700 * 1024 ? await readFileAsDataUrl(file) : '';
      await sendMessage(activeThread, `Fichier: ${file.name}`, {
        type: 'file',
        mediaUrl: fileUrl,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream'
      });
      showActionStatus('Fichier ajouté à la conversation.', 'success', true);
    } catch (attachmentError) {
      showActionStatus(getChatActionErrorMessage(attachmentError, 'Envoi de la pièce jointe impossible.'));
    } finally {
      setAttaching(false);
    }
  };

  const handleChatAttachmentSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    event.target.value = '';
    if (!file) return;
    void sendChatAttachment(file);
  };

  const shareCurrentLocation = async () => {
    if (!activeThread || attaching) return;

    if (!navigator.geolocation) {
      showActionStatus('La position n’est pas disponible sur cet appareil.');
      return;
    }

    setAttaching(true);
    clearActionStatus();

    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 60000
        });
      });
      const { latitude, longitude } = position.coords;
      const mapUrl = `https://maps.google.com/?q=${latitude},${longitude}`;
      await sendMessage(activeThread, `Position partagée: ${mapUrl}`, {
        type: 'location'
      });
      showActionStatus('Position envoyée.', 'success', true);
    } catch (locationError) {
      showActionStatus(getChatActionErrorMessage(locationError, 'Partage de position impossible.'));
    } finally {
      setAttaching(false);
    }
  };

  const createThread = async (
    type: 'village' | 'kyaghanda' | 'support',
    customConfig?: { title: string; status: string; nextSpace?: ChatSpace }
  ) => {
    const config = customConfig || {
      village: {
        title: 'Village Prix Groupes',
        status: 'Prix Village',
        nextSpace: 'village' as ChatSpace
      },
      kyaghanda: {
        title: 'Kyaghanda Business',
        status: 'Groupe privé',
        nextSpace: 'chat' as ChatSpace
      },
      support: {
        title: 'Support AfriZia',
        status: 'Assistance',
        nextSpace: 'chat' as ChatSpace
      }
    }[type];

    setCreatingThread(type);
    clearActionStatus();
    try {
      const thread = await createCommunityThread(type, config.title, config.status);
      if (thread) {
        setFallbackThread(thread);
        setActiveThreadId(thread.id);
        setActiveSpace(config.nextSpace || 'chat');
      }
    } catch (threadError) {
      showActionStatus(getChatActionErrorMessage(threadError, 'Création de discussion impossible.'));
    } finally {
      setCreatingThread('');
    }
  };

  const handlePrimaryChatAction = () => {
    if (activeSpace === 'story') {
      storyInputRef.current?.click();
      return;
    }

    if (activeSpace === 'village') {
      setChatSheet('villageNew');
      return;
    }

    if (activeSpace === 'call') {
      showActionStatus('Appels ZikChat en préparation.', 'success', true);
      return;
    }

    setShowAddContactPanel(true);
  };


  // ---- ZikChat : préférences locales, actions sur les messages, export ----
  useEffect(() => {
    setChatPrefs(readChatLocalPrefs(user?.uid));
  }, [user?.uid]);

  useEffect(() => {
    const syncPrefs = () => setChatTextSize(readChatTextSize());
    window.addEventListener(CHAT_PREFS_EVENT, syncPrefs);
    return () => window.removeEventListener(CHAT_PREFS_EVENT, syncPrefs);
  }, []);

  useEffect(() => {
    const textarea = composerTextareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 168)}px`;
  }, [draft]);

  useEffect(() => {
    // Lien de message copié : /chat?thread=<id>&message=<id>
    const params = new URLSearchParams(location.search);
    const threadId = params.get('thread');
    if (!threadId || !threads.some((thread) => thread.id === threadId)) return;
    setActiveSpace('chat');
    setActiveThreadId(threadId);
    const messageId = params.get('message');
    if (messageId) window.setTimeout(() => document.getElementById(`msg-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 600);
  }, [location.search, threads.length]);

  useEffect(() => {
    setReplyTo(null);
    setEditingMessage(null);
    setSelectionMode(false);
    setSelectedMessageIds({});
    setMessageSearchOpen(false);
    setMessageSearch('');
    setShowEmojiPicker(false);
  }, [activeThreadId]);

  const updateChatPrefs = (updater: (current: ChatLocalPrefs) => ChatLocalPrefs) => {
    setChatPrefs((current) => {
      const next = updater(current);
      try {
        window.localStorage.setItem(`${CHAT_LOCAL_PREFS_KEY}:${user?.uid || 'guest'}`, JSON.stringify(next));
      } catch {
        // stockage plein : la préférence reste valable pour la session
      }
      return next;
    });
  };

  const getMessageTime = (message: AfriChatMessage) => {
    const value = message.createdAt;
    if (typeof value === 'number') return value;
    if (typeof value === 'string') return Date.parse(value) || 0;
    return Number(value?.seconds || 0) * 1000;
  };

  const activeThreadKey = activeThread?.id || '';
  const visibleMessages = useMemo(() => {
    const clearedAt = chatPrefs.clearedAt[activeThreadKey] || 0;
    const search = messageSearch.trim().toLowerCase();
    return messages.filter((message) => (
      !chatPrefs.hidden[message.id]
      && (!clearedAt || getMessageTime(message) > clearedAt)
      && (!search || `${message.text} ${message.fileName || ''}`.toLowerCase().includes(search))
    ));
  }, [activeThreadKey, chatPrefs.clearedAt, chatPrefs.hidden, messageSearch, messages]);
  const pinnedThreadIds = chatPrefs.pinnedThreads || {};
  const pinnedThreads = threads.filter((thread) => pinnedThreadIds[thread.id]);
  const toggleThreadPin = (thread: AfriChatThread) => {
    const wasPinned = Boolean(pinnedThreadIds[thread.id]);
    updateChatPrefs((current) => {
      const nextPinned = { ...(current.pinnedThreads || {}) };
      if (nextPinned[thread.id]) delete nextPinned[thread.id];
      else nextPinned[thread.id] = true;
      return { ...current, pinnedThreads: nextPinned };
    });
    showActionStatus(wasPinned ? 'Discussion désépinglée.' : 'Discussion épinglée en haut de ZikChat.', 'success', true);
  };
  const activePinned = activeThreadKey ? chatPrefs.pinned[activeThreadKey] : undefined;
  const importantEntries: Array<[string, ChatLocalPrefs['important'][string]]> = Object.entries(chatPrefs.important);
  const activeImportantMessages = importantEntries.filter(([, item]) => item.threadId === activeThreadKey);
  const isThreadMuted = Boolean(activeThreadKey && chatPrefs.muted[activeThreadKey]);
  const isBusinessThread = Boolean(activeThread?.productId) || isActiveVillage || chatMode === 'pro';
  const selectedMessages = visibleMessages.filter((message) => selectedMessageIds[message.id]);
  const myDisplayName = profile?.displayName || user?.displayName || 'Moi';
  const myAvatarURL = profile?.photoURL || user?.photoURL || '';

  const getSenderName = (message: AfriChatMessage) => (
    message.senderId === user?.uid ? myDisplayName : activeThread?.participantName || activeThread?.title || 'Contact'
  );

  const getMessagePlainText = (message: AfriChatMessage) => {
    const { body } = splitReplyQuote(message.text || '');
    return body || message.fileName || message.mediaUrl || '';
  };

  const copyToClipboard = async (value: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showFlash(successMessage, 'success');
    } catch {
      showFlash('Copie impossible sur cet appareil.', 'error');
    }
  };

  const inviteToZikChat = async () => {
    if (!user) return;
    try {
      const result = await shareLink({
        url: `/chat?contact=${encodeURIComponent(user.uid)}&name=${encodeURIComponent(myDisplayName)}`,
        title: 'Rejoins-moi sur ZikChat',
        text: `${myDisplayName} t'invite à discuter sur ZikChat (AfriZia).`
      });
      if (result === 'copied') showFlash('Lien d’invitation copié.', 'success');
    } catch (shareError) {
      if (!(shareError instanceof DOMException && shareError.name === 'AbortError')) showFlash('Invitation impossible pour le moment.', 'error');
    }
  };

  const downloadTextFile = (fileName: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const objectURL = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectURL;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
  };

  const exportConversation = () => {
    if (!activeThread) return;
    const lines = visibleMessages.map((message) => {
      const time = getMessageTime(message);
      const stamp = time ? new Date(time).toLocaleString('fr-FR') : '';
      const media = message.mediaUrl && !message.mediaUrl.startsWith('data:') ? ` [${message.mediaUrl}]` : '';
      return `[${stamp}] ${getSenderName(message)} : ${getMessagePlainText(message)}${media}`;
    });
    downloadTextFile(`zikchat-${activeThread.title.replace(/[^\w-]+/g, '-').toLowerCase()}.txt`, [`Discussion ZikChat : ${activeThread.title}`, '', ...lines].join('\n'));
    showFlash('Discussion exportée.', 'success');
  };

  const exportThreadList = () => {
    const lines = threads.map((thread) => `${thread.title} — ${thread.lastMessage || 'Aucun message'} (${formatChatTime(thread.lastMessageAt)})`);
    downloadTextFile('zikchat-discussions.txt', ['Mes discussions ZikChat', '', ...lines].join('\n'));
    showFlash('Liste des discussions exportée.', 'success');
  };

  const clearConversationForMe = () => {
    if (!activeThread || !window.confirm('Effacer cette discussion sur cet appareil ? Ton contact garde ses messages.')) return;
    const threadId = activeThread.id;
    updateChatPrefs((current) => ({ ...current, clearedAt: { ...current.clearedAt, [threadId]: Date.now() } }));
    showFlash('Discussion effacée sur cet appareil.', 'success');
  };

  const toggleThreadMute = () => {
    if (!activeThread) return;
    const threadId = activeThread.id;
    updateChatPrefs((current) => {
      const muted = { ...current.muted };
      if (muted[threadId]) delete muted[threadId];
      else muted[threadId] = true;
      return { ...current, muted };
    });
    showFlash(isThreadMuted ? 'Mode silencieux désactivé.' : 'Mode silencieux activé pour cette discussion.', 'success');
  };

  const togglePinMessage = (message: AfriChatMessage) => {
    if (!activeThread) return;
    const threadId = activeThread.id;
    updateChatPrefs((current) => {
      const pinned = { ...current.pinned };
      if (pinned[threadId]?.messageId === message.id) delete pinned[threadId];
      else pinned[threadId] = { messageId: message.id, text: getMessagePlainText(message).slice(0, 140) };
      return { ...current, pinned };
    });
  };

  const toggleImportantMessage = (message: AfriChatMessage) => {
    if (!activeThread) return;
    const thread = activeThread;
    updateChatPrefs((current) => {
      const important = { ...current.important };
      if (important[message.id]) delete important[message.id];
      else important[message.id] = { threadId: thread.id, threadTitle: thread.title, text: getMessagePlainText(message).slice(0, 200), createdAt: getMessageTime(message) || Date.now() };
      return { ...current, important };
    });
  };

  const hideMessagesForMe = (targets: AfriChatMessage[]) => {
    if (!targets.length) return;
    updateChatPrefs((current) => ({
      ...current,
      hidden: { ...current.hidden, ...Object.fromEntries(targets.map((message) => [message.id, true as const])) }
    }));
    showFlash(targets.length > 1 ? `${targets.length} messages supprimés pour toi.` : 'Message supprimé pour toi.', 'success');
  };

  const shareMessage = async (message: AfriChatMessage) => {
    const text = getMessagePlainText(message);
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ text: message.mediaUrl && !message.mediaUrl.startsWith('data:') ? `${text}\n${message.mediaUrl}` : text });
        return;
      }
      await copyToClipboard(text, 'Message copié pour le partager.');
    } catch (shareError) {
      if (!(shareError instanceof DOMException && shareError.name === 'AbortError')) showFlash('Partage impossible.', 'error');
    }
  };

  const forwardTo = async (thread: AfriChatThread) => {
    const targets = forwardMessages;
    setForwardMessages([]);
    if (!targets.length) return;
    try {
      for (const message of targets) {
        await sendMessage(thread, getMessagePlainText(message) || 'Message transféré', {
          type: message.type,
          mediaUrl: message.mediaUrl,
          fileName: message.fileName,
          mimeType: message.mimeType,
          productId: message.productId
        });
      }
      showFlash(`Transféré à ${thread.title}.`, 'success');
    } catch (forwardError) {
      showFlash(getChatActionErrorMessage(forwardError, 'Transfert impossible.'), 'error');
    }
  };

  const startEditMessage = (message: AfriChatMessage) => {
    setEditingMessage(message);
    setReplyTo(null);
    setDraft(splitReplyQuote(message.text).body);
    window.setTimeout(() => composerTextareaRef.current?.focus(), 50);
  };

  const saveEditedMessage = async () => {
    if (!activeThread || !editingMessage) return;
    const { quote } = splitReplyQuote(editingMessage.text);
    const nextText = draft.trim();
    if (!nextText) return;
    setSending(true);
    try {
      await update(ref(realtimeDb, `chatMessages/${activeThread.id}/${editingMessage.id}`), {
        text: quote ? `${REPLY_PREFIX}${quote}\n\n${nextText}` : nextText
      });
      setEditingMessage(null);
      setDraft('');
      showFlash('Message modifié.', 'success');
    } catch (editError) {
      showFlash(getChatActionErrorMessage(editError, 'Modification impossible.'), 'error');
    } finally {
      setSending(false);
    }
  };

  const toggleMessageSelection = (message: AfriChatMessage) => {
    setSelectedMessageIds((current) => {
      const next = { ...current };
      if (next[message.id]) delete next[message.id];
      else next[message.id] = true;
      return next;
    });
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedMessageIds({});
  };

  const insertEmoji = (emoji: string) => {
    setDraft((current) => `${current}${emoji}`);
    composerTextareaRef.current?.focus();
  };

  const usePredefinedMessage = (text: string) => {
    setDraft(text);
    window.setTimeout(() => composerTextareaRef.current?.focus(), 30);
  };

  const scrollToMessage = (messageId: string) => {
    document.getElementById(`msg-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const messageActions = (message: AfriChatMessage) => {
    const isMine = message.senderId === user?.uid;
    const canEdit = isMine && (!message.type || message.type === 'text');
    const pinnedHere = activePinned?.messageId === message.id;
    const isImportant = Boolean(chatPrefs.important[message.id]);
    return [
      { label: 'Répondre', icon: 'comment' as AfriZiaIconName, onClick: () => { setEditingMessage(null); setReplyTo({ id: message.id, name: getSenderName(message), text: getMessagePlainText(message).slice(0, 120) }); window.setTimeout(() => composerTextareaRef.current?.focus(), 50); } },
      ...(canEdit ? [{ label: 'Modifier', icon: 'edit' as AfriZiaIconName, onClick: () => startEditMessage(message) }] : []),
      { label: 'Copier le texte', icon: 'file' as AfriZiaIconName, onClick: () => void copyToClipboard(getMessagePlainText(message), 'Texte copié.') },
      { label: 'Copier le lien du message', icon: 'clip' as AfriZiaIconName, onClick: () => activeThread && void copyToClipboard(`${window.location.origin}/chat?thread=${encodeURIComponent(activeThread.id)}&message=${encodeURIComponent(message.id)}`, 'Lien du message copié.') },
      { label: pinnedHere ? 'Désépingler' : 'Épingler', icon: 'flash' as AfriZiaIconName, onClick: () => togglePinMessage(message) },
      { label: isImportant ? 'Retirer des importants' : 'Marquer important', icon: 'star' as AfriZiaIconName, onClick: () => toggleImportantMessage(message) },
      { label: 'Partager', icon: 'share' as AfriZiaIconName, onClick: () => void shareMessage(message) },
      { label: 'Transférer', icon: 'send' as AfriZiaIconName, onClick: () => setForwardMessages([message]) },
      { label: 'Sélectionner', icon: 'check' as AfriZiaIconName, onClick: () => { setSelectionMode(true); setSelectedMessageIds({ [message.id]: true }); } },
      { label: 'Supprimer pour moi', icon: 'close' as AfriZiaIconName, danger: true, onClick: () => hideMessagesForMe([message]) }
    ];
  };

  const handleMessageKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitMessage();
    }
  };

  const actionStatusClassName = cn(
    'mb-3 rounded-2xl border p-3 text-xs font-medium',
    actionStatusKind === 'success'
      ? 'border-[#15EA3E]/25 bg-[#15EA3E]/10 text-[#15EA3E]'
      : 'border-red-500/20 bg-red-500/10 text-red-200'
  );

  if (activeThread) {
    return (
      <div className="africhat-room relative flex h-full min-h-0 flex-col bg-black">
        <KissEffectOverlay effectKey={kissEffectKey} />
        <div className="africhat-room-header sticky top-0 z-30 flex h-[68px] shrink-0 items-center justify-between border-b border-gray-900 bg-black/95 px-3 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveThreadId('')}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-500 transition-colors hover:bg-[#0A0A0A] hover:text-white"
              aria-label="Retour aux discussions"
            >
              <AfriZiaIcon name="arrow" size={20} className="rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => setShowConversationPanel(true)}
              className="flex min-w-0 items-center gap-3 rounded-2xl py-1 pr-2 text-left active:bg-white/[0.04]"
            >
              <span className="relative shrink-0">
                <Avatar title={activeThread.title} src={activeThread.avatarURL} size="sm" />
                {activeThread.participantOnline && (
                  <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-black bg-[#15EA3E]" aria-label="En ligne" />
                )}
              </span>
              <div className="min-w-0">
              <p className="flex items-center gap-1 truncate text-sm font-black text-white">
                <span className="truncate">{activeThread.title}</span>
                {isThreadMuted && <span className="shrink-0 text-[11px]" title="Mode silencieux">🔕</span>}
              </p>
              <p className="mt-0.5 truncate text-[10px] font-bold uppercase tracking-wider text-[#15EA3E]">
                {activeThread.status || 'ZikChat'}
              </p>
              </div>
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setChatSheet('call')}
              className="relative flex h-10 items-center gap-1 rounded-xl border border-[#15EA3E]/30 bg-[#15EA3E]/10 px-2.5 text-[#15EA3E]"
              aria-label="Appel audio ou vidéo"
              title="Appel audio ou vidéo"
            >
              <AfriZiaIcon name="phone" size={15} />
              <span className="h-4 w-px bg-[#15EA3E]/35" />
              <AfriZiaIcon name="video" size={15} />
            </button>
            <button
              type="button"
              onClick={() => setChatSheet('conversationMenu')}
              className="flex h-10 w-9 items-center justify-center rounded-xl border border-gray-900 bg-[#050505] text-gray-300"
              aria-label="Plus d’options"
            >
              <span className="flex flex-col gap-[3px]"><span className="h-1 w-1 rounded-full bg-current" /><span className="h-1 w-1 rounded-full bg-current" /><span className="h-1 w-1 rounded-full bg-current" /></span>
            </button>
          </div>
        </div>
        {selectionMode && (
          <div className="sticky top-[68px] z-30 flex items-center gap-2 border-b border-[#15EA3E]/25 bg-[#071007] px-3 py-2">
            <button type="button" onClick={exitSelectionMode} className="flex h-8 w-8 items-center justify-center rounded-lg text-white/70" aria-label="Annuler la sélection">
              <AfriZiaIcon name="close" size={15} />
            </button>
            <p className="flex-1 text-xs font-black text-white">{selectedMessages.length} sélectionné{selectedMessages.length > 1 ? 's' : ''}</p>
            <button type="button" disabled={!selectedMessages.length} onClick={() => { void copyToClipboard(selectedMessages.map(getMessagePlainText).join('\n'), 'Messages copiés.'); exitSelectionMode(); }} className="rounded-lg px-2 py-1.5 text-[10px] font-black uppercase text-[#15EA3E] disabled:opacity-40">Copier</button>
            <button type="button" disabled={!selectedMessages.length} onClick={() => { setForwardMessages(selectedMessages); exitSelectionMode(); }} className="rounded-lg px-2 py-1.5 text-[10px] font-black uppercase text-[#15EA3E] disabled:opacity-40">Transférer</button>
            <button type="button" disabled={!selectedMessages.length} onClick={() => { hideMessagesForMe(selectedMessages); exitSelectionMode(); }} className="rounded-lg px-2 py-1.5 text-[10px] font-black uppercase text-red-300 disabled:opacity-40">Supprimer</button>
          </div>
        )}
        {messageSearchOpen && (
          <div className="flex items-center gap-2 border-b border-gray-900 bg-black px-3 py-2">
            <AfriZiaIcon name="search" size={15} className="text-white/40" />
            <input autoFocus value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="Rechercher dans la discussion..." className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white outline-none placeholder:text-white/30" />
            <span className="text-[10px] font-black text-white/40">{messageSearch ? visibleMessages.length : ''}</span>
            <button type="button" onClick={() => { setMessageSearchOpen(false); setMessageSearch(''); }} className="text-white/50" aria-label="Fermer la recherche">
              <AfriZiaIcon name="close" size={14} />
            </button>
          </div>
        )}

        <div className="africhat-message-wall min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {isActiveVillage && (
            <section className="mb-4 overflow-hidden rounded-[1.6rem] border border-[#15EA3E]/22 bg-[#071007] shadow-[0_18px_44px_rgba(0,0,0,0.28)]">
              <div className="relative min-h-32 p-4">
                {(activeThread.productImage || activeThread.avatarURL) && (
                  <img loading="lazy" decoding="async" src={activeThread.productImage || activeThread.avatarURL} alt="" className="absolute inset-0 h-full w-full object-cover opacity-22" />
                )}
                <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.86),rgba(0,0,0,0.5)),radial-gradient(circle_at_12%_20%,rgba(21,234,62,0.28),transparent_36%)]" />
                <div className="relative z-10 flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[1.25rem_0.75rem_1.25rem_0.75rem] bg-[#15EA3E] text-black">
                    <AfriZiaIcon name="hub" size={21} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#15EA3E]">{activeThread.status || 'Village AfriZia'}</p>
                    <h2 className="mt-1 line-clamp-2 text-lg font-black leading-tight text-white">{activeThread.title}</h2>
                    <p className="mt-1 line-clamp-2 text-xs font-semibold leading-relaxed text-white/55">
                      {activeThread.productName || 'Espace collectif pour acheter, inviter, organiser et suivre les décisions du Village.'}
                    </p>
                  </div>
                </div>
                <div className="relative z-10 mt-4 grid grid-cols-3 gap-2">
                  {[
                    { label: 'Produit', value: activeThread.productName ? 'Lié' : 'Libre' },
                    { label: 'Accès', value: activeThread.visibility === 'public' ? 'Public' : 'Privé' },
                    { label: 'Prix', value: activeThread.villagePrice ? `${Number(activeThread.villagePrice).toLocaleString('fr-FR')} ${activeThread.currency || 'USD'}` : 'Village' }
                  ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-white/10 bg-black/28 p-2 text-center">
                      <p className="truncate text-[10px] font-black text-white">{item.value}</p>
                      <p className="mt-0.5 text-[8px] font-black uppercase tracking-wider text-white/38">{item.label}</p>
                    </div>
                  ))}
                </div>
                <div className="relative z-10 mt-3 flex items-center gap-3 rounded-2xl border border-white/10 bg-black/24 p-2">
                  <img loading="lazy" decoding="async"
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(activeVillageInviteLink)}`}
                    alt="QR Village"
                    className="h-14 w-14 shrink-0 rounded-xl bg-white p-1"
                  />
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-wider text-white/58">Invitation QR</p>
                    <a
                      href={activeVillageInviteLink}
                      className="mt-0.5 line-clamp-2 text-[10px] font-black text-[#15EA3E] underline decoration-[#15EA3E]/35 underline-offset-4"
                    >
                      Rejoindre ce Village
                    </a>
                  </div>
                </div>
              </div>
              <div className="border-t border-white/10 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => activeThread.productId ? navigate(`/market/${activeThread.productId}`) : navigate('/market')}
                    className="rounded-2xl border border-white/10 bg-white/[0.04] py-3 text-[10px] font-black uppercase tracking-wider text-white/70"
                  >
                    Produit
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(activeThread.productId ? `/wallet?action=transfer&product=${encodeURIComponent(activeThread.productId)}` : '/wallet?action=transfer')}
                    className="rounded-2xl bg-[#15EA3E] py-3 text-[10px] font-black uppercase tracking-wider text-black"
                  >
                    Payer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(activeVillageInviteLink);
                      showActionStatus('Lien du Village copié.', 'success', true);
                    }}
                    className="rounded-2xl border border-white/10 bg-white/[0.04] py-3 text-[10px] font-black uppercase tracking-wider text-white/70"
                  >
                    Lien
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowConversationPanel(true)}
                    className="rounded-2xl border border-white/10 bg-white/[0.04] py-3 text-[10px] font-black uppercase tracking-wider text-white/70"
                  >
                    Gérer
                  </button>
                </div>
                <div className="mt-3 flex gap-2">
                  <input
                    value={villageInviteValue}
                    onChange={(event) => setVillageInviteValue(event.target.value)}
                    placeholder="Ajouter par email ou numéro"
                    className="h-11 min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/35 px-3 text-xs font-semibold text-white outline-none focus:border-[#15EA3E]/45"
                  />
                  <button
                    type="button"
                    onClick={() => void inviteUserToActiveVillage()}
                    disabled={villageInviteLoading}
                    className="h-11 rounded-2xl bg-[#15EA3E] px-4 text-[10px] font-black uppercase tracking-wider text-black disabled:bg-gray-800 disabled:text-gray-500"
                  >
                    {villageInviteLoading ? '...' : 'Ajouter'}
                  </button>
                </div>
              </div>
            </section>
          )}
          {activePinned && (
            <button
              type="button"
              onClick={() => scrollToMessage(activePinned.messageId)}
              className="sticky top-0 z-10 mb-3 flex w-full items-center gap-2 rounded-2xl border border-[#15EA3E]/25 bg-[#071007]/95 px-3 py-2 text-left backdrop-blur"
            >
              <span className="text-sm" aria-hidden>📌</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-black uppercase tracking-wider text-[#15EA3E]">Message épinglé</span>
                <span className="block truncate text-[11px] font-semibold text-white/75">{activePinned.text || 'Pièce jointe'}</span>
              </span>
            </button>
          )}
          {actionStatus && (
            <div className={actionStatusClassName}>
              {actionStatus}
            </div>
          )}
          {visibleMessages.length ? (
            <div className={cn('flex flex-col gap-3', `africhat-text-${chatTextSize}`)}>
              {visibleMessages.map((message) => {
                const mine = message.senderId === user?.uid;
                return (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    isMine={mine}
                    onOpenKiss={playKissEffect}
                    onOpenActions={() => (selectionMode ? toggleMessageSelection(message) : setMessageActionTarget(message))}
                    selectionMode={selectionMode}
                    selected={Boolean(selectedMessageIds[message.id])}
                    pinned={activePinned?.messageId === message.id}
                    important={Boolean(chatPrefs.important[message.id])}
                    avatarURL={mine ? myAvatarURL : activeThread.participantAvatarURL || activeThread.avatarURL}
                    senderName={getSenderName(message)}
                  />
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          ) : messageSearch ? (
            <EmptyState icon="search" title="Aucun résultat" body="Aucun message ne correspond à ta recherche." />
          ) : (
            <EmptyState
              icon="chat"
              title="Aucun message"
              body="Envoie le premier message pour lancer cette discussion."
            />
          )}
        </div>

        <form
          onSubmit={submitMessage}
          className="africhat-composer sticky bottom-0 z-20 flex shrink-0 flex-col gap-3 border-t border-gray-900 bg-black px-4 pb-3 pt-3"
        >
          <input
            ref={chatCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleChatAttachmentSelect}
            className="hidden"
          />
          <input
            ref={chatGalleryInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleChatAttachmentSelect}
            className="hidden"
          />
          <input
            ref={chatFileInputRef}
            type="file"
            onChange={handleChatAttachmentSelect}
            className="hidden"
          />
          {(replyTo || editingMessage) && (
            <div className="flex items-center gap-2 rounded-2xl border-l-4 border-[#15EA3E] bg-white/[0.05] px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">{editingMessage ? 'Modifier le message' : `Répondre à ${replyTo?.name}`}</p>
                <p className="truncate text-[11px] font-semibold text-white/60">{editingMessage ? splitReplyQuote(editingMessage.text).body : replyTo?.text}</p>
              </div>
              <button type="button" onClick={() => { setReplyTo(null); if (editingMessage) { setEditingMessage(null); setDraft(''); } }} className="flex h-7 w-7 items-center justify-center rounded-lg text-white/50" aria-label="Annuler">
                <AfriZiaIcon name="close" size={13} />
              </button>
            </div>
          )}
          {!recordingVoice && !voicePreviewUrl && (
            <div className="scrollbar-hide -mx-1 flex gap-1.5 overflow-x-auto px-1">
              <button
                type="button"
                onClick={translateDraft}
                className={cn('flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-[10px] font-black', translationEnabled ? 'border-[#15EA3E] bg-[#15EA3E] text-black' : 'border-white/10 bg-white/[0.04] text-white/60')}
              >
                <AfriZiaIcon name="language" size={12} /> Traduire
              </button>
              {isBusinessThread ? (
                [
                  { label: 'Noter le fournisseur', onClick: () => activeParticipantId ? navigate(`/u/${activeParticipantId}`) : showComingSoon('Noter le fournisseur') },
                  { label: 'Historique des commandes', onClick: () => navigate('/market/orders') },
                  { label: 'Options de paiement', onClick: () => navigate(activeThread.productId ? `/wallet?action=transfer&product=${encodeURIComponent(activeThread.productId)}` : '/wallet?action=transfer') },
                  { label: 'Demande de commande', onClick: () => void sendQuickMessage('order', 'Bonjour, je souhaite passer commande. Pouvez-vous me confirmer la disponibilité, le prix et le délai de livraison ?') },
                  { label: 'Solution logistique', onClick: () => navigate('/safari/expedier') },
                  ...(isActiveVillage ? [{ label: 'Prix Village', onClick: () => void sendQuickMessage('village_share', `Je partage ce Prix Village. Rejoins le Village ici: ${activeVillageInviteLink || `${window.location.origin}/chat`}`) }] : []),
                  { label: 'Signalement ou plainte', onClick: () => navigate('/profile?panel=support') }
                ].map((action) => (
                  <button key={action.label} type="button" onClick={action.onClick} disabled={sending} className="shrink-0 rounded-full border border-[#15EA3E]/25 bg-[#15EA3E]/10 px-3 py-1.5 text-[10px] font-black text-[#15EA3E] disabled:opacity-50">
                    {action.label}
                  </button>
                ))
              ) : (
                SOCIAL_PREDEFINED_MESSAGES.map((text) => (
                  <button key={text} type="button" onClick={() => usePredefinedMessage(text)} className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10px] font-bold text-white/70">
                    {text}
                  </button>
                ))
              )}
            </div>
          )}
          {showAttachmentMenu && (
            <div className="grid grid-cols-4 gap-2 rounded-2xl border border-white/10 bg-white/[0.035] p-2">
              {[
                { label: 'Galerie', icon: 'gallery' as AfriZiaIconName, tone: 'bg-[#7C3AED]', onClick: () => chatGalleryInputRef.current?.click() },
                { label: 'Caméra', icon: 'camera' as AfriZiaIconName, tone: 'bg-[#E11D48]', onClick: () => chatCameraInputRef.current?.click() },
                { label: 'Paiement', icon: 'pay' as AfriZiaIconName, tone: 'bg-[#0E9F4F]', onClick: () => navigate(activeThread.productId ? `/wallet?action=transfer&product=${encodeURIComponent(activeThread.productId)}` : '/wallet?action=transfer') },
                { label: 'Localisation', icon: 'location' as AfriZiaIconName, tone: 'bg-[#16A34A]', onClick: () => void shareCurrentLocation() },
                { label: 'Document', icon: 'file' as AfriZiaIconName, tone: 'bg-[#2563EB]', onClick: () => chatFileInputRef.current?.click() },
                { label: 'Sondage', icon: 'signal' as AfriZiaIconName, tone: 'bg-[#D97706]', onClick: () => showComingSoon('Sondage') },
                { label: 'Événement', icon: 'clock' as AfriZiaIconName, tone: 'bg-[#DB2777]', onClick: () => showComingSoon('Événement') },
                { label: 'Contact', icon: 'contact' as AfriZiaIconName, tone: 'bg-[#0891B2]', onClick: () => setShowAddContactPanel(true) }
              ].map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => {
                    action.onClick();
                    setShowAttachmentMenu(false);
                  }}
                  disabled={attaching}
                  className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2 text-white/75 disabled:opacity-45"
                >
                  <span className={cn('flex h-11 w-11 items-center justify-center rounded-full text-white', action.tone)}>
                    <AfriZiaIcon name={action.icon} size={18} />
                  </span>
                  <span className="max-w-full truncate text-[10px] font-bold">{action.label}</span>
                </button>
              ))}
            </div>
          )}
          {showEmojiPicker && (
            <div className="grid grid-cols-10 gap-1 rounded-2xl border border-white/10 bg-white/[0.035] p-2">
              {CHAT_EMOJIS.map((emoji) => (
                <button key={emoji} type="button" onClick={() => insertEmoji(emoji)} className="flex h-8 items-center justify-center rounded-lg text-lg hover:bg-white/10" aria-label={`Ajouter ${emoji}`}>
                  {emoji}
                </button>
              ))}
            </div>
          )}
          {translationEnabled && draftTranslation && (
            <div className="rounded-2xl border border-[#15EA3E]/20 bg-[#071007] p-3">
              <div className="grid gap-2">
                <div className="rounded-xl border border-white/10 bg-black/18 p-2">
                  <p className="mb-1 text-[9px] font-black uppercase tracking-[0.16em] text-white/35">Original</p>
                  <p className="text-xs font-semibold leading-relaxed text-white/72">{draft}</p>
                </div>
                <div className="rounded-xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-2">
                  <p className="mb-1 text-[9px] font-black uppercase tracking-[0.16em] text-[#15EA3E]">Traduit</p>
                  <p className="text-xs font-semibold leading-relaxed text-white">{draftTranslation}</p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraftTranslation('');
                    setTranslationEnabled(false);
                    showActionStatus('Version originale conservée.', 'success', true);
                  }}
                  className="rounded-xl border border-white/10 bg-white/[0.05] py-2 text-[10px] font-black uppercase tracking-wider text-white/70"
                >
                  Original
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(draftTranslation);
                    setDraftTranslation('');
                    setTranslationEnabled(false);
                    showActionStatus('Version traduite prête à envoyer.', 'success', true);
                  }}
                  className="rounded-xl bg-[#15EA3E] py-2 text-[10px] font-black uppercase tracking-wider text-black"
                >
                  Traduit
                </button>
              </div>
            </div>
          )}
          {(recordingVoice || voicePreviewUrl) && (
            <div className={cn(
              'rounded-2xl border px-3 py-3',
              recordingVoice ? 'border-red-400/20 bg-red-500/10 text-red-50' : 'border-[#15EA3E]/20 bg-[#071007] text-white'
            )}>
              <div className="flex items-center gap-3">
                <span className={cn(
                  'h-2.5 w-2.5 rounded-full',
                  recordingVoice && !voicePaused
                    ? 'animate-pulse bg-[#EF4444] shadow-[0_0_14px_rgba(239,68,68,0.85)]'
                    : 'bg-[#15EA3E] shadow-[0_0_14px_rgba(21,234,62,0.65)]'
                )} />
                <div className="flex h-6 flex-1 items-center gap-1">
                {Array.from({ length: 22 }).map((_, index) => (
                  <span
                    key={index}
                    className={cn('w-0.5 rounded-full', recordingVoice ? 'bg-[#EF4444]' : 'bg-[#15EA3E]/70')}
                    style={{
                      height: `${8 + ((index * 7) % 18)}px`,
                      animation: recordingVoice && !voicePaused
                        ? `voice-wave ${820 + (index % 5) * 90}ms ease-in-out ${index * 24}ms infinite`
                        : undefined
                    }}
                  />
                ))}
                </div>
                <span className={cn('min-w-[3.25rem] rounded-full px-2 py-0.5 text-center font-mono text-[12px] font-black tabular-nums', recordingVoice ? 'bg-[#EF4444] text-white' : 'text-[#15EA3E]')}>
                  {recordingVoice ? formatVoiceDuration(voiceElapsedSeconds) : formatVoiceDuration(voiceElapsedSeconds) || 'Aperçu'}
                </span>
              </div>
              {voicePreviewUrl && (
                <audio src={voicePreviewUrl} controls className="mt-3 h-8 w-full" />
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {recordingVoice ? (
                  <>
                    <button
                      type="button"
                      onClick={toggleVoicePause}
                      className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-white"
                    >
                      {voicePaused ? 'Continuer' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={finishVoiceRecording}
                      className="rounded-full bg-[#15EA3E] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-black"
                    >
                      Terminer
                    </button>
                    <button
                      type="button"
                      onClick={discardVoiceRecording}
                      className="rounded-full border border-red-400/25 bg-red-500/10 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-red-100"
                    >
                      Supprimer
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void sendVoicePreview()}
                      disabled={attaching || sending}
                      className="rounded-full bg-[#15EA3E] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-black disabled:bg-gray-800 disabled:text-gray-500"
                    >
                      Envoyer
                    </button>
                    <button
                      type="button"
                      onClick={() => void restartVoiceRecording()}
                      disabled={attaching || sending}
                      className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-white"
                    >
                      Recommencer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearVoicePreview();
                        setVoiceElapsedSeconds(0);
                      }}
                      disabled={attaching || sending}
                      className="rounded-full border border-red-400/25 bg-red-500/10 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-red-100"
                    >
                      Supprimer
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
          <div className="flex items-end gap-1.5">
            <div className="flex min-h-[46px] flex-1 items-end gap-1 rounded-[1.4rem] border border-white/12 bg-white/[0.06] px-1.5 transition-colors focus-within:border-[#15EA3E]/50">
              <button
                type="button"
                onClick={() => { setShowEmojiPicker((current) => !current); setShowAttachmentMenu(false); }}
                className={cn('flex h-[44px] w-9 shrink-0 items-center justify-center text-lg', showEmojiPicker ? 'text-[#15EA3E]' : 'text-white/60')}
                aria-label="Emojis"
              >
                {showEmojiPicker ? <AfriZiaIcon name="keyboard" size={18} /> : <span aria-hidden>🙂</span>}
              </button>
              <textarea
                ref={composerTextareaRef}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (draftTranslation) {
                    setDraftTranslation('');
                    setTranslationEnabled(false);
                  }
                }}
                onFocus={() => setShowEmojiPicker(false)}
                onKeyDown={handleMessageKeyDown}
                placeholder={editingMessage ? 'Modifier le message...' : 'Message'}
                className="max-h-[168px] min-w-0 flex-1 resize-none border-none bg-transparent py-3 text-[14px] leading-snug text-white outline-none placeholder:text-white/35"
                rows={1}
              />
              <button
                type="button"
                onClick={() => { setShowAttachmentMenu((current) => !current); setShowEmojiPicker(false); }}
                disabled={attaching || sending}
                className={cn('flex h-[44px] w-8 shrink-0 items-center justify-center transition-transform disabled:opacity-45', showAttachmentMenu ? 'rotate-45 text-[#15EA3E]' : 'text-white/60')}
                aria-label="Joindre : galerie, caméra, paiement, document..."
              >
                <AfriZiaIcon name="plus" size={19} />
              </button>
              {!draft.trim() && (
                <button
                  type="button"
                  onClick={() => chatGalleryInputRef.current?.click()}
                  disabled={attaching || sending}
                  className="flex h-[44px] w-8 shrink-0 items-center justify-center text-white/60 disabled:opacity-45"
                  aria-label="Envoyer une photo"
                >
                  <AfriZiaIcon name="camera" size={18} />
                </button>
              )}
            </div>
            {draft.trim() ? (
              <button
                type="submit"
                disabled={sending || attaching}
                className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-[#15EA3E] text-black transition-transform active:scale-95 disabled:bg-gray-800 disabled:text-gray-500"
                aria-label={editingMessage ? 'Enregistrer la modification' : 'Envoyer'}
              >
                <AfriZiaIcon name={editingMessage ? 'check' : 'send'} size={18} className="translate-x-[1px]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleVoiceButtonClick()}
                disabled={attaching || sending || Boolean(voicePreviewUrl)}
                className={cn(
                  'flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-45',
                  recordingVoice
                    ? cn('bg-[#EF4444] text-white shadow-[0_0_20px_rgba(239,68,68,0.45)]', !voicePaused && 'animate-pulse')
                    : 'bg-[#15EA3E] text-black'
                )}
                aria-label={recordingVoice ? 'Terminer le vocal' : 'Enregistrer un message vocal'}
              >
                <AfriZiaIcon name={recordingVoice ? 'check' : 'mic'} size={19} />
              </button>
            )}
          </div>
        </form>

        {chatSheet === 'important' && (
          <ChatActionSheet title="Messages importants" subtitle={activeThread.title} onClose={() => setChatSheet(null)}>
            {activeImportantMessages.length ? (
              <div className="space-y-1.5">
                {activeImportantMessages.map(([messageId, item]) => (
                  <button key={messageId} type="button" onClick={() => { setChatSheet(null); scrollToMessage(messageId); }} className="flex w-full items-start gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-left">
                    <AfriZiaIcon name="star" size={13} className="mt-0.5 shrink-0 fill-current text-[#FFD84D]" />
                    <span className="line-clamp-2 text-[12px] font-semibold text-white/80">{item.text || 'Pièce jointe'}</span>
                  </button>
                ))}
              </div>
            ) : <p className="text-[11px] font-semibold text-white/45">Aucun message important dans cette discussion.</p>}
          </ChatActionSheet>
        )}
        {messageActionTarget && (
          <ChatActionSheet
            title={getMessagePlainText(messageActionTarget).slice(0, 60) || 'Message'}
            subtitle={getSenderName(messageActionTarget)}
            items={messageActions(messageActionTarget)}
            onClose={() => setMessageActionTarget(null)}
          />
        )}
        {forwardMessages.length > 0 && (
          <ChatActionSheet
            title={forwardMessages.length > 1 ? `Transférer ${forwardMessages.length} messages` : 'Transférer le message'}
            subtitle="Choisis une discussion"
            onClose={() => setForwardMessages([])}
            items={threads.filter((thread) => thread.id !== activeThread.id).slice(0, 40).map((thread) => ({
              label: thread.title,
              icon: (thread.type === 'village' ? 'hub' : ['group', 'kyaghanda'].includes(thread.type || '') ? 'contact' : 'chat') as AfriZiaIconName,
              onClick: () => void forwardTo(thread)
            }))}
          >
            {threads.length <= 1 && <p className="text-[11px] font-semibold text-white/50">Aucune autre discussion pour le moment.</p>}
          </ChatActionSheet>
        )}
        {chatSheet === 'call' && (
          <ChatActionSheet
            title={activeThread.title}
            subtitle="Appeler"
            columns={4}
            onClose={() => setChatSheet(null)}
            items={[
              { label: 'Appel audio', icon: 'phone', onClick: () => showComingSoon('Appel audio ZikChat') },
              { label: 'Appel vidéo', icon: 'video', onClick: () => showComingSoon('Appel vidéo ZikChat') },
              { label: 'Planifier', icon: 'clock', onClick: () => showComingSoon('Planifier un appel') },
              { label: 'Message', icon: 'chat', onClick: () => composerTextareaRef.current?.focus() }
            ]}
          />
        )}
        {chatSheet === 'conversationMenu' && (
          <ChatActionSheet
            title={activeThread.title}
            subtitle="Discussion"
            onClose={() => setChatSheet(null)}
            items={[
              { label: 'Rechercher', icon: 'search', onClick: () => setMessageSearchOpen(true) },
              { label: 'Signaler', icon: 'shield', onClick: () => navigate('/profile?panel=support') },
              { label: 'Bloquer', icon: 'lock', onClick: () => showComingSoon('Bloquer un contact') },
              { label: isThreadMuted ? 'Désactiver le mode silencieux' : 'Mode silencieux', icon: 'notifications', onClick: toggleThreadMute },
              { label: 'Thème de discussion', icon: 'gallery', onClick: () => showComingSoon('Thème de discussion') },
              { label: 'Nouveau + (contact, Kyaghanda, village)', icon: 'plus', onClick: () => { setActiveThreadId(''); setChatSheet('plus'); } },
              { label: 'Médias, liens et documents', icon: 'file', onClick: () => setChatSheet('media') },
              { label: 'Sélectionner des messages', icon: 'check', onClick: () => setSelectionMode(true) },
              { label: 'Effacer la discussion', icon: 'close', danger: true, onClick: clearConversationForMe },
              { label: 'Exporter la discussion', icon: 'deposit', onClick: exportConversation },
              { label: 'Ajouter un raccourci', icon: 'home', onClick: () => showComingSoon('Raccourci sur l’écran d’accueil') }
            ]}
          />
        )}
        {chatSheet === 'media' && (() => {
          const mediaMessages = visibleMessages.filter((message) => (message.type === 'image' || message.type === 'video') && message.mediaUrl);
          const fileMessages = visibleMessages.filter((message) => message.type === 'file' || message.type === 'audio');
          const linkMessages = visibleMessages.filter((message) => /https?:\/\//.test(message.text || '') && message.type !== 'location');
          return (
            <ChatActionSheet title="Médias, liens et documents" subtitle={activeThread.title} onClose={() => setChatSheet(null)}>
              <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-white/45">Médias ({mediaMessages.length})</p>
              {mediaMessages.length ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {mediaMessages.map((message) => (
                    <a key={message.id} href={message.mediaUrl} target="_blank" rel="noreferrer" className="relative aspect-square overflow-hidden rounded-xl bg-white/5">
                      {message.type === 'video'
                        ? <video src={message.mediaUrl} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                        : <img decoding="async" src={message.mediaUrl} alt="" className="h-full w-full object-cover" loading="lazy" />}
                      {message.type === 'video' && <span className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"><AfriZiaIcon name="play" size={10} /></span>}
                    </a>
                  ))}
                </div>
              ) : <p className="text-[11px] font-semibold text-white/40">Aucun média.</p>}
              <p className="mb-2 mt-4 text-[10px] font-black uppercase tracking-wider text-white/45">Liens ({linkMessages.length})</p>
              <div className="space-y-1.5">
                {linkMessages.length ? linkMessages.map((message) => {
                  const link = (message.text.match(/https?:\/\/[^\s]+/) || [''])[0];
                  return (
                    <a key={message.id} href={link} target="_blank" rel="noreferrer" className="block truncate rounded-xl bg-white/[0.04] px-3 py-2 text-[11px] font-bold text-[#15EA3E]">{link}</a>
                  );
                }) : <p className="text-[11px] font-semibold text-white/40">Aucun lien.</p>}
              </div>
              <p className="mb-2 mt-4 text-[10px] font-black uppercase tracking-wider text-white/45">Documents & vocaux ({fileMessages.length})</p>
              <div className="space-y-1.5">
                {fileMessages.length ? fileMessages.map((message) => (
                  <a key={message.id} href={message.mediaUrl || undefined} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-[11px] font-bold text-white/80">
                    <AfriZiaIcon name={message.type === 'audio' ? 'mic' : 'file'} size={14} className="text-[#15EA3E]" />
                    <span className="truncate">{message.fileName || (message.type === 'audio' ? 'Message vocal' : 'Document')}</span>
                  </a>
                )) : <p className="text-[11px] font-semibold text-white/40">Aucun document.</p>}
              </div>
            </ChatActionSheet>
          );
        })()}
        {showConversationPanel && (
          <div className="absolute inset-0 z-50 flex items-end bg-black/55 backdrop-blur-sm" onClick={() => setShowConversationPanel(false)}>
            <section onClick={(event) => event.stopPropagation()} className="max-h-[88%] w-full overflow-y-auto rounded-t-[2rem] border-t border-white/10 bg-[#050505] p-5 shadow-[0_-24px_60px_rgba(0,0,0,0.5)]">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar title={activeThread.title} src={activeThread.avatarURL} />
                  <div className="min-w-0">
                    <p className="truncate text-base font-black text-white">{activeThread.title}</p>
                    <p className="mt-1 truncate text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">{activeThread.status || 'ZikChat'}</p>
                  </div>
                </div>
                <button type="button" onClick={() => setShowConversationPanel(false)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-white/55">
                  <AfriZiaIcon name="close" size={14} />
                </button>
              </div>

              <div className="grid gap-2">
                {isActiveVillage && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(activeVillageInviteLink);
                        setShowConversationPanel(false);
                        showActionStatus('Lien du Village copié.', 'success', true);
                      }}
                      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left"
                    >
                      <AfriZiaIcon name="share" size={17} className="text-[#15EA3E]" />
                      <span className="text-xs font-black text-white">Copier le lien du Village</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowConversationPanel(false);
                        setShowAddContactPanel(true);
                      }}
                      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left"
                    >
                      <AfriZiaIcon name="contact" size={17} className="text-[#15EA3E]" />
                      <span className="text-xs font-black text-white">Ajouter un membre</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowConversationPanel(false);
                        navigate(activeThread.productId ? `/market/${activeThread.productId}` : '/market');
                      }}
                      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left"
                    >
                      <AfriZiaIcon name="market" size={17} className="text-[#15EA3E]" />
                      <span className="text-xs font-black text-white">Voir le produit du Village</span>
                    </button>
                  </>
                )}
                {activeParticipantId && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowConversationPanel(false);
                      navigate(`/u/${activeParticipantId}`);
                    }}
                    className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left"
                  >
                    <AfriZiaIcon name="profile" size={17} className="text-[#15EA3E]" />
                    <span className="text-xs font-black text-white">Voir le profil public</span>
                  </button>
                )}
                {[
                  { label: 'Médias, liens et documents', icon: 'file' as AfriZiaIconName, onClick: () => setChatSheet('media') },
                  { label: `Messages importants (${activeImportantMessages.length})`, icon: 'star' as AfriZiaIconName, onClick: () => setChatSheet('important') },
                  { label: isThreadMuted ? 'Réactiver les notifications' : 'Mode silencieux', icon: 'notifications' as AfriZiaIconName, onClick: toggleThreadMute },
                  { label: 'Rechercher dans la discussion', icon: 'search' as AfriZiaIconName, onClick: () => setMessageSearchOpen(true) },
                  { label: 'Exporter la discussion', icon: 'deposit' as AfriZiaIconName, onClick: exportConversation },
                  { label: 'Messages éphémères', icon: 'clock' as AfriZiaIconName, onClick: () => showComingSoon('Messages éphémères') },
                  { label: 'Verrouiller la discussion', icon: 'lock' as AfriZiaIconName, onClick: () => showComingSoon('Verrouillage des discussions') },
                  { label: 'Effacer la discussion', icon: 'close' as AfriZiaIconName, onClick: clearConversationForMe },
                  { label: `Bloquer ${activeThread.title}`, icon: 'lock' as AfriZiaIconName, onClick: () => showComingSoon('Bloquer un contact') },
                  { label: `Signaler ${activeThread.title}`, icon: 'shield' as AfriZiaIconName, onClick: () => navigate('/profile?panel=support') }
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setShowConversationPanel(false);
                      item.onClick();
                    }}
                    className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left"
                  >
                    <AfriZiaIcon name={item.icon} size={17} className="text-[#15EA3E]" />
                    <span className="truncate text-xs font-black text-white">{item.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => showActionStatus(isActiveVillage ? 'Gestion du Village disponible dans le panneau et les actions rapides.' : 'Gestion avancée de la conversation en préparation.', 'success', true)}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left"
                >
                  <AfriZiaIcon name="shield" size={17} className="text-[#15EA3E]" />
                  <span className="text-xs font-black text-white">Gérer la conversation</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowConversationPanel(false);
                    setShowChatSettings(true);
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left"
                >
                  <AfriZiaIcon name="account" size={17} className="text-[#15EA3E]" />
                  <span className="text-xs font-black text-white">Paramètres ZikChat</span>
                </button>
              </div>
            </section>
          </div>
        )}
        {showChatSettings && (
          <ChatSettingsSheet
            onClose={() => setShowChatSettings(false)}
            onOpenScanner={() => void startQrScanner()}
            onNavigate={(path) => navigate(path)}
            onInvite={() => void inviteToZikChat()}
          />
        )}
        {showAddContactPanel && (
          <div className="absolute inset-0 z-50 flex items-end bg-black/55 backdrop-blur-sm">
            <section className="w-full rounded-t-[2rem] border-t border-white/10 bg-[#050505] p-5 shadow-[0_-24px_60px_rgba(0,0,0,0.5)]">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#15EA3E]">Nouveau contact</p>
                  <h2 className="mt-1 text-lg font-black text-white">Ajouter à ZikChat</h2>
                </div>
                <button type="button" onClick={() => setShowAddContactPanel(false)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-white/55">
                  <AfriZiaIcon name="close" size={14} />
                </button>
              </div>
              <label className="flex h-12 items-center gap-3 rounded-2xl border border-white/10 bg-black/35 px-3">
                <AfriZiaIcon name="mail" size={16} className="text-white/35" />
                <input
                  value={manualContactValue}
                  onChange={(event) => setManualContactValue(event.target.value)}
                  placeholder="Email, numéro ou code QR AfriZia"
                  className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white outline-none placeholder:text-white/28"
                />
              </label>
              {manualLookupLoading && (
                <p className="mt-3 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-white/45">
                  Recherche dans AfriZia...
                </p>
              )}
              {manualLookupResult && (
                <div className="mt-3 rounded-[1.35rem] border border-[#15EA3E]/20 bg-[#071007] p-3">
                  <div className="flex items-center gap-3">
                    <Avatar
                      title={manualLookupResult.profile.businessName || manualLookupResult.profile.displayName || 'Utilisateur AfriZia'}
                      src={manualLookupResult.profile.logoURL || manualLookupResult.profile.photoURL}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-black text-white">
                        {manualLookupResult.profile.businessName || manualLookupResult.profile.displayName || 'Utilisateur AfriZia'}
                      </p>
                      <p className="mt-1 truncate text-[10px] font-semibold text-white/45">
                        {manualLookupResult.profile.email || manualLookupResult.profile.phone || 'Profil AfriZia'}
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {contactsStatus && (
                <p className={cn(
                  'mt-3 rounded-2xl border px-3 py-2 text-[10px] font-semibold leading-relaxed',
                  contactsStatus.includes('impossible') || contactsStatus.includes('Aucun') || contactsStatus.includes('peux pas')
                    ? 'border-red-500/20 bg-red-500/10 text-red-100'
                    : 'border-[#15EA3E]/20 bg-[#15EA3E]/10 text-[#15EA3E]'
                )}>
                  {contactsStatus}
                </p>
              )}
              <button
                type="button"
                onClick={() => void requestChatContact(manualContactValue, manualLookupResult)}
                disabled={addingContact || !manualLookupResult || manualLookupResult.id === user?.uid}
                className="mt-4 w-full rounded-2xl bg-[#15EA3E] py-3 text-[10px] font-black uppercase tracking-wider text-black disabled:bg-gray-800 disabled:text-gray-500"
              >
                {addingContact ? 'Envoi...' : 'Envoyer la demande'}
              </button>
            </section>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="africhat-home zikchat-home relative flex h-full min-h-0 flex-col">
      <div className="zikchat-header sticky top-0 z-30 shrink-0 px-4 pb-3 pt-3">
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => setChatSheet('menu')} className="zikchat-square-btn" aria-label="Menu ZikChat">
            <AfriZiaIcon name="menu" size={18} />
          </button>
          <h1 className="zikchat-title min-w-0 flex-1 truncate">Zik<span>Chat</span></h1>
          <button
            type="button"
            onClick={() => {
              setHomeSearchOpen((current) => !current);
              if (homeSearchOpen) setQuery('');
            }}
            className={cn('zikchat-square-btn', homeSearchOpen && 'is-on')}
            aria-label="Rechercher"
          >
            <AfriZiaIcon name="search" size={17} />
          </button>
          <button
            type="button"
            onClick={() => (activeSpace === 'chat' ? setChatSheet('plus') : handlePrimaryChatAction())}
            className="zikchat-square-btn is-green"
            aria-label="Nouveau : contact, Kyaghanda, village"
          >
            <AfriZiaIcon name="plus" size={18} />
          </button>
        </div>
        {homeSearchOpen && (
          <label className="zikchat-search mt-3 flex h-11 items-center gap-2 px-3.5">
            <AfriZiaIcon name="search" size={14} />
            <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une discussion, un contact, un village..." className="min-w-0 flex-1 bg-transparent text-xs font-semibold outline-none" />
            {query && <button type="button" onClick={() => setQuery('')} aria-label="Effacer"><AfriZiaIcon name="close" size={12} /></button>}
          </label>
        )}
        <nav className="zikchat-tabs mt-3 grid grid-cols-5 gap-1 p-1.5" aria-label="Espaces ZikChat">
          {[...chatSpaces.map((space) => ({ ...space, menu: false })), { id: 'menu' as const, label: 'Menus', icon: 'menu' as AfriZiaIconName, menu: true }].map((space) => {
            const active = !space.menu && activeSpace === space.id;
            return (
              <button
                key={space.id}
                type="button"
                onClick={() => (space.menu ? setChatSheet('menu') : setActiveSpace(space.id as ChatSpace))}
                className={cn('zikchat-tab', active && 'is-active')}
                aria-current={active ? 'page' : undefined}
              >
                <AfriZiaIcon name={space.icon} size={17} />
                <span className="max-w-full truncate">{space.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {activeSpace === 'chat' && (
        <div className="zikchat-controls shrink-0 px-4 pb-2 pt-1">
          {pinnedThreads.length > 0 && (
            <section className="mb-3" aria-label="Discussions épinglées">
              <p className="zikchat-section-label mb-2 flex items-center gap-1.5"><ZikPinIcon size={12} /> Épinglés</p>
              <div className="scrollbar-hide -mx-4 flex gap-2.5 overflow-x-auto px-4">
                {pinnedThreads.map((thread, index) => (
                  <PinnedThreadCard
                    key={thread.id}
                    thread={thread}
                    featured={index === 0}
                    onOpen={() => openThread(thread)}
                    onUnpin={() => toggleThreadPin(thread)}
                  />
                ))}
              </div>
            </section>
          )}
          <div className="scrollbar-hide flex items-center gap-2 overflow-x-auto">
            <div className="zikchat-mode flex shrink-0 p-1">
              {[
                { id: 'social' as const, label: 'Social' },
                { id: 'pro' as const, label: 'Pro' }
              ].map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setChatMode(mode.id)}
                  className={cn('zikchat-mode-btn', chatMode === mode.id && 'is-active')}
                >
                  {mode.label}
                  <span className="zikchat-mode-count">{modeThreadCounts[mode.id]}</span>
                </button>
              ))}
            </div>
            {[
              { id: 'unread' as const, label: 'Non lus' },
              { id: 'groups' as const, label: 'Groupes' },
              { id: 'read' as const, label: 'Lus' },
              { id: 'contacts' as const, label: 'Contacts' }
            ].map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => setChatFilter(chatFilter === filter.id ? 'all' : filter.id)}
                className={cn('zikchat-chip', chatFilter === filter.id && 'is-active')}
                aria-pressed={chatFilter === filter.id}
              >
                {filter.label}
              </button>
            ))}
          </div>
          {pinnedThreads.length === 0 && threads.length > 0 && (
            <p className="zikchat-hint mt-2">Astuce : appui long sur une discussion pour l’épingler en haut.</p>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-28 pt-2">
        {error && (
          <div className="mb-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-3 text-xs font-medium text-red-200">
            {error}
          </div>
        )}
        {actionStatus && (
          <div className={actionStatusClassName}>
            {actionStatus}
          </div>
        )}

        {activeSpace === 'chat' && (
          <div className="space-y-3">
            {chatMode === 'pro' && (
              <div className="grid grid-cols-4 gap-2 rounded-[1.35rem] border border-[#15EA3E]/18 bg-[#071007] p-3">
                {[
                  { label: 'Clients', icon: 'profile' as AfriZiaIconName, onClick: () => setChatFilter('contacts') },
                  { label: 'Commandes', icon: 'order' as AfriZiaIconName, onClick: () => navigate('/market/orders') },
                  { label: 'Paiement', icon: 'pay' as AfriZiaIconName, onClick: () => navigate('/wallet') },
                  { label: 'Tableau de bord', icon: 'work' as AfriZiaIconName, onClick: () => navigate('/business') }
                ].map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    onClick={action.onClick}
                    className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-black/24 px-2 py-3 text-white/62"
                  >
                    <AfriZiaIcon name={action.icon} size={17} className="text-[#15EA3E]" />
                    <span className="max-w-full truncate text-[9px] font-black uppercase tracking-[0.08em]">{action.label}</span>
                  </button>
                ))}
              </div>
            )}
            {chatMode === 'pro' && (
              <button
                type="button"
                onClick={() => navigate('/promos')}
                className="flex w-full items-center gap-3 overflow-hidden rounded-[1.35rem] border border-[#F5B731]/30 bg-[linear-gradient(110deg,#2a1d00,#0b1a0e)] p-3 text-left"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F5B731] text-black">
                  <AfriZiaIcon name="flash" size={19} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[9px] font-black uppercase tracking-[0.18em] text-[#F5B731]">Espace publicitaire</span>
                  <span className="block truncate text-xs font-black text-white">Boostez vos produits auprès de vos clients ZikChat</span>
                </span>
                <AfriZiaIcon name="arrow" size={14} className="shrink-0 text-white/40" />
              </button>
            )}
            {incomingRequests.length > 0 && (
              <div className="space-y-2 rounded-[1.35rem] border border-[#15EA3E]/18 bg-[#071007] p-3">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#15EA3E]">Demandes reçues</p>
                {incomingRequests.map((request) => (
                  <div key={request.id} className="rounded-2xl border border-white/10 bg-black/24 p-3">
                    <div className="flex items-center gap-3">
                      <Avatar title={request.fromName} src={request.fromAvatar} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black text-white">{request.fromName}</p>
                        <p className="mt-0.5 truncate text-[10px] font-semibold text-white/42">{request.fromEmail || request.fromPhone || 'Demande ZikChat'}</p>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => void acceptContactRequest(request)} className="rounded-xl bg-[#15EA3E] py-2 text-[10px] font-black uppercase tracking-wider text-black">
                        Accepter
                      </button>
                      <button type="button" onClick={() => void rejectContactRequest(request)} className="rounded-xl border border-white/10 bg-white/[0.05] py-2 text-[10px] font-black uppercase tracking-wider text-white/55">
                        Refuser
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {loading ? (
              <EmptyState icon="chat" title="Chargement" body="Recuperation de tes discussions ZikChat." />
            ) : chatFilter === 'contacts' ? (
              filteredContacts.length > 0 ? (
                <div className="space-y-2">
                  {filteredContacts.map((contact) => (
                    <ContactRow
                      key={contact.id}
                      contact={contact}
                      disabled={String(contact.status || '').toLowerCase().includes('demande')}
                      onOpen={() => openContact(contact)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState icon="profile" title="Aucun contact" body="Tes contacts ZikChat apparaîtront ici." />
              )
            ) : visibleChatThreads.length ? (
              visibleChatThreads.map((thread) => (
                <ThreadRow
                  key={thread.id}
                  thread={thread}
                  active={thread.id === activeThreadId}
                  currentUserId={user?.uid}
                  onOpen={() => openThread(thread)}
                  pinned={Boolean(pinnedThreadIds[thread.id])}
                  onTogglePin={() => toggleThreadPin(thread)}
                />
              ))
            ) : (
              <EmptyState icon="chat" title="Aucune discussion" body="Tes conversations apparaîtront ici dès qu'elles seront créées." />
            )}
            {chatFilter === 'all' && (
              <div className="space-y-2 rounded-[1.35rem] border border-white/10 bg-[#050505] p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black text-white">Groupes Kyaghanda</p>
                  <p className="mt-0.5 text-[10px] font-semibold text-white/42">Tes groupes apparaissent dans Chat.</p>
                </div>
                <button
                  type="button"
                  onClick={() => void createThread('kyaghanda')}
                  disabled={Boolean(creatingThread)}
                  className="rounded-xl bg-[#15EA3E] px-3 py-2 text-[10px] font-black uppercase tracking-[0.12em] text-black disabled:bg-gray-800 disabled:text-gray-500"
                >
                  {creatingThread === 'kyaghanda' ? '...' : 'Créer'}
                </button>
              </div>
              {filteredKialandaThreads.length ? (
                <div className="space-y-2">
                  {filteredKialandaThreads.map((thread) => (
                    <ThreadRow key={thread.id} thread={thread} active={thread.id === activeThreadId} currentUserId={user?.uid} onOpen={() => openThread(thread)} pinned={Boolean(pinnedThreadIds[thread.id])} onTogglePin={() => toggleThreadPin(thread)} />
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-white/10 bg-white/[0.035] p-3 text-[10px] font-semibold leading-relaxed text-white/42">
                  Aucun groupe pour le moment.
                </p>
              )}
              </div>
            )}
          </div>
        )}

        {activeSpace === 'village' && (
          <div className="space-y-3">
            {filteredVillageThreads.length ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-[1.35rem] border border-[#15EA3E]/18 bg-[#071007] p-3">
                  <div>
                    <p className="text-sm font-black text-white">Tes Villages</p>
                    <p className="mt-0.5 text-[10px] font-semibold text-white/45">Communautés, achats groupés et espaces business.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChatSheet('villageNew')}
                    disabled={Boolean(creatingThread)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#15EA3E] text-black disabled:bg-gray-800 disabled:text-gray-500"
                    aria-label="Nouveau village"
                  >
                    <AfriZiaIcon name="plus" size={16} />
                  </button>
                </div>
                {filteredVillageThreads.map((thread) => (
                  <ThreadRow key={thread.id} thread={thread} active={thread.id === activeThreadId} currentUserId={user?.uid} onOpen={() => openThread(thread)} pinned={Boolean(pinnedThreadIds[thread.id])} onTogglePin={() => toggleThreadPin(thread)} />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-[1.6rem] border border-[#15EA3E]/20 bg-[#071007] p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-[1.2rem_0.75rem_1.2rem_0.75rem] bg-[#15EA3E] text-black">
                      <AfriZiaIcon name="hub" size={19} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black text-white">Créer ton premier Village</p>
                      <p className="mt-1 text-xs font-semibold leading-relaxed text-white/52">Un Village peut être privé, lié à un achat groupé ou réservé à une activité business.</p>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {[
                    { label: 'Village ordinaire', status: 'Communauté', body: 'Famille, amis, quartier, église, association : sur invitation.' },
                    { label: "Village d'achat", status: 'Acheteurs groupés', body: 'Créé par les acheteurs pour négocier ensemble.' },
                    { label: 'Village business', status: 'Business restreint', body: 'Entrepreneurs, entreprises, freelances et formateurs.' }
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => void createThread('village', {
                        title: item.label,
                        status: item.status,
                        nextSpace: 'village'
                      })}
                      disabled={Boolean(creatingThread)}
                      className="rounded-[1.35rem] border border-white/10 bg-[#050505] p-4 text-left disabled:opacity-60"
                    >
                      <p className="text-sm font-black text-white">{item.label}</p>
                      <p className="mt-0.5 text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">{item.status}</p>
                      <p className="mt-3 text-xs font-semibold leading-relaxed text-white/52">{item.body}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeSpace === 'story' && (
          <div className="space-y-3">
            <div className="rounded-[1.6rem] border border-white/10 bg-[#050505] p-4">
              <input ref={storyInputRef} type="file" accept="image/*,video/*" onChange={handleStoryFileSelect} className="hidden" />
              <div className="flex items-center gap-3">
                <div className="relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#15EA3E] bg-[#15EA3E]/10 text-[#15EA3E]">
                  <AfriZiaIcon name="video" size={21} />
                  <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#15EA3E] text-black">
                    <AfriZiaIcon name="plus" size={13} />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-white">Mon statut</p>
                  <p className="mt-1 text-xs font-semibold leading-relaxed text-gray-500">Photo ou vidéo visible 24 h par tes contacts.</p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <button type="button" onClick={() => storyInputRef.current?.click()} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#15EA3E] py-2 text-[10px] font-black uppercase text-black">
                  <AfriZiaIcon name="plus" size={12} /> Story
                </button>
                <button type="button" onClick={() => navigate('/create?intent=product&module=market')} className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] py-2 text-[10px] font-black uppercase text-white/75">
                  <AfriZiaIcon name="market" size={12} /> Vitrine
                </button>
                <button type="button" onClick={() => showComingSoon('Confidentialité des stories')} className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] py-2 text-[10px] font-black uppercase text-white/75">
                  <AfriZiaIcon name="lock" size={12} /> Confid.
                </button>
              </div>
              {storyPreview && (
                <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-black">
                  {storyFile?.type.startsWith('video/') ? (
                    <video src={storyPreview} controls playsInline className="h-48 w-full object-cover" />
                  ) : (
                    <img loading="lazy" decoding="async" src={storyPreview} alt="" className="h-48 w-full object-cover" />
                  )}
                </div>
              )}
              <textarea
                value={storyCaption}
                onChange={(event) => setStoryCaption(event.target.value)}
                rows={2}
                placeholder="Ajouter une legende..."
                className="mt-3 w-full resize-none rounded-2xl border border-white/10 bg-black/35 px-3 py-3 text-xs font-semibold text-white outline-none placeholder:text-white/28 focus:border-[#15EA3E]/50"
              />
              {storyStatus && (
                <p className="mt-3 rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 px-3 py-2 text-[10px] font-semibold text-[#15EA3E]">
                  {storyStatus}
                </p>
              )}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => storyInputRef.current?.click()} className="rounded-2xl border border-white/10 bg-white/[0.05] py-3 text-[10px] font-black uppercase tracking-wider text-white/70">
                  Choisir media
                </button>
                <button type="button" onClick={() => void publishStory()} disabled={storyPublishing} className="rounded-2xl bg-[#15EA3E] py-3 text-[10px] font-black uppercase tracking-wider text-black disabled:bg-gray-800 disabled:text-gray-500">
                  {storyPublishing ? '...' : 'Publier'}
                </button>
              </div>
            </div>
            {(() => {
              const search = normalizedQuery;
              const groups = new Map<string, ChatStory[]>();
              visibleStories
                .filter((story) => !search || `${story.authorName} ${story.caption}`.toLowerCase().includes(search))
                .forEach((story) => groups.set(story.authorId, [...(groups.get(story.authorId) || []), story]));
              const mine = groups.get(user?.uid || '') || [];
              const others = Array.from(groups.entries()).filter(([authorId]) => authorId !== user?.uid);
              const myViews = mine.reduce((total, story) => total + Number(story.viewsCount || 0), 0);
              return (
                <>
                  {mine.length > 0 && (
                    <button type="button" onClick={() => openStoryViewer(mine[0])} className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-[#050505] p-3 text-left">
                      <span className="rounded-full border-2 border-[#15EA3E] p-0.5"><Avatar title={mine[0].authorName} src={mine[0].authorAvatar} size="sm" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-black text-white">Mes stories ({mine.length})</span>
                        <span className="block text-[11px] font-semibold text-white/45">{myViews} vue{myViews > 1 ? 's' : ''} · {mine.reduce((total, story) => total + Number(story.kissesCount || 0), 0)} bisous</span>
                      </span>
                      <AfriZiaIcon name="eye" size={16} className="text-[#15EA3E]" />
                    </button>
                  )}
                  <p className="px-1 pt-1 text-[10px] font-black uppercase tracking-[0.18em] text-white/40">Récentes</p>
                  {others.length ? (
                    <div className="space-y-1.5">
                      {others.map(([authorId, authorStories]) => {
                        const latest = authorStories[0];
                        return (
                          <button key={authorId} type="button" onClick={() => openStoryViewer(latest)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-white/[0.04]">
                            <span className="relative shrink-0 rounded-full border-2 border-[#15EA3E] p-0.5">
                              {latest.authorAvatar ? (
                                <img loading="lazy" decoding="async" src={latest.authorAvatar} alt="" className="h-11 w-11 rounded-full object-cover" />
                              ) : (
                                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#15EA3E]/10 text-xs font-black text-[#15EA3E]">{getInitials(latest.authorName)}</span>
                              )}
                              {authorStories.length > 1 && <span className="absolute -bottom-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#15EA3E] px-1 text-[9px] font-black text-black">{authorStories.length}</span>}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-black text-white">{latest.authorName}</span>
                              <span className="block truncate text-[11px] font-semibold text-white/45">{formatChatTime(latest.createdAt)}{latest.caption ? ` · ${latest.caption}` : ''}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <EmptyState icon="video" title="Aucune story" body="Les stories de tes contacts acceptés seront affichées ici." />
                  )}
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#050505] p-3">
                    <span className="min-w-0">
                      <span className="block text-sm font-black text-white">Chaînes</span>
                      <span className="block text-[11px] font-semibold text-white/45">Suis les chaînes des marques, créateurs et villages.</span>
                    </span>
                    <button type="button" onClick={() => showComingSoon('Chaînes ZikChat')} className="shrink-0 rounded-xl bg-[#15EA3E] px-3 py-2 text-[10px] font-black uppercase text-black">Découvrir</button>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {activeSpace === 'call' && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-1">
              {([
                ['calls', 'Appels'],
                ['schedule', 'Planifier'],
                ['favorites', 'Favoris'],
                ['history', 'Historique']
              ] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => setCallTab(id)} className={cn('rounded-xl py-2 text-[10px] font-black uppercase tracking-wide', callTab === id ? 'bg-[#15EA3E] text-black' : 'text-white/50')}>
                  {label}
                </button>
              ))}
            </div>
            {callTab === 'calls' && (
              <>
                <p className="px-1 text-[11px] font-semibold leading-relaxed text-white/45">Appelle un contact en audio ou en vidéo. Les appels seront activés très bientôt.</p>
                {filteredContacts.filter((contact) => !contact.id.startsWith('device_')).length ? (
                  <div className="space-y-1.5">
                    {filteredContacts.filter((contact) => !contact.id.startsWith('device_')).slice(0, 40).map((contact) => (
                      <div key={contact.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#050505] p-2.5">
                        <Avatar title={contact.displayName} src={contact.avatarURL} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-sm font-black text-white">{contact.displayName}</span>
                        <button type="button" onClick={() => showComingSoon('Appel audio ZikChat')} className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#15EA3E]/10 text-[#15EA3E]" aria-label={`Appel audio avec ${contact.displayName}`}>
                          <AfriZiaIcon name="phone" size={15} />
                        </button>
                        <button type="button" onClick={() => showComingSoon('Appel vidéo ZikChat')} className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#15EA3E]/10 text-[#15EA3E]" aria-label={`Appel vidéo avec ${contact.displayName}`}>
                          <AfriZiaIcon name="video" size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState icon="phone" title="Aucun contact" body="Ajoute des contacts pour pouvoir les appeler." />
                )}
              </>
            )}
            {callTab === 'schedule' && (
              <div className="rounded-[1.6rem] border border-[#15EA3E]/20 bg-[#071007] p-4 text-center">
                <AfriZiaIcon name="clock" size={24} className="mx-auto text-[#15EA3E]" />
                <p className="mt-2 text-sm font-black text-white">Planifier un appel</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-white/50">Programme un appel audio ou vidéo avec un contact, un Kyaghanda ou un village.</p>
                <button type="button" onClick={() => showComingSoon('Planifier un appel')} className="mt-3 rounded-xl bg-[#15EA3E] px-4 py-2 text-[10px] font-black uppercase text-black">Planifier</button>
              </div>
            )}
            {callTab === 'favorites' && (
              <EmptyState icon="star" title="Aucun favori" body="Tes contacts favoris pour les appels apparaîtront ici." />
            )}
            {callTab === 'history' && (
              <EmptyState icon="phone" title="Aucun appel" body="L'historique des appels ZikChat apparaîtra ici." />
            )}
          </div>
        )}
      </div>

      {chatSheet === 'villageNew' && (
        <ChatActionSheet
          title="Nouveau village"
          subtitle="Choisis le type"
          onClose={() => setChatSheet(null)}
          items={[
            { label: 'Village ordinaire — communauté sur invitation', icon: 'hub', onClick: () => void createThread('village', { title: 'Village ordinaire', status: 'Communauté', nextSpace: 'village' }) },
            { label: 'Village d’achat — acheter ensemble, payer moins', icon: 'cart', onClick: () => void createThread('village', { title: 'Village d\'achat', status: 'Acheteurs groupés', nextSpace: 'village' }) },
            { label: 'Village business — entrepreneurs et pros', icon: 'work', onClick: () => void createThread('village', { title: 'Village business', status: 'Business restreint', nextSpace: 'village' }) }
          ]}
        />
      )}
      {chatSheet === 'plus' && (
        <ChatActionSheet
          title="Nouveau"
          subtitle="ZikChat"
          onClose={() => setChatSheet(null)}
          items={[
            { label: 'Sélectionner un contact', icon: 'contact', hint: String(filteredContacts.length), onClick: () => { setActiveSpace('chat'); setChatFilter('contacts'); } },
            { label: 'Nouveau contact', icon: 'plus', onClick: () => setShowAddContactPanel(true) },
            { label: 'Créer un Kyaghanda (groupe)', icon: 'contact', onClick: () => void createThread('kyaghanda', { title: 'Nouveau Kyaghanda', status: 'Groupe privé', nextSpace: 'chat' }) },
            { label: 'Créer un village (communauté)', icon: 'hub', onClick: () => setChatSheet('villageNew') },
            { label: 'Publier une Story', icon: 'video', onClick: () => { setActiveSpace('story'); window.setTimeout(() => storyInputRef.current?.click(), 80); } },
            { label: 'Scanner un QR AfriZia', icon: 'scan', onClick: () => void startQrScanner() }
          ]}
        />
      )}
      {chatSheet === 'more' && (
        <ChatActionSheet
          title="Options"
          subtitle="ZikChat"
          onClose={() => setChatSheet(null)}
          items={[
            { label: 'Paramètres de contact', icon: 'contact', onClick: () => { setActiveSpace('chat'); setChatFilter('contacts'); } },
            { label: 'Inviter une personne', icon: 'share', onClick: () => void inviteToZikChat() },
            { label: 'Contacts', icon: 'profile', hint: String(filteredContacts.length), onClick: () => { setActiveSpace('chat'); setChatFilter('contacts'); } },
            { label: 'Actualiser', icon: 'signal', onClick: () => window.location.reload() },
            { label: 'Exporter mes discussions', icon: 'deposit', onClick: exportThreadList },
            { label: 'Aide', icon: 'comment', onClick: () => navigate('/profile?panel=support') }
          ]}
        />
      )}
      {chatSheet === 'menu' && (
        <ChatActionSheet
          title={myDisplayName}
          subtitle="Menu ZikChat"
          onClose={() => setChatSheet(null)}
          items={[
            { label: 'Messages importants', icon: 'star', hint: String(importantEntries.length), onClick: () => setChatSheet('important') },
            { label: 'Appareils connectés', icon: 'app', onClick: () => navigate('/profile?panel=security') },
            { label: 'Paramètres', icon: 'settings', onClick: () => setShowChatSettings(true) },
            { label: chatMode === 'pro' ? 'Passer en mode social' : 'Passer en mode pro', icon: 'work', onClick: () => setChatMode(chatMode === 'pro' ? 'social' : 'pro') },
            { label: 'Changer de compte', icon: 'account', onClick: () => navigate('/profile?panel=multiAccount') },
            { label: 'Plus d’options', icon: 'settings', onClick: () => setChatSheet('more') }
          ]}
        />
      )}
      {chatSheet === 'important' && (
        <ChatActionSheet title="Messages importants" subtitle="Toutes les discussions" onClose={() => setChatSheet(null)}>
          {importantEntries.length ? (
            <div className="space-y-1.5">
              {importantEntries
                .sort(([, first], [, second]) => second.createdAt - first.createdAt)
                .map(([messageId, item]) => (
                  <button
                    key={messageId}
                    type="button"
                    onClick={() => {
                      setChatSheet(null);
                      setActiveSpace('chat');
                      setActiveThreadId(item.threadId);
                      window.setTimeout(() => scrollToMessage(messageId), 700);
                    }}
                    className="flex w-full items-start gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-left"
                  >
                    <AfriZiaIcon name="star" size={13} className="mt-0.5 shrink-0 fill-current text-[#FFD84D]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">{item.threadTitle}</span>
                      <span className="line-clamp-2 text-[12px] font-semibold text-white/80">{item.text || 'Pièce jointe'}</span>
                    </span>
                  </button>
                ))}
            </div>
          ) : <p className="text-[11px] font-semibold text-white/45">Appuie sur un message puis « Marquer important » pour le retrouver ici.</p>}
        </ChatActionSheet>
      )}
      {showAddContactPanel && (
        <div className="absolute inset-0 z-50 flex items-end bg-black/55 backdrop-blur-sm">
          <section className="w-full rounded-t-[2rem] border-t border-white/10 bg-[#050505] p-5 shadow-[0_-24px_60px_rgba(0,0,0,0.5)]">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#15EA3E]">Nouveau contact</p>
                <h2 className="mt-1 text-lg font-black text-white">Ajouter hors contacts</h2>
              </div>
              <button type="button" onClick={() => setShowAddContactPanel(false)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-white/55">
                <AfriZiaIcon name="close" size={14} />
              </button>
            </div>
            <label className="flex h-12 items-center gap-3 rounded-2xl border border-white/10 bg-black/35 px-3">
              <AfriZiaIcon name="mail" size={16} className="text-white/35" />
              <input
                value={manualContactValue}
                onChange={(event) => setManualContactValue(event.target.value)}
                placeholder="Email, numéro ou code QR AfriZia"
                className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white outline-none placeholder:text-white/28"
              />
            </label>
            <p className="mt-2 text-[10px] font-semibold leading-relaxed text-white/42">
              Une demande sera envoyée. La discussion et les stories seront accessibles après acceptation.
            </p>
            {manualLookupLoading && (
              <p className="mt-3 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-white/45">
                Recherche dans AfriZia...
              </p>
            )}
            {!manualLookupLoading && manualContactValue.trim().length >= 3 && !manualLookupResult && (
              <p className="mt-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-[10px] font-semibold leading-relaxed text-red-100">
                Aucun utilisateur trouvé pour cette saisie.
              </p>
            )}
            {manualLookupResult && (
              <div className="mt-3 rounded-[1.35rem] border border-[#15EA3E]/20 bg-[#071007] p-3">
                <div className="flex items-center gap-3">
                  <Avatar
                    title={manualLookupResult.profile.businessName || manualLookupResult.profile.displayName || 'Utilisateur AfriZia'}
                    src={manualLookupResult.profile.logoURL || manualLookupResult.profile.photoURL}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black text-white">
                      {manualLookupResult.profile.businessName || manualLookupResult.profile.displayName || 'Utilisateur AfriZia'}
                    </p>
                    <p className="mt-1 truncate text-[10px] font-semibold text-white/45">
                      {[manualLookupResult.profile.city, manualLookupResult.profile.country].filter(Boolean).join(', ') || manualLookupResult.profile.email || manualLookupResult.profile.phone || 'Profil AfriZia'}
                    </p>
                    {manualLookupResult.id === user?.uid && (
                      <p className="mt-1 text-[9px] font-black uppercase tracking-wider text-[#15EA3E]">C&apos;est ton compte</p>
                    )}
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/u/${manualLookupResult.id}`)}
                    className="rounded-xl border border-white/10 bg-white/[0.05] py-2 text-[10px] font-black uppercase tracking-wider text-white/70"
                  >
                    Voir profil
                  </button>
                  <button
                    type="button"
                    onClick={() => void requestChatContact(manualContactValue, manualLookupResult)}
                    disabled={addingContact || manualLookupResult.id === user?.uid}
                    className="rounded-xl bg-[#15EA3E] py-2 text-[10px] font-black uppercase tracking-wider text-black disabled:bg-gray-800 disabled:text-gray-500"
                  >
                    {addingContact ? 'Envoi...' : 'Demander'}
                  </button>
                </div>
              </div>
            )}
            {contactsStatus && (
              <p className={cn(
                'mt-3 rounded-2xl border px-3 py-2 text-[10px] font-semibold leading-relaxed',
                contactsStatus.includes('impossible') || contactsStatus.includes('Aucun') || contactsStatus.includes('peux pas')
                  ? 'border-red-500/20 bg-red-500/10 text-red-100'
                  : 'border-[#15EA3E]/20 bg-[#15EA3E]/10 text-[#15EA3E]'
              )}>
                {contactsStatus}
              </p>
            )}
            <button
              type="button"
              onClick={() => void requestChatContact(manualContactValue, manualLookupResult)}
              disabled={addingContact || !manualLookupResult || manualLookupResult.id === user?.uid}
              className="mt-4 w-full rounded-2xl bg-[#15EA3E] py-3 text-[10px] font-black uppercase tracking-wider text-black disabled:bg-gray-800 disabled:text-gray-500"
            >
              {addingContact ? 'Envoi...' : 'Envoyer la demande'}
            </button>
          </section>
        </div>
      )}
      {activeStory && (
        <div className="absolute inset-0 z-[70] flex flex-col bg-black">
          <div className="absolute inset-x-4 top-2 z-20 h-1 overflow-hidden rounded-full bg-white/18">
            <div className="h-full rounded-full bg-[#15EA3E] shadow-[0_0_18px_rgba(21,234,62,0.7)]" style={{ width: `${storyProgress}%` }} />
          </div>
          <div className="absolute inset-0">
            {activeStory.resourceType === 'video' ? (
              <video src={activeStory.mediaUrl} controls autoPlay playsInline className="h-full w-full object-contain" />
            ) : (
              <img loading="lazy" decoding="async" src={activeStory.mediaUrl} alt={activeStory.caption || activeStory.authorName} className="h-full w-full object-contain" />
            )}
          </div>
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.82),transparent_28%,transparent_62%,rgba(0,0,0,0.88))]" />
          <KissEffectOverlay effectKey={kissEffectKey} />
          <header className="relative z-10 flex items-center justify-between px-4 pt-5">
            <button
              type="button"
              onClick={closeStoryViewer}
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-black/50 text-white backdrop-blur"
              aria-label="Fermer la story"
            >
              <AfriZiaIcon name="close" size={16} />
            </button>
            <div className="min-w-0 flex flex-1 items-center gap-3 px-3">
              <Avatar title={activeStory.authorName} src={activeStory.authorAvatar} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-white">{activeStory.authorName}</p>
                <p className="mt-0.5 text-[10px] font-semibold text-white/45">{formatChatTime(activeStory.createdAt)}</p>
              </div>
            </div>
            <a
              href={activeStory.mediaUrl}
              download={`africhat-story-${activeStory.id}.${activeStory.resourceType === 'video' ? 'mp4' : 'jpg'}`}
              target="_blank"
              rel="noreferrer"
              className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#15EA3E]/30 bg-[#15EA3E]/15 text-[#15EA3E] backdrop-blur"
              aria-label="Télécharger la story"
            >
              <AfriZiaIcon name="clip" size={16} />
            </a>
            <button
              type="button"
              onClick={() => setStoryMenuOpen(true)}
              className="ml-2 flex h-10 w-9 items-center justify-center rounded-2xl bg-black/50 text-white backdrop-blur"
              aria-label="Options de la story"
            >
              <span className="flex flex-col gap-[3px]"><span className="h-1 w-1 rounded-full bg-current" /><span className="h-1 w-1 rounded-full bg-current" /><span className="h-1 w-1 rounded-full bg-current" /></span>
            </button>
          </header>
          {storyMenuOpen && (
            <ChatActionSheet
              title={activeStory.caption || activeStory.authorName}
              subtitle="Story"
              onClose={() => setStoryMenuOpen(false)}
              items={[
                { label: 'Statistiques', icon: 'eye', hint: `${activeStory.viewsCount || 0} vues · ${activeStory.kissesCount || 0} bisous`, onClick: () => showFlash(`${activeStory.viewsCount || 0} vue(s) et ${activeStory.kissesCount || 0} bisous sur cette story.`, 'info') },
                { label: 'Partager', icon: 'share', onClick: () => void shareLink({ url: activeStory.mediaUrl, title: `Story de ${activeStory.authorName}`, text: activeStory.caption }).catch(() => undefined) },
                { label: 'Télécharger', icon: 'deposit', onClick: () => window.open(activeStory.mediaUrl, '_blank', 'noopener') },
                ...(activeStory.authorId === user?.uid
                  ? [{
                    label: 'Supprimer ma story',
                    icon: 'close' as AfriZiaIconName,
                    danger: true,
                    onClick: () => {
                      if (!window.confirm('Supprimer cette story ?')) return;
                      const story = activeStory;
                      void set(ref(realtimeDb, `chatStories/${story.authorId}/${story.id}`), null)
                        .then(() => {
                          closeStoryViewer();
                          showFlash('Story supprimée.', 'success');
                        })
                        .catch(() => showFlash('Suppression impossible pour le moment.', 'error'));
                    }
                  }]
                  : [
                    { label: 'Mettre en sourdine', icon: 'notifications' as AfriZiaIconName, onClick: () => showComingSoon('Mettre une story en sourdine') },
                    { label: 'Signaler', icon: 'shield' as AfriZiaIconName, onClick: () => navigate('/profile?panel=support') }
                  ])
              ]}
            />
          )}
          <div className="relative z-10 mt-auto px-4 pb-7">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/42 px-3 py-2 text-[10px] font-black text-white/70 backdrop-blur">
                <AfriZiaIcon name="eye" size={14} className="text-[#15EA3E]" />
                <span>{activeStory.viewsCount || 0} vue{Number(activeStory.viewsCount || 0) > 1 ? 's' : ''}</span>
              </div>
              <button
                type="button"
                onClick={() => void sendStoryKiss(activeStory)}
                className="flex items-center gap-2 rounded-2xl border border-[#15EA3E]/35 bg-[#15EA3E]/18 px-3 py-2 text-[10px] font-black text-[#15EA3E] backdrop-blur active:scale-[0.96]"
              >
                <AfriZiaIcon name="kiss" size={16} />
                <span>{activeStory.authorId === user?.uid ? 'Ouvrir bisous' : 'Bisous'} · {activeStory.kissesCount || 0}</span>
              </button>
            </div>
            {activeStory.caption && (
              <p className="rounded-2xl border border-white/10 bg-black/42 px-4 py-3 text-sm font-semibold leading-relaxed text-white backdrop-blur">
                {activeStory.caption}
              </p>
            )}
            <form onSubmit={submitStoryReply} className="mt-3 flex items-center gap-2 rounded-2xl border border-white/10 bg-black/55 p-2 backdrop-blur">
              <input
                value={storyReply}
                onChange={(event) => {
                  setStoryReply(event.target.value);
                  if (storyReplyStatus) setStoryReplyStatus('');
                }}
                disabled={activeStory.authorId === user?.uid || storyReplySending}
                placeholder={activeStory.authorId === user?.uid ? 'Ta story' : 'Répondre à la story...'}
                className="h-10 min-w-0 flex-1 bg-transparent px-2 text-xs font-semibold text-white outline-none placeholder:text-white/35 disabled:text-white/35"
              />
              <button
                type="submit"
                disabled={!storyReply.trim() || activeStory.authorId === user?.uid || storyReplySending}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#15EA3E] text-black disabled:bg-gray-800 disabled:text-gray-500"
                aria-label="Envoyer la réponse"
              >
                <AfriZiaIcon name="send" size={15} />
              </button>
            </form>
            {storyReplyStatus && (
              <p className="mt-2 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-[10px] font-semibold text-red-100">
                {storyReplyStatus}
              </p>
            )}
          </div>
        </div>
      )}
      {showQrScanner && (
        <div className="absolute inset-0 z-50 flex flex-col bg-black">
          <video ref={qrVideoRef} muted playsInline className="absolute inset-0 h-full w-full object-cover opacity-80" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.78),transparent_34%,rgba(0,0,0,0.92))]" />
          <header className="relative z-10 flex items-center justify-between px-4 pt-5">
            <button
              type="button"
              onClick={() => {
                stopQrScanner();
                setShowQrScanner(false);
              }}
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-black/45 text-white backdrop-blur"
            >
              <AfriZiaIcon name="close" size={16} />
            </button>
            <div className="text-center">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#15EA3E]">ZikChat</p>
              <h2 className="text-sm font-black">Scanner utilisateur</h2>
            </div>
            <div className="h-10 w-10" />
          </header>
          <section className="relative z-10 flex flex-1 items-center justify-center px-8">
            <div className="relative h-64 w-64 rounded-[2rem] border-2 border-[#15EA3E] shadow-[0_0_45px_rgba(21,234,62,0.22)]">
              <div className="absolute left-6 right-6 top-1/2 h-0.5 bg-[#15EA3E] shadow-[0_0_18px_rgba(21,234,62,0.9)]" />
              <div className="absolute -left-1 -top-1 h-10 w-10 rounded-tl-[2rem] border-l-4 border-t-4 border-white" />
              <div className="absolute -right-1 -top-1 h-10 w-10 rounded-tr-[2rem] border-r-4 border-t-4 border-white" />
              <div className="absolute -bottom-1 -left-1 h-10 w-10 rounded-bl-[2rem] border-b-4 border-l-4 border-white" />
              <div className="absolute -bottom-1 -right-1 h-10 w-10 rounded-br-[2rem] border-b-4 border-r-4 border-white" />
              <AfriZiaIcon name="scan" size={34} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white/30" />
            </div>
          </section>
          <section className="relative z-10 rounded-t-[2rem] border-t border-white/10 bg-[#050705]/95 p-5 pb-8 backdrop-blur">
            <p className="text-center text-xs font-bold text-white/62">{qrStatus}</p>
            {manualLookupResult && (
              <div className="mt-4 rounded-2xl border border-[#15EA3E]/20 bg-[#071007] p-3">
                <div className="flex items-center gap-3">
                  <Avatar
                    title={manualLookupResult.profile.businessName || manualLookupResult.profile.displayName || 'Utilisateur AfriZia'}
                    src={manualLookupResult.profile.logoURL || manualLookupResult.profile.photoURL}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-black text-white">{manualLookupResult.profile.businessName || manualLookupResult.profile.displayName || 'Utilisateur AfriZia'}</p>
                    <p className="mt-0.5 truncate text-[10px] font-semibold text-white/42">{manualLookupResult.profile.email || manualLookupResult.profile.phone || 'Profil AfriZia'}</p>
                  </div>
                  <button type="button" onClick={() => navigate(`/u/${manualLookupResult.id}`)} className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-[9px] font-black uppercase tracking-wider text-white/70">
                    Profil
                  </button>
                </div>
              </div>
            )}
            <div className="mt-4 flex gap-2">
              <label className="flex h-12 flex-1 items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3">
                <AfriZiaIcon name="keyboard" size={16} className="text-white/35" />
                <input
                  value={manualContactValue}
                  onChange={(event) => setManualContactValue(event.target.value)}
                  placeholder="Coller le code"
                  className="w-full bg-transparent text-xs font-bold text-white outline-none placeholder:text-white/28"
                />
              </label>
              <button onClick={() => void requestChatContact(manualContactValue, manualLookupResult)} disabled={addingContact || !manualLookupResult} className="h-12 rounded-2xl bg-[#15EA3E] px-4 text-xs font-black uppercase tracking-[0.12em] text-black disabled:bg-gray-800 disabled:text-gray-500">
                Demander
              </button>
            </div>
            {contactsStatus && (
              <p className="mt-3 rounded-xl border border-white/10 bg-black/30 p-2 text-[10px] font-semibold leading-relaxed text-white/55">
                {contactsStatus}
              </p>
            )}
          </section>
        </div>
      )}
      {showChatSettings && (
        <ChatSettingsSheet
          onClose={() => setShowChatSettings(false)}
          onOpenScanner={() => void startQrScanner()}
          onNavigate={(path) => navigate(path)}
          onInvite={() => void inviteToZikChat()}
        />
      )}
    </div>
  );
}
