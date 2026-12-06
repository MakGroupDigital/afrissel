import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, UIEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get, onValue, ref, remove, set } from 'firebase/database';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Banknote,
  Eye,
  EyeOff,
  Nfc,
  ScanLine,
  Search,
  Send,
  Utensils,
  Bell,
  Bot,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  FileText,
  GraduationCap,
  HandHeart,
  HeartPulse,
  History,
  Megaphone,
  Palette,
  Plane,
  Plus,
  ShoppingBag,
  Siren,
  Store,
  UtensilsCrossed
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ecosystemModules } from '../data/ecosystem';
import { AfriZiaIcon } from '../components/AfriZiaIcon';
import { InvertedAfricaLogo } from '../components/InvertedAfricaLogo';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { AfriMarketContent, formatMarketPrice, useAfriMarket } from '../hooks/useAfriMarket';
import { useAfriSpayWallet } from '../hooks/useAfriSpayWallet';
import { realtimeDb } from '../lib/firebase';
import { AFRIZIA_ICON_TRANSPARENT, AFRIZIA_MAIN_LOGO, AFRIZIA_NAME_LOGO, WEZANDOFY_LOGO } from '../lib/branding';
import { showComingSoon, useNotificationCenter } from '../store/useNotificationCenter';
import { cn } from '../lib/utils';
import { getVideoPosterURL } from '../lib/cloudinary';
import { executeWalletOperation, WalletOperationType } from '../domains/payment';

type QuickAction = {
  label: string;
  route: string;
  visual: 'restaurant' | 'event' | 'real-estate' | 'zandofy';
  requiresAuth?: boolean;
};

type TopFreelancer = {
  id: string;
  name: string;
  role: string;
  city: string;
  rating: string;
  image: string;
  skill: string;
  score: number;
};

type SupplierProfile = TopFreelancer;

type FreelanceEngagement = {
  likes?: Record<string, boolean>;
  ratings?: Record<string, number>;
};

type KycStatus = 'none' | 'pending' | 'verified' | 'rejected';

type WalletSecuritySettings = {
  pinEnabled: boolean;
  pinHash?: string;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
};

type HomeWalletAction = {
  label: string;
  icon: 'deposit' | 'withdraw' | 'send' | 'scan' | 'pay';
  type?: WalletOperationType;
};

const quickActions: QuickAction[] = [
  { label: 'Restauration', route: '/offers/restauration', visual: 'restaurant' },
  { label: 'Event', route: '/offers/event', visual: 'event' },
  { label: 'Immo', route: '/offers/immo', visual: 'real-estate' },
  { label: 'Zandofy', route: '/zandofy', visual: 'zandofy' }
];

type HomeModule = {
  label: string;
  route?: string;
  icon?: LucideIcon;
  image?: string;
  comingSoon?: string;
};

// Modules mis en avant en grandes cartes (maquette) : retirés de la grille d'icônes.
const FEATURED_HOME_MODULES = new Set(['ZikFood', 'WeZandofy', 'ZikAfya', 'Urgences']);

// Disposition des modules de la page d'accueil (dessin client : 5 colonnes, « Voir + » en dernier).
const homeModules: HomeModule[] = [
  { label: 'ZikFood', route: '/offers/restauration', icon: UtensilsCrossed },
  { label: 'ZikEvent', route: '/offers/event', icon: CalendarDays },
  { label: 'Ndaku', route: '/offers/immo', icon: Building2 },
  { label: 'SafariX', route: '/safari', icon: Plane },
  { label: 'WeZandofy', route: '/zandofy', image: WEZANDOFY_LOGO },
  { label: 'ZikAfya', route: '/med', icon: HeartPulse },
  { label: 'ZikScola', route: '/school', icon: GraduationCap },
  { label: 'Talenta', route: '/freelance', icon: BriefcaseBusiness },
  { label: 'Biashara', route: '/biashara', icon: Store },
  { label: 'Urgences', icon: Siren, comingSoon: 'Le module Urgences' },
  { label: 'ZikPax', icon: HandHeart, comingSoon: 'Le module ZikPax' },
  { label: 'ZikAI', route: '/afriai', icon: Bot },
  { label: 'ZikArts', icon: Palette, comingSoon: 'Le module ZikArts' },
  { label: 'ZikAds', route: '/promos', icon: Megaphone },
  { label: 'Voir +', route: '/apps', icon: Plus }
];

const gridModules = homeModules.filter((module) => !FEATURED_HOME_MODULES.has(module.label));

const mySpaceLinks = [
  { label: 'Mes factures', route: '/market/orders?view=invoices', icon: FileText },
  { label: 'Mes commandes', route: '/market/orders', icon: ShoppingBag },
  { label: 'Mes comptes business', route: '/profile?panel=business', icon: BriefcaseBusiness },
  { label: 'Historique', route: '/wallet', icon: History }
];

type DiscoveryTab = 'requests' | 'nearby' | 'trending';

const fallbackPromos = [
  { title: 'Mode locale', label: 'Market', image: '/afrimarket.jpeg', route: '/market' },
  { title: 'Vidéos marchandes', label: 'ABC', image: '/biashara.jpeg', route: '/feed' },
  { title: 'Paiement rapide', label: 'ZikPay', image: '/afrispay.jpeg', route: '/wallet' },
  { title: 'Mobilite et immobilier', label: 'Safari', image: '/safari.jpeg', route: '/ecosystem' },
  { title: 'Conversation vendeur', label: 'ZikChat', image: '/africhat.jpeg', route: '/chat' }
];

const fallbackAbc = [
  {
    id: 'abc-video',
    title: 'Live commerce',
    description: 'Vidéos, offres et produits en direct.',
    coverURL: '/biashara.jpeg',
    format: 'video' as const,
    route: '/feed'
  },
  {
    id: 'market-products',
    title: 'Produits populaires',
    description: 'Articles disponibles dans Market.',
    coverURL: '/afrimarket.jpeg',
    format: 'gallery' as const,
    route: '/market'
  },
  {
    id: 'wallet-pay',
    title: 'Payer avec ZikPay',
    description: 'Dépôt, retrait, transfert et QR.',
    coverURL: '/afrispay.jpeg',
    format: 'article' as const,
    route: '/wallet'
  }
];

const afriSpayHomeActions: HomeWalletAction[] = [
  { label: 'Dépôt', icon: 'deposit', type: 'deposit' },
  { label: 'Retrait', icon: 'withdraw', type: 'withdraw' },
  { label: 'Envoyer', icon: 'send', type: 'transfer' },
  { label: 'Scanner', icon: 'scan' },
  { label: 'Encaisser', icon: 'pay' }
];

const isLightThemePreferred = () => window.localStorage.getItem('afrisell:ecosystem-theme') !== 'dark';

const freelanceSubtypes = new Set(['freelancer', 'creative', 'tech_service', 'local_service']);
const supplierSubtypes = new Set(['supplier', 'b2b_supplier', 'b2c_supplier', 'importer', 'local_distributor']);

const getProfileText = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const normalizeKycStatus = (value?: unknown): KycStatus => {
  const normalized = String(value || 'none').trim().toLowerCase();
  if (['verified', 'approved', 'approve', 'approuve', 'approuvé', 'validated', 'validé'].includes(normalized)) return 'verified';
  if (['pending', 'pending_operator', 'review', 'in_review', 'en_attente'].includes(normalized)) return 'pending';
  if (['rejected', 'refused', 'refusé', 'refuse'].includes(normalized)) return 'rejected';
  return 'none';
};

const getLatestKycRequestStatus = (value: unknown): KycStatus => {
  if (!value || typeof value !== 'object') return 'none';
  const requests = Object.values(value as Record<string, { status?: unknown; updatedAt?: number; createdAt?: number }>);
  const latestRequest = requests
    .filter(Boolean)
    .sort((first, second) => Number(second.updatedAt || second.createdAt || 0) - Number(first.updatedAt || first.createdAt || 0))[0];
  return normalizeKycStatus(latestRequest?.status);
};

const getTimeGreeting = () => {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Bon matin';
  if (hour >= 12 && hour < 18) return 'Bon après-midi';
  if (hour >= 18 && hour < 22) return 'Bonsoir';
  return 'Bonne nuit';
};

const formatCompactCount = (value: number) => {
  if (value >= 1000000) return `${(value / 1000000).toFixed(value >= 10000000 ? 0 : 1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}K`;
  return String(value);
};

const getEngagementStats = (engagement?: FreelanceEngagement) => {
  const likes = Object.values(engagement?.likes || {}).filter(Boolean).length;
  const ratings = Object.values(engagement?.ratings || {})
    .map(Number)
    .filter((rating) => Number.isFinite(rating) && rating > 0);
  const ratingCount = ratings.length;
  const ratingAverage = ratingCount
    ? ratings.reduce((total, rating) => total + rating, 0) / ratingCount
    : 0;

  return { likes, ratingAverage, ratingCount };
};

const getActionErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    const message = record.message || record.code || record.error;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
};

function QuickActionArtwork({ visual }: { visual: QuickAction['visual'] }) {
  if (visual === 'zandofy') {
    return <img loading="lazy" decoding="async" src="/zandofyiconeapp.png" alt="" className="h-full w-full scale-[1.35] object-cover" />;
  }

  const Icon = visual === 'restaurant'
    ? UtensilsCrossed
    : visual === 'event'
      ? CalendarDays
      : Building2;

  return (
    <span className="afrisell-quick-artwork relative flex h-full w-full items-center justify-center overflow-hidden">
      <span className="absolute left-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#15EA3E]/45" />
      <span className="absolute bottom-1.5 right-1.5 h-1 w-1 rounded-full bg-[#15EA3E]" />
      <span className="absolute inset-2 rounded-xl border border-[#15EA3E]/12" />
      <Icon size={22} strokeWidth={2.15} className="relative z-10 text-[#15EA3E]" />
    </span>
  );
}

const normalizeFreelancer = (uid: string, rawProfile: Record<string, unknown>): TopFreelancer | null => {
  const businessAccount = rawProfile.businessAccount as Record<string, unknown> | undefined;
  const businessAccounts = Object.values((rawProfile.businessAccounts as Record<string, Record<string, unknown>> | undefined) || {});
  const primarySubtype = getProfileText(rawProfile.primarySubtype);
  const freelanceAccount = [businessAccount, ...businessAccounts].find((account) => (
    getProfileText(account?.serviceId) === 'freelance' ||
    getProfileText(account?.segmentId) === 'freelance'
  ));
  const isFreelance = (
    Boolean(freelanceAccount) ||
    freelanceSubtypes.has(primarySubtype)
  );

  if (!isFreelance) return null;

  const displayName = getProfileText(rawProfile.displayName) || getProfileText(rawProfile.businessName) || 'Freelance AfriZia';
  const role = getProfileText(freelanceAccount?.segmentLabel) || getProfileText(freelanceAccount?.serviceLabel) || 'Freelance';
  const score = Number(rawProfile.freelanceScore || rawProfile.rating || rawProfile.recommendations || 0);
  const ratingValue = Number(rawProfile.rating || 0);

  return {
    id: uid,
    name: displayName,
    role,
    city: getProfileText(rawProfile.city) || getProfileText(rawProfile.country) || 'AfriZia',
    rating: ratingValue ? ratingValue.toFixed(1) : 'Nouveau',
    image: getProfileText(rawProfile.photoURL) || getProfileText(rawProfile.logoURL) || '/a-freelance.jpeg',
    skill: getProfileText(rawProfile.bio) || getProfileText(freelanceAccount?.serviceLabel) || 'Services professionnels sur A-Freelance.',
    score
  };
};

const normalizeSupplier = (uid: string, rawProfile: Record<string, unknown>): SupplierProfile | null => {
  const businessAccount = rawProfile.businessAccount as Record<string, unknown> | undefined;
  const businessAccounts = Object.values((rawProfile.businessAccounts as Record<string, Record<string, unknown>> | undefined) || {});
  const primarySubtype = getProfileText(rawProfile.primarySubtype);
  const supplierAccount = [businessAccount, ...businessAccounts].find((account) => (
    getProfileText(account?.serviceId) === 'supplier' ||
    supplierSubtypes.has(getProfileText(account?.segmentId))
  ));
  const isSupplier = (
    Boolean(supplierAccount) ||
    supplierSubtypes.has(primarySubtype)
  );

  if (!isSupplier) return null;

  const displayName = getProfileText(rawProfile.businessName) || getProfileText(rawProfile.displayName) || 'Fournisseur AfriZia';
  const role = getProfileText(supplierAccount?.segmentLabel) || getProfileText(supplierAccount?.serviceLabel) || 'Fournisseur';
  const score = Number(rawProfile.supplierScore || rawProfile.recommendations || rawProfile.rating || 0);

  return {
    id: uid,
    name: displayName,
    role,
    city: getProfileText(rawProfile.city) || getProfileText(rawProfile.country) || 'AfriZia',
    rating: 'Reel',
    image: getProfileText(rawProfile.logoURL) || getProfileText(rawProfile.photoURL) || '/afrimarket.jpeg',
    skill: getProfileText(rawProfile.bio) || 'Approvisionnement, distribution et offres business.',
    score
  };
};

const getContentRoute = (content: AfriMarketContent) =>
  content.isSellable ? `/market/${content.id}` : '/feed';

const settingsKey = (uid?: string) => `afrissel:settings:${uid || 'guest'}`;
const credentialKey = (uid?: string) => `afrissel:wallet-biometric:${uid || 'guest'}`;

const hashPin = async (pin: string) => {
  const encoded = new TextEncoder().encode(pin);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
};

