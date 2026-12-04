import { create } from 'zustand';

/**
 * Centre de notifications AfriZia (côté appareil).
 * - `notify` ajoute une notification persistée et peut afficher un message de félicitations.
 * - `showComingSoon` affiche le message standard pour une fonctionnalité pas encore active.
 */

export type AppNotificationKind = 'success' | 'info' | 'warning' | 'error';

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  kind: AppNotificationKind;
  createdAt: number;
  read: boolean;
  route?: string;
  module?: string;
};

export type FlashMessage = {
  id: string;
  message: string;
  kind: AppNotificationKind;
};

type NotifyInput = Omit<AppNotification, 'id' | 'createdAt' | 'read'>;

type NotifyOptions = {
  /** Affiche la carte de félicitations / d'information à l'écran. */
  toast?: boolean;
  /** Tente une notification système si l'utilisateur l'a autorisée. */
  system?: boolean;
};

type NotificationCenterState = {
  items: AppNotification[];
  toast: AppNotification | null;
  flash: FlashMessage | null;
  notify: (input: NotifyInput, options?: NotifyOptions) => AppNotification;
  markAllRead: () => void;
  markRead: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
  dismissToast: () => void;
  showFlash: (message: string, kind?: AppNotificationKind) => void;
  showComingSoon: (feature?: string) => void;
  dismissFlash: () => void;
};

const STORAGE_KEY = 'afrizia:notifications';
const MAX_ITEMS = 80;
export const COMING_SOON_MESSAGE = 'Cette fonctionnalité sera bientôt disponible.';

const createId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const readStoredItems = (): AppNotification[] => {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === 'string').slice(0, MAX_ITEMS) : [];
  } catch {
    return [];
  }
};

const persistItems = (items: AppNotification[]) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // Stockage plein ou indisponible : les notifications restent en mémoire.
  }
};

const showSystemNotification = (notification: AppNotification) => {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  try {
    new window.Notification(notification.title, {
      body: notification.body,
      icon: '/afrizia-super-app-icon.png',
      tag: notification.id
    });
  } catch {
    // Certains navigateurs mobiles exigent un service worker : la notification in-app suffit.
  }
};

let flashTimer: number | undefined;
let toastTimer: number | undefined;

export const useNotificationCenter = create<NotificationCenterState>((set, get) => ({
  items: readStoredItems(),
  toast: null,
  flash: null,
  notify: (input, options = {}) => {
    const notification: AppNotification = {
      ...input,
      id: createId(),
      createdAt: Date.now(),
      read: false
    };
    const items = [notification, ...get().items].slice(0, MAX_ITEMS);
    persistItems(items);
    set({ items });
    if (options.toast) {
      window.clearTimeout(toastTimer);
      set({ toast: notification });
      toastTimer = window.setTimeout(() => set({ toast: null }), 6500);
    }
    if (options.system) showSystemNotification(notification);
    return notification;
  },
  markAllRead: () => {
    const items = get().items.map((item) => ({ ...item, read: true }));
    persistItems(items);
    set({ items });
  },
  markRead: (id) => {
    const items = get().items.map((item) => (item.id === id ? { ...item, read: true } : item));
    persistItems(items);
    set({ items });
  },
  remove: (id) => {
    const items = get().items.filter((item) => item.id !== id);
    persistItems(items);
    set({ items });
  },
  clear: () => {
    persistItems([]);
    set({ items: [] });
  },
  dismissToast: () => {
    window.clearTimeout(toastTimer);
    set({ toast: null });
  },
  showFlash: (message, kind = 'info') => {
    window.clearTimeout(flashTimer);
    set({ flash: { id: createId(), message, kind } });
    flashTimer = window.setTimeout(() => set({ flash: null }), 2600);
  },
  showComingSoon: (feature) => {
    get().showFlash(feature ? `${feature} : ${COMING_SOON_MESSAGE.charAt(0).toLowerCase()}${COMING_SOON_MESSAGE.slice(1)}` : COMING_SOON_MESSAGE, 'info');
  },
  dismissFlash: () => {
    window.clearTimeout(flashTimer);
    set({ flash: null });
  }
}));

/** Raccourcis utilisables hors des composants React. */
export const notifyUser = (input: NotifyInput, options?: NotifyOptions) => useNotificationCenter.getState().notify(input, options);
export const showComingSoon = (feature?: string) => useNotificationCenter.getState().showComingSoon(feature);
export const showFlash = (message: string, kind?: AppNotificationKind) => useNotificationCenter.getState().showFlash(message, kind);

export const requestSystemNotifications = async () => {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported' as const;
  if (window.Notification.permission !== 'default') return window.Notification.permission;
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
};
