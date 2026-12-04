import { useEffect, useMemo, useRef, useState } from 'react';
import { get, off, onValue, push, ref, runTransaction, serverTimestamp, update } from 'firebase/database';
import { Product } from '../store/useAppStore';
import { CloudinaryUploadResult, uploadMediaBatchToCloudinary } from '../lib/cloudinary';
import { realtimeDb } from '../lib/firebase';
import { getMediaFileKind } from '../lib/mediaFile';
import { useFirebaseAuth } from './useFirebaseAuth';
import { isOfflineNow, offlineCacheKey, readOfflineCache, readOfflineCacheAsync, writeOfflineCache } from '../lib/offlineCache';

export type AfriMarketMedia = CloudinaryUploadResult & {
  id: string;
};

export type AfriMarketContent = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  title: string;
  description: string;
  category: string;
  format: 'article' | 'video' | 'gallery';
  media: AfriMarketMedia[];
  coverURL: string;
  isSellable: boolean;
  linkedProductId?: string;
  linkedProductTitle?: string;
  linkedProductImage?: string;
  linkedProductPrice?: number;
  linkedProductVillagePrice?: number;
  abcPostId?: string;
  linkedProductCurrency?: string;
  price?: number;
  villagePrice?: number;
  currency?: string;
  buyersCount?: number;
  buyersNeeded?: number;
  likesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  followsCount?: number;
  viewsCount?: number;
  favoritesCount?: number;
  isLive?: boolean;
  liveStatus?: 'scheduled' | 'live' | 'ended' | string;
  target?: 'abc' | 'text' | 'market' | 'offer' | string;
  offerModule?: string;
  isDigital?: boolean;
  digitalType?: string;
  collection?: string;
  storeId?: string;
  storeSlug?: string;
  storeName?: string;
  productKind?: 'digital' | 'physical';
  deliveryMode?: 'file' | 'link' | string;
  deliveryURL?: string;
  deliveryFile?: Record<string, unknown> | null;
  deliveryFiles?: Record<string, unknown>[];
  accessNote?: string;
  productSpec?: Record<string, unknown>;
  stock?: number;
  stockMode?: 'unlimited' | 'tracked';
  regularPrice?: number;
  salePrice?: number;
  pricingMode?: 'paid' | 'free';
  isFree?: boolean;
  sku?: string;
  shippingPrice?: number;
  shippingRegions?: string[];
  fppRate?: number;
  affiliateEnabled?: boolean;
  affiliateDirectRate?: number;
  affiliateIndirectRate?: number;
  orderProcessingMode?: 'automatic' | 'manual';
  sourceProductId?: string;
  sourceProductURL?: string;
  sourceMarketplace?: string;
  sourceSellerId?: string;
  sourceSellerName?: string;
  sourcePrice?: number;
  publishToAfriZia?: boolean;
  catalogCategory?: string;
  publishToZikMart?: boolean;
  supplierType?: 'self' | 'supplier' | 'dropshipper';
  supplierId?: string;
  supplierName?: string;
  supplierSKU?: string;
  supplierCost?: number;
  supplierLeadTimeDays?: number;
  dropshippingEnabled?: boolean;
  sellerMargin?: number;
  location?: string;
  textStyle?: string;
  createdAt?: number | string | { seconds?: number };
  updatedAt?: number | string | { seconds?: number };
  status?: 'active' | 'hidden' | 'deleted' | string;
};

export type AfriMarketComment = {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  text: string;
  createdAt?: number | string | { seconds?: number };
};

export type AfriMarketPostInput = {
  title: string;
  description: string;
  category: string;
  files?: File[];
  isSellable: boolean;
  linkedProductId?: string;
  price?: number;
  villagePrice?: number;
  buyersNeeded?: number;
  currency?: string;
  target?: 'abc' | 'text' | 'market' | 'offer';
  stock?: number;
  productKind?: 'digital' | 'physical';
  regularPrice?: number;
  salePrice?: number;
  pricingMode?: 'paid' | 'free';
  fppRate?: number;
  affiliateEnabled?: boolean;
  affiliateDirectRate?: number;
  affiliateIndirectRate?: number;
  orderProcessingMode?: 'automatic' | 'manual';
  publishToAfriZia?: boolean;
  catalogCategory?: string;
  location?: string;
  offerModule?: string;
  textStyle?: string;
  onUploadProgress?: (completed: number, total: number) => void;
  /** Progression de l'envoi des médias en octets (0 à 1). */
  onBytesProgress?: (fraction: number) => void;
  /** Étape en cours : envoi des fichiers puis examen / mise en ligne. */
  onStage?: (stage: 'uploading' | 'review') => void;
  /** Produit tout juste créé, pas encore reçu dans la liste locale (vidéo de présentation). */
  linkedProductSnapshot?: AfriMarketContent;
};