const base64UrlToArrayBuffer = (value: string) => {
  const padded = `${value}${'='.repeat((4 - value.length % 4) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
};

export default function EcosystemHome() {
  const navigate = useNavigate();
  const [freelanceFeedback, setFreelanceFeedback] = useState<Record<string, string>>({});
  const [freelanceEngagements, setFreelanceEngagements] = useState<Record<string, FreelanceEngagement>>({});
  const [topFreelancers, setTopFreelancers] = useState<TopFreelancer[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierProfile[]>([]);
  const [activeFreelanceIndex, setActiveFreelanceIndex] = useState(0);
  const [isLightMode, setIsLightMode] = useState(isLightThemePreferred);
  const [searchQuery, setSearchQuery] = useState('');
  const [homeSearchOpen, setHomeSearchOpen] = useState(false);
  const [isHomeChromeVisible, setIsHomeChromeVisible] = useState(true);
  const [liveKycStatus, setLiveKycStatus] = useState<KycStatus>('none');
  const [latestRequestKycStatus, setLatestRequestKycStatus] = useState<KycStatus>('none');
  const [showWalletBalance, setShowWalletBalance] = useState(false);
  const [walletPinInput, setWalletPinInput] = useState('');
  const [walletSecurityStatus, setWalletSecurityStatus] = useState('');
  const [walletSecuritySettings, setWalletSecuritySettings] = useState<WalletSecuritySettings>({
    pinEnabled: false,
    biometricEnabled: false
  });
  const [homeWalletAction, setHomeWalletAction] = useState<HomeWalletAction | null>(null);
  const [homeWalletStep, setHomeWalletStep] = useState<'amount' | 'recipient' | 'confirm'>('amount');
  const [homeWalletAmount, setHomeWalletAmount] = useState('');
  const [homeWalletRecipient, setHomeWalletRecipient] = useState('');
  const [homeWalletStatus, setHomeWalletStatus] = useState('');
  const [homeWalletBusy, setHomeWalletBusy] = useState(false);
  const lastHomeScrollTopRef = useRef(0);
  const homeScrollDirectionRef = useRef<'up' | 'down' | null>(null);
  const homeChromeLockUntilRef = useRef(0);
  const { profile, user } = useFirebaseAuth();
  const { abcContents, marketProducts } = useAfriMarket();
  const unreadNotifications = useNotificationCenter((state) => state.items.filter((item) => !item.read).length);
  const [discoveryTab, setDiscoveryTab] = useState<DiscoveryTab>('requests');
  const homeCounters = useMemo(() => [
    { label: 'Annonces', value: abcContents.filter((item) => item.linkedProductId).length, route: '/feed' },
    { label: 'Promo', value: marketProducts.filter((item) => item.salePrice !== undefined && item.regularPrice !== undefined && item.salePrice < item.regularPrice).length, route: '/promos' },
    { label: 'Villages d’achat', value: marketProducts.filter((item) => Number(item.villagePrice || 0) > 0 && Number(item.villagePrice) < Number(item.price || 0)).length, route: '/market' },
    { label: 'Lives shopping', value: abcContents.filter((item) => item.isLive || item.liveStatus === 'live').length, route: '/feed' }
  ], [abcContents, marketProducts]);
  const discoveryItems = useMemo(() => {
    const city = String(profile?.city || '').trim().toLowerCase();
    if (discoveryTab === 'requests') {
      return marketProducts.filter((item) => item.target === 'offer').slice(0, 9);
    }
    if (discoveryTab === 'nearby') {
      const local = city
        ? marketProducts.filter((item) => String(item.location || item.city || '').toLowerCase().includes(city))
        : [];
      return (local.length ? local : marketProducts).slice(0, 9);
    }
    return [...marketProducts]
      .sort((first, second) => (
        Number(second.likesCount || 0) + Number(second.buyersCount || 0) * 3 + Number(second.sharesCount || 0) * 2
      ) - (
        Number(first.likesCount || 0) + Number(first.buyersCount || 0) * 3 + Number(first.sharesCount || 0) * 2
      ))
      .slice(0, 9);
  }, [discoveryTab, marketProducts, profile?.city]);
  const { wallet, balance, currency, accountLabel, loading: walletLoading } = useAfriSpayWallet();
  const firstName = (profile?.displayName || user?.displayName || 'Utilisateur').split(' ')[0];
  const userInitials = (profile?.displayName || user?.displayName || 'AfriZia')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'AZ';
  const promoCount = homeCounters.find((counter) => counter.label === 'Promo')?.value || 0;
  const villageCount = homeCounters.find((counter) => counter.label === 'Villages d’achat')?.value || 0;
  const timeGreeting = getTimeGreeting();
  const walletLabel = user
    ? walletLoading
      ? '...'
      : formatMarketPrice(balance, currency) || `${balance.toLocaleString('fr-FR')} ${currency}`
    : 'Wallet';
  const protectedWalletLabel = showWalletBalance ? walletLabel : '••••••';
  const profileKycStatus = normalizeKycStatus(profile?.kycStatus);
  const userKycStatus = normalizeKycStatus(liveKycStatus || profileKycStatus);
  const isAfriSpayActive = latestRequestKycStatus === 'verified' || userKycStatus === 'verified';
  const hasWalletPin = Boolean(walletSecuritySettings.pinEnabled && walletSecuritySettings.pinHash);
  const canUseBiometric = Boolean(walletSecuritySettings.biometricEnabled && walletSecuritySettings.biometricCredentialId);
  const promoProducts = [...marketProducts, ...abcContents].slice(0, 8);
  const promoItems = promoProducts.length
    ? promoProducts.map((item) => ({
        title: item.title,
        label: item.category || (item.isSellable ? 'Market' : 'ABC'),
        image: item.coverURL || '/afrimarket.jpeg',
        route: getContentRoute(item),
        price: formatMarketPrice(item.villagePrice || item.price, item.currency)
      }))
    : fallbackPromos;
  const abcItems = abcContents.length ? abcContents.slice(0, 6) : fallbackAbc;
  const getActionLink = (action: QuickAction) => (
    action.requiresAuth && !user ? '/login' : action.route
  );
  const universalSearchItems = useMemo(() => {
    const moduleItems = ecosystemModules.map((module) => ({
      id: `module-${module.id}`,
      title: module.name,
      meta: module.promise,
      image: module.logo,
      route: module.route,
      type: 'App'
    }));
    const actionItems = quickActions.map((action) => ({
      id: `action-${action.label}`,
      title: action.label,
      meta: 'Action rapide',
      image: '',
      route: getActionLink(action),
      type: 'Action',
      state: action.requiresAuth && !user ? { next: action.route } : undefined
    }));
    const contentItems = [...marketProducts, ...abcContents].slice(0, 18).map((content) => ({
      id: `content-${content.id}`,
      title: content.title,
      meta: content.category || (content.isSellable ? 'Market' : 'ABC'),
      image: content.coverURL,
      route: getContentRoute(content),
      type: content.isSellable ? 'Produit' : 'Contenu'
    }));

    return [...moduleItems, ...actionItems, ...contentItems];
  }, [abcContents, marketProducts, user]);
  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];

    return universalSearchItems
      .filter((item) => `${item.title} ${item.meta} ${item.type}`.toLowerCase().includes(query))
      .slice(0, 6);
  }, [searchQuery, universalSearchItems]);
  const submitUniversalSearch = (event: FormEvent) => {
    event.preventDefault();
    const firstResult = searchResults[0];
    if (!firstResult) return;
    if ('state' in firstResult && firstResult.state) {
      navigate(firstResult.route, { state: firstResult.state });
      return;
    }
    navigate(firstResult.route);
  };
  const handleHomeScroll = (event: UIEvent<HTMLDivElement>) => {
    const nextScrollTop = event.currentTarget.scrollTop;
    const delta = nextScrollTop - lastHomeScrollTopRef.current;
    const now = window.performance.now();

    if (Math.abs(delta) < 10 || now < homeChromeLockUntilRef.current) {
      lastHomeScrollTopRef.current = nextScrollTop;
      return;
    }

    if (nextScrollTop <= 24) {
      homeScrollDirectionRef.current = 'up';
      homeChromeLockUntilRef.current = now + 320;
      setIsHomeChromeVisible(true);
    } else if (delta > 16 && nextScrollTop > 150 && homeScrollDirectionRef.current !== 'down') {
      homeScrollDirectionRef.current = 'down';
      homeChromeLockUntilRef.current = now + 320;
      setIsHomeChromeVisible(false);
    } else if (delta < -24 && homeScrollDirectionRef.current !== 'up') {
      homeScrollDirectionRef.current = 'up';
      homeChromeLockUntilRef.current = now + 320;
      setIsHomeChromeVisible(true);
    }

    lastHomeScrollTopRef.current = nextScrollTop;
  };
  const visibleFreelancers = useMemo(() => {
    if (!topFreelancers.length) return [];

    return Array.from({ length: Math.min(3, topFreelancers.length) }, (_, offset) => (
      topFreelancers[(activeFreelanceIndex + offset) % topFreelancers.length]
    ));
  }, [activeFreelanceIndex, topFreelancers]);
  const activeFreelance = visibleFreelancers[0];
  const activeStats = getEngagementStats(activeFreelance ? freelanceEngagements[activeFreelance.id] : undefined);
  const activeUserRating = activeFreelance && user
    ? Number(freelanceEngagements[activeFreelance.id]?.ratings?.[user.uid] || 0)
    : 0;
  const activeUserLiked = Boolean(activeFreelance && user && freelanceEngagements[activeFreelance.id]?.likes?.[user.uid]);
  const getContactChatRoute = (contact: TopFreelancer | SupplierProfile) => (
    `/chat?contact=${encodeURIComponent(contact.id)}&name=${encodeURIComponent(contact.name)}&status=${encodeURIComponent(`${contact.role} - ${contact.city}`)}&avatar=${encodeURIComponent(contact.image)}`
  );
  const moveFreelanceStack = () => {
    setActiveFreelanceIndex((current) => (
      topFreelancers.length ? (current + 1) % topFreelancers.length : 0
    ));
  };
  const handleShareFreelance = async (freelance: TopFreelancer) => {
    const text = `${freelance.name} - ${freelance.role} sur AfriZia`;

    try {
      if (navigator.share) {
        await navigator.share({ title: 'Freelance AfriZia', text, url: window.location.origin + '/ecosystem' });
        setFreelanceFeedback((current) => ({ ...current, [freelance.id]: 'Partage ouvert' }));
        return;
      }

      await navigator.clipboard?.writeText(text);
      setFreelanceFeedback((current) => ({ ...current, [freelance.id]: 'Lien copié' }));
    } catch (shareError) {
      setFreelanceFeedback((current) => ({
        ...current,
        [freelance.id]: getActionErrorMessage(shareError, 'Partage indisponible')
      }));
    }
  };
  const handleLikeFreelance = async (freelance: TopFreelancer) => {
    if (!user) {
      setFreelanceFeedback((current) => ({ ...current, [freelance.id]: 'Connecte-toi pour liker' }));
      return;
    }

    const likeRef = ref(realtimeDb, `freelanceEngagements/${freelance.id}/likes/${user.uid}`);
    const isLiked = Boolean(freelanceEngagements[freelance.id]?.likes?.[user.uid]);

    try {
      if (isLiked) {
        await remove(likeRef);
        setFreelanceFeedback((current) => ({ ...current, [freelance.id]: 'Like retiré' }));
        return;
      }

      await set(likeRef, true);
      setFreelanceFeedback((current) => ({ ...current, [freelance.id]: 'Like ajouté' }));
    } catch (likeError) {
      setFreelanceFeedback((current) => ({
        ...current,
        [freelance.id]: getActionErrorMessage(likeError, 'Like impossible')
      }));
    }
  };
  const handleRateFreelance = async (freelance: TopFreelancer, rating: number) => {
    if (!user) {
      setFreelanceFeedback((current) => ({ ...current, [freelance.id]: 'Connecte-toi pour noter' }));
      return;
    }

    try {
      await set(ref(realtimeDb, `freelanceEngagements/${freelance.id}/ratings/${user.uid}`), rating);
      setFreelanceFeedback((current) => ({ ...current, [freelance.id]: `${rating}/5 enregistre` }));
    } catch (ratingError) {
      setFreelanceFeedback((current) => ({
        ...current,
        [freelance.id]: getActionErrorMessage(ratingError, 'Note impossible')
      }));
    }
  };

  useEffect(() => {
    const usersRef = ref(realtimeDb, 'users');
    const unsubscribe = onValue(usersRef, (snapshot) => {
      const users = snapshot.val() as Record<string, Record<string, unknown>> | null;
      const freelancers = Object.entries(users || {})
        .map(([uid, rawProfile]) => normalizeFreelancer(uid, rawProfile))
        .filter((freelancer): freelancer is TopFreelancer => Boolean(freelancer))
        .sort((first, second) => second.score - first.score || first.name.localeCompare(second.name))
        .slice(0, 5);
      const nextSuppliers = Object.entries(users || {})
        .map(([uid, rawProfile]) => normalizeSupplier(uid, rawProfile))
        .filter((supplier): supplier is SupplierProfile => Boolean(supplier))
        .sort((first, second) => second.score - first.score || first.name.localeCompare(second.name))
        .slice(0, 8);

      setTopFreelancers(freelancers);
      setSuppliers(nextSuppliers);
      setActiveFreelanceIndex(0);
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    const engagementRef = ref(realtimeDb, 'freelanceEngagements');
    const unsubscribe = onValue(engagementRef, (snapshot) => {
      setFreelanceEngagements((snapshot.val() as Record<string, FreelanceEngagement> | null) || {});
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (topFreelancers.length < 2) return undefined;

    const timer = window.setInterval(moveFreelanceStack, 3200);
    return () => window.clearInterval(timer);
  }, [topFreelancers.length]);

  useEffect(() => {
    window.localStorage.setItem('afrisell:ecosystem-theme', isLightMode ? 'light' : 'dark');
    window.dispatchEvent(new Event('afrisell-theme-change'));
  }, [isLightMode]);

  useEffect(() => {
    setLiveKycStatus(normalizeKycStatus(profile?.kycStatus));
  }, [profile?.kycStatus]);

  useEffect(() => {
    if (!user) {
      setLiveKycStatus('none');
      setLatestRequestKycStatus('none');
      setShowWalletBalance(false);
      return undefined;
    }

    const unsubscribeUserKyc = onValue(ref(realtimeDb, `users/${user.uid}/kycStatus`), (snapshot) => {
      setLiveKycStatus(normalizeKycStatus(snapshot.val()));
    });
    const unsubscribeRequests = onValue(ref(realtimeDb, `kycRequests/${user.uid}`), (snapshot) => {
      setLatestRequestKycStatus(getLatestKycRequestStatus(snapshot.val()));
    });

    return () => {
      unsubscribeUserKyc();
      unsubscribeRequests();
    };
  }, [user]);

  useEffect(() => {
    setShowWalletBalance(false);
    setWalletPinInput('');
    setWalletSecurityStatus('');
  }, [user?.uid]);

  useEffect(() => {
    if (!user) return;

    const savedSettings = window.localStorage.getItem(settingsKey(user.uid));
    if (savedSettings) {
      try {
        const parsed = JSON.parse(savedSettings) as { account?: WalletSecuritySettings };
        setWalletSecuritySettings({
          pinEnabled: Boolean(parsed.account?.pinEnabled),
          pinHash: parsed.account?.pinHash,
          biometricEnabled: Boolean(parsed.account?.biometricEnabled),
          biometricCredentialId: parsed.account?.biometricCredentialId || window.localStorage.getItem(credentialKey(user.uid)) || undefined
        });
      } catch {
        // Remote settings remain the fallback.
      }
    }

    void get(ref(realtimeDb, `userSettings/${user.uid}`)).then((snapshot) => {
      if (!snapshot.exists()) return;
      const remote = snapshot.val() as { account?: WalletSecuritySettings };
      setWalletSecuritySettings((current) => ({
        ...current,
        pinEnabled: Boolean(remote.account?.pinEnabled),
        pinHash: remote.account?.pinHash,
        biometricEnabled: Boolean(remote.account?.biometricEnabled),
        biometricCredentialId: remote.account?.biometricCredentialId || current.biometricCredentialId
      }));
    }).catch(() => undefined);
  }, [user]);

  const requestWalletUnlock = () => {
    if (!user) {
      navigate('/login', { state: { next: '/ecosystem' } });
      return;
    }
    if (!isAfriSpayActive) {
      navigate('/wallet');
      return;
    }
    if (showWalletBalance) {
      setShowWalletBalance(false);
      setWalletSecurityStatus('');
      return;
    }
    if (!hasWalletPin) {
      navigate('/wallet/securiser');
      return;
    }
    setWalletSecurityStatus('Entre ton PIN ou utilise la biométrie.');
  };

  const resetHomeWalletSheet = () => {
    setHomeWalletAction(null);
    setHomeWalletStep('amount');
    setHomeWalletAmount('');
    setHomeWalletRecipient('');
    setHomeWalletStatus('');
    setHomeWalletBusy(false);
  };

  const openHomeWalletAction = (action: HomeWalletAction) => {
    if (!user) {
      navigate('/login', { state: { next: '/ecosystem' } });
      return;
    }

    if (!isAfriSpayActive) {
      navigate('/wallet');
      return;
    }

    if (!action.type) {
      navigate(action.icon === 'scan' ? '/scan' : '/wallet?action=collect');
      return;
    }

    setHomeWalletAction(action);
    setHomeWalletStep('amount');
    setHomeWalletAmount('');
    setHomeWalletRecipient('');
    setHomeWalletStatus('');
  };

  const submitHomeWalletStep = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!homeWalletAction?.type || !user) return;

    const amount = Number(homeWalletAmount);
    const operationCurrency = homeWalletAction.type === 'transfer' ? currency : (currency === 'USD' || currency === 'CDF' ? currency : 'CDF');
    if (homeWalletStep === 'amount') {
      if (!Number.isFinite(amount) || amount <= 0) {
        setHomeWalletStatus('Montant invalide.');
        return;
      }
      setHomeWalletStatus('');
      setHomeWalletStep('recipient');
      return;
    }

    if (homeWalletStep === 'recipient') {
      if (!homeWalletRecipient.trim()) {
        setHomeWalletStatus(homeWalletAction.type === 'transfer' ? 'Wallet bénéficiaire requis.' : 'Numéro Mobile Money requis.');
        return;
      }
      setHomeWalletStatus('');
      setHomeWalletStep('confirm');
      return;
    }

    setHomeWalletBusy(true);
    setHomeWalletStatus('');

    try {
      const internalRef = `AFRISPAY-${homeWalletAction.type.toUpperCase()}-${user.uid.slice(0, 6)}-${Date.now()}`;
      const result = await executeWalletOperation({
        user,
        type: homeWalletAction.type,
        amount,
        currency: operationCurrency,
        phoneOrRecipient: homeWalletRecipient,
        accountNumber: wallet?.accountNumber,
        note: internalRef
      });

      setHomeWalletStatus(
        result.status === 'pending_operator'
          ? 'Demande envoyée. Confirmation opérateur en attente.'
          : result.status === 'confirmed'
            ? 'Opération confirmée.'
            : result.status === 'refunded'
              ? 'Opération refusée. Montant remboursé.'
              : 'Opération refusée.'
      );
      window.setTimeout(resetHomeWalletSheet, result.status === 'pending_operator' ? 1800 : 1400);
    } catch (operationError) {
      setHomeWalletStatus(operationError instanceof Error ? operationError.message : 'Opération ZikPay impossible.');
    } finally {
      setHomeWalletBusy(false);
    }
  };

  const unlockWalletWithPin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!walletSecuritySettings.pinHash) {
      setWalletSecurityStatus('PIN ZikPay non configuré.');
      return;
    }
    const pinHash = await hashPin(walletPinInput);
    if (pinHash !== walletSecuritySettings.pinHash) {
      setWalletSecurityStatus('PIN incorrect.');
      return;
    }
    setWalletPinInput('');
    setShowWalletBalance(true);
    setWalletSecurityStatus('');
  };

  const unlockWalletWithBiometric = async () => {
    if (!walletSecuritySettings.biometricCredentialId || !navigator.credentials?.get) {
      setWalletSecurityStatus('Biométrie non configurée.');
      return;
    }

    try {
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          allowCredentials: [{
            id: base64UrlToArrayBuffer(walletSecuritySettings.biometricCredentialId),
            type: 'public-key'
          }],
          userVerification: 'required',
          timeout: 60000
        }
      });
      if (!credential) throw new Error('Biométrie refusée.');
      setShowWalletBalance(true);
      setWalletSecurityStatus('');
    } catch {
      setWalletSecurityStatus('Vérification biométrie annulée ou refusée.');
    }
  };

  return (
    <main className={`ecosystem-home flex h-full min-h-0 flex-col overflow-hidden bg-[#050705] text-white ${isLightMode ? 'ecosystem-light' : ''}`}>
      <div
        data-home-scroll
        onScroll={handleHomeScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-7 pt-2 scrollbar-hide"
        style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
      >
      <div className="relative z-40 shrink-0 pb-1 pt-2">
      <header className="eco-header flex items-center gap-2 px-4">
        <Link to="/ecosystem" className="flex min-w-0 flex-1 items-center gap-1.5" aria-label="AfriZia">
          <img decoding="async" src={AFRIZIA_ICON_TRANSPARENT} alt="" className="h-10 w-10 shrink-0 object-contain" />
          <img decoding="async" src={AFRIZIA_NAME_LOGO} alt="AfriZia" className="ecosystem-name-logo h-[26px] w-auto shrink-0 object-contain" />
        </Link>
        <button
          type="button"
          onClick={() => {
            setHomeSearchOpen((current) => !current);
            if (homeSearchOpen) setSearchQuery('');
          }}
          className={cn('eco-round-btn', homeSearchOpen && 'is-on')}
          aria-label="Rechercher"
        >
          <Search size={19} strokeWidth={2.2} />
        </button>
        <Link to="/notifications" className="eco-round-btn relative" aria-label={unreadNotifications ? `Notifications, ${unreadNotifications} non lues` : 'Notifications'}>
          <Bell size={19} strokeWidth={2.2} />
          {unreadNotifications > 0 && <span className="eco-notif-badge">{unreadNotifications > 9 ? '9+' : unreadNotifications}</span>}
        </Link>
        <Link to="/profile" className="eco-avatar" aria-label="Mon profil">
          {profile?.photoURL ? <img decoding="async" src={profile.photoURL} alt="" /> : userInitials}
        </Link>
      </header>

      {homeSearchOpen && (
      <section className="mt-3 shrink-0 px-4">
        <form onSubmit={submitUniversalSearch} className="relative">
          <label className="ecosystem-search-bar flex h-11 items-center gap-3 rounded-[1.15rem] border border-white/10 bg-white/[0.05] px-3.5 shadow-[0_10px_24px_rgba(0,0,0,0.18)]">
            <AfriZiaIcon name="search" size={17} className="shrink-0 text-[#15EA3E]" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Chercher produits, emploi, médecins..."
              className="h-full min-w-0 flex-1 bg-transparent text-xs font-bold text-white outline-none placeholder:text-white/38"
            />
            <button
              type="submit"
              disabled={!searchResults.length}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#15EA3E] text-black disabled:bg-white/10 disabled:text-white/30"
              aria-label="Lancer la recherche"
            >
              <AfriZiaIcon name="arrow" size={14} />
            </button>
          </label>

          {searchResults.length > 0 && (
            <div className="absolute left-0 right-0 top-[48px] z-40 overflow-hidden rounded-[1.25rem] border border-white/10 bg-[#070A07]/96 p-2 shadow-[0_18px_44px_rgba(0,0,0,0.42)] backdrop-blur-xl">
              {searchResults.map((item) => (
                <Link
                  key={item.id}
                  to={item.route}
                  state={'state' in item ? item.state : undefined}
                  onClick={() => setSearchQuery('')}
                  className="flex items-center gap-3 rounded-2xl p-2.5 active:scale-[0.99]"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.05] text-[#15EA3E]">
                    {item.image ? (
                      <img loading="lazy" decoding="async" src={item.image} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <AfriZiaIcon name="search" size={15} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-black text-white">{item.title}</span>
                    <span className="mt-0.5 block truncate text-[10px] font-bold text-white/45">{item.type} - {item.meta}</span>
                  </span>
                  <AfriZiaIcon name="arrow" size={13} className="text-[#15EA3E]" />
                </Link>
              ))}
            </div>
          )}
        </form>
      </section>
      )}

      <section className="mt-5 px-4">
        <h1 className="eco-greeting">{timeGreeting}, {firstName}.</h1>
        <p className="eco-greeting-sub mt-1">Que voulez-vous faire ?</p>
      </section>

      <section className="mt-4 px-4">
        <div className="grid grid-cols-[1.62fr_1fr] gap-2.5">
          <div
            role="link"
            tabIndex={0}
            onClick={() => navigate(user ? '/wallet' : '/login', !user ? { state: { next: '/wallet' } } : undefined)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') navigate(user ? '/wallet' : '/login', !user ? { state: { next: '/wallet' } } : undefined);
            }}
            className={cn('eco-pay-card row-span-2', !isAfriSpayActive && 'is-inactive')}
          >
            <span className="eco-pay-rings" aria-hidden="true" />
            <span className="relative z-10 flex items-start gap-1.5">
              <span className="eco-pay-logo">a$</span>
              <span className="min-w-0 flex-1">
                <span className="eco-pay-name">afrisPay</span>
                <span className="eco-pay-state"><span className="eco-pay-dot" />{isAfriSpayActive ? 'Activé' : 'Non activé'}</span>
              </span>
              <Nfc size={14} className="eco-pay-nfc mt-1 shrink-0" />
              <span className="eco-pay-chip" aria-hidden="true" />
            </span>
            <span className="eco-pay-label relative z-10 mt-3 block">{isAfriSpayActive ? 'Solde afrisPay' : 'ID/KYC requis'}</span>
            <span className="relative z-10 mt-1 flex items-center gap-2">
              <span className="eco-pay-balance truncate">{isAfriSpayActive && showWalletBalance ? walletLabel : '••••••'}</span>
              {!(isAfriSpayActive && showWalletBalance) && <span className="eco-pay-currency">{currency || 'FC'}</span>}
              {isAfriSpayActive && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    requestWalletUnlock();
                  }}
                  className="eco-pay-eye"
                  aria-label={showWalletBalance ? 'Masquer le solde' : 'Afficher le solde'}
                >
                  {showWalletBalance ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              )}
            </span>
            <span className="relative z-10 mt-auto flex items-end justify-between gap-2 pt-2">
              <span className="eco-pay-number">•••• {(accountLabel || '').replace(/\D/g, '').slice(-4) || '0000'}</span>
              <span className="flex flex-col items-end leading-none">
                <span className="eco-pay-spay">SPAY.</span>
                <span className="eco-pay-virtual">Virtual</span>
              </span>
            </span>
          </div>
          <button type="button" onClick={() => openHomeWalletAction(afriSpayHomeActions[2])} className="eco-tile is-green">
            <Send size={19} strokeWidth={2.2} />
            <span>Envoyer</span>
          </button>
          <button type="button" onClick={() => openHomeWalletAction(afriSpayHomeActions[3])} className="eco-tile is-dark">
            <ScanLine size={19} strokeWidth={2.2} />
            <span>Scanner</span>
          </button>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          {[
            { action: afriSpayHomeActions[0], Icon: ArrowDownToLine },
            { action: afriSpayHomeActions[1], Icon: ArrowUpFromLine },
            { action: afriSpayHomeActions[4], Icon: Banknote }
          ].map(({ action, Icon }) => (
            <button key={action.label} type="button" onClick={() => openHomeWalletAction(action)} className="eco-pill">
              <Icon size={16} strokeWidth={2.2} />
              <span>{action.label}</span>
            </button>
          ))}
        </div>
        {isAfriSpayActive && walletSecurityStatus && !showWalletBalance && (
          <div className="mx-auto mt-2 w-full rounded-xl border border-white/10 bg-black/35 p-2.5">
            <form onSubmit={unlockWalletWithPin} className="flex items-center gap-1.5">
              <input
                value={walletPinInput}
                onChange={(event) => setWalletPinInput(event.target.value.replace(/[^\d]/g, '').slice(0, 8))}
                inputMode="numeric"
                type="password"
                placeholder="PIN ZikPay"
                className="h-8 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/50 px-3 text-[11px] font-bold text-white outline-none placeholder:text-white/28 focus:border-[#15EA3E]/50"
              />
              <button type="submit" disabled={!hasWalletPin} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#15EA3E] text-black disabled:bg-white/10 disabled:text-white/30" aria-label="Valider le PIN">
                <AfriZiaIcon name="check" size={13} />
              </button>
              <button type="button" onClick={unlockWalletWithBiometric} disabled={!canUseBiometric} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.055] text-[#15EA3E] disabled:text-white/25" aria-label="Déverrouiller avec la biométrie">
                <AfriZiaIcon name="shield" size={13} />
              </button>
            </form>
            <p className="mt-1.5 text-[9px] font-semibold text-white/40">{walletSecurityStatus}</p>
          </div>
        )}
      </section>
      </div>

      <section className="mt-4 px-4">
        <div className="grid grid-cols-[1.9fr_1fr] gap-2.5">
          <Link to="/med" className="eco-module-card is-health">
            <HeartPulse size={24} strokeWidth={2.1} className="eco-module-icon" />
            <svg className="eco-health-art" viewBox="0 0 120 110" fill="none" aria-hidden="true">
              <path d="M60 100S10 70 10 36C10 20 22 9 37 9c10 0 18 5 23 13 5-8 13-13 23-13 15 0 27 11 27 27 0 34-50 64-50 64Z" stroke="currentColor" strokeWidth="9" strokeLinejoin="round" />
              <path d="M24 50h22l8-14 12 26 8-12h22" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="relative z-10 mt-auto">
              <span className="eco-module-title">ZikAfya</span>
              <span className="eco-module-sub">Médecin en ligne</span>
            </span>
          </Link>
          <button type="button" onClick={() => showComingSoon('Le module Urgences')} className="eco-module-card is-urgent">
            <Siren size={26} strokeWidth={2.1} className="eco-module-icon" />
            <span className="eco-module-title mt-auto">Urgences</span>
          </button>
        </div>
        <div className="mt-2.5 grid grid-cols-[1fr_1.9fr] gap-2.5">
          <Link to="/offers/restauration" className="eco-module-card is-plain">
            <Utensils size={26} strokeWidth={2.1} className="eco-module-icon" />
            <span className="eco-module-title mt-auto">ZikFood</span>
          </Link>
          <Link to="/zandofy" className="eco-module-card is-dark">
            <span className="flex items-start justify-between gap-2">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="eco-module-icon" aria-hidden="true">
                <path d="M5 8h14l-1 12H6L5 8Z" />
                <path d="M9 8V6a3 3 0 0 1 6 0v2" />
                <path d="m9.5 14 2 2 3.5-3.5" />
              </svg>
              <span
                role="link"
                tabIndex={0}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  navigate('/promos');
                }}
                className="eco-promo-pill"
              >
                Promo {promoCount}
              </span>
            </span>
            <span className="mt-auto">
              <span className="eco-module-title">WeZandofy</span>
              <span className="eco-module-sub">{villageCount} village{villageCount > 1 ? 's' : ''} actif{villageCount > 1 ? 's' : ''}</span>
            </span>
          </Link>
        </div>
      </section>

      <section className="mt-4 px-4">
        <div className="grid grid-cols-6 gap-x-1.5 gap-y-3">
          {gridModules.map((module) => {
            const Icon = module.icon;
            const content = (
              <>
                <span className="eco-mini-tile">
                  {module.image ? <img decoding="async" src={module.image} alt="" className="h-7 w-7 object-contain" /> : Icon ? <Icon size={21} strokeWidth={2.1} /> : null}
                </span>
                <span className="eco-mini-label">{module.label}</span>
              </>
            );
            return module.route ? (
              <Link key={module.label} to={module.route} className="flex min-w-0 flex-col items-center gap-1.5 active:scale-[0.97]">
                {content}
              </Link>
            ) : (
              <button key={module.label} type="button" onClick={() => showComingSoon(module.comingSoon)} className="flex min-w-0 flex-col items-center gap-1.5 active:scale-[0.97]">
                {content}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-4 px-4">
        <div className="scrollbar-hide flex gap-2 overflow-x-auto">
          {mySpaceLinks.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                to={user ? item.route : '/login'}
                state={!user ? { next: item.route } : undefined}
                className="ecosystem-space-link flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-[10.5px] font-black text-white/80"
              >
                <Icon size={14} className="text-[#15EA3E]" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mt-3 px-4">
        <div className="ecosystem-discovery-card rounded-[1.5rem] border border-white/10 bg-white/[0.035] p-3">
          <div className="scrollbar-hide flex gap-2 overflow-x-auto">
            {([
              ['requests', 'Demandes'],
              ['nearby', 'Nouveautés autour de moi'],
              ['trending', 'Produits/services tendances']
            ] as Array<[DiscoveryTab, string]>).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDiscoveryTab(id)}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1.5 text-[10px] font-black',
                  discoveryTab === id ? 'border-[#15EA3E] bg-[#15EA3E] text-black' : 'border-white/12 text-white/65'
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {discoveryItems.length ? (
            <div className="scrollbar-hide mt-3 flex gap-2.5 overflow-x-auto pb-1">
              {discoveryItems.map((item) => (
                <Link key={item.id} to={getContentRoute(item)} className="w-[31%] min-w-[104px] shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-black/30">
                  <img loading="lazy" decoding="async" src={item.coverURL || '/afrimarket.jpeg'} alt="" className="h-24 w-full object-cover" />
                  <span className="block p-2">
                    <span className="block truncate text-[10.5px] font-black text-white">{item.title}</span>
                    <span className="mt-0.5 block truncate text-[9.5px] font-bold text-[#15EA3E]">{formatMarketPrice(item.villagePrice || item.price, item.currency) || item.offerModule || item.category}</span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-2xl border border-dashed border-white/12 p-4 text-center text-[11px] font-semibold text-white/45">
              {discoveryTab === 'requests' ? 'Aucune demande publiée pour le moment.' : 'Rien à afficher pour le moment.'}
            </p>
          )}
        </div>
      </section>

      <section className="px-4 pt-4">
        <Link
          to="/promos"
          className="ecosystem-promo-card relative mt-3 block overflow-hidden rounded-[1.45rem] border border-[#15EA3E]/22 bg-[#071007] p-3 shadow-[0_16px_38px_rgba(0,0,0,0.32)] active:scale-[0.99]"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_86%_12%,rgba(21,234,62,0.26),transparent_30%),linear-gradient(135deg,rgba(255,255,255,0.075),transparent_44%)]" />
          <div className="absolute -right-5 bottom-0 flex -space-x-5 opacity-95">
            <img loading="lazy" decoding="async" src="/portrait-woman-working-dried-flowers-shop.jpg" alt="" className="h-24 w-20 rotate-[-7deg] rounded-[1.3rem] border border-white/10 object-cover shadow-2xl" />
            <img loading="lazy" decoding="async" src="/afrimarket.jpeg" alt="" className="h-24 w-20 rotate-[7deg] rounded-[1.3rem] border border-white/10 object-cover shadow-2xl" />
          </div>
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="min-w-0 max-w-[68%]">
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-[#15EA3E] px-2 py-0.5 text-[8px] font-black uppercase tracking-wider text-black">Promo</span>
                <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[8px] font-black uppercase tracking-wider text-white/55">Tout module</span>
              </div>
              <h2 className="mt-2 truncate text-lg font-black leading-tight text-white">Offres en réduction</h2>
              <p className="mt-1 line-clamp-2 text-[10px] font-semibold leading-snug text-white/48">
                Produits, services, cours, santé, transport et vitrines en promotion.
              </p>
            </div>
            <span className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#15EA3E] text-black shadow-[0_10px_22px_rgba(21,234,62,0.25)]">
              <AfriZiaIcon name="arrow" size={16} />
            </span>
          </div>
        </Link>
      </section>

      <section className="px-4">
        <div className="ecosystem-motion-card relative mt-4 overflow-hidden rounded-[1.6rem] border border-[#15EA3E]/20 bg-[#0A0F0A] p-4 shadow-[0_18px_42px_rgba(0,0,0,0.34)]">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_20%,rgba(21,234,62,0.18),transparent_30%),linear-gradient(135deg,rgba(255,255,255,0.07),transparent_42%)]" />
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[9px] font-black uppercase tracking-[0.22em] text-[#15EA3E]">Aujourd’hui</p>
                <h2 className="mt-1 text-xl font-black leading-tight">Vitrines, Stands et Villages en mouvement</h2>
              </div>
              <Link to="/market" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#15EA3E] text-black">
                <AfriZiaIcon name="arrow" size={17} />
              </Link>
            </div>

            <div className="mt-4 overflow-hidden">
              <div className="afrisell-promo-marquee flex w-max gap-3">
                {[...promoItems, ...promoItems].map((item, index) => (
                  <Link
                    key={`${item.title}-${index}`}
                    to={item.route}
                    className="flex w-[210px] shrink-0 items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-2.5"
                  >
                    <img loading="lazy" decoding="async" src={item.image} alt="" className="h-14 w-14 rounded-xl object-cover" />
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-black">{item.title}</span>
                      <span className="mt-1 flex items-center gap-2 text-[10px] font-bold text-white/45">
                        <span className="rounded-full bg-[#15EA3E]/12 px-2 py-0.5 text-[#15EA3E]">{item.label}</span>
                        {'price' in item && item.price ? <span>{item.price}</span> : null}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between px-4">
          <h2 className="text-xs font-black uppercase tracking-[0.2em] text-white/52">Vitrines ABC</h2>
          <Link to="/feed" className="text-[10px] font-black text-[#15EA3E]">Voir le flux</Link>
        </div>

        <div className="scrollbar-hide flex gap-3 overflow-x-auto px-4 pb-1">
          {abcItems.map((item) => {
            const isLiveContent = 'media' in item;
            const media = isLiveContent ? item.media?.[0] : undefined;
            const route = isLiveContent ? getContentRoute(item) : item.route;
            const coverURL = isLiveContent ? item.coverURL : item.coverURL;
            const isVideo = isLiveContent ? media?.resourceType === 'video' : item.format === 'video';

            return (
              <Link key={item.id} to={route} className="ecosystem-media-card relative h-[210px] w-[136px] shrink-0 overflow-hidden rounded-[1.35rem] border border-white/10 bg-white/[0.04] active:scale-[0.98]">
                {isVideo && media?.secureUrl ? (
                  (getVideoPosterURL(media.secureUrl)
                    ? <img src={getVideoPosterURL(media.secureUrl)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    : <video src={media.secureUrl} className="h-full w-full object-cover" muted playsInline preload="metadata" />)
                ) : (
                  <img loading="lazy" decoding="async" src={coverURL || '/biashara.jpeg'} alt="" className="h-full w-full object-cover" />
                )}
                <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_35%,rgba(0,0,0,0.86))]" />
                <div className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/45 px-2 py-1 backdrop-blur">
                  <AfriZiaIcon name={isVideo ? 'video' : 'market'} size={12} className="text-[#15EA3E]" />
                  <span className="text-[8px] font-black uppercase tracking-[0.12em] text-white/72">{isVideo ? 'Vidéo' : 'Photo'}</span>
                </div>
                <div className="absolute inset-x-0 bottom-0 p-3">
                  <h3 className="line-clamp-2 text-xs font-black leading-tight">{item.title}</h3>
                  <p className="mt-1 line-clamp-2 text-[10px] font-semibold leading-snug text-white/52">{item.description}</p>
                  {isLiveContent && item.isSellable ? (
                    <p className="mt-2 w-max rounded-full bg-[#15EA3E] px-2 py-1 text-[9px] font-black text-black">
                      {formatMarketPrice(item.villagePrice || item.price, item.currency) || 'Voir prix'}
                    </p>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mt-6 px-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-black uppercase tracking-[0.2em] text-white/52">Stands populaires</h2>
          <Link to="/market" className="text-[10px] font-black text-[#15EA3E]">Ouvrir</Link>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {(marketProducts.length ? marketProducts.slice(0, 4) : promoItems.slice(0, 4)).map((item, index) => {
            const isProduct = 'id' in item;
            const route = isProduct ? `/market/${item.id}` : item.route;
            const image = isProduct ? item.coverURL : item.image;
            const title = isProduct ? item.title : item.title;
            const price = isProduct ? formatMarketPrice(item.villagePrice || item.price, item.currency) : ('price' in item ? item.price : '');

            return (
              <Link key={`${title}-${index}`} to={route} className="ecosystem-product-card overflow-hidden rounded-[1.25rem] border border-white/10 bg-white/[0.04] active:scale-[0.98]">
                <img loading="lazy" decoding="async" src={image || '/afrimarket.jpeg'} alt="" className="h-24 w-full object-cover" />
                <div className="p-3">
                  <h3 className="truncate text-xs font-black">{title}</h3>
                  <p className="mt-1 text-[10px] font-bold text-[#15EA3E]">{price || 'Découvrir'}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {topFreelancers.length > 0 && (
      <section className="mt-6 px-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-black uppercase tracking-[0.2em] text-white/52">Top freelances</h2>
          <span className="text-[10px] font-black text-[#15EA3E]">{topFreelancers.length} réel{topFreelancers.length > 1 ? 's' : ''}</span>
        </div>

        <div className="ecosystem-freelance-panel relative overflow-hidden rounded-[1.25rem] border border-white/10 bg-white/[0.035] p-2.5">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_12%,rgba(21,234,62,0.16),transparent_34%)]" />

          <div className="relative grid grid-cols-2 gap-2">
            {visibleFreelancers.slice(0, 2).map((freelance, offset) => {
              const stats = getEngagementStats(freelanceEngagements[freelance.id]);
              const isActive = freelance.id === activeFreelance?.id;

              return (
                <Link
                  key={freelance.id}
                  to={`/u/${freelance.id}`}
                  onClick={() => setActiveFreelanceIndex((activeFreelanceIndex + offset) % topFreelancers.length)}
                  className={`relative h-[126px] overflow-hidden rounded-[1rem] border text-left shadow-[0_12px_24px_rgba(0,0,0,0.28)] transition-all ${
                    isActive ? 'border-[#15EA3E]/55' : 'border-white/10'
                  }`}
                >
                  <img loading="lazy" decoding="async" src={freelance.image} alt={freelance.name} className="h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_30%,rgba(0,0,0,0.92))]" />
                  <span className="absolute left-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-[#15EA3E] px-1.5 py-0.5 text-[8px] font-black text-black">
                    <AfriZiaIcon name="heart" size={9} className="fill-current" />
                    {formatCompactCount(stats.likes)}
                  </span>
                  <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-black/60 px-1.5 py-0.5 text-[8px] font-black text-white">
                    <AfriZiaIcon name="star" size={9} className="fill-current text-[#FFD84D]" />
                    {stats.ratingCount ? stats.ratingAverage.toFixed(1) : freelance.rating}
                  </span>
                  <span className="absolute inset-x-0 bottom-0 p-2">
                    <span className="block truncate text-xs font-black text-white">{freelance.name}</span>
                    <span className="mt-0.5 block truncate text-[8px] font-bold text-[#15EA3E]">{freelance.role}</span>
                  </span>
                </Link>
              );
            })}
          </div>

          {activeFreelance && (
            <div className="relative z-10 mt-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-[9px] font-black text-white/62">
                  <AfriZiaIcon name="star" size={11} className="fill-current text-[#FFD84D]" />
                  <span>{activeStats.ratingCount ? activeStats.ratingAverage.toFixed(1) : '0.0'}</span>
                  <span>{formatCompactCount(activeStats.ratingCount)} notes</span>
                </div>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((rating) => (
                    <button
                      key={rating}
                      type="button"
                      onClick={() => void handleRateFreelance(activeFreelance, rating)}
                      className="flex h-6 w-6 items-center justify-center active:scale-[0.94]"
                      aria-label={`Noter ${rating} etoile${rating > 1 ? 's' : ''}`}
                    >
                      <AfriZiaIcon
                        name="star"
                        size={13}
                        className={rating <= activeUserRating ? 'fill-current text-[#FFD84D]' : 'text-white/28'}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-2 grid grid-cols-5 gap-1.5">
                <button type="button" onClick={moveFreelanceStack} className="flex h-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-white/60" aria-label="Profil suivant" title="Profil suivant">
                  <AfriZiaIcon name="arrow" size={13} />
                </button>
                <Link to={user ? getContactChatRoute(activeFreelance) : '/login'} state={!user ? { next: getContactChatRoute(activeFreelance) } : undefined} className="flex h-8 items-center justify-center rounded-xl bg-[#15EA3E] text-black" aria-label="Contacter" title="Contacter">
                  <AfriZiaIcon name="chat" size={13} />
                </Link>
                <button type="button" onClick={() => void handleLikeFreelance(activeFreelance)} className={`flex h-8 items-center justify-center rounded-xl border ${activeUserLiked ? 'border-[#15EA3E] bg-[#15EA3E] text-black' : 'border-[#15EA3E]/30 bg-[#15EA3E]/10 text-[#15EA3E]'}`} aria-label="Liker" title="Liker">
                  <AfriZiaIcon name="heart" size={13} className={activeUserLiked ? 'fill-current' : ''} />
                </button>
                <button type="button" onClick={() => void handleShareFreelance(activeFreelance)} className="flex h-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-white/70" aria-label="Partager" title="Partager">
                  <AfriZiaIcon name="share" size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFreelanceFeedback((current) => ({ ...current, [activeFreelance.id]: 'Recommandé' }));
                    moveFreelanceStack();
                  }}
                  className="flex h-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-white/70"
                  aria-label="Recommandér"
                  title="Recommandér"
                >
                  <AfriZiaIcon name="follow" size={13} />
                </button>
              </div>

              {freelanceFeedback[activeFreelance.id] && (
                <p className="mt-1.5 rounded-xl bg-[#15EA3E]/10 px-2 py-1 text-center text-[9px] font-black uppercase tracking-wider text-[#15EA3E]">
                  {freelanceFeedback[activeFreelance.id]}
                </p>
              )}
            </div>
          )}
        </div>
      </section>
      )}

      {suppliers.length > 0 && (
        <section className="mt-6 px-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-[0.2em] text-white/52">Découvrez nos fournisseurs</h2>
            <span className="text-[10px] font-black text-[#15EA3E]">{suppliers.length} réel{suppliers.length > 1 ? 's' : ''}</span>
          </div>

          <div className="scrollbar-hide flex gap-3 overflow-x-auto pb-1">
            {suppliers.map((supplier) => {
              const chatRoute = getContactChatRoute(supplier);

              return (
                <article
                  key={supplier.id}
                  className="ecosystem-supplier-card w-[154px] shrink-0 overflow-hidden rounded-[1.2rem] border border-white/10 bg-white/[0.04]"
                >
                  <Link to={`/u/${supplier.id}`} className="relative block h-24">
                    <img loading="lazy" decoding="async" src={supplier.image} alt={supplier.name} className="h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_36%,rgba(0,0,0,0.82))]" />
                    <span className="absolute left-2 top-2 rounded-full bg-[#15EA3E] px-2 py-0.5 text-[8px] font-black uppercase tracking-wider text-black">
                      Fournisseur
                    </span>
                    <div className="absolute inset-x-0 bottom-0 p-2">
                      <h3 className="truncate text-xs font-black">{supplier.name}</h3>
                      <p className="mt-0.5 truncate text-[9px] font-bold text-[#15EA3E]">{supplier.role}</p>
                    </div>
                  </Link>

                  <div className="p-2">
                    <p className="line-clamp-2 min-h-[28px] text-[10px] font-semibold leading-snug text-white/48">
                      {supplier.skill}
                    </p>
                    <Link
                      to={user ? chatRoute : '/login'}
                      state={!user ? { next: chatRoute } : undefined}
                      className="mt-2 flex h-8 items-center justify-center gap-1.5 rounded-xl bg-[#15EA3E] text-[9px] font-black uppercase tracking-wider text-black active:scale-[0.98]"
                    >
                      <AfriZiaIcon name="chat" size={12} />
                      Contacter
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
      </div>

      {homeWalletAction?.type && (
        <div className="absolute inset-0 z-[80] flex items-end bg-black/54 px-3 pb-4 backdrop-blur-sm" onClick={resetHomeWalletSheet}>
          <form
            onSubmit={submitHomeWalletStep}
            onClick={(event) => event.stopPropagation()}
            className="w-full overflow-hidden rounded-[1.65rem] border border-[#15EA3E]/24 bg-[#050805] p-4 text-white shadow-[0_-18px_56px_rgba(0,0,0,0.55)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[9px] font-black uppercase tracking-[0.22em] text-[#15EA3E]">ZikPay</p>
                <h2 className="mt-1 text-lg font-black">{homeWalletAction.label}</h2>
                <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/45">
                  {homeWalletStep === 'amount'
                    ? 'Entre le montant de l’opération.'
                    : homeWalletStep === 'recipient'
                      ? homeWalletAction.type === 'transfer'
                        ? 'Entre le wallet interne au format uid:bénéficiaire.'
                        : 'Entre le numéro Mobile Money.'
                      : 'Vérifie puis confirme l’opération.'}
                </p>
              </div>
              <button type="button" onClick={resetHomeWalletSheet} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.055] text-white/55" aria-label="Fermer">
                <AfriZiaIcon name="close" size={16} />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              {['amount', 'recipient', 'confirm'].map((step, index) => (
                <div key={step} className={cn(
                  'h-1.5 rounded-full',
                  ['amount', 'recipient', 'confirm'].indexOf(homeWalletStep) >= index ? 'bg-[#15EA3E]' : 'bg-white/10'
                )} />
              ))}
            </div>

            {homeWalletStep === 'amount' && (
              <label className="mt-4 block">
                <span className="text-[10px] font-black uppercase tracking-[0.18em] text-white/40">Montant</span>
                <div className="mt-2 flex h-14 items-center gap-2 rounded-2xl border border-white/10 bg-black px-4 focus-within:border-[#15EA3E]/50">
                  <input
                    value={homeWalletAmount}
                    onChange={(event) => setHomeWalletAmount(event.target.value)}
                    inputMode="decimal"
                    placeholder="0"
                    className="min-w-0 flex-1 bg-transparent text-xl font-black text-white outline-none placeholder:text-white/20"
                  />
                  <span className="rounded-xl bg-[#15EA3E]/10 px-2.5 py-1 text-xs font-black text-[#15EA3E]">
                    {homeWalletAction.type === 'transfer' ? currency : (currency === 'USD' || currency === 'CDF' ? currency : 'CDF')}
                  </span>
                </div>
              </label>
            )}

            {homeWalletStep === 'recipient' && (
              <label className="mt-4 block">
                <span className="text-[10px] font-black uppercase tracking-[0.18em] text-white/40">
                  {homeWalletAction.type === 'transfer' ? 'Wallet bénéficiaire' : 'Numéro Mobile Money'}
                </span>
                <div className="mt-2 flex h-14 items-center gap-2 rounded-2xl border border-white/10 bg-black px-4 focus-within:border-[#15EA3E]/50">
                  <AfriZiaIcon name={homeWalletAction.type === 'transfer' ? 'profile' : 'phone'} size={17} className="text-[#15EA3E]" />
                  <input
                    value={homeWalletRecipient}
                    onChange={(event) => setHomeWalletRecipient(event.target.value)}
                    inputMode={homeWalletAction.type === 'transfer' ? 'text' : 'tel'}
                    placeholder={homeWalletAction.type === 'transfer' ? 'uid:bénéficiaire' : '0997654321'}
                    className="min-w-0 flex-1 bg-transparent text-sm font-bold text-white outline-none placeholder:text-white/24"
                  />
                </div>
              </label>
            )}

            {homeWalletStep === 'confirm' && (
              <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.045] p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[10px] font-bold text-white/42">Montant</span>
                  <span className="font-mono text-sm font-black text-white">
                    {formatMarketPrice(Number(homeWalletAmount || 0), homeWalletAction.type === 'transfer' ? currency : (currency === 'USD' || currency === 'CDF' ? currency : 'CDF'))}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-[10px] font-bold text-white/42">{homeWalletAction.type === 'transfer' ? 'Wallet' : 'Mobile Money'}</span>
                  <span className="truncate text-right text-xs font-black text-white/75">{homeWalletRecipient}</span>
                </div>
                <p className="mt-3 rounded-xl bg-[#15EA3E]/10 px-3 py-2 text-[10px] font-semibold leading-relaxed text-[#15EA3E]">
                  La référence interne est générée automatiquement par ZikPay.
                </p>
              </div>
            )}

            {homeWalletStatus && (
              <p className={cn(
                'mt-3 rounded-xl border px-3 py-2 text-[11px] font-bold leading-relaxed',
                homeWalletStatus.includes('invalid') || homeWalletStatus.includes('invalide') || homeWalletStatus.includes('impossible') || homeWalletStatus.includes('refus') || homeWalletStatus.includes('requis')
                  ? 'border-red-500/25 bg-red-500/10 text-red-100'
                  : 'border-[#15EA3E]/25 bg-[#15EA3E]/10 text-[#15EA3E]'
              )}>
                {homeWalletStatus}
              </p>
            )}

            <div className="mt-4 grid grid-cols-[0.45fr_1fr] gap-2">
              <button
                type="button"
                onClick={() => {
                  if (homeWalletStep === 'amount') {
                    resetHomeWalletSheet();
                    return;
                  }
                  setHomeWalletStatus('');
                  setHomeWalletStep(homeWalletStep === 'confirm' ? 'recipient' : 'amount');
                }}
                disabled={homeWalletBusy}
                className="h-12 rounded-2xl border border-white/10 bg-white/[0.055] text-[10px] font-black uppercase tracking-wider text-white/60 disabled:opacity-50"
              >
                Retour
              </button>
              <button
                type="submit"
                disabled={homeWalletBusy}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#15EA3E] text-[11px] font-black uppercase tracking-[0.14em] text-black disabled:opacity-60"
              >
                {homeWalletBusy ? 'Traitement...' : homeWalletStep === 'confirm' ? 'Confirmer' : 'Continuer'}
                <AfriZiaIcon name="arrow" size={15} />
              </button>
            </div>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => navigate(user ? '/afriai/talk' : '/login', !user ? { state: { next: '/afriai/talk' } } : undefined)}
        className="absolute bottom-[104px] right-4 z-50 flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-[#15EA3E]/35 bg-black shadow-[0_16px_34px_rgba(21,234,62,0.32)] active:scale-[0.96]"
        aria-label="Assistant AfriAI"
      >
        <img loading="lazy" decoding="async" src="/afriaiiconeblack.png" alt="" className="h-full w-full scale-[1.8] object-cover" />
      </button>
    </main>
  );
}
