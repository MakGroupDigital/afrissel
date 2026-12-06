import { ChangeEvent, FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  Award,
  Baby,
  BadgeCheck,
  BadgeDollarSign,
  Bug,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Eye,
  FileText,
  Gavel,
  Headphones,
  Heart,
  History,
  IdCard,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Lightbulb,
  Link2,
  Loader2,
  MapPin,
  Megaphone,
  Menu,
  Package,
  Pencil,
  Play,
  Receipt,
  Repeat,
  RotateCcw,
  Rocket,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Star,
  Tags,
  Ticket,
  TicketPercent,
  Truck,
  Users,
  UserX,
  Wallet
} from 'lucide-react';
import AppFramePortal from '../components/AppFramePortal';
import { updateProfile } from 'firebase/auth';
import { equalTo, get, onValue, orderByChild, push, query, ref, serverTimestamp, set, update } from 'firebase/database';
import { AfriZiaIcon, AfriZiaIconName } from '../components/AfriZiaIcon';
import { uploadMediaToCloudinary } from '../lib/cloudinary';
import { realtimeDb } from '../lib/firebase';
import { updateAfriZiaUserPhoto, useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { formatMarketPrice, useAfriMarket } from '../hooks/useAfriMarket';
import { getAccountRoleDefinition, getAccountSubtypeDefinition } from '../lib/accountTypes';
import { AFRIZIA_MAIN_LOGO, ZANDO_ICON } from '../lib/branding';
import { formatCompactCount, getAfriZiaNumber, SOCIAL_NETWORKS, SocialLinks, SocialNetworkId, toSocialURL } from '../lib/profileIdentity';
import { copyShareLink } from '../lib/shareLink';
import { useAppStore } from '../store/useAppStore';
import { showComingSoon, showFlash } from '../store/useNotificationCenter';
import {
  AFRICAN_COUNTRIES_BY_PRIORITY,
  buildInternationalPhone,
  getCountryByCode,
  getDefaultCountry,
  getLocalPhoneFromInternational
} from '../lib/africaLocation';
import { cn } from '../lib/utils';

type ProfilePanel = 'profile' | 'business' | 'settings' | 'account' | 'app' | 'notifications' | 'privacy' | 'multiAccount' | 'social' | 'topics' | 'security' | 'support' | null;

type PrivateTab = 'all' | 'ziktok' | 'vitrines' | 'favoris' | 'historique' | 'archives';

type ProfileOrder = { id: string; status?: string; paymentStatus?: string; sellerId?: string; buyerId?: string };

type ExtraSettingItem = {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  action: () => void;
};

const PROFILE_PANELS = ['profile', 'business', 'settings', 'account', 'app', 'notifications', 'privacy', 'multiAccount', 'social', 'topics', 'security', 'support'] as const;

const FAVORITE_TOPICS = [
  'Mode & beauté', 'Alimentation', 'Agriculture', 'Tech & téléphones', 'Formation & éducation', 'Santé & bien-être',
  'Immobilier', 'Transport & voyage', 'Musique & culture', 'Sport', 'Entrepreneuriat', 'Emploi & freelance',
  'Événements', 'Maison & déco'
];

const PENDING_PAYMENT_STATUSES = ['pending', 'awaiting_delivery_payment', 'awaiting_mobile_payment', 'payment_failed'];
const REFUND_STATUSES = ['refund_requested', 'refunding', 'refunded'];

const providerLabels: Record<string, string> = {
  password: 'E-mail et mot de passe',
  'google.com': 'Google',
  phone: 'Téléphone (SMS)',
  anonymous: 'Invité'
};

const describeThisDevice = () => {
  const agent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const os = /Android/i.test(agent) ? 'Android' : /iPhone|iPad|iPod/i.test(agent) ? 'iOS' : /Mac OS/i.test(agent) ? 'macOS' : /Windows/i.test(agent) ? 'Windows' : /Linux/i.test(agent) ? 'Linux' : 'Appareil';
  const browser = /Edg\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /Chrome\//.test(agent) ? 'Chrome' : /Firefox\//.test(agent) ? 'Firefox' : /Safari\//.test(agent) ? 'Safari' : 'Navigateur';
  return `${browser} · ${os}`;
};

type ProfileAction = {
  id: Exclude<ProfilePanel, null> | 'addAccount' | 'logout';
  title: string;
  description: string;
  icon: AfriZiaIconName;
  danger?: boolean;
};

type RememberedAccount = {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  lastUsedAt: string;
};

type UserSettings = {
  account: {
    pinEnabled: boolean;
    pinHash?: string;
    biometricEnabled: boolean;
    loginAlerts: boolean;
  };
  app: {
    language: string;
    lightMode: boolean;
    lowDataMode: boolean;
    offlineData: boolean;
  };
  notifications: {
    orders: boolean;
    messages: boolean;
    payments: boolean;
    alerts: boolean;
  };
  privacy: {
    caméra: boolean;
    contacts: boolean;
    location: boolean;
    publicProfile: boolean;
  };
  preferences: {
    topics: string[];
  };
};

type BusinessOption = {
  id: string;
  label: string;
  description: string;
};

type BusinessService = BusinessOption & {
  segments: BusinessOption[];
};

type BusinessCategory = BusinessOption & {
  icon: AfriZiaIconName;
  moduleName: string;
  role: 'seller' | 'creator' | 'agent' | 'provider' | 'business';
  services: BusinessService[];
};

type BusinessAccountProfile = {
  categoryId?: string;
  categoryLabel?: string;
  moduleName?: string;
  serviceId?: string;
  serviceLabel?: string;
  segmentId?: string;
  segmentLabel?: string;
  status?: string;
  createdAt?: number;
  kycDueAt?: number;
  kycStatus?: 'none' | 'pending' | 'verified' | 'rejected';
  updatedAt?: unknown;
};

const businessCategories: BusinessCategory[] = [
  {
    id: 'commerce',
    label: 'E-commerce',
    moduleName: 'ABC + Market',
    description: 'Vendre, distribuer, produire ou gèrer une boutique dans AfriZia.',
    icon: 'market',
    role: 'seller',
    services: [
      {
        id: 'store',
        label: 'Créer ou gèrer une boutique',
        description: 'Catalogue, stock, commandes, clients et vente sociale.',
        segments: [
          { id: 'retailer', label: 'Detaillant', description: 'Je vends directement aux clients.' },
          { id: 'wholesaler', label: 'Grossiste', description: 'Je vends en volume à des revendeurs.' },
          { id: 'individual_seller', label: 'Vendeur individuel', description: 'Je vends en mon nom propre.' },
          { id: 'brand_store', label: 'Marque / boutique officielle', description: 'Je gère une marque ou une enseigne.' }
        ]
      },
      {
        id: 'supplier',
        label: 'Je suis fournisseur',
        description: 'Approvisionner boutiques, grossistes ou revendeurs.',
        segments: [
          { id: 'b2b_supplier', label: 'Fournisseur B2B', description: 'Je fournis des entreprises ou boutiques.' },
          { id: 'b2c_supplier', label: 'Fournisseur B2C', description: 'Je vends aussi directement aux clients.' },
          { id: 'importer', label: 'Importateur', description: 'J importe et distribue des produits.' },
          { id: 'local_distributor', label: 'Distributeur local', description: 'Je couvre une ville ou une zone.' }
        ]
      },
      {
        id: 'producer',
        label: 'Je suis producteur',
        description: 'Mettre en avant une production locale ou industrielle.',
        segments: [
          { id: 'agri_producer', label: 'Producteur agricole', description: 'Agriculture, elevage, agroalimentaire.' },
          { id: 'manufacturer', label: 'Manufacturing', description: 'Transformation, fabrication ou atelier.' },
          { id: 'factory', label: 'Usine', description: 'Production structurée et volumes importants.' },
          { id: 'cooperative', label: 'Coopérative', description: 'Production collective ou communautaire.' }
        ]
      }
    ]
  },
  {
    id: 'payment',
    label: 'Service de paiement',
    moduleName: 'ZikPay',
    description: 'Encaisser, integrer ou distribuer des solutions ZikPay.',
    icon: 'pay',
    role: 'agent',
    services: [
      {
        id: 'merchant_payment',
        label: 'Je veux encaisser',
        description: 'Recevoir les paiements clients en boutique ou en ligne.',
        segments: [
          { id: 'merchant', label: 'Marchand', description: 'J encaisse mes clients avec ZikPay.' },
          { id: 'enterprise_payment', label: 'Entreprise', description: 'Je veux proposer ZikPay dans mes services.' },
          { id: 'cashier', label: 'Point caisse', description: 'Je gère un point d encaissement.' }
        ]
      },
      {
        id: 'payment_agent',
        label: 'Je veux être agent',
        description: 'Dépôt, retrait, assistance paiement et relais terrain.',
        segments: [
          { id: 'relay_agent', label: 'Agent relais ZikPay', description: 'Point de service local.' },
          { id: 'approved_agent', label: 'Agent agréé', description: 'Agent validé pour opérations sensibles.' },
          { id: 'cash_agent', label: 'Agent cash', description: 'Dépôt, retrait et support cash.' }
        ]
      },
      {
        id: 'developer',
        label: 'Je suis developpeur',
        description: 'Integrer ZikPay dans un site, une app ou un systeme.',
        segments: [
          { id: 'api_developer', label: 'Integration API', description: 'Paiement dans une app ou backend.' },
          { id: 'plugin_partner', label: 'Plugin / partenaire technique', description: 'Connecteurs e-commerce ou ERP.' },
          { id: 'startup', label: 'Startup fintech', description: 'Produit financier base sur ZikPay.' }
        ]
      }
    ]
  },
  {
    id: 'logistics',
    label: 'Logistique & mobilité',
    moduleName: 'Safari',
    description: 'Livraison, transport, relais, stockage, immobilier et services terrain.',
    icon: 'send',
    role: 'provider',
    services: [
      {
        id: 'delivery',
        label: 'Livraison',
        description: 'Transporter colis, commandes Market ou documents.',
        segments: [
          { id: 'independent_courier', label: 'Livreur independant', description: 'Je livre avec mon moyen de transport.' },
          { id: 'delivery_agency', label: 'Agence de livraison', description: 'Je gère une equipe de livreurs.' },
          { id: 'fleet_owner', label: 'Gestionnaire flotte', description: 'Motos, voitures ou camions.' }
        ]
      },
      {
        id: 'relay',
        label: 'Point relais',
        description: 'Servir de point dépôt, retrait ou stockage.',
        segments: [
          { id: 'relay_point', label: 'Agence relais', description: 'Point de retrait/dépôt.' },
          { id: 'approved_relay', label: 'Relais agréé', description: 'Relais vérifie pour opérations sensibles.' },
          { id: 'warehouse', label: 'Stockage', description: 'Entrepot, mini-hub ou reserve.' }
        ]
      },
      {
        id: 'real_estate',
        label: 'Immobilier',
        description: 'Proposer terrains, locations, ventes et visites.',
        segments: [
          { id: 'real_estate_agent', label: 'Agent immobilier', description: 'Je propose maisons, terrains ou locations.' },
          { id: 'property_owner', label: 'Proprietaire', description: 'Je publie mes biens.' },
          { id: 'site_visit_agent', label: 'Agent visite', description: 'J organise les visites terrain.' }
        ]
      }
    ]
  },
  {
    id: 'services',
    label: 'Services professionnels',
    moduleName: 'AfriMed, School, Freelance',
    description: 'Santé, education, freelance et services locaux.',
    icon: 'work',
    role: 'provider',
    services: [
      {
        id: 'health',
        label: 'Santé',
        description: 'Soins, conseils, orientation ou services medicaux.',
        segments: [
          { id: 'clinic', label: 'Clinique / centre', description: 'Structure de santé.' },
          { id: 'health_worker', label: 'Professionnel santé', description: 'Médecin, infirmier, pharmacien.' },
          { id: 'home_care', label: 'Soins à domicile', description: 'Services de proximité.' }
        ]
      },
      {
        id: 'education',
        label: 'Éducation',
        description: 'Cours, formations, école ou accompagnement.',
        segments: [
          { id: 'school', label: 'École / centre', description: 'Structure educative.' },
          { id: 'trainer', label: 'Formateur', description: 'Cours, formation ou coaching.' },
          { id: 'online_course', label: 'Cours en ligne', description: 'Contenu educatif numerique.' }
        ]
      },
      {
        id: 'freelance',
        label: 'Freelance',
        description: 'Vendre ses compétences et services.',
        segments: [
          { id: 'creative', label: 'Créatif', description: 'Design, photo, vidéo, contenu.' },
          { id: 'tech_service', label: 'Tech', description: 'Developpement, support, maintenance.' },
          { id: 'local_service', label: 'Service local', description: 'Reparation, beaute, menage, assistance.' }
        ]
      }
    ]
  },
  {
    id: 'abc_media',
    label: 'Création & influence',
    moduleName: 'ABC Discovery',
    description: 'Créer du contenu, vendre en vidéo ou promouvoir des produits.',
    icon: 'video',
    role: 'creator',
    services: [
      {
        id: 'creator',
        label: 'Créateur ABC',
        description: 'Publier vidéos, tests, lives et recommandations.',
        segments: [
          { id: 'video_seller', label: 'Video seller', description: 'Je vends en vidéo.' },
          { id: 'affiliate', label: 'Affilié', description: 'Je recommande des produits.' },
          { id: 'influencer', label: 'Influenceur', description: 'Je monétise mon audience.' },
          { id: 'live_host', label: 'Animateur live', description: 'Je presente en direct.' }
        ]
      },
      {
        id: 'brand_media',
        label: 'Marque annonceur',
        description: 'Faire promouvoir produits, offres ou services.',
        segments: [
          { id: 'brand_campaign', label: 'Campagne produit', description: 'Promouvoir un produit.' },
          { id: 'service_campaign', label: 'Campagne service', description: 'Promouvoir un service.' },
          { id: 'creator_network', label: 'Reseau créateurs', description: 'Travailler avec plusieurs créateurs.' }
        ]
      }
    ]
  }
];

const defaultSettings: UserSettings = {
  account: {
    pinEnabled: false,
    biometricEnabled: false,
    loginAlerts: true
  },
  app: {
    language: 'fr',
    lightMode: true,
    lowDataMode: false,
    offlineData: true
  },
  notifications: {
    orders: true,
    messages: true,
    payments: true,
    alerts: true
  },
  privacy: {
    caméra: false,
    contacts: false,
    location: false,
    publicProfile: true
  },
  preferences: {
    topics: []
  }
};

const actions: ProfileAction[] = [
  {
    id: 'profile',
    title: 'Profil',
    description: 'Identité, photo, téléphone et adresse.',
    icon: 'profile'
  },
  {
    id: 'business',
    title: 'Business account',
    description: 'Type de compte, activité, boutique et vérification.',
    icon: 'market'
  },
  {
    id: 'addAccount',
    title: 'Ajouter un compte',
    description: 'Ajouter ou connecter un autre compte sans couper celui-ci.',
    icon: 'plus'
  },
  {
    id: 'logout',
    title: 'Deconnexion',
    description: 'Couper la session active sur cet appareil.',
    icon: 'logout',
    danger: true
  }
];

const settingsSections: ProfileAction[] = [
  {
    id: 'profile',
    title: 'Profil',
    description: 'Identité, photo, téléphone et adresse.',
    icon: 'profile'
  },
  {
    id: 'business',
    title: 'Business account',
    description: 'Type de compte, activité, boutique et vérification.',
    icon: 'market'
  },
  {
    id: 'account',
    title: 'Gérer le compte',
    description: 'Sécurité, code PIN, appareils et preferences.',
    icon: 'account'
  },
  {
    id: 'app',
    title: "Gérer l'app",
    description: 'Langue, cache, mode léger et données hors ligne.',
    icon: 'app'
  },
  {
    id: 'notifications',
    title: 'Notifications',
    description: 'Commandes, messages, paiements et alertes.',
    icon: 'notifications'
  },
  {
    id: 'privacy',
    title: 'Confidentialité',
    description: 'Autorisations, caméra, contacts et données.',
    icon: 'shield'
  },
  {
    id: 'addAccount',
    title: 'Ajouter un compte',
    description: 'Ajouter ou connecter un autre compte sans couper celui-ci.',
    icon: 'plus'
  },
  {
    id: 'logout',
    title: 'Deconnexion',
    description: 'Couper la session active sur cet appareil.',
    icon: 'logout',
    danger: true
  }
];

const storageKey = (uid?: string) => `afrissel:settings:${uid || 'guest'}`;
const rememberedAccountsKey = 'afrissel:remembered-accounts';
const isLightThemePreferred = () => window.localStorage.getItem('afrisell:ecosystem-theme') !== 'dark';

const mergeUserSettings = (settings?: Partial<UserSettings>): UserSettings => ({
  account: { ...defaultSettings.account, ...settings?.account },
  app: {
    ...defaultSettings.app,
    ...settings?.app,
    lightMode: settings?.app?.lightMode ?? isLightThemePreferred()
  },
  notifications: { ...defaultSettings.notifications, ...settings?.notifications },
  privacy: { ...defaultSettings.privacy, ...settings?.privacy },
  preferences: {
    topics: Array.isArray(settings?.preferences?.topics)
      ? settings.preferences.topics.filter((topic): topic is string => typeof topic === 'string')
      : []
  }
});

const readRememberedAccounts = (): RememberedAccount[] => {
  try {
    const stored = window.localStorage.getItem(rememberedAccountsKey);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((account): account is RememberedAccount => Boolean(account?.uid));
  } catch {
    return [];
  }
};

const writeRememberedAccounts = (accounts: RememberedAccount[]) => {
  window.localStorage.setItem(rememberedAccountsKey, JSON.stringify(accounts.slice(0, 6)));
};

const hashPin = async (pin: string) => {
  const encoded = new TextEncoder().encode(pin);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
};

const stripUndefined = <T,>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as T;
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entryValue]) => entryValue !== undefined)
        .map(([key, entryValue]) => [key, stripUndefined(entryValue)])
    ) as T;
  }

  return value;
};

