import Dexie, { Table } from 'dexie';

/**
 * Brouillons de publication (AfriStudio).
 * Base IndexedDB séparée pour ne jamais toucher au cache hors ligne existant.
 * Les fichiers (photos, vidéos) sont conservés tels quels sur l'appareil.
 */

export type PublishDraftIntent = 'media' | 'text' | 'product' | 'offer';

export type PublishDraft = {
  id: string;
  ownerId: string;
  intent: PublishDraftIntent;
  module?: string;
  title: string;
  description: string;
  files: File[];
  coverIndex: number;
  linkedProductId?: string;
  textStyle?: string;
  createdAt: number;
  updatedAt: number;
};

class PublishDraftsDb extends Dexie {
  drafts!: Table<PublishDraft, string>;

  constructor() {
    super('afrizia-publish-drafts');
    this.version(1).stores({
      drafts: 'id, ownerId, updatedAt'
    });
  }
}

let database: PublishDraftsDb | null = null;
const getDatabase = () => {
  if (!database) database = new PublishDraftsDb();
  return database;
};

const MAX_DRAFTS = 20;

export const savePublishDraft = async (draft: Omit<PublishDraft, 'id' | 'createdAt' | 'updatedAt'> & { id?: string; createdAt?: number }) => {
  const now = Date.now();
  const record: PublishDraft = {
    ...draft,
    id: draft.id || `draft-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: draft.createdAt || now,
    updatedAt: now
  };
  const db = getDatabase();
  await db.drafts.put(record);

  const owned = await db.drafts.where('ownerId').equals(draft.ownerId).sortBy('updatedAt');
  const overflow = owned.length - MAX_DRAFTS;
  if (overflow > 0) {
    await db.drafts.bulkDelete(owned.slice(0, overflow).map((item) => item.id));
  }
  return record;
};

export const listPublishDrafts = async (ownerId: string) => {
  const items = await getDatabase().drafts.where('ownerId').equals(ownerId).sortBy('updatedAt');
  return items.reverse();
};

export const deletePublishDraft = async (id: string) => {
  await getDatabase().drafts.delete(id);
};
