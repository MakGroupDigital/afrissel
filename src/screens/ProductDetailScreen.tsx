import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { get, onValue, push, ref, serverTimestamp, set, update } from 'firebase/database';
import { AfriZiaIcon, AfriZiaIconName } from '../components/AfriZiaIcon';
import { AfriZiaLoadingState } from '../components/AfriZiaLottie';
import { AfriMarketContent, formatMarketPrice, toCheckoutProduct, useAfriMarket } from '../hooks/useAfriMarket';
import { CheckoutDelivery, useAppStore } from '../store/useAppStore';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { ZandofyDigitalProduct, useZandofyStore } from '../hooks/useZandofyStore';
import { linkProductToABC, shareVillageDealToAfriChat } from '../domains/commerce';
import { realtimeDb } from '../lib/firebase';
import { cn } from '../lib/utils';
import { shareLink } from '../lib/shareLink';
import { CloudinaryResourceType } from '../lib/cloudinary';
import { getZandofyProductShareURL } from '../lib/zandofyShare';
import { showComingSoon } from '../store/useNotificationCenter';

// « Livraison gratuite » reste la première option et celle choisie par défaut.
const deliveryOptions: CheckoutDelivery[] = [
  {
    id: 'intercity_free',
    title: 'Livraison gratuite',
    description: 'Offerte entre villes partenaires.',
    price: 0,
    eta: '2-5 jours'
  },
  {
    id: 'local_express',
    title: 'Express',
    description: 'Livraison rapide dans la même ville.',
    price: 5,
    eta: '24h'
  },
  {
    id: 'pickup',
    title: 'Retrait vendeur',
    description: 'Recupere directement chez le vendeur.',
    price: 0,
    eta: 'Aujourd’hui'
  }
];

// Options visibles mais pas encore tarifées : elles s'activeront quand les tarifs seront fixés.
const upcomingDeliveryOptions = [
  { id: 'standard', title: 'Standard', description: '2 à 3 jours, tarif à venir.' },
  { id: 'economy', title: 'Économique', description: '4 à 7 jours, tarif à venir.' }
];

type ProductInfoTab = 'description' | 'features' | 'specs' | 'qa';

const productAttributeLabels: Array<{ keys: string[]; label: string }> = [
  { keys: ['origin', 'origine'], label: 'Origine' },
  { keys: ['category', 'categorie', 'catégorie'], label: 'Catégorie' },
  { keys: ['packaging', 'conditionnement'], label: 'Conditionnement' },
  { keys: ['type'], label: 'Type' },
  { keys: ['cultivation', 'cultureMethod', 'modeCulture', 'methodeCulture'], label: 'Méthode de culture' },
  { keys: ['storage', 'conservation'], label: 'Conservation' }
];

const paymentMethods = [
  { name: 'AfriMoney', src: '/afrimoneylogo.png' },
  { name: 'M-Pesa', src: '/m-pesa-logo-png_seeklogo-442995.png' },
  { name: 'Airtel Money', src: '/logo airtel money.jpg' },
  { name: 'Orange Money', src: '/Orange_Money-Logo.wine.png' },
  { name: 'Visa et Mastercard', src: '/[CITYPNG.COM]MasterCard & Visa Cards Logos Icons - 1500x1500.png' }
] as const;

function PaymentMethodLogos() {
  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <p className="text-[8px] font-black uppercase tracking-[0.16em] text-white/38">Moyens de paiement disponibles</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {paymentMethods.map((method) => (
          <div key={method.name} title={method.name} className="flex h-8 min-w-10 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-white px-2">
            <img decoding="async" src={method.src} alt={method.name} className="h-5 max-w-10 object-contain" loading="lazy" />
          </div>
        ))}
      </div>
    </div>
  );
}

type ProductReview = {
  id: string;
  authorId: string;
  authorName: string;
  rating: number;
  text: string;
  createdAt: number;
};

type RawUserProfile = {
  displayName?: string;
  businessName?: string;
  email?: string;
  phone?: string;
  photoURL?: string;
  logoURL?: string;
};

type PurchaseVillage = {
  threadId: string;
  title: string;
  inviteLink: string;
  qrUrl: string;
  visibility: 'public' | 'private';
};

const normalizeContactValue = (value: string) => value.trim().toLowerCase().replace(/\s+/g, '');

const digitalDetailMeta: Record<string, {
  label: string;
  icon: AfriZiaIconName;
  promise: string;
  steps: string[];
}> = {
  Formation: {
    label: 'Formation digitale',
    icon: 'school',
    promise: 'Accès progressif aux modules, supports et ressources après paiement.',
    steps: ['Paiement ZikPay', 'Déblocage de l’accès', 'Suivi apprenant']
  },
  'E-book': {
    label: 'Livre digital',
    icon: 'file',
    promise: 'Téléchargement sécurisé du livre ou accès au document livré.',
    steps: ['Achat confirmé', 'Fichier livré', 'Lecture disponible']
  },
  Template: {
    label: 'Template',
    icon: 'app',
    promise: 'Pack modifiable livré avec les fichiers sources et notes du créateur.',
    steps: ['Pack validé', 'Fichiers reçus', 'Utilisation libre']
  },
  Audio: {
    label: 'Audio',
    icon: 'mic',
    promise: 'Pistes, podcast ou pack sonore accessibles immédiatement après paiement.',
    steps: ['Paiement', 'Audio livré', 'Écoute ou téléchargement']
  },
  Vidéo: {
    label: 'Vidéo digitale',
    icon: 'video',
    promise: 'Vidéo, masterclass ou série courte accessible dans ton espace AfriZia.',
    steps: ['Achat', 'Accès vidéo', 'Support vendeur']
  },
  Licence: {
    label: 'Licence',
    icon: 'lock',
    promise: 'Clé, preuve ou instruction d’activation fournie de façon sécurisée.',
    steps: ['Paiement', 'Clé générée', 'Activation']
  },
  Billet: {
    label: 'Billet digital',
    icon: 'scan',
    promise: 'Billet personnalisé avec QR, code-barres et référence unique.',
    steps: ['Achat', 'Billet généré', 'Contrôle par scan']
  },
  'Pack digital': {
    label: 'Pack digital',
    icon: 'order',
    promise: 'Bundle de fichiers, bonus ou accès groupés livrés ensemble.',
    steps: ['Paiement', 'Pack débloqué', 'Bonus accessibles']
  }
};

const getDigitalMeta = (product: AfriMarketContent) => (
  digitalDetailMeta[product.digitalType || ''] || digitalDetailMeta['Pack digital']
);

const getZandofyProductPath = (product: Pick<AfriMarketContent, 'id' | 'storeSlug'>) => (
  product.storeSlug
    ? `/zandofy/${encodeURIComponent(product.storeSlug)}/product/${encodeURIComponent(product.id)}`
    : `/zandofy/product/${encodeURIComponent(product.id)}`
);

const toMarketContent = (product: ZandofyDigitalProduct): AfriMarketContent => ({
  id: product.id,
  authorId: product.authorId,
  authorName: product.storeName || 'Vendeur Zandofy',
  authorAvatar: '',
  title: product.title,
  description: product.description,
  category: 'Zandofy',
  format: 'article',
  media: product.media?.length
    ? product.media.map((item) => ({
        id: item.id,
        provider: 'cloudinary' as const,
        mediaUrl: item.mediaUrl || item.secureUrl || '',
        secureUrl: item.secureUrl || item.mediaUrl || '',
        publicId: item.publicId || '',
        resourceType: (item.resourceType || 'image') as CloudinaryResourceType
      }))
    : [{
        id: `${product.id}_cover`,
        provider: 'cloudinary',
        mediaUrl: product.coverURL,
        secureUrl: product.coverURL,
        publicId: '',
        resourceType: 'image'
      }],
  coverURL: product.coverURL,
  isSellable: true,
  linkedProductId: '',
  linkedProductTitle: '',
  linkedProductImage: '',
  linkedProductPrice: product.price,
  linkedProductCurrency: product.currency,
  price: product.price,
  villagePrice: product.villagePrice || product.price,
  currency: product.currency,
  buyersCount: 0,
  buyersNeeded: 1,
  likesCount: 0,
  commentsCount: 0,
  sharesCount: 0,
  target: 'market',
  offerModule: 'Zandofy',
  isDigital: product.productKind === 'digital',
  digitalType: product.digitalType,
  collection: product.collection,
  storeId: product.storeId,
  storeSlug: product.storeSlug,
  storeName: product.storeName,
  productKind: product.productKind,
  deliveryMode: product.deliveryMode,
  accessNote: product.accessNote,
  productSpec: product.productSpec,
  stock: product.stock,
  stockMode: product.stockMode,
  regularPrice: product.regularPrice,
  salePrice: product.salePrice,
  pricingMode: product.pricingMode,
  isFree: product.isFree,
  fppRate: product.fppRate,
  affiliateEnabled: product.affiliateEnabled,
  affiliateDirectRate: product.affiliateDirectRate,
  affiliateIndirectRate: product.affiliateIndirectRate,
  orderProcessingMode: product.orderProcessingMode,
  sourceProductId: product.sourceProductId,
  sourceProductURL: product.sourceProductURL,
  sourceMarketplace: product.sourceMarketplace,
  sourceSellerId: product.sourceSellerId,
  sourceSellerName: product.sourceSellerName,
  sourcePrice: product.sourcePrice,
  supplierType: product.supplierType,
  supplierId: product.supplierId,
  supplierName: product.supplierName,
  supplierSKU: product.supplierSKU,
  supplierCost: product.supplierCost,
  supplierLeadTimeDays: product.supplierLeadTimeDays,
  dropshippingEnabled: product.dropshippingEnabled,
  sellerMargin: product.sellerMargin,
  publishToZikMart: product.publishToZikMart,
  publishToAfriZia: product.publishToAfriZia,
  status: product.status,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt
});

