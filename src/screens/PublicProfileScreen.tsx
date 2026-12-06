import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { off, onValue, push, ref, set } from 'firebase/database';
import {
  BadgeCheck,
  Ban,
  ChevronDown,
  Coins,
  Copy,
  Download,
  EllipsisVertical,
  Eye,
  Facebook,
  Flag,
  IdCard,
  Instagram,
  Linkedin,
  MapPin,
  MessageCircle,
  Play,
  QrCode,
  Search,
  Send,
  Share2,
  Tag,
  Twitter,
  Users,
  X,
  Youtube
} from 'lucide-react';
import { AfriZiaIcon } from '../components/AfriZiaIcon';
import AppFramePortal from '../components/AppFramePortal';
import { AfriZiaLoadingState } from '../components/AfriZiaLottie';
import { AfriZiaUserProfile } from '../hooks/useFirebaseAuth';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { AfriMarketContent, formatMarketPrice, useAfriMarket } from '../hooks/useAfriMarket';
import { realtimeDb } from '../lib/firebase';
import { AFRIZIA_ICON_TRANSPARENT, WEZANDOFY_LOGO, ZANDO_ICON } from '../lib/branding';
import { copyShareLink, shareLink, toAbsoluteShareURL } from '../lib/shareLink';
import { formatCompactCount, getAfriZiaNumber, getFilledSocialLinks, SocialNetworkId } from '../lib/profileIdentity';
import { cn } from '../lib/utils';
import { showComingSoon, showFlash } from '../store/useNotificationCenter';

type ProfileReview = {
  id?: string;
  authorId: string;
  authorName: string;
  rating: number;
  text: string;
  createdAt: number;
};

type FollowerRecord = { uid?: string; displayName?: string };
type ContentTab = 'all' | 'ziktok' | 'products' | 'kyaghanda';
type ProductFilter = 'all' | 'village' | 'promo';
type InfoPanel = 'perso' | 'contact' | 'career' | 'missions';
type ProfileSheet = 'qr' | 'card' | 'more' | 'business' | null;

type FeedEntry = {
  id: string;
  kind: 'video' | 'product';
  title: string;
  cover: string;
  views: number;
  to: string;
  createdAt: number;
  price?: string;
  searchText: string;
};

const contentTabs: { id: ContentTab; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'ziktok', label: 'ZikTok' },
  { id: 'products', label: 'Produits & services' },
  { id: 'kyaghanda', label: 'Kyaghanda' }
];

const infoPanels: { id: InfoPanel; label: string }[] = [
  { id: 'perso', label: 'Info perso' },
  { id: 'contact', label: 'Coordonnées' },
  { id: 'career', label: 'Parcours professionnel' },
  { id: 'missions', label: 'Missions réalisées' }
];

const socialIcons: Record<SocialNetworkId, ReactNode> = {
  whatsapp: <MessageCircle size={16} />,
  facebook: <Facebook size={16} />,
  tiktok: <Play size={15} />,
  telegram: <Send size={15} />,
  youtube: <Youtube size={16} />,
  x: <Twitter size={15} />,
  instagram: <Instagram size={16} />,
  linkedin: <Linkedin size={16} />
};

const getBusinessAccounts = (profile?: AfriZiaUserProfile | null) => [
  profile?.businessAccount,
  ...Object.values(profile?.businessAccounts || {})
].filter((account): account is NonNullable<AfriZiaUserProfile['businessAccount']> => Boolean(account?.categoryId));

const toTime = (value: unknown) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Date.parse(value) || 0;
  if (value && typeof value === 'object' && 'seconds' in value) return Number((value as { seconds?: number }).seconds || 0) * 1000;
  return 0;
};

const isPromoProduct = (product: AfriMarketContent) => (
  Boolean(product.salePrice && product.regularPrice && product.salePrice < product.regularPrice)
  || Boolean(product.villagePrice && product.price && product.villagePrice < product.price)
);

const escapeVCard = (value: string) => value.replace(/[\\;,]/g, (match) => `\\${match}`).replace(/\n/g, ' ');

