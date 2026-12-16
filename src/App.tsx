import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  AppView,
  FavoriteScene,
  MangaChapter,
  MangaPage,
  ReadingDirection,
  ReadingMode,
} from './types/manga';
import {
  createSampleChapter,
  deleteChapterFromDb,
  loadAllChapters,
  revokeChapterUrls,
  saveChapterMetadataToDb,
  saveUploadedPagesToDb,
} from './storage/mangaDb';
import { generateId } from './utils/sorting';
import { safeGetItem, safeSetItem } from './utils/safeStorage';
import { LibraryView } from './components/LibraryView';
import { PageOrganizer } from './components/PageOrganizer';
import { MangaReader } from './components/MangaReader';
import { FavoritesView } from './components/FavoritesView';
import { UploadModal } from './components/UploadModal';
import { MemoryModal } from './components/MemoryModal';

const THEME_STORAGE_KEY = 'hanabira_theme_preference';

export default function App() {
  const [chapters, setChapters] = useState<MangaChapter[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [view, setView] = useState<AppView>('library');
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [readerStartPage, setReaderStartPage] = useState(0);

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadTargetChapterId, setUploadTargetChapterId] = useState<
    string | null
  >(null);
  const [isMemoryOpen, setIsMemoryOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    return safeGetItem(THEME_STORAGE_KEY) === 'dark';
  });

  const showToast = useCallback((message: string) => {
    setSaveToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setSaveToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      safeSetItem(THEME_STORAGE_KEY, 'dark');
    } else {
      root.classList.remove('dark');
      safeSetItem(THEME_STORAGE_KEY, 'light');
    }
  }, [isDark]);

  // Initial load from IndexedDB with guaranteed completion
  useEffect(() => {
    let mounted = true;
    loadAllChapters()
      .then((loaded) => {
        if (!mounted) return;
        setChapters(loaded);
        if (loaded.length > 0) {
          setActiveChapterId(loaded[0].id);
        }
      })
      .catch(() => {
        if (!mounted) return;
        const fallback = createSampleChapter();
        setChapters([fallback]);
        setActiveChapterId(fallback.id);
      })
      .finally(() => {
        if (mounted) {
          setIsLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const chaptersRef = useRef<MangaChapter[]>(chapters);
  useEffect(() => {
    chaptersRef.current = chapters;
  }, [chapters]);

  const activeChapter = useMemo(() => {
    if (activeChapterId) {
      const found = chapters.find((ch) => ch.id === activeChapterId);
      if (found) return found;
    }
    return chapters[0] ?? null;
  }, [chapters, activeChapterId]);

  const favoriteScenes = useMemo<FavoriteScene[]>(() => {
    const scenes: FavoriteScene[] = [];
    for (const ch of chapters) {
      ch.pages.forEach((page, index) => {
        if (page.isFavorite) {
          scenes.push({
            chapterId: ch.id,
            chapterTitle: ch.title,
            chapterSubtitle: ch.subtitle,
            pageIndex: index,
            totalPages: ch.pages.length,
            page,
          });
        }
      });
    }
    return scenes;
  }, [chapters]);

  const handleOpenUpload = useCallback((targetChapterId?: string | null) => {
    setUploadTargetChapterId(targetChapterId ?? null);
    setIsUploadOpen(true);
  }, []);

  const handleCreateChapter = useCallback(
    async ({
      title,
      subtitle,
      author,
      readingDirection,
      readingMode,
      files,
      openImmediately,
    }: {
      title: string;
      subtitle: string;
      author: string;
      readingDirection: ReadingDirection;
      readingMode: ReadingMode;
      files: File[];
      openImmediately: boolean;
    }) => {
      const now = Date.now();
      const uploadedItems: { page: MangaPage; file: File }[] = files.map(
        (file, idx) => {
          const page: MangaPage = {
            id: generateId('page'),
            name: file.name,
            order: idx,
            rotation: 0,
            isFavorite: false,
            mimeType: file.type || undefined,
            sizeBytes: file.size,
            src: URL.createObjectURL(file),
            isStaticAsset: false,
          };
          return { page, file };
        }
      );

      const pages = uploadedItems.map((item) => item.page);

      const newChapter: MangaChapter = {
        id: generateId('chapter'),
        title,
        subtitle,
        author,
        readingDirection,
        readingMode,
        coverPageId: pages[0]?.id ?? null,
        lastReadPageIndex: 0,
        createdAt: now,
        updatedAt: now,
        pages,
      };

      try {
        await saveUploadedPagesToDb(newChapter, uploadedItems);
      } catch (err) {
        revokeChapterUrls(newChapter);
        throw err;
      }

      setChapters((prev) => [newChapter, ...prev]);
      setActiveChapterId(newChapter.id);
      setReaderStartPage(0);
      setView(openImmediately ? 'reader' : 'organize');
      showToast(
        `${pages.length} ${
          pages.length === 1 ? 'página guardada' : 'páginas guardadas'
        } en la memoria local`
      );
    },
    [showToast]
  );

  const handleAppendToChapter = useCallback(
    async ({
      chapterId,
      files,
      openImmediately,
    }: {
      chapterId: string;
      files: File[];
      openImmediately: boolean;
    }) => {
      const existing = chaptersRef.current.find((ch) => ch.id === chapterId);
      if (!existing) return;

      const startOrder = existing.pages.length;
      const uploadedItems: { page: MangaPage; file: File }[] = files.map(
        (file, idx) => {
          const page: MangaPage = {
            id: generateId('page'),
            name: file.name,
            order: startOrder + idx,
            rotation: 0,
            isFavorite: false,
            mimeType: file.type || undefined,
            sizeBytes: file.size,
            src: URL.createObjectURL(file),
            isStaticAsset: false,
          };
          return { page, file };
        }
      );

      const newPages = uploadedItems.map((item) => item.page);

      const updated: MangaChapter = {
        ...existing,
        pages: [...existing.pages, ...newPages],
        coverPageId: existing.coverPageId ?? newPages[0]?.id ?? null,
        updatedAt: Date.now(),
      };

      try {
        await saveUploadedPagesToDb(updated, uploadedItems);
      } catch (err) {
        newPages.forEach((p) => {
          if (p.src && p.src.startsWith('blob:')) URL.revokeObjectURL(p.src);
        });
        throw err;
      }

      setChapters((prev) =>
        prev.map((ch) => (ch.id === chapterId ? updated : ch))
      );
      setActiveChapterId(chapterId);
      if (openImmediately) {
        setReaderStartPage(startOrder);
        setView('reader');
      } else {
        setView('organize');
      }
      showToast(
        `${newPages.length} ${
          newPages.length === 1 ? 'página agregada' : 'páginas agregadas'
        } a la memoria local`
      );
    },
    [showToast]
  );

  const handleUpdateChapter = useCallback(
    (updated: MangaChapter, removedPageIds: string[] = []) => {
      setChapters((prev) =>
        prev.map((ch) => (ch.id === updated.id ? updated : ch))
      );
      void saveChapterMetadataToDb(updated, removedPageIds);
    },
    []
  );

  const handleDeleteChapter = useCallback(
    (chapterId: string) => {
      const current = chaptersRef.current;
      const target = current.find((ch) => ch.id === chapterId);
      if (target) revokeChapterUrls(target);

      const remaining = current.filter((ch) => ch.id !== chapterId);
      setChapters(remaining);
      if (activeChapterId === chapterId) {
        setActiveChapterId(remaining[0]?.id ?? null);
      }
      void deleteChapterFromDb(chapterId);
    },
    [activeChapterId]
  );

  const handleRestoreSample = useCallback(async () => {
    const sample = createSampleChapter();
    await saveChapterMetadataToDb(sample);
    setChapters((prev) => {
      const filtered = prev.filter((c) => c.id !== sample.id);
      return [sample, ...filtered];
    });
    setActiveChapterId(sample.id);
  }, []);

  const handleBackupImported = useCallback(
    (importedChapters: MangaChapter[]) => {
      setChapters((prev) => {
        const byId = new Map<string, MangaChapter>();
        for (const ch of prev) {
          byId.set(ch.id, ch);
        }
        for (const imp of importedChapters) {
          const existing = byId.get(imp.id);
          if (existing) revokeChapterUrls(existing);
          byId.set(imp.id, imp);
        }
        return Array.from(byId.values()).sort(
          (a, b) => b.updatedAt - a.updatedAt
        );
      });
      if (importedChapters.length > 0) {
        setActiveChapterId(importedChapters[0].id);
      }
      showToast('Respaldo restaurado en tu memoria local');
    },
    [showToast]
  );

  const handleReadChapter = useCallback((chapterId: string, pageIndex = 0) => {
    setActiveChapterId(chapterId);
    setReaderStartPage(pageIndex);
    setView('reader');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOrganizeChapter = useCallback((chapterId: string) => {
    setActiveChapterId(chapterId);
    setView('organize');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleUpdateProgress = useCallback(
    (chapterId: string, pageIndex: number) => {
      const target = chaptersRef.current.find((ch) => ch.id === chapterId);
      if (!target || target.lastReadPageIndex === pageIndex) return;

      const updated: MangaChapter = {
        ...target,
        lastReadPageIndex: pageIndex,
        updatedAt: Date.now(),
      };
      setChapters((prev) =>
        prev.map((ch) => (ch.id === chapterId ? updated : ch))
      );
      void saveChapterMetadataToDb(updated);
    },
    []
  );

  const handleUpdateReaderSettings = useCallback(
    (
      chapterId: string,
      settings: {
        readingMode?: ReadingMode;
        readingDirection?: ReadingDirection;
      }
    ) => {
      const target = chaptersRef.current.find((ch) => ch.id === chapterId);
      if (!target) return;

      const updated: MangaChapter = {
        ...target,
        ...settings,
        updatedAt: Date.now(),
      };
      setChapters((prev) =>
        prev.map((ch) => (ch.id === chapterId ? updated : ch))
      );
      void saveChapterMetadataToDb(updated);
    },
    []
  );

  const handleToggleFavoritePage = useCallback(
    (chapterId: string, pageId: string) => {
      const target = chaptersRef.current.find((ch) => ch.id === chapterId);
      if (!target) return;

      const updated: MangaChapter = {
        ...target,
        pages: target.pages.map((p) =>
          p.id === pageId ? { ...p, isFavorite: !p.isFavorite } : p
        ),
        updatedAt: Date.now(),
      };
      setChapters((prev) =>
        prev.map((ch) => (ch.id === chapterId ? updated : ch))
      );
      void saveChapterMetadataToDb(updated);
    },
    []
  );

  const navItems: { id: AppView; label: string }[] = [
    { id: 'library', label: 'Biblioteca' },
    { id: 'organize', label: 'Organizar' },
    { id: 'reader', label: 'Lector' },
    { id: 'favorites', label: 'Favoritos' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F8] text-[#231920] dark:bg-[#110E14] dark:text-[#F4EFF6] transition-colors duration-200">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 border-b border-[#EAE0E5] dark:border-[#281F31] bg-[#FAF7F8]/92 dark:bg-[#110E14]/92 backdrop-blur-md">
        <div className="mx-auto max-w-6xl h-full px-5 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('library')}
            className="font-editorial text-2xl sm:text-[26px] font-semibold tracking-tight text-[#231920] dark:text-[#F4EFF6] hover:text-[#C83E6B] dark:hover:text-[#E56B94] transition-colors whitespace-nowrap shrink-0"
          >
            Hanabira
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const isActive = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'reader' && activeChapter) {
                      setReaderStartPage(activeChapter.lastReadPageIndex);
                    }
                    setView(item.id);
                  }}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#C83E6B] dark:text-[#E56B94]'
                      : 'text-[#5E4E57] dark:text-[#B4A5BE] hover:text-[#231920] dark:hover:text-white'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-1 h-[2px] rounded-full bg-[#C83E6B] dark:bg-[#E56B94]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => handleOpenUpload(null)}
              className="px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors whitespace-nowrap shrink-0"
            >
              Subir páginas
            </button>
          </div>
        </div>
      </header>

      {/* Mobile inline nav (non-sticky so mobile sticky height stays strictly <= 15%) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden flex items-center justify-around border-b border-[#EAE0E5] dark:border-[#281F31] bg-white dark:bg-[#16111B] px-2 py-2"
      >
        {navItems.map((item) => {
          const isActive = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'reader' && activeChapter) {
                  setReaderStartPage(activeChapter.lastReadPageIndex);
                }
                setView(item.id);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 ${
                isActive
                  ? 'text-[#C83E6B] dark:text-[#E56B94] bg-[#FAF0F4] dark:bg-[#281D2D]'
                  : 'text-[#5E4E57] dark:text-[#B4A5BE]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      <main className="flex-1">
        {isLoading ? (
          <div className="mx-auto max-w-6xl px-5 sm:px-8 py-24 text-center">
            <p className="font-editorial italic text-2xl text-[#6E5D66] dark:text-[#A596AE]">
              Preparando tu biblioteca…
            </p>
          </div>
        ) : view === 'library' ? (
          <LibraryView
            chapters={chapters}
            isDark={isDark}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenMemory={() => setIsMemoryOpen(true)}
            onOpenUpload={handleOpenUpload}
            onReadChapter={handleReadChapter}
            onOrganizeChapter={handleOrganizeChapter}
            onDeleteChapter={handleDeleteChapter}
            onRestoreSample={handleRestoreSample}
          />
        ) : view === 'organize' ? (
          <PageOrganizer
            chapters={chapters}
            activeChapter={activeChapter}
            onSelectChapter={(id) => setActiveChapterId(id)}
            onUpdateChapter={handleUpdateChapter}
            onOpenUpload={(id) => handleOpenUpload(id)}
            onReadFromPage={handleReadChapter}
          />
        ) : view === 'reader' ? (
          <MangaReader
            chapter={activeChapter}
            initialPageIndex={readerStartPage}
            chapters={chapters}
            onBackToLibrary={() => setView('library')}
            onOpenOrganizer={handleOrganizeChapter}
            onSelectChapter={handleReadChapter}
            onUpdateProgress={handleUpdateProgress}
            onUpdateReaderSettings={handleUpdateReaderSettings}
            onToggleFavoritePage={handleToggleFavoritePage}
          />
        ) : (
          <FavoritesView
            favorites={favoriteScenes}
            onOpenScene={handleReadChapter}
            onRemoveFavorite={handleToggleFavoritePage}
            onBackToLibrary={() => setView('library')}
          />
        )}
      </main>

      {/* Quiet Editorial Footer (hidden during immersive reader) */}
      {view !== 'reader' && (
        <footer className="border-t border-[#EAE0E5] dark:border-[#281F31] py-7 mt-12">
          <div className="mx-auto max-w-6xl px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#7D6C76] dark:text-[#92839D]">
            <span className="font-editorial text-base text-[#231920] dark:text-[#F4EFF6]">
              Hanabira
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Tus mangas e imágenes se guardan en la memoria local de tu navegador.
              </span>
              <button
                type="button"
                onClick={() => setIsMemoryOpen(true)}
                className="font-medium text-[#C83E6B] dark:text-[#E56B94] hover:underline whitespace-nowrap"
              >
                Administrar memoria
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Ephemeral save confirmation toast */}
      {saveToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-[#CBE4D6] dark:border-[#264D3B] bg-white dark:bg-[#1B1522] px-4 py-3 text-sm font-medium text-[#1E5C3E] dark:text-[#8BE0B5] shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveToast}</span>
        </div>
      )}

      {/* Upload Modal */}
      <UploadModal
        isOpen={isUploadOpen}
        chapters={chapters}
        defaultTargetChapterId={uploadTargetChapterId}
        onClose={() => setIsUploadOpen(false)}
        onCreateChapter={handleCreateChapter}
        onAppendToChapter={handleAppendToChapter}
      />

      {/* Memory & Backup Modal */}
      <MemoryModal
        isOpen={isMemoryOpen}
        chapters={chapters}
        onClose={() => setIsMemoryOpen(false)}
        onBackupImported={handleBackupImported}
      />
    </div>
  );
}