function ToggleRow({
  title,
  description,
  checked,
  onChange
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left"
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-black text-white">{title}</p>
        <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-white/42">{description}</p>
      </div>
      <span className={cn(
        'relative h-7 w-12 rounded-full border transition-colors',
        checked ? 'border-[#15EA3E]/50 bg-[#15EA3E]' : 'border-white/10 bg-white/10'
      )}>
        <span className={cn(
          'absolute top-1 h-5 w-5 rounded-full bg-white transition-transform',
          checked ? 'translate-x-5' : 'translate-x-1'
        )} />
      </span>
    </button>
  );
}

function PanelShell({
  title,
  subtitle,
  busy,
  status,
  onClose,
  children
}: {
  title: string;
  subtitle: string;
  busy?: boolean;
  status?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <AppFramePortal>
    <div className="app-sheet-backdrop absolute inset-0 z-[70] flex items-end bg-black/72 backdrop-blur-md" onClick={onClose}>
      <section onClick={(event) => event.stopPropagation()} className="max-h-[86%] w-full overflow-y-auto rounded-t-[2rem] border-t border-white/10 bg-[#050705] p-5 pb-7">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#15EA3E]">{subtitle}</p>
            <h2 className="mt-1 text-xl font-black text-white">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-white/50"
          >
            <AfriZiaIcon name="close" size={18} />
          </button>
        </div>

        {children}

        {status && (
          <p className="mt-4 rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-3 text-[11px] font-bold leading-relaxed text-[#15EA3E]">
            {busy && <Loader2 className="mr-2 inline h-3.5 w-3.5 animate-spin" />}
            {status}
          </p>
        )}
      </section>
    </div>
    </AppFramePortal>
  );
}

