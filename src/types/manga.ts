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
  /** Stored image binary for user-uploaded pages in IndexedDB */
  blob?: Blob;
  /** True when src is a static bundled/asset path rather than generated from blob */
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
