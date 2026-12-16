import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isVerifiedAdminUser,
  OperationType,
} from '../firebase';
import {
  MangaChapter,
  MangaPage,
  ReadingDirection,
  ReadingMode,
} from '../types/manga';
import {
  compressCoverThumbnail,
  compressPageForCloud,
} from '../utils/imageCompress';

// Validation synchronicity constants matching firebase-blueprint.json verbatim
const MAX_ID_LEN = 128;
const MAX_TITLE_LEN = 160;
const MAX_SUBTITLE_LEN = 160;
const MAX_AUTHOR_LEN = 120;
const MAX_COVER_THUMB_LEN = 250000;
const MAX_PAGE_NAME_LEN = 200;
const MAX_MIME_LEN = 64;
const MAX_PAGE_DATA_LEN = 920000;
const MAX_PAGES_PER_CHAPTER = 500;
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, MAX_ID_LEN);
  if (cleaned.length > 0 && ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

function clampString(val: string, maxLen: number, fallback = ''): string {
  const trimmed = String(val ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  return Date.now();
}

function normalizeRotation(rot: unknown): 0 | 90 | 180 | 270 {
  if (rot === 90 || rot === 180 || rot === 270) return rot;
  return 0;
}

function requireAdminUid(): string {
  const user = auth.currentUser;
  if (!user || !isVerifiedAdminUser(user)) {
    throw new Error(
      'Debes conectar tu cuenta de administrador de Google para guardar cambios en la nube.'
    );
  }
  return user.uid;
}

/**
 * Subscribes in real time to all public cloud chapters (compact metadata + cover thumbnails only).
 * Works across all devices without requiring sign-in to read.
 */
export function subscribePublicChapters(
  onChapters: (chapters: MangaChapter[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'chapters';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'public'),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const chapters: MangaChapter[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const pageCount =
          typeof d.pageCount === 'number' && Number.isFinite(d.pageCount)
            ? Math.max(0, Math.min(MAX_PAGES_PER_CHAPTER, Math.floor(d.pageCount)))
            : 0;
        const lastReadPageIndex =
          typeof d.lastReadPageIndex === 'number' &&
          Number.isFinite(d.lastReadPageIndex)
            ? Math.max(0, Math.min(pageCount > 0 ? pageCount - 1 : 0, Math.floor(d.lastReadPageIndex)))
            : 0;
        return {
          id: docSnap.id,
          title: clampString(String(d.title || 'Sin título'), MAX_TITLE_LEN, 'Sin título'),
          subtitle: clampString(String(d.subtitle || ''), MAX_SUBTITLE_LEN),
          author: clampString(
            String(d.author || 'Colección personal'),
            MAX_AUTHOR_LEN,
            'Colección personal'
          ),
          readingDirection: d.readingDirection === 'ltr' ? 'ltr' : 'rtl',
          readingMode:
            d.readingMode === 'double' || d.readingMode === 'vertical'
              ? d.readingMode
              : 'single',
          coverPageId:
            typeof d.coverPageId === 'string' && d.coverPageId.length > 0
              ? d.coverPageId
              : null,
          customCoverSrc:
            typeof d.coverThumb === 'string' && d.coverThumb.length > 0
              ? d.coverThumb
              : undefined,
          lastReadPageIndex,
          createdAt: timestampToMs(d.createdAt),
          updatedAt: timestampToMs(d.updatedAt),
          isSample: false,
          cloudSynced: true,
          cloudPageCount: pageCount,
          pagesLoaded: false,
          visibility: d.visibility === 'draft' ? 'draft' : 'public',
          pages: [],
        };
      });

      chapters.sort((a, b) => b.updatedAt - a.updatedAt);
      onChapters(chapters);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Error already logged in structured JSON format
      }
    }
  );
}

/**
 * Loads all ordered pages for a cloud chapter on demand.
 */