export default function ProfileScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, profile, logout, refreshProfile } = useFirebaseAuth();
  const { abcContents, marketProducts, followedAuthors } = useAfriMarket();
  const cart = useAppStore((state) => state.cart);
  const openCheckout = useAppStore((state) => state.openCheckout);
  const [profileTab, setProfileTab] = useState<PrivateTab>('all');
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [businessListOpen, setBusinessListOpen] = useState(false);
  const [followersCount, setFollowersCount] = useState<number | null>(null);
  const [reviewsCount, setReviewsCount] = useState(0);
  const [buyerOrders, setBuyerOrders] = useState<ProfileOrder[]>([]);
  const [sellerOrdersCount, setSellerOrdersCount] = useState<number | null>(null);
  const [socialForm, setSocialForm] = useState<SocialLinks>({});
  const [feedbackKind, setFeedbackKind] = useState<'bug' | 'feature' | 'rating'>('bug');
  const [feedbackText, setFeedbackText] = useState('');
  const [appRating, setAppRating] = useState(0);
  const [activePanel, setActivePanel] = useState<ProfilePanel>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [settings, setSettings] = useState<UserSettings>(defaultSettings);
  const [profileForm, setProfileForm] = useState({
    displayName: '',
    phoneLocal: '',
    countryCode: getDefaultCountry().code,
    city: '',
    businessName: '',
    bio: ''
  });
  const [pin, setPin] = useState('');
  const [businessCategoryId, setBusinessCategoryId] = useState('');
  const [businessServiceId, setBusinessServiceId] = useState('');
  const [businessSegmentId, setBusinessSegmentId] = useState('');
  const [rememberedAccounts, setRememberedAccounts] = useState<RememberedAccount[]>([]);

  const displayName = profile?.displayName || user?.displayName || 'Utilisateur AfriZia';
  const email = profile?.email || user?.email || 'Compte Firebase';
  const photoURL = profile?.photoURL || user?.photoURL || AFRIZIA_MAIN_LOGO;
  const roleDefinition = getAccountRoleDefinition(profile?.primaryRole);
  const subtypeDefinition = getAccountSubtypeDefinition(profile?.primaryRole, profile?.primarySubtype);
  const selectedCountry = getCountryByCode(profileForm.countryCode) || getDefaultCountry();
  const businessProfile = profile as (typeof profile & {
    businessAccount?: BusinessAccountProfile;
    businessAccounts?: Record<string, BusinessAccountProfile>;
  }) | null;
  const businessAccount = businessProfile?.businessAccount;
  const businessAccounts: Record<string, BusinessAccountProfile> = {
    ...(businessAccount?.categoryId ? { [businessAccount.categoryId]: businessAccount } : {}),
    ...(businessProfile?.businessAccounts || {})
  };
  const ownedBusinessAccounts = Object.values(businessAccounts).filter((account): account is BusinessAccountProfile & { categoryId: string } => Boolean(account?.categoryId));
  const ownedBusinessCategoryIds = new Set(ownedBusinessAccounts.map((account) => account.categoryId));
  const availableBusinessCategories = businessCategories.filter((category) => !ownedBusinessCategoryIds.has(category.id));
  const selectedBusinessCategory = businessCategories.find((category) => category.id === businessCategoryId);
  const selectedBusinessService = selectedBusinessCategory?.services.find((service) => service.id === businessServiceId);
  const selectedBusinessSegment = selectedBusinessService?.segments.find((segment) => segment.id === businessSegmentId);
  const authorContents = abcContents.filter((content) => content.authorId === user?.uid).slice(0, 8);
  const authorProducts = marketProducts.filter((product) => product.authorId === user?.uid).slice(0, 6);
  const coverImage = profile?.mediaURL || authorContents[0]?.coverURL || authorProducts[0]?.coverURL || photoURL || '/biashara.jpeg';
  const publicRole = businessAccount?.moduleName || businessAccount?.categoryLabel || roleDefinition?.label || 'AfriZia';
  const publicHeadline = profile?.bio || businessAccount?.serviceLabel || 'Membre de l’écosystème AfriZia.';
  const publicLocation = [profile?.city, profile?.country].filter(Boolean).join(', ');
  const isSettingsPage = location.pathname === '/settings';
  const myContents = useMemo(() => abcContents.filter((content) => content.authorId === user?.uid), [abcContents, user?.uid]);
  const myProducts = useMemo(() => marketProducts.filter((product) => product.authorId === user?.uid), [marketProducts, user?.uid]);
  const totalLikes = myContents.reduce((total, content) => total + Number(content.likesCount || 0), 0);
  const totalVideoViews = myContents.reduce((total, content) => total + Number(content.viewsCount || 0), 0);
  const afriziaNumber = getAfriZiaNumber(user?.uid);
  const isVerified = profile?.kycStatus === 'verified' || ownedBusinessAccounts.some((account) => account.kycStatus === 'verified');
  const favoriteContents = useMemo(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(`afrisell:abc-favorites:${user?.uid || 'guest'}`) || '{}') as Record<string, boolean>;
      return abcContents.filter((content) => stored[content.id]);
    } catch {
      return [];
    }
  }, [abcContents, user?.uid, profileTab]);
  const orderShortcuts = [
    { id: 'pending', label: 'Paiement en attente', icon: <CreditCard size={18} />, tone: 'bg-[#FFE7C2] text-[#9A5B00]', count: buyerOrders.filter((order) => PENDING_PAYMENT_STATUSES.includes(order.status || '')).length },
    { id: 'to_ship', label: 'En attente d’expédition', icon: <Package size={18} />, tone: 'bg-[#D8F5DF] text-[#0B7A2C]', count: buyerOrders.filter((order) => order.status === 'paid' || order.status === 'preparing').length },
    { id: 'delivering', label: 'Expédiées', icon: <Truck size={18} />, tone: 'bg-[#DCEBFF] text-[#1D5FB8]', count: buyerOrders.filter((order) => order.status === 'delivering').length },
    { id: 'refund', label: 'Remboursement', icon: <RotateCcw size={18} />, tone: 'bg-[#FFE0DA] text-[#B4321D]', count: buyerOrders.filter((order) => REFUND_STATUSES.includes(order.status || '') || REFUND_STATUSES.includes(order.paymentStatus || '')).length },
    { id: 'completed', label: 'En attente d’évaluation', icon: <Star size={18} />, tone: 'bg-[#FFF3C4] text-[#8A6A00]', count: buyerOrders.filter((order) => order.status === 'completed').length }
  ];
  const financeShortcuts: { id: string; label: string; icon: ReactNode; tone: string; action: () => void; badge?: number }[] = [
    { id: 'coupons', label: 'Coupons & crédits', icon: <TicketPercent size={18} />, tone: 'bg-[#FFE0DA] text-[#B4321D]', action: () => navigate('/promos') },
    {
      id: 'cart',
      label: 'Panier',
      icon: <ShoppingCart size={18} />,
      tone: 'bg-[#D8F5DF] text-[#0B7A2C]',
      badge: cart.length,
      action: () => {
        if (!cart.length) {
          showFlash('Ton panier est vide pour le moment.', 'info');
          return;
        }
        openCheckout(cart[0]);
      }
    },
    { id: 'invoices', label: 'Factures & reçus', icon: <Receipt size={18} />, tone: 'bg-[#E7ECEA] text-[#2E4A3A]', action: () => navigate('/market/orders?view=invoices') },
    { id: 'cards', label: 'Cartes & comptes', icon: <CreditCard size={18} />, tone: 'bg-[#FFF3C4] text-[#8A6A00]', action: () => navigate('/wallet') },
    { id: 'wallet', label: 'Mon Wallet', icon: <Wallet size={18} />, tone: 'bg-[#0B3D1F] text-[#8df4a6]', action: () => navigate('/wallet') }
  ];
  const serviceShortcuts: { id: string; label: string; icon: ReactNode; tone: string; action: () => void }[] = [
    { id: 'support', label: 'Service client', icon: <Headphones size={18} />, tone: 'bg-[#D8F5DF] text-[#0B7A2C]', action: () => openPanel('support') },
    { id: 'tickets', label: 'Achat billets', icon: <Ticket size={18} />, tone: 'bg-[#FFF3C4] text-[#8A6A00]', action: () => navigate('/safari') },
    { id: 'address', label: 'Adresse de réception', icon: <MapPin size={18} />, tone: 'bg-[#FFE0DA] text-[#B4321D]', action: () => openPanel('profile') },
    { id: 'tax', label: 'Info. fiscales', icon: <FileText size={18} />, tone: 'bg-[#E7ECEA] text-[#2E4A3A]', action: () => showComingSoon('Informations fiscales') },
    { id: 'subscriptions', label: 'Mes abonnements', icon: <Repeat size={18} />, tone: 'bg-[#D8F5DF] text-[#0B7A2C]', action: () => showComingSoon('Mes abonnements') }
  ];

  useEffect(() => {
    const panel = searchParams.get('panel');
    if (panel && (PROFILE_PANELS as readonly string[]).includes(panel)) {
      setActivePanel(panel as Exclude<ProfilePanel, null>);
    }
  }, [searchParams]);

  useEffect(() => {
    setRememberedAccounts(readRememberedAccounts());
  }, []);

  // Compteurs du profil privé (lectures best-effort : un refus des règles ne bloque pas la page).
  useEffect(() => {
    if (!user) return undefined;
    const stopFollowers = onValue(ref(realtimeDb, `followers/${user.uid}`), (snapshot) => {
      setFollowersCount(snapshot.exists() ? Object.keys(snapshot.val() || {}).length : 0);
    }, () => setFollowersCount(null));
    const stopReviews = onValue(ref(realtimeDb, `profileReviews/${user.uid}`), (snapshot) => {
      setReviewsCount(snapshot.exists() ? Object.keys(snapshot.val() || {}).length : 0);
    }, () => setReviewsCount(0));
    const stopBuyerOrders = onValue(query(ref(realtimeDb, 'orders'), orderByChild('buyerId'), equalTo(user.uid)), (snapshot) => {
      const data = snapshot.val() as Record<string, ProfileOrder> | null;
      setBuyerOrders(Object.entries(data || {}).map(([id, order]) => ({ ...order, id })));
    }, () => setBuyerOrders([]));
    const stopSellerOrders = onValue(query(ref(realtimeDb, 'orders'), orderByChild('sellerId'), equalTo(user.uid)), (snapshot) => {
      setSellerOrdersCount(snapshot.exists() ? Object.keys(snapshot.val() || {}).length : 0);
    }, () => setSellerOrdersCount(null));

    return () => {
      stopFollowers();
      stopReviews();
      stopBuyerOrders();
      stopSellerOrders();
    };
  }, [user?.uid]);

  useEffect(() => {
    setSocialForm({ ...(profile?.socialLinks || {}) });
  }, [profile?.updatedAt, user?.uid]);

  const rememberCurrentAccount = () => {
    if (!user) return readRememberedAccounts();
    const currentAccount: RememberedAccount = {
      uid: user.uid,
      displayName,
      email: profile?.email || user.email || '',
      photoURL,
      lastUsedAt: new Date().toISOString()
    };
    const nextAccounts = [
      currentAccount,
      ...readRememberedAccounts().filter((account) => account.uid !== user.uid)
    ];
    writeRememberedAccounts(nextAccounts);
    setRememberedAccounts(nextAccounts);
    return nextAccounts;
  };

  useEffect(() => {
    if (!user || !profile) return;
    rememberCurrentAccount();
  }, [user?.uid, profile?.updatedAt]);

  useEffect(() => {
    if (!user) return;

    setProfileForm({
      displayName,
      phoneLocal: profile?.phoneLocal || getLocalPhoneFromInternational(profile?.phone || '', profile?.dialCode || selectedCountry.dialCode),
      countryCode: profile?.countryCode || selectedCountry.code,
      city: profile?.city || '',
      businessName: profile?.businessName || '',
      bio: profile?.bio || ''
    });
  }, [user?.uid, profile?.updatedAt, displayName]);

  useEffect(() => {
    if (!businessAccount?.categoryId) return;
    setBusinessCategoryId('');
    setBusinessServiceId('');
    setBusinessSegmentId('');
  }, [businessAccount?.categoryId]);

  useEffect(() => {
    if (!user) return;

    const savedLocalSettings = window.localStorage.getItem(storageKey(user.uid));
    if (savedLocalSettings) {
      try {
        setSettings(mergeUserSettings(JSON.parse(savedLocalSettings) as Partial<UserSettings>));
      } catch {
        setSettings(mergeUserSettings());
      }
    }

    get(ref(realtimeDb, `userSettings/${user.uid}`))
      .then((snapshot) => {
        if (!snapshot.exists()) return;
        const remoteSettings = snapshot.val() as Partial<UserSettings>;
        setSettings(mergeUserSettings(remoteSettings));
      })
      .catch((error) => {
        console.error('Chargement réglages profil impossible:', error);
      });
  }, [user]);

  const persistSettings = async (nextSettings: UserSettings, message = 'Reglages enregistres.') => {
    if (!user) return;
    setBusy(true);
    setStatus('Enregistrement...');

    try {
      window.localStorage.setItem(storageKey(user.uid), JSON.stringify(nextSettings));
      await update(ref(realtimeDb, `userSettings/${user.uid}`), {
        ...stripUndefined(nextSettings),
        updatedAt: serverTimestamp()
      });
      setSettings(nextSettings);
      setStatus(message);
    } catch (error) {
      console.error('Enregistrement réglages profil impossible:', error);
      setStatus("Impossible d'enregistrer pour le moment.");
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    rememberCurrentAccount();
    window.localStorage.setItem('afrissel:lastLogout', new Date().toISOString());
    await logout();
    navigate('/login');
  };

  const handleAddAccount = async () => {
    rememberCurrentAccount();
    window.localStorage.setItem('afrissel:auth-intent', 'add-account');
    navigate('/login', { state: { next: '/profile', flow: 'login', addAccount: true } });
  };

  const handleSwitchAccount = async (account: RememberedAccount) => {
    if (account.uid === user?.uid) {
      setStatus('Ce compte est déjà actif.');
      return;
    }
    setBusy(true);
    setStatus(`Connexion à ${account.displayName || 'ce compte'}...`);
    rememberCurrentAccount();
    if (account.email) {
      window.localStorage.setItem('afrissel:login-email-hint', account.email);
    }
    window.localStorage.setItem('afrissel:auth-intent', 'switch-account');
    navigate('/login', { state: { next: '/profile', flow: 'login', email: account.email, switchAccount: true } });
  };

  const forgetRememberedAccount = (uid: string) => {
    const nextAccounts = readRememberedAccounts().filter((account) => account.uid !== uid);
    writeRememberedAccounts(nextAccounts);
    setRememberedAccounts(nextAccounts);
    setStatus('Compte retiré de la liste locale.');
  };

  const openPanel = (panel: ProfileAction['id']) => {
    setStatus('');
    if (panel === 'logout') {
      void handleLogout();
      return;
    }

    if (panel === 'addAccount') {
      setActivePanel('multiAccount');
      return;
    }

    setActivePanel(panel);
  };

  const handleProfilePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      setStatus('Choisis une image pour la photo de profil.');
      return;
    }

    setBusy(true);
    setStatus('Mise à jour de la photo...');

    try {
      const upload = await uploadMediaToCloudinary(file, user.uid);
      await updateAfriZiaUserPhoto(user, upload.secureUrl);
      await refreshProfile();
      setStatus('Photo mise à jour.');
    } catch (error) {
      console.error('Photo profil AfriZia impossible:', error);
      setStatus(error instanceof Error ? error.message : 'Photo impossible à enregistrer.');
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;

    const country = getCountryByCode(profileForm.countryCode) || getDefaultCountry();
    const phone = buildInternationalPhone(country.dialCode, profileForm.phoneLocal);
    const displayNameValue = profileForm.displayName.trim() || displayName;

    setBusy(true);
    setStatus('Enregistrement du profil...');

    try {
      if (displayNameValue !== user.displayName) {
        await updateProfile(user, { displayName: displayNameValue });
      }

      await update(ref(realtimeDb, `users/${user.uid}`), {
        displayName: displayNameValue,
        phone,
        phoneLocal: profileForm.phoneLocal,
        dialCode: country.dialCode,
        country: country.name,
        countryCode: country.code,
        city: profileForm.city.trim(),
        businessName: profileForm.businessName.trim(),
        bio: profileForm.bio.trim(),
        updatedAt: serverTimestamp()
      });

      await refreshProfile();
      setStatus('Profil enregistre.');
    } catch (error) {
      console.error('Mise à jour profil impossible:', error);
      setStatus("Impossible d'enregistrer le profil.");
    } finally {
      setBusy(false);
    }
  };

  const savePin = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;

    if (settings.account.pinEnabled && pin.length < 4) {
      setStatus('Choisis un code PIN de 4 chiffres minimum.');
      return;
    }

    setBusy(true);
    setStatus('Mise à jour du compte...');

    try {
      const pinHash = settings.account.pinEnabled && pin ? await hashPin(pin) : settings.account.pinHash;
      const nextSettings = {
        ...settings,
        account: {
          ...settings.account,
          pinHash
        }
      };
      await persistSettings(nextSettings, 'Compte mis à jour.');
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const saveBusinessAccount = async () => {
    if (!user || !selectedBusinessCategory || !selectedBusinessService || !selectedBusinessSegment) {
      setStatus('Complète les 3 choix pour enregistrer ton compte business.');
      return;
    }

    if (ownedBusinessCategoryIds.has(selectedBusinessCategory.id)) {
      setStatus('Tu possèdes déjà ce type de compte business.');
      return;
    }

    setBusy(true);
    setStatus('Enregistrement business...');

    try {
      const now = Date.now();
      const tenDays = 10 * 24 * 60 * 60 * 1000;
      const accountData: BusinessAccountProfile = {
        categoryId: selectedBusinessCategory.id,
        categoryLabel: selectedBusinessCategory.label,
        moduleName: selectedBusinessCategory.moduleName,
        serviceId: selectedBusinessService.id,
        serviceLabel: selectedBusinessService.label,
        segmentId: selectedBusinessSegment.id,
        segmentLabel: selectedBusinessSegment.label,
        status: 'draft',
        createdAt: now,
        kycDueAt: now + tenDays,
        kycStatus: 'none',
        updatedAt: serverTimestamp()
      };
      const nextBusinessAccounts = {
        ...businessAccounts,
        [selectedBusinessCategory.id]: accountData
      };
      const hasExistingBusinessAccount = Boolean(ownedBusinessAccounts.length);

      await update(ref(realtimeDb, `users/${user.uid}`), {
        primaryRole: selectedBusinessCategory.role,
        primarySubtype: selectedBusinessSegment.id,
        roles: Array.from(new Set([...(profile?.roles || []), selectedBusinessCategory.role])),
        roleSubtypes: {
          ...(profile?.roleSubtypes || {}),
          [selectedBusinessCategory.role]: selectedBusinessSegment.id
        },
        businessAccount: hasExistingBusinessAccount ? (businessAccount || ownedBusinessAccounts[0]) : accountData,
        businessAccounts: nextBusinessAccounts,
        accountSetupCompleted: true,
        accountSetupStep: 'completed',
        updatedAt: serverTimestamp()
      });

      await refreshProfile();
      setStatus('Compte business enregistre.');
      setBusinessCategoryId('');
      setBusinessServiceId('');
      setBusinessSegmentId('');
    } catch (error) {
      console.error('Business account impossible:', error);
      setStatus("Impossible d'enregistrer le compte business.");
    } finally {
      setBusy(false);
    }
  };

  const requestCamera = async (checked: boolean) => {
    if (!checked) {
      await persistSettings({
        ...settings,
        privacy: { ...settings.privacy, caméra: false }
      }, 'Caméra désactivée.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((track) => track.stop());
      await persistSettings({
        ...settings,
        privacy: { ...settings.privacy, caméra: true }
      }, 'Caméra autorisée.');
    } catch {
      setStatus('Autorisation caméra refusée par le navigateur.');
    }
  };

  const requestLocation = async (checked: boolean) => {
    if (!checked) {
      await persistSettings({
        ...settings,
        privacy: { ...settings.privacy, location: false }
      }, 'Localisation désactivée.');
      return;
    }

    if (!navigator.geolocation) {
      setStatus('Localisation indisponible sur cet appareil.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      () => {
        void persistSettings({
          ...settings,
          privacy: { ...settings.privacy, location: true }
        }, 'Localisation autorisée.');
      },
      () => setStatus('Autorisation localisation refusée par le navigateur.'),
      { enableHighAccuracy: false, timeout: 7000 }
    );
  };

  const clearLocalCache = () => {
    const keysToKeep = new Set([storageKey(user?.uid)]);
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith('afrissel:') && !keysToKeep.has(key))
      .forEach((key) => window.localStorage.removeItem(key));
    setStatus('Cache local nettoye.');
  };

  const updateSettings = <Section extends keyof UserSettings>(
    section: Section,
    patch: Partial<UserSettings[Section]>,
    message?: string
  ) => {
    const nextSettings = {
      ...settings,
      [section]: {
        ...settings[section],
        ...patch
      }
    };
    void persistSettings(nextSettings, message);
  };

  const updateThemeMode = (checked: boolean) => {
    window.localStorage.setItem('afrisell:ecosystem-theme', checked ? 'light' : 'dark');
    window.dispatchEvent(new Event('afrisell-theme-change'));
    updateSettings('app', { lightMode: checked }, checked ? 'Mode clair activé.' : 'Mode sombre activé.');
  };

  const saveSocialLinks = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;

    const cleaned: SocialLinks = {};
    for (const network of SOCIAL_NETWORKS) {
      const value = String(socialForm[network.id] || '').trim();
      if (!value) continue;
      if (!toSocialURL(network.id, value)) {
        setStatus(`Le lien ${network.label} n’est pas valide.`);
        return;
      }
      cleaned[network.id] = value.slice(0, 160);
    }

    setBusy(true);
    setStatus('Enregistrement des liens...');
    try {
      await set(ref(realtimeDb, `users/${user.uid}/socialLinks`), Object.keys(cleaned).length ? cleaned : null);
      await update(ref(realtimeDb, `users/${user.uid}`), { updatedAt: serverTimestamp() });
      await refreshProfile();
      setStatus('Liens enregistrés. Ils apparaissent sur ton profil public.');
    } catch (error) {
      console.error('Liens réseaux sociaux impossibles:', error);
      setStatus("Impossible d'enregistrer les liens pour le moment.");
    } finally {
      setBusy(false);
    }
  };

  const toggleTopic = (topic: string) => {
    const current = settings.preferences.topics;
    const topics = current.includes(topic) ? current.filter((item) => item !== topic) : [...current, topic];
    void persistSettings({ ...settings, preferences: { ...settings.preferences, topics } }, 'Sujets préférés enregistrés.');
  };

  const sendFeedback = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) return;
    const text = feedbackText.trim();
    if (feedbackKind === 'rating' ? !appRating : text.length < 5) {
      setStatus(feedbackKind === 'rating' ? 'Choisis une note de 1 à 5 étoiles.' : 'Décris ta demande en quelques mots.');
      return;
    }

    setBusy(true);
    setStatus('Envoi...');
    try {
      const feedbackRef = push(ref(realtimeDb, 'appFeedback'));
      await set(feedbackRef, {
        id: feedbackRef.key,
        uid: user.uid,
        kind: feedbackKind,
        rating: feedbackKind === 'rating' ? appRating : null,
        text: text.slice(0, 2000),
        device: describeThisDevice(),
        path: location.pathname,
        createdAt: Date.now()
      });
      setFeedbackText('');
      setAppRating(0);
      setStatus(feedbackKind === 'bug' ? 'Merci ! Le bug a été transmis à l’équipe AfriZia.' : feedbackKind === 'feature' ? 'Merci ! Ta proposition a été transmise.' : 'Merci pour ta note !');
    } catch (error) {
      console.error('Retour utilisateur impossible:', error);
      setStatus('Envoi impossible pour le moment. Réessaie plus tard.');
    } finally {
      setBusy(false);
    }
  };

  const copyAfriZiaNumber = async () => {
    try {
      await navigator.clipboard.writeText(afriziaNumber.replace(/\s/g, ''));
      showFlash('N° AfriZia copié.', 'success');
    } catch {
      showFlash('Copie impossible.', 'error');
    }
  };

  const copyMyProfileLink = async () => {
    if (!user) return;
    try {
      await copyShareLink(`/u/${user.uid}`);
      showFlash('Lien du profil public copié.', 'success');
    } catch {
      showFlash('Copie du lien impossible.', 'error');
    }
  };

  const extraSettingGroups: { title: string; items: ExtraSettingItem[] }[] = [
    {
      title: 'Activité & monétisation',
      items: [
        { id: 'ambassador', title: 'Devenir ambassadeur', description: 'Représenter AfriZia et gagner des récompenses.', icon: <Megaphone size={19} />, action: () => showComingSoon('Devenir ambassadeur') },
        { id: 'monetization', title: 'Monétisation', description: 'Revenus de tes contenus, lives et affiliations.', icon: <BadgeDollarSign size={19} />, action: () => showComingSoon('Monétisation') },
        { id: 'badge', title: 'Badge de certification', description: isVerified ? 'Ton profil est vérifié.' : 'Vérifie ton identité pour obtenir le badge.', icon: <Award size={19} />, action: () => navigate('/kyc') },
        { id: 'purchases', title: 'Mes achats', description: 'Commandes, suivis et factures.', icon: <ShoppingBag size={19} />, action: () => navigate('/market/orders?view=purchases') }
      ]
    },
    {
      title: 'Profil & préférences',
      items: [
        { id: 'social', title: 'Liens réseaux sociaux & messagerie', description: 'WhatsApp, Facebook, TikTok, Telegram, YouTube, X...', icon: <Link2 size={19} />, action: () => openPanel('social') },
        { id: 'topics', title: 'Mes sujets préférés', description: settings.preferences.topics.length ? `${settings.preferences.topics.length} sujet(s) choisi(s)` : 'Choisis ce que tu veux voir en priorité.', icon: <Tags size={19} />, action: () => openPanel('topics') },
        { id: 'blocked', title: 'Comptes bloqués', description: 'Gérer les comptes que tu as bloqués.', icon: <UserX size={19} />, action: () => showComingSoon('Comptes bloqués') }
      ]
    },
    {
      title: 'Sécurité',
      items: [
        { id: 'devices', title: 'Appareils connectés', description: describeThisDevice(), icon: <Smartphone size={19} />, action: () => openPanel('security') },
        { id: 'auth', title: 'Authentification', description: 'Méthodes de connexion, code PIN et biométrie.', icon: <KeyRound size={19} />, action: () => openPanel('security') },
        { id: 'sanctions', title: 'Sanctions & contestations', description: profile?.status === 'suspended' ? 'Compte suspendu : voir le détail.' : 'Aucune sanction sur ton compte.', icon: <Gavel size={19} />, action: () => openPanel('security') },
        { id: 'child', title: 'Sécurité des enfants', description: 'Protection des mineurs et signalements.', icon: <Baby size={19} />, action: () => showComingSoon('Sécurité des enfants') }
      ]
    },
    {
      title: 'Support',
      items: [
        { id: 'help', title: 'Centre d’aide', description: 'Guides et réponses aux questions fréquentes.', icon: <LifeBuoy size={19} />, action: () => showComingSoon('Centre d’aide') },
        { id: 'bug', title: 'Signaler un bug', description: 'Un problème dans l’app ? Dis-le-nous.', icon: <Bug size={19} />, action: () => { setFeedbackKind('bug'); openPanel('support'); } },
        { id: 'feature', title: 'Proposer une fonctionnalité', description: 'Une idée pour améliorer AfriZia.', icon: <Lightbulb size={19} />, action: () => { setFeedbackKind('feature'); openPanel('support'); } },
        { id: 'rate', title: 'Évaluer AfriZia', description: 'Donne une note à l’application.', icon: <Star size={19} />, action: () => { setFeedbackKind('rating'); openPanel('support'); } }
      ]
    }
  ];

  const renderExtraSettingGroups = () => (
    <div className="mt-5 space-y-5">
      {extraSettingGroups.map((group) => (
        <div key={group.title}>
          <p className="mb-2 px-1 text-[10px] font-black uppercase tracking-[0.2em] text-white/45">{group.title}</p>
          <div className="space-y-2">
            {group.items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.action}
                className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left text-white active:scale-[0.99]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#15EA3E]/10 text-[#15EA3E]">{item.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black text-white">{item.title}</span>
                  <span className="mt-0.5 block line-clamp-1 text-[11px] font-semibold text-white/42">{item.description}</span>
                </span>
                <ChevronRight size={15} className="shrink-0 text-white/25" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="profile-private relative min-h-full overflow-y-auto bg-black pb-8 text-white scrollbar-hide">
      {isSettingsPage ? (
        <main className="profile-settings min-h-full px-4 pb-8 pt-4">
          <header className="flex items-center justify-between">
            <button type="button" onClick={() => navigate('/profile')} className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-white/70">
              <AfriZiaIcon name="arrow" size={18} className="rotate-180" />
            </button>
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#15EA3E]">Réglages</p>
            <div className="h-10 w-10" />
          </header>

          <section className="mt-6 rounded-[1.6rem] border border-[#15EA3E]/18 bg-[#15EA3E]/10 p-4">
            <div className="flex items-center gap-3">
              <img loading="lazy" decoding="async" src={photoURL} alt="" className="h-14 w-14 rounded-2xl object-cover" />
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-xl font-black text-white">{displayName}</h1>
                <p className="mt-0.5 truncate text-xs font-semibold text-white/50">{email}</p>
              </div>
            </div>
          </section>

          {roleDefinition && (
            <Link
              to={`/business${businessAccount?.categoryId ? `?account=${businessAccount.categoryId}` : ''}`}
              className="mt-4 block rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-4 active:scale-[0.99]"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-black/30 text-[#15EA3E]">
                  <AfriZiaIcon name={roleDefinition.icon} size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-black text-white">{roleDefinition.label}</h2>
                  <p className="mt-0.5 truncate text-[11px] font-semibold text-white/55">
                    {subtypeDefinition?.label || businessAccount?.serviceLabel || roleDefinition.shortLabel}
                  </p>
                </div>
                <span className="rounded-full bg-[#15EA3E] px-2 py-1 text-[8px] font-black uppercase tracking-[0.1em] text-black">
                  Actif
                </span>
                <AfriZiaIcon name="arrow" size={15} className="text-white/28" />
              </div>
            </Link>
          )}

          <section className="mt-5 space-y-2.5">
            {settingsSections.filter((item) => item.id !== 'logout').map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => openPanel(item.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl border p-3 text-left active:scale-[0.99]',
                  item.danger ? 'border-red-500/20 bg-red-500/10 text-red-100' : 'border-white/10 bg-white/[0.04] text-white'
                )}
              >
                <span className={cn(
                  'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
                  item.danger ? 'bg-red-500/10 text-red-200' : 'bg-[#15EA3E]/10 text-[#15EA3E]'
                )}>
                  <AfriZiaIcon name={item.icon} size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black text-white">{item.title}</span>
                  <span className="mt-0.5 block line-clamp-1 text-[11px] font-semibold text-white/42">{item.description}</span>
                </span>
                <AfriZiaIcon name="arrow" size={15} className={item.danger ? 'text-red-200/60' : 'text-white/25'} />
              </button>
            ))}
            {renderExtraSettingGroups()}
            <button
              type="button"
              onClick={() => openPanel('logout')}
              className="mt-5 flex w-full items-center gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-3 text-left text-red-100 active:scale-[0.99]"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-500/10 text-red-200">
                <AfriZiaIcon name="logout" size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black text-white">Déconnexion</span>
                <span className="mt-0.5 block line-clamp-1 text-[11px] font-semibold text-white/42">Couper la session active sur cet appareil.</span>
              </span>
            </button>
          </section>
        </main>
      ) : (
      <>
      <header className="profile-private-header absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-4">
        <button type="button" onClick={() => navigate('/settings')} className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/35 text-white backdrop-blur-xl" aria-label="Menu et réglages">
          <Menu size={18} />
        </button>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => openPanel('profile')} className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/35 text-white backdrop-blur-xl" aria-label="Modifier le profil">
            <Pencil size={16} />
          </button>
          <Link to={`/u/${user?.uid || ''}`} className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/35 text-white backdrop-blur-xl" aria-label="Voir mon profil public">
            <Eye size={17} />
          </Link>
          <button type="button" onClick={() => navigate('/settings')} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#15EA3E] text-black" aria-label="Réglages">
            <Settings size={17} />
          </button>
        </div>
      </header>

      <section className="profile-private-hero relative overflow-hidden border-b border-white/10 bg-[#050805]">
        <div className="relative h-40">
          <img loading="lazy" decoding="async" src={coverImage} alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.20),rgba(0,0,0,0.86))]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(21,234,62,0.32),transparent_34%)]" />
        </div>

        <div className="relative -mt-14 px-4 pb-5">
          <div className="relative h-24 w-24">
            <div className="h-24 w-24 overflow-hidden rounded-[1.6rem] border-4 border-black bg-[#071007] shadow-[0_18px_40px_rgba(0,0,0,0.55)]">
              <img loading="lazy" decoding="async" src={photoURL} alt={displayName} className="h-full w-full object-cover" />
            </div>
            {isVerified && (
              <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-black bg-[#15EA3E] text-black" title="Profil vérifié">
                <BadgeCheck size={15} />
              </span>
            )}
          </div>

          <div className="mt-3">
            <h1 className="flex items-center gap-1.5 text-[1.6rem] font-black leading-none text-white">
              <span className="truncate">{displayName}</span>
              {isVerified && <BadgeCheck size={18} className="shrink-0 text-[#15EA3E]" />}
            </h1>
            <button type="button" onClick={() => void copyAfriZiaNumber()} className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] font-black text-white/75">
              N° AfriZia : {afriziaNumber}
              <Copy size={11} />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2">
            {[
              { value: followersCount === null ? '—' : formatCompactCount(followersCount), label: 'abonnés' },
              { value: formatCompactCount(Object.keys(followedAuthors).length), label: 'suivis' },
              { value: formatCompactCount(totalLikes), label: 'likes' },
              { value: formatCompactCount(myContents.length + myProducts.length), label: 'publications' }
            ].map((stat) => (
              <div key={stat.label} className="profile-hero-stat rounded-2xl border border-white/10 bg-white/[0.055] px-1 py-2.5 text-center">
                <p className="text-base font-black text-white">{stat.value}</p>
                <p className="mt-0.5 text-[9px] font-bold text-white/45">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="profile-private-content px-4">
        <section className="profile-private-action-card mt-4 rounded-[1.35rem] border border-white/10 bg-white/[0.04] p-4">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white/50">Mon espace business</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Link to={`/business${businessAccount?.categoryId ? `?account=${businessAccount.categoryId}` : ''}`} className="profile-dark-tile flex flex-col items-center gap-1.5 rounded-2xl bg-[#0B3D1F] px-2 py-3 text-center text-[11px] font-black text-white">
              <LayoutDashboard size={20} className="text-[#8df4a6]" />
              <span className="text-white">Tableau de bord</span>
            </Link>
            <Link to="/chat?space=village" className="flex flex-col items-center gap-1.5 rounded-2xl bg-[#D8F5DF] px-2 py-3 text-center text-[11px] font-black text-[#0B5A22]">
              <Users size={20} />
              Mes villages
            </Link>
            <Link to={`/u/${user?.uid || ''}?sheet=card`} className="flex flex-col items-center gap-1.5 rounded-2xl bg-[#FFE7C2] px-2 py-3 text-center text-[11px] font-black text-[#7A4A00]">
              <IdCard size={20} />
              Carte de visite
            </Link>
          </div>

          <div className="mt-4">
            <span className="inline-flex rounded-full border border-[#15EA3E]/40 px-3 py-1 text-[11px] font-black text-[#15EA3E]">À propos</span>
            <p className={cn('mt-2 text-[12px] font-medium leading-relaxed text-white/75', !aboutExpanded && 'line-clamp-3')}>{publicHeadline}</p>
            <div className="mt-1 flex items-center justify-between gap-2">
              {publicLocation ? <span className="flex items-center gap-1 text-[10px] font-bold text-white/45"><MapPin size={11} />{publicLocation}</span> : <span />}
              {publicHeadline.length > 140 ? (
                <button type="button" onClick={() => setAboutExpanded((current) => !current)} className="text-[11px] font-black text-[#15EA3E]">
                  {aboutExpanded ? 'Voir moins' : 'Voir +'}
                </button>
              ) : (
                <button type="button" onClick={() => openPanel('profile')} className="text-[11px] font-black text-[#15EA3E]">Modifier</button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setBusinessListOpen((current) => !current)}
            aria-expanded={businessListOpen}
            className="mt-4 flex w-full items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3 text-left text-[12px] font-black text-white"
          >
            <AfriZiaIcon name="work" size={16} className="text-[#15EA3E]" />
            <span className="flex-1">Mes comptes business</span>
            <span className="text-[10px] font-bold text-white/45">{ownedBusinessAccounts.length}</span>
            <ChevronDown size={15} className={cn('transition-transform', businessListOpen && 'rotate-180')} />
          </button>
          {businessListOpen && (
            <div className="mt-2 space-y-2">
              {ownedBusinessAccounts.map((account) => (
                <Link key={account.categoryId} to={`/business?account=${account.categoryId}`} className="profile-private-business-card block rounded-2xl border border-white/10 bg-white/[0.04] p-3 active:scale-[0.99]">
                  <p className="truncate text-sm font-black">{account.categoryLabel}</p>
                  <p className="mt-1 line-clamp-2 text-[11px] font-semibold leading-relaxed text-white/45">
                    {account.serviceLabel} - {account.segmentLabel}
                  </p>
                </Link>
              ))}
              <button type="button" onClick={() => openPanel('business')} className="w-full rounded-2xl border border-dashed border-white/20 py-2.5 text-[11px] font-black text-[#15EA3E]">
                + Ajouter un compte business
              </button>
            </div>
          )}

          <div className="mt-3 grid grid-cols-3 gap-2">
            <Link to="/profile/contents" className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FFE0DA] py-2 text-[11px] font-black text-[#B4321D]">
              <Play size={13} className="fill-current" /> {myContents.length} vidéos
            </Link>
            <Link to="/profile/storefronts" className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FFF3C4] py-2 text-[11px] font-black text-[#7A5A00]">
              <Package size={13} /> {myProducts.length} produits
            </Link>
            <Link to={`/u/${user?.uid || ''}`} className="flex items-center justify-center gap-1.5 rounded-xl bg-[#D8F5DF] py-2 text-[11px] font-black text-[#0B5A22]">
              <ShieldCheck size={13} /> {reviewsCount} missions
            </Link>
          </div>
        </section>

        <section className="profile-private-action-card mt-3 rounded-[1.35rem] border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-white">Mes commandes</h2>
            <Link to="/market/orders?view=purchases" className="flex items-center gap-0.5 text-[11px] font-black text-[#15EA3E]">Voir tout <ChevronRight size={13} /></Link>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1">
            {orderShortcuts.map((item) => (
              <Link key={item.id} to={`/market/orders?view=purchases&status=${item.id}`} className="flex flex-col items-center gap-1 text-center">
                <span className={cn('relative flex h-11 w-11 items-center justify-center rounded-2xl', item.tone)}>
                  {item.icon}
                  {item.count > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E5484D] px-1 text-[9px] font-black text-white">{item.count}</span>
                  )}
                </span>
                <span className="text-[9.5px] font-bold leading-tight text-white/70">{item.label}</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="profile-private-action-card mt-3 rounded-[1.35rem] border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-white">Paiements & Finances</h2>
            <Link to="/wallet" className="rounded-full border border-[#15EA3E]/40 px-2.5 py-1 text-[10px] font-black text-[#15EA3E]">ZikPay</Link>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1">
            {financeShortcuts.map((item) => (
              <button key={item.id} type="button" onClick={item.action} className="flex flex-col items-center gap-1 text-center">
                <span className={cn('relative flex h-11 w-11 items-center justify-center rounded-2xl', item.tone)}>
                  {item.icon}
                  {Boolean(item.badge) && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E5484D] px-1 text-[9px] font-black text-white">{item.badge}</span>
                  )}
                </span>
                <span className="text-[9.5px] font-bold leading-tight text-white/70">{item.label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="profile-private-action-card mt-3 rounded-[1.35rem] border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-white">Plus de services</h2>
            <Link to="/apps" className="flex items-center gap-0.5 text-[11px] font-black text-[#15EA3E]">Voir tout <ChevronRight size={13} /></Link>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1">
            {serviceShortcuts.map((item) => (
              <button key={item.id} type="button" onClick={item.action} className="flex flex-col items-center gap-1 text-center">
                <span className={cn('flex h-11 w-11 items-center justify-center rounded-2xl', item.tone)}>{item.icon}</span>
                <span className="text-[9.5px] font-bold leading-tight text-white/70">{item.label}</span>
              </button>
            ))}
          </div>
        </section>

        <nav className="mt-5 flex gap-4 overflow-x-auto border-b border-white/10 scrollbar-hide" role="tablist">
          {([
            ['all', 'Tous'],
            ['ziktok', 'ZikTok'],
            ['vitrines', 'Vitrines'],
            ['favoris', 'Favoris'],
            ['historique', 'Historique'],
            ['archives', 'Archives']
          ] as [PrivateTab, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={profileTab === id}
              onClick={() => setProfileTab(id)}
              className={cn('shrink-0 border-b-2 pb-2 text-[12px] font-black', profileTab === id ? 'border-[#15EA3E] text-white' : 'border-transparent text-white/45')}
            >
              {label}
            </button>
          ))}
        </nav>

        {profileTab === 'all' && (
          <>
            <h2 className="mt-4 text-base font-black text-white">Flux contenus & produits</h2>
            <section className="profile-zando-card mt-3 overflow-hidden rounded-[1.35rem] bg-[#0B3D1F] p-4 text-white">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#F59E0B]">
                  <img loading="lazy" decoding="async" src={ZANDO_ICON} alt="" className="h-8 w-8 object-contain" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-black">Ma vitrine Zando</p>
                  <p className="text-[11px] font-semibold opacity-70">{myProducts.length} produit{myProducts.length > 1 ? 's' : ''} en ligne</p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  { value: sellerOrdersCount === null ? '—' : formatCompactCount(sellerOrdersCount), label: 'commandes' },
                  { value: formatCompactCount(totalVideoViews), label: 'vues vidéos' },
                  { value: formatCompactCount(myProducts.length), label: 'produits' }
                ].map((stat) => (
                  <div key={stat.label} className="rounded-2xl bg-black/25 px-2 py-2.5">
                    <p className="text-lg font-black">{stat.value}</p>
                    <p className="text-[10px] font-semibold opacity-70">{stat.label}</p>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => navigate('/promos')} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F5B731] py-3 text-xs font-black text-[#2B1A00]">
                <Rocket size={15} /> Booster ma vitrine
              </button>
            </section>
          </>
        )}

        {(profileTab === 'all' || profileTab === 'ziktok') && (
          <section className="mt-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-black text-white"><Play size={15} className="fill-current text-[#15EA3E]" /> Mes vidéos ZikTok</h2>
              <Link to="/profile/contents" className="text-[11px] font-black text-[#15EA3E]">Voir tout</Link>
            </div>
            {myContents.length ? (
              <div className={cn('mt-3 gap-2', profileTab === 'all' ? 'flex overflow-x-auto scrollbar-hide' : 'grid grid-cols-3')}>
                {(profileTab === 'all' ? myContents.slice(0, 6) : myContents).map((content) => (
                  <Link key={content.id} to={`/feed?post=${content.id}`} className={cn('profile-public-content-card relative aspect-[3/4] overflow-hidden rounded-2xl bg-white/[0.04]', profileTab === 'all' && 'w-[31%] shrink-0')}>
                    <img decoding="async" src={content.coverURL || '/biashara.jpeg'} alt={content.title} className="h-full w-full object-cover" loading="lazy" />
                    <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgba(0,0,0,0.88))]" />
                    <div className="absolute inset-x-0 bottom-0 p-2">
                      <p className="line-clamp-2 text-[10px] font-black leading-tight text-white">{content.title || content.description}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-[9px] font-bold text-white/80"><Eye size={10} /> {formatCompactCount(content.viewsCount)} vues</p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <Link to="/create?intent=media" className="mt-3 block rounded-2xl border border-dashed border-white/20 p-4 text-center text-[11px] font-black text-[#15EA3E]">+ Publier ma première vidéo</Link>
            )}
          </section>
        )}

        {(profileTab === 'all' || profileTab === 'vitrines') && (
          <section className="mt-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-black text-white"><ShoppingBag size={15} className="text-[#F5B731]" /> Mes produits</h2>
              <Link to="/profile/storefronts" className="text-[11px] font-black text-[#15EA3E]">Voir tout</Link>
            </div>
            {myProducts.length ? (
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                {(profileTab === 'all' ? myProducts.slice(0, 4) : myProducts).map((product) => {
                  const promo = product.salePrice && product.regularPrice && product.salePrice < product.regularPrice
                    ? Math.round((1 - product.salePrice / product.regularPrice) * 100)
                    : 0;
                  return (
                    <Link key={product.id} to={`/market/${product.id}`} className="profile-private-business-card relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                      <img decoding="async" src={product.coverURL || '/afrimarket.jpeg'} alt={product.title} className="h-28 w-full object-cover" loading="lazy" />
                      {promo > 0 && <span className="absolute left-2 top-2 rounded-full bg-white px-2 py-0.5 text-[10px] font-black text-[#B4321D]">-{promo} %</span>}
                      <div className="p-2.5">
                        <p className="line-clamp-2 text-xs font-black leading-snug text-white">{product.title}</p>
                        <p className="mt-0.5 text-[10px] font-semibold text-white/45">{formatCompactCount(product.buyersCount)} vendus</p>
                        <p className="mt-1 text-sm font-black text-[#15EA3E]">{formatMarketPrice(product.salePrice || product.price, product.currency)}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <Link to="/create?intent=product&module=market" className="mt-3 block rounded-2xl border border-dashed border-white/20 p-4 text-center text-[11px] font-black text-[#15EA3E]">+ Ajouter mon premier produit</Link>
            )}
          </section>
        )}

        {profileTab === 'favoris' && (
          <section className="mt-4">
            {favoriteContents.length ? (
              <div className="grid grid-cols-3 gap-2">
                {favoriteContents.map((content) => (
                  <Link key={content.id} to={`/feed?post=${content.id}`} className="profile-public-content-card relative aspect-[3/4] overflow-hidden rounded-2xl bg-white/[0.04]">
                    <img decoding="async" src={content.coverURL || '/biashara.jpeg'} alt={content.title} className="h-full w-full object-cover" loading="lazy" />
                    <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgba(0,0,0,0.88))]" />
                    <p className="absolute inset-x-0 bottom-0 line-clamp-2 p-2 text-[10px] font-black leading-tight text-white">{content.title || content.description}</p>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center">
                <Heart size={26} className="mx-auto text-white/30" />
                <p className="mt-2 text-[12px] font-semibold text-white/50">Ajoute des vidéos ZikTok à tes favoris pour les retrouver ici.</p>
              </div>
            )}
          </section>
        )}

        {(profileTab === 'historique' || profileTab === 'archives') && (
          <div className="py-8 text-center">
            {profileTab === 'historique' ? <History size={26} className="mx-auto text-white/30" /> : <Archive size={26} className="mx-auto text-white/30" />}
            <p className="mt-2 text-[12px] font-black text-white">{profileTab === 'historique' ? 'Historique' : 'Archives'}</p>
            <p className="mt-1 text-[11px] font-semibold text-white/50">Cette fonctionnalité sera bientôt disponible.</p>
            {profileTab === 'historique' && (
              <Link to="/market/orders?view=purchases" className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#15EA3E] px-4 py-2 text-[10px] font-black uppercase text-black"><Clock size={13} /> Voir mes achats</Link>
            )}
          </div>
        )}

        {profileTab === 'all' && (
          <Link to="/profile/contents" className="mt-5 flex items-center justify-center gap-1.5 rounded-2xl border border-white/10 py-3 text-xs font-black text-white">
            Voir plus de contenus <ChevronDown size={14} />
          </Link>
        )}

        <button type="button" onClick={() => void copyMyProfileLink()} className="mt-3 flex w-full items-center justify-center gap-1.5 py-2 text-[11px] font-bold text-white/45">
          <Copy size={12} /> Copier le lien de mon profil public
        </button>
      </div>
      </>
      )}

      {activePanel === 'multiAccount' && (
        <PanelShell title="Comptes AfriZia" subtitle="Multi-compte" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <div className="space-y-3">
            <div className="rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-4">
              <p className="text-sm font-black text-white">Compte actif</p>
              <div className="mt-3 flex items-center gap-3">
                <img loading="lazy" decoding="async" src={photoURL} alt="" className="h-12 w-12 rounded-2xl object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-white">{displayName}</p>
                  <p className="mt-0.5 truncate text-[11px] font-semibold text-white/50">{email}</p>
                </div>
                <span className="rounded-full bg-[#15EA3E] px-2.5 py-1 text-[8px] font-black uppercase tracking-wider text-black">
                  Actif
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddAccount}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-widest text-black active:scale-[0.98]"
            >
              <AfriZiaIcon name="plus" size={16} />
              Ajouter un compte
            </button>

            <p className="rounded-2xl border border-white/10 bg-black/24 p-3 text-[11px] font-semibold leading-relaxed text-white/48">
              Ajouter un compte ne lance pas une déconnexion. Le compte actif reste mémorisé, puis le nouveau compte sera ajouté à cette liste après connexion.
            </p>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <p className="text-sm font-black text-white">Comptes enregistrés</p>
              <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/45">
                Appuie sur un compte pour basculer vers lui.
              </p>

              <div className="mt-3 space-y-2">
                {rememberedAccounts.length ? rememberedAccounts.map((account) => (
                  <div key={account.uid} className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/24 p-2">
                    {account.uid === user?.uid ? (
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <img loading="lazy" decoding="async" src={account.photoURL || AFRIZIA_MAIN_LOGO} alt="" className="h-11 w-11 rounded-xl object-cover" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-black text-white">{account.displayName || 'Utilisateur AfriZia'}</p>
                          <p className="mt-0.5 truncate text-[10px] font-semibold text-white/42">{account.email || 'Compte AfriZia'}</p>
                        </div>
                        <span className="rounded-xl border border-[#15EA3E]/25 bg-[#15EA3E]/10 px-2.5 py-2 text-[8px] font-black uppercase tracking-wider text-[#15EA3E]">
                          Actif
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSwitchAccount(account)}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-xl text-left active:scale-[0.99]"
                      >
                        <img loading="lazy" decoding="async" src={account.photoURL || AFRIZIA_MAIN_LOGO} alt="" className="h-11 w-11 rounded-xl object-cover" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-black text-white">{account.displayName || 'Utilisateur AfriZia'}</span>
                          <span className="mt-0.5 block truncate text-[10px] font-semibold text-white/42">{account.email || 'Compte AfriZia'}</span>
                        </span>
                        <span className="rounded-xl bg-white px-3 py-2 text-[9px] font-black uppercase tracking-wider text-black">
                          Connecter
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => forgetRememberedAccount(account.uid)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/35"
                      aria-label="Retirer ce compte"
                    >
                      <AfriZiaIcon name="close" size={13} />
                    </button>
                  </div>
                )) : (
                  <p className="rounded-2xl border border-white/10 bg-black/24 p-3 text-[11px] font-semibold leading-relaxed text-white/45">
                    Aucun autre compte n'est encore mémorisé sur cet appareil.
                  </p>
                )}
              </div>
            </div>
          </div>
        </PanelShell>
      )}

      {activePanel === 'profile' && (
        <PanelShell title="Profil" subtitle="Infos personnelles" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <form onSubmit={saveProfile} className="space-y-3">
            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <img loading="lazy" decoding="async" src={photoURL} alt="" className="h-16 w-16 rounded-2xl object-cover" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-black text-white">Photo de profil</p>
                <label className="mt-2 inline-flex h-9 items-center gap-2 rounded-xl bg-[#15EA3E] px-3 text-[10px] font-black uppercase tracking-wider text-black">
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AfriZiaIcon name="profile" size={14} />}
                  Changer photo
                  <input type="file" accept="image/*" disabled={busy} onChange={handleProfilePhoto} className="hidden" />
                </label>
              </div>
            </div>

            <input value={profileForm.displayName} onChange={(event) => setProfileForm((current) => ({ ...current, displayName: event.target.value }))} placeholder="Nom" className="h-12 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold outline-none focus:border-[#15EA3E]/50" />
            <input value={profileForm.businessName} onChange={(event) => setProfileForm((current) => ({ ...current, businessName: event.target.value }))} placeholder="Nom boutique ou activité" className="h-12 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold outline-none focus:border-[#15EA3E]/50" />
            <div className="grid grid-cols-[110px_1fr] gap-2">
              <select value={profileForm.countryCode} onChange={(event) => setProfileForm((current) => ({ ...current, countryCode: event.target.value }))} className="h-12 rounded-2xl border border-white/10 bg-[#0A0A0A] px-3 text-xs font-bold outline-none focus:border-[#15EA3E]/50">
                {AFRICAN_COUNTRIES_BY_PRIORITY.map((country) => (
                  <option key={country.code} value={country.code}>{country.name}</option>
                ))}
              </select>
              <div className="flex h-12 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] focus-within:border-[#15EA3E]/50">
                <span className="flex items-center border-r border-white/10 px-3 text-xs font-black text-[#15EA3E]">{selectedCountry.dialCode}</span>
                <input value={profileForm.phoneLocal} onChange={(event) => setProfileForm((current) => ({ ...current, phoneLocal: event.target.value }))} inputMode="tel" placeholder="Téléphone" className="min-w-0 flex-1 bg-transparent px-3 text-sm font-semibold outline-none" />
              </div>
            </div>
            <input value={profileForm.city} onChange={(event) => setProfileForm((current) => ({ ...current, city: event.target.value }))} placeholder="Ville" className="h-12 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold outline-none focus:border-[#15EA3E]/50" />
            <textarea value={profileForm.bio} onChange={(event) => setProfileForm((current) => ({ ...current, bio: event.target.value }))} placeholder="Bio courte" rows={3} className="w-full resize-none rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-semibold outline-none focus:border-[#15EA3E]/50" />
            <button type="submit" disabled={busy} className="h-12 w-full rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-widest text-black disabled:bg-white/10 disabled:text-white/35">
              Enregistrer
            </button>
          </form>
        </PanelShell>
      )}

      {activePanel === 'settings' && (
        <PanelShell title="Réglages" subtitle="Paramètres" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <div className="space-y-2.5">
            {roleDefinition && (
              <Link
                to={`/business${businessAccount?.categoryId ? `?account=${businessAccount.categoryId}` : ''}`}
                className="mb-3 block rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-4 active:scale-[0.99]"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-black/30 text-[#15EA3E]">
                    <AfriZiaIcon name={roleDefinition.icon} size={20} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-black text-white">{roleDefinition.label}</h2>
                    <p className="mt-0.5 truncate text-[11px] font-semibold text-white/55">
                      {subtypeDefinition?.label || businessAccount?.serviceLabel || roleDefinition.shortLabel}
                    </p>
                  </div>
                  <span className="rounded-full bg-[#15EA3E] px-2 py-1 text-[8px] font-black uppercase tracking-[0.1em] text-black">
                    Actif
                  </span>
                  <AfriZiaIcon name="arrow" size={15} className="text-white/28" />
                </div>
              </Link>
            )}
            {settingsSections.filter((item) => item.id !== 'logout').map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => openPanel(item.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl border p-3 text-left active:scale-[0.99]',
                  item.danger ? 'border-red-500/20 bg-red-500/10 text-red-100' : 'border-white/10 bg-white/[0.04] text-white'
                )}
              >
                <span className={cn(
                  'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
                  item.danger ? 'bg-red-500/10 text-red-200' : 'bg-[#15EA3E]/10 text-[#15EA3E]'
                )}>
                  <AfriZiaIcon name={item.icon} size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black text-white">{item.title}</span>
                  <span className="mt-0.5 block line-clamp-1 text-[11px] font-semibold text-white/42">{item.description}</span>
                </span>
                <AfriZiaIcon name="arrow" size={15} className={item.danger ? 'text-red-200/60' : 'text-white/25'} />
              </button>
            ))}
            {renderExtraSettingGroups()}
            <button
              type="button"
              onClick={() => openPanel('logout')}
              className="mt-5 flex w-full items-center gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-3 text-left text-red-100 active:scale-[0.99]"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-500/10 text-red-200">
                <AfriZiaIcon name="logout" size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black text-white">Déconnexion</span>
                <span className="mt-0.5 block line-clamp-1 text-[11px] font-semibold text-white/42">Couper la session active sur cet appareil.</span>
              </span>
            </button>
          </div>
        </PanelShell>
      )}

      {activePanel === 'account' && (
        <PanelShell title="Gérer le compte" subtitle="Sécurité" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <form onSubmit={savePin} className="space-y-3">
            <ToggleRow title="Code PIN" description="Demander un code pour les actions sensibles." checked={settings.account.pinEnabled} onChange={(checked) => setSettings((current) => ({ ...current, account: { ...current.account, pinEnabled: checked } }))} />
            {settings.account.pinEnabled && (
              <input value={pin} onChange={(event) => setPin(event.target.value.replace(/[^\d]/g, '').slice(0, 8))} inputMode="numeric" placeholder="Nouveau code PIN" className="h-12 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold outline-none focus:border-[#15EA3E]/50" />
            )}
            <ToggleRow title="Alertes connexion" description="Prévenir quand le compte est utilisé sur un appareil." checked={settings.account.loginAlerts} onChange={(checked) => updateSettings('account', { loginAlerts: checked }, 'Alertes connexion mises à jour.')} />
            <ToggleRow title="Biométrie" description="Préparer l’usage de Face ID ou empreinte quand disponible." checked={settings.account.biometricEnabled} onChange={(checked) => updateSettings('account', { biometricEnabled: checked }, 'Préférence biométrie enregistrée.')} />
            <button type="submit" disabled={busy} className="h-12 w-full rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-widest text-black disabled:bg-white/10 disabled:text-white/35">
              Enregistrer sécurité
            </button>
          </form>
        </PanelShell>
      )}

      {activePanel === 'business' && (
        <PanelShell title="Business account" subtitle="Compte professionnel" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <div className="space-y-3">
            {ownedBusinessAccounts.length ? (
              <div className="space-y-2 rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-4">
                <p className="text-sm font-black text-white">Vous possédez déjà un compte business.</p>
                <p className="text-[11px] font-semibold leading-relaxed text-white/55">
                  Accède à ton dashboard ou ajoute un autre type de compte business.
                </p>
                <div className="space-y-2 pt-1">
                  {ownedBusinessAccounts.map((account) => (
                    <div key={account.categoryId} className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/20 p-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black text-white">{account.categoryLabel}</p>
                        <p className="truncate text-[10px] font-semibold text-white/45">{account.serviceLabel} - {account.segmentLabel}</p>
                      </div>
                      <Link
                        to={`/business?account=${account.categoryId}`}
                        className="rounded-xl bg-[#15EA3E] px-3 py-2 text-[9px] font-black uppercase tracking-wider text-black"
                      >
                        Accéder
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-4">
                <p className="text-sm font-black text-white">Quel type de compte business voulez-vous ?</p>
                <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/55">
                  Choisis d'abord le grand domaine. Les etapes suivantes s adaptént à ton choix.
                </p>
              </div>
            )}

            {ownedBusinessAccounts.length ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <p className="text-sm font-black text-white">Voulez-vous obtenir d'autres types de compte business ?</p>
                <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/45">
                  Les categories déjà créées ne sont plus sélectionnables.
                </p>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-2">
              {availableBusinessCategories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => {
                    setBusinessCategoryId(category.id);
                    setBusinessServiceId('');
                    setBusinessSegmentId('');
                    setStatus('');
                  }}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-2xl border p-3 text-left',
                    businessCategoryId === category.id
                      ? 'border-[#15EA3E]/45 bg-[#15EA3E]/10'
                      : 'border-white/10 bg-white/[0.04]'
                  )}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#15EA3E]/10 text-[#15EA3E]">
                    <AfriZiaIcon name={category.icon} size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-black text-white">{category.label}</span>
                    <span className="mt-0.5 block text-[10px] font-black uppercase tracking-[0.14em] text-[#15EA3E]">{category.moduleName}</span>
                    <span className="mt-1 block text-[11px] font-semibold leading-relaxed text-white/45">{category.description}</span>
                  </span>
                </button>
              ))}
            </div>

            {!availableBusinessCategories.length && (
              <p className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-[11px] font-semibold leading-relaxed text-white/50">
                Tous les types de compte business disponibles sont déjà actifs sur ton profil.
              </p>
            )}

            {selectedBusinessCategory && (
              <div className="space-y-2 pt-2">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/42">
                  Quel service veux-tu offrir ?
                </p>
                {selectedBusinessCategory.services.map((service) => (
                  <button
                    key={service.id}
                    type="button"
                    onClick={() => {
                      setBusinessServiceId(service.id);
                      setBusinessSegmentId('');
                      setStatus('');
                    }}
                    className={cn(
                      'w-full rounded-2xl border p-3 text-left',
                      businessServiceId === service.id
                        ? 'border-[#15EA3E]/45 bg-[#15EA3E]/10'
                        : 'border-white/10 bg-white/[0.04]'
                    )}
                  >
                    <span className="block text-sm font-black text-white">{service.label}</span>
                    <span className="mt-1 block text-[11px] font-semibold leading-relaxed text-white/45">{service.description}</span>
                  </button>
                ))}
              </div>
            )}

            {selectedBusinessService && (
              <div className="space-y-2 pt-2">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/42">
                  Sélectionne ton profil
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {selectedBusinessService.segments.map((segment) => (
                    <button
                      key={segment.id}
                      type="button"
                      onClick={() => {
                        setBusinessSegmentId(segment.id);
                        setStatus('');
                      }}
                      className={cn(
                        'rounded-2xl border p-3 text-left',
                        businessSegmentId === segment.id
                          ? 'border-[#15EA3E]/45 bg-[#15EA3E]/10'
                          : 'border-white/10 bg-white/[0.04]'
                      )}
                    >
                      <span className="block text-sm font-black text-white">{segment.label}</span>
                      <span className="mt-1 block text-[11px] font-semibold leading-relaxed text-white/45">{segment.description}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedBusinessCategory && selectedBusinessService && selectedBusinessSegment && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#15EA3E]">Resume</p>
                <p className="mt-2 text-sm font-black text-white">{selectedBusinessCategory.label}</p>
                <p className="mt-1 text-[11px] font-semibold text-white/55">{selectedBusinessService.label} - {selectedBusinessSegment.label}</p>
              </div>
            )}

            <button
              type="button"
              onClick={saveBusinessAccount}
              disabled={busy || !selectedBusinessCategory || !selectedBusinessService || !selectedBusinessSegment}
              className="h-12 w-full rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-widest text-black disabled:bg-white/10 disabled:text-white/35"
            >
              Enregistrer business account
            </button>
          </div>
        </PanelShell>
      )}

      {activePanel === 'app' && (
        <PanelShell title="Gérer l'app" subtitle="Préférences" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <div className="space-y-3">
            <select value={settings.app.language} onChange={(event) => updateSettings('app', { language: event.target.value }, 'Langue enregistree.')} className="h-12 w-full rounded-2xl border border-white/10 bg-[#0A0A0A] px-4 text-sm font-semibold outline-none focus:border-[#15EA3E]/50">
              <option value="fr">Français</option>
              <option value="ln">Lingala</option>
              <option value="sw">Swahili</option>
              <option value="en">English</option>
            </select>
            <ToggleRow title="Mode clair" description="Basculer entre le thème clair et le thème sombre." checked={settings.app.lightMode} onChange={updateThemeMode} />
            <ToggleRow title="Economiser les données" description="Limiter les médias lourds quand c'est possible." checked={settings.app.lowDataMode} onChange={(checked) => updateSettings('app', { lowDataMode: checked }, 'Mode données mis à jour.')} />
            <ToggleRow title="Données hors ligne" description="Garder les infos utiles disponibles sans réseau." checked={settings.app.offlineData} onChange={(checked) => updateSettings('app', { offlineData: checked }, 'Hors ligne mis à jour.')} />
            <button type="button" onClick={clearLocalCache} className="h-12 w-full rounded-2xl border border-white/10 bg-white/[0.04] text-xs font-black uppercase tracking-widest text-white">
              Nettoyer le cache
            </button>
          </div>
        </PanelShell>
      )}

      {activePanel === 'notifications' && (
        <PanelShell title="Notifications" subtitle="Alertes" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <div className="space-y-3">
            <ToggleRow title="Commandes" description="Recevoir les alertes de commande." checked={settings.notifications.orders} onChange={(checked) => updateSettings('notifications', { orders: checked }, 'Notifications commandes mises à jour.')} />
            <ToggleRow title="Messages" description="Recevoir les messages ZikChat." checked={settings.notifications.messages} onChange={(checked) => updateSettings('notifications', { messages: checked }, 'Notifications messages mises à jour.')} />
            <ToggleRow title="Paiements" description="Recevoir les alertes ZikPay." checked={settings.notifications.payments} onChange={(checked) => updateSettings('notifications', { payments: checked }, 'Notifications paiements mises à jour.')} />
            <ToggleRow title="Alertes importantes" description="Sécurité, compte et annonces importantes." checked={settings.notifications.alerts} onChange={(checked) => updateSettings('notifications', { alerts: checked }, 'Alertes mises à jour.')} />
          </div>
        </PanelShell>
      )}

      {activePanel === 'privacy' && (
        <PanelShell title="Confidentialité" subtitle="Autorisations" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <div className="space-y-3">
            <ToggleRow title="Profil public" description="Permettre aux autres de voir ton profil." checked={settings.privacy.publicProfile} onChange={(checked) => updateSettings('privacy', { publicProfile: checked }, 'Visibilité profil mise à jour.')} />
            <ToggleRow title="Caméra" description="Autoriser la caméra pour scan, vidéo et photo." checked={settings.privacy.caméra} onChange={requestCamera} />
            <ToggleRow title="Localisation" description="Aider à proposer ville, livraison et offres proches." checked={settings.privacy.location} onChange={requestLocation} />
            <ToggleRow title="Contacts" description="Garder ton choix pour les futures invitations." checked={settings.privacy.contacts} onChange={(checked) => updateSettings('privacy', { contacts: checked }, 'Preference contacts enregistree.')} />
          </div>
        </PanelShell>
      )}
      {activePanel === 'social' && (
        <PanelShell title="Réseaux sociaux & messagerie" subtitle="Profil public" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <form onSubmit={saveSocialLinks} className="space-y-2.5">
            <p className="text-[11px] font-semibold leading-relaxed text-white/50">Ces liens s’affichent dans « Trouvez-moi sur » de ton profil public. Laisse vide ce que tu ne veux pas montrer.</p>
            {SOCIAL_NETWORKS.map((network) => (
              <label key={network.id} className="block">
                <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-white/45">{network.label}</span>
                <input
                  value={socialForm[network.id as SocialNetworkId] || ''}
                  onChange={(event) => setSocialForm((current) => ({ ...current, [network.id]: event.target.value }))}
                  placeholder={network.placeholder}
                  inputMode={network.id === 'whatsapp' ? 'tel' : 'text'}
                  className="h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold outline-none focus:border-[#15EA3E]/50"
                />
              </label>
            ))}
            <button type="submit" disabled={busy} className="h-12 w-full rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-widest text-black disabled:bg-white/10 disabled:text-white/35">
              Enregistrer mes liens
            </button>
          </form>
        </PanelShell>
      )}

      {activePanel === 'topics' && (
        <PanelShell title="Mes sujets préférés" subtitle="Préférences" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <p className="text-[11px] font-semibold leading-relaxed text-white/50">Choisis les sujets qui t’intéressent : ils servent à mettre en avant les contenus et produits qui te correspondent.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {FAVORITE_TOPICS.map((topic) => {
              const selected = settings.preferences.topics.includes(topic);
              return (
                <button
                  key={topic}
                  type="button"
                  onClick={() => toggleTopic(topic)}
                  aria-pressed={selected}
                  className={cn('rounded-full border px-3 py-2 text-[11px] font-black', selected ? 'border-[#15EA3E] bg-[#15EA3E] text-black' : 'border-white/10 bg-white/[0.04] text-white/70')}
                >
                  {topic}
                </button>
              );
            })}
          </div>
        </PanelShell>
      )}

      {activePanel === 'security' && (
        <PanelShell title="Sécurité" subtitle="Compte" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <div className="space-y-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <p className="flex items-center gap-2 text-sm font-black text-white"><Smartphone size={16} className="text-[#15EA3E]" /> Appareils connectés</p>
              <div className="mt-3 flex items-center gap-3 rounded-xl bg-black/24 p-3">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#15EA3E]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-black text-white">{describeThisDevice()}</span>
                  <span className="block text-[10px] font-semibold text-white/45">Cet appareil · session active</span>
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void handleLogout()} className="rounded-xl border border-white/10 py-2.5 text-[10px] font-black uppercase text-white/75">Déconnecter</button>
                <button type="button" onClick={() => showComingSoon('Déconnecter les autres appareils')} className="rounded-xl border border-white/10 py-2.5 text-[10px] font-black uppercase text-white/75">Autres appareils</button>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <p className="flex items-center gap-2 text-sm font-black text-white"><KeyRound size={16} className="text-[#15EA3E]" /> Authentification</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(profile?.providerIds?.length ? profile.providerIds : user?.providerData.map((provider) => provider.providerId) || []).map((providerId) => (
                  <span key={providerId} className="rounded-full bg-[#15EA3E]/10 px-2.5 py-1 text-[10px] font-black text-[#15EA3E]">{providerLabels[providerId] || providerId}</span>
                ))}
              </div>
              <button type="button" onClick={() => openPanel('account')} className="mt-3 w-full rounded-xl bg-[#15EA3E] py-2.5 text-[10px] font-black uppercase text-black">Code PIN & biométrie</button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <p className="flex items-center gap-2 text-sm font-black text-white"><Gavel size={16} className="text-[#15EA3E]" /> Sanctions & contestations</p>
              <p className="mt-2 text-[11px] font-semibold leading-relaxed text-white/55">
                {profile?.status === 'suspended' ? 'Ton compte est actuellement suspendu.' : 'Aucune sanction sur ton compte. Merci de respecter les règles de la communauté.'}
              </p>
              <button type="button" onClick={() => showComingSoon('Contester une décision')} className="mt-3 w-full rounded-xl border border-white/10 py-2.5 text-[10px] font-black uppercase text-white/75">Contester une décision</button>
            </div>

            <button type="button" onClick={() => showComingSoon('Sécurité des enfants')} className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-left">
              <Baby size={16} className="text-[#15EA3E]" />
              <span className="flex-1 text-sm font-black text-white">Sécurité des enfants</span>
              <ChevronRight size={15} className="text-white/30" />
            </button>
          </div>
        </PanelShell>
      )}

      {activePanel === 'support' && (
        <PanelShell title="Support AfriZia" subtitle="Aide & retours" busy={busy} status={status} onClose={() => setActivePanel(null)}>
          <div className="grid grid-cols-3 gap-2">
            {([
              ['bug', 'Signaler un bug', <Bug key="bug" size={16} />],
              ['feature', 'Proposer une idée', <Lightbulb key="feature" size={16} />],
              ['rating', 'Évaluer AfriZia', <Star key="rating" size={16} />]
            ] as ['bug' | 'feature' | 'rating', string, ReactNode][]).map(([kind, label, icon]) => (
              <button
                key={kind}
                type="button"
                onClick={() => { setFeedbackKind(kind); setStatus(''); }}
                className={cn('flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-[10px] font-black', feedbackKind === kind ? 'border-[#15EA3E] bg-[#15EA3E] text-black' : 'border-white/10 bg-white/[0.04] text-white/70')}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
          <form onSubmit={sendFeedback} className="mt-3 space-y-3">
            {feedbackKind === 'rating' && (
              <div className="flex justify-center gap-1.5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button key={value} type="button" onClick={() => setAppRating(value)} aria-label={`${value} étoile${value > 1 ? 's' : ''}`} className="p-1">
                    <Star size={28} className={value <= appRating ? 'fill-[#FFD84D] text-[#FFD84D]' : 'text-white/25'} />
                  </button>
                ))}
              </div>
            )}
            <textarea
              value={feedbackText}
              onChange={(event) => setFeedbackText(event.target.value)}
              rows={4}
              placeholder={feedbackKind === 'bug' ? 'Décris le problème : écran, action, message affiché...' : feedbackKind === 'feature' ? 'Décris la fonctionnalité que tu aimerais voir...' : 'Un commentaire (facultatif)'}
              className="w-full resize-none rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-semibold outline-none focus:border-[#15EA3E]/50"
            />
            <button type="submit" disabled={busy} className="h-12 w-full rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-widest text-black disabled:bg-white/10 disabled:text-white/35">
              Envoyer
            </button>
          </form>
          <button type="button" onClick={() => showComingSoon('Centre d’aide')} className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left">
            <LifeBuoy size={16} className="text-[#15EA3E]" />
            <span className="flex-1 text-xs font-black text-white">Centre d’aide</span>
            <ChevronRight size={15} className="text-white/30" />
          </button>
        </PanelShell>
      )}
    </div>
  );
}
