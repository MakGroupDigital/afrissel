import { ChangeEvent, FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  AtSign,
  Bot,
  Check,
  ChevronRight,
  FileText,
  Film,
  Funnel,
  Globe2,
  Hash,
  Images,
  Info,
  LayoutGrid,
  Link2,
  Music2,
  Pencil,
  Play,
  RefreshCw,
  Settings2,
  Share2,
  ShoppingCart,
  Sparkles,
  Tag,
  Timer,
  Trash2,
  Upload,
  X,
  Zap,
  ZapOff
} from 'lucide-react';
import { AfriZiaIcon } from '../components/AfriZiaIcon';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { AfriMarketContent, formatMarketPrice, useAfriMarket } from '../hooks/useAfriMarket';
import { getMediaFileKind, isVideoMediaFile } from '../lib/mediaFile';
import { validateMediaBeforeUpload } from '../lib/publishErrors';
import { deletePublishDraft, listPublishDrafts, PublishDraft, savePublishDraft } from '../lib/publishDrafts';
import { cn } from '../lib/utils';
import { showComingSoon, showFlash } from '../store/useNotificationCenter';
import { runPublishJob } from '../store/usePublishQueue';

type CreationIntent = 'media' | 'text' | 'product' | 'offer';

const textStyleOptions = [
  {
    id: 'emerald',
    label: 'Vert profond',
    className: 'bg-[radial-gradient(circle_at_80%_10%,rgba(21,234,62,0.32),transparent_34%),linear-gradient(135deg,#061107,#102815)] text-white'
  },
  {
    id: 'lime',
    label: 'Citron',
    className: 'bg-[linear-gradient(135deg,#15EA3E,#D7FF4F)] text-black'
  },
  {
    id: 'graphite',
    label: 'Graphite',
    className: 'bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.16),transparent_26%),linear-gradient(135deg,#050505,#1D1F1D)] text-white'
  },
  {
    id: 'sunset',
    label: 'Orange',
    className: 'bg-[linear-gradient(135deg,#FF7A1A,#151006)] text-white'
  },
  {
    id: 'clean',
    label: 'Clair',
    className: 'bg-[linear-gradient(135deg,#F8FFF9,#DDF8E4)] text-[#071007]'
  }
];

const getBusinessAccounts = (profile: ReturnType<typeof useFirebaseAuth>['profile']) => {
  if (!profile) return [];
  return [
    profile.businessAccount,
    ...Object.entries(profile.businessAccounts || {}).map(([accountKey, account]) => (
      account && typeof account === 'object'
        ? { accountKey, ...account }
        : { accountKey }
    ))
  ].filter(Boolean);
};

const normalizeAccessText = (value: unknown) => String(value || '').trim().toLowerCase();

const accountMatchesAny = (account: Record<string, unknown>, values: Set<string>) => {
  const fields = [
    account.accountKey,
    account.categoryId,
    account.categoryLabel,
    account.moduleName,
    account.serviceId,
    account.serviceLabel,
    account.segmentId,
    account.segmentLabel
  ].map(normalizeAccessText);

  return fields.some((field) => (
    values.has(field) ||
    Array.from(values).some((value) => field.includes(value))
  ));
};

const commerceAccessValues = new Set([
  'commerce',
  'e-commerce',
  'market',
  'marché',
  'marche',
  'abc + market',
  'store',
  'boutique',
  'supplier',
  'fournisseur',
  'producer',
  'producteur',
  'retailer',
  'grossiste',
  'wholesaler',
  'seller',
  'vendeur'
]);

const serviceAccessValues = new Set([
  'services',
  'services professionnels',
  'provider',
  'prestataire',
  'freelance',
  'a-freelance',
  'creative',
  'tech_service',
  'local_service',
  'health',
  'santé',
  'sante',
  'education',
  'éducation',
  'school',
  'transport_provider',
  'real_estate_provider',
  'service_provider',
  'health_provider',
  'school_provider'
]);

const hasBusinessAccess = (profile: ReturnType<typeof useFirebaseAuth>['profile']) => {
  if (!profile) return false;
  const accounts = getBusinessAccounts(profile);

  return Boolean(accounts.length || profile.primaryRole === 'seller' || profile.primaryRole === 'provider' || profile.primaryRole === 'business' || profile.primaryRole === 'creator');
};

const hasCommerceAccess = (profile: ReturnType<typeof useFirebaseAuth>['profile']) => {
  if (!profile) return false;
  const roles = (profile.roles || []).map(normalizeAccessText);
  const roleSubtypes = Object.values(profile.roleSubtypes || {}).map(normalizeAccessText);
  if (profile.primaryRole === 'seller' || profile.primaryRole === 'business' || roles.some((role) => ['seller', 'business'].includes(role))) return true;
  if (commerceAccessValues.has(normalizeAccessText(profile.primarySubtype))) return true;
  if (roleSubtypes.some((subtype) => commerceAccessValues.has(subtype))) return true;
  return getBusinessAccounts(profile).some((account) => accountMatchesAny(account as Record<string, unknown>, commerceAccessValues));
};

const hasServiceAccess = (profile: ReturnType<typeof useFirebaseAuth>['profile']) => {
  if (!profile) return false;
  const roles = (profile.roles || []).map(normalizeAccessText);
  const roleSubtypes = Object.values(profile.roleSubtypes || {}).map(normalizeAccessText);
  if (profile.primaryRole === 'provider' || profile.primaryRole === 'business' || roles.some((role) => ['provider', 'business'].includes(role))) return true;
  if (serviceAccessValues.has(normalizeAccessText(profile.primarySubtype))) return true;
  if (roleSubtypes.some((subtype) => serviceAccessValues.has(subtype))) return true;
  return getBusinessAccounts(profile).some((account) => accountMatchesAny(account as Record<string, unknown>, serviceAccessValues));
};

const makeFileName = (prefix: string, extension: string) => (
  `${prefix}-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`
);

type CameraFacing = 'environment' | 'user';
type CaptureModeId = 'long' | 'medium' | 'short' | 'photo';
type GalleryTab = 'all' | 'video' | 'photo' | 'animated';
type GalleryItemKind = 'video' | 'photo' | 'animated';
type GalleryItem = { id: string; file: File; url: string; kind: GalleryItemKind; thumbnail?: string };
type ComposeSheet = null | 'associate' | 'link' | 'drafts';

const captureModes: Array<{ id: CaptureModeId; label: string; seconds: number }> = [
  { id: 'long', label: '10 min', seconds: 600 },
  { id: 'medium', label: '60 s', seconds: 60 },
  { id: 'short', label: '15 s', seconds: 15 },
  { id: 'photo', label: 'PHOTO', seconds: 0 }
];

const galleryTabs: Array<{ id: GalleryTab; label: string; accept: string }> = [
  { id: 'all', label: 'Tous', accept: 'image/*,video/*' },
  { id: 'video', label: 'Vidéos', accept: 'video/*' },
  { id: 'photo', label: 'Photos', accept: 'image/*' },
  { id: 'animated', label: 'Photos animées', accept: 'image/gif,image/webp,image/apng,image/png' }
];

const isAnimatedImage = (file: File) => /image\/(gif|apng)/i.test(file.type) || /\.(gif|apng)$/i.test(file.name);

const createVideoThumbnail = (file: File) => new Promise<string>((resolve) => {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  let finished = false;
  const done = (value: string) => {
    if (finished) return;
    finished = true;
    window.clearTimeout(timer);
    URL.revokeObjectURL(url);
    resolve(value);
  };
  const timer = window.setTimeout(() => done(''), 7000);
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  video.onloadeddata = () => {
    try {
      video.currentTime = Math.min(0.6, (video.duration || 1.2) / 2);
    } catch {
      done('');
    }
  };
  video.onseeked = () => {
    try {
      const width = 360;
      const ratio = width / Math.max(video.videoWidth, 1);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = Math.max(1, Math.round(video.videoHeight * ratio)) || 640;
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
      done(canvas.toDataURL('image/jpeg', 0.72));
    } catch {
      done('');
    }
  };
  video.onerror = () => done('');
});