function ProductGallery({ product }: { product: AfriMarketContent }) {
  const media = product.media.length ? product.media : [{
    id: 'cover',
    secureUrl: product.coverURL,
    mediaUrl: product.coverURL,
    resourceType: 'image' as const,
    provider: 'cloudinary' as const,
    publicId: ''
  }];
  const [activeIndex, setActiveIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const activeMedia = media[activeIndex] || media[0];

  return (
    <section>
      <div className="relative aspect-[4/5] overflow-hidden rounded-[1.8rem] border border-white/10 bg-[#050505]">
        <button type="button" onClick={() => setFullscreen(true)} className="h-full w-full cursor-zoom-in" aria-label="Afficher l’image en plein écran">
          <img loading="lazy" decoding="async" src={activeMedia.secureUrl || activeMedia.mediaUrl} alt={product.title} className="h-full w-full object-cover" />
        </button>
        <div className="absolute left-3 top-3 rounded-full bg-black/70 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">
          {activeIndex + 1}/{media.length}
        </div>
      </div>

      {media.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide">
          {media.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveIndex(index)}
              className={cn(
                'h-16 w-16 shrink-0 overflow-hidden rounded-2xl border bg-[#050505]',
                index === activeIndex ? 'border-[#15EA3E]' : 'border-white/10'
              )}
            >
              <img loading="lazy" decoding="async" src={item.secureUrl || item.mediaUrl} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {fullscreen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/95 p-4" role="dialog" aria-modal="true" onClick={() => setFullscreen(false)}>
          <button type="button" onClick={() => setFullscreen(false)} className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white" aria-label="Fermer l’image"><AfriZiaIcon name="close" size={18} /></button>
          <img loading="lazy" decoding="async" src={activeMedia.secureUrl || activeMedia.mediaUrl} alt={product.title} className="max-h-full max-w-full object-contain" onClick={(event) => event.stopPropagation()} />
        </div>
      )}
    </section>
  );
}

function EmptyDetail() {
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-black px-8 text-center text-white">
      <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-gray-800 bg-[#050505] text-[#15EA3E]">
        <AfriZiaIcon name="market" size={28} />
      </div>
      <h1 className="mt-5 text-lg font-black">Produit introuvable</h1>
      <p className="mt-2 text-sm leading-relaxed text-gray-500">Cet article n'est plus disponible dans le Market.</p>
      <Link to="/market" className="mt-5 rounded-2xl bg-[#15EA3E] px-5 py-3 text-xs font-black uppercase tracking-widest text-black">
        Retour Market
      </Link>
    </div>
  );
}

export default function ProductDetailScreen() {
  const { productId, slug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { abcContents, marketProducts, loading } = useAfriMarket();
  const { products: zandofyProducts, stores: zandofyStores } = useZandofyStore(slug);
  const { user, profile } = useFirebaseAuth();
  const openCheckout = useAppStore((state) => state.openCheckout);
  const addToCart = useAppStore((state) => state.addToCart);
  const cart = useAppStore((state) => state.cart);
  const [selectedDeliveryId, setSelectedDeliveryId] = useState(deliveryOptions[0].id);
  const [infoTab, setInfoTab] = useState<ProductInfoTab>('description');
  const [villageHowOpen, setVillageHowOpen] = useState(false);
  const [buyingMode, setBuyingMode] = useState<'retail' | 'wholesale' | 'village'>('retail');
  const villageSectionRef = useRef<HTMLElement | null>(null);
  const [status, setStatus] = useState('');
  const [villageSharing, setVillageSharing] = useState(false);
  const [villageCreating, setVillageCreating] = useState(false);
  const [villageVisibility, setVillageVisibility] = useState<'public' | 'private'>('private');
  const [purchaseVillage, setPurchaseVillage] = useState<PurchaseVillage | null>(null);
  const [inviteValue, setInviteValue] = useState('');
  const [inviteSending, setInviteSending] = useState(false);
  const [villageStatus, setVillageStatus] = useState('');
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [abcPublishing, setAbcPublishing] = useState(false);
  const [affiliateAttribution, setAffiliateAttribution] = useState<{ id: string; level: 'direct' | 'indirect' } | null>(null);

  useEffect(() => {
    if (!productId) return;
    const storageKey = `afrizia:zandofy-affiliate:${productId}`;
    const params = new URLSearchParams(location.search);
    const referralId = params.get('ref')?.trim() || '';
    const level = params.get('level') === 'indirect' ? 'indirect' : 'direct';

    if (referralId) {
      const attribution = { id: referralId, level } as const;
      window.localStorage.setItem(storageKey, JSON.stringify(attribution));
      setAffiliateAttribution(attribution);
      return;
    }

    try {
      const stored = JSON.parse(window.localStorage.getItem(storageKey) || 'null') as Partial<{ id: string; level: 'direct' | 'indirect' }> | null;
      if (stored?.id) setAffiliateAttribution({ id: stored.id, level: stored.level === 'indirect' ? 'indirect' : 'direct' });
    } catch {
      setAffiliateAttribution(null);
    }
  }, [location.search, productId]);

  const zandofyProduct = useMemo(
    () => zandofyProducts.find((item) => item.id === productId),
    [productId, zandofyProducts]
  );

  const product = useMemo(
    () => (
      marketProducts.find((item) => item.id === productId) ||
      abcContents.find((item) => item.id === productId && item.isSellable) ||
      (zandofyProduct ? toMarketContent(zandofyProduct) : undefined)
    ),
    [abcContents, marketProducts, productId, zandofyProduct]
  );
  const zandofyStore = useMemo(
    () => zandofyStores.find((store) => store.id === product?.storeId || store.slug === product?.storeSlug) || null,
    [product?.storeId, product?.storeSlug, zandofyStores]
  );
  useEffect(() => {
    if (product?.deliveryMode === 'pickup') setSelectedDeliveryId('pickup');
  }, [product?.deliveryMode]);
  const checkoutProduct = useMemo(() => {
    if (!product) return null;
    const baseProduct = toCheckoutProduct(product);
    if (!affiliateAttribution || affiliateAttribution.id === user?.uid) return baseProduct;
    return {
      ...baseProduct,
      affiliateRef: affiliateAttribution.id,
      affiliateLevel: affiliateAttribution.level
    };
  }, [affiliateAttribution, product, user?.uid]);
  const selectedDelivery = product?.deliveryMode === 'pickup'
    ? deliveryOptions.find((option) => option.id === 'pickup') || deliveryOptions[0]
    : deliveryOptions.find((option) => option.id === selectedDeliveryId) || deliveryOptions[0];
  const alreadyInCart = Boolean(checkoutProduct && cart.some((item) => item.id === checkoutProduct.id));
  const reviewAverage = reviews.length
    ? reviews.reduce((total, review) => total + review.rating, 0) / reviews.length
    : 0;
  const afriCoinValue = Math.max(1, Math.round(Number(product?.villagePrice || product?.price || 0) * 2));
  const fppRate = Math.min(Math.max(Number(product?.fppRate || 0), 0), 20);
  const fppValue = Math.round(Number(product?.villagePrice || product?.price || 0) * (fppRate / 100) * 100) / 100;
  const preferenceProducts = useMemo(() => {
    if (!product) return [];
    const activeWords = [
      product.category,
      ...product.title.toLowerCase().split(/\s+/).filter((word) => word.length > 3)
    ];

    return marketProducts
      .filter((item) => item.id !== product.id)
      .map((item) => {
        const text = `${item.title} ${item.description} ${item.category}`.toLowerCase();
        const score = activeWords.reduce((total, word) => total + (word && text.includes(word.toLowerCase()) ? 2 : 0), 0)
          + (item.authorId === product.authorId ? 4 : 0)
          + (item.buyersCount || 0)
          + (item.likesCount || 0);
        return { item, score };
      })
      .filter(({ score }) => score > 0)
      .sort((first, second) => second.score - first.score)
      .map(({ item }) => item)
      .slice(0, 8);
  }, [marketProducts, product]);
  const relatedProducts = useMemo(() => {
    if (!product) return [];
    const merged = [...preferenceProducts, ...marketProducts
      .filter((item) => item.id !== product.id && (item.category === product.category || item.authorId === product.authorId))
      .sort((first, second) => ((second.buyersCount || 0) + (second.likesCount || 0)) - ((first.buyersCount || 0) + (first.likesCount || 0)))
    ];

    return Array.from(new Map(merged.map((item) => [item.id, item])).values()).slice(0, 8);
  }, [marketProducts, preferenceProducts, product]);
  const productBadges = useMemo(() => {
    if (!product) return [];
    return [
      { label: 'Format', value: product.format === 'video' ? 'Vidéo commerce' : product.format === 'gallery' ? 'Galerie' : 'Article', icon: 'video' as const },
      { label: 'Origine', value: product.category === 'Agriculture' || product.category === 'Agro' ? 'Producteur' : product.category === 'Services' ? 'Prestataire' : 'Vendeur', icon: 'work' as const },
      { label: 'Livraison', value: selectedDelivery.price === 0 ? 'Gratuite' : 'Safari prête', icon: 'send' as const },
      { label: 'Achat groupé', value: product.villagePrice ? 'Prix Village' : 'Prix direct', icon: 'hub' as const }
    ];
  }, [product, selectedDelivery.price]);

  useEffect(() => {
    if (!productId) return undefined;

    const reviewsRef = ref(realtimeDb, `productReviews/${productId}`);
    const unsubscribe = onValue(reviewsRef, (snapshot) => {
      const data = snapshot.val() as Record<string, ProductReview> | null;
      const nextReviews = Object.entries(data || {})
        .map(([id, review]) => ({ ...review, id }))
        .sort((first, second) => Number(second.createdAt || 0) - Number(first.createdAt || 0));
      setReviews(nextReviews);
    });

    return unsubscribe;
  }, [productId]);

  if (loading) {
    return (
      <main className="min-h-full bg-black px-8 text-white">
        <AfriZiaLoadingState label="Chargement du produit" className="min-h-full" />
      </main>
    );
  }

  if (!product || !checkoutProduct) {
    return <EmptyDetail />;
  }

  const isZandofyProduct = Boolean(product.storeId || product.offerModule === 'Zandofy' || product.category === 'Zandofy');
  const isZandofyDigital = product.productKind === 'digital' || (product.productKind === undefined && Boolean(product.isDigital || isZandofyProduct));
  const productDetailPath = isZandofyProduct ? getZandofyProductPath(product) : `/market/${product.id}`;
  const digitalMeta = getDigitalMeta(product);
  const productSpec = product.productSpec || {};
  const productShareURL = isZandofyProduct ? getZandofyProductShareURL(product) : `${window.location.origin}/market/${product.id}`;

  const handleAddToCart = () => {
    addToCart(checkoutProduct);
    setStatus(alreadyInCart ? 'Article déjà dans le panier.' : 'Article ajoute au panier.');
  };

  const handleBuy = () => {
    if (isZandofyProduct && zandofyStore && !zandofyStore.settings.acceptGuestCheckout && (!user || user.isAnonymous)) {
      navigate('/login', { state: { next: location.pathname + location.search } });
      return;
    }
    openCheckout(checkoutProduct, isZandofyDigital ? null : selectedDelivery);
  };

  const handleShareProduct = async () => {
    setStatus('');
    try {
      const result = await shareLink({
        title: product.title,
        text: `${product.title} sur AfriZia`,
        url: productShareURL
      });
      setStatus(result === 'copied' ? 'Lien du produit copié.' : 'Produit partagé.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setStatus(error instanceof Error ? error.message : 'Partage indisponible.');
    }
  };

  const handleShareAffiliate = async (level: 'direct' | 'indirect') => {
    if (!user || user.isAnonymous) {
      navigate('/login', { state: { next: productDetailPath } });
      return;
    }
    if (!product.affiliateEnabled) return;

    const affiliateURL = new URL(productShareURL);
    affiliateURL.searchParams.set('ref', user.uid);
    affiliateURL.searchParams.set('level', level);
    try {
      const result = await shareLink({
        title: `${product.title} - recommandation`,
        text: `Découvre ${product.title} sur AfriZia.`,
        url: affiliateURL.toString()
      });
      setStatus(result === 'copied' ? `Lien d’affiliation ${level} copié.` : `Lien d’affiliation ${level} partagé.`);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setStatus(error instanceof Error ? error.message : 'Partage du lien d’affiliation impossible.');
    }
  };

  const handleVillageShare = async () => {
    if (!user || user.isAnonymous) {
      navigate('/login', { state: { next: productDetailPath } });
      return;
    }

    setVillageSharing(true);
    setStatus('');
    try {
      const result = await shareVillageDealToAfriChat({
        user,
        profile,
        product: checkoutProduct
      });
      setStatus('Prix Village partage dans ZikChat. Le vendeur peut suivre le groupé.');
      void result;
      navigate(`/chat?contact=${encodeURIComponent(product.authorId)}&name=${encodeURIComponent(product.authorName)}&status=${encodeURIComponent('Prix Village')}&avatar=${encodeURIComponent(product.authorAvatar || '')}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Partage Prix Village impossible.');
    } finally {
      setVillageSharing(false);
    }
  };

  const createPurchaseVillage = async (payAfterCreation = false) => {
    if (!user || user.isAnonymous) {
      navigate('/login', { state: { next: productDetailPath } });
      return;
    }

    setVillageCreating(true);
    setVillageStatus('');
    try {
      const threadRef = push(ref(realtimeDb, 'chatThreads'));
      const threadId = threadRef.key;
      if (!threadId) throw new Error('Création du Village impossible.');

      const now = Date.now();
      const buyerName = profile?.displayName || user.displayName || 'Client AfriZia';
      const buyerAvatar = profile?.photoURL || user.photoURL || '';
      const title = `Village ${product.title}`;
      const inviteLink = `${window.location.origin}/chat?village=${encodeURIComponent(threadId)}&product=${encodeURIComponent(product.id)}`;
      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(inviteLink)}`;
      const message = `Village d’achat créé pour ${product.title}. Objectif ${product.buyersCount || 0}/${product.buyersNeeded || 1} acheteurs au Prix Village.`;

      const updates: Record<string, unknown> = {
        [`chatThreads/${threadId}/id`]: threadId,
        [`chatThreads/${threadId}/title`]: title,
        [`chatThreads/${threadId}/type`]: 'village',
        [`chatThreads/${threadId}/status`]: villageVisibility === 'public' ? 'Village d’achat public' : 'Village d’achat privé',
        [`chatThreads/${threadId}/productId`]: product.id,
        [`chatThreads/${threadId}/productName`]: product.title,
        [`chatThreads/${threadId}/productImage`]: product.coverURL || '',
        [`chatThreads/${threadId}/villagePrice`]: product.villagePrice || product.price || 0,
        [`chatThreads/${threadId}/currency`]: product.currency || 'USD',
        [`chatThreads/${threadId}/visibility`]: villageVisibility,
        [`chatThreads/${threadId}/inviteLink`]: inviteLink,
        [`chatThreads/${threadId}/lastMessage`]: message,
        [`chatThreads/${threadId}/lastMessageAt`]: now,
        [`chatThreads/${threadId}/updatedAt`]: serverTimestamp(),
        [`chatThreads/${threadId}/members/${user.uid}`]: true,
        [`chatThreads/${threadId}/memberNames/${user.uid}`]: buyerName,
        [`userChats/${user.uid}/${threadId}`]: {
          threadId,
          title,
          avatarURL: product.coverURL || '',
          type: 'village',
          status: 'Village d’achat',
          productId: product.id,
          productName: product.title,
          productImage: product.coverURL || '',
          villagePrice: product.villagePrice || product.price || 0,
          currency: product.currency || 'USD',
          inviteLink,
          visibility: villageVisibility,
          lastMessage: message,
          lastMessageAt: now,
          unreadCount: 0,
          updatedAt: serverTimestamp()
        },
        [`chatMessages/${threadId}/welcome`]: {
          id: 'welcome',
          senderId: user.uid,
          text: message,
          type: 'village_share',
          productId: product.id,
          createdAt: now,
          status: 'sent'
        },
        [`villageDeals/${product.id}/productId`]: product.id,
        [`villageDeals/${product.id}/productName`]: product.title,
        [`villageDeals/${product.id}/sellerId`]: product.authorId,
        [`villageDeals/${product.id}/villagePrice`]: product.villagePrice || product.price || 0,
        [`villageDeals/${product.id}/currency`]: product.currency || 'USD',
        [`villageDeals/${product.id}/buyersNeeded`]: Math.max(Number(product.buyersNeeded || 1), 1),
        [`villageDeals/${product.id}/status`]: 'collecting',
        [`villageDeals/${product.id}/villages/${threadId}`]: {
          id: threadId,
          title,
          ownerId: user.uid,
          ownerName: buyerName,
          ownerAvatar: buyerAvatar,
          productId: product.id,
          productName: product.title,
          productImage: product.coverURL || '',
          visibility: villageVisibility,
          inviteLink,
          createdAt: now,
          updatedAt: now,
          members: {
            [user.uid]: {
              uid: user.uid,
              name: buyerName,
              avatarURL: buyerAvatar,
              paymentStatus: 'pending',
              joinedAt: now
            }
          }
        }
      };

      if (villageVisibility === 'public') {
        updates[`publicVillageDeals/${threadId}`] = {
          id: threadId,
          productId: product.id,
          productName: product.title,
          productImage: product.coverURL || '',
          title,
          villagePrice: product.villagePrice || product.price || 0,
          currency: product.currency || 'USD',
          buyersNeeded: Math.max(Number(product.buyersNeeded || 1), 1),
          createdAt: now
        };
      }

      await update(ref(realtimeDb), updates);
      setPurchaseVillage({ threadId, title, inviteLink, qrUrl, visibility: villageVisibility });
      setVillageStatus('Village d’achat créé. Il apparaît maintenant dans ZikChat.');

      if (payAfterCreation) {
        openCheckout(checkoutProduct, isZandofyDigital ? null : selectedDelivery);
      }
    } catch (error) {
      setVillageStatus(error instanceof Error ? error.message : 'Création du Village impossible.');
    } finally {
      setVillageCreating(false);
    }
  };

  const inviteToPurchaseVillage = async () => {
    if (!user || user.isAnonymous || !purchaseVillage) return;
    const identifier = normalizeContactValue(inviteValue);
    if (!identifier) {
      setVillageStatus('Entre un email ou un numéro à inviter.');
      return;
    }

    setInviteSending(true);
    setVillageStatus('');
    try {
      const usersSnapshot = await get(ref(realtimeDb, 'users'));
      const users = usersSnapshot.val() as Record<string, RawUserProfile> | null;
      const match = Object.entries(users || {}).find(([, candidate]) => (
        normalizeContactValue(candidate.email || '') === identifier ||
        normalizeContactValue(candidate.phone || '') === identifier
      ));
      const now = Date.now();

      if (!match) {
        await set(push(ref(realtimeDb, `villageInvites/${purchaseVillage.threadId}`)), {
          identifier,
          invitedBy: user.uid,
          productId: product.id,
          status: 'pending',
          createdAt: now
        });
        setVillageStatus('Invitation enregistrée. L’utilisateur sera proposé dès qu’il sera trouvé.');
        return;
      }

      const [targetId, targetProfile] = match;
      const targetName = targetProfile.businessName || targetProfile.displayName || 'Utilisateur AfriZia';
      const updates: Record<string, unknown> = {
        [`chatThreads/${purchaseVillage.threadId}/members/${targetId}`]: true,
        [`chatThreads/${purchaseVillage.threadId}/memberNames/${targetId}`]: targetName,
        [`userChats/${targetId}/${purchaseVillage.threadId}`]: {
          threadId: purchaseVillage.threadId,
          title: purchaseVillage.title,
          avatarURL: product.coverURL || '',
          type: 'village',
          status: 'Invitation Village d’achat',
          productId: product.id,
          productName: product.title,
          productImage: product.coverURL || '',
          villagePrice: product.villagePrice || product.price || 0,
          currency: product.currency || 'USD',
          inviteLink: purchaseVillage.inviteLink,
          visibility: purchaseVillage.visibility,
          lastMessage: `Invitation à rejoindre le Village pour ${product.title}.`,
          lastMessageAt: now,
          unreadCount: 1,
          updatedAt: serverTimestamp()
        },
        [`villageDeals/${product.id}/villages/${purchaseVillage.threadId}/members/${targetId}`]: {
          uid: targetId,
          name: targetName,
          avatarURL: targetProfile.logoURL || targetProfile.photoURL || '',
          paymentStatus: 'invited',
          invitedBy: user.uid,
          joinedAt: now
        }
      };

      await update(ref(realtimeDb), updates);
      setInviteValue('');
      setVillageStatus(`${targetName} a été ajouté au Village.`);
    } catch (error) {
      setVillageStatus(error instanceof Error ? error.message : 'Invitation impossible.');
    } finally {
      setInviteSending(false);
    }
  };

  const payFromVillage = async () => {
    if (!purchaseVillage) {
      await createPurchaseVillage(true);
      return;
    }
    openCheckout(checkoutProduct, selectedDelivery);
  };

  const submitReview = async (event: FormEvent) => {
    event.preventDefault();
    if (!product) return;
    if (!user || user.isAnonymous) {
      navigate('/login', { state: { next: productDetailPath } });
      return;
    }

    const text = reviewText.trim();
    if (!text) {
      setStatus('Ajoute un commentaire avant de noter ce Stand.');
      return;
    }

    setReviewSubmitting(true);
    try {
      const reviewRef = push(ref(realtimeDb, `productReviews/${product.id}`));
      await set(reviewRef, {
        id: reviewRef.key,
        authorId: user.uid,
        authorName: profile?.displayName || user.displayName || 'Client AfriZia',
        rating: reviewRating,
        text,
        createdAt: Date.now()
      });
      setReviewText('');
      setReviewRating(5);
      setStatus('Avis ajoute au Stand.');
    } catch {
      setStatus('Avis impossible pour le moment.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const publishProductToABC = async () => {
    if (!user || user.isAnonymous || !checkoutProduct || !product) return;
    if (product.abcPostId) {
      setStatus('Ce produit est déjà présenté dans ABC.');
      return;
    }
    setAbcPublishing(true);
    setStatus('');
    try {
      const result = await linkProductToABC({ user, product: checkoutProduct });
      setStatus(`Produit publié dans ABC. Publication ${result.postId.slice(-8).toUpperCase()}.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Publication ABC impossible.');
    } finally {
      setAbcPublishing(false);
    }
  };

  if (isZandofyDigital) {
    const visibleSpec = Object.entries(productSpec)
      .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
      .slice(0, 4);
    const deliveryLabel = product.deliveryMode === 'link' ? 'Accès par lien sécurisé' : 'Fichier livré après paiement';
    const storePath = product.storeSlug ? `/zandofy/${product.storeSlug}` : `/market/stand/${product.authorId}`;
    const relatedDigitalProducts = relatedProducts.filter((item) => item.isDigital || item.offerModule === 'Zandofy' || item.category === 'Zandofy');

    return (
      <div className="relative min-h-full bg-[#030604] pb-36 text-white">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#030604]/92 px-4 py-3 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-white/72"
              aria-label="Retour"
            >
              <AfriZiaIcon name="arrow" size={18} className="rotate-180" />
            </button>
            <div className="min-w-0 text-center">
              <p className="text-[9px] font-black uppercase tracking-[0.24em] text-[#15EA3E]">Zandofy</p>
              <p className="truncate text-xs font-black text-white/70">Produit digital</p>
            </div>
            <button
              type="button"
              onClick={() => void handleShareProduct()}
              className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 text-[#15EA3E]"
              aria-label="Partager"
            >
              <AfriZiaIcon name="share" size={18} />
            </button>
          </div>
        </header>

        <main className="px-4 pt-4">
          <section className="overflow-hidden rounded-[2rem] border border-[#15EA3E]/18 bg-[#071007] shadow-[0_24px_70px_rgba(0,0,0,0.38)]">
            <div className="bg-black p-2">
              <ProductGallery product={product} />
            </div>
            <div className="border-t border-white/10 p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#15EA3E] text-black">
                  <AfriZiaIcon name={digitalMeta.icon} size={14} />
                </span>
                <span className="text-[9px] font-black uppercase tracking-wider text-white/72">{digitalMeta.label}</span>
              </div>
              <p className="mt-4 text-[10px] font-black uppercase tracking-[0.22em] text-[#15EA3E]">{product.collection || 'Collection Zandofy'}</p>
              <h1 className="mt-2 text-2xl font-black leading-tight">{product.title}</h1>
              <p className="mt-2 line-clamp-3 text-sm font-semibold leading-relaxed text-white/64">{product.description}</p>
            </div>
          </section>

          <section className="mt-4 rounded-[1.6rem] border border-[#15EA3E]/18 bg-[#15EA3E]/10 p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#15EA3E]">Prix digital</p>
                <p className="mt-1 text-3xl font-black">{formatMarketPrice(product.price || product.villagePrice, product.currency)}</p>
              </div>
              <button
                type="button"
                onClick={handleBuy}
                className="rounded-2xl bg-[#15EA3E] px-4 py-3 text-[10px] font-black uppercase tracking-wider text-black"
              >
                Acheter
              </button>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {([
                { label: 'Livraison', value: product.deliveryMode === 'link' ? 'Lien' : 'Fichier', icon: product.deliveryMode === 'link' ? 'lock' : 'file' },
                { label: 'Boutique', value: product.storeName || product.authorName, icon: 'market' as const },
                { label: 'Support', value: 'ZikChat', icon: 'chat' as const }
              ] as Array<{ label: string; value: string; icon: AfriZiaIconName }>).map((item) => (
                <div key={item.label} className="rounded-2xl border border-white/10 bg-black/24 p-3 text-center">
                  <AfriZiaIcon name={item.icon} size={16} className="mx-auto text-[#15EA3E]" />
                  <p className="mt-2 truncate text-[10px] font-black text-white">{item.value}</p>
                  <p className="mt-0.5 text-[8px] font-black uppercase tracking-wider text-white/36">{item.label}</p>
                </div>
              ))}
            </div>
            <PaymentMethodLogos />
          </section>

          <section className="mt-4 rounded-[1.6rem] border border-white/10 bg-white/[0.045] p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#15EA3E] text-black">
                <AfriZiaIcon name={digitalMeta.icon} size={21} />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-black leading-tight">Expérience {digitalMeta.label.toLowerCase()}</h2>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-white/50">{digitalMeta.promise}</p>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              {digitalMeta.steps.map((step, index) => (
                <div key={step} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-xs font-black text-black">{index + 1}</span>
                  <span className="text-xs font-black text-white/70">{step}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-[1.45rem] border border-white/10 bg-white/[0.045] p-4">
              <p className="text-[9px] font-black uppercase tracking-[0.2em] text-white/38">Accès</p>
              <h3 className="mt-2 text-sm font-black">{deliveryLabel}</h3>
              <p className="mt-2 text-[11px] font-semibold leading-relaxed text-white/45">
                {product.accessNote || 'Les informations d’accès sont visibles après paiement confirmé.'}
              </p>
            </div>
            <div className="rounded-[1.45rem] border border-white/10 bg-white/[0.045] p-4">
              <p className="text-[9px] font-black uppercase tracking-[0.2em] text-white/38">Lien public</p>
              <img loading="lazy" decoding="async"
                src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&margin=8&data=${encodeURIComponent(productShareURL)}`}
                alt="QR produit Zandofy"
                className="mt-2 h-20 w-20 rounded-2xl bg-white p-1"
              />
              <button type="button" onClick={() => void handleShareProduct()} className="mt-3 text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">
                Partager le lien
              </button>
            </div>
          </section>

          {product.affiliateEnabled && (
            <section className="mt-4 rounded-[1.6rem] border border-sky-300/18 bg-sky-300/6 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-sky-300 text-black">
                  <AfriZiaIcon name="share" size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-black">Recommander ce produit</h2>
                  <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/48">Le vendeur rémunère les recommandations selon le niveau choisi.</p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void handleShareAffiliate('direct')} className="rounded-2xl border border-white/10 bg-black/22 px-3 py-3 text-left">
                  <span className="block text-[9px] font-black uppercase tracking-wider text-sky-200">Direct</span>
                  <span className="mt-1 block text-sm font-black text-white">{product.affiliateDirectRate || 0}%</span>
                  <span className="mt-1 block text-[9px] font-semibold text-white/38">Partager le lien</span>
                </button>
                <button type="button" onClick={() => void handleShareAffiliate('indirect')} className="rounded-2xl border border-white/10 bg-black/22 px-3 py-3 text-left">
                  <span className="block text-[9px] font-black uppercase tracking-wider text-sky-200">Indirect</span>
                  <span className="mt-1 block text-sm font-black text-white">{product.affiliateIndirectRate || 0}%</span>
                  <span className="mt-1 block text-[9px] font-semibold text-white/38">Partager le lien</span>
                </button>
              </div>
            </section>
          )}

          {product.authorId === user?.uid && (
            <section className="mt-4 rounded-[1.6rem] border border-[#15EA3E]/18 bg-[#15EA3E]/8 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#15EA3E] text-black">
                  <AfriZiaIcon name="video" size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-black">Présenter dans ABC</h2>
                  <p className="mt-1 text-[11px] font-semibold leading-relaxed text-white/48">Crée une publication commerce avec ce produit et son bouton Acheter.</p>
                </div>
              </div>
              <button type="button" onClick={() => void publishProductToABC()} disabled={abcPublishing || Boolean(product.abcPostId)} className="mt-3 w-full rounded-2xl bg-[#15EA3E] py-3 text-[10px] font-black uppercase tracking-wider text-black disabled:opacity-45">
                {abcPublishing ? 'Publication...' : product.abcPostId ? 'Déjà présenté dans ABC' : 'Publier dans ABC'}
              </button>
            </section>
          )}

          {visibleSpec.length > 0 && (
            <section className="mt-4 rounded-[1.6rem] border border-white/10 bg-white/[0.045] p-4">
              <h2 className="text-sm font-black">Détails du produit</h2>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {visibleSpec.map(([key, value]) => (
                  <div key={key} className="rounded-2xl border border-white/10 bg-black/22 p-3">
                    <p className="text-[8px] font-black uppercase tracking-wider text-white/34">{key.replace(/([A-Z])/g, ' $1')}</p>
                    <p className="mt-1 truncate text-xs font-black text-white/72">{String(value)}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <Link to={storePath} className="mt-4 flex items-center gap-3 rounded-[1.5rem] border border-white/10 bg-white/[0.045] p-4 active:scale-[0.99]">
            <img loading="lazy" decoding="async" src={product.authorAvatar || '/zandofyiconeapp.png'} alt="" className="h-12 w-12 rounded-2xl object-cover" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-black">{product.storeName || product.authorName}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-white/42">Boutique Zandofy, support client et catalogue digital.</p>
            </div>
            <AfriZiaIcon name="arrow" size={16} className="text-[#15EA3E]" />
          </Link>
          <Link to={`/chat?contact=${encodeURIComponent(product.authorId)}&name=${encodeURIComponent(product.authorName)}&product=${encodeURIComponent(product.id)}`} className="mt-3 flex items-center justify-center gap-2 rounded-2xl border border-[#15EA3E]/25 bg-[#15EA3E]/10 py-3 text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">
            <AfriZiaIcon name="chat" size={15} />
            Ouvrir ZikChat avec le vendeur
          </Link>

          <section className="mt-4 rounded-[1.6rem] border border-white/10 bg-white/[0.045] p-4">
            <h2 className="text-sm font-black">Achat sécurisé</h2>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                { label: 'ZikPay', icon: 'pay' as const },
                { label: 'Reçu', icon: 'order' as const },
                { label: 'Support', icon: 'shield' as const }
              ].map((item) => (
                <div key={item.label} className="rounded-2xl border border-white/10 bg-black/20 p-3 text-center">
                  <AfriZiaIcon name={item.icon} size={17} className="mx-auto text-[#15EA3E]" />
                  <p className="mt-2 text-[10px] font-black text-white/58">{item.label}</p>
                </div>
              ))}
            </div>
          </section>

          {relatedDigitalProducts.length > 0 && (
            <section className="mt-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-black uppercase tracking-[0.2em] text-white/52">Autres produits digitaux</h2>
                <Link to="/zandofy/products" className="text-[10px] font-black text-[#15EA3E]">Zandofy</Link>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-hide">
                {relatedDigitalProducts.map((item) => (
                  <Link key={item.id} to={getZandofyProductPath(item)} className="w-[140px] shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                    <img loading="lazy" decoding="async" src={item.coverURL || '/zandofyiconeapp.png'} alt={item.title} className="h-24 w-full object-cover" />
                    <div className="p-2.5">
                      <p className="line-clamp-2 text-[11px] font-black leading-tight">{item.title}</p>
                      <p className="mt-1 text-[10px] font-black text-[#15EA3E]">{formatMarketPrice(item.price || item.villagePrice, item.currency)}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {status && (
            <p className="mt-4 rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-3 text-xs font-bold text-[#15EA3E]">
              {status}
            </p>
          )}
        </main>

        <div className="fixed inset-x-0 bottom-20 z-30 mx-auto border-t border-white/10 bg-[#030604]/96 px-4 py-3 backdrop-blur-md md:left-1/2 md:w-[340px] md:-translate-x-1/2">
          <div className="grid grid-cols-[1fr_1.2fr] gap-2">
            <button
              type="button"
              onClick={handleAddToCart}
              className={cn(
                'h-12 rounded-2xl border text-xs font-black uppercase tracking-widest',
                alreadyInCart ? 'border-[#15EA3E]/40 bg-[#15EA3E]/10 text-[#15EA3E]' : 'border-white/10 bg-white/[0.04] text-white'
              )}
            >
              {alreadyInCart ? 'Dans panier' : 'Ajouter'}
            </button>
            <button
              type="button"
              onClick={handleBuy}
              className="h-12 rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-widest text-black"
            >
              Acheter
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-full bg-black pb-36 text-white">
      <header className="sticky top-0 z-30 border-b border-gray-900 bg-black/95 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-white/70"
            aria-label="Retour"
          >
            <AfriZiaIcon name="arrow" size={18} className="rotate-180" />
          </button>
          <p className="truncate text-[10px] font-black uppercase tracking-[0.22em] text-[#15EA3E]">Détail produit</p>
          <button
            type="button"
            onClick={handleAddToCart}
            className={cn(
              'relative flex h-10 w-10 items-center justify-center rounded-2xl border text-[#15EA3E]',
              alreadyInCart ? 'border-[#15EA3E]/40 bg-[#15EA3E]/10' : 'border-white/10 bg-white/[0.04]'
            )}
            aria-label="Ajouter au panier"
          >
            <AfriZiaIcon name="cart" size={18} />
            {cart.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#15EA3E] px-1 text-[8px] font-black text-black">
                {cart.length}
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="px-4 pt-4">
        <ProductGallery product={product} />

        <section className="mt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#15EA3E]">{product.category}</p>
              <h1 className="mt-2 text-xl font-black leading-tight">{product.title}</h1>
              <p className="mt-2 line-clamp-3 text-sm font-semibold leading-relaxed text-white/52">{product.description}</p>
              {product.description && product.description.length > 160 && (
                <button type="button" onClick={() => { setInfoTab('description'); document.getElementById('product-info-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} className="mt-1 text-[11px] font-black text-[#15EA3E]">
                  Voir plus
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            {productBadges.map((badge) => (
              <div key={badge.label} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#15EA3E]/10 text-[#15EA3E]">
                    <AfriZiaIcon name={badge.icon} size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-black text-white">{badge.value}</p>
                    <p className="mt-0.5 text-[8px] font-black uppercase tracking-wider text-white/35">{badge.label}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-[1.4rem] border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#15EA3E]">Prix AfriZia</p>
                <p className="mt-1 text-2xl font-black text-white">{formatMarketPrice(product.villagePrice || product.price, product.currency)}</p>
              </div>
              {product.price && product.villagePrice && product.price > product.villagePrice && (
                <p className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white/50 line-through">
                  {formatMarketPrice(product.price, product.currency)}
                </p>
              )}
            </div>
            <div className="mt-4 rounded-2xl border border-[#15EA3E]/20 bg-black/22 p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#15EA3E]">Prix Village</p>
                  <p className="mt-1 text-xs font-semibold text-white/58">
                    Village {(product.buyersCount || 0)}/{product.buyersNeeded || 1} pour débloquer le Prix Village.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleVillageShare}
                  disabled={villageSharing}
                  className="rounded-xl bg-[#15EA3E] px-3 py-2 text-[9px] font-black uppercase tracking-wider text-black disabled:bg-gray-800 disabled:text-gray-500"
                >
                  {villageSharing ? '...' : 'Partager'}
                </button>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#15EA3E]"
                  style={{ width: `${Math.min(((product.buyersCount || 0) / Math.max(product.buyersNeeded || 1, 1)) * 100, 100)}%` }}
                />
              </div>
            </div>
          </div>

          <h2 className="mt-5 text-[15px] font-black">Choisissez votre mode d’achat</h2>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {[
              { id: 'retail' as const, title: 'Achat détail', price: formatMarketPrice(product.price || product.villagePrice, product.currency), note: 'À l’unité' },
              { id: 'wholesale' as const, title: 'Achat en gros', price: 'Sur devis', note: 'Prix en volume' },
              { id: 'village' as const, title: 'Prix village', price: product.villagePrice ? `Jusqu’à ${formatMarketPrice(product.villagePrice, product.currency)}` : 'Bientôt', note: 'Achats groupés' }
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  setBuyingMode(mode.id);
                  if (mode.id === 'village') villageSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  if (mode.id === 'wholesale') {
                    navigate(`/chat?contact=${encodeURIComponent(product.authorId)}&name=${encodeURIComponent(product.authorName)}&status=${encodeURIComponent('Demande de prix en gros')}&avatar=${encodeURIComponent(product.authorAvatar || '')}`);
                  }
                }}
                className={cn(
                  'relative flex flex-col items-center rounded-2xl border px-1.5 pb-2.5 pt-3 text-center',
                  buyingMode === mode.id ? 'border-[#15EA3E] bg-[#15EA3E]/10' : mode.id === 'village' ? 'border-amber-300/35 bg-amber-300/[0.07]' : 'border-white/10 bg-white/[0.04]'
                )}
              >
                {mode.id === 'village' && <span className="absolute -top-2 right-1 rounded-full bg-[#FF8A00] px-1.5 py-0.5 text-[8px] font-black text-white">Plus économique</span>}
                <span className="text-[11px] font-black text-white">{mode.title}</span>
                <span className={cn('mt-1 text-[11px] font-black', mode.id === 'village' ? 'text-amber-300' : 'text-[#15EA3E]')}>{mode.price}</span>
                <span className="mt-0.5 text-[9px] font-semibold text-white/50">{mode.note}</span>
              </button>
            ))}
          </div>
        </section>

        {product.storeId && product.authorId === user?.uid && (
          <section className="mt-4 rounded-[1.5rem] border border-[#15EA3E]/18 bg-[#15EA3E]/8 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#15EA3E] text-black"><AfriZiaIcon name="video" size={18} /></span>
              <div className="min-w-0 flex-1"><h2 className="text-sm font-black">Présenter dans ABC</h2><p className="mt-1 text-[11px] font-semibold text-white/48">Ce produit sera publié avec son accès Acheter.</p></div>
            </div>
            <button type="button" onClick={() => void publishProductToABC()} disabled={abcPublishing || Boolean(product.abcPostId)} className="mt-3 w-full rounded-2xl bg-[#15EA3E] py-3 text-[10px] font-black uppercase tracking-wider text-black disabled:opacity-45">{abcPublishing ? 'Publication...' : product.abcPostId ? 'Déjà présenté dans ABC' : 'Publier dans ABC'}</button>
          </section>
        )}

        <section ref={villageSectionRef} className="mt-5 scroll-mt-24 rounded-[1.55rem] border border-[#15EA3E]/22 bg-[#071007] p-4 shadow-[0_18px_44px_rgba(0,0,0,0.28)]">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#15EA3E] text-black">
              <AfriZiaIcon name="hub" size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#15EA3E]">Village d’achat</p>
              <h2 className="mt-1 text-lg font-black leading-tight text-white">Achetez ensemble et payez moins !</h2>
              <p className="mt-1 text-xs font-semibold leading-relaxed text-white/50">
                Crée un Village pour payer au Prix Village : le produit est placé dans un Village ZikChat. Invite par lien, QR code, email ou numéro, puis paie via ZikPay.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setVillageHowOpen((current) => !current)}
            className="mt-3 flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left text-[11px] font-black text-[#15EA3E]"
            aria-expanded={villageHowOpen}
          >
            Comment ça marche ?
            <AfriZiaIcon name="arrow" size={13} className={cn('transition-transform', villageHowOpen ? '-rotate-90' : 'rotate-90')} />
          </button>
          {villageHowOpen && (
            <div className="mt-2 rounded-2xl border border-amber-300/25 bg-amber-300/[0.07] p-3">
              <p className="text-[11px] font-black text-amber-200">Plus nous sommes nombreux, plus le prix baisse !</p>
              <ol className="mt-2 space-y-1.5 text-[11px] font-semibold text-white/72">
                <li>1. Rejoignez ou créez un village d’achat pour ce produit.</li>
                <li>2. Invitez d’autres acheteurs : {(product.buyersCount || 0)}/{product.buyersNeeded || 1} membres pour l’instant.</li>
                <li>3. Payez moins et bénéficiez d’une livraison groupée.</li>
              </ol>
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2">
            {[
              { id: 'private', label: 'Privé', body: 'Accès par invitation' },
              { id: 'public', label: 'Public', body: 'Visible dans les Villages' }
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setVillageVisibility(option.id as 'public' | 'private')}
                disabled={Boolean(purchaseVillage)}
                className={cn(
                  'rounded-2xl border p-3 text-left disabled:opacity-60',
                  villageVisibility === option.id ? 'border-[#15EA3E]/45 bg-[#15EA3E]/10' : 'border-white/10 bg-black/22'
                )}
              >
                <p className="text-xs font-black text-white">{option.label}</p>
                <p className="mt-1 text-[10px] font-semibold text-white/42">{option.body}</p>
              </button>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void createPurchaseVillage(false)}
              disabled={villageCreating || Boolean(purchaseVillage)}
              className="h-12 rounded-2xl bg-[#15EA3E] text-[10px] font-black uppercase tracking-widest text-black disabled:bg-gray-800 disabled:text-gray-500"
            >
              {purchaseVillage ? 'Village créé' : villageCreating ? 'Création...' : 'Créer Village'}
            </button>
            <button
              type="button"
              onClick={() => void payFromVillage()}
              disabled={villageCreating}
              className="h-12 rounded-2xl border border-[#15EA3E]/30 bg-[#15EA3E]/10 text-[10px] font-black uppercase tracking-widest text-[#15EA3E] disabled:opacity-50"
            >
              Payer via Village
            </button>
          </div>

          {purchaseVillage && (
            <div className="mt-4 rounded-[1.25rem] border border-white/10 bg-black/24 p-3">
              <div className="flex gap-3">
                <img loading="lazy" decoding="async" src={purchaseVillage.qrUrl} alt="QR Village" className="h-24 w-24 shrink-0 rounded-2xl border border-white/10 bg-white p-1" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black text-white">{purchaseVillage.title}</p>
                  <p className="mt-1 line-clamp-2 text-[10px] font-semibold text-white/45">{purchaseVillage.inviteLink}</p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(purchaseVillage.inviteLink);
                        setVillageStatus('Lien du Village copié.');
                      }}
                      className="rounded-xl bg-white px-3 py-2 text-[9px] font-black uppercase tracking-wider text-black"
                    >
                      Copier
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/chat?village=${encodeURIComponent(purchaseVillage.threadId)}`)}
                      className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[9px] font-black uppercase tracking-wider text-white"
                    >
                      Ouvrir
                    </button>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  value={inviteValue}
                  onChange={(event) => setInviteValue(event.target.value)}
                  placeholder="Email ou numéro"
                  className="h-11 min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/30 px-3 text-xs font-semibold text-white outline-none focus:border-[#15EA3E]/45"
                />
                <button
                  type="button"
                  onClick={() => void inviteToPurchaseVillage()}
                  disabled={inviteSending}
                  className="h-11 rounded-2xl bg-[#15EA3E] px-4 text-[10px] font-black uppercase tracking-wider text-black disabled:bg-gray-800 disabled:text-gray-500"
                >
                  {inviteSending ? '...' : 'Inviter'}
                </button>
              </div>
            </div>
          )}

          {villageStatus && (
            <p className="mt-3 rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-3 text-xs font-bold text-[#15EA3E]">
              {villageStatus}
            </p>
          )}
        </section>

        <Link to={`/market/stand/${product.authorId}`} className="mt-5 block rounded-[1.4rem] border border-white/10 bg-white/[0.04] p-4 active:scale-[0.99]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#15EA3E]/10 text-[#15EA3E]">
              <AfriZiaIcon name="profile" size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-black">{product.authorName}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-white/42">Stand vendeur, fournisseur ou producteur</p>
            </div>
            <span className="rounded-full bg-[#15EA3E] px-2 py-1 text-[8px] font-black uppercase tracking-wider text-black">
              Stand
            </span>
          </div>
        </Link>

        <section className="mt-5 grid grid-cols-3 gap-2">
          {[
            { label: 'Confiance', value: 'Vérifié', icon: 'shield' as const },
            { label: 'AfriCoin', value: `+${afriCoinValue}`, icon: 'star' as const },
            { label: 'FPP', value: formatMarketPrice(fppValue, product.currency), icon: 'heart' as const }
          ].map((item) => (
            <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-center">
              <AfriZiaIcon name={item.icon} size={17} className="mx-auto text-[#15EA3E]" />
              <p className="mt-2 truncate text-[11px] font-black text-white">{item.value}</p>
              <p className="mt-0.5 text-[8px] font-bold uppercase tracking-wider text-white/38">{item.label}</p>
            </div>
          ))}
        </section>

        <section className="mt-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-[0.2em] text-white/52">Livraison</h2>
            <span className="text-[10px] font-bold text-[#15EA3E]">{selectedDelivery.eta}</span>
          </div>
          <div className="space-y-2">
            {deliveryOptions.filter((option) => product.deliveryMode !== 'pickup' || option.id === 'pickup').map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setSelectedDeliveryId(option.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl border p-3 text-left',
                  option.id === selectedDeliveryId ? 'border-[#15EA3E]/40 bg-[#15EA3E]/10' : 'border-white/10 bg-white/[0.04]'
                )}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-black/30 text-[#15EA3E]">
                  <AfriZiaIcon name={option.price === 0 ? 'check' : 'flash'} size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-white">{option.title}</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-white/42">{option.description}</p>
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider text-[#15EA3E]">
                  {option.price === 0 ? 'Gratuit' : `$${option.price}`}
                </span>
              </button>
            ))}
            {product.deliveryMode !== 'pickup' && upcomingDeliveryOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => showComingSoon(`La livraison ${option.title}`)}
                className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-white/12 bg-white/[0.02] p-3 text-left opacity-70"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-black/30 text-white/45">
                  <AfriZiaIcon name="clock" size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-white">{option.title}</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-white/42">{option.description}</p>
                </div>
                <span className="text-[9px] font-black uppercase tracking-wider text-white/45">Bientôt</span>
              </button>
            ))}
          </div>
        </section>

        <section id="product-info-tabs" className="mt-5 scroll-mt-24 rounded-[1.4rem] border border-white/10 bg-white/[0.04] p-3">
          <div className="scrollbar-hide flex gap-1 overflow-x-auto border-b border-white/10">
            {([
              ['description', 'Description'],
              ['features', 'Caractéristiques'],
              ['specs', 'Spécifications'],
              ['qa', 'Q&A']
            ] as Array<[ProductInfoTab, string]>).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setInfoTab(id)}
                className={cn('shrink-0 border-b-2 px-2.5 pb-2 pt-1 text-[11px] font-black', infoTab === id ? 'border-[#15EA3E] text-[#15EA3E]' : 'border-transparent text-white/50')}
              >
                {label}
              </button>
            ))}
          </div>
          {infoTab === 'description' && (
            <p className="mt-3 whitespace-pre-line text-[12px] font-medium leading-relaxed text-white/72">{product.description || 'Le vendeur n’a pas encore ajouté de description.'}</p>
          )}
          {infoTab === 'features' && (() => {
            const spec = (product.productSpec || {}) as Record<string, unknown>;
            const readSpec = (keys: string[]) => {
              const key = keys.find((candidate) => spec[candidate] !== undefined && String(spec[candidate]).trim());
              return key ? String(spec[key]) : '';
            };
            const rows = productAttributeLabels.map((attribute) => ({
              label: attribute.label,
              value: attribute.label === 'Catégorie' ? readSpec(attribute.keys) || product.category || '' : attribute.label === 'Origine' ? readSpec(attribute.keys) || product.location || '' : readSpec(attribute.keys)
            }));
            return (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {rows.map((row) => (
                  <div key={row.label} className="rounded-xl border border-white/10 bg-black/20 p-2.5">
                    <p className="text-[9px] font-black uppercase tracking-wider text-white/40">{row.label}</p>
                    <p className={cn('mt-1 text-[11.5px] font-bold', row.value ? 'text-white' : 'text-white/35')}>{row.value || 'Non renseigné'}</p>
                  </div>
                ))}
              </div>
            );
          })()}
          {infoTab === 'specs' && (
            <div className="mt-3 divide-y divide-white/[0.07] text-[11.5px]">
              {[
                ['Référence (SKU)', product.sku || '—'],
                ['Stock', product.stockMode === 'unlimited' ? 'Disponible' : product.stock !== undefined ? `${product.stock} disponible(s)` : '—'],
                ['Catégorie catalogue', product.catalogCategory || product.category || '—'],
                ['Localisation', product.location || '—'],
                ['Vendeur', product.storeName || product.authorName]
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3 py-2">
                  <span className="font-semibold text-white/50">{label}</span>
                  <span className="text-right font-black text-white">{value}</span>
                </div>
              ))}
            </div>
          )}
          {infoTab === 'qa' && (
            <div className="mt-3 text-center">
              <p className="text-[12px] font-semibold text-white/60">Une question sur ce produit ? Le vendeur te répond directement dans ZikChat.</p>
              <Link
                to={`/chat?contact=${encodeURIComponent(product.authorId)}&name=${encodeURIComponent(product.authorName)}&status=${encodeURIComponent(`Question : ${product.title}`.slice(0, 80))}&avatar=${encodeURIComponent(product.authorAvatar || '')}`}
                className="mt-3 inline-flex rounded-xl bg-[#15EA3E] px-4 py-2.5 text-[11px] font-black text-black"
              >
                Poser une question au vendeur
              </Link>
            </div>
          )}
        </section>

        <section className="mt-5 grid grid-cols-3 gap-2">
          {[
            { label: 'Likes', value: product.likesCount || 0 },
            { label: 'Village', value: product.buyersCount || 0 },
            { label: 'Partages', value: product.sharesCount || 0 }
          ].map((metric) => (
            <div key={metric.label} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-center">
              <p className="text-lg font-black text-white">{metric.value}</p>
              <p className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-white/38">{metric.label}</p>
            </div>
          ))}
        </section>

        <section className="mt-5 rounded-[1.4rem] border border-white/10 bg-white/[0.04] p-4">
          <h2 className="text-sm font-black">Paiement ZikPay</h2>
          <p className="mt-1 text-xs font-semibold leading-relaxed text-white/48">
            Paiement direct avec ton wallet ZikPay. AfriCoin, FPP et vendeur sont notifiés après confirmation.
          </p>
          <div className="mt-3 flex items-center gap-2 rounded-2xl bg-black/35 p-3">
            <AfriZiaIcon name="shield" size={18} className="text-[#15EA3E]" />
            <p className="text-[11px] font-bold text-white/58">Protection commande, livraison suivie et historique conservé.</p>
          </div>
          <PaymentMethodLogos />
        </section>

        <section className="mt-5 rounded-[1.4rem] border border-white/10 bg-white/[0.04] p-4">
          <h2 className="text-sm font-black">Expérience d’achat</h2>
          <div className="mt-3 space-y-2">
            {[
              { title: 'Produit → panier', body: 'Ajoute l’article, compare les options et garde ton panier disponible dans l’app.' },
              { title: 'Paiement ZikPay', body: 'Validation via wallet avec historique, AfriCoin et suivi des opérations.' },
              { title: 'Commande → livraison Safari', body: 'Une commande confirmée crée le suivi vendeur/client et la livraison associée.' },
              { title: 'Chat vendeur/client', body: 'La discussion reste liée à l’achat pour négocier, confirmer ou demander un support.' }
            ].map((step, index) => (
              <div key={step.title} className="flex gap-3 rounded-2xl border border-white/10 bg-black/22 p-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#15EA3E] text-xs font-black text-black">{index + 1}</span>
                <div>
                  <p className="text-xs font-black">{step.title}</p>
                  <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-white/45">{step.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-5 rounded-[1.4rem] border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black">Avis du Stand</h2>
              <p className="mt-1 text-[11px] font-semibold text-white/45">
                {reviews.length ? `${reviewAverage.toFixed(1)}/5 sur ${reviews.length} avis` : 'Aucun avis pour le moment'}
              </p>
            </div>
            <div className="flex items-center gap-1 text-[#FFD84D]">
              <AfriZiaIcon name="star" size={16} className="fill-current" />
              <span className="text-sm font-black">{reviewAverage ? reviewAverage.toFixed(1) : '0.0'}</span>
            </div>
          </div>

          <form onSubmit={submitReview} className="mt-4 space-y-3">
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((rating) => (
                <button
                  key={rating}
                  type="button"
                  onClick={() => setReviewRating(rating)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/24"
                  aria-label={`Noter ${rating}`}
                >
                  <AfriZiaIcon name="star" size={15} className={rating <= reviewRating ? 'fill-current text-[#FFD84D]' : 'text-white/25'} />
                </button>
              ))}
            </div>
            <textarea
              value={reviewText}
              onChange={(event) => setReviewText(event.target.value)}
              placeholder="Ton avis sur ce Stand..."
              rows={3}
              className="w-full resize-none rounded-2xl border border-white/10 bg-black/24 px-4 py-3 text-xs font-semibold text-white outline-none focus:border-[#15EA3E]/50"
            />
            <button
              type="submit"
              disabled={reviewSubmitting}
              className="h-11 w-full rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-widest text-black disabled:bg-gray-800 disabled:text-gray-500"
            >
              {reviewSubmitting ? 'Envoi...' : 'Noter le Stand'}
            </button>
          </form>

          {reviews.length > 0 && (
            <div className="mt-4 space-y-2">
              {reviews.slice(0, 3).map((review) => (
                <article key={review.id} className="rounded-2xl border border-white/10 bg-black/20 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-xs font-black">{review.authorName}</p>
                    <span className="flex items-center gap-1 text-[10px] font-black text-[#FFD84D]">
                      <AfriZiaIcon name="star" size={11} className="fill-current" />
                      {review.rating}
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] font-semibold leading-relaxed text-white/52">{review.text}</p>
                </article>
              ))}
            </div>
          )}
        </section>

        {relatedProducts.length > 0 && (
          <section className="mt-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-[0.2em] text-white/52">Dans le même univers</h2>
              <Link to="/market" className="text-[10px] font-black text-[#15EA3E]">Market</Link>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-hide">
              {relatedProducts.map((item) => (
                <Link key={item.id} to={`/market/${item.id}`} className="w-[140px] shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
                  <img loading="lazy" decoding="async" src={item.coverURL || '/afrimarket.jpeg'} alt={item.title} className="h-24 w-full object-cover" />
                  <div className="p-2.5">
                    <p className="line-clamp-2 text-[11px] font-black leading-tight">{item.title}</p>
                    <p className="mt-1 text-[10px] font-black text-[#15EA3E]">{formatMarketPrice(item.villagePrice || item.price, item.currency)}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {status && (
          <p className="mt-4 rounded-2xl border border-[#15EA3E]/20 bg-[#15EA3E]/10 p-3 text-xs font-bold text-[#15EA3E]">
            {status}
          </p>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-20 z-30 mx-auto border-t border-gray-900 bg-black/96 px-4 py-3 backdrop-blur-md md:left-1/2 md:w-[340px] md:-translate-x-1/2">
        <div className="grid grid-cols-[1fr_1.2fr] gap-2">
          <button
            type="button"
            onClick={handleAddToCart}
            className={cn(
              'h-12 rounded-2xl border text-xs font-black uppercase tracking-widest',
              alreadyInCart ? 'border-[#15EA3E]/40 bg-[#15EA3E]/10 text-[#15EA3E]' : 'border-white/10 bg-white/[0.04] text-white'
            )}
          >
            {alreadyInCart ? 'Dans panier' : 'Ajouter'}
          </button>
          <button
            type="button"
            onClick={handleBuy}
            className="h-12 rounded-2xl bg-[#15EA3E] text-xs font-black uppercase tracking-widest text-black"
          >
            Acheter
          </button>
        </div>
      </div>
    </div>
  );
}
