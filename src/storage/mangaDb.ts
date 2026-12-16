import { MangaChapter, MangaPage, StorageSummary } from '../types/manga';
import { safeGetItem, safeSetItem } from '../utils/safeStorage';
import heroEditorialImg from '../assets/images/bl_hero_editorial_1797372726516.jpg';
import mangaPage01Img from '../assets/images/bl_manga_page_01_1797372725800.jpg';
import mangaPage02Img from '../assets/images/bl_manga_page_02_1797372727737.jpg';
import mangaPage03Img from '../assets/images/bl_manga_page_03_1797372728572.jpg';
import mangaPage04Img from '../assets/images/bl_manga_page_04_1797372728394.jpg';

const DB_NAME = 'hanabira_manga_library';
const DB_VERSION = 2;
const CHAPTERS_STORE = 'chapters';
const MEDIA_STORE = 'pageMedia';
const SEEDED_KEY = 'hanabira_sample_seeded_v1';
const IDB_TIMEOUT_MS = 6000;

export const HERO_ARTWORK_SRC = heroEditorialImg;

const SAMPLE_PAGE_URLS: Record<string, string> = {
  sample_p1: mangaPage01Img,
  sample_p2: mangaPage02Img,
  sample_p3: mangaPage03Img,
  sample_p4: mangaPage04Img,
};

interface StoredPageMedia {
  id: string;
  chapterId: string;
  buffer: ArrayBuffer;
  mimeType: string;
  sizeBytes: number;
}

interface BackupPageEntry {
  id: string;
  name: string;
  order: number;
  rotation: 0 | 90 | 180 | 270;
  isFavorite?: boolean;
  isStaticAsset?: boolean;
  mimeType?: string;
  sizeBytes?: number;
  dataUrl?: string;
}

interface BackupChapterEntry {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  readingDirection: 'rtl' | 'ltr';
  readingMode: 'single' | 'double' | 'vertical';
  coverPageId: string | null;
  lastReadPageIndex: number;
  createdAt: number;
  updatedAt: number;
  isSample?: boolean;
  pages: BackupPageEntry[];
}

interface HanabiraBackupFile {
  format: 'hanabira-backup';
  version: 1;
  exportedAt: number;
  chapters: BackupChapterEntry[];
}

export function createSampleChapter(): MangaChapter {
  const now = Date.now();
  const pages: MangaPage[] = [
    {
      id: 'sample_p1',
      name: '01_lluvia_en_sunset_books.jpg',
      order: 0,
      rotation: 0,
      isFavorite: false,
      src: mangaPage01Img,
      isStaticAsset: true,
    },
    {
      id: 'sample_p2',
      name: '02_cafe_en_la_azotea.jpg',
      order: 1,
      rotation: 0,
      isFavorite: true,
      src: mangaPage02Img,
      isStaticAsset: true,
    },
    {
      id: 'sample_p3',
      name: '03_ultimo_tren_de_abril.jpg',
      order: 2,
      rotation: 0,
      isFavorite: false,
      src: mangaPage03Img,
      isStaticAsset: true,
    },
    {
      id: 'sample_p4',
      name: '04_puente_de_cerezos.jpg',
      order: 3,
      rotation: 0,
      isFavorite: true,
      src: mangaPage04Img,
      isStaticAsset: true,
    },
  ];

  return {
    id: 'sample_bajo_los_cerezos',
    title: 'Bajo los Cerezos de Abril',
    subtitle: 'Capítulo 01 · Edición de muestra',
    author: 'Antología Hanabira',
    readingDirection: 'rtl',
    readingMode: 'single',
    coverPageId: 'sample_p1',
    customCoverSrc: HERO_ARTWORK_SRC,
    lastReadPageIndex: 0,
    createdAt: now,
    updatedAt: now,
    isSample: true,
    pages,
  };
}

export async function requestPersistentMemory(): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      const already =
        typeof navigator.storage.persisted === 'function'
          ? await navigator.storage.persisted()
          : false;
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore if browser does not expose StorageManager
  }
  return false;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no está disponible en este navegador.'));
      return;
    }

    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Tiempo de espera agotado al abrir la memoria local.'));
      }
    }, IDB_TIMEOUT_MS);

    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(CHAPTERS_STORE)) {
          db.createObjectStore(CHAPTERS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(MEDIA_STORE)) {
          const mediaStore = db.createObjectStore(MEDIA_STORE, {
            keyPath: 'id',
          });
          mediaStore.createIndex('chapterId', 'chapterId', { unique: false });
        }
      };

      request.onsuccess = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(request.result);
        } else {
          request.result.close();
        }
      };

      request.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(
            request.error ?? new Error('No se pudo abrir la memoria local.')
          );
        }
      };

      request.onblocked = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(
            new Error(
              'La memoria local está siendo usada por otra pestaña. Cierra otras pestañas de Hanabira y recarga.'
            )
          );
        }
      };
    } catch (err) {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        reject(err);
      }
    }
  });
}

