import { MangaChapter, MangaPage } from '../types/manga';
import { safeGetItem, safeSetItem } from '../utils/safeStorage';
import heroEditorialImg from '../assets/images/bl_hero_editorial_1797372726516.jpg';
import mangaPage01Img from '../assets/images/bl_manga_page_01_1797372725800.jpg';
import mangaPage02Img from '../assets/images/bl_manga_page_02_1797372727737.jpg';
import mangaPage03Img from '../assets/images/bl_manga_page_03_1797372728572.jpg';
import mangaPage04Img from '../assets/images/bl_manga_page_04_1797372728394.jpg';

const DB_NAME = 'hanabira_manga_library';
const DB_VERSION = 1;
const STORE_NAME = 'chapters';
const SEEDED_KEY = 'hanabira_sample_seeded_v1';
const IDB_TIMEOUT_MS = 4000;

export const HERO_ARTWORK_SRC = heroEditorialImg;

const SAMPLE_PAGE_URLS: Record<string, string> = {
  sample_p1: mangaPage01Img,
  sample_p2: mangaPage02Img,
  sample_p3: mangaPage03Img,
  sample_p4: mangaPage04Img,
};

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
        reject(new Error('Tiempo de espera agotado al abrir IndexedDB.'));
      }
    }, IDB_TIMEOUT_MS);

    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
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
            request.error ?? new Error('No se pudo abrir la biblioteca local.')
          );
        }
      };

      request.onblocked = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error('La base de datos local está bloqueada.'));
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

function stripTransientUrls(chapter: MangaChapter): MangaChapter {
  const safePages = Array.isArray(chapter.pages) ? chapter.pages : [];
  return {
    ...chapter,
    pages: safePages.map((page, idx) => ({
      ...page,
      order: idx,
      rotation: normalizeRotation(page.rotation),
      // Keep static asset URLs; remove temporary blob: URLs before writing to IndexedDB
      src: page.isStaticAsset ? page.src : undefined,
    })),
  };
}

export function hydrateChapterUrls(raw: MangaChapter): MangaChapter {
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
      if (page.blob instanceof Blob) {
        return {
          ...page,
          order: idx,
          rotation,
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
        // Ignore invalid object URLs
      }
    }
  }
}

export async function loadAllChapters(): Promise<MangaChapter[]> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const rawChapters = await new Promise<MangaChapter[]>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as MangaChapter[]) ?? []);
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
    });

    if (rawChapters.length === 0 && !safeGetItem(SEEDED_KEY)) {
      const sample = createSampleChapter();
      await saveChapterToDb(sample);
      safeSetItem(SEEDED_KEY, '1');
      return [sample];
    }

    return rawChapters
      .filter((ch): ch is MangaChapter => Boolean(ch && typeof ch === 'object'))
      .map(hydrateChapterUrls)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    // Graceful fallback if IndexedDB is blocked or unavailable
    return [createSampleChapter()];
  } finally {
    if (db) {
      db.close();
    }
  }
}

export async function saveChapterToDb(chapter: MangaChapter): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const cleanChapter = stripTransientUrls(chapter);
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(cleanChapter);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada'));
    });
  } catch {
    // Keep working in-memory if persistence is unavailable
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
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(chapterId);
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
