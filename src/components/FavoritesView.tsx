import React from 'react';
import { BookOpen, Heart, Trash2 } from 'lucide-react';
import { FavoriteScene } from '../types/manga';
import { formatPageNumber } from '../utils/sorting';
import { MangaImage } from './MangaImage';

interface FavoritesViewProps {
  favorites: FavoriteScene[];
  onOpenScene: (chapterId: string, pageIndex: number) => void;
  onRemoveFavorite: (chapterId: string, pageId: string) => void;
  onBackToLibrary: () => void;
}

export function FavoritesView({
  favorites,
  onOpenScene,
  onRemoveFavorite,
  onBackToLibrary,
}: FavoritesViewProps) {
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-10 sm:py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#9F3258] dark:text-[#E56B94]">
            Colección personal
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-semibold tracking-tight text-[#231920] dark:text-[#F4EFF6]">
            Escenas guardadas
          </h1>
          <p className="mt-1 text-sm text-[#6E5D66] dark:text-[#A596AE]">
            Tus páginas y momentos favoritos marcados durante la lectura.
          </p>
        </div>

        <span className="text-sm text-[#6E5D66] dark:text-[#A596AE] tabular-nums">
          {favorites.length}{' '}
          {favorites.length === 1 ? 'escena guardada' : 'escenas guardadas'}
        </span>
      </div>

      {favorites.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#1A1520] p-12 text-center bg-screentone">
          <Heart className="w-8 h-8 mx-auto text-[#C83E6B] dark:text-[#E56B94] mb-3" />
          <h2 className="text-2xl font-semibold text-[#231920] dark:text-[#F4EFF6]">
            Aún no has guardado ninguna escena
          </h2>
          <p className="mt-2 text-sm text-[#6E5D66] dark:text-[#A596AE] max-w-md mx-auto">
            Mientras lees cualquier manga, pulsa el corazón en la barra superior para conservar aquí tus páginas favoritas.
          </p>
          <button
            type="button"
            onClick={onBackToLibrary}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors"
          >
            <BookOpen className="w-4 h-4" />
            Explorar biblioteca
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
          {favorites.map((item) => (
            <article
              key={`${item.chapterId}_${item.page.id}`}
              className="group flex flex-col rounded-2xl border border-[#EADFE4] dark:border-[#2D2436] bg-white dark:bg-[#1A1520] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => onOpenScene(item.chapterId, item.pageIndex)}
                className="relative aspect-[3/4] w-full overflow-hidden bg-[#F7F2F4] dark:bg-[#14101A]"
              >
                <MangaImage
                  src={item.page.src}
                  alt={`${item.chapterTitle} — Página ${item.pageIndex + 1}`}
                  rotation={item.page.rotation}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              </button>

              <div className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-editorial text-xl font-semibold text-[#231920] dark:text-[#F4EFF6] truncate">
                    {item.chapterTitle}
                  </h3>
                  <p className="text-xs text-[#6E5D66] dark:text-[#A596AE] truncate tabular-nums">
                    {item.chapterSubtitle} · Página{' '}
                    {formatPageNumber(item.pageIndex, item.totalPages)}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenScene(item.chapterId, item.pageIndex)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors whitespace-nowrap"
                  >
                    Abrir
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onRemoveFavorite(item.chapterId, item.page.id)
                    }
                    aria-label="Quitar de escenas guardadas"
                    title="Quitar de favoritos"
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-[#8D7B85] hover:text-[#B4234E] hover:bg-[#FDF2F5] dark:text-[#8E7E9A] dark:hover:text-[#F088AA] dark:hover:bg-[#2C1A23] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
