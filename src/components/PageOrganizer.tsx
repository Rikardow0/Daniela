import React, { useState } from 'react';
import {
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  BookMarked,
  BookOpen,
  GripVertical,
  Heart,
  ImagePlus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { MangaChapter, ReadingDirection } from '../types/manga';
import { formatPageNumber, naturalCompare } from '../utils/sorting';
import { MangaImage } from './MangaImage';

interface PageOrganizerProps {
  chapters: MangaChapter[];
  activeChapter: MangaChapter | null;
  onSelectChapter: (chapterId: string) => void;
  onUpdateChapter: (updated: MangaChapter, removedPageIds?: string[]) => void;
  onOpenUpload: (targetChapterId: string | null) => void;
  onReadFromPage: (chapterId: string, pageIndex: number) => void;
}

export function PageOrganizer({
  chapters,
  activeChapter,
  onSelectChapter,
  onUpdateChapter,
  onOpenUpload,
  onReadFromPage,
}: PageOrganizerProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  if (!activeChapter) {
    return (
      <div className="mx-auto max-w-4xl px-5 sm:px-8 py-16 text-center">
        <div className="rounded-2xl border border-dashed border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#1A1520] p-12 bg-screentone">
          <h2 className="text-3xl font-semibold text-[#231920] dark:text-[#F4EFF6]">
            Ningún capítulo seleccionado
          </h2>
          <p className="mt-2 text-sm text-[#6E5D66] dark:text-[#A596AE]">
            Sube imágenes para crear un capítulo y organizar tus páginas en orden exacto.
          </p>
          <button
            type="button"
            onClick={() => onOpenUpload(null)}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
            Subir páginas
          </button>
        </div>
      </div>
    );
  }

  const reindexAndSave = (
    nextPages: MangaChapter['pages'],
    extra: Partial<MangaChapter> = {},
    removedPageIds: string[] = []
  ) => {
    const normalized = nextPages.map((p, idx) => ({ ...p, order: idx }));
    onUpdateChapter(
      {
        ...activeChapter,
        ...extra,
        pages: normalized,
        lastReadPageIndex: Math.min(
          activeChapter.lastReadPageIndex,
          Math.max(normalized.length - 1, 0)
        ),
        updatedAt: Date.now(),
      },
      removedPageIds
    );
  };

  const handleMovePage = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      toIndex < 0 ||
      toIndex >= activeChapter.pages.length
    ) {
      return;
    }
    const copy = [...activeChapter.pages];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);
    reindexAndSave(copy);
  };

  const handleNaturalSort = () => {
    const sorted = [...activeChapter.pages].sort((a, b) =>
      naturalCompare(a.name, b.name)
    );
    reindexAndSave(sorted);
  };

  const handleReverseOrder = () => {
    const reversed = [...activeChapter.pages].reverse();
    reindexAndSave(reversed);
  };

  const handleRotatePage = (pageId: string) => {
    const nextPages = activeChapter.pages.map((p) => {
      if (p.id !== pageId) return p;
      const nextRot = ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270;
      return { ...p, rotation: nextRot };
    });
    reindexAndSave(nextPages);
  };

  const handleToggleFavorite = (pageId: string) => {
    const nextPages = activeChapter.pages.map((p) =>
      p.id === pageId ? { ...p, isFavorite: !p.isFavorite } : p
    );
    reindexAndSave(nextPages);
  };

  const handleSetCover = (pageId: string) => {
    onUpdateChapter({
      ...activeChapter,
      coverPageId: pageId,
      customCoverSrc: undefined,
      updatedAt: Date.now(),
    });
  };

  const handleRemovePage = (pageId: string) => {
    const target = activeChapter.pages.find((p) => p.id === pageId);
    if (target && !target.isStaticAsset && target.src?.startsWith('blob:')) {
      URL.revokeObjectURL(target.src);
    }
    const remaining = activeChapter.pages.filter((p) => p.id !== pageId);
    const nextCover =
      activeChapter.coverPageId === pageId
        ? (remaining[0]?.id ?? null)
        : activeChapter.coverPageId;
    reindexAndSave(remaining, { coverPageId: nextCover }, [pageId]);
  };

  const handleMetaField = (
    field: 'title' | 'subtitle' | 'author' | 'readingDirection',
    value: string
  ) => {
    onUpdateChapter({
      ...activeChapter,
      [field]:
        field === 'readingDirection' ? (value as ReadingDirection) : value,
      updatedAt: Date.now(),
    });
  };

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-10 space-y-8">
      {/* Top Heading & Chapter Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#9F3258] dark:text-[#E56B94]">
            Organizador de páginas
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-semibold tracking-tight text-[#231920] dark:text-[#F4EFF6]">
            {activeChapter.title}
          </h1>
          <p className="mt-1 text-sm text-[#6E5D66] dark:text-[#A596AE]">
            Arrastra cualquier página para cambiar su posición o haz clic en una miniatura para leer desde ahí.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {chapters.length > 1 && (
            <select
              aria-label="Seleccionar capítulo para organizar"
              value={activeChapter.id}
              onChange={(e) => onSelectChapter(e.target.value)}
              className="rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#1A1520] px-3.5 py-2.5 text-sm text-[#231920] dark:text-[#F4EFF6] max-w-[260px]"
            >
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.title} ({ch.pages.length} págs.)
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            disabled={activeChapter.pages.length === 0}
            onClick={() => onReadFromPage(activeChapter.id, 0)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-4 h-4" />
            Leer en orden
          </button>
        </div>
      </div>

      {/* Inline Chapter Details */}
      <div className="rounded-2xl border border-[#EADFE4] dark:border-[#2D2436] bg-white dark:bg-[#1A1520] p-5 sm:p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label
              htmlFor="org-title"
              className="block text-xs font-medium text-[#6E5D66] dark:text-[#A596AE] mb-1.5"
            >
              Título
            </label>
            <input
              id="org-title"
              type="text"
              value={activeChapter.title}
              onChange={(e) => handleMetaField('title', e.target.value)}
              className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-[#FCF9FA] dark:bg-[#14101A] px-3 py-2 text-sm text-[#231920] dark:text-[#F4EFF6]"
            />
          </div>
          <div>
            <label
              htmlFor="org-subtitle"
              className="block text-xs font-medium text-[#6E5D66] dark:text-[#A596AE] mb-1.5"
            >
              Capítulo / Tomo
            </label>
            <input
              id="org-subtitle"
              type="text"
              value={activeChapter.subtitle}
              onChange={(e) => handleMetaField('subtitle', e.target.value)}
              className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-[#FCF9FA] dark:bg-[#14101A] px-3 py-2 text-sm text-[#231920] dark:text-[#F4EFF6]"
            />
          </div>
          <div>
            <label
              htmlFor="org-author"
              className="block text-xs font-medium text-[#6E5D66] dark:text-[#A596AE] mb-1.5"
            >
              Autor / Colección
            </label>
            <input
              id="org-author"
              type="text"
              value={activeChapter.author}
              onChange={(e) => handleMetaField('author', e.target.value)}
              className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-[#FCF9FA] dark:bg-[#14101A] px-3 py-2 text-sm text-[#231920] dark:text-[#F4EFF6]"
            />
          </div>
          <div>
            <label
              htmlFor="org-direction"
              className="block text-xs font-medium text-[#6E5D66] dark:text-[#A596AE] mb-1.5"
            >
              Sentido de lectura
            </label>
            <select
              id="org-direction"
              value={activeChapter.readingDirection}
              onChange={(e) =>
                handleMetaField('readingDirection', e.target.value)
              }
              className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-[#FCF9FA] dark:bg-[#14101A] px-3 py-2 text-sm text-[#231920] dark:text-[#F4EFF6]"
            >
              <option value="rtl">Derecha a izquierda (Manga)</option>
              <option value="ltr">Izquierda a derecha</option>
            </select>
          </div>
        </div>
      </div>

      {/* Reorder Actions Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-[#EAE0E5] dark:border-[#2B2233]">
        <div className="text-sm text-[#5E4E57] dark:text-[#B4A5BE] tabular-nums">
          <span className="font-medium text-[#231920] dark:text-[#F4EFF6]">
            {activeChapter.pages.length}
          </span>{' '}
          {activeChapter.pages.length === 1
            ? 'página en este capítulo'
            : 'páginas en este capítulo'}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenUpload(activeChapter.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#1A1520] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] transition-colors whitespace-nowrap shrink-0"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#C83E6B] dark:text-[#E56B94]" />
            Agregar páginas
          </button>
          <button
            type="button"
            onClick={handleNaturalSort}
            disabled={activeChapter.pages.length < 2}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#1A1520] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowDownAZ className="w-3.5 h-3.5" />
            Ordenar por nombre (1, 2, 10)
          </button>
          <button
            type="button"
            onClick={handleReverseOrder}
            disabled={activeChapter.pages.length < 2}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#1A1520] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2D] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            Invertir orden
          </button>
        </div>
      </div>

      {/* Draggable Thumbnail Grid */}
      {activeChapter.pages.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#1A1520] p-12 text-center bg-screentone">
          <p className="text-base font-medium text-[#231920] dark:text-[#F4EFF6]">
            Este capítulo no tiene páginas todavía
          </p>
          <button
            type="button"
            onClick={() => onOpenUpload(activeChapter.id)}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
            Añadir imágenes
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {activeChapter.pages.map((page, index) => {
            const isCover =
              !activeChapter.customCoverSrc &&
              (activeChapter.coverPageId === page.id ||
                (!activeChapter.coverPageId && index === 0));
            const isDropTarget =
              dragOverIndex === index && draggedIndex !== null && draggedIndex !== index;

            return (
              <div
                key={page.id}
                draggable
                onDragStart={(e) => {
                  setDraggedIndex(index);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(index));
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIndex(index);
                }}
                onDragLeave={() => {
                  if (dragOverIndex === index) setDragOverIndex(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedIndex !== null) {
                    handleMovePage(draggedIndex, index);
                  }
                  setDraggedIndex(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDraggedIndex(null);
                  setDragOverIndex(null);
                }}
                className={`group flex flex-col rounded-xl border bg-white dark:bg-[#1A1520] overflow-hidden transition-all ${
                  isDropTarget
                    ? 'border-[#C83E6B] dark:border-[#E56B94] ring-2 ring-[#C83E6B]/30 scale-[1.01]'
                    : draggedIndex === index
                      ? 'opacity-50 border-[#DFCFD6] dark:border-[#3A2E46]'
                      : 'border-[#EADFE4] dark:border-[#2D2436]'
                }`}
              >
                {/* Header bar with drag handle + page number */}
                <div className="flex items-center justify-between px-3 py-2 border-b border-[#F2E9ED] dark:border-[#281F30] cursor-grab active:cursor-grabbing">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#231920] dark:text-[#F4EFF6] tabular-nums">
                    <GripVertical className="w-3.5 h-3.5 text-[#9B8993] dark:text-[#7F708A]" />
                    <span>
                      Pág. {formatPageNumber(index, activeChapter.pages.length)}
                    </span>
                  </div>
                  {isCover && (
                    <span className="text-[11px] font-medium text-[#C83E6B] dark:text-[#E56B94]">
                      Portada
                    </span>
                  )}
                </div>

                {/* Clickable page preview */}
                <button
                  type="button"
                  onClick={() => onReadFromPage(activeChapter.id, index)}
                  title="Haz clic para abrir el lector en esta página"
                  className="relative aspect-[3/4] w-full overflow-hidden bg-[#F7F2F4] dark:bg-[#14101A]"
                >
                  <MangaImage
                    src={page.src}
                    alt={`Página ${index + 1} — ${page.name}`}
                    rotation={page.rotation}
                    className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                </button>

                {/* Filename + Quick Actions */}
                <div className="p-2.5 space-y-2">
                  <p
                    className="text-[11px] text-[#6E5D66] dark:text-[#A596AE] truncate"
                    title={page.name}
                  >
                    {page.name}
                  </p>

                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMovePage(index, index - 1)}
                        aria-label="Mover página hacia atrás"
                        title="Mover antes"
                        className="h-7 w-7 flex items-center justify-center rounded-lg text-[#5E4E57] dark:text-[#C0B2CA] hover:bg-[#FAF4F6] dark:hover:bg-[#261E2E] disabled:opacity-30"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === activeChapter.pages.length - 1}
                        onClick={() => handleMovePage(index, index + 1)}
                        aria-label="Mover página hacia adelante"
                        title="Mover después"
                        className="h-7 w-7 flex items-center justify-center rounded-lg text-[#5E4E57] dark:text-[#C0B2CA] hover:bg-[#FAF4F6] dark:hover:bg-[#261E2E] disabled:opacity-30"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleRotatePage(page.id)}
                        aria-label="Rotar página 90 grados"
                        title="Rotar 90°"
                        className="h-7 w-7 flex items-center justify-center rounded-lg text-[#5E4E57] dark:text-[#C0B2CA] hover:bg-[#FAF4F6] dark:hover:bg-[#261E2E]"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetCover(page.id)}
                        aria-label="Usar como portada"
                        title="Usar como portada"
                        className={`h-7 w-7 flex items-center justify-center rounded-lg transition-colors ${
                          isCover
                            ? 'text-[#C83E6B] dark:text-[#E56B94]'
                            : 'text-[#5E4E57] dark:text-[#C0B2CA] hover:bg-[#FAF4F6] dark:hover:bg-[#261E2E]'
                        }`}
                      >
                        <BookMarked className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(page.id)}
                        aria-label={
                          page.isFavorite
                            ? 'Quitar de escenas guardadas'
                            : 'Guardar escena favorita'
                        }
                        title={
                          page.isFavorite
                            ? 'Quitar de favoritos'
                            : 'Guardar escena'
                        }
                        className={`h-7 w-7 flex items-center justify-center rounded-lg transition-colors ${
                          page.isFavorite
                            ? 'text-[#C83E6B] dark:text-[#E56B94]'
                            : 'text-[#5E4E57] dark:text-[#C0B2CA] hover:bg-[#FAF4F6] dark:hover:bg-[#261E2E]'
                        }`}
                      >
                        <Heart
                          className="w-3.5 h-3.5"
                          fill={page.isFavorite ? 'currentColor' : 'none'}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemovePage(page.id)}
                        aria-label="Eliminar página"
                        title="Eliminar página"
                        className="h-7 w-7 flex items-center justify-center rounded-lg text-[#8D7B85] hover:text-[#B4234E] hover:bg-[#FDF2F5] dark:text-[#8E7E9A] dark:hover:text-[#F088AA] dark:hover:bg-[#2C1A23]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
