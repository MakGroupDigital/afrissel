/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, ReactNode, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import PhoneWrapper from './components/PhoneWrapper';
import SplashScreen from './screens/SplashScreen';
import { useFirebaseAuth } from './hooks/useFirebaseAuth';
import { realtimeDb } from './lib/firebase';
import { flushOfflineQueue } from './lib/offlineCache';

// Chaque écran est chargé seulement quand on l'ouvre : l'app démarre plus vite et consomme moins de mémoire sur mobile.
const OnboardingScreen = lazy(() => import('./screens/OnboardingScreen'));
const LoginScreen = lazy(() => import('./screens/LoginScreen'));
const AccountSetupScreen = lazy(() => import('./screens/AccountSetupScreen'));
const IdentitySetupScreen = lazy(() => import('./screens/IdentitySetupScreen'));
const EcosystemHome = lazy(() => import('./screens/EcosystemHome'));
const AppsDirectoryScreen = lazy(() => import('./screens/AppsDirectoryScreen'));
const SafariServicesScreen = lazy(() => import('./screens/SafariServicesScreen'));
const ModuleSuiteScreen = lazy(() => import('./screens/ModuleSuiteScreen'));
const AfriMedScreen = lazy(() => import('./screens/AfriMedScreen'));
const ModuleActionScreen = lazy(() => import('./screens/ModuleSuiteScreen').then((module) => ({ default: module.ModuleActionScreen })));
const VideoFeed = lazy(() => import('./screens/VideoFeed'));
const NotificationsScreen = lazy(() => import('./screens/NotificationsScreen'));
const CreateHubScreen = lazy(() => import('./screens/CreateHubScreen'));
const WalletSecuritySetupScreen = lazy(() => import('./screens/WalletSecuritySetupScreen'));
const CreatePostScreen = lazy(() => import('./screens/CreatePostScreen'));
const AfriAiTalkScreen = lazy(() => import('./screens/AfriAiTalkScreen'));
const QuickActionOffersScreen = lazy(() => import('./screens/QuickActionOffersScreen'));
const ZandofyMarketplaceScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen'));
const ZandofyAboutScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyAboutScreen })));
const ZandofyAffiliationScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyAffiliationScreen })));
const ZandofyClientsScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyClientsScreen })));
const ZandofyCreateProductScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyCreateProductScreen })));
const ZandofyCreateStoreScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyCreateStoreScreen })));
const ZandofyDashboardScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyDashboardScreen })));
const ZandofyDomainScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyDomainScreen })));
const ZandofyEditProductScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyEditProductScreen })));
const ZandofyProductsScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyProductsScreen })));
const ZandofyPromosScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyPromosScreen })));
const ZandofyPublicStoreScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyPublicStoreScreen })));
const ZandofyStatsScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZandofyStatsScreen })));
const ZikMartMarketplaceScreen = lazy(() => import('./screens/ZandofyMarketplaceScreen').then((module) => ({ default: module.ZikMartMarketplaceScreen })));
const PromotionsScreen = lazy(() => import('./screens/PromotionsScreen'));
const MarketHome = lazy(() => import('./screens/MarketHome'));
const ProductDetailScreen = lazy(() => import('./screens/ProductDetailScreen'));
const MarketOrdersScreen = lazy(() => import('./screens/MarketOrdersScreen'));
const OrderVerificationScreen = lazy(() => import('./screens/OrderVerificationScreen'));
const DigitalAccessScreen = lazy(() => import('./screens/DigitalAccessScreen'));
const SellerStandScreen = lazy(() => import('./screens/SellerStandScreen'));
const WalletDashboard = lazy(() => import('./screens/WalletDashboard'));
const PaymentLinkScreen = lazy(() => import('./screens/PaymentLinkScreen'));
const KycVerificationScreen = lazy(() => import('./screens/KycVerificationScreen'));
const ChatRoom = lazy(() => import('./screens/ChatRoom'));
const ScannerScreen = lazy(() => import('./screens/ScannerScreen'));
const ProfileScreen = lazy(() => import('./screens/ProfileScreen'));
const ProfileContentManagerScreen = lazy(() => import('./screens/ProfileContentManagerScreen'));
const PublicProfileScreen = lazy(() => import('./screens/PublicProfileScreen'));
const BusinessDashboardScreen = lazy(() => import('./screens/BusinessDashboardScreen'));

const RouteFallback = () => (
  <div className="flex h-full min-h-[60vh] items-center justify-center" role="status" aria-label="Chargement">
    <span className="h-8 w-8 animate-spin rounded-full border-2 border-[#15EA3E] border-t-transparent" />
  </div>
);

