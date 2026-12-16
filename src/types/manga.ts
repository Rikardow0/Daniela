export type ReadingDirection = 'rtl' | 'ltr';
export type ReadingMode = 'single' | 'double' | 'vertical';
export type FitMode = 'height' | 'width' | 'original';
export type ReaderTheme = 'paper' | 'night' | 'oled';

export type AppView = 'library' | 'organize' | 'reader' | 'favorites';

export interface MangaPage {
  id: string;
  name: string;
  order: number;
  rotation: 0 | 90 | 180 | 270;
  isFavorite?: boolean;
  /** Static asset URL (for built-in sample) or runtime object URL */
  src?: string;
  /** Stored image binary for legacy v1 records or in-memory hydration */
  blob?: Blob;
  /** MIME type of uploaded image (e.g. image/jpeg, image/png) */
  mimeType?: string;
  /** File size in bytes for memory accounting */
  sizeBytes?: number;
  /** True when src is a static bundled/asset path rather than user-uploaded binary */
  isStaticAsset?: boolean;
}

export interface MangaChapter {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  readingDirection: ReadingDirection;
  readingMode: ReadingMode;
  coverPageId: string | null;
  /** Optional editorial cover image path (used by built-in sample) */
  customCoverSrc?: string;
  lastReadPageIndex: number;
  createdAt: number;
  updatedAt: number;
  isSample?: boolean;
  /** True when the chapter is published and synced in Firebase Firestore */
  cloudSynced?: boolean;
  /** Total pages reported by cloud metadata before individual pages are downloaded */
  cloudPageCount?: number;
  /** False for cloud chapters whose pages have not yet been downloaded on this device */
  pagesLoaded?: boolean;
  visibility?: 'public' | 'draft';
  pages: MangaPage[];
}

export interface FavoriteScene {
  chapterId: string;
  chapterTitle: string;
  chapterSubtitle: string;
  pageIndex: number;
  totalPages: number;
  page: MangaPage;
}

export interface StorageSummary {
  totalBytes: number;
  chapterCount: number;
  uploadedPageCount: number;
  quotaBytes: number | null;
  usageBytes: number | null;
  isPersistent: boolean;
}