function normalizeRotation(rot: unknown): 0 | 90 | 180 | 270 {
  if (rot === 90 || rot === 180 || rot === 270) return rot;
  return 0;
}

function inferMimeType(name: string, fallback?: string): string {
  if (fallback && fallback.startsWith('image/')) return fallback;
  const lower = (name || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

function stripChapterForMetadataStore(chapter: MangaChapter): MangaChapter {
  const safePages = Array.isArray(chapter.pages) ? chapter.pages : [];
  return {
    ...chapter,
    pages: safePages.map((page, idx) => ({
      id: page.id,
      name: page.name,
      order: idx,
      rotation: normalizeRotation(page.rotation),
      isFavorite: Boolean(page.isFavorite),
      mimeType: page.mimeType,
      sizeBytes: page.sizeBytes,
      isStaticAsset: Boolean(page.isStaticAsset),
      src: page.isStaticAsset ? page.src : undefined,
      // Binary lives in pageMedia store so metadata updates stay fast and lightweight
      blob: undefined,
    })),
  };
}

function hydrateChapter(
  raw: MangaChapter,
  mediaMap: Map<string, StoredPageMedia>
): MangaChapter {
  const now = Date.now();
  const safePages = Array.isArray(raw.pages) ? raw.pages : [];

  const hydratedPages: MangaPage[] = [...safePages]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((page, idx) => {
      const rotation = normalizeRotation(page.rotation);
      if (page.isStaticAsset) {
        return {
          ...page,
          order: idx,
          rotation,
          src: SAMPLE_PAGE_URLS[page.id] ?? page.src,
        };
      }

      const storedMedia = mediaMap.get(page.id);
      if (storedMedia && storedMedia.buffer) {
        const mimeType = inferMimeType(page.name, storedMedia.mimeType);
        const blob = new Blob([storedMedia.buffer], { type: mimeType });
        return {
          ...page,
          order: idx,
          rotation,
          mimeType,
          sizeBytes: storedMedia.sizeBytes || storedMedia.buffer.byteLength,
          src: URL.createObjectURL(blob),
        };
      }

      // Backward compatibility for any v1 record that still had inline Blob
      if (page.blob instanceof Blob) {
        return {
          ...page,
          order: idx,
          rotation,
          mimeType: inferMimeType(page.name, page.blob.type),
          sizeBytes: page.sizeBytes ?? page.blob.size,
          src: URL.createObjectURL(page.blob),
        };
      }

      return {
        ...page,
        order: idx,
        rotation,
      };
    });

  const customCoverSrc =
    raw.id === 'sample_bajo_los_cerezos' && raw.customCoverSrc
      ? HERO_ARTWORK_SRC
      : raw.customCoverSrc;

  const lastReadPageIndex = Number.isFinite(raw.lastReadPageIndex)
    ? Math.max(
        0,
        Math.min(raw.lastReadPageIndex, Math.max(hydratedPages.length - 1, 0))
      )
    : 0;

  return {
    id: String(raw.id || `chapter_${now}`),
    title: String(raw.title || 'Sin título'),
    subtitle: String(raw.subtitle || 'Capítulo 01'),
    author: String(raw.author || 'Colección personal'),
    readingDirection: raw.readingDirection === 'ltr' ? 'ltr' : 'rtl',
    readingMode:
      raw.readingMode === 'double' || raw.readingMode === 'vertical'
        ? raw.readingMode
        : 'single',
    coverPageId: raw.coverPageId ?? hydratedPages[0]?.id ?? null,
    customCoverSrc,
    lastReadPageIndex,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : now,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
    isSample: Boolean(raw.isSample),
    pages: hydratedPages,
  };
}

export function revokeChapterUrls(chapter: MangaChapter): void {
  if (!chapter || !Array.isArray(chapter.pages)) return;
  for (const page of chapter.pages) {
    if (!page.isStaticAsset && page.src && page.src.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(page.src);
      } catch {
        // Ignore
      }
    }
  }
}

export async function loadAllChapters(): Promise<MangaChapter[]> {
  void requestPersistentMemory();

  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const { rawChapters, allMedia } = await new Promise<{
      rawChapters: MangaChapter[];
      allMedia: StoredPageMedia[];
    }>((resolve, reject) => {
      const tx = db!.transaction([CHAPTERS_STORE, MEDIA_STORE], 'readonly');
      const chReq = tx.objectStore(CHAPTERS_STORE).getAll();
      const mediaReq = tx.objectStore(MEDIA_STORE).getAll();
      let chaptersRes: MangaChapter[] = [];
      let mediaRes: StoredPageMedia[] = [];

      chReq.onsuccess = () => {
        chaptersRes = (chReq.result as MangaChapter[]) ?? [];
      };
      mediaReq.onsuccess = () => {
        mediaRes = (mediaReq.result as StoredPageMedia[]) ?? [];
      };
      tx.oncomplete = () =>
        resolve({ rawChapters: chaptersRes, allMedia: mediaRes });
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Lectura cancelada'));
    });

    if (rawChapters.length === 0 && !safeGetItem(SEEDED_KEY)) {
      const sample = createSampleChapter();
      await saveChapterMetadataToDb(sample);
      safeSetItem(SEEDED_KEY, '1');
      return [sample];
    }

    const mediaMap = new Map<string, StoredPageMedia>();
    for (const item of allMedia) {
      if (item && item.id) {
        mediaMap.set(item.id, item);
      }
    }

    // Quietly migrate any v1 inline-blob pages into the dedicated pageMedia store
    const v1MigrationRecords: StoredPageMedia[] = [];
    for (const ch of rawChapters) {
      if (!ch || !Array.isArray(ch.pages)) continue;
      for (const page of ch.pages) {
        if (
          !page.isStaticAsset &&
          !mediaMap.has(page.id) &&
          page.blob instanceof Blob
        ) {
          try {
            const buffer = await page.blob.arrayBuffer();
            const record: StoredPageMedia = {
              id: page.id,
              chapterId: ch.id,
              buffer,
              mimeType: inferMimeType(page.name, page.blob.type),
              sizeBytes: buffer.byteLength,
            };
            v1MigrationRecords.push(record);
            mediaMap.set(page.id, record);
          } catch {
            // Skip unreadable legacy blob
          }
        }
      }
    }

    if (v1MigrationRecords.length > 0) {
      try {
        await storeMediaRecords(db, v1MigrationRecords);
      } catch {
        // Non-fatal migration attempt
      }
    }

    return rawChapters
      .filter((ch): ch is MangaChapter => Boolean(ch && typeof ch === 'object'))
      .map((ch) => hydrateChapter(ch, mediaMap))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [createSampleChapter()];
  } finally {
    if (db) {
      db.close();
    }
  }
}

