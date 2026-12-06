import { Link, useNavigate } from 'react-router-dom';
import { AfriZiaIcon, AfriZiaIconName } from '../components/AfriZiaIcon';
import { useFirebaseAuth } from '../hooks/useFirebaseAuth';
import { WEZANDOFY_LOGO, ZANDO_ICON } from '../lib/branding';
import { cn } from '../lib/utils';

type BusinessAccount = {
  accountKey?: string;
  categoryId?: string;
  categoryLabel?: string;
  moduleName?: string;
  serviceId?: string;
  serviceLabel?: string;
  segmentId?: string;
  segmentLabel?: string;
};

type CreationOption = {
  id: string;
  title: string;
  shortLabel: string;
  icon: AfriZiaIconName;
  image?: string;
  route: string;
  tone: string;
  requiresBusiness?: boolean;
  requiredAccount?: string;
  requestRoute?: string;
};

const getBusinessAccounts = (profile: ReturnType<typeof useFirebaseAuth>['profile']) => {
  const accounts = [
    profile?.businessAccount,
    ...Object.entries(profile?.businessAccounts || {}).map(([accountKey, account]) => (
      account && typeof account === 'object'
        ? { accountKey, ...account }
        : { accountKey }
    ))
  ].filter(Boolean) as BusinessAccount[];

  return accounts;
};

const normalizeAccessText = (value: unknown) => String(value || '').trim().toLowerCase();

