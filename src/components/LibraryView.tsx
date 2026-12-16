import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Cloud,
  CloudUpload,
  HardDrive,
  LogOut,
  Moon,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { MangaChapter } from '../types/manga';
import { HERO_ARTWORK_SRC } from '../storage/mangaDb';
import { formatDateEs } from '../utils/sorting';
import { MangaImage } from './MangaImage';

export interface CloudSyncProgress {
  chapterTitle: string;
  current: number;
  total: number;
  label: string;
}

interface LibraryViewProps {
  chapters: MangaChapter[];
  isDark: boolean;
  isAdminMode: boolean;
  isCloudAdminReady: boolean;
  cloudSyncProgress: CloudSyncProgress | null;
  onToggleTheme: () => void;
  onOpenMemory: () => void;
  onOpenAdminModal: () => void;
  onExitAdminMode: () => void;
  onSyncChapterToCloud: (chapterId: string) => void;
  onSyncAllLocalToCloud: () => void;
  onOpenUpload: (targetChapterId?: string | null) => void;
  onReadChapter: (chapterId: string, pageIndex?: number) => void;
  onOrganizeChapter: (chapterId: string) => void;
  onDeleteChapter: (chapterId: string) => void;
  onRestoreSample: () => void;
}

export function LibraryView({
  chapters,
  isDark,
  isAdminMode,
  isCloudAdminReady,
  cloudSyncProgress,
  onToggleTheme,
  onOpenMemory,
  onOpenAdminModal,
  onExitAdminMode,
  onSyncChapterToCloud,
  onSyncAllLocalToCloud,
  onOpenUpload,
  onReadChapter,
  onOrganizeChapter,
  onDeleteChapter,
  onRestoreSample,
}: LibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const getChapterPageCount = (ch: MangaChapter): number =>
    ch.pages.length > 0 ? ch.pages.length : (ch.cloudPageCount ?? 0);

  const totalPages = useMemo(
    () => chapters.reduce((acc, ch) => acc + getChapterPageCount(ch), 0),
    [chapters]
  );

  const totalFavorites = useMemo(
    () =>
      chapters.reduce(
        (acc, ch) => acc + ch.pages.filter((p) => p.isFavorite).length,
        0
      ),
    [chapters]
  );

  const localOnlyChapters = useMemo(
    () => chapters.filter((ch) => !ch.cloudSynced && !ch.isSample),
    [chapters]
  );

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chapters;
    return chapters.filter(
      (ch) =>
        (ch.title || '').toLowerCase().includes(q) ||
        (ch.subtitle || '').toLowerCase().includes(q) ||
        (ch.author || '').toLowerCase().includes(q)
    );
  }, [chapters, searchQuery]);

  const featuredChapter = chapters[0] ?? null;

  const getCoverSrc = (chapter: MangaChapter): string | undefined => {
    if (chapter.customCoverSrc) return chapter.customCoverSrc;
    const coverPage =
      chapter.pages.find((p) => p.id === chapter.coverPageId) ??
      chapter.pages[0];
    return coverPage?.src;
  };

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-10 sm:py-14 space-y-12">
      {/* Split Editorial Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between rounded-2xl border border-[#EADFE4] dark:border-[#2D2436] bg-white dark:bg-[#1A1520] p-7 sm:p-10">
          <div className="space-y-5">
            <p className="text-xs font-medium tracking-wide text-[#9F3258] dark:text-[#E56B94]">
              Antología personal Boys&apos; Love
            </p>

            <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.08] text-[#231920] dark:text-[#F4EFF6] text-balance">
              Sube tus capítulos y lee cada página en orden perfecto
            </h1>

            <p className="text-[15px] leading-relaxed text-[#5E4E57] dark:text-[#B4A5BE] max-w-[50ch]">
              Disfruta una lectura envolvente en modo japonés derecha a izquierda, doble página o cascada vertical, sincronizada para leer desde cualquier dispositivo.
            </p>
          </div>

          <div className="pt-8 mt-8 border-t border-[#F1E8EC] dark:border-[#2B2233] flex flex-wrap items-center gap-3">
            {isAdminMode ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenUpload(null)}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-4 h-4" />
                  Subir páginas
                </button>

                {featuredChapter ? (
                  <button
                    type="button"
                    onClick={() =>
                      onReadChapter(
                        featuredChapter.id,
                        featuredChapter.lastReadPageIndex
                      )
                    }
                    className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors whitespace-nowrap shrink-0"
                  >
                    <BookOpen className="w-4 h-4 text-[#C83E6B] dark:text-[#E56B94]" />
                    {featuredChapter.lastReadPageIndex > 0
                      ? 'Continuar lectura'
                      : 'Abrir lectura'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onRestoreSample}
                    className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-4 h-4 text-[#C83E6B] dark:text-[#E56B94]" />
                    Cargar capítulo de muestra
                  </button>
                )}
              </>
            ) : featuredChapter ? (
              <button
                type="button"
                onClick={() =>
                  onReadChapter(
                    featuredChapter.id,
                    featuredChapter.lastReadPageIndex
                  )
                }
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-4 h-4" />
                {featuredChapter.lastReadPageIndex > 0
                  ? 'Continuar lectura'
                  : 'Abrir lectura'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRestoreSample}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
                Cargar capítulo de muestra
              </button>
            )}
          </div>
        </div>

        {/* Hero Artwork Frame */}
        <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-[#EADFE4] dark:border-[#2D2436] min-h-[300px] sm:min-h-[360px] bg-[#F4E9EE] dark:bg-[#1E1725]">
          <MangaImage
            src={HERO_ARTWORK_SRC}
            alt="Ilustración editorial Boys' Love de dos jóvenes junto a una ventana de estación bajo pétalos de cerezo"
            loading="eager"
            className="w-full h-full lg:h-full object-cover object-center"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#191016]/85 via-[#191016]/35 to-transparent p-6 sm:p-7 flex items-end justify-between gap-4">
            <div className="text-white">
              <p className="font-editorial italic text-xl sm:text-2xl leading-snug">
                {featuredChapter ? featuredChapter.title : 'Bajo los Cerezos de Abril'}
              </p>
              <p className="mt-1 text-xs text-white/80">
                Lectura japonesa Der → Izq · Doble página · Biblioteca en la nube
              </p>
            </div>
            {featuredChapter && (
              <button
                type="button"
                onClick={() => onReadChapter(featuredChapter.id, 0)}
                className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-white/95 text-[#231920] hover:bg-white transition-colors whitespace-nowrap shrink-0"
              >
                Leer
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Admin Cloud Control Strip (visible ONLY when Admin Mode is unlocked) */}
      {isAdminMode && (
        <section className="rounded-2xl border border-[#E5CAD5] dark:border-[#40283E] bg-[#FDF7F9] dark:bg-[#1E1524] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#C83E6B] dark:text-[#E56B94] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[#231920] dark:text-[#F4EFF6]">
                  Modo administrador activo
                </p>
                <p className="text-xs text-[#5E4E57] dark:text-[#B4A5BE]">
                  {isCloudAdminReady
                    ? 'Conectado a la nube: los capítulos que subas se verán automáticamente en todos los dispositivos.'
                    : 'Conecta tu cuenta de Google administradora para publicar tus capítulos en la nube.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isCloudAdminReady && (
                <button
                  type="button"
                  onClick={onOpenAdminModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors whitespace-nowrap"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  Conectar nube
                </button>
              )}

              {localOnlyChapters.length > 0 && (
                <button
                  type="button"
                  disabled={Boolean(cloudSyncProgress)}
                  onClick={
                    isCloudAdminReady
                      ? onSyncAllLocalToCloud
                      : onOpenAdminModal
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] disabled:opacity-50 text-white transition-colors whitespace-nowrap"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  Subir {localOnlyChapters.length}{' '}
                  {localOnlyChapters.length === 1
                    ? 'capítulo local'
                    : 'capítulos locales'}{' '}
                  a la nube
                </button>
              )}

              <button
                type="button"
                onClick={onExitAdminMode}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#17111D] text-[#5E4E57] dark:text-[#B4A5BE] hover:text-[#231920] dark:hover:text-white transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Salir de Admin
              </button>
            </div>
          </div>

          {cloudSyncProgress && (
            <div className="rounded-xl border border-[#EADFE4] dark:border-[#2F243B] bg-white dark:bg-[#15101C] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#231920] dark:text-[#F4EFF6] truncate">
                  {cloudSyncProgress.chapterTitle} — {cloudSyncProgress.label}
                </span>
                <span className="tabular-nums text-[#C83E6B] dark:text-[#E56B94] font-semibold shrink-0">
                  {cloudSyncProgress.total > 0
                    ? `${Math.round(
                        (cloudSyncProgress.current / cloudSyncProgress.total) *
                          100
                      )}%`
                    : '…'}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#F2E7EC] dark:bg-[#292032] overflow-hidden">
                <div
                  className="h-full bg-[#C83E6B] dark:bg-[#E56B94] transition-all duration-200"
                  style={{
                    width: `${
                      cloudSyncProgress.total > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (cloudSyncProgress.current /
                                cloudSyncProgress.total) *
                                100
                            )
                          )
                        : 15
                    }%`,
                  }}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Full-Width Collection Utility & Summary Row */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-4 border-y border-[#EAE0E5] dark:border-[#2B2233]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#5E4E57] dark:text-[#B4A5BE] tabular-nums">
          <span className="font-medium text-[#231920] dark:text-[#F4EFF6]">
            {chapters.length}{' '}
            {chapters.length === 1 ? 'capítulo' : 'capítulos'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {totalPages} {totalPages === 1 ? 'página' : 'páginas'} en total
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {totalFavorites}{' '}
            {totalFavorites === 1 ? 'escena guardada' : 'escenas guardadas'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8E7B86] dark:text-[#8E7F99]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar título o autor…"
              aria-label="Buscar en tu biblioteca"
              className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#1A1520] pl-9 pr-3.5 py-2 text-sm text-[#231920] dark:text-[#F4EFF6] placeholder:text-[#96868F] dark:placeholder:text-[#786A84]"
            />
          </div>

          {isAdminMode && (
            <button
              type="button"
              onClick={onOpenMemory}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#1A1520] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors whitespace-nowrap shrink-0"
            >
              <HardDrive className="w-4 h-4 text-[#C83E6B] dark:text-[#E56B94]" />
              Memoria
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#1A1520] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors whitespace-nowrap shrink-0"
          >
            {isDark ? (
              <>
                <Sun className="w-4 h-4 text-[#E56B94]" />
                Modo papel
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[#C83E6B]" />
                Modo noche
              </>
            )}
          </button>
        </div>
      </section>

      {/* Manga Library Shelf */}
      <section className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#231920] dark:text-[#F4EFF6]">
              Tu biblioteca
            </h2>
            <p className="mt-1 text-sm text-[#6E5D66] dark:text-[#A596AE]">
              Cada volumen recuerda automáticamente la última página que leíste.
            </p>
          </div>
          {isAdminMode && (
            <button
              type="button"
              onClick={() => onOpenUpload(null)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#C83E6B] dark:text-[#E56B94] hover:underline whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nuevo capítulo
            </button>
          )}
        </div>

        {filteredChapters.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#1A1520] p-12 text-center bg-screentone">
            <h3 className="font-editorial text-2xl font-semibold text-[#231920] dark:text-[#F4EFF6]">
              {searchQuery
                ? 'No hay coincidencias en tu biblioteca'
                : 'La biblioteca aún no tiene capítulos publicados'}
            </h3>
            <p className="mt-2 text-sm text-[#6E5D66] dark:text-[#A596AE] max-w-md mx-auto">
              {searchQuery
                ? 'Prueba con otro término de búsqueda o limpia el filtro.'
                : 'Cuando se publiquen capítulos en la nube aparecerán aquí automáticamente en todos tus dispositivos.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2.5 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors"
                >
                  Limpiar búsqueda
                </button>
              ) : isAdminMode ? (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenUpload(null)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    Subir mi primer capítulo
                  </button>
                  <button
                    type="button"
                    onClick={onRestoreSample}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Restaurar muestra
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onRestoreSample}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  Cargar capítulo de muestra
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {filteredChapters.map((chapter) => {
              const pageCount = getChapterPageCount(chapter);
              const currentPage = Math.min(
                chapter.lastReadPageIndex + 1,
                Math.max(pageCount, 1)
              );
              const progressPct =
                pageCount > 0 ? Math.round((currentPage / pageCount) * 100) : 0;
              const coverSrc = getCoverSrc(chapter);
              const isConfirmingDelete = confirmDeleteId === chapter.id;

              return (
                <article
                  key={chapter.id}
                  className="group flex flex-col rounded-2xl border border-[#EADFE4] dark:border-[#2D2436] bg-white dark:bg-[#1A1520] overflow-hidden transition-transform duration-200 hover:-translate-y-0.5"
                >
                  {/* Tankōbon 3:4 Cover */}
                  <button
                    type="button"
                    onClick={() =>
                      onReadChapter(chapter.id, chapter.lastReadPageIndex)
                    }
                    className="relative aspect-[3/4] w-full overflow-hidden bg-[#F5EDF0] dark:bg-[#15101B] text-left focus-visible:outline-offset-[-2px]"
                  >
                    <MangaImage
                      src={coverSrc}
                      alt={`Portada de ${chapter.title}`}
                      fallbackLabel={chapter.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#191016]/75 via-[#191016]/25 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-white/95 tabular-nums">
                      <span>
                        {pageCount} {pageCount === 1 ? 'página' : 'páginas'}
                      </span>
                      <span>
                        {chapter.lastReadPageIndex > 0
                          ? `Pág. ${currentPage} · ${progressPct}%`
                          : 'Sin empezar'}
                      </span>
                    </div>
                  </button>

                  {/* Hairline Reading Progress */}
                  <div className="h-[3px] w-full bg-[#F2E7EC] dark:bg-[#292032]">
                    <div
                      className="h-full bg-[#C83E6B] dark:bg-[#E56B94] transition-all duration-200"
                      style={{
                        width: `${chapter.lastReadPageIndex > 0 ? progressPct : 0}%`,
                      }}
                    />
                  </div>

                  {/* Clean Metadata & Actions */}
                  <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
                    <div className="space-y-1.5">
                      <h3 className="font-editorial text-2xl font-semibold leading-tight text-[#231920] dark:text-[#F4EFF6] line-clamp-1">
                        {chapter.title}
                      </h3>
                      <p className="text-sm text-[#5E4E57] dark:text-[#B4A5BE] truncate">
                        {chapter.subtitle}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7F6E78] dark:text-[#9686A1] pt-0.5">
                        <span className="truncate max-w-[16ch]">
                          {chapter.author}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {chapter.readingDirection === 'rtl'
                            ? 'Der → Izq'
                            : 'Izq → Der'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateEs(chapter.updatedAt)}</span>
                        {chapter.cloudSynced && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[#1E7A4E] dark:text-[#7CD9A9]">
                              <Cloud className="w-3 h-3" />
                              Nube
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {isAdminMode && isConfirmingDelete ? (
                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#F1E8EC] dark:border-[#2B2233]">
                        <span className="text-xs font-medium text-[#9A2148] dark:text-[#F088AA]">
                          ¿Eliminar capítulo?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#5E4E57] dark:text-[#B4A5BE] hover:bg-[#FAF4F6] dark:hover:bg-[#261E2E]"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteChapter(chapter.id);
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#B4234E] text-white hover:bg-[#911B3E]"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#F1E8EC] dark:border-[#2B2233]">
                        <button
                          type="button"
                          onClick={() =>
                            onReadChapter(chapter.id, chapter.lastReadPageIndex)
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors whitespace-nowrap shrink-0"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          {chapter.lastReadPageIndex > 0 ? 'Continuar' : 'Leer'}
                        </button>

                        {isAdminMode && (
                          <div className="flex items-center gap-1">
                            {!chapter.cloudSynced && !chapter.isSample && (
                              <button
                                type="button"
                                disabled={Boolean(cloudSyncProgress)}
                                onClick={() =>
                                  isCloudAdminReady
                                    ? onSyncChapterToCloud(chapter.id)
                                    : onOpenAdminModal()
                                }
                                title="Publicar en la nube para todos los dispositivos"
                                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg text-[#C83E6B] dark:text-[#E56B94] hover:bg-[#FAF0F4] dark:hover:bg-[#2B1D2D] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                              >
                                <CloudUpload className="w-3.5 h-3.5" />
                                Subir a nube
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOrganizeChapter(chapter.id)}
                              title="Organizar páginas"
                              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg text-[#4E3F48] dark:text-[#D1C3DA] hover:bg-[#FAF4F6] dark:hover:bg-[#261E2E] transition-colors whitespace-nowrap shrink-0"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              Ordenar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(chapter.id)}
                              aria-label={`Eliminar ${chapter.title}`}
                              title="Eliminar capítulo"
                              className="h-8 w-8 flex items-center justify-center rounded-lg text-[#8D7B85] hover:text-[#B4234E] hover:bg-[#FDF2F5] dark:text-[#8E7E9A] dark:hover:text-[#F088AA] dark:hover:bg-[#2C1A23] transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