async function storeMediaRecords(
  db: IDBDatabase,
  records: StoredPageMedia[]
): Promise<void> {
  if (records.length === 0) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    const store = tx.objectStore(MEDIA_STORE);
    for (const rec of records) {
      store.put(rec);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () =>
      reject(tx.error ?? new Error('No se pudieron guardar las imágenes.'));
  });
}

/**
 * Persists uploaded page files as raw ArrayBuffer binaries in IndexedDB (cross-browser safe)
 * alongside chapter metadata, throwing an informative error if storage fails (e.g. quota exceeded).
 */
export async function saveUploadedPagesToDb(
  chapter: MangaChapter,
  uploadedItems: { page: MangaPage; file: Blob }[]
): Promise<void> {
  await requestPersistentMemory();

  // Convert every uploaded File/Blob to ArrayBuffer BEFORE opening the IDB transaction
  // (IndexedDB transactions auto-commit if you await non-IDB promises inside them!)
  const mediaRecords: StoredPageMedia[] = [];
  for (const item of uploadedItems) {
    const buffer = await item.file.arrayBuffer();
    const mimeType = inferMimeType(item.page.name, item.file.type);
    mediaRecords.push({
      id: item.page.id,
      chapterId: chapter.id,
      buffer,
      mimeType,
      sizeBytes: buffer.byteLength,
    });
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const cleanMeta = stripChapterForMetadataStore(chapter);

    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction([CHAPTERS_STORE, MEDIA_STORE], 'readwrite');
      const mediaStore = tx.objectStore(MEDIA_STORE);
      const chapterStore = tx.objectStore(CHAPTERS_STORE);

      for (const rec of mediaRecords) {
        mediaStore.put(rec);
      }
      chapterStore.put(cleanMeta);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () =>
        reject(
          tx.error ??
            new Error(
              'No hubo espacio suficiente en la memoria local para guardar los archivos.'
            )
        );
    });
  } finally {
    if (db) {
      db.close();
    }
  }
}