const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function CameraToolButton({ label, onClick, active = false, children }: { label: string; onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative flex h-10 w-10 items-center justify-center rounded-full text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] transition-transform active:scale-90',
        active && 'bg-[#15EA3E]/22 text-[#15EA3E]'
      )}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}

function ComposeOptionRow({ icon, label, onClick, value }: { icon: ReactNode; label: string; onClick: () => void; value?: string }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-3.5 py-3 text-left active:bg-white/[0.04]">
      <span className="shrink-0 text-[#15EA3E]">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">{label}</span>
      {value && <span className="max-w-[40%] shrink-0 truncate text-[10px] font-bold text-white/45">{value}</span>}
      <ChevronRight size={16} className="shrink-0 text-white/35" />
    </button>
  );
}

export default function CreatePostScreen() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, profile } = useFirebaseAuth();
  const { marketProducts, publishContent } = useAfriMarket();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraCaptureInputRef = useRef<HTMLInputElement | null>(null);
  const presentationVideoInputRef = useRef<HTMLInputElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const recordTimerRef = useRef<number | undefined>(undefined);
  const galleryItemsRef = useRef<GalleryItem[]>([]);
  const [cameraStatus, setCameraStatus] = useState('Préparation caméra...');
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsed, setRecordElapsed] = useState(0);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState('');
  const [videoThumbnail, setVideoThumbnail] = useState('');
  const [coverIndex, setCoverIndex] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [linkedProductId, setLinkedProductId] = useState('');
  const [category, setCategory] = useState('Partage');
  const [price, setPrice] = useState('');
  const [villagePrice, setVillagePrice] = useState('');
  const [buyersNeeded, setBuyersNeeded] = useState('3');
  const [stock, setStock] = useState('');
  const [location, setLocation] = useState('');
  const [offerModule, setOfferModule] = useState('Services');
  const [textStyle, setTextStyle] = useState(textStyleOptions[0].id);
  const [presentationVideo, setPresentationVideo] = useState<File | null>(null);
  const [status, setStatus] = useState('');
  const [captureMode, setCaptureMode] = useState<CaptureModeId>('medium');
  const [timerDelay, setTimerDelay] = useState<0 | 3 | 10>(0);
  const [countdown, setCountdown] = useState(0);
  const [torchOn, setTorchOn] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryTab, setGalleryTab] = useState<GalleryTab>('all');
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [gallerySelection, setGallerySelection] = useState<string[]>([]);
  const [sheet, setSheet] = useState<ComposeSheet>(null);
  const [linkValue, setLinkValue] = useState('');
  const [drafts, setDrafts] = useState<PublishDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState('');
  const rawIntent = searchParams.get('intent') as CreationIntent | null;
  const intent: CreationIntent = rawIntent && ['media', 'text', 'product', 'offer'].includes(rawIntent) ? rawIntent : 'media';
  const requestedModule = searchParams.get('module') || '';
  const canAddBusiness = hasBusinessAccess(profile);
  const canPublishProduct = hasCommerceAccess(profile);
  const canPublishOffer = hasServiceAccess(profile);
  const ownProducts = useMemo(
    () => marketProducts.filter((product) => product.authorId === user?.uid),
    [marketProducts, user?.uid]
  );
  const isTextIntent = intent === 'text';
  const isProductIntent = intent === 'product';
  const isOfferIntent = intent === 'offer';
  const isMarketIntent = isProductIntent || isOfferIntent;
  const canAssociate = !isMarketIntent && canAddBusiness;
  const selectedProduct = ownProducts.find((product) => product.id === linkedProductId);
  const canPublishCurrentIntent = (!isProductIntent || canPublishProduct) && (!isOfferIntent || canPublishOffer);
  const hasVideoSelected = selectedFiles.some((file) => isVideoMediaFile(file));
  const stage: 'capture' | 'compose' = isTextIntent || selectedFiles.length ? 'compose' : 'capture';
  const activeCaptureMode = isMarketIntent ? captureModes[3] : captureModes.find((mode) => mode.id === captureMode) || captureModes[1];
  const studioLabel = isProductIntent
    ? 'AfriZia • AfriStudio • Zando'
    : isOfferIntent
      ? `AfriZia • AfriStudio • ${offerModule || 'Services'}`
      : isTextIntent
        ? 'AfriZia • AfriStudio • Poste texte'
        : 'AfriZia • AfriStudio • ABC Vidéo Commerce';
  const destinationLabel = isProductIntent ? 'Zando' : isOfferIntent ? offerModule || 'Services' : 'ABC';
  const orderedFiles = useMemo(() => {
    if (coverIndex <= 0 || coverIndex >= selectedFiles.length) return selectedFiles;
    return [selectedFiles[coverIndex], ...selectedFiles.filter((_, index) => index !== coverIndex)];
  }, [coverIndex, selectedFiles]);
  const publishBlockReason = !canPublishCurrentIntent
    ? 'Active d’abord le compte business requis.'
    : isTextIntent && !description.trim()
      ? 'Écris ton texte pour publier.'
      : !isTextIntent && !selectedFiles.length
        ? 'Ajoute une vidéo ou des photos.'
        : isMarketIntent && !title.trim()
          ? 'Donne un nom à ton produit ou à ton offre.'
          : '';
  const visibleGalleryItems = galleryTab === 'all' ? galleryItems : galleryItems.filter((item) => item.kind === galleryTab);
  const destinationNotice = isProductIntent
    ? 'Ton produit sera visible dans Zando. Ta vidéo de présentation sera diffusée dans ABC et dans la vitrine Zando associée.'
    : isOfferIntent
      ? `Ton offre sera visible dans ${offerModule || 'Services'} et dans la vitrine Zando.`
      : isTextIntent
        ? 'Ton texte sera diffusé dans ABC et sur ton profil.'
        : hasVideoSelected
          ? 'Votre vidéo sera diffusée dans ABC et dans la vitrine Zando associée.'
          : 'Vos photos seront diffusées dans ABC et dans la vitrine Zando associée.';

  useEffect(() => {
    if (!requestedModule) return;
    if (isProductIntent && requestedModule === 'zandofy') {
      // Les produits WeZandofy se créent dans WeZandofy : pas de doublon depuis le studio ABC.
      navigate('/zandofy/products/new', { replace: true });
      return;
    }
    if (isOfferIntent) {
      setOfferModule(requestedModule);
      setCategory(requestedModule);
    }
    if (isProductIntent && requestedModule === 'market') {
      setCategory('Market');
    }
  }, [isOfferIntent, isProductIntent, navigate, requestedModule]);

  const stopCamera = () => {
    recorderRef.current?.state === 'recording' && recorderRef.current.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraReady(false);
    setTorchOn(false);
  };

  const startCamera = async (facing: CameraFacing = cameraFacing, userInitiated = false) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('Caméra indisponible sur ce navigateur. Utilise la galerie.');
      setCameraReady(false);
      return;
    }

    if (!window.isSecureContext && window.location.hostname !== 'localhost') {
      setCameraStatus('La caméra demande une connexion sécurisée. Ouvre l’app en HTTPS ou sur localhost.');
      setCameraReady(false);
      return;
    }

    setCameraStatus(facing === 'user' ? 'Demande accès caméra selfie...' : 'Demande accès caméra arrière...');
    stopCamera();

    const constraintsList: MediaStreamConstraints[] = [
      { video: { facingMode: { ideal: facing }, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: true },
      { video: { facingMode: { ideal: facing }, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: false },
      { video: { facingMode: facing }, audio: false },
      { video: true, audio: false }
    ];

    let lastError: unknown = null;
    for (const constraints of constraintsList) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await new Promise<void>((resolve) => {
            const video = videoRef.current;
            if (!video) {
              resolve();
              return;
            }
            if (video.readyState >= 2) {
              resolve();
              return;
            }
            video.onloadedmetadata = () => resolve();
            window.setTimeout(resolve, 900);
          });
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraFacing(facing);
        setCameraReady(true);
        setCameraStatus('');
        return;
      } catch (error) {
        lastError = error;
        console.warn('Tentative caméra AfriZia impossible:', error);
      }
    }

    const errorName = lastError instanceof DOMException ? lastError.name : '';
    if (errorName === 'NotAllowedError' || errorName === 'SecurityError') {
      setCameraStatus(
        userInitiated
          ? 'Accès caméra refusé par le navigateur. Autorise la caméra dans les réglages du site puis réessaie.'
          : 'Appuie sur Autoriser caméra pour afficher la demande d’accès du navigateur.'
      );
    } else if (errorName === 'NotFoundError' || errorName === 'OverconstrainedError') {
      setCameraStatus('Aucune caméra compatible détectée. Tu peux importer depuis la galerie.');
    } else {
      setCameraStatus('Caméra indisponible pour le moment. Réessaie ou importe depuis la galerie.');
    }
    setCameraReady(false);
  };

  useEffect(() => {
    if (!isTextIntent) void startCamera(cameraFacing);
    return () => {
      stopCamera();
      window.clearInterval(recordTimerRef.current);
      galleryItemsRef.current.forEach((item) => URL.revokeObjectURL(item.url));
    };
  // Camera bootstrap only runs once; facing changes are explicit user actions.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    galleryItemsRef.current = galleryItems;
  }, [galleryItems]);

  useEffect(() => {
    if (!user?.uid) return;
    void listPublishDrafts(user.uid).then(setDrafts).catch(() => setDrafts([]));
  }, [user?.uid]);

  const setFilesForPublish = (files: File[]) => {
    const mediaFiles = files.filter((file) => getMediaFileKind(file));
    if (!mediaFiles.length) {
      setStatus('Ce format n’est pas accepté. Choisis une photo (JPG, PNG, WebP) ou une vidéo (MP4, MOV, WebM).');
      return false;
    }
    const hasVideo = mediaFiles.some((file) => getMediaFileKind(file) === 'video');
    if (isMarketIntent && hasVideo) {
      setStatus('Un produit ou une offre se présente avec des photos. Ajoute ta vidéo plus bas, en « Vidéo de présentation ».');
      return false;
    }
    const normalizedFiles = hasVideo ? [mediaFiles.find((file) => getMediaFileKind(file) === 'video') as File] : mediaFiles.slice(0, 7);
    const invalid = normalizedFiles.map((file) => validateMediaBeforeUpload(file, getMediaFileKind(file))).find(Boolean);
    if (invalid) {
      setStatus(invalid);
      return false;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFiles(normalizedFiles);
    setCoverIndex(0);
    setPreviewUrl(URL.createObjectURL(normalizedFiles[0]));
    setVideoThumbnail('');
    setStatus(!hasVideo && mediaFiles.length > 7 ? 'Maximum 7 photos par publication : les 7 premières sont gardées.' : '');
    if (hasVideo) {
      void createVideoThumbnail(normalizedFiles[0]).then(setVideoThumbnail);
    }
    stopCamera();
    return true;
  };

  const addGalleryFiles = (files: File[], tab: GalleryTab) => {
    const items: GalleryItem[] = files
      .filter((file) => getMediaFileKind(file))
      .map((file) => {
        const kind = getMediaFileKind(file);
        const itemKind: GalleryItemKind = kind === 'video'
          ? 'video'
          : isAnimatedImage(file) || (tab === 'animated' && /webp|png/i.test(file.type))
            ? 'animated'
            : 'photo';
        return {
          id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          url: URL.createObjectURL(file),
          kind: itemKind
        };
      });
    if (!items.length) {
      showFlash('Aucun média compatible dans cette sélection.', 'error');
      return;
    }
    setGalleryItems((current) => [...items, ...current]);
    setGallerySelection(items.filter((item) => !(isMarketIntent && item.kind === 'video')).slice(0, items[0]?.kind === 'video' ? 1 : 7).map((item) => item.id));
    items.filter((item) => item.kind === 'video').forEach((item) => {
      void createVideoThumbnail(item.file).then((thumbnail) => {
        if (!thumbnail) return;
        setGalleryItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, thumbnail } : entry)));
      });
    });
  };

  const handleGalleryInput = (event: ChangeEvent<HTMLInputElement>) => {
    addGalleryFiles(Array.from(event.target.files ?? []) as File[], galleryTab);
    event.target.value = '';
  };

  const openDevicePicker = (tab: GalleryTab = galleryTab) => {
    const input = galleryInputRef.current;
    if (!input) return;
    input.accept = galleryTabs.find((item) => item.id === tab)?.accept || 'image/*,video/*';
    input.click();
  };

  const toggleGallerySelection = (item: GalleryItem) => {
    if (isMarketIntent && item.kind === 'video') {
      setStatus('Pour un produit, choisis des photos. La vidéo s’ajoute en « Vidéo de présentation ».');
      return;
    }
    setGallerySelection((current) => {
      if (current.includes(item.id)) return current.filter((id) => id !== item.id);
      if (item.kind === 'video') return [item.id];
      const withoutVideos = current.filter((id) => galleryItems.find((entry) => entry.id === id)?.kind !== 'video');
      return [...withoutVideos, item.id].slice(-7);
    });
  };

  const confirmGallerySelection = () => {
    const files = gallerySelection
      .map((id) => galleryItems.find((item) => item.id === id)?.file)
      .filter(Boolean) as File[];
    if (!files.length) {
      showFlash('Sélectionne au moins un média.', 'error');
      return;
    }
    if (setFilesForPublish(files)) setGalleryOpen(false);
  };

  const handleNativeCapture = (event: ChangeEvent<HTMLInputElement>) => {
    setFilesForPublish(Array.from(event.target.files ?? []) as File[]);
    event.target.value = '';
  };

  const capturePhotoNow = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      void startCamera(cameraFacing, true);
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) return;
    if (cameraFacing === 'user') {
      context.translate(canvas.width, 0);
      context.scale(-1, 1);
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      setFilesForPublish([new File([blob], makeFileName('abc-photo', 'jpg'), { type: 'image/jpeg' })]);
    }, 'image/jpeg', 0.92);
  };

  const stopRecording = () => {
    window.clearInterval(recordTimerRef.current);
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  };

  const startRecordingNow = () => {
    const stream = streamRef.current;
    if (!stream) {
      setStatus('Caméra pas encore prête.');
      return;
    }

    if (!('MediaRecorder' in window)) {
      setStatus('Enregistrement vidéo indisponible sur ce navigateur. Importe ta vidéo depuis la galerie.');
      return;
    }

    chunksRef.current = [];
    let recorder: MediaRecorder;
    try {
      const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      setStatus('Enregistrement vidéo indisponible sur cet appareil. Utilise la caméra du téléphone ou la galerie.');
      return;
    }
    recorderRef.current = recorder;
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      const type = recorder.mimeType.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
      const blob = new Blob(chunksRef.current, { type });
      setIsRecording(false);
      window.clearInterval(recordTimerRef.current);
      if (blob.size) setFilesForPublish([new File([blob], makeFileName('abc-video', type === 'video/mp4' ? 'mp4' : 'webm'), { type })]);
    };
    recorder.start(1000);
    setIsRecording(true);
    setRecordElapsed(0);
    const startedAt = Date.now();
    const limit = activeCaptureMode.seconds;
    recordTimerRef.current = window.setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      setRecordElapsed(elapsed);
      if (limit && elapsed >= limit) stopRecording();
    }, 250);
  };

  const runWithTimer = (action: () => void) => {
    if (!timerDelay) {
      action();
      return;
    }
    let remaining: number = timerDelay;
    setCountdown(remaining);
    const timer = window.setInterval(() => {
      remaining -= 1;
      setCountdown(remaining);
      if (remaining <= 0) {
        window.clearInterval(timer);
        action();
      }
    }, 1000);
  };

  const handleShutter = () => {
    if (countdown > 0) return;
    if (!cameraReady) {
      void startCamera(cameraFacing, true);
      return;
    }
    if (activeCaptureMode.id === 'photo') {
      runWithTimer(capturePhotoNow);
      return;
    }
    if (isRecording) {
      stopRecording();
      return;
    }
    runWithTimer(startRecordingNow);
  };

  const switchCamera = () => {
    if (isRecording) return;
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    void startCamera(nextFacing, true);
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    const capabilities = (track?.getCapabilities?.() || {}) as Record<string, unknown>;
    if (!track || !('torch' in capabilities)) {
      showComingSoon('Le flash sur cet appareil');
      return;
    }
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] });
      setTorchOn((current) => !current);
    } catch {
      showComingSoon('Le flash sur cet appareil');
    }
  };

  const cycleTimer = () => {
    const next = timerDelay === 0 ? 3 : timerDelay === 3 ? 10 : 0;
    setTimerDelay(next);
    showFlash(next ? `Minuteur : ${next} secondes avant la prise.` : 'Minuteur désactivé.', 'success');
  };

  const backToCapture = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setSelectedFiles([]);
    setVideoThumbnail('');
    setCoverIndex(0);
    setStatus('');
    if (isTextIntent) {
      navigate(-1);
      return;
    }
    void startCamera(cameraFacing);
  };

  const insertIntoDescription = (token: string) => {
    setDescription((current) => `${current}${current && !current.endsWith(' ') && !current.endsWith('\n') ? ' ' : ''}${token}`);
    window.setTimeout(() => descriptionRef.current?.focus(), 30);
  };

  const cycleCover = () => {
    if (hasVideoSelected) {
      showComingSoon('Le choix d’une image de couverture pour la vidéo');
      return;
    }
    if (selectedFiles.length < 2) {
      showFlash('Ajoute plusieurs photos pour choisir la couverture.', 'info');
      return;
    }
    setCoverIndex((current) => (current + 1) % selectedFiles.length);
  };

  const coverFile = orderedFiles[0];
  const coverPreview = hasVideoSelected
    ? videoThumbnail
    : coverFile
      ? coverFile === selectedFiles[0]
        ? previewUrl
        : URL.createObjectURL(coverFile)
      : '';

  useEffect(() => () => {
    if (coverPreview && coverPreview !== previewUrl && coverPreview.startsWith('blob:')) URL.revokeObjectURL(coverPreview);
  }, [coverPreview, previewUrl]);

  const saveDraft = async () => {
    if (!user?.uid) {
      showFlash('Connecte-toi pour enregistrer un brouillon.', 'error');
      return;
    }
    if (!selectedFiles.length && !description.trim() && !title.trim()) {
      showFlash('Rien à enregistrer pour le moment.', 'info');
      return;
    }
    try {
      const draft = await savePublishDraft({
        id: activeDraftId || undefined,
        ownerId: user.uid,
        intent,
        module: requestedModule,
        title,
        description,
        files: selectedFiles,
        coverIndex,
        linkedProductId,
        textStyle
      });
      setActiveDraftId(draft.id);
      setDrafts(await listPublishDrafts(user.uid));
      showFlash('Brouillon enregistré sur cet appareil.', 'success');
    } catch {
      showFlash('Impossible d’enregistrer le brouillon : stockage de l’appareil plein ?', 'error');
    }
  };

  const restoreDraft = (draft: PublishDraft) => {
    setActiveDraftId(draft.id);
    setTitle(draft.title);
    setDescription(draft.description);
    setLinkedProductId(draft.linkedProductId || '');
    if (draft.textStyle) setTextStyle(draft.textStyle);
    if (draft.files.length) {
      setFilesForPublish(draft.files);
      setCoverIndex(Math.min(draft.coverIndex || 0, draft.files.length - 1));
    }
    setSheet(null);
    showFlash('Brouillon repris.', 'success');
  };

  const removeDraft = async (draft: PublishDraft) => {
    await deletePublishDraft(draft.id);
    if (draft.id === activeDraftId) setActiveDraftId('');
    if (user?.uid) setDrafts(await listPublishDrafts(user.uid));
  };

  const addLink = () => {
    const value = linkValue.trim();
    if (!value) return;
    const normalized = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    setDescription((current) => `${current.trim()}${current.trim() ? '\n' : ''}🔗 ${normalized}`);
    setLinkValue('');
    setSheet(null);
    showFlash('Lien ajouté à la description.', 'success');
  };

  const handlePresentationVideo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (getMediaFileKind(file) !== 'video') {
      showFlash('Choisis un fichier vidéo (MP4, MOV, WebM).', 'error');
      return;
    }
    const invalid = validateMediaBeforeUpload(file, 'video');
    if (invalid) {
      showFlash(invalid, 'error');
      return;
    }
    setPresentationVideo(file);
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (isProductIntent && !canPublishProduct) {
      navigate('/profile?panel=business&request=commerce');
      return;
    }
    if (isOfferIntent && !canPublishOffer) {
      navigate('/profile?panel=business&request=services');
      return;
    }
    if (publishBlockReason) {
      setStatus(publishBlockReason);
      return;
    }
    if (!user) {
      navigate('/login', { state: { next: '/create/hub' } });
      return;
    }

    const files = orderedFiles;
    const displayTitle = title.trim() || description.trim().split('\n')[0]?.slice(0, 60) || (hasVideoSelected ? 'Nouvelle vidéo' : isTextIntent ? 'Nouveau texte' : 'Nouvelles photos');
    const kindLabel = isProductIntent ? 'produit' : isOfferIntent ? 'offre' : isTextIntent ? 'texte' : hasVideoSelected ? 'vidéo' : 'photo';
    const jobPreview = hasVideoSelected ? videoThumbnail : files[0] ? URL.createObjectURL(files[0]) : '';
    const resultRoute = isProductIntent ? '/market' : isOfferIntent ? '/market' : '/feed';
    const draftToClear = activeDraftId;
    const videoForProduct = isProductIntent ? presentationVideo : null;
    const payload = {
      title: title.trim(),
      description,
      category: isProductIntent ? category || 'Market' : isOfferIntent ? category || offerModule : 'Partage',
      files,
      isSellable: isMarketIntent || Boolean(linkedProductId),
      linkedProductId: linkedProductId || undefined,
      target: (isProductIntent ? 'market' : isOfferIntent ? 'offer' : isTextIntent ? 'text' : 'abc') as 'market' | 'offer' | 'text' | 'abc',
      price: price ? Number(price) : undefined,
      villagePrice: villagePrice ? Number(villagePrice) : undefined,
      buyersNeeded: buyersNeeded ? Number(buyersNeeded) : undefined,
      stock: stock ? Number(stock) : undefined,
      location,
      offerModule,
      textStyle: isTextIntent ? textStyle : undefined
    };

    runPublishJob({
      title: displayTitle,
      kindLabel,
      destination: destinationLabel,
      resultRoute,
      previewUrl: jobPreview,
      module: destinationLabel,
      successTitle: isProductIntent ? 'Ton produit est en ligne' : isOfferIntent ? 'Ton offre est en ligne' : 'Ta publication est en ligne',
      successBody: isProductIntent
        ? `« ${displayTitle} » est déjà visible dans Zando${videoForProduct ? ', avec sa vidéo dans ABC' : ''}.`
        : isOfferIntent
          ? `« ${displayTitle} » est déjà visible dans ${offerModule || 'Services'}.`
          : `« ${displayTitle} » est déjà prête et visible dans ABC.`,
      task: async (reporter) => {
        const created = await publishContent({
          ...payload,
          onStage: (stageName) => reporter.stage(stageName),
          onBytesProgress: (fraction) => reporter.uploadProgress(videoForProduct ? fraction * 0.4 : fraction)
        });
        if (videoForProduct && created?.id) {
          await publishContent({
            title: created.title,
            description: description.trim(),
            category: 'Partage',
            files: [videoForProduct],
            isSellable: true,
            linkedProductId: created.id,
            linkedProductSnapshot: created,
            target: 'abc',
            onBytesProgress: (fraction) => reporter.uploadProgress(0.4 + fraction * 0.6),
            onStage: (stageName) => {
              if (stageName === 'review') reporter.stage('review');
            }
          });
        }
        if (draftToClear) await deletePublishDraft(draftToClear).catch(() => undefined);
      }
    });

    // L'utilisateur n'attend pas : il retourne à l'accueil et suit la progression en petit aperçu.
    stopCamera();
    navigate('/ecosystem', { replace: true });
  };

  const renderSheet = () => {
    if (!sheet) return null;
    return (
      <div className="absolute inset-0 z-50 flex items-end bg-black/60 backdrop-blur-sm" onClick={() => setSheet(null)}>
        <section className="max-h-[78%] w-full overflow-y-auto rounded-t-[1.8rem] border-t border-[#15EA3E]/25 bg-[#0B0F0B] p-5 pb-8" onClick={(event) => event.stopPropagation()}>
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
          {sheet === 'associate' && (
            <>
              <h2 className="text-base font-black text-white">Associer à un produit ou une offre</h2>
              <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/50">Ta vidéo affichera un bouton Acheter et apparaîtra dans la vitrine Zando du produit.</p>
              {!canAssociate ? (
                <div className="mt-4 rounded-2xl border border-amber-300/25 bg-amber-300/10 p-3 text-[11px] font-semibold leading-relaxed text-amber-50">
                  Réservé aux comptes business. Active un compte E-commerce pour associer tes produits.
                  <button type="button" onClick={() => navigate('/profile?panel=business&request=commerce')} className="mt-3 block w-full rounded-xl bg-amber-300 py-2.5 text-[10px] font-black uppercase tracking-wider text-black">
                    Activer mon compte business
                  </button>
                </div>
              ) : ownProducts.length ? (
                <div className="mt-4 space-y-2">
                  {linkedProductId && (
                    <button type="button" onClick={() => setLinkedProductId('')} className="w-full rounded-2xl border border-white/10 py-2.5 text-[10px] font-black uppercase tracking-wider text-white/60">
                      Retirer l’association
                    </button>
                  )}
                  {ownProducts.map((product: AfriMarketContent) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => {
                        setLinkedProductId(product.id);
                        setSheet(null);
                      }}
                      className={cn('flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left', linkedProductId === product.id ? 'border-[#15EA3E] bg-[#15EA3E]/10' : 'border-white/10 bg-white/[0.04]')}
                    >
                      <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white/10">
                        {product.coverURL && <img loading="lazy" decoding="async" src={product.coverURL} alt="" className="h-full w-full object-cover" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-black text-white">{product.title}</span>
                        <span className="mt-0.5 block text-[10px] font-bold text-[#15EA3E]">{product.target === 'offer' ? 'Offre' : 'Produit'} · {formatMarketPrice(product.villagePrice || product.price, product.currency)}</span>
                      </span>
                      {linkedProductId === product.id && <Check size={16} className="shrink-0 text-[#15EA3E]" />}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-[11px] font-semibold leading-relaxed text-white/55">
                  Aucun produit pour l’instant. Crée d’abord ton produit dans Zando ou WeZandofy, puis associe-lui tes vidéos.
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => navigate('/create?intent=product&module=market')} className="rounded-xl bg-[#15EA3E] py-2.5 text-[10px] font-black uppercase tracking-wider text-black">Zando</button>
                    <button type="button" onClick={() => navigate('/zandofy/products/new')} className="rounded-xl border border-white/15 py-2.5 text-[10px] font-black uppercase tracking-wider text-white">WeZandofy</button>
                  </div>
                </div>
              )}
            </>
          )}
          {sheet === 'link' && (
            <>
              <h2 className="text-base font-black text-white">Ajouter un lien</h2>
              <p className="mt-1 text-[11px] font-semibold text-white/50">Le lien sera ajouté à la fin de la description.</p>
              <input
                value={linkValue}
                onChange={(event) => setLinkValue(event.target.value)}
                placeholder="https://..."
                inputMode="url"
                className="mt-4 h-12 w-full rounded-2xl border border-white/10 bg-black/40 px-4 text-sm font-semibold text-white outline-none focus:border-[#15EA3E]/60"
              />
              <button type="button" onClick={addLink} disabled={!linkValue.trim()} className="mt-3 h-11 w-full rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-wider text-black disabled:bg-white/10 disabled:text-white/35">
                Ajouter le lien
              </button>
            </>
          )}
          {sheet === 'drafts' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-black text-white">Brouillons</h2>
                <button type="button" onClick={() => void saveDraft()} className="flex items-center gap-1.5 rounded-xl bg-[#15EA3E] px-3 py-2 text-[10px] font-black uppercase tracking-wider text-black">
                  <Archive size={13} />
                  Enregistrer
                </button>
              </div>
              <p className="mt-1 text-[11px] font-semibold text-white/50">Tes brouillons restent sur cet appareil, avec leurs médias.</p>
              {drafts.length ? (
                <div className="mt-4 space-y-2">
                  {drafts.map((draft) => (
                    <div key={draft.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5">
                      <button type="button" onClick={() => restoreDraft(draft)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#15EA3E]">
                          {draft.files.some((file) => isVideoMediaFile(file)) ? <Film size={18} /> : draft.files.length ? <Images size={18} /> : <FileText size={18} />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-black text-white">{draft.title || draft.description.split('\n')[0] || 'Brouillon sans titre'}</span>
                          <span className="mt-0.5 block text-[10px] font-semibold text-white/45">
                            {draft.files.length ? `${draft.files.length} média${draft.files.length > 1 ? 's' : ''} · ` : ''}{new Date(draft.updatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                          </span>
                        </span>
                      </button>
                      <button type="button" onClick={() => void removeDraft(draft)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white/45" aria-label="Supprimer le brouillon">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 rounded-2xl border border-dashed border-white/15 p-4 text-center text-[11px] font-semibold text-white/45">Aucun brouillon enregistré.</p>
              )}
            </>
          )}
        </section>
      </div>
    );
  };

  if (stage === 'compose') {
    return (
      <main className="relative flex h-full flex-col overflow-hidden bg-[#050505] text-white">
        <input ref={presentationVideoInputRef} type="file" accept="video/*" onChange={handlePresentationVideo} className="hidden" />
        <header className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))]">
          <button type="button" onClick={backToCapture} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white" aria-label="Retour">
            <ArrowLeft size={22} />
          </button>
          <p className="min-w-0 flex-1 truncate rounded-full border border-[#15EA3E]/55 bg-black/50 px-3 py-2 text-center text-[11px] font-black text-white shadow-[0_0_18px_rgba(21,234,62,0.18)]">
            {studioLabel}
          </p>
          <span className="w-2 shrink-0" />
        </header>

        <form onSubmit={submit} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 scrollbar-hide">
          <label className="block">
            <span className="sr-only">Titre</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value.replace(/\n/g, ' '))}
              maxLength={90}
              placeholder={isMarketIntent ? 'Nom du produit ou de l’offre' : 'Titre (facultatif, une ligne)'}
              className="h-11 w-full truncate rounded-2xl border border-[#15EA3E]/30 bg-[#111411] px-3.5 text-[13px] font-semibold text-white outline-none placeholder:text-white/38 focus:border-[#15EA3E]/70"
            />
          </label>

          {isTextIntent ? (
            <div className="mt-3">
              <textarea
                ref={descriptionRef}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Écris ton poste..."
                rows={6}
                className={cn(
                  'w-full resize-none rounded-[1.3rem] border border-[#15EA3E]/30 p-4 text-base font-black leading-snug outline-none placeholder:opacity-60',
                  textStyleOptions.find((option) => option.id === textStyle)?.className
                )}
              />
              <p className="mb-2 mt-3 text-[9px] font-black uppercase tracking-[0.18em] text-white/42">Style de publication</p>
              <div className="scrollbar-hide flex gap-2 overflow-x-auto pb-1">
                {textStyleOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setTextStyle(option.id)}
                    className={cn(
                      'h-20 w-20 shrink-0 overflow-hidden rounded-2xl border p-2 text-left active:scale-[0.98]',
                      option.className,
                      textStyle === option.id ? 'border-[#15EA3E] ring-2 ring-[#15EA3E]/28' : 'border-white/10'
                    )}
                  >
                    <span className="block text-[8px] font-black uppercase tracking-wider opacity-70">{option.label}</span>
                    <span className="mt-3 block text-xs font-black leading-tight">Aa</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <textarea
                ref={descriptionRef}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={isMarketIntent ? 'Décris ton produit ou ton offre...' : 'Ajouter une description... (facultatif)'}
                className="min-h-[15.5rem] w-full resize-none rounded-[1.3rem] border border-[#15EA3E]/30 bg-[#161816] p-3.5 text-[13px] font-medium leading-relaxed text-white outline-none placeholder:text-white/40 focus:border-[#15EA3E]/70"
              />
              <div className="flex flex-col gap-2">
                <div className="relative flex min-h-[12.2rem] flex-1 flex-col overflow-hidden rounded-[1.3rem] border border-[#15EA3E]/45 bg-black">
                {coverPreview ? (
                  <img loading="lazy" decoding="async" src={coverPreview} alt="Aperçu" className="absolute inset-0 h-full w-full object-cover" />
                ) : hasVideoSelected && previewUrl ? (
                  <video src={previewUrl} muted playsInline className="absolute inset-0 h-full w-full object-cover" />
                ) : null}
                <span className="relative m-2 w-fit rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-black text-white">Aperçu</span>
                {hasVideoSelected && (
                  <span className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white">
                    <Play size={18} className="translate-x-[1px]" />
                  </span>
                )}
                {selectedFiles.length > 1 && (
                  <span className="absolute right-2 top-2 rounded-full bg-black/70 px-2 py-1 text-[9px] font-black text-white">{coverIndex + 1}/{selectedFiles.length}</span>
                )}
                <button type="button" onClick={cycleCover} className="relative mt-auto flex items-center gap-1.5 bg-black/72 px-2.5 py-2.5 text-left text-[11px] font-bold leading-tight text-white backdrop-blur">
                  <Pencil size={13} className="shrink-0 text-[#15EA3E]" />
                  Modifier la couverture
                </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" onClick={() => insertIntoDescription('#')} className="flex h-9 items-center justify-center gap-1 rounded-xl border border-[#15EA3E]/45 bg-[#111411] text-[11.5px] font-black text-white">
                    <Hash size={14} className="text-[#15EA3E]" />
                    Hashtags
                  </button>
                  <button type="button" onClick={() => insertIntoDescription('@')} className="flex h-9 items-center justify-center gap-1 rounded-xl border border-[#15EA3E]/45 bg-[#111411] text-[11.5px] font-black text-white">
                    <AtSign size={14} className="text-[#15EA3E]" />
                    Mention
                  </button>
                </div>
              </div>
            </div>
          )}

          {isTextIntent && (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => insertIntoDescription('#')} className="flex h-10 items-center gap-1.5 rounded-full border border-[#15EA3E]/40 bg-[#111411] px-4 text-[13px] font-black text-white">
                <Hash size={15} className="text-[#15EA3E]" />
                Hashtags
              </button>
              <button type="button" onClick={() => insertIntoDescription('@')} className="flex h-10 items-center gap-1.5 rounded-full border border-[#15EA3E]/40 bg-[#111411] px-4 text-[13px] font-black text-white">
                <AtSign size={15} className="text-[#15EA3E]" />
                Mention
              </button>
            </div>
          )}

          {!isMarketIntent && !isTextIntent && (
            <button
              type="button"
              onClick={() => setSheet('associate')}
              className="mt-4 flex h-14 w-full items-center gap-3 rounded-[1.2rem] bg-[linear-gradient(90deg,#FF6A00,#FFB000,#FFD400)] px-4 text-left text-black shadow-[0_10px_30px_rgba(255,140,0,0.3)] active:scale-[0.99]"
            >
              <ShoppingCart size={20} className="shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-black">{selectedProduct ? selectedProduct.title : 'Associer à un produit ou une offre'}</span>
                {selectedProduct && <span className="block truncate text-[10px] font-bold opacity-75">Associé · {formatMarketPrice(selectedProduct.villagePrice || selectedProduct.price, selectedProduct.currency)}</span>}
              </span>
              <ChevronRight size={20} className="shrink-0" />
            </button>
          )}

          {isMarketIntent && (
            <div className="mt-4 rounded-[1.3rem] border border-[#15EA3E]/30 bg-[#111411] p-3">
              <p className="mb-2 text-[10px] font-black uppercase tracking-[0.16em] text-[#15EA3E]">{isProductIntent ? 'Détails du produit' : 'Détails de l’offre'}</p>
              <div className="grid grid-cols-2 gap-2">
                <input value={category} onChange={(event) => setCategory(event.target.value)} placeholder={isOfferIntent ? 'Catégorie service' : 'Catégorie'} className="h-10 rounded-xl border border-white/10 bg-black/40 px-3 text-xs font-semibold outline-none focus:border-[#15EA3E]/45" />
                <select value={offerModule} onChange={(event) => setOfferModule(event.target.value)} className="h-10 rounded-xl border border-white/10 bg-black/50 px-3 text-xs font-semibold outline-none focus:border-[#15EA3E]/45">
                  <option value="Services">Services</option>
                  <option value="Restauration">Restauration</option>
                  <option value="Event">Event</option>
                  <option value="Immobilier">Immobilier</option>
                  <option value="Safari">Safari</option>
                  <option value="A-Freelance">A-Freelance</option>
                  <option value="AfriSchool">AfriSchool</option>
                  <option value="AfriMed">AfriMed</option>
                </select>
                <input value={price} onChange={(event) => setPrice(event.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" placeholder="Prix normal" className="h-10 rounded-xl border border-white/10 bg-black/40 px-3 text-xs font-semibold outline-none focus:border-[#15EA3E]/45" />
                <input value={villagePrice} onChange={(event) => setVillagePrice(event.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" placeholder="Prix du village" className="h-10 rounded-xl border border-white/10 bg-black/40 px-3 text-xs font-semibold outline-none focus:border-[#15EA3E]/45" />
                <input value={stock} onChange={(event) => setStock(event.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder={isOfferIntent ? 'Places / capacité' : 'Stock'} className="h-10 rounded-xl border border-white/10 bg-black/40 px-3 text-xs font-semibold outline-none focus:border-[#15EA3E]/45" />
                <input value={buyersNeeded} onChange={(event) => setBuyersNeeded(event.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" placeholder="Acheteurs du village" className="h-10 rounded-xl border border-white/10 bg-black/40 px-3 text-xs font-semibold outline-none focus:border-[#15EA3E]/45" />
                <input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Ville, pays ou zone" className="col-span-2 h-10 rounded-xl border border-white/10 bg-black/40 px-3 text-xs font-semibold outline-none focus:border-[#15EA3E]/45" />
              </div>
              {isProductIntent && (
                <button
                  type="button"
                  onClick={() => (presentationVideo ? setPresentationVideo(null) : presentationVideoInputRef.current?.click())}
                  className="mt-2 flex h-11 w-full items-center gap-2 rounded-xl border border-dashed border-[#15EA3E]/40 bg-black/30 px-3 text-left text-[11px] font-bold text-white"
                >
                  <Film size={16} className="shrink-0 text-[#15EA3E]" />
                  <span className="min-w-0 flex-1 truncate">{presentationVideo ? `Vidéo de présentation ajoutée (${Math.round(presentationVideo.size / (1024 * 1024))} Mo)` : 'Ajouter une vidéo de présentation (facultatif)'}</span>
                  {presentationVideo ? <X size={15} className="shrink-0 text-white/55" /> : <Upload size={15} className="shrink-0 text-[#15EA3E]" />}
                </button>
              )}
            </div>
          )}

          <div className="mt-4 overflow-hidden rounded-[1.3rem] border border-[#15EA3E]/30 bg-[#111411] divide-y divide-white/[0.07]">
            <ComposeOptionRow icon={<FileText size={19} />} label="Divulgation de contenu et publicités" onClick={() => showComingSoon()} />
            <ComposeOptionRow icon={<Link2 size={19} />} label="Ajouter un lien" onClick={() => setSheet('link')} />
            <ComposeOptionRow icon={<Globe2 size={19} />} label="Tout le monde peut voir cette publication" onClick={() => showComingSoon()} />
            <ComposeOptionRow icon={<Settings2 size={19} />} label="Plus d'options" onClick={() => showComingSoon()} />
            <ComposeOptionRow icon={<Share2 size={19} />} label="Partager sur" onClick={() => showComingSoon()} />
          </div>

          <p className="mt-4 flex items-start gap-2 px-1 text-[12px] font-medium leading-snug text-white/58">
            <Info size={16} className="mt-0.5 shrink-0 text-[#15EA3E]" />
            {destinationNotice}
          </p>

          {!canPublishCurrentIntent && (
            <button type="button" onClick={() => navigate(isProductIntent ? '/profile?panel=business&request=commerce' : '/profile?panel=business&request=services')} className="mt-3 w-full rounded-2xl bg-amber-300 py-3 text-[10px] font-black uppercase tracking-wider text-black">
              Demander l’accès business
            </button>
          )}

          {status && <p className="mt-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-[11px] font-semibold leading-relaxed text-red-100">{status}</p>}
        </form>

        <footer className="shrink-0 border-t border-white/[0.06] bg-[#050505] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <div className="grid grid-cols-[0.85fr_1.35fr] gap-3">
            <button type="button" onClick={() => setSheet('drafts')} className="flex h-14 items-center justify-center gap-2 rounded-2xl border border-white/12 bg-[#1B1D1B] text-[15px] font-black text-white">
              <Archive size={18} className="text-[#15EA3E]" />
              Brouillons
            </button>
            <button
              type="button"
              onClick={() => submit()}
              aria-disabled={Boolean(publishBlockReason)}
              className={cn(
                'flex h-14 items-center justify-center gap-2 rounded-2xl text-[17px] font-black transition-transform active:scale-[0.98]',
                publishBlockReason
                  ? 'border border-white/12 bg-[#2A2D2A] text-white/55'
                  : 'bg-[#00F05A] text-black shadow-[0_0_0_2px_rgba(0,0,0,0.85),0_0_26px_rgba(21,234,62,0.55)]'
              )}
            >
              <Upload size={20} />
              Publier
            </button>
          </div>
          {publishBlockReason && <p className="mt-2 text-center text-[10px] font-bold text-white/45">{publishBlockReason}</p>}
        </footer>
        {renderSheet()}
      </main>
    );
  }

  return (
    <main className="relative h-full overflow-hidden bg-black text-white">
      <video ref={videoRef} muted playsInline autoPlay className={cn('absolute inset-0 h-full w-full object-cover', cameraFacing === 'user' && '-scale-x-100')} />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.55),transparent_22%,transparent_60%,rgba(0,0,0,0.86))]" />

      <input ref={galleryInputRef} type="file" accept="image/*,video/*" multiple onChange={handleGalleryInput} className="hidden" />
      <input ref={cameraCaptureInputRef} type="file" accept={isMarketIntent ? 'image/*' : 'image/*,video/*'} capture={cameraFacing} onChange={handleNativeCapture} className="hidden" />

      <header className="absolute inset-x-0 top-0 z-20 px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-start justify-between">
          <button type="button" onClick={() => navigate(-1)} className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#15EA3E] bg-black/45 text-[#15EA3E] backdrop-blur-md" aria-label="Fermer">
            <X size={22} />
          </button>
          {isRecording && (
            <span className="mt-2 flex items-center gap-2 rounded-full bg-red-500 px-3 py-1.5 text-xs font-black text-white">
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
              {formatClock(recordElapsed)}{activeCaptureMode.seconds ? ` / ${formatClock(activeCaptureMode.seconds)}` : ''}
            </span>
          )}
        </div>
        <div className="mt-2 flex flex-col items-center gap-2">
          <p className="max-w-full truncate rounded-full border border-[#15EA3E]/55 bg-black/55 px-4 py-2 text-[12px] font-black text-white shadow-[0_0_20px_rgba(21,234,62,0.2)] backdrop-blur-md">
            {studioLabel}
          </p>
          {!isMarketIntent && (
            <button type="button" onClick={() => showComingSoon('Ajouter un son')} className="flex items-center gap-2 rounded-full border border-[#15EA3E]/50 bg-black/55 px-5 py-2.5 text-[14px] font-black text-white backdrop-blur-md">
              <Music2 size={18} className="text-[#15EA3E]" />
              Ajouter un son
            </button>
          )}
          <span className="rounded-full bg-[#15EA3E] px-4 py-1.5 text-[12px] font-black text-black">
            {isProductIntent ? 'Zando • Photos produit' : isOfferIntent ? `${offerModule} • Photos de l’offre` : 'ABC • Vidéo Commerce'}
          </span>
        </div>
      </header>

      <aside className="absolute right-3 top-[34%] z-20 flex -translate-y-1/2 flex-col items-center gap-2.5">
        <CameraToolButton label="Changer de caméra" onClick={switchCamera}><RefreshCw size={22} /></CameraToolButton>
        <CameraToolButton label={torchOn ? 'Éteindre le flash' : 'Allumer le flash'} onClick={() => void toggleTorch()} active={torchOn}><Zap size={22} /></CameraToolButton>
        <CameraToolButton label="Flash automatique" onClick={() => showComingSoon('Le flash automatique')}><ZapOff size={22} /></CameraToolButton>
        <CameraToolButton label="Minuteur" onClick={cycleTimer} active={timerDelay > 0}>
          <Timer size={22} />
          {timerDelay > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-[#15EA3E] px-1 text-[8px] font-black text-black">{timerDelay}s</span>}
        </CameraToolButton>
        <CameraToolButton label="Disposition" onClick={() => showComingSoon('La disposition multi-écran')}><LayoutGrid size={22} /></CameraToolButton>
        <CameraToolButton label="Effets" onClick={() => showComingSoon('Les effets')}><Sparkles size={22} /></CameraToolButton>
        <CameraToolButton label="IA" onClick={() => showComingSoon('L’assistant IA de création')}><Bot size={22} /></CameraToolButton>
        {!isMarketIntent && (
          <CameraToolButton label="Associer un produit" onClick={() => setSheet('associate')} active={Boolean(linkedProductId)}><Tag size={22} /></CameraToolButton>
        )}
      </aside>

      {countdown > 0 && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <span className="text-8xl font-black text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.8)]">{countdown}</span>
        </div>
      )}

      {cameraStatus && (
        <div className="absolute inset-x-6 top-[42%] z-20 rounded-2xl border border-white/10 bg-black/65 p-3 text-center text-xs font-semibold text-white/75 backdrop-blur-md">
          {cameraStatus}
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => void startCamera(cameraFacing, true)} className="rounded-full bg-[#15EA3E] px-3 py-1.5 text-[9px] font-black uppercase tracking-wider text-black">
              Autoriser caméra
            </button>
            <button type="button" onClick={() => setGalleryOpen(true)} className="rounded-full border border-white/10 bg-white/[0.08] px-3 py-1.5 text-[9px] font-black uppercase tracking-wider text-white/80">
              Galerie
            </button>
            <button type="button" onClick={() => cameraCaptureInputRef.current?.click()} className="rounded-full border border-white/10 bg-white/[0.08] px-3 py-1.5 text-[9px] font-black uppercase tracking-wider text-white/80">
              Caméra du téléphone
            </button>
          </div>
        </div>
      )}

      {status && (
        <p className="absolute inset-x-5 bottom-[15.5rem] z-20 rounded-xl border border-red-500/25 bg-black/75 px-3 py-2 text-center text-[11px] font-semibold text-red-100 backdrop-blur">{status}</p>
      )}

      <section className="absolute inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {!isMarketIntent && (
          <div className="mb-5 flex justify-center gap-2">
            {captureModes.map((mode) => (
              <button
                key={mode.id}
                type="button"
                disabled={isRecording}
                onClick={() => setCaptureMode(mode.id)}
                className={cn(
                  'rounded-full px-4 py-2 text-[13px] font-black transition-colors disabled:opacity-60',
                  captureMode === mode.id ? 'bg-white text-black' : 'bg-white/14 text-white/70 backdrop-blur'
                )}
              >
                {mode.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between px-3">
          <button type="button" onClick={() => showComingSoon('Les filtres')} className="flex w-16 flex-col items-center gap-1.5">
            <span className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#15EA3E] bg-black/45 text-[#15EA3E]">
              <Funnel size={22} />
            </span>
            <span className="text-[11px] font-black tracking-wider text-[#15EA3E]">FILTRE</span>
          </button>
          <button
            type="button"
            onClick={handleShutter}
            className="relative flex h-[5.4rem] w-[5.4rem] items-center justify-center rounded-full border-[5px] border-white bg-black/30 shadow-[0_0_28px_rgba(0,0,0,0.55)]"
            aria-label={activeCaptureMode.id === 'photo' ? 'Prendre une photo' : isRecording ? 'Arrêter l’enregistrement' : 'Enregistrer une vidéo'}
          >
            {isRecording && activeCaptureMode.seconds > 0 && (
              <svg className="absolute inset-[-7px] -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="47" fill="none" stroke="#FF3B30" strokeWidth="4" strokeDasharray={`${Math.min(1, recordElapsed / activeCaptureMode.seconds) * 295} 295`} strokeLinecap="round" />
              </svg>
            )}
            <span className={cn(
              'transition-all duration-200',
              activeCaptureMode.id === 'photo' ? 'h-[4.1rem] w-[4.1rem] rounded-full bg-white' : isRecording ? 'h-8 w-8 rounded-lg bg-[#FF3B30]' : 'h-[4.1rem] w-[4.1rem] rounded-full bg-[#FF3B30]'
            )} />
          </button>
          <button type="button" onClick={() => setGalleryOpen(true)} className="flex w-16 flex-col items-center gap-1.5">
            <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#15EA3E] bg-black/45">
              {galleryItems[0] ? (
                <img loading="lazy" decoding="async" src={galleryItems[0].kind === 'video' ? galleryItems[0].thumbnail || '' : galleryItems[0].url} alt="" className="h-full w-full object-cover" />
              ) : (
                <Images size={22} className="text-white" />
              )}
            </span>
            <span className="text-[11px] font-black text-white">Galerie</span>
          </button>
        </div>
        <nav className="mt-4 flex items-center justify-center gap-8">
          <button type="button" onClick={() => showComingSoon('Le direct (LIVE)')} className="text-[15px] font-black tracking-[0.12em] text-white/45">LIVE</button>
          <span className="border-b-[3px] border-[#15EA3E] pb-1 text-[15px] font-black tracking-[0.08em] text-white">CAMÉRA</span>
          <button type="button" onClick={() => navigate('/create/hub')} className="text-[15px] font-black tracking-[0.12em] text-white/45">CRÉER</button>
        </nav>
      </section>

      {galleryOpen && (
        <div className="absolute inset-0 z-40 flex flex-col bg-[#050505]">
          <header className="flex items-center gap-3 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
            <button type="button" onClick={() => setGalleryOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-full text-white" aria-label="Fermer la galerie">
              <X size={22} />
            </button>
            <h2 className="flex-1 text-base font-black">Galerie</h2>
            <button type="button" onClick={() => openDevicePicker()} className="flex items-center gap-1.5 rounded-full border border-[#15EA3E]/45 px-3 py-2 text-[11px] font-black text-[#15EA3E]">
              <Upload size={14} />
              Importer
            </button>
          </header>
          <div className="scrollbar-hide flex gap-2 overflow-x-auto px-4 pb-3">
            {galleryTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGalleryTab(tab.id)}
                className={cn('shrink-0 rounded-full px-4 py-2 text-[12px] font-black', galleryTab === tab.id ? 'bg-[#15EA3E] text-black' : 'bg-white/[0.08] text-white/65')}
              >
                {tab.label}
                <span className="ml-1.5 opacity-60">{tab.id === 'all' ? galleryItems.length : galleryItems.filter((item) => item.kind === tab.id).length}</span>
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-28">
            {visibleGalleryItems.length ? (
              <div className="grid grid-cols-3 gap-1">
                {visibleGalleryItems.map((item) => {
                  const selectedIndex = gallerySelection.indexOf(item.id);
                  return (
                    <button key={item.id} type="button" onClick={() => toggleGallerySelection(item)} className="relative aspect-[3/4] overflow-hidden bg-white/[0.06]">
                      {item.kind === 'video' ? (
                        item.thumbnail ? <img loading="lazy" decoding="async" src={item.thumbnail} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-white/40"><Film size={22} /></span>
                      ) : (
                        <img loading="lazy" decoding="async" src={item.url} alt="" className="h-full w-full object-cover" />
                      )}
                      <span className="absolute bottom-1 left-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[8px] font-black uppercase text-white">
                        {item.kind === 'video' ? 'Vidéo' : item.kind === 'animated' ? 'Animée' : 'Photo'}
                      </span>
                      <span className={cn(
                        'absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 text-[10px] font-black',
                        selectedIndex >= 0 ? 'border-[#15EA3E] bg-[#15EA3E] text-black' : 'border-white/80 bg-black/25 text-transparent'
                      )}>
                        {selectedIndex >= 0 ? selectedIndex + 1 : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mx-3 mt-6 rounded-[1.4rem] border border-dashed border-white/15 p-6 text-center">
                <Images size={28} className="mx-auto text-[#15EA3E]" />
                <p className="mt-3 text-sm font-black text-white">{galleryTabs.find((tab) => tab.id === galleryTab)?.label}</p>
                <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/50">Importe tes médias depuis le téléphone : ils sont classés automatiquement en vidéos, photos et photos animées.</p>
                <button type="button" onClick={() => openDevicePicker(galleryTab)} className="mt-4 rounded-full bg-[#15EA3E] px-5 py-2.5 text-[11px] font-black uppercase tracking-wider text-black">
                  Ouvrir la galerie du téléphone
                </button>
              </div>
            )}
          </div>
          <footer className="absolute inset-x-0 bottom-0 border-t border-white/[0.06] bg-[#050505]/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
            <button
              type="button"
              onClick={confirmGallerySelection}
              disabled={!gallerySelection.length}
              className="h-12 w-full rounded-2xl bg-[#00F05A] text-sm font-black text-black shadow-[0_0_22px_rgba(21,234,62,0.4)] disabled:bg-white/10 disabled:text-white/40 disabled:shadow-none"
            >
              {gallerySelection.length ? `Suivant (${gallerySelection.length})` : 'Sélectionne un média'}
            </button>
          </footer>
        </div>
      )}
      {renderSheet()}
    </main>
  );
}
