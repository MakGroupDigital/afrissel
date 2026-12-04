// Identité publique d'un profil AfriZia : numéro lisible et liens réseaux sociaux.

export type SocialNetworkId = 'whatsapp' | 'facebook' | 'tiktok' | 'telegram' | 'youtube' | 'x' | 'instagram' | 'linkedin';

export type SocialLinks = Partial<Record<SocialNetworkId, string>>;

export const SOCIAL_NETWORKS: { id: SocialNetworkId; label: string; placeholder: string; tone: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp', placeholder: 'Numéro WhatsApp (ex. +243 81 234 5678)', tone: '#25D366' },
  { id: 'facebook', label: 'Facebook', placeholder: 'Nom de page ou lien Facebook', tone: '#1877F2' },
  { id: 'tiktok', label: 'TikTok', placeholder: '@compte TikTok', tone: '#FE2C55' },
  { id: 'telegram', label: 'Telegram', placeholder: '@compte Telegram', tone: '#229ED9' },
  { id: 'youtube', label: 'YouTube', placeholder: '@chaîne YouTube', tone: '#FF0000' },
  { id: 'x', label: 'X', placeholder: '@compte X', tone: '#FFFFFF' },
  { id: 'instagram', label: 'Instagram', placeholder: '@compte Instagram', tone: '#E1306C' },
  { id: 'linkedin', label: 'LinkedIn', placeholder: 'Lien ou identifiant LinkedIn', tone: '#0A66C2' }
];

const socialBases: Record<SocialNetworkId, (handle: string) => string> = {
  whatsapp: (handle) => `https://wa.me/${handle.replace(/\D/g, '')}`,
  facebook: (handle) => `https://www.facebook.com/${handle}`,
  tiktok: (handle) => `https://www.tiktok.com/@${handle}`,
  telegram: (handle) => `https://t.me/${handle}`,
  youtube: (handle) => `https://www.youtube.com/@${handle}`,
  x: (handle) => `https://x.com/${handle}`,
  instagram: (handle) => `https://www.instagram.com/${handle}`,
  linkedin: (handle) => `https://www.linkedin.com/in/${handle}`
};

const toSafeHttpURL = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};

/** Transforme une saisie libre (@compte, numéro, lien) en lien http(s) sûr, ou null. */
export const toSocialURL = (network: SocialNetworkId, rawValue?: string | null) => {
  const value = String(rawValue || '').trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return toSafeHttpURL(value);
  if (value.includes('.') && !value.startsWith('@') && network !== 'whatsapp') return toSafeHttpURL(`https://${value}`);

  if (network === 'whatsapp') {
    const digits = value.replace(/\D/g, '');
    return digits.length >= 8 ? socialBases.whatsapp(digits) : null;
  }

  const handle = value.replace(/^@+/, '').replace(/[^\w.\-]/g, '');
  return handle ? toSafeHttpURL(socialBases[network](handle)) : null;
};

export const getFilledSocialLinks = (links?: SocialLinks | null) => SOCIAL_NETWORKS
  .map((network) => ({ ...network, url: toSocialURL(network.id, links?.[network.id]) }))
  .filter((network): network is (typeof network & { url: string }) => Boolean(network.url));

/** Numéro AfriZia lisible et stable, dérivé de l'identifiant du compte (même compte = même numéro). */
export const getAfriZiaNumber = (uid?: string | null) => {
  if (!uid) return '';
  let hash = 2166136261;
  for (let index = 0; index < uid.length; index += 1) {
    hash ^= uid.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const digits = String((hash >>> 0) % 100000000).padStart(8, '0');
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
};

export const formatCompactCount = (value?: number | null) => {
  const count = Number(value || 0);
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1).replace('.0', '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(count >= 10_000 ? 0 : 1).replace('.0', '')}K`;
  return String(count);
};
