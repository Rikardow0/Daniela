import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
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
  getChapterPageBlobs,
  loadAllChapters,
  revokeChapterUrls,
  saveChapterMetadataToDb,
  saveUploadedPagesToDb,
} from './storage/mangaDb';
import {
  appendPagesToCloudChapter,
  deleteCloudChapter,
  fetchCloudChapterPages,
  publishChapterToCloud,
  subscribePublicChapters,
  updateCloudChapterAndPages,
  updateCloudFavoritePage,
  updateCloudReaderSettings,
} from './storage/cloudDb';
import { auth, isVerifiedAdminUser, signOutAdmin } from './firebase';
import {
  type DeviceLockState,
  isAdminSessionUnlocked,
  loadDeviceLockState,
  setAdminSessionUnlocked,
} from './utils/adminLock';
import { generateId } from './utils/sorting';
import { safeGetItem, safeSetItem } from './utils/safeStorage';
import { CloudSyncProgress, LibraryView } from './components/LibraryView';
import { PageOrganizer } from './components/PageOrganizer';
import { MangaReader } from './components/MangaReader';
import { FavoritesView } from './components/FavoritesView';
import { UploadModal } from './components/UploadModal';
import { MemoryModal } from './components/MemoryModal';
import { AdminAuthModal } from './components/AdminAuthModal';

const THEME_STORAGE_KEY = 'hanabira_theme_preference';
const DEVICE_PROGRESS_KEY = 'hanabira_device_reading_progress_v1';

interface DeviceProgressMap {
  [chapterId: string]: {
    lastReadPageIndex?: number;
    favoritePageIds?: string[];
  };
}