/** Titre lisible d'une publication : titre saisi, sinon début de la description. */
export const getContentDisplayTitle = (content: Pick<AfriMarketContent, 'title' | 'description' | 'authorName'>) => {
  const title = String(content.title || '').trim();
  if (title) return title;
  const firstLine = String(content.description || '').trim().split(/\n/)[0] || '';
  if (firstLine) return firstLine.length > 80 ? `${firstLine.slice(0, 77)}…` : firstLine;
  return `Publication de ${content.authorName || 'AfriZia'}`;
};

type RawContent = Omit<AfriMarketContent, 'id'> & {
  imageUrl?: string;
  name?: string;
  seller?: string;
};

type RawComment = Omit<AfriMarketComment, 'id'>;

export const MARKET_CATEGORIES = [
  'Tout',
  'Mode',
  'Beaute',
  'Life style',
  'Agro',
  'Alimentaire',
  'Boissons',
  'Tech',
  'Téléphones',
  'Informatique',
  'Electronique',
  'Maison',
  'Meubles',
  'Decoration',
  'Immobilier',
  'Auto',
  'Moto',
  'Pièces auto',
  'Services',
  'Livraison',
  'Reparations',
  'Formation',
  'Emploi',
  'Santé',
  'Bien-etre',
  'Sport',
  'Fitness',
  'Culture',
  'Musique',
  'Evenements',
  'Voyage',
  'Hotellerie',
  'Restauration',
  'Enfants',
  'Bebe',
  'Fournitures',
  'Bureau',
  'BTP',
  'Materiaux',
  'Energie',
  'Agriculture',
  'Elevage',
  'Artisanat',
  'Occasion',
  'Luxe',
  'Autres'
];