/**
 * Fast metadata-only update (page order, title, reading progress, rotation, favorites).
 * Also cleans up orphaned binary entries if pages were removed from this chapter.
 */
export async function saveChapterMetadataToDb(
  chapter: MangaChapter,
  removedPageIds: string[] = []
): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const cleanMeta = stripChapterForMetadataStore(chapter);
    const stores =
      removedPageIds.length > 0
        ? [CHAPTERS_STORE, MEDIA_STORE]
        : [CHAPTERS_STORE];

    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(stores, 'readwrite');
      tx.objectStore(CHAPTERS_STORE).put(cleanMeta);

      if (removedPageIds.length > 0) {
        const mediaStore = tx.objectStore(MEDIA_STORE);
        for (const pageId of removedPageIds) {
          mediaStore.delete(pageId);
        }
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada'));
    });
  } catch {
    // Non-fatal for lightweight metadata updates
  } finally {
    if (db) {
      db.close();
    }
  }
}

export async function deleteChapterFromDb(chapterId: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction([CHAPTERS_STORE, MEDIA_STORE], 'readwrite');
      tx.objectStore(CHAPTERS_STORE).delete(chapterId);

      const mediaStore = tx.objectStore(MEDIA_STORE);
      const index = mediaStore.index('chapterId');
      const cursorReq = index.openKeyCursor(IDBKeyRange.only(chapterId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          mediaStore.delete(cursor.primaryKey);
          cursor.continue();
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada'));
    });
  } catch {
    // Ignore if unavailable
  } finally {
    if (db) {
      db.close();
    }
  }
}

/**
 * Reads all stored binary image blobs for a local chapter from IndexedDB
 * so an existing local chapter can be published directly to Firebase cloud storage.
 */
export async function getChapterPageBlobs(
  chapterId: string
): Promise<Map<string, Blob>> {
  const result = new Map<string, Blob>();
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const records = await new Promise<StoredPageMedia[]>((resolve, reject) => {
      const tx = db!.transaction(MEDIA_STORE, 'readonly');
      const index = tx.objectStore(MEDIA_STORE).index('chapterId');
      const req = index.getAll(IDBKeyRange.only(chapterId));
      req.onsuccess = () => resolve((req.result as StoredPageMedia[]) ?? []);
      req.onerror = () => reject(req.error);
    });

    for (const rec of records) {
      if (rec && rec.id && rec.buffer) {
        result.set(
          rec.id,
          new Blob([rec.buffer], { type: rec.mimeType || 'image/jpeg' })
        );
      }
    }
  } catch {
    // Return any collected blobs
  } finally {
    if (db) {
      db.close();
    }
  }
  return result;
}

