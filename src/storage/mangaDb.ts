import { MangaChapter, MangaPage } from '../types/manga';
import heroEditorialImg from '../assets/images/bl_hero_editorial_1797372726516.jpg';
import mangaPage01Img from '../assets/images/bl_manga_page_01_1797372725800.jpg';
import mangaPage02Img from '../assets/images/bl_manga_page_02_1797372727737.jpg';
import mangaPage03Img from '../assets/images/bl_manga_page_03_1797372728572.jpg';
import mangaPage04Img from '../assets/images/bl_manga_page_04_1797372728394.jpg';

const DB_NAME = 'hanabira_manga_library';
const DB_VERSION = 1;
const STORE_NAME = 'chapters';
const SEEDED_KEY = 'hanabira_sample_seeded_v1';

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

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('No se pudo abrir la biblioteca local.'));
  });
}

function stripTransientUrls(chapter: MangaChapter): MangaChapter {
  return {
    ...chapter,
    pages: chapter.pages.map((page, idx) => ({
      ...page,
      order: idx,
      // Keep static asset URLs; remove temporary blob: URLs before writing to IndexedDB
      src: page.isStaticAsset ? page.src : undefined,
    })),
  };
}

export function hydrateChapterUrls(chapter: MangaChapter): MangaChapter {
  const customCoverSrc =
    chapter.id === 'sample_bajo_los_cerezos' && chapter.customCoverSrc
      ? HERO_ARTWORK_SRC
      : chapter.customCoverSrc;

  return {
    ...chapter,
    customCoverSrc,
    pages: [...chapter.pages]
      .sort((a, b) => a.order - b.order)
      .map((page) => {
        if (page.isStaticAsset) {
          return {
            ...page,
            src: SAMPLE_PAGE_URLS[page.id] ?? page.src,
          };
        }
        if (page.blob) {
          return {
            ...page,
            src: URL.createObjectURL(page.blob),
          };
        }
        return page;
      }),
  };
}

export function revokeChapterUrls(chapter: MangaChapter): void {
  for (const page of chapter.pages) {
    if (!page.isStaticAsset && page.src && page.src.startsWith('blob:')) {
      URL.revokeObjectURL(page.src);
    }
  }
}

export async function loadAllChapters(): Promise<MangaChapter[]> {
  try {
    const db = await openDatabase();
    const rawChapters = await new Promise<MangaChapter[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as MangaChapter[]) ?? []);
      req.onerror = () => reject(req.error);
    });

    if (rawChapters.length === 0 && !localStorage.getItem(SEEDED_KEY)) {
      const sample = createSampleChapter();
      await saveChapterToDb(sample);
      localStorage.setItem(SEEDED_KEY, '1');
      return [sample];
    }

    return rawChapters
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(hydrateChapterUrls);
  } catch {
    // Graceful fallback if IndexedDB is blocked in private mode
    return [createSampleChapter()];
  }
}

export async function saveChapterToDb(chapter: MangaChapter): Promise<void> {
  try {
    const db = await openDatabase();
    const cleanChapter = stripTransientUrls(chapter);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(cleanChapter);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Keep working in-memory if persistence is unavailable
  }
}

export async function deleteChapterFromDb(chapterId: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(chapterId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore if unavailable
  }
}