const getTimestamp = (value?: AfriMarketContent['createdAt']) => {
  if (!value) return 0;
  if (typeof value === 'object') return (value.seconds || 0) * 1000;
  const timestamp = Number(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const toNumber = (value: unknown, fallback = 0) => {
  const nextValue = Number(value);
  return Number.isFinite(nextValue) ? nextValue : fallback;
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

const normalizeMedia = (content: RawContent): AfriMarketMedia[] => {
  if (Array.isArray(content.media) && content.media.length) {
    return content.media.map((media, index) => ({
      ...media,
      id: media.id || `${media.publicId || 'media'}_${index}`,
      provider: media.provider || 'cloudinary',
      mediaUrl: media.mediaUrl || media.secureUrl,
      secureUrl: media.secureUrl || media.mediaUrl,
      resourceType: media.resourceType || 'image'
    }));
  }

  if (content.imageUrl) {
    return [{
      id: 'legacy_cover',
      provider: 'cloudinary',
      mediaUrl: content.imageUrl,
      secureUrl: content.imageUrl,
      publicId: '',
      resourceType: 'image'
    }];
  }

  return [];
};

export const normalizeContent = (id: string, content: RawContent): AfriMarketContent => {
  const media = normalizeMedia(content);
  const isSellable = Boolean(content.isSellable || content.linkedProductId || content.format === 'article' || content.villagePrice);

  return {
    id,
    authorId: content.authorId || '',
    authorName: content.authorName || content.seller || 'Vendeur Afrizia',
    authorAvatar: content.authorAvatar || '',
    title: content.title || content.name || 'Publication AfriZia',
    description: content.description || '',
    category: content.category || 'Services',
    format: content.format || (isSellable ? 'article' : media.some((item) => item.resourceType === 'video') ? 'video' : 'gallery'),
    media,
    coverURL: content.coverURL || media[0]?.secureUrl || media[0]?.mediaUrl || content.imageUrl || '',
    isSellable,
    linkedProductId: content.linkedProductId || '',
    linkedProductTitle: content.linkedProductTitle || '',
    linkedProductImage: content.linkedProductImage || '',
    linkedProductPrice: content.linkedProductPrice !== undefined ? toNumber(content.linkedProductPrice) : undefined,
    linkedProductVillagePrice: content.linkedProductVillagePrice !== undefined ? toNumber(content.linkedProductVillagePrice) : undefined,
    abcPostId: content.abcPostId || '',
    linkedProductCurrency: content.linkedProductCurrency || content.currency || 'USD',
    price: content.price !== undefined ? toNumber(content.price) : undefined,
    villagePrice: content.villagePrice !== undefined ? toNumber(content.villagePrice) : undefined,
    currency: content.currency || 'USD',
    buyersCount: toNumber(content.buyersCount),
    buyersNeeded: toNumber(content.buyersNeeded, 1),
    likesCount: toNumber(content.likesCount),
    commentsCount: toNumber(content.commentsCount),
    sharesCount: toNumber(content.sharesCount),
    followsCount: toNumber(content.followsCount),
    viewsCount: toNumber(content.viewsCount),
    favoritesCount: toNumber(content.favoritesCount),
    isLive: Boolean(content.isLive),
    liveStatus: content.liveStatus || '',
    target: content.target || '',
    offerModule: content.offerModule || '',
    productKind: content.productKind || (content.isDigital ? 'digital' : 'physical'),
    isDigital: Boolean(content.isDigital),
    digitalType: content.digitalType || '',
    collection: content.collection || '',
    storeId: content.storeId || '',
    storeSlug: content.storeSlug || '',
    storeName: content.storeName || '',
    deliveryMode: content.deliveryMode || '',
    deliveryURL: content.deliveryURL || '',
    deliveryFile: content.deliveryFile || null,
    deliveryFiles: Array.isArray(content.deliveryFiles) ? content.deliveryFiles : [],
    accessNote: content.accessNote || '',
    productSpec: content.productSpec || {},
    stock: content.stock !== undefined ? toNumber(content.stock) : undefined,
    stockMode: content.stockMode || (content.productKind === 'physical' ? 'tracked' : 'unlimited'),
    regularPrice: content.regularPrice !== undefined ? toNumber(content.regularPrice) : content.price,
    salePrice: content.salePrice !== undefined ? toNumber(content.salePrice) : undefined,
    pricingMode: content.pricingMode || (content.isFree || content.price === 0 ? 'free' : 'paid'),
    isFree: content.isFree ?? content.price === 0,
    sku: content.sku || '',
    shippingPrice: content.shippingPrice !== undefined ? toNumber(content.shippingPrice) : 0,
    shippingRegions: Array.isArray(content.shippingRegions) ? content.shippingRegions : [],
    fppRate: Math.min(Math.max(toNumber(content.fppRate), 0), 20),
    publishToAfriZia: content.publishToAfriZia !== false,
    catalogCategory: content.catalogCategory || '',
    publishToZikMart: content.publishToZikMart === true,
    supplierType: content.supplierType || 'self',
    supplierId: content.supplierId || '',
    supplierName: content.supplierName || '',
    supplierSKU: content.supplierSKU || '',
    supplierCost: content.supplierCost !== undefined ? toNumber(content.supplierCost) : 0,
    supplierLeadTimeDays: content.supplierLeadTimeDays !== undefined ? toNumber(content.supplierLeadTimeDays) : 0,
    dropshippingEnabled: Boolean(content.dropshippingEnabled),
    sellerMargin: content.sellerMargin !== undefined ? toNumber(content.sellerMargin) : Math.max(0, toNumber(content.price) - toNumber(content.supplierCost)),
    location: content.location || '',
    textStyle: content.textStyle || '',
    createdAt: content.createdAt,
    updatedAt: content.updatedAt,
    status: content.status || 'active'
  };
};

const normalizeComment = (id: string, comment: RawComment): AfriMarketComment => ({
  id,
  postId: comment.postId || '',
  authorId: comment.authorId || '',
  authorName: comment.authorName || 'Utilisateur AfriZia',
  authorAvatar: comment.authorAvatar || '',
  text: comment.text || '',
  createdAt: comment.createdAt
});

export const formatMarketPrice = (value?: number, currency = 'USD') => {
  if (!Number.isFinite(Number(value))) return '';
  const amount = Number(value);

  if (currency === 'USD') return `$${amount.toLocaleString('fr-FR')}`;
  if (currency === 'CDF') return `${amount.toLocaleString('fr-FR')} CDF`;

  return `${amount.toLocaleString('fr-FR')} ${currency}`;
};

export const formatMarketTime = (value?: AfriMarketContent['createdAt']) => {
  const timestamp = getTimestamp(value);
  if (!timestamp) return '';

  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(timestamp));
};

export const toCheckoutProduct = (content: AfriMarketContent): Product => ({
  id: content.id,
  sellerId: content.authorId,
  module: content.offerModule || content.category || '',
  storeId: content.storeId || '',
  storeSlug: content.storeSlug || '',
  storeName: content.storeName || '',
  productKind: content.productKind || (content.isDigital ? 'digital' : 'physical'),
  isDigital: Boolean(content.isDigital),
  name: content.title,
  seller: content.authorName,
  description: content.description,
  category: content.category,
  price: content.price || content.villagePrice || 0,
  regularPrice: content.regularPrice ?? content.price ?? content.villagePrice ?? 0,
  salePrice: content.salePrice,
  pricingMode: content.pricingMode || (content.isFree || content.price === 0 ? 'free' : 'paid'),
  isFree: content.isFree ?? content.price === 0,
  villagePrice: content.villagePrice || content.price || 0,
  currency: content.currency || 'USD',
  imageUrl: content.coverURL,
  buyersCount: content.buyersCount || 0,
  buyersNeeded: content.buyersNeeded || 1,
  stockMode: content.stockMode,
  stock: content.stock,
  deliveryMode: content.deliveryMode,
  shippingPrice: content.shippingPrice,
  shippingRegions: content.shippingRegions,
  fppRate: content.fppRate,
  affiliateEnabled: content.affiliateEnabled === true,
  affiliateDirectRate: content.affiliateDirectRate,
  affiliateIndirectRate: content.affiliateIndirectRate,
  orderProcessingMode: content.orderProcessingMode || 'manual',
  sourceProductId: content.sourceProductId || '',
  sourceProductURL: content.sourceProductURL || '',
  sourceMarketplace: content.sourceMarketplace || '',
  sourceSellerId: content.sourceSellerId || '',
  sourceSellerName: content.sourceSellerName || '',
  sourcePrice: content.sourcePrice !== undefined ? toNumber(content.sourcePrice) : undefined,
  publishToAfriZia: content.publishToAfriZia !== false,
  publishToZikMart: content.publishToZikMart === true,
  supplierType: content.supplierType,
  supplierId: content.supplierId,
  supplierName: content.supplierName,
  supplierSKU: content.supplierSKU,
  supplierCost: content.supplierCost,
  supplierLeadTimeDays: content.supplierLeadTimeDays,
  dropshippingEnabled: content.dropshippingEnabled,
  sellerMargin: content.sellerMargin,
  catalogCategory: content.catalogCategory || ''
});

const shouldSyncWithMarket = (content: AfriMarketContent) => (
  content.isSellable &&
  content.publishToAfriZia !== false &&
  !content.linkedProductId &&
  content.media.length > 0 &&
  content.media.every((item) => item.resourceType === 'image')
);

const ABC_CACHE_KEY = offlineCacheKey('abcPosts');
const MARKET_CACHE_KEY = offlineCacheKey('marketProducts');
const scopedCacheKey = (scope: string, uid?: string) => offlineCacheKey(scope, uid || 'guest');

export const useAfriMarket = () => {
  const { user, profile } = useFirebaseAuth();
  const [abcContents, setAbcContents] = useState<AfriMarketContent[]>(() => readOfflineCache(ABC_CACHE_KEY, []));
  const [marketProducts, setMarketProducts] = useState<AfriMarketContent[]>(() => readOfflineCache(MARKET_CACHE_KEY, []));
  const [zikMartProducts, setZikMartProducts] = useState<AfriMarketContent[]>([]);
  const [followedAuthors, setFollowedAuthors] = useState<Record<string, boolean>>({});
  const [followerAuthors, setFollowerAuthors] = useState<Record<string, boolean>>({});
  const [mutualAuthors, setMutualAuthors] = useState<Record<string, boolean>>({});
  const [likedContents, setLikedContents] = useState<Record<string, boolean>>({});
  const [commentsByContent, setCommentsByContent] = useState<Record<string, AfriMarketComment[]>>({});
  const [loading, setLoading] = useState(() => !readOfflineCache<AfriMarketContent[]>(ABC_CACHE_KEY, []).length);
  const [error, setError] = useState('');
  const likeOperationsRef = useRef(new Set<string>());

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');
    const cachedAbc = readOfflineCache<AfriMarketContent[]>(ABC_CACHE_KEY, []);
    const cachedMarket = readOfflineCache<AfriMarketContent[]>(MARKET_CACHE_KEY, []);
    const cachedFollows = readOfflineCache<Record<string, boolean>>(scopedCacheKey('follows', user?.uid), {});
    const cachedLikes = readOfflineCache<Record<string, boolean>>(scopedCacheKey('contentLikesByUser', user?.uid), {});

    if (cachedAbc.length) setAbcContents(cachedAbc);
    if (cachedMarket.length) setMarketProducts(cachedMarket);
    if (Object.keys(cachedFollows).length) setFollowedAuthors(cachedFollows);
    if (Object.keys(cachedLikes).length) setLikedContents(cachedLikes);

    if (isOfflineNow()) {
      setLoading(false);
      setError(cachedAbc.length || cachedMarket.length ? 'Mode hors ligne: dernières données disponibles.' : 'Mode hors ligne: aucune donnée locale disponible.');
    }

    void Promise.all([
      readOfflineCacheAsync<AfriMarketContent[]>(ABC_CACHE_KEY, []),
      readOfflineCacheAsync<AfriMarketContent[]>(MARKET_CACHE_KEY, []),
      readOfflineCacheAsync<Record<string, boolean>>(scopedCacheKey('follows', user?.uid), {}),
      readOfflineCacheAsync<Record<string, boolean>>(scopedCacheKey('contentLikesByUser', user?.uid), {})
    ]).then(([indexedAbc, indexedMarket, indexedFollows, indexedLikes]) => {
      if (!mounted) return;
      if (indexedAbc.length) setAbcContents(indexedAbc);
      if (indexedMarket.length) setMarketProducts(indexedMarket);
      if (Object.keys(indexedFollows).length) setFollowedAuthors(indexedFollows);
      if (Object.keys(indexedLikes).length) setLikedContents(indexedLikes);
      if (isOfflineNow()) setLoading(false);
    });

    const abcRef = ref(realtimeDb, 'abcPosts');
    const marketRef = ref(realtimeDb, 'marketProducts');
    const zikMartRef = ref(realtimeDb, 'zikMartProducts');
    const followsRef = user ? ref(realtimeDb, `follows/${user.uid}`) : null;
    const followersRef = user ? ref(realtimeDb, `followers/${user.uid}`) : null;
    const likesRef = user ? ref(realtimeDb, `contentLikesByUser/${user.uid}`) : null;

    const unsubscribeAbc = onValue(
      abcRef,
      (snapshot) => {
        const fallback = readOfflineCache<AfriMarketContent[]>(ABC_CACHE_KEY, []);
        if (!snapshot.exists() && isOfflineNow() && fallback.length) {
          setAbcContents(fallback);
          setLoading(false);
          return;
        }

        const data = snapshot.val() as Record<string, RawContent> | null;
        const nextContents = Object.entries(data || {})
          .map(([id, content]) => normalizeContent(id, content))
          .filter((content) => content.status !== 'deleted' && content.status !== 'hidden')
          .sort((first, second) => getTimestamp(second.createdAt) - getTimestamp(first.createdAt));
        setAbcContents(nextContents);
        writeOfflineCache(ABC_CACHE_KEY, nextContents);
        setLoading(false);
      },
      (abcError) => {
        console.error('Chargement ABC impossible:', abcError);
        const fallback = readOfflineCache<AfriMarketContent[]>(ABC_CACHE_KEY, []);
        if (fallback.length) setAbcContents(fallback);
        setError(fallback.length ? 'Mode hors ligne: dernières publications ABC affichées.' : "ABC est indisponible pour le moment.");
        setLoading(false);
      }
    );

    const unsubscribeMarket = onValue(
      marketRef,
      (snapshot) => {
        const fallback = readOfflineCache<AfriMarketContent[]>(MARKET_CACHE_KEY, []);
        if (!snapshot.exists() && isOfflineNow() && fallback.length) {
          setMarketProducts(fallback);
          return;
        }

        const data = snapshot.val() as Record<string, RawContent> | null;
        const nextProducts = Object.entries(data || {})
          .map(([id, content]) => normalizeContent(id, content))
          .filter((content) => (
            content.status !== 'deleted' &&
            content.status !== 'hidden' &&
            shouldSyncWithMarket(content)
          ))
          .sort((first, second) => getTimestamp(second.createdAt) - getTimestamp(first.createdAt));
        setMarketProducts(nextProducts);
        writeOfflineCache(MARKET_CACHE_KEY, nextProducts);
      },
      (marketError) => {
        console.error('Chargement Market impossible:', marketError);
        const fallback = readOfflineCache<AfriMarketContent[]>(MARKET_CACHE_KEY, []);
        if (fallback.length) setMarketProducts(fallback);
        setError(fallback.length ? 'Mode hors ligne: derniers articles Market affichés.' : 'Le marché est indisponible pour le moment.');
      }
    );

    const unsubscribeZikMart = onValue(zikMartRef, (snapshot) => {
      const data = snapshot.val() as Record<string, RawContent> | null;
      setZikMartProducts(Object.entries(data || {})
        .map(([id, content]) => normalizeContent(id, content))
        .filter((content) => content.status !== 'deleted' && content.status !== 'hidden' && content.productKind === 'physical'));
    }, () => setZikMartProducts([]));

    const unsubscribeFollows = followsRef
      ? onValue(followsRef, (snapshot) => {
          const fallback = readOfflineCache<Record<string, boolean>>(scopedCacheKey('follows', user?.uid), {});
          if (!snapshot.exists() && isOfflineNow() && Object.keys(fallback).length) {
            setFollowedAuthors(fallback);
            return;
          }

          const data = snapshot.val() as Record<string, unknown> | null;
          setFollowedAuthors(
            Object.fromEntries(Object.keys(data || {}).map((authorId) => [authorId, true]))
          );
          writeOfflineCache(scopedCacheKey('follows', user?.uid), Object.fromEntries(Object.keys(data || {}).map((authorId) => [authorId, true])));
        })
      : undefined;

    const unsubscribeFollowers = followersRef
      ? onValue(followersRef, (snapshot) => {
          const data = snapshot.val() as Record<string, unknown> | null;
          setFollowerAuthors(Object.fromEntries(Object.keys(data || {}).map((authorId) => [authorId, true])));
        })
      : undefined;

    const unsubscribeLikes = likesRef
      ? onValue(likesRef, (snapshot) => {
          const fallback = readOfflineCache<Record<string, boolean>>(scopedCacheKey('contentLikesByUser', user?.uid), {});
          if (!snapshot.exists() && isOfflineNow() && Object.keys(fallback).length) {
            setLikedContents(fallback);
            return;
          }

          const data = snapshot.val() as Record<string, unknown> | null;
          setLikedContents(
            Object.fromEntries(Object.keys(data || {}).map((contentId) => [contentId, true]))
          );
          writeOfflineCache(scopedCacheKey('contentLikesByUser', user?.uid), Object.fromEntries(Object.keys(data || {}).map((contentId) => [contentId, true])));
        })
      : undefined;

    return () => {
      mounted = false;
      unsubscribeAbc();
      unsubscribeMarket();
      unsubscribeZikMart();
      unsubscribeFollows?.();
      unsubscribeFollowers?.();
      unsubscribeLikes?.();
      off(abcRef);
      off(marketRef);
      off(zikMartRef);
      if (followsRef) off(followsRef);
      if (followersRef) off(followersRef);
      if (likesRef) off(likesRef);
    };
  }, [user]);

  useEffect(() => {
    const followerIds = new Set(Object.keys(followerAuthors));
    setMutualAuthors(
      Object.fromEntries(
        Object.keys(followedAuthors)
          .filter((authorId) => followerIds.has(authorId))
          .map((authorId) => [authorId, true])
      )
    );
  }, [followedAuthors, followerAuthors]);

  const publishContent = async (input: AfriMarketPostInput) => {
    if (!user) {
      throw new Error('Connecte-toi pour publier.');
    }

    const description = input.description.trim();
    const files = (input.files || []).filter(Boolean);
    const hasVideo = files.some((file) => getMediaFileKind(file) === 'video');
    const hasImage = files.some((file) => getMediaFileKind(file) === 'image');
    const isTextPost = input.target === 'text';
    const isDirectMarketItem = input.target === 'market' || input.target === 'offer';
    // Le titre et la description sont facultatifs pour un média ; un nom de fichier n'est jamais un titre.
    const descriptionFirstLine = description.split(/\n/)[0]?.trim() || '';
    const title = input.title.trim() || (descriptionFirstLine.length > 80 ? `${descriptionFirstLine.slice(0, 77)}…` : descriptionFirstLine);

    if (isTextPost && !description) throw new Error('Écris le texte de ta publication.');
    if (isDirectMarketItem && !title) throw new Error('Donne un nom à ton produit ou à ton offre.');
    if (!files.length && !isTextPost) throw new Error('Ajoute une vidéo ou des photos.');
    if (files.filter((file) => getMediaFileKind(file) === 'image').length > 7) {
      throw new Error('Un poste photo accepte maximum 7 photos.');
    }
    if (hasVideo && (files.length > 1 || hasImage)) {
      throw new Error('Choisis une seule video ou plusieurs photos.');
    }
    if (isDirectMarketItem && hasVideo) {
      throw new Error('Un produit ou une offre doit utiliser des photos, pas une video.');
    }
    const postRef = push(ref(realtimeDb, 'abcPosts'));
    const postId = postRef.key;
    if (!postId) throw new Error('Publication impossible pour le moment.');

    input.onStage?.('uploading');
    const uploads = files.length
      ? await uploadMediaBatchToCloudinary(files, user.uid, {
        onProgress: input.onUploadProgress,
        onBytesProgress: input.onBytesProgress
      })
      : [];
    input.onStage?.('review');
    const media: AfriMarketMedia[] = uploads.map((upload, index) => ({
      ...upload,
      id: `${postId}_${index}`
    }));
    const now = Date.now();
    const authorName = profile?.businessName || profile?.displayName || user.displayName || 'Utilisateur AfriZia';
    const authorAvatar = profile?.logoURL || profile?.photoURL || user.photoURL || '';
    const isVideo = media.some((item) => item.resourceType === 'video');
    const linkedProduct = input.linkedProductId
      ? marketProducts.find((product) => product.id === input.linkedProductId)
        || (input.linkedProductSnapshot?.id === input.linkedProductId ? input.linkedProductSnapshot : undefined)
      : undefined;
    const isSellable = Boolean(linkedProduct || isDirectMarketItem || input.isSellable);
    const format = isTextPost ? 'article' : isVideo ? 'video' : media.length > 1 ? 'gallery' : 'article';

    const payload: AfriMarketContent = {
      id: postId,
      authorId: user.uid,
      authorName,
      authorAvatar,
      title,
      description,
      category: input.category || 'Partage',
      format,
      media,
      coverURL: media[0]?.secureUrl || media[0]?.mediaUrl || '',
      isSellable,
      linkedProductId: linkedProduct?.id || '',
      linkedProductTitle: linkedProduct?.title || '',
      linkedProductImage: linkedProduct?.coverURL || '',
      linkedProductPrice: linkedProduct?.price,
      linkedProductVillagePrice: linkedProduct?.villagePrice,
      linkedProductCurrency: linkedProduct?.currency,
      productKind: linkedProduct?.productKind,
      isDigital: linkedProduct?.isDigital,
      storeId: linkedProduct?.storeId,
      storeSlug: linkedProduct?.storeSlug,
      storeName: linkedProduct?.storeName,
      fppRate: linkedProduct?.fppRate || 0,
      price: isDirectMarketItem ? input.price : undefined,
      villagePrice: isDirectMarketItem ? input.villagePrice : undefined,
      currency: linkedProduct?.currency || input.currency || 'USD',
      buyersCount: 0,
      buyersNeeded: input.buyersNeeded || 0,
      likesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      followsCount: 0,
      target: input.target || '',
      offerModule: input.offerModule || '',
      textStyle: input.textStyle || '',
      createdAt: now,
      updatedAt: now,
      status: 'active'
    };

    const updates: Record<string, unknown> = {
      [`userPosts/${user.uid}/${postId}`]: {
        id: postId,
        createdAt: now,
        type: input.target || payload.format
      }
    };

    if (isDirectMarketItem) {
      updates[`marketProducts/${postId}`] = {
        ...payload,
        stock: input.stock || 0,
        location: input.location || '',
        offerModule: input.offerModule || '',
        textStyle: input.textStyle || '',
        target: input.target
      };
      updates[`userProducts/${user.uid}/${postId}`] = {
        id: postId,
        createdAt: now,
        type: input.target
      };
    } else {
      updates[`abcPosts/${postId}`] = payload;
    }

    media.forEach((item) => {
      updates[`users/${user.uid}/media/${item.id}`] = {
        ...item,
        ownerId: user.uid,
        postId,
        createdAt: now
      };
    });

    await update(ref(realtimeDb), stripUndefined(updates));
    return payload;
  };

  const followAuthor = async (content: AfriMarketContent) => {
    if (!user || !content.authorId || content.authorId === user.uid) return;
    if (followedAuthors[content.authorId]) return;

    await update(ref(realtimeDb), {
      [`follows/${user.uid}/${content.authorId}`]: {
        authorId: content.authorId,
        authorName: content.authorName,
        followedAt: serverTimestamp()
      },
      [`followers/${content.authorId}/${user.uid}`]: {
        uid: user.uid,
        displayName: profile?.displayName || user.displayName || 'Utilisateur AfriZia',
        followedAt: serverTimestamp()
      }
    });

    await runTransaction(ref(realtimeDb, `abcPosts/${content.id}/followsCount`), (current) => toNumber(current) + 1);
    if (shouldSyncWithMarket(content)) {
      await runTransaction(ref(realtimeDb, `marketProducts/${content.id}/followsCount`), (current) => toNumber(current) + 1);
    }
    setFollowedAuthors((current) => ({ ...current, [content.authorId]: true }));
  };

  const toggleLike = async (content: AfriMarketContent) => {
    if (!user) return;

    const operationKey = `${user.uid}:${content.id}`;
    if (likeOperationsRef.current.has(operationKey)) return;
    likeOperationsRef.current.add(operationKey);

    const optimisticWasLiked = Boolean(likedContents[content.id]);
    const likedRecord = {
      postId: content.id,
      authorId: content.authorId,
      likedAt: Date.now()
    };

    setLikedContents((current) => ({
      ...current,
      [content.id]: !optimisticWasLiked
    }));

    try {
      let databaseWasLiked = false;
      const transactionResult = await runTransaction(
        ref(realtimeDb, `contentLikesByUser/${user.uid}/${content.id}`),
        (current) => {
          databaseWasLiked = Boolean(current);
          return databaseWasLiked ? null : likedRecord;
        }
      );

      const isNowLiked = Boolean(transactionResult.snapshot.val());
      setLikedContents((current) => {
        const nextLikedContents = {
          ...current,
          [content.id]: isNowLiked
        };
        if (!isNowLiked) delete nextLikedContents[content.id];
        writeOfflineCache(scopedCacheKey('contentLikesByUser', user.uid), nextLikedContents);
        return nextLikedContents;
      });

      await update(ref(realtimeDb), {
        [`contentLikes/${content.id}/${user.uid}`]: isNowLiked ? likedRecord : null
      });

      if (databaseWasLiked !== isNowLiked) {
        const likesSnapshot = await get(ref(realtimeDb, `contentLikes/${content.id}`));
        const exactLikesCount = Object.values((likesSnapshot.val() as Record<string, unknown> | null) || {})
          .filter(Boolean)
          .length;
        await update(ref(realtimeDb), {
          [`abcPosts/${content.id}/likesCount`]: exactLikesCount,
          ...(shouldSyncWithMarket(content) ? { [`marketProducts/${content.id}/likesCount`]: exactLikesCount } : {})
        });
      }
    } catch (likeError) {
      setLikedContents((current) => {
        const nextLikedContents = {
          ...current,
          [content.id]: optimisticWasLiked
        };
        if (!optimisticWasLiked) delete nextLikedContents[content.id];
        return nextLikedContents;
      });
      throw likeError;
    } finally {
      likeOperationsRef.current.delete(operationKey);
    }
  };

  const watchComments = (contentId: string) => {
    if (!contentId) return () => undefined;

    const commentsCacheKey = offlineCacheKey('abcPostComments', contentId);
    const cachedComments = readOfflineCache<AfriMarketComment[]>(commentsCacheKey, []);
    if (cachedComments.length) {
      setCommentsByContent((current) => ({
        ...current,
        [contentId]: cachedComments
      }));
    }
    void readOfflineCacheAsync<AfriMarketComment[]>(commentsCacheKey, []).then((indexedComments) => {
      if (!indexedComments.length) return;
      setCommentsByContent((current) => ({
        ...current,
        [contentId]: indexedComments
      }));
    });

    const commentsRef = ref(realtimeDb, `abcPostComments/${contentId}`);
    const unsubscribe = onValue(
      commentsRef,
      (snapshot) => {
        const fallback = readOfflineCache<AfriMarketComment[]>(commentsCacheKey, []);
        if (!snapshot.exists() && isOfflineNow() && fallback.length) {
          setCommentsByContent((current) => ({
            ...current,
            [contentId]: fallback
          }));
          return;
        }

        const data = snapshot.val() as Record<string, RawComment> | null;
        const nextComments = Object.entries(data || {})
          .map(([id, comment]) => normalizeComment(id, comment))
          .sort((first, second) => getTimestamp(first.createdAt) - getTimestamp(second.createdAt));
        setCommentsByContent((current) => ({
          ...current,
          [contentId]: nextComments
        }));
        writeOfflineCache(commentsCacheKey, nextComments);
      },
      (commentsError) => {
        console.error('Chargement commentaires ABC impossible:', commentsError);
        const fallback = readOfflineCache<AfriMarketComment[]>(commentsCacheKey, []);
        if (fallback.length) {
          setCommentsByContent((current) => ({
            ...current,
            [contentId]: fallback
          }));
        }
        setError(fallback.length ? 'Mode hors ligne: derniers commentaires affichés.' : 'Commentaires indisponibles pour le moment.');
      }
    );

    return () => {
      unsubscribe();
      off(commentsRef);
    };
  };

  const addComment = async (content: AfriMarketContent, text: string) => {
    if (!user) return;
    const trimmedText = text.trim();
    if (!trimmedText) return;

    const commentRef = push(ref(realtimeDb, `abcPostComments/${content.id}`));
    const commentId = commentRef.key;
    if (!commentId) return;

    const comment: AfriMarketComment = {
      id: commentId,
      postId: content.id,
      authorId: user.uid,
      authorName: profile?.displayName || user.displayName || 'Utilisateur AfriZia',
      authorAvatar: profile?.photoURL || user.photoURL || '',
      text: trimmedText,
      createdAt: Date.now()
    };

    await update(ref(realtimeDb), {
      [`abcPostComments/${content.id}/${commentId}`]: comment,
      [`userComments/${user.uid}/${commentId}`]: {
        postId: content.id,
        createdAt: comment.createdAt
      }
    });

    await runTransaction(ref(realtimeDb, `abcPosts/${content.id}/commentsCount`), (current) => toNumber(current) + 1);
    if (shouldSyncWithMarket(content)) {
      await runTransaction(ref(realtimeDb, `marketProducts/${content.id}/commentsCount`), (current) => toNumber(current) + 1);
    }
  };

  const recordShare = async (content: AfriMarketContent) => {
    const shareRef = push(ref(realtimeDb, `abcPostShares/${content.id}`));
    const shareId = shareRef.key;

    await update(ref(realtimeDb), {
      ...(shareId ? {
        [`abcPostShares/${content.id}/${shareId}`]: {
          postId: content.id,
          userId: user?.uid || 'guest',
          sharedAt: serverTimestamp()
        }
      } : {})
    });

    await runTransaction(ref(realtimeDb, `abcPosts/${content.id}/sharesCount`), (current) => toNumber(current) + 1);
    if (shouldSyncWithMarket(content)) {
      await runTransaction(ref(realtimeDb, `marketProducts/${content.id}/sharesCount`), (current) => toNumber(current) + 1);
    }
  };

  // Vues : une seule par publication et par session, sans bloquer la lecture si la base refuse.
  const recordView = async (content: AfriMarketContent) => {
    const sessionKey = `afrizia:viewed:${content.id}`;
    try {
      if (window.sessionStorage.getItem(sessionKey)) return;
      window.sessionStorage.setItem(sessionKey, '1');
    } catch {
      // sessionStorage indisponible : on compte quand même.
    }
    try {
      await runTransaction(ref(realtimeDb, `abcPosts/${content.id}/viewsCount`), (current) => toNumber(current) + 1);
    } catch (viewError) {
      console.warn('Compteur de vues indisponible:', viewError);
    }
  };

  const recordFavorite = async (content: AfriMarketContent, added: boolean) => {
    if (!user) return;
    try {
      await runTransaction(ref(realtimeDb, `abcPosts/${content.id}/favoritesCount`), (current) => Math.max(0, toNumber(current) + (added ? 1 : -1)));
    } catch (favoriteError) {
      console.warn('Compteur de favoris indisponible:', favoriteError);
    }
  };

  const deleteContent = async (content: AfriMarketContent) => {
    if (!user) throw new Error('Connecte-toi pour supprimer cette publication.');
    if (content.authorId !== user.uid) throw new Error('Seul le créateur peut supprimer cette publication.');
    await update(ref(realtimeDb), {
      [`abcPosts/${content.id}/status`]: 'deleted',
      [`abcPosts/${content.id}/updatedAt`]: Date.now()
    });
    setAbcContents((current) => current.filter((item) => item.id !== content.id));
  };

  return useMemo(() => ({
    abcContents,
    marketProducts,
    zikMartProducts,
    followedAuthors,
    mutualAuthors,
    likedContents,
    commentsByContent,
    loading,
    error,
    publishContent,
    followAuthor,
    toggleLike,
    watchComments,
    addComment,
    recordShare,
    recordView,
    recordFavorite,
    deleteContent
  }), [abcContents, commentsByContent, error, followedAuthors, likedContents, loading, marketProducts, mutualAuthors, zikMartProducts]);
};
