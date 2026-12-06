import React, { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import { AfriZiaIcon, AfriZiaIconName } from '../components/AfriZiaIcon';
import { AfriZiaLoadingState } from '../components/AfriZiaLottie';
import { MARKET_CATEGORIES, AfriMarketContent, formatMarketPrice, toCheckoutProduct, useAfriMarket } from '../hooks/useAfriMarket';
import { cn } from '../lib/utils';
import { ZANDO_ICON } from '../lib/branding';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { useAppStore } from '../store/useAppStore';
import { showComingSoon, showFlash, useNotificationCenter } from '../store/useNotificationCenter';
import {
  Bell,
  Boxes,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  Headphones,
  LayoutGrid,
  Lightbulb,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Users,
  WandSparkles,
  MapPin,
  MessageSquareMore,
  Search,
  Mic,
  Camera,
  Flame
} from 'lucide-react';

type SortMode = 'popular' | 'newest' | 'village' | 'price';

type MarketChannel = {
  id: string;
  label: string;
  description: string;
  icon: AfriZiaIconName;
  categories: string[];
  keywords: string[];
  subsections: string[];
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<{ length: number; isFinal?: boolean; 0?: { transcript?: string } }> }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

const marketChannels: MarketChannel[] = [
  {
    id: 'all',
    label: 'Tout',
    description: 'Tout le marché AfriZia',
    icon: 'market',
    categories: [],
    keywords: [],
    subsections: ['Coup de coeur', 'Top vendu', 'Prêt à expédier', 'Livraison gratuite']
  },
  {
    id: 'wholesale',
    label: 'En gros',
    description: 'Lots, cartons, palettes et volumes business',
    icon: 'hub',
    categories: ['Agro', 'Alimentaire', 'Boissons', 'Fournitures', 'BTP', 'Materiaux', 'Electronique', 'Mode'],
    keywords: ['gros', 'lot', 'carton', 'palette', 'stock', 'volume', 'b2b', 'import', 'distribution'],
    subsections: ['Lots populaires', 'Prix revendeur', 'Importateurs', 'Stocks disponibles']
  },
  {
    id: 'retail',
    label: 'En détail',
    description: 'Articles prêts pour l’achat immédiat',
    icon: 'cart',
    categories: ['Mode', 'Beaute', 'Téléphones', 'Informatique', 'Maison', 'Meubles', 'Restauration', 'Enfants', 'Bebe', 'Luxe'],
    keywords: ['detail', 'unite', 'piece', 'nouveau', 'boutique', 'client'],
    subsections: ['Nouveautés', 'Petits prix', 'Prêt à livrer', 'Tendance locale']
  },
  {
    id: 'producers',
    label: 'Producteurs',
    description: 'Production locale, agricole et industrielle',
    icon: 'work',
    categories: ['Agriculture', 'Elevage', 'Agro', 'Artisanat', 'BTP', 'Materiaux', 'Energie'],
    keywords: ['producteur', 'production', 'usine', 'ferme', 'cooperative', 'agricole', 'manufacture'],
    subsections: ['Production locale', 'Direct ferme', 'Usines', 'Coopératives']
  },
  {
    id: 'suppliers',
    label: 'Fournisseurs',
    description: 'Réseau fournisseur, sourcing et distribution',
    icon: 'order',
    categories: ['Fournitures', 'Bureau', 'Electronique', 'Pièces auto', 'Livraison', 'Services', 'BTP'],
    keywords: ['fournisseur', 'sourcing', 'distributeur', 'grossiste', 'approvisionnement', 'supply'],
    subsections: ['Fournisseurs vérifiés', 'B2B rapide', 'Contrats', 'Réassort']
  },
  {
    id: 'services',
    label: 'Services',
    description: 'Services, réparation, formation, immo et mobilité',
    icon: 'flash',
    categories: ['Services', 'Livraison', 'Reparations', 'Formation', 'Emploi', 'Immobilier', 'Voyage', 'Restauration', 'Evenements'],
    keywords: ['service', 'reparation', 'formation', 'location', 'event', 'restaurant', 'livraison', 'transport', 'immo'],
    subsections: ['Services proches', 'Disponible aujourd’hui', 'Pro vérifié', 'Réponse rapide']
  }
];

const zandoTools = [
  { id: 'categories', title: 'Explorer les catégories', subtitle: 'Des milliers de produits', icon: LayoutGrid, tone: 'from-[#0E9F4F] to-[#0B7A3C]' },
  { id: 'quote', title: 'Demander un devis', subtitle: 'Obtenez rapidement un meilleur prix', icon: FileText, tone: 'from-[#2563EB] to-[#1D4ED8]' },
  { id: 'custom', title: 'Personnalisation rapide', subtitle: 'Produits sur mesure', icon: WandSparkles, tone: 'from-[#F59E0B] to-[#EA7A0B]' },
  { id: 'inspiration', title: 'Inspiration', subtitle: 'Découvrez les tendances', icon: Lightbulb, tone: 'from-[#8B5CF6] to-[#6D28D9]' }
] as const;

const ZANDO_TOOL_CHIPS: Record<string, { label: string; tone: string }> = {
  categories: { label: 'Catégories', tone: 'is-green' },
  quote: { label: 'Devis', tone: 'is-blue' },
  custom: { label: 'Personnaliser', tone: 'is-orange' },
  inspiration: { label: 'Idées', tone: 'is-purple' }
};

const toMillis = (value: unknown) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Date.parse(value) || 0;
  if (value && typeof value === 'object' && 'seconds' in value) return Number((value as { seconds?: number }).seconds || 0) * 1000;
  return 0;
};