const accountMatchesAny = (account: BusinessAccount, values: Set<string>) => {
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

const hasAccountAccess = (profile: ReturnType<typeof useFirebaseAuth>['profile'], requiredAccount?: string) => {
  if (!requiredAccount) return true;
  const primaryRole = normalizeAccessText(profile?.primaryRole);
  const primarySubtype = normalizeAccessText(profile?.primarySubtype);
  const roles = (profile?.roles || []).map(normalizeAccessText);
  const roleSubtypes = Object.values(profile?.roleSubtypes || {}).map(normalizeAccessText);
  const accounts = getBusinessAccounts(profile);

  if (requiredAccount === 'commerce') {
    if (['seller', 'business'].includes(primaryRole) || roles.some((role) => ['seller', 'business'].includes(role))) return true;
    if (commerceAccessValues.has(primarySubtype) || roleSubtypes.some((subtype) => commerceAccessValues.has(subtype))) return true;
    return accounts.some((account) => accountMatchesAny(account, commerceAccessValues));
  }

  if (requiredAccount === 'services') {
    if (['provider', 'business'].includes(primaryRole) || roles.some((role) => ['provider', 'business'].includes(role))) return true;
    if (serviceAccessValues.has(primarySubtype) || roleSubtypes.some((subtype) => serviceAccessValues.has(subtype))) return true;
    return accounts.some((account) => accountMatchesAny(account, serviceAccessValues));
  }

  return accounts.some((account) => accountMatchesAny(account, new Set([requiredAccount])));
};

const creationOptions: CreationOption[] = [
  {
    id: 'media',
    title: 'Publication média',
    shortLabel: 'Photo, vidéo',
    icon: 'camera',
    route: '/create?intent=media',
    tone: 'from-[#15EA3E]/24 to-white/[0.04]'
  },
  {
    id: 'text',
    title: 'Poste texte',
    shortLabel: 'Texte simple',
    icon: 'edit',
    route: '/create?intent=text',
    tone: 'from-white/[0.12] to-[#15EA3E]/8'
  },
  {
    id: 'product',
    title: 'Produit ou article',
    shortLabel: 'Zando',
    icon: 'market',
    image: ZANDO_ICON,
    route: '/create?intent=product&module=market',
    tone: 'from-[#15EA3E]/22 to-[#050705]',
    requiresBusiness: true,
    requiredAccount: 'commerce',
    requestRoute: '/profile?panel=business&request=commerce'
  },
  {
    id: 'service',
    title: 'Offre de service',
    shortLabel: 'Services',
    icon: 'work',
    route: '/create?intent=offer',
    tone: 'from-amber-300/18 to-[#15EA3E]/8',
    requiresBusiness: true,
    requiredAccount: 'services',
    requestRoute: '/profile?panel=business&request=services'
  }
];

type ModuleScope = {
  label: string;
  route: string;
  icon: AfriZiaIconName;
  image?: string;
  requiredAccount?: string;
};

const moduleScopes: ModuleScope[] = [
  { label: 'ABC', route: '/create?intent=media&module=abc', icon: 'video' },
  { label: 'Story', route: '/chat?space=story', icon: 'chat' },
  { label: 'Zando', route: '/create?intent=product&module=market', icon: 'market', image: ZANDO_ICON, requiredAccount: 'commerce' },
  // Les produits WeZandofy se créent uniquement dans WeZandofy (avec vidéo de présentation facultative) : pas de doublon dans ABC.
  { label: 'WeZandofy', route: '/zandofy/products/new', icon: 'app', image: WEZANDOFY_LOGO, requiredAccount: 'commerce' },
  { label: 'Safari', route: '/create?intent=offer&module=Safari', icon: 'send', requiredAccount: 'services' },
  { label: 'A-Freelance', route: '/create?intent=offer&module=A-Freelance', icon: 'work', requiredAccount: 'services' },
  { label: 'AfriSchool', route: '/create?intent=offer&module=AfriSchool', icon: 'school', requiredAccount: 'services' }
];

const STUDIO_CARD_TONES: Record<string, string> = {
  media: 'is-dark',
  text: 'is-plain',
  product: 'is-gold',
  service: 'is-plain'
};

const STUDIO_SUBTITLES: Record<string, string> = {
  media: 'Photo, vidéo',
  text: 'Texte simple',
  product: 'Zando · vente',
  service: 'Services'
};

function StudioIcon({ id }: { id: string }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (id === 'media') return <svg {...common}><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9Z" /><circle cx="12" cy="13" r="3.2" /></svg>;
  if (id === 'text') return <svg {...common}><path d="m15.5 5.5 3 3L8 19H5v-3L15.5 5.5Z" /><path d="m13.5 7.5 3 3" /></svg>;
  if (id === 'product') return <svg {...common}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /><path d="m9.5 14 2 2 3.5-3.5" /></svg>;
  return <svg {...common}><rect x="3.5" y="7" width="17" height="12" rx="2.5" /><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" /><path d="M3.5 12.5h17" /></svg>;
}

// Destinations « Publier pour » de la maquette, puis les autres modules (défilement horizontal).
const studioScopes: Array<ModuleScope & { tone?: 'gold'; glyph: 'video' | 'chat' | 'bag' | 'bagCheck' | 'globe' }> = [
  { ...moduleScopes[0], glyph: 'video' },
  { ...moduleScopes[1], glyph: 'chat' },
  { ...moduleScopes[2], glyph: 'bag', tone: 'gold' },
  { ...moduleScopes[3], glyph: 'bagCheck', tone: 'gold' },
  { label: 'Public', route: '/create?intent=media', icon: 'share', glyph: 'globe' }
];

function ScopeGlyph({ glyph, icon }: { glyph?: string; icon: AfriZiaIconName }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (glyph === 'video') return <svg {...common}><rect x="3" y="6.5" width="12.5" height="11" rx="2.5" /><path d="m15.5 10.5 5-3v9l-5-3" /></svg>;
  if (glyph === 'chat') return <svg {...common}><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5v-7Z" /><path d="M8.5 10h.01M12 10h.01M15.5 10h.01" /></svg>;
  if (glyph === 'bag') return <svg {...common}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>;
  if (glyph === 'bagCheck') return <svg {...common}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /><path d="m9.5 14 2 2 3.5-3.5" /></svg>;
  if (glyph === 'globe') return <svg {...common}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5Z" /></svg>;
  return <AfriZiaIcon name={icon} size={20} />;
}

export default function CreateHubScreen() {
  const navigate = useNavigate();
  const { profile } = useFirebaseAuth();
  const extraScopes = moduleScopes.slice(4);

  return (
    <main className="studio-screen relative flex h-full flex-col overflow-hidden">
      <header className="relative z-10 flex shrink-0 items-center justify-between px-4 pb-2 pt-4">
        <button type="button" onClick={() => navigate(-1)} className="studio-square-btn" aria-label="Fermer">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <div className="text-center">
          <p className="studio-kicker">Créer</p>
          <h1 className="studio-brand">AfriStudio</h1>
        </div>
        <Link to="/profile?panel=business" className="studio-square-btn is-green" aria-label="Comptes business">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8" /><path d="M5 20c.9-3.6 3.6-5.5 7-5.5s6.1 1.9 7 5.5" /></svg>
        </Link>
      </header>

      <section className="relative z-10 min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-3 scrollbar-hide">
        <h2 className="studio-title">Qu’allez-vous publier aujourd’hui ?</h2>

        <div className="mt-4 grid grid-cols-2 gap-3">
          {creationOptions.map((option) => {
            const allowed = !option.requiresBusiness || hasAccountAccess(profile, option.requiredAccount);
            const route = allowed ? option.route : option.requestRoute || '/profile?panel=business';

            return (
              <Link key={option.id} to={route} className={cn('studio-card', STUDIO_CARD_TONES[option.id] || 'is-plain')}>
                <span className="flex items-start justify-between">
                  <span className="studio-card-icon"><StudioIcon id={option.id} /></span>
                  <svg className="studio-card-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" /></svg>
                </span>
                <span className="mt-auto block">
                  <span className="studio-card-title">{option.title}</span>
                  <span className="studio-card-sub">{allowed ? STUDIO_SUBTITLES[option.id] || option.shortLabel : 'Accès requis'}</span>
                </span>
              </Link>
            );
          })}
        </div>

        <Link to="/chat?space=story" className="studio-story mt-3 flex items-center gap-3">
          <span className="studio-story-ring">
            <ScopeGlyph glyph="chat" icon="chat" />
            <span className="studio-story-plus">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="studio-card-title block">Publier une story</span>
            <span className="studio-card-sub block truncate">Photo, vidéo ou texte · 24 h</span>
          </span>
          <span className="studio-story-pill">ZikChat</span>
        </Link>

        <p className="studio-section-label mt-5">Publier pour</p>
        <div className="scrollbar-hide -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 pb-1">
          {[...studioScopes, ...extraScopes.map((scope) => ({ ...scope, glyph: undefined, tone: undefined }))].map((scope, index) => {
            const allowed = !scope.requiredAccount || hasAccountAccess(profile, scope.requiredAccount);
            const route = allowed ? scope.route : `/profile?panel=business&request=${scope.requiredAccount}`;
            return (
              <Link
                key={scope.label}
                to={route}
                className={cn('studio-scope', index === 0 && 'is-active', scope.tone === 'gold' && 'is-gold', !allowed && 'is-locked')}
              >
                {scope.glyph ? (
                  <ScopeGlyph glyph={scope.glyph} icon={scope.icon} />
                ) : scope.image ? (
                  <img loading="lazy" decoding="async" src={scope.image} alt="" className="h-6 w-6 object-contain" />
                ) : (
                  <AfriZiaIcon name={scope.icon} size={20} />
                )}
                <span className="max-w-full truncate">{scope.label}</span>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