function OfflineQueueSync() {
  useEffect(() => {
    const sync = () => {
      void flushOfflineQueue(realtimeDb).catch((error) => {
        console.error('Synchronisation offline AfriZia impossible:', error);
      });
    };

    sync();
    window.addEventListener('online', sync);
    const timer = window.setInterval(sync, 30000);

    return () => {
      window.removeEventListener('online', sync);
      window.clearInterval(timer);
    };
  }, []);

  return null;
}

function RequireAuth({
  children,
  allowAnonymous = false
}: {
  children: ReactNode;
  requireCompletedProfile?: boolean;
  allowAnonymous?: boolean;
}) {
  const { user, loading } = useFirebaseAuth();
  const location = useLocation();

  if (loading) {
    return <SplashScreen autoNavigate={false} showAction={false} />;
  }

  if (!user || (!allowAnonymous && user.isAnonymous)) {
    return <Navigate to="/login" replace state={{ next: location.pathname + location.search }} />;
  }

  return <>{children}</>;
}

function AppRoutes() {
  const location = useLocation();
  const { user, profile, loading } = useFirebaseAuth();
  const [isBooting, setIsBooting] = useState(window.location.pathname !== '/');
  const isPublicCommercePath = /^\/market\/[^/]+$/.test(location.pathname)
    || /^\/zandofy\/[^/]+(?:\/product\/[^/]+)?$/.test(location.pathname)
    || /^\/order\/[^/]+$/.test(location.pathname)
    || /^\/pay\/[^/]+$/.test(location.pathname)
    || /^\/share\/pay\/[^/]+$/.test(location.pathname)
    || /^\/zandofy\/access\/[^/]+$/.test(location.pathname)
    || location.pathname === '/zikmart'
    || (user?.isAnonymous && location.pathname === '/market/orders');
  const hasSeenOnboarding = window.localStorage.getItem('afrisell:onboarding-seen') === '1';
  const currentHost = window.location.hostname.toLowerCase().replace(/^www\./, '');
  const isCustomStoreDomain = Boolean(
    currentHost &&
    currentHost !== 'localhost' &&
    currentHost !== '127.0.0.1' &&
    currentHost !== 'afri.afrisell.app' &&
    !currentHost.endsWith('.vercel.app') &&
    !currentHost.endsWith('.localhost')
  );

  useEffect(() => {
    if (!isBooting) return;
    const timer = window.setTimeout(() => setIsBooting(false), 1600);
    return () => window.clearTimeout(timer);
  }, [isBooting]);

  if (!isCustomStoreDomain && !hasSeenOnboarding && !isPublicCommercePath && !['/', '/onboarding', '/login', '/identity-setup'].includes(location.pathname)) {
    return (
      <PhoneWrapper>
        <Navigate to="/onboarding" replace />
      </PhoneWrapper>
    );
  }

  if (isBooting) {
    return (
      <PhoneWrapper>
        <SplashScreen autoNavigate={false} showAction={false} />
      </PhoneWrapper>
    );
  }

  if (
    !isCustomStoreDomain &&
    !loading &&
    user &&
    !user.isAnonymous &&
    profile?.demographicsSetupRequired &&
    !profile.demographicsSetupCompleted &&
    location.pathname !== '/identity-setup'
  ) {
    return (
      <PhoneWrapper>
        <Navigate to="/identity-setup" replace state={{ next: location.pathname + location.search }} />
      </PhoneWrapper>
    );
  }

  return (
    <PhoneWrapper>
      <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={isCustomStoreDomain ? <ZandofyPublicStoreScreen /> : <SplashScreen />} />
        <Route path="/onboarding" element={<OnboardingScreen />} />
        <Route path="/login" element={<LoginScreen />} />
        <Route path="/join" element={<LoginScreen />} />
        <Route path="/identity-setup" element={<RequireAuth><IdentitySetupScreen /></RequireAuth>} />
        <Route path="/account-setup" element={<RequireAuth requireCompletedProfile={false}><AccountSetupScreen /></RequireAuth>} />
        <Route path="/ecosystem" element={<EcosystemHome />} />
        <Route path="/offers/:sectionId" element={<QuickActionOffersScreen />} />
        <Route path="/zandofy" element={<ZandofyMarketplaceScreen />} />
        <Route path="/zikmart" element={<ZikMartMarketplaceScreen />} />
        <Route path="/zandofy/create" element={<RequireAuth><ZandofyCreateStoreScreen /></RequireAuth>} />
        <Route path="/zandofy/dashboard" element={<RequireAuth><ZandofyDashboardScreen /></RequireAuth>} />
        <Route path="/zandofy/domain" element={<RequireAuth><ZandofyDomainScreen /></RequireAuth>} />
        <Route path="/zandofy/promos" element={<RequireAuth><ZandofyPromosScreen /></RequireAuth>} />
        <Route path="/zandofy/affiliation" element={<RequireAuth><ZandofyAffiliationScreen /></RequireAuth>} />
        <Route path="/zandofy/about" element={<ZandofyAboutScreen />} />
        <Route path="/zandofy/stats" element={<RequireAuth><ZandofyStatsScreen /></RequireAuth>} />
        <Route path="/zandofy/clients" element={<RequireAuth><ZandofyClientsScreen /></RequireAuth>} />
        <Route path="/zandofy/products" element={<RequireAuth><ZandofyProductsScreen /></RequireAuth>} />
        <Route path="/zandofy/products/new" element={<RequireAuth><ZandofyCreateProductScreen /></RequireAuth>} />
        <Route path="/zandofy/products/:productId/edit" element={<RequireAuth><ZandofyEditProductScreen /></RequireAuth>} />
        <Route path="/zandofy/product/:productId" element={<ProductDetailScreen />} />
        <Route path="/zandofy/:slug/product/:productId" element={<ProductDetailScreen />} />
        <Route path="/zandofy/:slug" element={<ZandofyPublicStoreScreen />} />
        <Route path="/promos" element={<PromotionsScreen />} />
        <Route path="/apps" element={<AppsDirectoryScreen />} />
        <Route path="/safari" element={<SafariServicesScreen />} />
        <Route path="/safari/:serviceId" element={<SafariServicesScreen />} />
        <Route path="/school" element={<ModuleSuiteScreen moduleId="school" />} />
        <Route path="/school/:actionId" element={<ModuleActionScreen moduleId="school" />} />
        <Route path="/med" element={<AfriMedScreen />} />
        <Route path="/med/:actionId" element={<ModuleActionScreen moduleId="med" />} />
        <Route path="/freelance" element={<ModuleSuiteScreen moduleId="freelance" />} />
        <Route path="/freelance/:actionId" element={<ModuleActionScreen moduleId="freelance" />} />
        <Route path="/biashara" element={<ModuleSuiteScreen moduleId="biashara" />} />
        <Route path="/biashara/:actionId" element={<ModuleActionScreen moduleId="biashara" />} />
        <Route path="/afriai/talk" element={<RequireAuth><AfriAiTalkScreen /></RequireAuth>} />
        <Route path="/afriai" element={<ModuleSuiteScreen moduleId="afriai" />} />
        <Route path="/afriai/:actionId" element={<ModuleActionScreen moduleId="afriai" />} />
        <Route path="/fpp" element={<ModuleSuiteScreen moduleId="fpp" />} />
        <Route path="/fpp/:actionId" element={<ModuleActionScreen moduleId="fpp" />} />
        <Route path="/feed" element={<VideoFeed />} />
        <Route path="/notifications" element={<NotificationsScreen />} />
        <Route path="/create/hub" element={<RequireAuth><CreateHubScreen /></RequireAuth>} />
        <Route path="/create" element={<RequireAuth><CreatePostScreen /></RequireAuth>} />
        <Route path="/market" element={<MarketHome />} />
        <Route path="/market/orders" element={<MarketOrdersScreen />} />
        <Route path="/order/:orderId" element={<OrderVerificationScreen />} />
        <Route path="/pay/:paymentLinkId" element={<PaymentLinkScreen />} />
        <Route path="/share/pay/:paymentLinkId" element={<PaymentLinkScreen />} />
        <Route path="/zandofy/access/:orderId" element={<RequireAuth allowAnonymous><DigitalAccessScreen /></RequireAuth>} />
        <Route path="/market/stand/:sellerId" element={<SellerStandScreen />} />
        <Route path="/market/:productId" element={<ProductDetailScreen />} />
        <Route path="/wallet" element={<RequireAuth><WalletDashboard /></RequireAuth>} />
        <Route path="/wallet/securiser" element={<RequireAuth><WalletSecuritySetupScreen /></RequireAuth>} />
        <Route path="/kyc" element={<RequireAuth><KycVerificationScreen /></RequireAuth>} />
        <Route path="/chat" element={<RequireAuth><ChatRoom /></RequireAuth>} />
        <Route path="/scan" element={<RequireAuth><ScannerScreen /></RequireAuth>} />
        <Route path="/profile" element={<RequireAuth><ProfileScreen /></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth><ProfileScreen /></RequireAuth>} />
        <Route path="/profile/contents" element={<RequireAuth><ProfileContentManagerScreen kind="contents" /></RequireAuth>} />
        <Route path="/profile/storefronts" element={<RequireAuth><ProfileContentManagerScreen kind="storefronts" /></RequireAuth>} />
        <Route path="/u/:userId" element={<PublicProfileScreen />} />
        <Route path="/business" element={<RequireAuth><BusinessDashboardScreen /></RequireAuth>} />
      </Routes>
      </Suspense>
    </PhoneWrapper>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <OfflineQueueSync />
      <AppRoutes />
    </BrowserRouter>
  );
}
