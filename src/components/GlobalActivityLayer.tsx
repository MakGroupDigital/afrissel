import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, CircleAlert, Info, PartyPopper, RotateCcw, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { PublishJob, stageLabels, usePublishQueue } from '../store/usePublishQueue';
import { useNotificationCenter } from '../store/useNotificationCenter';

const HIDDEN_DOCK_PATHS = ['/', '/onboarding', '/login', '/join', '/identity-setup'];

const formatDuration = (milliseconds: number) => {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

const estimateRemaining = (job: PublishJob, now: number) => {
  if (job.stage !== 'uploading' || job.progress < 0.12) return '';
  const elapsed = now - job.startedAt;
  const remaining = (elapsed / job.progress) * (1 - job.progress);
  if (!Number.isFinite(remaining) || remaining <= 0) return '';
  if (remaining < 60_000) return 'moins d’1 min restante';
  return `≈ ${Math.ceil(remaining / 60_000)} min restante${remaining >= 120_000 ? 's' : ''}`;
};

function PublishJobCard({ job, now }: { key?: string; job: PublishJob; now: number }) {
  const navigate = useNavigate();
  const { removeJob, retryJob } = usePublishQueue();
  const percent = Math.round(job.progress * 100);
  const isDone = job.stage === 'done';
  const isError = job.stage === 'error';
  const elapsed = formatDuration((job.finishedAt || now) - job.startedAt);
  const remaining = estimateRemaining(job, now);

  return (
    <article
      className={cn(
        'pointer-events-auto overflow-hidden rounded-2xl border shadow-[0_14px_34px_rgba(0,0,0,0.38)] backdrop-blur-xl',
        'af-light-on-dark', isError ? 'border-red-400/30 bg-[#1A0909]/95' : isDone ? 'border-[#15EA3E]/40 bg-[#06150A]/95' : 'border-white/12 bg-[#0B120C]/95'
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2.5 p-2.5">
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white/10">
          {job.previewUrl ? (
            <img loading="lazy" decoding="async" src={job.previewUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-[9px] font-black uppercase text-[#15EA3E]">{job.kindLabel.slice(0, 3)}</span>
          )}
          {!isDone && !isError && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[10px] font-black text-white">{percent}%</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-black text-white">{job.title}</p>
          <p className={cn('mt-0.5 truncate text-[9.5px] font-bold', isError ? 'text-red-200' : isDone ? 'text-[#15EA3E]' : 'text-white/62')}>
            {isDone
              ? `Publié dans ${job.destination} · ${elapsed}`
              : isError
                ? job.error || stageLabels.error
                : `${stageLabels[job.stage]}${job.stage === 'uploading' ? ` · ${percent} %` : '…'} · ${elapsed}${remaining ? ` · ${remaining}` : ''}`}
          </p>
        </div>
        {isError && (
          <button
            type="button"
            onClick={() => retryJob(job.id)}
            className="flex h-8 shrink-0 items-center gap-1 rounded-xl bg-white px-2.5 text-[9px] font-black uppercase tracking-wide text-black"
          >
            <RotateCcw size={12} />
            Réessayer
          </button>
        )}
        {isDone && job.resultRoute && (
          <button
            type="button"
            onClick={() => {
              removeJob(job.id);
              navigate(job.resultRoute || '/feed');
            }}
            className="h-8 shrink-0 rounded-xl bg-[#15EA3E] px-3 text-[9px] font-black uppercase tracking-wide text-black"
          >
            Voir
          </button>
        )}
        {(isDone || isError) && (
          <button
            type="button"
            onClick={() => removeJob(job.id)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white/55"
            aria-label="Fermer"
          >
            <X size={14} />
          </button>
        )}
      </div>
      {!isError && (
        <div className="h-1 w-full bg-white/10">
          <div
            className={cn('h-full transition-[width] duration-500 ease-out', isDone ? 'bg-[#15EA3E]' : 'bg-[linear-gradient(90deg,#15EA3E,#B7FF4A)]')}
            style={{ width: `${Math.max(4, percent)}%` }}
          />
        </div>
      )}
    </article>
  );
}

export default function GlobalActivityLayer() {
  const location = useLocation();
  const navigate = useNavigate();
  const jobs = usePublishQueue((state) => state.jobs);
  const { toast, flash, dismissToast, dismissFlash } = useNotificationCenter();
  const [now, setNow] = useState(Date.now());
  const hasActiveJob = jobs.some((job) => job.stage !== 'done' && job.stage !== 'error');
  const showDock = jobs.length > 0 && !HIDDEN_DOCK_PATHS.includes(location.pathname) && location.pathname !== '/create';

  useEffect(() => {
    if (!hasActiveJob) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveJob]);

  useEffect(() => {
    if (!hasActiveJob) return;
    // Évite de quitter l'app pendant un envoi sans avertissement.
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasActiveJob]);

  return (
    <>
      {showDock && (
        <div className="pointer-events-none absolute inset-x-3 top-[max(0.6rem,env(safe-area-inset-top))] z-[85] flex flex-col gap-2">
          {jobs.slice(0, 2).map((job) => (
            <PublishJobCard key={job.id} job={job} now={now} />
          ))}
        </div>
      )}

      {toast && (
        <div className="pointer-events-none absolute inset-x-4 bottom-[6.2rem] z-[90] flex justify-center">
          <section className="afrizia-congrats af-light-on-dark pointer-events-auto w-full max-w-sm overflow-hidden rounded-[1.4rem] border border-[#15EA3E]/35 bg-[#06150A]/96 p-3.5 text-white shadow-[0_22px_48px_rgba(0,0,0,0.5),0_0_30px_rgba(21,234,62,0.18)] backdrop-blur-xl">
            <div className="flex items-start gap-3">
              <span className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
                toast.kind === 'error' ? 'bg-red-500 text-white' : 'bg-[#15EA3E] text-black'
              )}>
                {toast.kind === 'success' ? <PartyPopper size={21} /> : toast.kind === 'error' ? <CircleAlert size={21} /> : <CheckCircle2 size={21} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#15EA3E]">{toast.kind === 'success' ? 'Félicitations !' : 'AfriZia'}</p>
                <p className="mt-0.5 text-sm font-black leading-tight">{toast.title}</p>
                <p className="mt-1 text-[11px] font-semibold leading-snug text-white/65">{toast.body}</p>
              </div>
              <button type="button" onClick={dismissToast} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white/50" aria-label="Fermer">
                <X size={15} />
              </button>
            </div>
            {toast.route && (
              <button
                type="button"
                onClick={() => {
                  dismissToast();
                  navigate(toast.route || '/');
                }}
                className="mt-3 h-10 w-full rounded-xl bg-[#15EA3E] text-[11px] font-black uppercase tracking-[0.12em] text-black"
              >
                C’est prêt, voir
              </button>
            )}
          </section>
        </div>
      )}

      {flash && (
        <div className="pointer-events-none absolute inset-x-6 bottom-[5.6rem] z-[95] flex justify-center">
          <button
            type="button"
            onClick={dismissFlash}
            className={cn(
              'pointer-events-auto flex max-w-full items-center gap-2 rounded-full border px-4 py-2.5 text-left text-[11px] font-bold shadow-[0_12px_30px_rgba(0,0,0,0.4)] backdrop-blur-xl',
              'af-light-on-dark', flash.kind === 'error' ? 'border-red-400/30 bg-[#1A0909]/95 text-red-100' : flash.kind === 'success' ? 'border-[#15EA3E]/35 bg-[#06150A]/95 text-white' : 'border-white/12 bg-[#101510]/95 text-white'
            )}
          >
            {flash.kind === 'success' ? <CheckCircle2 size={15} className="shrink-0 text-[#15EA3E]" /> : <Info size={15} className="shrink-0 text-[#15EA3E]" />}
            <span className="min-w-0">{flash.message}</span>
          </button>
        </div>
      )}
    </>
  );
}