function readDeviceProgressMap(): DeviceProgressMap {
  try {
    const raw = safeGetItem(DEVICE_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as DeviceProgressMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDeviceProgressMap(map: DeviceProgressMap): void {
  try {
    safeSetItem(DEVICE_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [localChapters, setLocalChapters] = useState<MangaChapter[]>([]);
  const [cloudChapters, setCloudChapters] = useState<MangaChapter[]>([]);
  const [loadedCloudPages, setLoadedCloudPages] = useState<
    Record<string, MangaPage[]>
  >({});
  const [loadingChapterId, setLoadingChapterId] = useState<string | null>(null);
  const [deviceProgress, setDeviceProgress] = useState<DeviceProgressMap>(() =>
    readDeviceProgressMap()
  );

  const [isLocalLoading, setIsLocalLoading] = useState(true);
  const [view, setView] = useState<AppView>('library');
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [readerStartPage, setReaderStartPage] = useState(0);

  // Hidden Admin Mode & 3-Attempt Device Lockout
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(() =>
    isAdminSessionUnlocked()
  );
  const [lockState, setLockState] = useState<DeviceLockState>({
    failedAttempts: 0,
    isBlocked: false,
    blockedAt: null,
  });
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadTargetChapterId, setUploadTargetChapterId] = useState<
    string | null
  >(null);
  const [uploadProgress, setUploadProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const [cloudSyncProgress, setCloudSyncProgress] =
    useState<CloudSyncProgress | null>(null);

  const [isMemoryOpen, setIsMemoryOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    return safeGetItem(THEME_STORAGE_KEY) === 'dark';
  });

  const isCloudAdminReady = useMemo(
    () => isAdminUnlocked && isVerifiedAdminUser(firebaseUser),
    [isAdminUnlocked, firebaseUser]
  );

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' = 'success') => {
      setToast({ message, tone });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 3800);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Load triple-layer device lockout state on boot
  useEffect(() => {
    let mounted = true;
    loadDeviceLockState().then((state) => {
      if (!mounted) return;
      setLockState(state);
      if (state.isBlocked) {
        setIsAdminUnlocked(false);
        setAdminSessionUnlocked(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return unsubscribe;
  }, []);

  // Live Firestore public catalog subscription (cross-device sync)
  useEffect(() => {
    const unsubscribe = subscribePublicChapters(
      (incoming) => {
        setCloudChapters(incoming);
      },
      () => {
        // Offline or permission issue: local chapters still render cleanly
      }
    );
    return unsubscribe;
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

  // Initial load from local IndexedDB
  useEffect(() => {
    let mounted = true;
    loadAllChapters()
      .then((loaded) => {
        if (!mounted) return;
        setLocalChapters(loaded);
      })
      .catch(() => {
        if (!mounted) return;
        setLocalChapters([createSampleChapter()]);
      })
      .finally(() => {
        if (mounted) {
          setIsLocalLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Merge cloud + local chapters into a single unified shelf
  const chapters = useMemo<MangaChapter[]>(() => {
    const merged = new Map<string, MangaChapter>();

    // Add cloud chapters first (source of truth across devices)
    for (const cloud of cloudChapters) {
      const cachedPages = loadedCloudPages[cloud.id];
      const localMatch = localChapters.find((l) => l.id === cloud.id);
      const devProg = deviceProgress[cloud.id];

      const resolvedPages =
        cachedPages ??
        (localMatch && localMatch.pages.length > 0 ? localMatch.pages : []);
      const pagesLoaded =
        Boolean(cachedPages) ||
        Boolean(localMatch && localMatch.pages.length > 0);

      const favSet = devProg?.favoritePageIds
        ? new Set(devProg.favoritePageIds)
        : null;

      const pagesWithDeviceFavs = favSet
        ? resolvedPages.map((p) => ({
            ...p,
            isFavorite: Boolean(p.isFavorite || favSet.has(p.id)),
          }))
        : resolvedPages;

      const totalCount =
        pagesWithDeviceFavs.length > 0
          ? pagesWithDeviceFavs.length
          : (cloud.cloudPageCount ?? 0);

      const rawLastRead =
        devProg?.lastReadPageIndex ??
        localMatch?.lastReadPageIndex ??
        cloud.lastReadPageIndex;

      merged.set(cloud.id, {
        ...cloud,
        lastReadPageIndex: Math.max(
          0,
          Math.min(rawLastRead, Math.max(totalCount - 1, 0))
        ),
        cloudSynced: true,
        cloudPageCount: totalCount,
        pagesLoaded,
        pages: pagesWithDeviceFavs,
      });
    }

    // Add local-only chapters (including any chapters the user uploaded before connecting cloud)
    const hasCloudChapters = cloudChapters.length > 0;
    for (const local of localChapters) {
      if (merged.has(local.id)) continue;
      // Hide built-in sample once real cloud chapters exist (unless admin wants it)
      if (local.isSample && hasCloudChapters && !isAdminUnlocked) {
        continue;
      }
      merged.set(local.id, {
        ...local,
        cloudSynced: false,
        pagesLoaded: true,
      });
    }

    return Array.from(merged.values()).sort((a, b) => {
      // Cloud chapters & uploaded chapters always sort ahead of sample
      if (Boolean(a.isSample) !== Boolean(b.isSample)) {
        return a.isSample ? 1 : -1;
      }
      return b.updatedAt - a.updatedAt;
    });
  }, [
    cloudChapters,
    localChapters,
    loadedCloudPages,
    deviceProgress,
    isAdminUnlocked,
  ]);

  const chaptersRef = useRef<MangaChapter[]>(chapters);
  useEffect(() => {
    chaptersRef.current = chapters;
  }, [chapters]);

  // Keep activeChapterId valid when chapters load
  useEffect(() => {
    if (!activeChapterId && chapters.length > 0) {
      setActiveChapterId(chapters[0].id);
    }
  }, [activeChapterId, chapters]);

  // Redirect visitors out of 'organize' if admin mode is exited
  useEffect(() => {
    if (!isAdminUnlocked && view === 'organize') {
      setView('library');
    }
  }, [isAdminUnlocked, view]);

  const activeChapter = useMemo(() => {
    if (activeChapterId) {
      const found = chapters.find((ch) => ch.id === activeChapterId);
      if (found) return found;
    }
    return chapters[0] ?? null;
  }, [chapters, activeChapterId]);

  // Ensure cloud chapter pages are downloaded when opening reader or organizer
  const ensureChapterPagesLoaded = useCallback(async (chapterId: string) => {
    const target = chaptersRef.current.find((ch) => ch.id === chapterId);
    if (!target || !target.cloudSynced || target.pagesLoaded) {
      return;
    }
    setLoadingChapterId(chapterId);
    try {
      const pages = await fetchCloudChapterPages(chapterId);
      setLoadedCloudPages((prev) => ({ ...prev, [chapterId]: pages }));
    } catch {
      showToast(
        'No se pudieron descargar las páginas desde la nube. Verifica tu conexión.',
        'error'
      );
    } finally {
      setLoadingChapterId((prev) => (prev === chapterId ? null : prev));
    }
  }, [showToast]);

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

  const handleOpenUpload = useCallback(
    (targetChapterId?: string | null) => {
      if (!isAdminUnlocked) {
        setIsAdminModalOpen(true);
        return;
      }
      setUploadTargetChapterId(targetChapterId ?? null);
      setIsUploadOpen(true);
    },
    [isAdminUnlocked]
  );

  // Hidden Admin Trigger on the exact "Hanabira" brand wordmark
  const handleBrandClick = useCallback(() => {
    if (view !== 'library') {
      setView('library');
      return;
    }
    setIsAdminModalOpen(true);
  }, [view]);

  const handleExitAdminMode = useCallback(() => {
    setIsAdminUnlocked(false);
    setAdminSessionUnlocked(false);
    void signOutAdmin().catch(() => {});
    if (view === 'organize') {
      setView('library');
    }
    showToast('Saliste del modo administrador');
  }, [view, showToast]);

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
        cloudSynced: false,
        pagesLoaded: true,
        pages,
      };

      try {
        setUploadProgress({
          current: 0,
          total: pages.length,
          label: 'Guardando en memoria local…',
        });
        await saveUploadedPagesToDb(newChapter, uploadedItems);
      } catch (err) {
        setUploadProgress(null);
        revokeChapterUrls(newChapter);
        throw err;
      }

      setLocalChapters((prev) => [newChapter, ...prev]);

      // If Google Admin is connected, publish directly to Firebase Firestore for all devices
      if (isCloudAdminReady) {
        try {
          const blobMap = new Map<string, Blob>();
          for (const item of uploadedItems) {
            blobMap.set(item.page.id, item.file);
          }
          const { coverThumb } = await publishChapterToCloud(
            newChapter,
            blobMap,
            (current, total, label) => {
              setUploadProgress({ current, total, label });
            }
          );

          const syncedChapter: MangaChapter = {
            ...newChapter,
            cloudSynced: true,
            cloudPageCount: pages.length,
            customCoverSrc: coverThumb || newChapter.customCoverSrc,
          };
          setLocalChapters((prev) =>
            prev.map((c) => (c.id === newChapter.id ? syncedChapter : c))
          );
          setLoadedCloudPages((prev) => ({ ...prev, [newChapter.id]: pages }));
          void saveChapterMetadataToDb(syncedChapter);
          showToast(
            `Publicado en la nube (${pages.length} págs.): ya se ve en todos los dispositivos`
          );
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Se guardó localmente, pero falló la subida a la nube.';
          showToast(
            'Guardado localmente. Puedes subirlo a la nube con "Subir a nube".',
            'error'
          );
          console.error('Cloud publish error:', msg);
        } finally {
          setUploadProgress(null);
        }
      } else {
        setUploadProgress(null);
        showToast(
          `${pages.length} páginas guardadas localmente. Conecta Google en Admin para publicar en la nube.`
        );
      }

      setActiveChapterId(newChapter.id);
      setReaderStartPage(0);
      setView(openImmediately ? 'reader' : 'organize');
    },
    [isCloudAdminReady, showToast]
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
      await ensureChapterPagesLoaded(chapterId);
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
        cloudPageCount: existing.pages.length + newPages.length,
        updatedAt: Date.now(),
      };

      try {
        setUploadProgress({
          current: 0,
          total: newPages.length,
          label: 'Guardando páginas nuevas…',
        });
        await saveUploadedPagesToDb(updated, uploadedItems);
      } catch (err) {
        setUploadProgress(null);
        newPages.forEach((p) => {
          if (p.src && p.src.startsWith('blob:')) URL.revokeObjectURL(p.src);
        });
        throw err;
      }

      setLocalChapters((prev) => {
        const existsLocal = prev.some((c) => c.id === chapterId);
        return existsLocal
          ? prev.map((c) => (c.id === chapterId ? updated : c))
          : [updated, ...prev];
      });

      if (existing.cloudSynced && isCloudAdminReady) {
        try {
          await appendPagesToCloudChapter(
            updated,
            uploadedItems,
            (current, total, label) => {
              setUploadProgress({ current, total, label });
            }
          );
          setLoadedCloudPages((prev) => ({
            ...prev,
            [chapterId]: updated.pages,
          }));
          showToast(
            `${newPages.length} páginas nuevas publicadas en la nube`
          );
        } catch {
          showToast(
            'Las páginas se guardaron localmente, pero no se pudieron subir a la nube.',
            'error'
          );
        } finally {
          setUploadProgress(null);
        }
      } else {
        setUploadProgress(null);
        showToast(
          `${newPages.length} ${
            newPages.length === 1 ? 'página agregada' : 'páginas agregadas'
          } a la memoria local`
        );
      }

      setActiveChapterId(chapterId);
      if (openImmediately) {
        setReaderStartPage(startOrder);
        setView('reader');
      } else {
        setView('organize');
      }
    },
    [ensureChapterPagesLoaded, isCloudAdminReady, showToast]
  );

  // One-click migration of an existing local IndexedDB chapter (e.g. "Mi Manga (40 págs.)") to Cloud
  const handleSyncChapterToCloud = useCallback(
    async (chapterId: string) => {
      if (!isCloudAdminReady) {
        setIsAdminModalOpen(true);
        return;
      }
      const target = chaptersRef.current.find((ch) => ch.id === chapterId);
      if (!target || target.isSample) return;

      try {
        setCloudSyncProgress({
          chapterTitle: target.title,
          current: 0,
          total: target.pages.length,
          label: 'Leyendo archivos locales…',
        });

        const blobMap = await getChapterPageBlobs(chapterId);
        const { coverThumb } = await publishChapterToCloud(
          target,
          blobMap,
          (current, total, label) => {
            setCloudSyncProgress({
              chapterTitle: target.title,
              current,
              total,
              label,
            });
          }
        );

        const synced: MangaChapter = {
          ...target,
          cloudSynced: true,
          cloudPageCount: target.pages.length,
          customCoverSrc: coverThumb || target.customCoverSrc,
          updatedAt: Date.now(),
        };
        setLocalChapters((prev) =>
          prev.map((c) => (c.id === chapterId ? synced : c))
        );
        setLoadedCloudPages((prev) => ({ ...prev, [chapterId]: target.pages }));
        void saveChapterMetadataToDb(synced);
        showToast(
          `"${target.title}" publicado en la nube: ya se ve en todos los dispositivos`
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo subir el capítulo a la nube.';
        showToast(msg, 'error');
      } finally {
        setCloudSyncProgress(null);
      }
    },
    [isCloudAdminReady, showToast]
  );

  const handleSyncAllLocalToCloud = useCallback(async () => {
    if (!isCloudAdminReady) {
      setIsAdminModalOpen(true);
      return;
    }
    const pending = chaptersRef.current.filter(
      (ch) => !ch.cloudSynced && !ch.isSample
    );
    for (const ch of pending) {
      await handleSyncChapterToCloud(ch.id);
    }
  }, [isCloudAdminReady, handleSyncChapterToCloud]);

  const handleUpdateChapter = useCallback(
    (updated: MangaChapter, removedPageIds: string[] = []) => {
      if (!isAdminUnlocked) return;
      setLocalChapters((prev) =>
        prev.some((c) => c.id === updated.id)
          ? prev.map((c) => (c.id === updated.id ? updated : c))
          : prev
      );
      if (updated.cloudSynced) {
        setLoadedCloudPages((prev) => ({
          ...prev,
          [updated.id]: updated.pages,
        }));
        if (isCloudAdminReady) {
          void (async () => {
            try {
              let coverBlob: Blob | undefined;
              const coverPage =
                updated.pages.find((p) => p.id === updated.coverPageId) ??
                updated.pages[0];
              if (coverPage?.src) {
                try {
                  const res = await fetch(coverPage.src);
                  coverBlob = await res.blob();
                } catch {
                  coverBlob = undefined;
                }
              }
              await updateCloudChapterAndPages(
                updated,
                removedPageIds,
                coverBlob
              );
            } catch {
              showToast(
                'No se pudieron sincronizar los cambios con la nube.',
                'error'
              );
            }
          })();
        }
      }
      void saveChapterMetadataToDb(updated, removedPageIds);
    },
    [isAdminUnlocked, isCloudAdminReady, showToast]
  );

  const handleDeleteChapter = useCallback(
    (chapterId: string) => {
      if (!isAdminUnlocked) return;
      const target = chaptersRef.current.find((ch) => ch.id === chapterId);
      if (target) revokeChapterUrls(target);

      setLocalChapters((prev) => prev.filter((ch) => ch.id !== chapterId));
      setCloudChapters((prev) => prev.filter((ch) => ch.id !== chapterId));
      setLoadedCloudPages((prev) => {
        const next = { ...prev };
        delete next[chapterId];
        return next;
      });

      if (activeChapterId === chapterId) {
        const remaining = chaptersRef.current.filter(
          (ch) => ch.id !== chapterId
        );
        setActiveChapterId(remaining[0]?.id ?? null);
      }

      void deleteChapterFromDb(chapterId);
      if (target?.cloudSynced && isCloudAdminReady) {
        void deleteCloudChapter(chapterId)
          .then(() => showToast('Capítulo eliminado de la nube'))
          .catch(() =>
            showToast(
              'No se pudo eliminar el capítulo de la nube.',
              'error'
            )
          );
      }
    },
    [activeChapterId, isAdminUnlocked, isCloudAdminReady, showToast]
  );

  const handleRestoreSample = useCallback(async () => {
    const sample = createSampleChapter();
    await saveChapterMetadataToDb(sample);
    setLocalChapters((prev) => {
      const filtered = prev.filter((c) => c.id !== sample.id);
      return [sample, ...filtered];
    });
    setActiveChapterId(sample.id);
  }, []);

  const handleBackupImported = useCallback(
    (importedChapters: MangaChapter[]) => {
      setLocalChapters((prev) => {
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

  const handleReadChapter = useCallback(
    (chapterId: string, pageIndex = 0) => {
      setActiveChapterId(chapterId);
      setReaderStartPage(pageIndex);
      setView('reader');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      void ensureChapterPagesLoaded(chapterId);
    },
    [ensureChapterPagesLoaded]
  );

  const handleOrganizeChapter = useCallback(
    (chapterId: string) => {
      if (!isAdminUnlocked) {
        setIsAdminModalOpen(true);
        return;
      }
      setActiveChapterId(chapterId);
      setView('organize');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      void ensureChapterPagesLoaded(chapterId);
    },
    [isAdminUnlocked, ensureChapterPagesLoaded]
  );

  // Per-device reading progress (works for every visitor & admin without burning cloud writes on every page turn)
  const handleUpdateProgress = useCallback(
    (chapterId: string, pageIndex: number) => {
      const target = chaptersRef.current.find((ch) => ch.id === chapterId);
      if (!target || target.lastReadPageIndex === pageIndex) return;

      setDeviceProgress((prev) => {
        const next: DeviceProgressMap = {
          ...prev,
          [chapterId]: {
            ...prev[chapterId],
            lastReadPageIndex: pageIndex,
          },
        };
        writeDeviceProgressMap(next);
        return next;
      });

      if (!target.cloudSynced) {
        const updated: MangaChapter = {
          ...target,
          lastReadPageIndex: pageIndex,
          updatedAt: Date.now(),
        };
        setLocalChapters((prev) =>
          prev.map((ch) => (ch.id === chapterId ? updated : ch))
        );
        void saveChapterMetadataToDb(updated);
      }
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

      setLocalChapters((prev) =>
        prev.map((ch) => (ch.id === chapterId ? updated : ch))
      );
      setCloudChapters((prev) =>
        prev.map((ch) => (ch.id === chapterId ? { ...ch, ...settings } : ch))
      );

      if (!target.cloudSynced) {
        void saveChapterMetadataToDb(updated);
      } else if (isCloudAdminReady) {
        void updateCloudReaderSettings(chapterId, {
          readingMode: updated.readingMode,
          readingDirection: updated.readingDirection,
        });
      }
    },
    [isCloudAdminReady]
  );

  const handleToggleFavoritePage = useCallback(
    (chapterId: string, pageId: string) => {
      const target = chaptersRef.current.find((ch) => ch.id === chapterId);
      if (!target) return;

      const targetPage = target.pages.find((p) => p.id === pageId);
      const nextFav = !targetPage?.isFavorite;

      // Update per-device favorites so visitors also enjoy Favorites seamlessly
      setDeviceProgress((prev) => {
        const currentFavs = new Set(prev[chapterId]?.favoritePageIds ?? []);
        if (nextFav) {
          currentFavs.add(pageId);
        } else {
          currentFavs.delete(pageId);
        }
        const next: DeviceProgressMap = {
          ...prev,
          [chapterId]: {
            ...prev[chapterId],
            favoritePageIds: Array.from(currentFavs),
          },
        };
        writeDeviceProgressMap(next);
        return next;
      });

      const updatedPages = target.pages.map((p) =>
        p.id === pageId ? { ...p, isFavorite: nextFav } : p
      );

      if (target.cloudSynced) {
        setLoadedCloudPages((prev) => ({ ...prev, [chapterId]: updatedPages }));
        if (isCloudAdminReady) {
          void updateCloudFavoritePage(chapterId, pageId, nextFav);
        }
      } else {
        const updated: MangaChapter = {
          ...target,
          pages: updatedPages,
          updatedAt: Date.now(),
        };
        setLocalChapters((prev) =>
          prev.map((ch) => (ch.id === chapterId ? updated : ch))
        );
        void saveChapterMetadataToDb(updated);
      }
    },
    [isCloudAdminReady]
  );

  const navItems = useMemo<{ id: AppView; label: string }[]>(() => {
    const items: { id: AppView; label: string }[] = [
      { id: 'library', label: 'Biblioteca' },
    ];
    if (isAdminUnlocked) {
      items.push({ id: 'organize', label: 'Organizar' });
    }
    items.push(
      { id: 'reader', label: 'Lector' },
      { id: 'favorites', label: 'Favoritos' }
    );
    return items;
  }, [isAdminUnlocked]);

  const isLoading = isLocalLoading && cloudChapters.length === 0;
  const isDownloadingActivePages = Boolean(
    activeChapter &&
      activeChapter.cloudSynced &&
      !activeChapter.pagesLoaded &&
      (loadingChapterId === activeChapter.id ||
        view === 'reader' ||
        view === 'organize')
  );

  // Trigger download if user navigates directly to Reader/Organize tab on an unloaded cloud chapter
  useEffect(() => {
    if (
      (view === 'reader' || view === 'organize') &&
      activeChapter &&
      activeChapter.cloudSynced &&
      !activeChapter.pagesLoaded &&
      loadingChapterId !== activeChapter.id
    ) {
      void ensureChapterPagesLoaded(activeChapter.id);
    }
  }, [view, activeChapter, loadingChapterId, ensureChapterPagesLoaded]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F8] text-[#231920] dark:bg-[#110E14] dark:text-[#F4EFF6] transition-colors duration-200">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 border-b border-[#EAE0E5] dark:border-[#281F31] bg-[#FAF7F8]/92 dark:bg-[#110E14]/92 backdrop-blur-md">
        <div className="mx-auto max-w-6xl h-full px-5 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark (invisible hidden Admin trigger, 100% unchanged design) */}
          <button
            type="button"
            onClick={handleBrandClick}
            onDoubleClick={() => setIsAdminModalOpen(true)}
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
                      void ensureChapterPagesLoaded(activeChapter.id);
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
            {isAdminUnlocked ? (
              <button
                type="button"
                onClick={() => handleOpenUpload(null)}
                className="px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors whitespace-nowrap shrink-0"
              >
                Subir páginas
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (activeChapter) {
                    handleReadChapter(
                      activeChapter.id,
                      activeChapter.lastReadPageIndex
                    );
                  }
                }}
                disabled={!activeChapter}
                className="px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] disabled:opacity-45 text-white transition-colors whitespace-nowrap shrink-0"
              >
                Leer ahora
              </button>
            )}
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
                  void ensureChapterPagesLoaded(activeChapter.id);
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
        ) : isDownloadingActivePages ? (
          <div className="mx-auto max-w-6xl px-5 sm:px-8 py-24 text-center space-y-3">
            <p className="font-editorial italic text-2xl text-[#231920] dark:text-[#F4EFF6]">
              Descargando páginas desde la nube…
            </p>
            <p className="text-sm text-[#6E5D66] dark:text-[#A596AE]">
              {activeChapter?.title} ({activeChapter?.cloudPageCount ?? 0} págs.)
            </p>
          </div>
        ) : view === 'library' ? (
          <LibraryView
            chapters={chapters}
            isDark={isDark}
            isAdminMode={isAdminUnlocked}
            isCloudAdminReady={isCloudAdminReady}
            cloudSyncProgress={cloudSyncProgress}
            onToggleTheme={() => setIsDark((prev) => !prev)}
            onOpenMemory={() => setIsMemoryOpen(true)}
            onOpenAdminModal={() => setIsAdminModalOpen(true)}
            onExitAdminMode={handleExitAdminMode}
            onSyncChapterToCloud={handleSyncChapterToCloud}
            onSyncAllLocalToCloud={handleSyncAllLocalToCloud}
            onOpenUpload={handleOpenUpload}
            onReadChapter={handleReadChapter}
            onOrganizeChapter={handleOrganizeChapter}
            onDeleteChapter={handleDeleteChapter}
            onRestoreSample={handleRestoreSample}
          />
        ) : view === 'organize' && isAdminUnlocked ? (
          <PageOrganizer
            chapters={chapters}
            activeChapter={activeChapter}
            onSelectChapter={(id) => {
              setActiveChapterId(id);
              void ensureChapterPagesLoaded(id);
            }}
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
            onOpenOrganizer={isAdminUnlocked ? handleOrganizeChapter : undefined}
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
                Biblioteca editorial sincronizada en la nube para leer desde cualquier dispositivo.
              </span>
              {isAdminUnlocked && (
                <button
                  type="button"
                  onClick={() => setIsMemoryOpen(true)}
                  className="font-medium text-[#C83E6B] dark:text-[#E56B94] hover:underline whitespace-nowrap"
                >
                  Administrar memoria
                </button>
              )}
            </div>
          </div>
        </footer>
      )}

      {/* Ephemeral confirmation / error toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg max-w-md ${
            toast.tone === 'error'
              ? 'border-[#F3C5D2] dark:border-[#5D2437] bg-white dark:bg-[#1E131B] text-[#9A2148] dark:text-[#F6B4C8]'
              : 'border-[#CBE4D6] dark:border-[#264D3B] bg-white dark:bg-[#1B1522] text-[#1E5C3E] dark:text-[#8BE0B5]'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Hidden Admin Auth Modal */}
      <AdminAuthModal
        isOpen={isAdminModalOpen}
        isAdminUnlocked={isAdminUnlocked}
        lockState={lockState}
        firebaseUser={firebaseUser}
        onClose={() => setIsAdminModalOpen(false)}
        onLockStateChange={setLockState}
        onAdminUnlocked={() => {
          setIsAdminUnlocked(true);
          showToast('Modo administrador desbloqueado');
        }}
        onExitAdmin={handleExitAdminMode}
      />

      {/* Upload Modal (Admin only) */}
      {isAdminUnlocked && (
        <UploadModal
          isOpen={isUploadOpen}
          chapters={chapters}
          defaultTargetChapterId={uploadTargetChapterId}
          isCloudAdminReady={isCloudAdminReady}
          uploadProgress={uploadProgress}
          onClose={() => setIsUploadOpen(false)}
          onCreateChapter={handleCreateChapter}
          onAppendToChapter={handleAppendToChapter}
        />
      )}

      {/* Memory & Backup Modal (Admin only) */}
      {isAdminUnlocked && (
        <MemoryModal
          isOpen={isMemoryOpen}
          chapters={chapters}
          onClose={() => setIsMemoryOpen(false)}
          onBackupImported={handleBackupImported}
        />
      )}
    </div>
  );
}