const buyingModes = [
  { id: 'retail', title: 'Détail', subtitle: 'À l’unité', body: 'Pour vos besoins personnels', icon: ShoppingBag },
  { id: 'wholesale', title: 'Gros', subtitle: 'Prix en volume', body: 'Idéal pour les professionnels', icon: Boxes },
  { id: 'village', title: 'Village d’achat', subtitle: 'Achats groupés', body: 'Achetez ensemble et payez moins', icon: Users }
] as const;

const villageReasons = [
  'Des prix encore plus bas',
  'Achats groupés entre membres',
  'Soutien aux producteurs locaux',
  'Idéal pour les communautés, associations, villages et entreprises'
];

const villageSteps = [
  'Rejoignez un village d’achat',
  'Invitez d’autres acheteurs',
  'Payez moins et bénéficiez d’une livraison groupée'
];

const zandoTrustBadges = [
  { title: 'Qualité garantie', subtitle: 'Produits vérifiés', icon: ShieldCheck },
  { title: 'Paiement sécurisé', subtitle: '100 % sécurisé', icon: CheckCircle2 },
  { title: 'Livraison à temps', subtitle: 'Partout en Afrique', icon: Truck },
  { title: 'Support 24/7', subtitle: 'À votre écoute', icon: Headphones }
];

const zandoFooterColumns = [
  { title: 'À propos', links: ['Qui sommes-nous', 'Carrières', 'Presse'] },
  { title: 'Aide', links: ['Centre d’aide', 'Nous contacter', 'FAQ'] },
  { title: 'Légal', links: ['Conditions d’utilisation', 'Politique de confidentialité', 'Mentions légales'] }
];

const regionFilters = ['Toutes régions', 'Kinshasa', 'Goma', 'Lubumbashi', 'Bukavu', 'Brazzaville', 'Abidjan', 'Dakar'];
const countryFilters = ['Tous pays', 'RDC', 'Congo', 'Côte d’Ivoire', 'Sénégal', 'Cameroun', 'Rwanda'];
const cityFilters = ['Toutes villes', 'Kinshasa', 'Goma', 'Lubumbashi', 'Bukavu', 'Matadi', 'Bunia', 'Kolwezi'];
const bannerSlides = [
  {
    image: 'https://res.cloudinary.com/dh0ilegll/image/upload/v1782950736/afrissel/market-banners/portrait-woman-working-dried-flowers-shop.jpg',
    eyebrow: 'Stand créateur',
    title: 'Transforme ton atelier en vitrine AfriZia.',
    body: 'Expose tes produits, crée un Village d’achat et vends avec livraison Safari.'
  },
  {
    image: 'https://res.cloudinary.com/dh0ilegll/image/upload/v1782950755/afrissel/market-banners/african-woman-posing-studio.jpg',
    eyebrow: 'Boutique locale',
    title: 'Découvre les offres qui font bouger le marché.',
    body: 'Mode, services, fournisseurs et Prix Village dans une seule expérience.'
  }
];

const imageSearchAliases: Array<{ tests: string[]; terms: string }> = [
  { tests: ['flower', 'flowers', 'fleur', 'fleurs', 'dried'], terms: 'fleurs décoration artisanat maison' },
  { tests: ['woman', 'femme', 'mode', 'studio', 'posing'], terms: 'mode beauté boutique femme' },
  { tests: ['phone', 'telephone', 'mobile', 'smartphone'], terms: 'téléphones tech électronique' },
  { tests: ['shoe', 'chaussure', 'sneaker'], terms: 'mode chaussures' },
  { tests: ['food', 'restaurant', 'plat', 'cuisine'], terms: 'restauration alimentaire' },
  { tests: ['house', 'home', 'maison', 'immo'], terms: 'immobilier maison' },
  { tests: ['car', 'auto', 'voiture'], terms: 'auto pièces auto' }
];

const cleanSearchText = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\.[^.]+$/g, '')
  .replace(/[-_()[\]{}]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const inferImageSearchTerms = (fileName: string, barcodeValue = '') => {
  const cleanName = cleanSearchText(fileName);
  const normalizedName = cleanName.toLowerCase();
  const aliases = imageSearchAliases
    .filter((alias) => alias.tests.some((test) => normalizedName.includes(test)))
    .map((alias) => alias.terms);
  const baseTerms = cleanName.split(' ').filter((word) => word.length > 2).join(' ');
  return [barcodeValue, ...aliases, baseTerms].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
};

const getScore = (product: AfriMarketContent) =>
  (product.likesCount || 0) * 2 + (product.buyersCount || 0) * 3 + (product.sharesCount || 0);

const productText = (product: AfriMarketContent) => [
  product.title,
  product.description,
  product.authorName,
  product.category
].join(' ').toLowerCase();

const matchesChannel = (product: AfriMarketContent, channel: MarketChannel) => {
  if (channel.id === 'all') return true;
  const text = productText(product);
  return channel.categories.includes(product.category) || channel.keywords.some((keyword) => text.includes(keyword));
};

const getShelfProducts = (products: AfriMarketContent[], shelf: string) => {
  const sorted = [...products];

  if (shelf.includes('Top vendu')) {
    return sorted.sort((first, second) => (second.buyersCount || 0) - (first.buyersCount || 0)).slice(0, 8);
  }
  if (shelf.includes('AfriAI') || shelf.includes('recherche')) {
    return sorted.sort((first, second) => getScore(second) - getScore(first)).slice(0, 8);
  }
  if (shelf.includes('expédier') || shelf.includes('livrer') || shelf.includes('Livraison')) {
    return sorted
      .filter((product) => ['Livraison', 'Alimentaire', 'Restauration', 'Téléphones', 'Mode'].includes(product.category) || product.price === product.villagePrice)
      .sort((first, second) => getScore(second) - getScore(first))
      .slice(0, 8);
  }
  if (shelf.includes('gratuit')) {
    return sorted.filter((product) => Number(product.villagePrice || product.price || 0) > 0).slice(0, 8);
  }

  return sorted.sort((first, second) => getScore(second) - getScore(first)).slice(0, 8);
};

function MiniMarketCard({ product, label }: { key?: React.Key; product: AfriMarketContent; label?: string }) {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => navigate(`/market/${product.id}`)}
      className="market-shelf-card w-[148px] shrink-0 overflow-hidden rounded-[1.15rem] border border-white/10 bg-white/[0.04] text-left active:scale-[0.98]"
    >
      <div className="relative h-28 bg-[#050505]">
        <img loading="lazy" decoding="async" src={product.coverURL || '/afrimarket.jpeg'} alt={product.title} className="h-full w-full object-cover" />
        {label && (
          <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-1 text-[8px] font-black uppercase tracking-wider text-[#15EA3E]">
            {label}
          </span>
        )}
      </div>
      <div className="p-2.5">
        <p className="line-clamp-2 min-h-[28px] text-[11px] font-black leading-tight text-white">{product.title}</p>
        <p className="mt-1 text-[11px] font-black text-[#15EA3E]">
          {formatMarketPrice(product.villagePrice || product.price, product.currency) || 'Voir prix'}
        </p>
        <p className="mt-1 truncate text-[9px] font-bold uppercase tracking-wide text-white/38">{product.category}</p>
      </div>
    </button>
  );
}