export async function fetchCloudChapterPages(
  chapterId: string
): Promise<MangaPage[]> {
  const safeChapterId = sanitizeId(chapterId, 'chapter');
  const path = `chapters/${safeChapterId}/pages`;

  try {
    const q = query(collection(db, path), limit(MAX_PAGES_PER_CHAPTER));
    const snapshot = await getDocs(q);

    const pages: MangaPage[] = snapshot.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        name: clampString(String(d.name || 'pagina.webp'), MAX_PAGE_NAME_LEN, 'pagina.webp'),
        order:
          typeof d.order === 'number' && Number.isFinite(d.order)
            ? Math.max(0, Math.floor(d.order))
            : 0,
        rotation: normalizeRotation(d.rotation),
        isFavorite: Boolean(d.isFavorite),
        mimeType: clampString(String(d.mimeType || 'image/webp'), MAX_MIME_LEN, 'image/webp'),
        sizeBytes:
          typeof d.sizeBytes === 'number' && Number.isFinite(d.sizeBytes)
            ? Math.max(0, Math.floor(d.sizeBytes))
            : 0,
        src: typeof d.imageData === 'string' ? d.imageData : undefined,
        isStaticAsset: false,
      };
    });

    return pages
      .sort((a, b) => a.order - b.order)
      .map((page, idx) => ({ ...page, order: idx }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export type CloudProgressCallback = (
  current: number,
  total: number,
  label: string
) => void;

/**
 * Publishes an entire chapter (metadata + compressed cover + all pages) to Firestore
 * so it becomes immediately viewable on every device.
 */
export async function publishChapterToCloud(
  chapter: MangaChapter,
  pageBlobs: Map<string, Blob>,
  onProgress?: CloudProgressCallback
): Promise<{ chapterId: string; coverThumb: string }> {
  const uid = requireAdminUid();
  const safeChapterId = sanitizeId(chapter.id, 'chapter');
  const chapterPath = `chapters/${safeChapterId}`;

  const pagesToUpload = chapter.pages.slice(0, MAX_PAGES_PER_CHAPTER);
  const total = pagesToUpload.length;

  onProgress?.(0, total, 'Preparando portada…');

  // Determine cover blob (preferred coverPageId or first page)
  const coverPage =
    pagesToUpload.find((p) => p.id === chapter.coverPageId) ?? pagesToUpload[0];
  let coverThumb = '';
  if (coverPage) {
    const coverBlob = pageBlobs.get(coverPage.id);
    if (coverBlob) {
      coverThumb = (await compressCoverThumbnail(coverBlob)).slice(
        0,
        MAX_COVER_THUMB_LEN
      );
    } else if (coverPage.src && coverPage.src.startsWith('data:image/')) {
      try {
        const res = await fetch(coverPage.src);
        const blob = await res.blob();
        coverThumb = (await compressCoverThumbnail(blob)).slice(
          0,
          MAX_COVER_THUMB_LEN
        );
      } catch {
        coverThumb = '';
      }
    }
  }

  const safeCoverPageId = coverPage
    ? sanitizeId(coverPage.id, 'page')
    : '';

  // 1. Create parent chapter document first so subcollection rules' exists() check succeeds
  const chapterPayload = {
    ownerId: uid,
    title: clampString(chapter.title, MAX_TITLE_LEN, 'Sin título'),
    subtitle: clampString(chapter.subtitle, MAX_SUBTITLE_LEN),
    author: clampString(chapter.author, MAX_AUTHOR_LEN, 'Colección personal'),
    readingDirection: chapter.readingDirection === 'ltr' ? 'ltr' : 'rtl',
    readingMode:
      chapter.readingMode === 'double' || chapter.readingMode === 'vertical'
        ? chapter.readingMode
        : 'single',
    visibility: 'public',
    coverPageId: safeCoverPageId,
    coverThumb,
    pageCount: Math.floor(total),
    lastReadPageIndex: Math.max(
      0,
      Math.min(Math.floor(chapter.lastReadPageIndex || 0), Math.max(total - 1, 0))
    ),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'chapters', safeChapterId), chapterPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, chapterPath);
  }

  // 2. Compress and upload every page sequentially with live progress
  for (let i = 0; i < pagesToUpload.length; i++) {
    const page = pagesToUpload[i];
    const safePageId = sanitizeId(page.id, `page_${i}`);
    const pagePath = `chapters/${safeChapterId}/pages/${safePageId}`;
    onProgress?.(i + 1, total, `Subiendo página ${i + 1} de ${total}…`);

    let sourceBlob = pageBlobs.get(page.id);
    if (!sourceBlob && page.src) {
      const res = await fetch(page.src);
      sourceBlob = await res.blob();
    }
    if (!sourceBlob) {
      throw new Error(
        `No se encontró el archivo de imagen de la página "${page.name}".`
      );
    }

    const compressed = await compressPageForCloud(sourceBlob);
    if (compressed.dataUrl.length > MAX_PAGE_DATA_LEN) {
      throw new Error(
        `La página "${page.name}" supera el límite de tamaño por página.`
      );
    }

    const pagePayload = {
      chapterId: safeChapterId,
      ownerId: uid,
      name: clampString(page.name, MAX_PAGE_NAME_LEN, `pagina_${i + 1}.webp`),
      order: Math.floor(i),
      rotation: normalizeRotation(page.rotation),
      isFavorite: Boolean(page.isFavorite),
      mimeType: clampString(compressed.mimeType, MAX_MIME_LEN, 'image/webp'),
      sizeBytes: Math.min(950000, Math.max(0, Math.floor(compressed.sizeBytes))),
      imageData: compressed.dataUrl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(
        doc(db, 'chapters', safeChapterId, 'pages', safePageId),
        pagePayload
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, pagePath);
    }
  }

  return { chapterId: safeChapterId, coverThumb };
}

