import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  EyeOff,
  GalleryVertical,
  Heart,
  LayoutGrid,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  FitMode,
  MangaChapter,
  MangaPage,
  ReaderTheme,
  ReadingDirection,
  ReadingMode,
} from '../types/manga';
import { formatPageNumber } from '../utils/sorting';
import { MangaImage } from './MangaImage';

interface MangaReaderProps {
  chapter: MangaChapter | null;
  initialPageIndex: number;
  chapters: MangaChapter[];
  onBackToLibrary: () => void;
  onOpenOrganizer?: (chapterId: string) => void;
  onSelectChapter: (chapterId: string, pageIndex?: number) => void;
  onUpdateProgress: (chapterId: string, pageIndex: number) => void;
  onUpdateReaderSettings: (
    chapterId: string,
    settings: { readingMode?: ReadingMode; readingDirection?: ReadingDirection }
  ) => void;
  onToggleFavoritePage: (chapterId: string, pageId: string) => void;
}

export function MangaReader({
  chapter,
  initialPageIndex,
  chapters,
  onBackToLibrary,
  onOpenOrganizer,
  onSelectChapter,
  onUpdateProgress,
  onUpdateReaderSettings,
  onToggleFavoritePage,
}: MangaReaderProps) {
  const [pageIndex, setPageIndex] = useState(initialPageIndex);
  const [fitMode, setFitMode] = useState<FitMode>('height');
  const [zoomPercent, setZoomPercent] = useState(100);
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>('night');
  const [coverSolo, setCoverSolo] = useState(true);
  const [verticalGap, setVerticalGap] = useState(true);
  const [showHud, setShowHud] = useState(true);
  const [showThumbStrip, setShowThumbStrip] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const verticalRefs = useRef<(HTMLDivElement | null)[]>([]);

  const totalPages = chapter?.pages.length ?? 0;
  const readingMode: ReadingMode = chapter?.readingMode ?? 'single';
  const readingDirection: ReadingDirection = chapter?.readingDirection ?? 'rtl';

  const chapterId = chapter?.id ?? null;

  useEffect(() => {
    const safeIdx = Math.max(
      0,
      Math.min(initialPageIndex, Math.max(totalPages - 1, 0))
    );
    setPageIndex(safeIdx);
  }, [chapterId, initialPageIndex, totalPages]);

  const safePageIndex = Math.max(
    0,
    Math.min(pageIndex, Math.max(totalPages - 1, 0))
  );

  // Persist reading progress smoothly without re-triggering on chapter object identity changes
  useEffect(() => {
    if (!chapterId || totalPages === 0) return;
    const timer = window.setTimeout(() => {
      onUpdateProgress(chapterId, safePageIndex);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [chapterId, safePageIndex, totalPages, onUpdateProgress]);

  // Compute spread pairs for double-page mode
  const spreads = useMemo(() => {
    if (!chapter) return [] as number[][];
    const indices: number[][] = [];
    let i = 0;
    if (coverSolo && totalPages > 0) {
      indices.push([0]);
      i = 1;
    }
    while (i < totalPages) {
      if (i + 1 < totalPages) {
        indices.push([i, i + 1]);
        i += 2;
      } else {
        indices.push([i]);
        i += 1;
      }
    }
    return indices;
  }, [chapter, coverSolo, totalPages]);

  const currentSpreadIdx = useMemo(() => {
    const found = spreads.findIndex((pair) => pair.includes(safePageIndex));
    return found >= 0 ? found : 0;
  }, [spreads, safePageIndex]);

  const activeSpreadPages = useMemo(() => {
    if (!chapter || totalPages === 0) return [] as { page: MangaPage; index: number }[];
    if (readingMode === 'double') {
      const pair = spreads[currentSpreadIdx] ?? [0];
      const items = pair
        .map((idx) => ({ page: chapter.pages[idx], index: idx }))
        .filter((x) => Boolean(x.page));
      // In Japanese RTL double-page spread, earlier page sits on the RIGHT, next page on the LEFT
      return readingDirection === 'rtl' ? [...items].reverse() : items;
    }
    const single = chapter.pages[safePageIndex];
    return single ? [{ page: single, index: safePageIndex }] : [];
  }, [chapter, totalPages, readingMode, spreads, currentSpreadIdx, readingDirection, safePageIndex]);

  const goToPage = useCallback(
    (targetIdx: number) => {
      if (totalPages === 0) return;
      const clamped = Math.max(0, Math.min(targetIdx, totalPages - 1));
      setPageIndex(clamped);

      if (readingMode === 'vertical') {
        const node = verticalRefs.current[clamped];
        if (node) {
          node.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },
    [totalPages, readingMode]
  );

  const goNext = useCallback(() => {
    if (totalPages === 0) return;
    if (readingMode === 'double') {
      const nextSpread = spreads[currentSpreadIdx + 1];
      if (nextSpread) {
        setPageIndex(nextSpread[0]);
      }
      return;
    }
    if (safePageIndex < totalPages - 1) {
      goToPage(safePageIndex + 1);
    }
  }, [totalPages, readingMode, spreads, currentSpreadIdx, safePageIndex, goToPage]);

  const goPrev = useCallback(() => {
    if (totalPages === 0) return;
    if (readingMode === 'double') {
      const prevSpread = spreads[currentSpreadIdx - 1];
      if (prevSpread) {
        setPageIndex(prevSpread[0]);
      }
      return;
    }
    if (safePageIndex > 0) {
      goToPage(safePageIndex - 1);
    }
  }, [totalPages, readingMode, spreads, currentSpreadIdx, safePageIndex, goToPage]);

  const toggleFullscreen = useCallback(async () => {
    try {
      const target = containerRef.current ?? document.documentElement;
      if (!document.fullscreenElement) {
        if (typeof target.requestFullscreen === 'function') {
          await target.requestFullscreen();
        }
      } else if (typeof document.exitFullscreen === 'function') {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if fullscreen is blocked by browser or iframe policy
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (readingMode !== 'vertical') {
          if (readingDirection === 'rtl') goNext();
          else goPrev();
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (readingMode !== 'vertical') {
          if (readingDirection === 'rtl') goPrev();
          else goNext();
        }
      } else if (e.key === ' ') {
        if (readingMode !== 'vertical') {
          e.preventDefault();
          goNext();
        }
      } else if (e.key === 'h' || e.key === 'H') {
        setShowHud((prev) => !prev);
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === 'Home') {
        goToPage(0);
      } else if (e.key === 'End') {
        goToPage(totalPages - 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [readingMode, readingDirection, goNext, goPrev, goToPage, totalPages, toggleFullscreen]);

  // Track visible page in vertical cascade mode
  useEffect(() => {
    if (
      readingMode !== 'vertical' ||
      !chapterId ||
      totalPages === 0 ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    verticalRefs.current.length = totalPages;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx: number | null = null;
        let bestRatio = 0;
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const idx = Number(entry.target.getAttribute('data-page-index'));
            if (!Number.isNaN(idx)) {
              bestIdx = idx;
              bestRatio = entry.intersectionRatio;
            }
          }
        });
        if (bestIdx !== null) {
          setPageIndex(bestIdx);
        }
      },
      { threshold: [0.25, 0.5, 0.75] }
    );

    verticalRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [readingMode, chapterId, totalPages]);

  if (!chapter || totalPages === 0) {
    return (
      <div className="mx-auto max-w-4xl px-5 sm:px-8 py-16 text-center">
        <div className="rounded-2xl border border-dashed border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#1A1520] p-12 bg-screentone">
          <BookOpen className="w-8 h-8 mx-auto text-[#C83E6B] dark:text-[#E56B94] mb-3" />
          <h2 className="text-3xl font-semibold text-[#231920] dark:text-[#F4EFF6]">
            No hay páginas abiertas para leer
          </h2>
          <p className="mt-2 text-sm text-[#6E5D66] dark:text-[#A596AE]">
            Elige un capítulo desde tu biblioteca o sube imágenes nuevas para comenzar.
          </p>
          <button
            type="button"
            onClick={onBackToLibrary}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver a la biblioteca
          </button>
        </div>
      </div>
    );
  }

  const currentPage = chapter.pages[safePageIndex];

  const themeCanvas =
    readerTheme === 'paper'
      ? 'bg-[#F8F3F5] text-[#231920]'
      : readerTheme === 'oled'
        ? 'bg-[#050507] text-[#F4EFF6]'
        : 'bg-[#120E16] text-[#F4EFF6]';

  const themeBar =
    readerTheme === 'paper'
      ? 'bg-white/95 border-[#EADFE4] text-[#231920]'
      : readerTheme === 'oled'
        ? 'bg-[#0C0B0F]/95 border-[#221F2A] text-[#F4EFF6]'
        : 'bg-[#1A1421]/95 border-[#2E2438] text-[#F4EFF6]';

  const themeMuted =
    readerTheme === 'paper' ? 'text-[#6E5D66]' : 'text-[#AA9BB5]';

  const themeSubtleBtn =
    readerTheme === 'paper'
      ? 'hover:bg-[#F5ECF0] text-[#4E3F48]'
      : 'hover:bg-[#292033] text-[#D7CBE0]';

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (readingMode === 'vertical') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratioX = (e.clientX - rect.left) / rect.width;

    if (ratioX < 0.32) {
      if (readingDirection === 'rtl') goNext();
      else goPrev();
    } else if (ratioX > 0.68) {
      if (readingDirection === 'rtl') goPrev();
      else goNext();
    } else {
      setShowHud((prev) => !prev);
    }
  };

  const getPageImageStyle = (): React.CSSProperties => {
    if (readingMode === 'vertical') {
      return {
        width:
          fitMode === 'width'
            ? `${Math.min(zoomPercent, 140)}%`
            : `${Math.round(760 * (zoomPercent / 100))}px`,
        maxWidth: '100%',
      };
    }

    if (fitMode === 'height') {
      return {
        maxHeight: showHud
          ? `calc((100vh - 180px) * ${zoomPercent / 100})`
          : `calc((100vh - 40px) * ${zoomPercent / 100})`,
        maxWidth: readingMode === 'double' ? '48vw' : '94vw',
      };
    }

    if (fitMode === 'width') {
      return {
        width:
          readingMode === 'double'
            ? `${Math.round(46 * (zoomPercent / 100))}vw`
            : `${Math.round(86 * (zoomPercent / 100))}vw`,
        maxWidth: readingMode === 'double' ? '48vw' : '1200px',
      };
    }

    return {
      transform: `scale(${zoomPercent / 100})`,
      transformOrigin: 'top center',
    };
  };

  const canGoLeftAction =
    readingDirection === 'rtl'
      ? readingMode === 'double'
        ? currentSpreadIdx < spreads.length - 1
        : safePageIndex < totalPages - 1
      : readingMode === 'double'
        ? currentSpreadIdx > 0
        : safePageIndex > 0;

  const canGoRightAction =
    readingDirection === 'rtl'
      ? readingMode === 'double'
        ? currentSpreadIdx > 0
        : safePageIndex > 0
      : readingMode === 'double'
        ? currentSpreadIdx < spreads.length - 1
        : safePageIndex < totalPages - 1;

  const canGoPrev =
    readingMode === 'double' ? currentSpreadIdx > 0 : safePageIndex > 0;
  const canGoNext =
    readingMode === 'double'
      ? currentSpreadIdx < spreads.length - 1
      : safePageIndex < totalPages - 1;

  return (
    <div
      ref={containerRef}
      className={`${isFullscreen ? 'min-h-screen' : 'min-h-[calc(100vh-65px)]'} flex flex-col transition-colors duration-200 ${themeCanvas}`}
    >
      {/* Top Reader Controls Bar */}
      {showHud ? (
        <div
          className={`sticky top-0 z-30 border-b backdrop-blur-md transition-colors ${themeBar}`}
        >
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            {/* Left: Back + Chapter Info */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={onBackToLibrary}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${themeSubtleBtn}`}
              >
                <ArrowLeft className="w-4 h-4" />
                Biblioteca
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {chapters.length > 1 ? (
                    <select
                      aria-label="Cambiar capítulo"
                      value={chapter.id}
                      onChange={(e) => onSelectChapter(e.target.value, 0)}
                      className="bg-transparent font-editorial text-lg font-semibold truncate max-w-[220px] sm:max-w-[300px] cursor-pointer focus:outline-none"
                    >
                      {chapters.map((ch) => (
                        <option
                          key={ch.id}
                          value={ch.id}
                          className="bg-[#1A1520] text-white"
                        >
                          {ch.title} — {ch.subtitle}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="font-editorial text-lg font-semibold truncate">
                      {chapter.title}
                    </span>
                  )}
                </div>
                <p className={`text-[11px] truncate ${themeMuted}`}>
                  {chapter.subtitle} · {readingDirection === 'rtl' ? 'Der → Izq' : 'Izq → Der'}
                </p>
              </div>
            </div>

            {/* Center: Reading Mode Segmented Switch */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                className={`inline-flex items-center gap-1 p-1 rounded-xl ${
                  readerTheme === 'paper' ? 'bg-[#F3E9EE]' : 'bg-[#251D2E]'
                }`}
              >
                {(
                  [
                    { id: 'single', label: 'Individual', icon: Square },
                    { id: 'double', label: 'Doble', icon: Columns2 },
                    { id: 'vertical', label: 'Cascada', icon: GalleryVertical },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  const active = readingMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        onUpdateReaderSettings(chapter.id, {
                          readingMode: mode.id,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#C83E6B] text-white'
                          : themeSubtleBtn
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{mode.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Direction toggle for horizontal modes */}
              {readingMode !== 'vertical' && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateReaderSettings(chapter.id, {
                      readingDirection:
                        readingDirection === 'rtl' ? 'ltr' : 'rtl',
                    })
                  }
                  title="Cambiar sentido de lectura"
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    readerTheme === 'paper'
                      ? 'border-[#DFCFD6] hover:bg-[#FAF4F6]'
                      : 'border-[#352A42] hover:bg-[#292033]'
                  }`}
                >
                  {readingDirection === 'rtl' ? 'Der → Izq' : 'Izq → Der'}
                </button>
              )}

              {readingMode === 'double' && (
                <button
                  type="button"
                  onClick={() => setCoverSolo((prev) => !prev)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    coverSolo
                      ? 'text-[#C83E6B] dark:text-[#E56B94]'
                      : themeMuted
                  } ${themeSubtleBtn}`}
                >
                  {coverSolo ? 'Portada sola' : 'Emparejar desde 1'}
                </button>
              )}

              {readingMode === 'vertical' && (
                <button
                  type="button"
                  onClick={() => setVerticalGap((prev) => !prev)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${themeSubtleBtn}`}
                >
                  {verticalGap ? 'Con margen' : 'Sin margen'}
                </button>
              )}
            </div>

            {/* Right: Fit, Zoom, Theme, Bookmark, Organizer, Fullscreen */}
            <div className="flex items-center gap-1.5">
              {/* Fit selector */}
              <div className="hidden xl:flex items-center gap-1 mr-1">
                {(
                  [
                    { id: 'height', label: 'Altura' },
                    { id: 'width', label: 'Ancho' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setFitMode(item.id);
                      setZoomPercent(100);
                    }}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      fitMode === item.id
                        ? 'text-[#C83E6B] dark:text-[#E56B94] font-semibold'
                        : themeMuted
                    } ${themeSubtleBtn}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(60, z - 15))}
                aria-label="Alejar zoom"
                title="Alejar"
                className={`h-8 w-8 flex items-center justify-center rounded-lg ${themeSubtleBtn}`}
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-medium tabular-nums w-10 text-center hidden sm:inline">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(200, z + 15))}
                aria-label="Acercar zoom"
                title="Acercar"
                className={`h-8 w-8 flex items-center justify-center rounded-lg ${themeSubtleBtn}`}
              >
                <ZoomIn className="w-4 h-4" />
              </button>

              {/* Reader Ambient Theme */}
              <div
                className={`hidden md:inline-flex items-center gap-0.5 p-0.5 rounded-lg border ${
                  readerTheme === 'paper'
                    ? 'border-[#E5D7DD]'
                    : 'border-[#332840]'
                }`}
              >
                {(
                  [
                    { id: 'paper', label: 'Papel' },
                    { id: 'night', label: 'Índigo' },
                    { id: 'oled', label: 'Negro' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setReaderTheme(t.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      readerTheme === t.id
                        ? 'bg-[#C83E6B] text-white'
                        : themeMuted
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {currentPage && (
                <button
                  type="button"
                  onClick={() => onToggleFavoritePage(chapter.id, currentPage.id)}
                  aria-label={
                    currentPage.isFavorite
                      ? 'Quitar página de favoritos'
                      : 'Guardar escena favorita'
                  }
                  title={
                    currentPage.isFavorite
                      ? 'Guardada en favoritos'
                      : 'Guardar esta escena'
                  }
                  className={`h-8 w-8 flex items-center justify-center rounded-lg transition-colors ${
                    currentPage.isFavorite
                      ? 'text-[#E56B94]'
                      : themeSubtleBtn
                  }`}
                >
                  <Heart
                    className="w-4 h-4"
                    fill={currentPage.isFavorite ? 'currentColor' : 'none'}
                  />
                </button>
              )}

              {onOpenOrganizer && (
                <button
                  type="button"
                  onClick={() => onOpenOrganizer(chapter.id)}
                  aria-label="Organizar páginas de este capítulo"
                  title="Ordenar páginas"
                  className={`h-8 w-8 flex items-center justify-center rounded-lg ${themeSubtleBtn}`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={
                  isFullscreen
                    ? 'Salir de pantalla completa'
                    : 'Pantalla completa'
                }
                title="Pantalla completa (F)"
                className={`h-8 w-8 flex items-center justify-center rounded-lg ${themeSubtleBtn}`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowHud(false)}
                aria-label="Ocultar controles de lectura"
                title="Ocultar barra (H)"
                className={`h-8 w-8 flex items-center justify-center rounded-lg ${themeSubtleBtn}`}
              >
                <EyeOff className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShowHud(true)}
          aria-label="Mostrar controles de lectura"
          className="fixed top-4 right-4 z-40 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-[#1A1421]/85 text-white border border-white/15 backdrop-blur-md hover:bg-[#1A1421] transition-colors"
        >
          <Eye className="w-3.5 h-3.5" />
          Controles
        </button>
      )}

      {/* Main Reading Stage */}
      {readingMode === 'vertical' ? (
        <div
          className={`flex-1 flex flex-col items-center py-6 px-3 sm:px-6 ${
            verticalGap ? 'gap-4' : 'gap-0'
          }`}
        >
          {chapter.pages.map((page, idx) => (
            <div
              key={page.id}
              data-page-index={idx}
              ref={(el) => {
                verticalRefs.current[idx] = el;
              }}
              className="relative flex justify-center w-full"
            >
              <div
                style={getPageImageStyle()}
                className="relative overflow-hidden shadow-lg"
              >
                <MangaImage
                  src={page.src}
                  alt={`${chapter.title} — Página ${idx + 1}`}
                  rotation={page.rotation}
                  loading={idx < 3 ? 'eager' : 'lazy'}
                  className="w-full h-auto block select-none"
                />
              </div>
            </div>
          ))}

          {/* End of Chapter Card */}
          <div className="my-8 text-center space-y-3">
            <p className="font-editorial italic text-2xl">
              Fin de {chapter.subtitle}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => goToPage(0)}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-current/20 hover:bg-current/10 transition-colors"
              >
                Volver al inicio
              </button>
              <button
                type="button"
                onClick={onBackToLibrary}
                className="px-4 py-2 text-xs font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors"
              >
                Ir a la biblioteca
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onClick={handleCanvasClick}
          className="relative flex-1 flex items-center justify-center px-3 sm:px-8 py-4 select-none overflow-auto cursor-pointer"
        >
          {/* Floating directional arrows for clear mouse affordance */}
          <button
            type="button"
            disabled={!canGoLeftAction}
            onClick={(e) => {
              e.stopPropagation();
              if (readingDirection === 'rtl') goNext();
              else goPrev();
            }}
            aria-label={
              readingDirection === 'rtl'
                ? 'Página siguiente'
                : 'Página anterior'
            }
            className="hidden sm:flex fixed left-5 top-1/2 -translate-y-1/2 z-20 h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white hover:bg-[#C83E6B] disabled:opacity-15 backdrop-blur-xs transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            disabled={!canGoRightAction}
            onClick={(e) => {
              e.stopPropagation();
              if (readingDirection === 'rtl') goPrev();
              else goNext();
            }}
            aria-label={
              readingDirection === 'rtl'
                ? 'Página anterior'
                : 'Página siguiente'
            }
            className="hidden sm:flex fixed right-5 top-1/2 -translate-y-1/2 z-20 h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white hover:bg-[#C83E6B] disabled:opacity-15 backdrop-blur-xs transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          {/* Single or Double Page Spread */}
          <div
            className={`flex items-center justify-center ${
              readingMode === 'double' ? 'gap-0.5 sm:gap-1' : ''
            }`}
          >
            {activeSpreadPages.map(({ page, index }) => (
              <div
                key={page.id}
                className="relative flex items-center justify-center shadow-2xl"
              >
                <MangaImage
                  src={page.src}
                  alt={`${chapter.title} — Página ${index + 1}`}
                  style={getPageImageStyle()}
                  rotation={page.rotation}
                  loading="eager"
                  className="block object-contain rounded-[2px]"
                  fallbackLabel={`Página ${index + 1}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Scrubber & Thumbnail Strip */}
      {showHud && (
        <div
          className={`sticky bottom-0 z-30 border-t backdrop-blur-md transition-colors ${themeBar}`}
        >
          {showThumbStrip && (
            <div className="mx-auto max-w-[1440px] px-4 sm:px-6 pt-3 pb-2 border-b border-current/10 overflow-x-auto">
              <div className="flex items-center gap-2.5">
                {chapter.pages.map((p, idx) => {
                  const isCurrent = idx === safePageIndex;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => goToPage(idx)}
                      className={`relative shrink-0 w-14 rounded-lg overflow-hidden border-2 transition-all ${
                        isCurrent
                          ? 'border-[#C83E6B] dark:border-[#E56B94] scale-105'
                          : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <div className="aspect-[3/4] w-full bg-black/20">
                        <MangaImage
                          src={p.src}
                          alt={`Miniatura página ${idx + 1}`}
                          rotation={p.rotation}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <span className="block text-[10px] py-0.5 text-center tabular-nums font-medium">
                        {formatPageNumber(idx, totalPages)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={goPrev}
                disabled={!canGoPrev}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 ${themeSubtleBtn}`}
              >
                <ChevronLeft className="w-4 h-4" />
                Anterior
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={!canGoNext}
                className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 ${themeSubtleBtn}`}
              >
                Siguiente
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 flex items-center gap-3 max-w-xl">
              <span className="text-xs font-semibold tabular-nums whitespace-nowrap">
                {formatPageNumber(safePageIndex, totalPages)} /{' '}
                {formatPageNumber(totalPages - 1, totalPages)}
              </span>
              <input
                type="range"
                aria-label="Deslizador de páginas"
                min={0}
                max={Math.max(totalPages - 1, 0)}
                value={safePageIndex}
                onChange={(e) => goToPage(Number(e.target.value))}
                dir={readingDirection === 'rtl' && readingMode !== 'vertical' ? 'rtl' : 'ltr'}
                className="w-full accent-[#C83E6B] cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className={`hidden lg:inline text-[11px] ${themeMuted}`}>
                Usa ← → o clic en los bordes
              </span>
              <button
                type="button"
                onClick={() => setShowThumbStrip((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  showThumbStrip
                    ? 'bg-[#C83E6B] text-white'
                    : themeSubtleBtn
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Miniaturas</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
