import { ReactNode, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, BellOff, CheckCheck, CircleAlert, Info, PartyPopper, Trash2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { AppNotification, requestSystemNotifications, useNotificationCenter } from '../store/useNotificationCenter';
import { usePublishQueue, stageLabels } from '../store/usePublishQueue';

const formatWhen = (timestamp: number) => {
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return 'À l’instant';
  if (diff < 3_600_000) return `Il y a ${Math.floor(diff / 60_000)} min`;
  if (diff < 86_400_000) return `Il y a ${Math.floor(diff / 3_600_000)} h`;
  return new Date(timestamp).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const kindStyles: Record<AppNotification['kind'], { icon: ReactNode; tone: string }> = {
  success: { icon: <PartyPopper size={18} />, tone: 'bg-[#15EA3E] text-black' },
  info: { icon: <Info size={18} />, tone: 'bg-white/10 text-[#15EA3E]' },
  warning: { icon: <CircleAlert size={18} />, tone: 'bg-amber-300 text-black' },
  error: { icon: <CircleAlert size={18} />, tone: 'bg-red-500 text-white' }
};

export default function NotificationsScreen() {
  const navigate = useNavigate();
  const { items, markAllRead, markRead, remove, clear } = useNotificationCenter();
  const jobs = usePublishQueue((state) => state.jobs);
  const [permission, setPermission] = useState<string>(() => (
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported'
  ));
  const unreadCount = items.filter((item) => !item.read).length;

  useEffect(() => () => {
    // En quittant la page, tout ce qui a été affiché est considéré comme lu.
    useNotificationCenter.getState().markAllRead();
  }, []);

  return (
    <main className="notifications-screen flex h-full flex-col overflow-hidden bg-[#050705] text-white">
      <header className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
        <button type="button" onClick={() => navigate(-1)} className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05]" aria-label="Retour">
          <ArrowLeft size={18} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-black">Notifications</h1>
          <p className="text-[10px] font-semibold text-white/45">{unreadCount ? `${unreadCount} non lue${unreadCount > 1 ? 's' : ''}` : 'Tout est à jour'}</p>
        </div>
        <button type="button" onClick={markAllRead} disabled={!unreadCount} className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 text-[#15EA3E] disabled:opacity-35" aria-label="Tout marquer comme lu">
          <CheckCheck size={17} />
        </button>
        <button type="button" onClick={() => items.length && window.confirm('Effacer toutes les notifications ?') && clear()} disabled={!items.length} className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 text-white/60 disabled:opacity-35" aria-label="Tout effacer">
          <Trash2 size={16} />
        </button>
      </header>

      <section className="min-h-0 flex-1 overflow-y-auto px-4 pb-28 scrollbar-hide">
        {permission !== 'granted' && permission !== 'unsupported' && (
          <div className="mb-3 flex items-center gap-3 rounded-2xl border border-[#15EA3E]/25 bg-[#15EA3E]/[0.07] p-3">
            {permission === 'denied' ? <BellOff size={18} className="shrink-0 text-white/50" /> : <Bell size={18} className="shrink-0 text-[#15EA3E]" />}
            <p className="min-w-0 flex-1 text-[11px] font-semibold leading-snug text-white/70">
              {permission === 'denied'
                ? 'Les notifications du téléphone sont bloquées. Active-les dans les réglages du navigateur.'
                : 'Reçois une alerte sur ton téléphone quand une publication est en ligne ou qu’une commande arrive.'}
            </p>
            {permission === 'default' && (
              <button type="button" onClick={() => void requestSystemNotifications().then((value) => setPermission(String(value)))} className="shrink-0 rounded-xl bg-[#15EA3E] px-3 py-2 text-[10px] font-black uppercase tracking-wide text-black">
                Activer
              </button>
            )}
          </div>
        )}

        {jobs.length > 0 && (
          <div className="mb-3 space-y-2">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-white/40">En cours</p>
            {jobs.map((job) => (
              <div key={job.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[11px] font-black text-[#15EA3E]">{Math.round(job.progress * 100)}%</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-black">{job.title}</span>
                  <span className="mt-0.5 block truncate text-[10px] font-semibold text-white/50">{job.stage === 'error' ? job.error : stageLabels[job.stage]} · {job.destination}</span>
                </span>
              </div>
            ))}
          </div>
        )}

        {items.length ? (
          <div className="space-y-2">
            {items.map((item) => (
              <article
                key={item.id}
                className={cn('flex items-start gap-3 rounded-2xl border p-3', item.read ? 'border-white/[0.07] bg-white/[0.025]' : 'border-[#15EA3E]/25 bg-[#15EA3E]/[0.06]')}
              >
                <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', kindStyles[item.kind].tone)}>{kindStyles[item.kind].icon}</span>
                <button
                  type="button"
                  onClick={() => {
                    markRead(item.id);
                    if (item.route) navigate(item.route);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block text-xs font-black leading-snug">{item.title}</span>
                  <span className="mt-0.5 block text-[11px] font-medium leading-snug text-white/60">{item.body}</span>
                  <span className="mt-1 block text-[9.5px] font-bold text-white/35">{item.module ? `${item.module} · ` : ''}{formatWhen(item.createdAt)}</span>
                </button>
                <button type="button" onClick={() => remove(item.id)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white/35" aria-label="Supprimer la notification">
                  <Trash2 size={14} />
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-16 flex flex-col items-center text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-3xl border border-white/10 bg-white/[0.04] text-[#15EA3E]">
              <Bell size={26} />
            </span>
            <p className="mt-4 text-sm font-black">Aucune notification</p>
            <p className="mt-1 max-w-[260px] text-xs font-semibold leading-relaxed text-white/45">Tes publications, commandes, inscriptions et actions dans les modules apparaîtront ici.</p>
          </div>
        )}
      </section>
    </main>
  );
}