/**
 * Appends new pages to an existing cloud chapter and updates its page count & cover if needed.
 */
export async function appendPagesToCloudChapter(
  updatedChapter: MangaChapter,
  newItems: { page: MangaPage; file: Blob }[],
  onProgress?: CloudProgressCallback
): Promise<void> {
  const uid = requireAdminUid();
  const safeChapterId = sanitizeId(updatedChapter.id, 'chapter');
  const total = newItems.length;

  for (let i = 0; i < newItems.length; i++) {
    const { page, file } = newItems[i];
    const safePageId = sanitizeId(page.id, `page_${page.order}`);
    const pagePath = `chapters/${safeChapterId}/pages/${safePageId}`;
    onProgress?.(i + 1, total, `Subiendo página nueva ${i + 1} de ${total}…`);

    const compressed = await compressPageForCloud(file);
    const pagePayload = {
      chapterId: safeChapterId,
      ownerId: uid,
      name: clampString(page.name, MAX_PAGE_NAME_LEN, `pagina_${page.order + 1}.webp`),
      order: Math.min(MAX_PAGES_PER_CHAPTER, Math.max(0, Math.floor(page.order))),
      rotation: normalizeRotation(page.rotation),
      isFavorite: Boolean(page.isFavorite),
      mimeType: clampString(compressed.mimeType, MAX_MIME_LEN, 'image/webp'),
      sizeBytes: Math.min(950000, Math.max(0, Math.floor(compressed.sizeBytes))),
      imageData: compressed.dataUrl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(
        doc(db, 'chapters', safeChapterId, 'pages', safePageId),
        pagePayload
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, pagePath);
    }
  }

  const chapterPath = `chapters/${safeChapterId}`;
  try {
    await updateDoc(doc(db, 'chapters', safeChapterId), {
      pageCount: Math.min(MAX_PAGES_PER_CHAPTER, Math.floor(updatedChapter.pages.length)),
      coverPageId: updatedChapter.coverPageId
        ? sanitizeId(updatedChapter.coverPageId, 'page')
        : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, chapterPath);
  }
}

/**
 * Syncs organizer edits (title, subtitle, author, cover, page order, rotation, favorites, deletions) to Firestore.
 */
export async function updateCloudChapterAndPages(
  updated: MangaChapter,
  removedPageIds: string[] = [],
  newCoverBlob?: Blob
): Promise<void> {
  requireAdminUid();
  const safeChapterId = sanitizeId(updated.id, 'chapter');
  const chapterPath = `chapters/${safeChapterId}`;

  let coverThumb = updated.customCoverSrc || '';
  if (newCoverBlob) {
    coverThumb = (await compressCoverThumbnail(newCoverBlob)).slice(
      0,
      MAX_COVER_THUMB_LEN
    );
  }

  try {
    await updateDoc(doc(db, 'chapters', safeChapterId), {
      title: clampString(updated.title, MAX_TITLE_LEN, 'Sin título'),
      subtitle: clampString(updated.subtitle, MAX_SUBTITLE_LEN),
      author: clampString(updated.author, MAX_AUTHOR_LEN, 'Colección personal'),
      readingDirection: updated.readingDirection === 'ltr' ? 'ltr' : 'rtl',
      readingMode:
        updated.readingMode === 'double' || updated.readingMode === 'vertical'
          ? updated.readingMode
          : 'single',
      visibility: 'public',
      coverPageId: updated.coverPageId
        ? sanitizeId(updated.coverPageId, 'page')
        : '',
      coverThumb: coverThumb.slice(0, MAX_COVER_THUMB_LEN),
      pageCount: Math.min(MAX_PAGES_PER_CHAPTER, Math.floor(updated.pages.length)),
      lastReadPageIndex: Math.max(
        0,
        Math.min(
          Math.floor(updated.lastReadPageIndex || 0),
          Math.max(updated.pages.length - 1, 0)
        )
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, chapterPath);
  }

  // Batch page metadata updates & deletions (max 400 ops per Firestore batch)
  const ops: Array<() => void> = [];
  let batch = writeBatch(db);
  let opCount = 0;

  const commitIfNeeded = async () => {
    if (opCount >= 350) {
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.WRITE,
          `chapters/${safeChapterId}/pages`
        );
      }
      batch = writeBatch(db);
      opCount = 0;
    }
  };

  for (const removedId of removedPageIds) {
    const safePageId = sanitizeId(removedId, 'page');
    batch.delete(doc(db, 'chapters', safeChapterId, 'pages', safePageId));
    opCount += 1;
    await commitIfNeeded();
  }

  for (let i = 0; i < updated.pages.length; i++) {
    const p = updated.pages[i];
    const safePageId = sanitizeId(p.id, 'page');
    batch.update(doc(db, 'chapters', safeChapterId, 'pages', safePageId), {
      name: clampString(p.name, MAX_PAGE_NAME_LEN, `pagina_${i + 1}.webp`),
      order: Math.floor(i),
      rotation: normalizeRotation(p.rotation),
      isFavorite: Boolean(p.isFavorite),
      updatedAt: serverTimestamp(),
    });
    opCount += 1;
    await commitIfNeeded();
  }

  if (opCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `chapters/${safeChapterId}/pages`
      );
    }
  }
  void ops;
}

