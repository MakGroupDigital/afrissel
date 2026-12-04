import { create } from 'zustand';
import { toFrenchPublishError } from '../lib/publishErrors';
import { notifyUser } from './useNotificationCenter';

/**
 * File de publication en arrière-plan.
 * Dès que l'utilisateur appuie sur « Publier », l'app le ramène où il était
 * et la progression (étape, %, temps) reste visible dans un petit aperçu.
 */

export type PublishStage = 'preparing' | 'uploading' | 'review' | 'done' | 'error';

export type PublishJob = {
  id: string;
  title: string;
  kindLabel: string;
  destination: string;
  stage: PublishStage;
  /** Progression globale de 0 à 1. */
  progress: number;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number;
  error?: string;
  resultRoute?: string;
  previewUrl?: string;
};

export type PublishReporter = {
  stage: (stage: Exclude<PublishStage, 'done' | 'error'>) => void;
  /** Progression de l'envoi des fichiers, de 0 à 1. */
  uploadProgress: (fraction: number) => void;
};

type RunPublishJobInput = {
  title: string;
  kindLabel: string;
  destination: string;
  resultRoute?: string;
  previewUrl?: string;
  successTitle: string;
  successBody: string;
  module?: string;
  task: (reporter: PublishReporter) => Promise<unknown>;
};

type PublishQueueState = {
  jobs: PublishJob[];
  retryHandlers: Record<string, () => void>;
  patchJob: (id: string, patch: Partial<PublishJob>) => void;
  removeJob: (id: string) => void;
  retryJob: (id: string) => void;
};

export const stageLabels: Record<PublishStage, string> = {
  preparing: 'Préparation du média',
  uploading: 'Téléchargement en cours',
  review: 'En cours d’examen',
  done: 'Publié',
  error: 'Échec de la publication'
};

const createId = () => `pub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

// L'envoi des fichiers représente l'essentiel du temps : 8 % préparation, 84 % envoi, 8 % examen.
const toOverallProgress = (stage: PublishStage, uploadFraction = 0) => {
  if (stage === 'preparing') return 0.04;
  if (stage === 'uploading') return 0.08 + Math.max(0, Math.min(1, uploadFraction)) * 0.84;
  if (stage === 'review') return 0.94;
  if (stage === 'done') return 1;
  return 0;
};

export const usePublishQueue = create<PublishQueueState>((set, get) => ({
  jobs: [],
  retryHandlers: {},
  patchJob: (id, patch) => set({
    jobs: get().jobs.map((job) => (job.id === id ? { ...job, ...patch, updatedAt: Date.now() } : job))
  }),
  removeJob: (id) => {
    const job = get().jobs.find((item) => item.id === id);
    if (job?.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(job.previewUrl);
    const { [id]: _removed, ...retryHandlers } = get().retryHandlers;
    set({ jobs: get().jobs.filter((item) => item.id !== id), retryHandlers });
  },
  retryJob: (id) => {
    get().retryHandlers[id]?.();
  }
}));

export const runPublishJob = (input: RunPublishJobInput) => {
  const id = createId();
  const now = Date.now();
  const { patchJob } = usePublishQueue.getState();

  usePublishQueue.setState((state) => ({
    jobs: [
      {
        id,
        title: input.title,
        kindLabel: input.kindLabel,
        destination: input.destination,
        stage: 'preparing',
        progress: toOverallProgress('preparing'),
        startedAt: now,
        updatedAt: now,
        resultRoute: input.resultRoute,
        previewUrl: input.previewUrl
      },
      ...state.jobs
    ]
  }));

  const execute = async () => {
    patchJob(id, { stage: 'preparing', progress: toOverallProgress('preparing'), error: undefined, startedAt: Date.now(), finishedAt: undefined });
    const reporter: PublishReporter = {
      stage: (stage) => patchJob(id, { stage, progress: Math.max(toOverallProgress(stage), stage === 'uploading' ? 0.08 : 0) }),
      uploadProgress: (fraction) => patchJob(id, { stage: 'uploading', progress: toOverallProgress('uploading', fraction) })
    };

    try {
      await input.task(reporter);
      patchJob(id, { stage: 'done', progress: 1, finishedAt: Date.now() });
      notifyUser(
        {
          title: input.successTitle,
          body: input.successBody,
          kind: 'success',
          route: input.resultRoute,
          module: input.module
        },
        { toast: true, system: true }
      );
      window.setTimeout(() => usePublishQueue.getState().removeJob(id), 9000);
    } catch (error) {
      console.error('Publication AfriZia impossible:', error);
      const message = toFrenchPublishError(error);
      patchJob(id, { stage: 'error', error: message, finishedAt: Date.now() });
      notifyUser(
        {
          title: `Publication non aboutie : ${input.title}`,
          body: message,
          kind: 'error',
          module: input.module
        },
        { system: true }
      );
    }
  };

  usePublishQueue.setState((state) => ({ retryHandlers: { ...state.retryHandlers, [id]: () => void execute() } }));
  void execute();
  return id;
};
