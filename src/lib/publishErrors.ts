/**
 * Les erreurs remontées par Cloudinary, Firebase ou le navigateur sont souvent
 * techniques et en anglais. Ce module les traduit en un message français clair
 * qui explique ce qui s'est passé et ce que l'utilisateur peut faire.
 */

export const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024;
export const MAX_IMAGE_UPLOAD_BYTES = 20 * 1024 * 1024;

const RETRY_SUFFIX = ' Le fichier est conservé localement pour une nouvelle tentative.';

const formatMegabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} Mo`;

type ErrorRule = {
  test: RegExp;
  message: string;
};

const rules: ErrorRule[] = [
  {
    test: /file size too large|too large|maximum is \d+|payload too large|413/i,
    message: `Le fichier est trop lourd. Une vidéo doit faire au maximum ${formatMegabytes(MAX_VIDEO_UPLOAD_BYTES)} et une photo ${formatMegabytes(MAX_IMAGE_UPLOAD_BYTES)}. Raccourcis la vidéo ou baisse sa qualité, puis réessaie.`
  },
  {
    test: /video is too long|duration|exceeds.*length/i,
    message: 'La vidéo est trop longue pour être publiée. Coupe-la puis réessaie.'
  },
  {
    test: /invalid image file|invalid video|unsupported|not supported|unknown file format|invalid file|corrupt|doit être une image ou une video/i,
    message: 'Ce format de fichier n’est pas accepté. Utilise une photo JPG, PNG ou WebP, ou une vidéo MP4, MOV ou WebM.'
  },
  {
    test: /failed to fetch|networkerror|network request failed|load failed|err_internet|connexion indisponible|offline/i,
    message: 'La connexion internet a été interrompue pendant l’envoi. Vérifie ton réseau puis appuie sur Réessayer.'
  },
  {
    test: /timeout|timed out|trop de temps/i,
    message: 'L’envoi a pris trop de temps : la connexion est trop lente. Rapproche-toi d’un meilleur réseau (Wi-Fi ou 4G) puis réessaie.'
  },
  {
    test: /signature|api[_ ]?key|stale request|unauthori[sz]ed|forbidden|401|403|cloudinary doit/i,
    message: 'Le serveur des médias a refusé l’envoi (autorisation expirée). Patiente quelques secondes puis réessaie.'
  },
  {
    test: /permission[_ ]denied|permission-denied|insufficient permissions/i,
    message: 'Ton compte n’a pas l’autorisation de publier ici. Déconnecte-toi, reconnecte-toi puis réessaie.'
  },
  {
    test: /quota|rate limit|too many requests|429/i,
    message: 'Trop d’envois en même temps. Patiente une minute puis réessaie.'
  },
  {
    test: /aborted|abort/i,
    message: 'L’envoi a été interrompu. Appuie sur Réessayer pour le relancer.'
  },
  {
    test: /connecte-toi/i,
    message: 'Connecte-toi à ton compte AfriZia pour publier.'
  }
];

/** Mots fréquents en anglais : si un message en contient, on ne l'affiche pas tel quel. */
const looksEnglish = (value: string) => /\b(the|is|was|not|failed|error|invalid|missing|unable|cannot|could|request|server|upload|file)\b/i.test(value);

export const toFrenchPublishError = (error: unknown, fallback = 'La publication n’a pas pu aboutir.') => {
  const raw = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message || '')
        : '';
  const message = raw.replace(RETRY_SUFFIX, '').trim();
  if (!message) return fallback;

  const rule = rules.find((candidate) => candidate.test.test(message));
  if (rule) return rule.message;

  if (looksEnglish(message)) {
    return `${fallback} Vérifie ta connexion et ton fichier, puis réessaie.`;
  }

  return message;
};

/** Vérifie un fichier avant l'envoi pour donner une raison claire immédiatement. */
export const validateMediaBeforeUpload = (file: File, kind: 'image' | 'video' | null) => {
  if (!kind) {
    return 'Ce format de fichier n’est pas accepté. Utilise une photo JPG, PNG ou WebP, ou une vidéo MP4, MOV ou WebM.';
  }
  if (kind === 'video' && file.size > MAX_VIDEO_UPLOAD_BYTES) {
    return `Cette vidéo pèse ${formatMegabytes(file.size)}. Le maximum est ${formatMegabytes(MAX_VIDEO_UPLOAD_BYTES)} : raccourcis-la ou baisse sa qualité.`;
  }
  if (kind === 'image' && file.size > MAX_IMAGE_UPLOAD_BYTES * 3) {
    return `Cette photo pèse ${formatMegabytes(file.size)}. Choisis une photo plus légère (moins de ${formatMegabytes(MAX_IMAGE_UPLOAD_BYTES)}).`;
  }
  return '';
};