export default function PublicProfileScreen() {
  const { userId = '' } = useParams();
  const navigate = useNavigate();
  const { abcContents, marketProducts, followedAuthors, followAuthor } = useAfriMarket();
  const { user, profile } = useFirebaseAuth();
  const [publicProfile, setPublicProfile] = useState<AfriZiaUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviews, setReviews] = useState<ProfileReview[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewStatus, setReviewStatus] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [followers, setFollowers] = useState<FollowerRecord[] | null>(null);
  const [followingCount, setFollowingCount] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<ContentTab>('all');
  const [productFilter, setProductFilter] = useState<ProductFilter>('all');
  const [openPanel, setOpenPanel] = useState<InfoPanel | null>(null);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchParams] = useSearchParams();
  // /u/:id?sheet=card ouvre directement la carte de visite (raccourci depuis « Mon profil »).
  const [sheet, setSheet] = useState<ProfileSheet>(() => {
    const requested = searchParams.get('sheet');
    return requested === 'card' || requested === 'qr' ? requested : null;
  });

  useEffect(() => {
    if (!userId) return undefined;

    const profileRef = ref(realtimeDb, `users/${userId}`);
    const unsubscribe = onValue(profileRef, (snapshot) => {
      setPublicProfile(snapshot.exists() ? snapshot.val() as AfriZiaUserProfile : null);
      setLoading(false);
    }, () => {
      setPublicProfile(null);
      setLoading(false);
    });

    return () => {
      unsubscribe();
      off(profileRef);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;

    const reviewsRef = ref(realtimeDb, `profileReviews/${userId}`);
    const unsubscribe = onValue(reviewsRef, (snapshot) => {
      const data = snapshot.val() as Record<string, ProfileReview> | null;
      const nextReviews = Object.entries(data || {})
        .map(([id, review]) => ({ ...review, id }))
        .sort((first, second) => Number(second.createdAt || 0) - Number(first.createdAt || 0));
      setReviews(nextReviews);
    });

    return unsubscribe;
  }, [userId]);

  // Abonnés / abonnements : lecture best-effort, masquée si les règles ne l'autorisent pas.
  useEffect(() => {
    if (!userId) return undefined;

    const followersRef = ref(realtimeDb, `followers/${userId}`);
    const followsRef = ref(realtimeDb, `follows/${userId}`);
    const stopFollowers = onValue(followersRef, (snapshot) => {
      const data = snapshot.val() as Record<string, FollowerRecord> | null;
      setFollowers(Object.entries(data || {}).map(([uid, record]) => ({ ...record, uid: record?.uid || uid })));
    }, () => setFollowers(null));
    const stopFollows = onValue(followsRef, (snapshot) => {
      setFollowingCount(snapshot.exists() ? Object.keys(snapshot.val() || {}).length : 0);
    }, () => setFollowingCount(null));

    return () => {
      stopFollowers();
      stopFollows();
    };
  }, [userId]);

  const authorContents = useMemo(
    () => abcContents.filter((content) => content.authorId === userId).slice(0, 60),
    [abcContents, userId]
  );
  const authorProducts = useMemo(
    () => marketProducts.filter((product) => product.authorId === userId).slice(0, 60),
    [marketProducts, userId]
  );
  const businessAccounts = getBusinessAccounts(publicProfile);
  const mainBusiness = businessAccounts[0];
  const displayName = publicProfile?.businessName || publicProfile?.displayName || 'Profil AfriZia';
  const avatar = publicProfile?.logoURL || publicProfile?.photoURL || '';
  const coverImage = publicProfile?.mediaURL || authorContents[0]?.coverURL || authorProducts[0]?.coverURL || avatar || '/biashara.jpeg';
  const profileRole = mainBusiness?.moduleName || mainBusiness?.categoryLabel || publicProfile?.primaryRole || 'AfriZia';
  const profileHeadline = publicProfile?.bio || mainBusiness?.serviceLabel || 'Membre de l’écosystème AfriZia.';
  const profileLocation = [publicProfile?.country, publicProfile?.city].filter(Boolean).join(' - ');
  const isOwnProfile = Boolean(user && user.uid === userId);
  const isVerified = publicProfile?.kycStatus === 'verified' || businessAccounts.some((account) => account.kycStatus === 'verified');
  const isFollowed = Boolean(followedAuthors[userId]);
  const followSample = authorContents[0] || authorProducts[0];
  const reviewAverage = reviews.length
    ? reviews.reduce((total, review) => total + Number(review.rating || 0), 0) / reviews.length
    : 0;
  const recommendedPercent = reviews.length
    ? Math.round((reviews.filter((review) => Number(review.rating) >= 4).length / reviews.length) * 100)
    : 0;
  const userReview = user ? reviews.find((review) => review.authorId === user.uid) : undefined;
  const afriziaNumber = getAfriZiaNumber(userId);
  const profileURL = `/u/${userId}`;
  const absoluteProfileURL = toAbsoluteShareURL(profileURL);
  const chatURL = `/chat?contact=${encodeURIComponent(userId)}&name=${encodeURIComponent(displayName)}&avatar=${encodeURIComponent(avatar)}`;
  const socialLinks = getFilledSocialLinks(publicProfile?.socialLinks);
  const memberSince = toTime(publicProfile?.createdAt);
  const mutualFollowers = (followers || []).filter((follower) => follower.uid && follower.uid !== user?.uid && followedAuthors[follower.uid]);
  const businessCategories = Array.from(new Set(businessAccounts.map((account) => account.categoryLabel).filter(Boolean))) as string[];

  const shopLinks = useMemo(() => {
    const links: { id: string; label: string; to: string; image?: string }[] = [];
    if (authorProducts.length) links.push({ id: 'zando', label: 'Zando', to: `/market/stand/${userId}`, image: ZANDO_ICON });
    if (publicProfile?.zandofyStoreSlug) links.push({ id: 'wezandofy', label: 'WeZandofy', to: `/zandofy/${publicProfile.zandofyStoreSlug}`, image: WEZANDOFY_LOGO });
    businessAccounts.forEach((account) => {
      if (account.serviceId === 'health') links.push({ id: 'med', label: 'ZikMed', to: '/med' });
      if (account.serviceId === 'education') links.push({ id: 'school', label: 'ZikScola', to: '/school' });
      if (account.serviceId === 'freelance') links.push({ id: 'freelance', label: 'Talenta', to: '/freelance' });
      if (account.categoryId === 'logistics') links.push({ id: 'safari', label: 'SafariX', to: '/safari' });
    });
    links.push({ id: 'chat', label: 'ZikChat', to: chatURL });
    return links.filter((link, index) => links.findIndex((other) => other.id === link.id) === index);
  }, [authorProducts.length, businessAccounts, chatURL, publicProfile?.zandofyStoreSlug, userId]);

  const feedEntries = useMemo(() => {
    const videos: FeedEntry[] = authorContents.map((content) => ({
      id: `abc-${content.id}`,
      kind: 'video',
      title: content.title || content.description || 'Publication ZikTok',
      cover: content.coverURL || '/biashara.jpeg',
      views: Number(content.viewsCount || 0),
      to: `/feed?post=${content.id}`,
      createdAt: toTime(content.createdAt),
      searchText: `${content.title} ${content.description} ${content.category}`.toLowerCase()
    }));
    const products: FeedEntry[] = authorProducts
      .filter((product) => productFilter === 'all'
        || (productFilter === 'village' && Number(product.villagePrice || 0) > 0)
        || (productFilter === 'promo' && isPromoProduct(product)))
      .map((product) => ({
        id: `product-${product.id}`,
        kind: 'product',
        title: product.title || 'Produit',
        cover: product.coverURL || '/afrimarket.jpeg',
        views: Number(product.viewsCount || 0),
        to: `/market/${product.id}`,
        createdAt: toTime(product.createdAt),
        price: formatMarketPrice(product.villagePrice || product.price, product.currency),
        searchText: `${product.title} ${product.description} ${product.category}`.toLowerCase()
      }));

    const base = activeTab === 'ziktok' ? videos : activeTab === 'products' ? products : [...videos, ...products];
    const query = searchQuery.trim().toLowerCase();
    return base
      .filter((entry) => !query || entry.searchText.includes(query))
      .sort((first, second) => second.createdAt - first.createdAt);
  }, [activeTab, authorContents, authorProducts, productFilter, searchQuery]);

  const submitReview = async (event: FormEvent) => {
    event.preventDefault();
    if (!userId) return;
    if (!user) {
      navigate('/login', { state: { next: `/u/${userId}` } });
      return;
    }
    if (user.uid === userId) {
      setReviewStatus('Tu ne peux pas noter ton propre profil.');
      return;
    }

    const text = reviewText.trim();
    if (!text) {
      setReviewStatus('Ajoute un avis avant de publier.');
      return;
    }

    setReviewSubmitting(true);
    setReviewStatus('');
    try {
      const reviewRef = push(ref(realtimeDb, `profileReviews/${userId}`));
      await set(reviewRef, {
        id: reviewRef.key,
        authorId: user.uid,
        authorName: profile?.displayName || user.displayName || 'Utilisateur AfriZia',
        rating: reviewRating,
        text,
        createdAt: Date.now()
      });
      setReviewText('');
      setReviewRating(5);
      setReviewStatus('Avis publié. Merci !');
    } catch {
      setReviewStatus('Avis impossible pour le moment.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const shareProfile = async () => {
    try {
      const result = await shareLink({ url: profileURL, title: `${displayName} sur AfriZia`, text: profileHeadline });
      if (result === 'copied') showFlash('Lien du profil copié.', 'success');
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) showFlash('Partage impossible pour le moment.', 'error');
    }
  };

  const copyProfileLink = async () => {
    try {
      await copyShareLink(profileURL);
      showFlash('Lien du profil copié.', 'success');
    } catch {
      showFlash('Copie du lien impossible.', 'error');
    }
  };

  const downloadProfileQr = async () => {
    const url = `https://api.qrserver.com/v1/create-qr-code/?size=900x900&margin=18&format=png&data=${encodeURIComponent(absoluteProfileURL)}`;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('QR indisponible');
      const blob = await response.blob();
      const objectURL = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectURL;
      anchor.download = `afrizia-profil-${afriziaNumber.replace(/\s/g, '')}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
      showFlash('QR code téléchargé.', 'success');
    } catch {
      showFlash('Téléchargement du QR code impossible. Réessaie.', 'error');
    }
  };

  // Carte de visite au format vCard : seules les informations publiques du profil y figurent.
  const saveBusinessCard = () => {
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${escapeVCard(displayName)}`,
      `ORG:${escapeVCard(publicProfile?.businessName || 'AfriZia')}`,
      `TITLE:${escapeVCard(profileRole)}`,
      profileLocation ? `ADR:;;;${escapeVCard(publicProfile?.city || '')};;;${escapeVCard(publicProfile?.country || '')}` : '',
      `URL:${absoluteProfileURL}`,
      `NOTE:${escapeVCard(`N° AfriZia ${afriziaNumber}`)}`,
      'END:VCARD'
    ].filter(Boolean);
    const blob = new Blob([lines.join('\r\n')], { type: 'text/vcard' });
    const objectURL = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectURL;
    anchor.download = `${displayName.replace(/[^\w-]+/g, '-').toLowerCase() || 'contact'}-afrizia.vcf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
    showFlash('Carte de visite enregistrée.', 'success');
  };

  const showProducts = (filter: ProductFilter) => {
    setActiveTab('products');
    setProductFilter(filter);
    window.setTimeout(() => document.getElementById('profile-public-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const topMenus: { id: string; label: string; icon: ReactNode; action: () => void }[] = [
    { id: 'qr', label: 'QR code', icon: <QrCode size={13} />, action: () => setSheet('qr') },
    { id: 'card', label: 'Ma carte de visite', icon: <IdCard size={13} />, action: () => setSheet('card') },
    { id: 'villages', label: 'Mes villages d’achat', icon: <Users size={13} />, action: () => showProducts('village') },
    { id: 'promo', label: 'Promo', icon: <Tag size={13} />, action: () => showProducts('promo') },
    { id: 'coins', label: 'Gagne des pièces avec moi', icon: <Coins size={13} />, action: () => showComingSoon('Gagne des pièces avec moi') }
  ];

  const renderStars = (value: number, size = 14) => (
    <span className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((rating) => (
        <span key={rating} className="flex">
          <AfriZiaIcon
            name="star"
            size={size}
            className={rating <= Math.round(value) ? 'fill-current text-[#FFD84D]' : 'text-white/22'}
          />
        </span>
      ))}
    </span>
  );

  const renderPanelContent = (panel: InfoPanel) => {
    if (panel === 'perso') {
      const rows = [
        { label: 'Type de compte', value: profileRole },
        { label: 'Localisation', value: profileLocation || 'Non renseignée' },
        { label: 'Membre depuis', value: memberSince ? new Date(memberSince).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : 'Non renseigné' },
        { label: 'Vérification', value: isVerified ? 'Profil vérifié' : 'Non vérifié' },
        { label: 'N° AfriZia', value: afriziaNumber }
      ];
      return (
        <dl className="grid grid-cols-2 gap-2">
          {rows.map((row) => (
            <div key={row.label} className="rounded-xl bg-white/[0.04] px-3 py-2">
              <dt className="text-[9px] font-black uppercase tracking-wider text-white/40">{row.label}</dt>
              <dd className="mt-0.5 truncate text-[11px] font-bold text-white">{row.value}</dd>
            </div>
          ))}
        </dl>
      );
    }

    if (panel === 'contact') {
      return (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-[11px] font-semibold text-white/60">
            <MapPin size={13} className="shrink-0 text-[#15EA3E]" /> {profileLocation || 'Localisation non renseignée'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Link to={chatURL} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#15EA3E] py-2.5 text-[10px] font-black uppercase tracking-wide text-black">
              <MessageCircle size={13} /> Écrire sur ZikChat
            </Link>
            <button type="button" onClick={() => void copyProfileLink()} className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] py-2.5 text-[10px] font-black uppercase tracking-wide text-white/75">
              <Copy size={13} /> Lien du profil
            </button>
          </div>
          {socialLinks.length > 0 && (
            <div className="space-y-1.5">
              {socialLinks.map((network) => (
                <a key={network.id} href={network.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-[11px] font-bold text-white/75">
                  <span style={{ color: network.tone }}>{socialIcons[network.id]}</span>
                  <span className="min-w-0 flex-1 truncate">{network.label}</span>
                  <span className="truncate text-[10px] font-semibold text-white/40">{network.url.replace(/^https?:\/\/(www\.)?/, '')}</span>
                </a>
              ))}
            </div>
          )}
          <p className="text-[10px] font-semibold leading-relaxed text-white/38">Le numéro de téléphone et l’e-mail restent privés : passe par ZikChat pour contacter ce profil.</p>
        </div>
      );
    }

    if (panel === 'career') {
      return businessAccounts.length ? (
        <ol className="space-y-2">
          {businessAccounts.map((account) => (
            <li key={`${account.categoryId}-${account.serviceId}-${account.segmentId}`} className="flex gap-3 rounded-xl bg-white/[0.04] p-3">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#15EA3E]" />
              <span className="min-w-0">
                <span className="block text-xs font-black text-white">{account.categoryLabel}</span>
                <span className="mt-0.5 block text-[11px] font-semibold text-white/55">{[account.serviceLabel, account.segmentLabel].filter(Boolean).join(' · ')}</span>
                {account.status && <span className="mt-1 block text-[9px] font-black uppercase tracking-wider text-[#15EA3E]">{account.status}</span>}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[11px] font-semibold text-white/45">Aucun parcours professionnel renseigné pour le moment.</p>
      );
    }

    return reviews.length ? (
      <div className="space-y-2">
        <p className="text-[10px] font-black uppercase tracking-wider text-white/40">{reviews.length} mission{reviews.length > 1 ? 's' : ''} évaluée{reviews.length > 1 ? 's' : ''} par les clients</p>
        {reviews.slice(0, 5).map((review) => (
          <article key={review.id} className="rounded-xl bg-white/[0.04] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-black text-white">{review.authorName}</p>
              {renderStars(review.rating, 11)}
            </div>
            <p className="mt-1.5 text-[11px] font-semibold leading-relaxed text-white/55">{review.text}</p>
          </article>
        ))}
      </div>
    ) : (
      <p className="text-[11px] font-semibold text-white/45">Aucune mission évaluée pour le moment.</p>
    );
  };

  return (
    <main className="profile-public relative flex h-full flex-col overflow-hidden bg-black text-white">
      <header className="profile-public-header shrink-0 px-4 pb-3 pt-5">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => navigate(-1)} className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-white" aria-label="Retour">
            <AfriZiaIcon name="arrow" size={17} className="rotate-180" />
          </button>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#15EA3E]">Profil public</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void shareProfile()} className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-white" aria-label="Partager le profil">
              <Share2 size={16} />
            </button>
            <button type="button" onClick={() => setSheet('more')} className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-white" aria-label="Plus d’options">
              <EllipsisVertical size={17} />
            </button>
          </div>
        </div>
      </header>

      {loading ? (
        <AfriZiaLoadingState label="Chargement du profil" className="flex-1" />
      ) : !publicProfile ? (
        <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
          <AfriZiaIcon name="profile" size={34} className="text-white/20" />
          <h1 className="mt-4 text-xl font-black">Profil introuvable</h1>
          <p className="mt-2 text-sm font-semibold leading-relaxed text-white/45">Cet utilisateur n'est pas encore visible publiquement.</p>
        </div>
      ) : (
        <div className="profile-public-content min-h-0 flex-1 overflow-y-auto pb-28 scrollbar-hide">
          <section className="profile-public-hero relative overflow-hidden border-b border-white/10 bg-[#050805]">
            <nav className="relative z-10 flex gap-1.5 overflow-x-auto px-4 pb-2 pt-3 scrollbar-hide" aria-label="Raccourcis du profil">
              {topMenus.map((menu) => (
                <button
                  key={menu.id}
                  type="button"
                  onClick={menu.action}
                  className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.07] px-3 py-1.5 text-[10px] font-black uppercase tracking-wide text-white"
                >
                  <span className="text-[#15EA3E]">{menu.icon}</span>
                  {menu.label}
                </button>
              ))}
            </nav>

            <div className="relative h-32">
              <img loading="lazy" decoding="async" src={coverImage} alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.30),rgba(0,0,0,0.86))]" />
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_10%,rgba(21,234,62,0.30),transparent_34%)]" />
              <div className="absolute inset-x-4 top-3 flex items-center gap-2">
                <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur">
                  <MapPin size={12} className="shrink-0 text-[#15EA3E]" />
                  <span className="truncate">{profileLocation || 'AfriZia'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSearchOpen((current) => !current)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur"
                  aria-label="Rechercher dans ce profil"
                >
                  <Search size={14} />
                </button>
              </div>
            </div>

            <div className="relative -mt-12 px-4 pb-4">
              <div className="flex items-end gap-3">
                <div className="relative shrink-0">
                  <div className="h-24 w-24 overflow-hidden rounded-full border-4 border-black bg-[#071007] shadow-[0_18px_40px_rgba(0,0,0,0.55)]">
                    {avatar ? (
                      <img loading="lazy" decoding="async" src={avatar} alt={displayName} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-4xl font-black text-[#15EA3E]">
                        {displayName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                  </div>
                  {isVerified && (
                    <span className="absolute bottom-1 right-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-black bg-[#15EA3E] text-black" title="Profil vérifié">
                      <BadgeCheck size={15} />
                    </span>
                  )}
                </div>
                <div className="mb-1 ml-auto flex items-center gap-2">
                  <Link
                    to={chatURL}
                    className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#15EA3E] text-black shadow-[0_10px_24px_rgba(21,234,62,0.28)]"
                    aria-label="Envoyer un message"
                  >
                    <AfriZiaIcon name="chat" size={17} />
                  </Link>
                  {!isOwnProfile && (
                    <button
                      type="button"
                      disabled={!followSample || isFollowed}
                      onClick={() => followSample && void followAuthor(followSample)}
                      className="profile-hero-action flex h-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.08] px-4 text-[10px] font-black uppercase tracking-widest text-white disabled:text-[#15EA3E]"
                    >
                      {isFollowed ? 'Suivi' : 'Suivre'}
                    </button>
                  )}
                  {isOwnProfile && (
                    <Link to="/profile" className="profile-hero-action flex h-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.08] px-4 text-[10px] font-black uppercase tracking-widest text-white">
                      Modifier
                    </Link>
                  )}
                </div>
              </div>

              <div className="mt-3">
                <h1 className="text-[1.6rem] font-black leading-none text-white">{displayName}</h1>
                <p className="mt-1.5 text-[10px] font-black uppercase tracking-wider text-white/50">N° AfriZia : {afriziaNumber}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-white/70">
                  {followers !== null && <span><strong className="font-black text-white">{formatCompactCount(followers.length)}</strong> Abonnés</span>}
                  {followingCount !== null && <span><strong className="font-black text-white">{formatCompactCount(followingCount)}</strong> Suivi(e)s</span>}
                  <span><strong className="font-black text-white">{formatCompactCount(authorContents.length + authorProducts.length)}</strong> Publications</span>
                </div>
                {mutualFollowers.length > 0 && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-white/55">
                    <Users size={12} className="shrink-0 text-[#15EA3E]" />
                    {mutualFollowers[0].displayName || 'Un contact'}
                    {mutualFollowers.length > 1 ? ` et ${mutualFollowers.length - 1} autre${mutualFollowers.length > 2 ? 's' : ''} que tu suis` : ' que tu suis'} suivent ce profil
                  </p>
                )}
              </div>

              {businessCategories.length > 0 && (
                <div className="mt-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white/50">Mes comptes business</p>
                    <button type="button" onClick={() => setSheet('business')} className="text-[10px] font-black text-[#15EA3E]">Voir +</button>
                  </div>
                  <div className="mt-2 flex gap-1.5 overflow-x-auto scrollbar-hide">
                    {businessCategories.map((category) => (
                      <span key={category} className="shrink-0 rounded-full bg-[#15EA3E] px-3 py-1 text-[10px] font-black text-black">{category}</span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white/50">Visite mes boutiques & services</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {shopLinks.map((link) => (
                    <Link key={link.id} to={link.to} className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.07] px-2.5 py-1.5 text-[11px] font-black text-white">
                      {link.image ? <img loading="lazy" decoding="async" src={link.image} alt="" className="h-4 w-4 object-contain" /> : null}
                      {link.label}
                    </Link>
                  ))}
                  {businessAccounts.length > 0 && (
                    <button type="button" onClick={() => setSheet('business')} className="rounded-xl border border-dashed border-white/20 px-2.5 py-1.5 text-[11px] font-black text-white/70">
                      Voir +
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white/50">Trouvez-moi sur</p>
                {socialLinks.length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {socialLinks.map((network) => (
                      <a
                        key={network.id}
                        href={network.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.08] text-white"
                        aria-label={network.label}
                        title={network.label}
                      >
                        {socialIcons[network.id]}
                      </a>
                    ))}
                  </div>
                ) : isOwnProfile ? (
                  <Link to="/profile?panel=social" className="mt-2 inline-flex rounded-xl border border-dashed border-white/20 px-3 py-1.5 text-[11px] font-black text-[#15EA3E]">
                    + Ajouter mes réseaux sociaux
                  </Link>
                ) : (
                  <p className="mt-1.5 text-[11px] font-semibold text-white/45">Aucun réseau ajouté pour le moment.</p>
                )}
              </div>
            </div>
          </section>

          <div className="px-4">
            {searchOpen && (
              <label className="profile-public-panel mt-4 flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
                <Search size={15} className="shrink-0 text-white/45" />
                <input
                  autoFocus
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={`Rechercher chez ${displayName}...`}
                  className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white outline-none placeholder:text-white/35"
                />
                {searchQuery && (
                  <button type="button" onClick={() => setSearchQuery('')} className="text-white/45" aria-label="Effacer la recherche">
                    <X size={14} />
                  </button>
                )}
              </label>
            )}

            <section className="profile-public-panel mt-4 rounded-[1.35rem] border border-white/10 bg-white/[0.04] p-4">
              <h2 className="text-xs font-black uppercase tracking-[0.18em] text-white/52">À propos</h2>
              <p className={cn('mt-2 text-[12px] font-medium leading-relaxed text-white/75', !aboutExpanded && 'line-clamp-3')}>{profileHeadline}</p>
              {profileHeadline.length > 140 && (
                <button type="button" onClick={() => setAboutExpanded((current) => !current)} className="mt-1 text-[11px] font-black text-[#15EA3E]">
                  {aboutExpanded ? 'Voir moins' : 'Voir plus'}
                </button>
              )}
              {businessCategories.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {businessCategories.map((category) => (
                    <span key={category} className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-bold text-white/65">{category}</span>
                  ))}
                </div>
              )}
            </section>

            <section className="profile-public-review-panel mt-3 rounded-[1.35rem] border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-xs font-black uppercase tracking-[0.18em] text-white/52">Réputation</h2>
                  <p className="mt-1.5 text-[12px] font-bold text-white">
                    {reviews.length ? `Recommandé par ${recommendedPercent} % (${reviews.length} avis)` : 'Pas encore d’avis'}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    {renderStars(reviewAverage)}
                    <span className="text-[11px] font-black text-[#FFD84D]">{reviews.length ? reviewAverage.toFixed(1) : '0.0'}</span>
                  </div>
                </div>
                {!isOwnProfile && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        navigate('/login', { state: { next: `/u/${userId}` } });
                        return;
                      }
                      setReviewFormOpen((current) => !current);
                    }}
                    className="shrink-0 rounded-xl bg-[#15EA3E] px-3 py-2 text-[10px] font-black uppercase tracking-wide text-black"
                  >
                    {reviewFormOpen ? 'Fermer' : 'Laisser un avis'}
                  </button>
                )}
              </div>

              {reviewFormOpen && !isOwnProfile && (
                <form onSubmit={submitReview} className="mt-4 space-y-3">
                  {userReview && <p className="text-[11px] font-semibold text-white/50">Tu as déjà laissé un avis sur ce profil. Un nouvel avis s’ajoutera au précédent.</p>}
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((rating) => (
                      <button
                        key={rating}
                        type="button"
                        onClick={() => setReviewRating(rating)}
                        className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[0.04] active:scale-[0.94]"
                        aria-label={`Noter ${rating}`}
                      >
                        <AfriZiaIcon
                          name="star"
                          size={16}
                          className={rating <= reviewRating ? 'fill-current text-[#FFD84D]' : 'text-white/25'}
                        />
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={reviewText}
                    onChange={(event) => setReviewText(event.target.value)}
                    rows={3}
                    placeholder="Décris ton expérience avec ce profil..."
                    className="w-full resize-none rounded-2xl border border-white/10 bg-black/24 px-3 py-3 text-xs font-semibold text-white outline-none placeholder:text-white/28 focus:border-[#15EA3E]/50"
                  />
                  <button
                    type="submit"
                    disabled={reviewSubmitting}
                    className="w-full rounded-2xl bg-[#15EA3E] py-3 text-xs font-black uppercase tracking-widest text-black disabled:opacity-55"
                  >
                    {reviewSubmitting ? 'Publication...' : 'Publier l’avis'}
                  </button>
                </form>
              )}
              {reviewStatus && (
                <p className="mt-3 rounded-2xl bg-[#15EA3E]/10 px-3 py-2 text-center text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">
                  {reviewStatus}
                </p>
              )}
            </section>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {infoPanels.map((panel) => (
                <button
                  key={panel.id}
                  type="button"
                  onClick={() => setOpenPanel((current) => (current === panel.id ? null : panel.id))}
                  aria-expanded={openPanel === panel.id}
                  className={cn(
                    'profile-public-panel flex items-center justify-between gap-1 rounded-xl border px-3 py-2.5 text-left text-[11px] font-black',
                    openPanel === panel.id ? 'border-[#15EA3E]/50 bg-[#15EA3E]/10 text-white' : 'border-white/10 bg-white/[0.04] text-white/80'
                  )}
                >
                  <span className="truncate">{panel.label}</span>
                  <ChevronDown size={14} className={cn('shrink-0 transition-transform', openPanel === panel.id && 'rotate-180')} />
                </button>
              ))}
            </div>
            {openPanel && (
              <section className="profile-public-panel mt-2 rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-3">
                {renderPanelContent(openPanel)}
              </section>
            )}

            <section id="profile-public-feed" className="mt-5 scroll-mt-4">
              <div className="flex gap-4 overflow-x-auto border-b border-white/10 scrollbar-hide" role="tablist">
                {contentTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (tab.id !== 'products') setProductFilter('all');
                    }}
                    className={cn(
                      'shrink-0 border-b-2 pb-2 text-[12px] font-black',
                      activeTab === tab.id ? 'border-[#15EA3E] text-white' : 'border-transparent text-white/45'
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {activeTab === 'products' && productFilter !== 'all' && (
                <div className="mt-3 flex items-center gap-2">
                  <span className="rounded-full bg-[#15EA3E] px-3 py-1 text-[10px] font-black text-black">
                    {productFilter === 'village' ? 'Villages d’achat' : 'Promo'}
                  </span>
                  <button type="button" onClick={() => setProductFilter('all')} className="text-[10px] font-black text-white/55">Tout afficher</button>
                </div>
              )}

              {activeTab === 'kyaghanda' ? (
                <div className="profile-public-panel mt-4 rounded-[1.35rem] border border-white/10 bg-white/[0.04] p-5 text-center">
                  <Users size={26} className="mx-auto text-[#15EA3E]" />
                  <p className="mt-2 text-sm font-black text-white">Kyaghanda</p>
                  <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/50">L’espace communautaire de ce profil sera bientôt disponible.</p>
                  <Link to="/chat?space=village" className="mt-3 inline-flex rounded-xl bg-[#15EA3E] px-4 py-2 text-[10px] font-black uppercase tracking-wide text-black">
                    Voir les villages ZikChat
                  </Link>
                </div>
              ) : feedEntries.length ? (
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  {feedEntries.map((entry) => (
                    <Link key={entry.id} to={entry.to} className="profile-public-content-card relative aspect-[3/4] overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
                      <img decoding="async" src={entry.cover} alt={entry.title} className="h-full w-full object-cover" loading="lazy" />
                      <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgba(0,0,0,0.88))]" />
                      {entry.kind === 'video' && (
                        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-white">
                          <Play size={10} className="fill-current" />
                        </span>
                      )}
                      <div className="absolute inset-x-0 bottom-0 p-1.5">
                        {entry.price && <p className="truncate text-[10px] font-black text-[#15EA3E]">{entry.price}</p>}
                        <p className="flex items-center gap-1 text-[10px] font-black text-white">
                          <Eye size={11} /> {formatCompactCount(entry.views)}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="mt-6 text-center text-[11px] font-semibold text-white/45">
                  {searchQuery ? 'Aucun résultat pour cette recherche.' : 'Aucun contenu publié pour le moment.'}
                </p>
              )}
            </section>
          </div>
        </div>
      )}

      {sheet && publicProfile && (
        <AppFramePortal><div className="app-sheet-backdrop absolute inset-0 z-[70] flex items-end bg-black/60" onClick={() => setSheet(null)}>
          <div
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
            className="max-h-[85%] w-full overflow-y-auto rounded-t-[1.75rem] border-t border-white/10 bg-[#071007] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />

            {sheet === 'qr' && (
              <div className="text-center">
                <p className="text-sm font-black">QR code du profil</p>
                <p className="mt-1 text-[11px] font-semibold text-white/50">Scanne pour ouvrir le profil de {displayName}.</p>
                <img loading="lazy" decoding="async"
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=12&data=${encodeURIComponent(absoluteProfileURL)}`}
                  alt="QR code du profil"
                  className="mx-auto mt-4 h-52 w-52 rounded-2xl bg-white p-2"
                />
                <p className="mt-3 text-[10px] font-black uppercase tracking-wider text-white/45">N° AfriZia : {afriziaNumber}</p>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <button type="button" onClick={() => void shareProfile()} className="flex flex-col items-center gap-1 rounded-xl bg-[#15EA3E] py-2.5 text-[10px] font-black text-black"><Share2 size={15} />Partager</button>
                  <button type="button" onClick={() => void copyProfileLink()} className="flex flex-col items-center gap-1 rounded-xl border border-white/10 py-2.5 text-[10px] font-black"><Copy size={15} />Copier</button>
                  <button type="button" onClick={() => void downloadProfileQr()} className="flex flex-col items-center gap-1 rounded-xl border border-white/10 py-2.5 text-[10px] font-black"><Download size={15} />Télécharger</button>
                </div>
              </div>
            )}

            {sheet === 'card' && (
              <div>
                <p className="text-sm font-black">Ma carte de visite</p>
                <div className="mt-3 overflow-hidden rounded-2xl border border-[#15EA3E]/30 bg-[linear-gradient(135deg,#06301a,#0b100b_60%,#13361d)] p-4">
                  <div className="flex items-start gap-3">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-[#15EA3E] bg-black">
                      {avatar ? <img loading="lazy" decoding="async" src={avatar} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-xl font-black text-[#15EA3E]">{displayName.slice(0, 1).toUpperCase()}</span>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1 truncate text-base font-black">{displayName}{isVerified && <BadgeCheck size={14} className="shrink-0 text-[#15EA3E]" />}</p>
                      <p className="truncate text-[11px] font-semibold text-white/60">{profileRole}</p>
                      {profileLocation && <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-white/50"><MapPin size={11} />{profileLocation}</p>}
                    </div>
                    <img loading="lazy" decoding="async" src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&margin=6&data=${encodeURIComponent(absoluteProfileURL)}`} alt="" className="h-14 w-14 rounded-lg bg-white p-0.5" />
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-white/55">N° AfriZia : {afriziaNumber}</span>
                    <img loading="lazy" decoding="async" src={AFRIZIA_ICON_TRANSPARENT} alt="AfriZia" className="h-5 w-5 object-contain" />
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void shareProfile()} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#15EA3E] py-3 text-[10px] font-black uppercase text-black"><Share2 size={14} />Partager</button>
                  <button type="button" onClick={saveBusinessCard} className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 py-3 text-[10px] font-black uppercase"><Download size={14} />Enregistrer le contact</button>
                </div>
              </div>
            )}

            {sheet === 'business' && (
              <div>
                <p className="text-sm font-black">Comptes business & services</p>
                <div className="mt-3 space-y-2">
                  {businessAccounts.length ? businessAccounts.map((account) => (
                    <div key={`${account.categoryId}-${account.serviceId}-${account.segmentId}`} className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                      <p className="text-xs font-black">{account.categoryLabel}</p>
                      <p className="mt-0.5 text-[11px] font-semibold text-white/55">{[account.moduleName, account.serviceLabel, account.segmentLabel].filter(Boolean).join(' · ')}</p>
                    </div>
                  )) : <p className="text-[11px] font-semibold text-white/50">Aucun compte business public.</p>}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {shopLinks.map((link) => (
                    <Link key={link.id} to={link.to} className="flex items-center gap-1.5 rounded-xl bg-[#15EA3E] px-3 py-2 text-[11px] font-black text-black">
                      {link.image ? <img loading="lazy" decoding="async" src={link.image} alt="" className="h-4 w-4 object-contain" /> : null}
                      {link.label}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {sheet === 'more' && (
              <div className="space-y-1">
                {[
                  { label: 'Partager le profil', icon: <Share2 size={16} />, action: () => void shareProfile() },
                  { label: 'Copier le lien du profil', icon: <Copy size={16} />, action: () => void copyProfileLink() },
                  { label: 'QR code', icon: <QrCode size={16} />, action: () => setSheet('qr') },
                  { label: 'Carte de visite', icon: <IdCard size={16} />, action: () => setSheet('card') },
                  { label: 'Envoyer un message', icon: <MessageCircle size={16} />, action: () => navigate(chatURL) },
                  ...(isOwnProfile
                    ? [{ label: 'Modifier mon profil', icon: <AfriZiaIcon name="profile" size={16} />, action: () => navigate('/profile') }]
                    : [
                      { label: 'Signaler ce profil', icon: <Flag size={16} />, action: () => showComingSoon('Signaler un profil') },
                      { label: 'Bloquer ce profil', icon: <Ban size={16} />, action: () => showComingSoon('Bloquer un profil') }
                    ])
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      if (item.label !== 'QR code' && item.label !== 'Carte de visite') setSheet(null);
                      item.action();
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] font-bold text-white/85 hover:bg-white/[0.05]"
                  >
                    <span className="text-[#15EA3E]">{item.icon}</span>
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div></AppFramePortal>
      )}
    </main>
  );
}