export async function getStorageSummary(
  chapters: MangaChapter[]
): Promise<StorageSummary> {
  let totalBytes = 0;
  let uploadedPageCount = 0;

  for (const ch of chapters) {
    for (const p of ch.pages) {
      if (!p.isStaticAsset) {
        uploadedPageCount += 1;
        totalBytes += p.sizeBytes ?? 0;
      }
    }
  }

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  let isPersistent = false;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage) {
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        quotaBytes = typeof est.quota === 'number' ? est.quota : null;
        usageBytes = typeof est.usage === 'number' ? est.usage : null;
      }
      if (typeof navigator.storage.persisted === 'function') {
        isPersistent = await navigator.storage.persisted();
      }
    }
  } catch {
    // Ignore unsupported StorageManager APIs
  }

  return {
    totalBytes,
    chapterCount: chapters.length,
    uploadedPageCount,
    quotaBytes,
    usageBytes,
    isPersistent,
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function dataUrlToBlob(dataUrl: string, fallbackMime: string): Blob {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const base64 = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Exports the entire local library (chapters + uploaded image binaries) as a portable JSON backup file.
 */
export async function exportLibraryBackup(
  chapters: MangaChapter[]
): Promise<Blob> {
  let db: IDBDatabase | null = null;
  const mediaMap = new Map<string, StoredPageMedia>();

  try {
    db = await openDatabase();
    const allMedia = await new Promise<StoredPageMedia[]>((resolve, reject) => {
      const tx = db!.transaction(MEDIA_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredPageMedia[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    for (const m of allMedia) {
      mediaMap.set(m.id, m);
    }
  } finally {
    if (db) db.close();
  }

  const backupChapters: BackupChapterEntry[] = chapters.map((ch) => ({
    id: ch.id,
    title: ch.title,
    subtitle: ch.subtitle,
    author: ch.author,
    readingDirection: ch.readingDirection,
    readingMode: ch.readingMode,
    coverPageId: ch.coverPageId,
    lastReadPageIndex: ch.lastReadPageIndex,
    createdAt: ch.createdAt,
    updatedAt: ch.updatedAt,
    isSample: ch.isSample,
    pages: ch.pages.map((p, idx) => {
      if (p.isStaticAsset) {
        return {
          id: p.id,
          name: p.name,
          order: idx,
          rotation: p.rotation,
          isFavorite: p.isFavorite,
          isStaticAsset: true,
        };
      }
      const media = mediaMap.get(p.id);
      let dataUrl: string | undefined;
      if (media && media.buffer) {
        const mime = inferMimeType(p.name, media.mimeType);
        dataUrl = `data:${mime};base64,${arrayBufferToBase64(media.buffer)}`;
      }
      return {
        id: p.id,
        name: p.name,
        order: idx,
        rotation: p.rotation,
        isFavorite: p.isFavorite,
        isStaticAsset: false,
        mimeType: p.mimeType,
        sizeBytes: p.sizeBytes,
        dataUrl,
      };
    }),
  }));

  const payload: HanabiraBackupFile = {
    format: 'hanabira-backup',
    version: 1,
    exportedAt: Date.now(),
    chapters: backupChapters,
  };

  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

/**
 * Imports a previously exported .hanabira.json backup file into IndexedDB and returns the hydrated chapters.
 */
export async function importLibraryBackup(file: File): Promise<MangaChapter[]> {
  const text = await file.text();
  let parsed: HanabiraBackupFile;
  try {
    parsed = JSON.parse(text) as HanabiraBackupFile;
  } catch {
    throw new Error('El archivo seleccionado no es un respaldo válido de Hanabira.');
  }

  if (
    !parsed ||
    parsed.format !== 'hanabira-backup' ||
    !Array.isArray(parsed.chapters)
  ) {
    throw new Error('Formato de respaldo no reconocido.');
  }

  const importedChapters: MangaChapter[] = [];

  for (const ch of parsed.chapters) {
    const uploadedItems: { page: MangaPage; file: Blob }[] = [];
    const hydratedPages: MangaPage[] = [];

    for (let idx = 0; idx < (ch.pages || []).length; idx++) {
      const p = ch.pages[idx];
      if (p.isStaticAsset) {
        hydratedPages.push({
          id: p.id,
          name: p.name,
          order: idx,
          rotation: normalizeRotation(p.rotation),
          isFavorite: Boolean(p.isFavorite),
          isStaticAsset: true,
          src: SAMPLE_PAGE_URLS[p.id],
        });
      } else if (p.dataUrl) {
        const blob = dataUrlToBlob(
          p.dataUrl,
          inferMimeType(p.name, p.mimeType)
        );
        const page: MangaPage = {
          id: p.id,
          name: p.name,
          order: idx,
          rotation: normalizeRotation(p.rotation),
          isFavorite: Boolean(p.isFavorite),
          isStaticAsset: false,
          mimeType: blob.type,
          sizeBytes: blob.size,
          src: URL.createObjectURL(blob),
        };
        hydratedPages.push(page);
        uploadedItems.push({ page, file: blob });
      }
    }

    const chapterObj: MangaChapter = {
      id: ch.id,
      title: ch.title || 'Sin título',
      subtitle: ch.subtitle || 'Capítulo 01',
      author: ch.author || 'Colección personal',
      readingDirection: ch.readingDirection === 'ltr' ? 'ltr' : 'rtl',
      readingMode:
        ch.readingMode === 'double' || ch.readingMode === 'vertical'
          ? ch.readingMode
          : 'single',
      coverPageId: ch.coverPageId ?? hydratedPages[0]?.id ?? null,
      customCoverSrc:
        ch.id === 'sample_bajo_los_cerezos' ? HERO_ARTWORK_SRC : undefined,
      lastReadPageIndex: Math.max(
        0,
        Math.min(ch.lastReadPageIndex ?? 0, Math.max(hydratedPages.length - 1, 0))
      ),
      createdAt: ch.createdAt || Date.now(),
      updatedAt: ch.updatedAt || Date.now(),
      isSample: Boolean(ch.isSample),
      pages: hydratedPages,
    };

    if (uploadedItems.length > 0) {
      await saveUploadedPagesToDb(chapterObj, uploadedItems);
    } else {
      await saveChapterMetadataToDb(chapterObj);
    }
    importedChapters.push(chapterObj);
  }

  return importedChapters;
}

export function formatBytesEs(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