export default function MarketHome() {
  const { marketProducts, loading, error } = useAfriMarket();
  const navigate = useNavigate();
  const { user, profile } = useFirebaseAuth();
  const cart = useAppStore((state) => state.cart);
  const openCheckout = useAppStore((state) => state.openCheckout);
  const unreadNotifications = useNotificationCenter((state) => state.items.filter((item) => !item.read).length);
  const [villageHowOpen, setVillageHowOpen] = useState(false);
  const [activeBuyingMode, setActiveBuyingMode] = useState<'retail' | 'wholesale' | 'village'>('retail');
  const categoriesRef = useRef<HTMLElement | null>(null);
  const villagePanelRef = useRef<HTMLElement | null>(null);
  const [searchParams] = useSearchParams();
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const voiceRecognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceTimeoutRef = useRef<number | null>(null);
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('Tout');
  const [activeChannelId, setActiveChannelId] = useState('all');
  const [activeSubsection, setActiveSubsection] = useState('Tous');
  const [sortMode, setSortMode] = useState<SortMode>('popular');
  const [region, setRegion] = useState(regionFilters[0]);
  const [country, setCountry] = useState(countryFilters[0]);
  const [city, setCity] = useState(cityFilters[0]);
  const [searchStatus, setSearchStatus] = useState('');
  const [listening, setListening] = useState(false);
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  const [imageSearchPreview, setImageSearchPreview] = useState('');
  const [imageSearchTerms, setImageSearchTerms] = useState('');
  const [imageSearchName, setImageSearchName] = useState('');

  useEffect(() => {
    const searchFromUrl = searchParams.get('search') || '';
    if (searchFromUrl) {
      setQuery(searchFromUrl);
      setSearchStatus(`Recherche: ${searchFromUrl}`);
    }
  }, [searchParams]);

  const activeChannel = marketChannels.find((channel) => channel.id === activeChannelId) || marketChannels[0];
  const subsectionFilters = ['Tous', ...activeChannel.subsections];
  const normalizedQuery = query.trim().toLowerCase();

  const userInitials = useMemo(() => {
    const name = String(profile?.displayName || profile?.businessName || user?.displayName || '').trim();
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
  }, [profile?.displayName, profile?.businessName, user?.displayName]);

  const deliveryPlace = [profile?.city, profile?.country].filter(Boolean).join(', ');

  // Catégories en « stories » : une image réelle par catégorie, anneau vert s'il y a des nouveautés (7 jours).
  const categoryStories = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const stories = new Map<string, { name: string; image: string; fresh: boolean }>();
    marketProducts.forEach((product) => {
      if (!product.category) return;
      const current = stories.get(product.category);
      const fresh = toMillis(product.createdAt) > weekAgo;
      if (!current) stories.set(product.category, { name: product.category, image: product.coverURL, fresh });
      else if (fresh || !current.image) stories.set(product.category, { ...current, image: current.image || product.coverURL, fresh: current.fresh || fresh });
    });
    return [...stories.values()].sort((first, second) => Number(second.fresh) - Number(first.fresh)).slice(0, 10);
  }, [marketProducts]);

  // Offres flash : uniquement de vraies réductions (prix barré > prix promo).
  const flashOffers = useMemo(() => marketProducts
    .filter((product) => Number(product.regularPrice) > 0 && Number(product.salePrice) > 0 && Number(product.salePrice) < Number(product.regularPrice))
    .map((product) => ({
      product,
      salePrice: Number(product.salePrice),
      discount: Math.round((1 - Number(product.salePrice) / Number(product.regularPrice)) * 100)
    }))
    .filter((offer) => offer.discount >= 1)
    .sort((first, second) => second.discount - first.discount)
    .slice(0, 4), [marketProducts]);

  const filteredProducts = useMemo(() => {
    const nextProducts = marketProducts.filter((product) => {
      const text = productText(product);
      const matchesCategory = activeCategory === 'Tout' || product.category === activeCategory;
      const matchesQuery = !normalizedQuery || text.includes(normalizedQuery);
      const matchesRegion = region === 'Toutes régions' || text.includes(region.toLowerCase());
      const matchesCountry = country === 'Tous pays' || text.includes(country.toLowerCase());
      const matchesCity = city === 'Toutes villes' || text.includes(city.toLowerCase());
      const matchesSubsection = activeSubsection === 'Tous'
        || (activeSubsection.includes('Livraison') && ['Livraison', 'Restauration', 'Alimentaire'].includes(product.category))
        || (activeSubsection.includes('Top') && (product.buyersCount || 0) > 0)
        || (activeSubsection.includes('Prix') && Boolean(product.villagePrice))
        || (activeSubsection.includes('vérifié') || activeSubsection.includes('Pro') ? Boolean(product.authorId) : true);

      return matchesChannel(product, activeChannel) && matchesCategory && matchesQuery && matchesRegion && matchesCountry && matchesCity && matchesSubsection;
    });

    return nextProducts.sort((first, second) => {
      if (sortMode === 'newest') return String(second.createdAt || '').localeCompare(String(first.createdAt || ''));
      if (sortMode === 'village') return (second.buyersCount || 0) - (first.buyersCount || 0);
      if (sortMode === 'price') return (first.villagePrice || first.price || 0) - (second.villagePrice || second.price || 0);
      return getScore(second) - getScore(first);
    });
  }, [activeCategory, activeChannel, activeSubsection, city, country, marketProducts, normalizedQuery, region, sortMode]);

  const popularProducts = useMemo(() => (
    [...marketProducts].sort((first, second) => getScore(second) - getScore(first)).slice(0, 4)
  ), [marketProducts]);
  const featuredProduct = popularProducts[0] || filteredProducts[0];
  const secondaryPopularProducts = popularProducts.slice(1, 4);
  const shelfSections = [
    'Coup de coeur',
    'Sur base de tes recherches',
    'Ce qu’AfriAI te propose',
    'Top vendu de la semaine',
    'Prêt à être expédié',
    'Prêt pour la livraison',
    'Livraison gratuite'
  ];

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveBannerIndex((current) => (current + 1) % bannerSlides.length);
    }, 4200);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => () => {
    if (voiceTimeoutRef.current) window.clearTimeout(voiceTimeoutRef.current);
    voiceRecognitionRef.current?.abort();
  }, []);

  useEffect(() => () => {
    if (imageSearchPreview) URL.revokeObjectURL(imageSearchPreview);
  }, [imageSearchPreview]);

  const stopVoiceSearch = () => {
    if (voiceTimeoutRef.current) {
      window.clearTimeout(voiceTimeoutRef.current);
      voiceTimeoutRef.current = null;
    }
    voiceRecognitionRef.current?.stop();
    voiceRecognitionRef.current = null;
    setListening(false);
  };

  const startVoiceSearch = async () => {
    if (listening) {
      stopVoiceSearch();
      return;
    }

    const SpeechRecognition = ((window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionConstructor }).webkitSpeechRecognition);

    if (!SpeechRecognition) {
      setSearchStatus('Recherche vocale non supportée ici. Utilise Chrome ou Safari récent, ou écris ta recherche.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices?.getUserMedia?.({ audio: true });
      stream?.getTracks().forEach((track) => track.stop());
    } catch {
      setSearchStatus('Micro refusé. Autorise le micro pour lancer la recherche vocale.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'fr-FR';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';

      Array.from({ length: event.results.length }).forEach((_, index) => {
        const result = event.results[index];
        const transcript = result?.[0]?.transcript?.trim() || '';
        if (!transcript) return;
        if (result.isFinal) finalText += ` ${transcript}`;
        else interimText += ` ${transcript}`;
      });

      const nextText = (finalText || interimText).trim();
      if (!nextText) return;

      setQuery(nextText);
      setSearchStatus(finalText.trim() ? `Recherche vocale lancée: ${finalText.trim()}` : `Écoute: ${interimText.trim()}`);
    };
    recognition.onerror = (event) => {
      const errorMessages: Record<string, string> = {
        'not-allowed': 'Micro bloqué. Autorise le micro dans le navigateur.',
        'no-speech': 'Aucune voix détectée. Réessaie en parlant plus près du micro.',
        network: 'Réseau instable pour la reconnaissance vocale.',
        'audio-capture': 'Aucun micro détecté.'
      };
      setSearchStatus(errorMessages[event?.error || ''] || 'Recherche vocale interrompue.');
      setListening(false);
    };
    recognition.onend = () => {
      if (voiceTimeoutRef.current) {
        window.clearTimeout(voiceTimeoutRef.current);
        voiceTimeoutRef.current = null;
      }
      voiceRecognitionRef.current = null;
      setListening(false);
    };

    try {
      voiceRecognitionRef.current = recognition;
      setListening(true);
      setSearchStatus('Parle maintenant...');
      recognition.start();
      voiceTimeoutRef.current = window.setTimeout(() => {
        stopVoiceSearch();
      }, 9000);
    } catch {
      setListening(false);
      setSearchStatus('Impossible de lancer le micro. Réessaie après avoir autorisé l’accès.');
    }
  };

  const handlePhotoSearch = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    event.target.value = '';
    if (!file) return;

    if (imageSearchPreview) URL.revokeObjectURL(imageSearchPreview);
    const previewUrl = URL.createObjectURL(file);
    setImageSearchPreview(previewUrl);
    setImageSearchName(file.name);
    setSearchStatus('Analyse de l’image...');

    let barcodeValue = '';
    const BarcodeDetector = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
    if (BarcodeDetector) {
      try {
        const bitmap = await createImageBitmap(file);
        const detector = new BarcodeDetector({ formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'upc_a', 'upc_e'] });
        const codes = await detector.detect(bitmap);
        bitmap.close();
        barcodeValue = codes.map((code) => code.rawValue).filter(Boolean).join(' ');
      } catch {
        barcodeValue = '';
      }
    }

    const terms = inferImageSearchTerms(file.name, barcodeValue);
    setImageSearchTerms(terms);
    setQuery(terms);
    setSearchStatus(barcodeValue ? 'Code détecté dans l’image. Recherche lancée.' : 'Image chargée. Ajuste les mots-clés si nécessaire.');
  };

  const applyImageSearchTerms = () => {
    const terms = imageSearchTerms.trim();
    if (!terms) {
      setSearchStatus('Ajoute au moins un mot-clé pour rechercher avec cette image.');
      return;
    }
    setQuery(terms);
    setSearchStatus(`Recherche image: ${terms}`);
  };

  const handleTool = (toolId: string) => {
    if (toolId === 'categories') {
      categoriesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (toolId === 'quote') {
      showComingSoon('La demande de devis');
      return;
    }
    if (toolId === 'custom') {
      showComingSoon('La personnalisation des produits');
      return;
    }
    navigate('/feed');
  };

  const chooseBuyingMode = (modeId: 'retail' | 'wholesale' | 'village') => {
    setActiveBuyingMode(modeId);
    if (modeId === 'village') {
      setSortMode('village');
      villagePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setActiveChannelId(modeId);
    setActiveSubsection('Tous');
  };

  const openCart = () => {
    if (!cart.length) {
      showFlash('Ton panier est vide pour le moment.', 'info');
      return;
    }
    openCheckout(cart[0]);
  };

  return (
    <div className="market-home flex min-h-full w-full max-w-full flex-col overflow-x-hidden bg-black text-white">
      <div className="zando-top px-4 pb-1 pt-4">
        <input ref={photoInputRef} type="file" accept="image/*" capture="environment" onChange={handlePhotoSearch} className="hidden" />
        <div className="flex items-center gap-3">
          <Link to={user ? '/profile' : '/login'} className="zando-avatar flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full text-[15px] font-black" aria-label="Mon compte">
            {profile?.photoURL ? <img loading="lazy" decoding="async" src={profile.photoURL} alt="" className="h-full w-full object-cover" /> : (userInitials || <AfriZiaIcon name="profile" size={18} />)}
          </Link>
          <Link to={user ? '/profile?panel=profile' : '/login'} className="min-w-0 flex-1">
            <span className="zando-muted block text-[11.5px] font-semibold">Livraison à</span>
            <span className="zando-ink flex items-center gap-1 text-[15px] font-black leading-tight">
              <MapPin size={15} className="zando-green shrink-0" />
              <span className="truncate">{deliveryPlace || 'Choisir mon adresse'}</span>
            </span>
          </Link>
          <Link to="/chat" className="zando-soft-square flex h-11 w-11 shrink-0 items-center justify-center rounded-[1rem]" aria-label="Messages">
            <MessageSquareMore size={20} />
          </Link>
          <button type="button" onClick={openCart} className="zando-cart relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[1rem]" aria-label="Panier">
            <ShoppingCart size={20} />
            {cart.length > 0 && <span className="zando-cart-badge absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-black">{cart.length}</span>}
          </button>
        </div>

        <Link to="/market" className="mt-4 flex items-end gap-2.5">
          <span className="zando-brand-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.9rem]"><ShoppingBag size={19} /></span>
          <span className="zando-ink text-[30px] font-black leading-none tracking-tight">Zando<span className="zando-green">.</span></span>
          <span className="zando-muted mb-0.5 truncate text-[12px] font-semibold">L’Afrique à portée de main</span>
        </Link>

        <div className="zando-search mt-4 flex min-w-0 items-center gap-2 rounded-full py-1.5 pl-4 pr-1.5">
          <Search size={18} className="zando-muted shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un produit..."
            className="zando-ink h-9 w-full min-w-0 border-none bg-transparent text-[14px] font-semibold outline-none"
          />
          <button type="button" onClick={startVoiceSearch} className={cn('zando-search-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full', listening && 'is-active')} aria-label="Recherche vocale">
            <Mic size={17} />
          </button>
          <button type="button" onClick={() => photoInputRef.current?.click()} className={cn('zando-search-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full', imageSearchPreview && 'is-active')} aria-label="Recherche par photo">
            <Camera size={17} />
          </button>
        </div>
        {searchStatus && (
          <p className="mt-2 rounded-full border border-[#15EA3E]/20 bg-[#15EA3E]/10 px-3 py-1.5 text-[10px] font-bold text-[#15EA3E]">
            {searchStatus}
          </p>
        )}
        {imageSearchPreview && (
          <div className="mt-3 rounded-[1.25rem] border border-white/10 bg-[#050505]/95 p-3 shadow-[0_18px_38px_rgba(0,0,0,0.32)]">
            <div className="flex gap-3">
              <img loading="lazy" decoding="async" src={imageSearchPreview} alt="Recherche image" className="h-20 w-20 shrink-0 rounded-2xl object-cover" />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-black text-white">Recherche par image</p>
                    <p className="mt-0.5 truncate text-[10px] font-semibold text-white/38">{imageSearchName}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(imageSearchPreview);
                      setImageSearchPreview('');
                      setImageSearchTerms('');
                      setImageSearchName('');
                      setSearchStatus('');
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/45"
                    aria-label="Fermer la recherche image"
                  >
                    <AfriZiaIcon name="close" size={13} />
                  </button>
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={imageSearchTerms}
                    onChange={(event) => setImageSearchTerms(event.target.value)}
                    placeholder="Ex: fleurs, mode, téléphone..."
                    className="h-10 min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/35 px-3 text-xs font-semibold text-white outline-none focus:border-[#15EA3E]/45"
                  />
                  <button
                    type="button"
                    onClick={applyImageSearchTerms}
                    className="h-10 rounded-2xl bg-[#15EA3E] px-4 text-[10px] font-black uppercase tracking-wider text-black"
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {categoryStories.length > 0 && (
        <section className="scrollbar-hide flex gap-3 overflow-x-auto px-4 pt-3" aria-label="Catégories">
          {categoryStories.map((story) => (
            <button
              key={story.name}
              type="button"
              onClick={() => { setActiveCategory(story.name); categoriesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}
              className="flex w-[4.4rem] shrink-0 flex-col items-center gap-1.5"
            >
              <span className={cn('zando-story-ring flex h-[4.2rem] w-[4.2rem] items-center justify-center rounded-full p-[3px]', story.fresh && 'is-fresh', activeCategory === story.name && 'is-fresh')}>
                <img loading="lazy" decoding="async" src={story.image || '/afrimarket.jpeg'} alt="" className="h-full w-full rounded-full object-cover" />
              </span>
              <span className="zando-ink w-full truncate text-center text-[11.5px] font-bold">{story.name}</span>
            </button>
          ))}
        </section>
      )}

      <section className="scrollbar-hide flex gap-2 overflow-x-auto px-4 pt-3" aria-label="Outils Zando">
        {zandoTools.map((tool) => {
          const Icon = tool.icon;
          const chip = ZANDO_TOOL_CHIPS[tool.id];
          return (
            <button key={tool.id} type="button" onClick={() => handleTool(tool.id)} className={cn('zando-chip flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-[13px] font-black', chip.tone)} title={tool.subtitle}>
              <Icon size={16} /> {chip.label}
            </button>
          );
        })}
      </section>

      <section className="px-4 pt-4">
        <div className="zando-modes relative overflow-hidden rounded-[1.7rem] p-4">
          <h2 className="zando-on-dark text-[17px] font-black">Comment voulez-vous acheter ?</h2>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {buyingModes.map((mode) => {
              const Icon = mode.icon;
              const active = activeBuyingMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => chooseBuyingMode(mode.id)}
                  aria-pressed={active}
                  className={cn('zando-mode flex min-h-[6.2rem] flex-col justify-between rounded-[1.15rem] p-3 text-left', active && 'is-active')}
                >
                  <Icon size={20} className="zando-mode-icon" />
                  <span>
                    <span className="zando-mode-title block text-[15px] font-black leading-tight">{mode.id === 'village' ? 'Village' : mode.title}</span>
                    <span className="zando-mode-sub mt-0.5 block text-[11px] font-semibold leading-tight">{mode.subtitle}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {flashOffers.length > 0 && (
        <section className="px-4 pt-5">
          <h2 className="zando-ink flex items-center gap-2 text-[18px] font-black"><Flame size={19} className="text-[#FF7A1A]" /> Offres flash</h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {flashOffers.map(({ product, discount, salePrice }) => (
              <Link key={product.id} to={`/market/${product.id}`} className="zando-card overflow-hidden rounded-[1.3rem]">
                <span className="relative block aspect-[4/3] overflow-hidden">
                  <img loading="lazy" decoding="async" src={product.coverURL || '/afrimarket.jpeg'} alt={product.title} className="h-full w-full object-cover" />
                  <span className="zando-flash-badge absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-black">−{discount} %</span>
                </span>
                <span className="block px-3 pb-3 pt-2">
                  <span className="zando-ink block truncate text-[13px] font-black">{product.title}</span>
                  <span className="zando-green block text-[15px] font-black">{formatMarketPrice(salePrice, product.currency || 'USD')}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section ref={villagePanelRef} className="scroll-mt-28 px-4 pt-3">
        <div className="zando-panel overflow-hidden rounded-[1.4rem] border border-amber-300/30 bg-[linear-gradient(135deg,rgba(251,191,36,0.10),rgba(21,234,62,0.06))] p-3.5">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#15EA3E] text-black">
              <Users size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-black text-white">Village d’achat</p>
              <p className="text-[11px] font-bold text-white/60">Achetez ensemble et payez moins !</p>
            </div>
            <button
              type="button"
              onClick={() => setVillageHowOpen((current) => !current)}
              className="flex shrink-0 items-center gap-1 rounded-full border border-[#15EA3E]/40 px-2.5 py-1.5 text-[10px] font-black text-[#15EA3E]"
              aria-expanded={villageHowOpen}
            >
              Comment ça marche ?
              <ChevronDown size={13} className={cn('transition-transform', villageHowOpen && 'rotate-180')} />
            </button>
          </div>
          <p className="mt-3 text-[12px] font-black text-white">Pourquoi le prix village ?</p>
          <ul className="mt-1.5 space-y-1">
            {villageReasons.map((reason) => (
              <li key={reason} className="flex items-start gap-2 text-[11px] font-semibold leading-snug text-white/72">
                <CheckCircle2 size={14} className="mt-[1px] shrink-0 text-[#15EA3E]" />
                {reason}
              </li>
            ))}
          </ul>
          {villageHowOpen && (
            <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-3">
              <p className="rounded-xl bg-amber-300/15 px-3 py-2 text-[11px] font-black text-amber-200">Plus nous sommes nombreux, plus le prix baisse !</p>
              <ol className="mt-2 space-y-1.5">
                {villageSteps.map((step, index) => (
                  <li key={step} className="flex items-start gap-2 text-[11px] font-semibold text-white/75">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#15EA3E] text-[10px] font-black text-black">{index + 1}</span>
                    {step}
                  </li>
                ))}
              </ol>
              <p className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-white/50">
                <Clock3 size={12} />
                Chaque village a un objectif de membres et une date limite, affichés sur la page du produit.
              </p>
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => chooseBuyingMode('village')} className="h-10 rounded-xl border border-[#15EA3E]/40 text-[11px] font-black text-[#15EA3E]">
              Voir les prix village
            </button>
            <button
              type="button"
              onClick={() => navigate(user ? '/chat?space=village' : '/login', user ? undefined : { state: { next: '/chat?space=village' } })}
              className="h-10 rounded-xl bg-[#15EA3E] text-[11px] font-black text-black"
            >
              Créer un village
            </button>
          </div>
        </div>
      </section>

      <section className="market-filter-rail scrollbar-hide flex gap-2 overflow-x-auto px-4 py-4">
        {subsectionFilters.map((subsection) => (
          <button
            key={subsection}
            type="button"
            onClick={() => setActiveSubsection(subsection)}
            className={cn(
              'shrink-0 rounded-full px-3 py-2 text-[10px] font-black uppercase tracking-wider',
              activeSubsection === subsection
                ? 'bg-white text-black'
                : 'border border-white/10 bg-white/[0.04] text-white/48'
            )}
          >
            {subsection}
          </button>
        ))}
      </section>

      <section ref={categoriesRef} className="market-filter-rail scrollbar-hide flex gap-2 overflow-x-auto px-4 pb-3">
        {MARKET_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            onClick={() => setActiveCategory(category)}
            className={cn(
              'whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition-colors',
              category === activeCategory
                ? 'bg-[#15EA3E] text-black'
                : 'border border-gray-800 bg-[#0A0A0A] text-gray-400 hover:border-gray-600'
            )}
          >
            {category}
          </button>
        ))}
      </section>

      <section className="market-location-filters grid grid-cols-3 gap-2 px-4 pb-3">
        {[
          { value: region, onChange: setRegion, options: regionFilters, label: 'Région' },
          { value: country, onChange: setCountry, options: countryFilters, label: 'Pays' },
          { value: city, onChange: setCity, options: cityFilters, label: 'Ville' }
        ].map((filter) => (
          <label key={filter.label} className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2">
            <span className="block text-[8px] font-black uppercase tracking-wider text-white/32">{filter.label}</span>
            <select
              value={filter.value}
              onChange={(event) => filter.onChange(event.target.value)}
              className="mt-1 w-full bg-transparent text-[10px] font-black text-white outline-none"
            >
              {filter.options.map((option) => (
                <option key={option} value={option} className="bg-black text-white">
                  {option}
                </option>
              ))}
            </select>
          </label>
        ))}
      </section>

      <section className="market-filter-rail scrollbar-hide flex gap-2 overflow-x-auto px-4 pb-4">
        {[
          { id: 'popular', label: 'Populaires' },
          { id: 'newest', label: 'Récents' },
          { id: 'village', label: 'Prix Village' },
          { id: 'price', label: 'Prix bas' }
        ].map((sort) => (
          <button
            key={sort.id}
            type="button"
            onClick={() => setSortMode(sort.id as SortMode)}
            className={cn(
              'shrink-0 rounded-full px-3 py-2 text-[10px] font-black uppercase tracking-wider',
              sortMode === sort.id
                ? 'bg-[#15EA3E] text-black'
                : 'border border-white/10 bg-white/[0.04] text-white/48'
            )}
          >
            {sort.label}
          </button>
        ))}
      </section>

      {featuredProduct && (
        <section className="px-4 pb-4">
          <div
            role="button"
            tabIndex={0}
            onClick={() => navigate(`/market/${featuredProduct.id}`)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                navigate(`/market/${featuredProduct.id}`);
              }
            }}
            className="market-featured-card relative overflow-hidden rounded-[1.65rem] border border-[#15EA3E]/25 bg-[#071007] p-4 shadow-[0_18px_42px_rgba(0,0,0,0.34),0_0_34px_rgba(21,234,62,0.08)] active:scale-[0.99]"
          >
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_16%,rgba(21,234,62,0.24),transparent_32%),linear-gradient(135deg,rgba(255,255,255,0.06),transparent_48%)]" />
            <div className="relative z-10 flex gap-4">
              <div className="min-w-0 flex-1">
                <div className="inline-flex items-center gap-2 rounded-full bg-[#15EA3E] px-3 py-1 text-[9px] font-black uppercase tracking-[0.16em] text-black">
                  <AfriZiaIcon name="flash" size={12} />
                  Offre à ne pas manquer
                </div>
                <h2 className="mt-3 line-clamp-2 text-lg font-black leading-tight text-white">{featuredProduct.title}</h2>
                <p className="mt-1 line-clamp-2 text-[11px] font-semibold leading-relaxed text-white/50">{featuredProduct.description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-[#15EA3E]/30 bg-[#15EA3E]/10 px-3 py-1 text-[10px] font-black text-[#15EA3E]">
                    {formatMarketPrice(featuredProduct.villagePrice || featuredProduct.price, featuredProduct.currency)}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/44">
                    Prêt pour ZikPay et Safari
                  </span>
                </div>
              </div>
              <div className="h-28 w-28 shrink-0 overflow-hidden rounded-[1.35rem] border border-white/10 bg-black">
                <img loading="lazy" decoding="async" src={featuredProduct.coverURL || '/afrimarket.jpeg'} alt={featuredProduct.title} className="h-full w-full object-cover" />
              </div>
            </div>

            {secondaryPopularProducts.length > 0 && (
              <div className="relative z-10 mt-4 flex gap-2 overflow-x-auto scrollbar-hide">
                {secondaryPopularProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      navigate(`/market/${product.id}`);
                    }}
                    className="flex min-w-[130px] items-center gap-2 rounded-2xl border border-white/10 bg-black/28 p-2 text-left"
                  >
                    <img loading="lazy" decoding="async" src={product.coverURL || '/afrimarket.jpeg'} alt={product.title} className="h-10 w-10 shrink-0 rounded-xl object-cover" />
                    <div className="min-w-0">
                      <p className="truncate text-[10px] font-black text-white">{product.title}</p>
                      <p className="mt-0.5 text-[9px] font-bold text-[#15EA3E]">
                        {formatMarketPrice(product.villagePrice || product.price, product.currency)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {shelfSections.map((section) => {
        const products = getShelfProducts(filteredProducts.length ? filteredProducts : marketProducts, section);
        if (!products.length) return null;

        return (
          <section key={section} className="pb-4">
            <div className="mb-3 flex items-center justify-between px-4">
              <h2 className="text-xs font-black uppercase tracking-[0.18em] text-white/58">{section}</h2>
              <button type="button" onClick={() => setSortMode(section.includes('Top') ? 'village' : 'popular')} className="text-[10px] font-black text-[#15EA3E]">
                Voir
              </button>
            </div>
            <div className="scrollbar-hide flex gap-3 overflow-x-auto px-4">
              {products.map((product) => (
                <MiniMarketCard key={`${section}-${product.id}`} product={product} label={section.includes('AfriAI') ? 'AfriAI' : undefined} />
              ))}
            </div>
          </section>
        );
      })}

      <div className="mb-2 mt-2 flex items-center justify-between px-4">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-400">Stands & Vitrines</h2>
          <p className="mt-1 text-[10px] font-semibold text-gray-600">Produits, services, Prix Village, AfriCoin et FPP</p>
        </div>
        <span className="text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">{filteredProducts.length} actif(s)</span>
      </div>

      {error && (
        <div className="mx-4 mb-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-3 text-xs font-semibold text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <AfriZiaLoadingState label="Chargement du marché" className="min-h-[280px] flex-1 px-8" />
      ) : filteredProducts.length ? (
        <div className="grid grid-cols-2 gap-3 p-4 pb-6">
          {filteredProducts.map((product) => (
            <ProductCard key={product.id} product={toCheckoutProduct(product)} />
          ))}
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-8 pb-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-gray-800 bg-[#050505] text-[#15EA3E]">
            <AfriZiaIcon name="market" size={28} />
          </div>
          <h3 className="mt-5 text-lg font-black text-white">Aucune offre trouvée</h3>
          <p className="mt-2 text-sm leading-relaxed text-gray-500">
            Ajuste le canal, la catégorie ou la ville pour retrouver les offres disponibles.
          </p>
          <Link to="/create/hub" className="mt-5 rounded-2xl bg-[#15EA3E] px-5 py-3 text-xs font-black uppercase tracking-widest text-black">
            Publier un produit
          </Link>
        </div>
      )}

      <section className="px-4 pb-4">
        <div className="relative overflow-hidden rounded-[1.4rem] bg-[linear-gradient(120deg,#0B6B36,#0E9F4F)] p-4 text-white">
          <img loading="lazy" decoding="async" src="/zandofy/group-five-african-american-woman-with-shopping-carts-having-fun-together-outdoor.jpg" alt="" className="absolute inset-y-0 right-0 h-full w-[46%] object-cover opacity-90 [mask-image:linear-gradient(90deg,transparent,black_35%)]" />
          <div className="relative max-w-[60%]">
            <h2 className="text-[15px] font-black leading-tight">Rejoignez la communauté Zando</h2>
            <p className="mt-1.5 text-[11px] font-semibold leading-snug text-white/85">Des milliers de vendeurs, producteurs et acheteurs à travers l’Afrique.</p>
            <button
              type="button"
              onClick={() => navigate(user ? '/profile?panel=business&request=commerce' : '/join')}
              className="mt-3 rounded-full bg-white px-4 py-2 text-[11px] font-black text-[#0B6B36]"
            >
              {user ? 'Ouvrir ma boutique' : 'Créer un compte'}
            </button>
            <p className="mt-2 text-[10px] font-bold italic text-white/80">Une Afrique plus forte, ensemble.</p>
          </div>
        </div>
      </section>

      <section className="zando-light-text grid grid-cols-4 gap-1.5 px-4 pb-5">
        {zandoTrustBadges.map((badge) => {
          const Icon = badge.icon;
          return (
            <div key={badge.title} className="flex flex-col items-center gap-1 text-center">
              <Icon size={22} className="text-[#15EA3E]" />
              <span className="text-[9.5px] font-black leading-tight text-white">{badge.title}</span>
              <span className="text-[8.5px] font-semibold leading-tight text-white/50">{badge.subtitle}</span>
            </div>
          );
        })}
      </section>

      <footer className="zando-footer af-light-on-dark bg-[#0B1210] px-5 pb-28 pt-5 text-white">
        <div className="flex items-center gap-2">
          <img loading="lazy" decoding="async" src={ZANDO_ICON} alt="" className="h-8 w-8 object-contain" />
          <div>
            <p className="text-base font-black leading-none">Zando</p>
            <p className="mt-0.5 text-[10px] font-semibold text-white/55">L’Afrique à portée de clic</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {zandoFooterColumns.map((column) => (
            <div key={column.title}>
              <p className="text-[11px] font-black text-white">{column.title}</p>
              <ul className="mt-1.5 space-y-1">
                {column.links.map((link) => (
                  <li key={link}>
                    <button type="button" onClick={() => (link === 'Qui sommes-nous' ? navigate('/zandofy/about') : showComingSoon(link))} className="text-left text-[10px] font-semibold text-white/55 hover:text-white">
                      {link}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          {[
            ['Facebook', 'f'],
            ['Instagram', 'IG'],
            ['X', 'X'],
            ['YouTube', '▶'],
            ['LinkedIn', 'in']
          ].map(([label, glyph]) => (
            <button key={label} type="button" onClick={() => showComingSoon(`La page ${label} de Zando`)} className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 text-[10px] font-black text-white/80" aria-label={label}>
              {glyph}
            </button>
          ))}
        </div>
        <p className="mt-4 border-t border-white/10 pt-3 text-[9.5px] font-semibold text-white/40">© {new Date().getFullYear()} Zando. Tous droits réservés. · Une Afrique plus forte, ensemble.</p>
      </footer>
    </div>
  );
}