export async function updateCloudReaderSettings(
  chapterId: string,
  settings: {
    readingMode: ReadingMode;
    readingDirection: ReadingDirection;
  }
): Promise<void> {
  if (!isVerifiedAdminUser(auth.currentUser)) return;
  const safeChapterId = sanitizeId(chapterId, 'chapter');
  const chapterPath = `chapters/${safeChapterId}`;
  try {
    await updateDoc(doc(db, 'chapters', safeChapterId), {
      readingMode: settings.readingMode,
      readingDirection: settings.readingDirection,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, chapterPath);
  }
}

export async function updateCloudFavoritePage(
  chapterId: string,
  pageId: string,
  isFavorite: boolean
): Promise<void> {
  if (!isVerifiedAdminUser(auth.currentUser)) return;
  const safeChapterId = sanitizeId(chapterId, 'chapter');
  const safePageId = sanitizeId(pageId, 'page');
  const pagePath = `chapters/${safeChapterId}/pages/${safePageId}`;
  try {
    await updateDoc(doc(db, 'chapters', safeChapterId, 'pages', safePageId), {
      isFavorite: Boolean(isFavorite),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, pagePath);
  }
}

/**
 * Deletes a cloud chapter and all of its subcollection page documents.
 */
export async function deleteCloudChapter(chapterId: string): Promise<void> {
  requireAdminUid();
  const safeChapterId = sanitizeId(chapterId, 'chapter');
  const pagesPath = `chapters/${safeChapterId}/pages`;

  try {
    const pagesSnap = await getDocs(
      query(collection(db, pagesPath), limit(MAX_PAGES_PER_CHAPTER))
    );
    let batch = writeBatch(db);
    let count = 0;
    for (const docSnap of pagesSnap.docs) {
      batch.delete(docSnap.ref);
      count += 1;
      if (count >= 350) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pagesPath);
  }

  const chapterPath = `chapters/${safeChapterId}`;
  try {
    await deleteDoc(doc(db, 'chapters', safeChapterId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, chapterPath);
  }
}
