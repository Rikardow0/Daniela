import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpZA,
  FolderOpen,
  ImagePlus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { MangaChapter, ReadingDirection, ReadingMode } from '../types/manga';
import {
  formatPageNumber,
  naturalCompare,
  sortFilesNaturally,
} from '../utils/sorting';

interface UploadModalProps {
  isOpen: boolean;
  chapters: MangaChapter[];
  defaultTargetChapterId?: string | null;
  isCloudAdminReady?: boolean;
  uploadProgress?: { current: number; total: number; label: string } | null;
  onClose: () => void;
  onCreateChapter: (payload: {
    title: string;
    subtitle: string;
    author: string;
    readingDirection: ReadingDirection;
    readingMode: ReadingMode;
    files: File[];
    openImmediately: boolean;
  }) => Promise<void>;
  onAppendToChapter: (payload: {
    chapterId: string;
    files: File[];
    openImmediately: boolean;
  }) => Promise<void>;
}

interface QueuedFile {
  id: string;
  file: File;
  previewUrl: string;
}

export function UploadModal({
  isOpen,
  chapters,
  defaultTargetChapterId,
  isCloudAdminReady = false,
  uploadProgress = null,
  onClose,
  onCreateChapter,
  onAppendToChapter,
}: UploadModalProps) {
  const [destination, setDestination] = useState<'new' | 'existing'>(
    defaultTargetChapterId ? 'existing' : 'new'
  );
  const [targetChapterId, setTargetChapterId] = useState<string>(
    defaultTargetChapterId ?? chapters[0]?.id ?? ''
  );
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('Capítulo 01');
  const [author, setAuthor] = useState('');
  const [readingDirection, setReadingDirection] =
    useState<ReadingDirection>('rtl');
  const [readingMode, setReadingMode] = useState<ReadingMode>('single');
  const [descendingOrder, setDescendingOrder] = useState(false);
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const queuedFilesRef = useRef<QueuedFile[]>([]);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    queuedFilesRef.current = queuedFiles;
  }, [queuedFiles]);

  // Revoke remaining preview URLs only when UploadModal unmounts
  useEffect(() => {
    return () => {
      queuedFilesRef.current.forEach((item) =>
        URL.revokeObjectURL(item.previewUrl)
      );
    };
  }, []);

  // Reset modal destination only when opening (not when chapters array updates)
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (defaultTargetChapterId) {
        setDestination('existing');
        setTargetChapterId(defaultTargetChapterId);
      } else {
        setDestination('new');
        setTargetChapterId(chapters[0]?.id ?? '');
      }
      setErrorMsg(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, defaultTargetChapterId, chapters]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isSaving, onClose]);

  const sortedQueue = useMemo(() => {
    return [...queuedFiles].sort((a, b) => {
      const cmp = naturalCompare(a.file.name, b.file.name);
      return descendingOrder ? -cmp : cmp;
    });
  }, [queuedFiles, descendingOrder]);

  if (!isOpen) return null;

  const addIncomingFiles = (incoming: FileList | File[]) => {
    setErrorMsg(null);
    const list = Array.from(incoming);
    const valid = sortFilesNaturally(list, false);

    if (valid.length === 0) {
      setErrorMsg(
        'No se detectaron imágenes válidas. Usa archivos JPG, PNG, WEBP, AVIF o GIF.'
      );
      return;
    }

    const newItems: QueuedFile[] = valid.map((file, idx) => ({
      id: `${file.name}_${file.size}_${Date.now()}_${idx}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    setQueuedFiles((prev) => [...prev, ...newItems]);

    // Suggest a clean title from folder name if empty
    if (!title.trim() && destination === 'new') {
      const firstWithPath = valid[0] as File & { webkitRelativePath?: string };
      if (firstWithPath.webkitRelativePath) {
        const folderName = firstWithPath.webkitRelativePath.split('/')[0];
        if (folderName) {
          setTitle(folderName.replace(/[_-]+/g, ' ').trim());
        }
      }
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addIncomingFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveQueued = (id: string) => {
    setQueuedFiles((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
  };

  const handleClearQueue = () => {
    queuedFiles.forEach((q) => URL.revokeObjectURL(q.previewUrl));
    setQueuedFiles([]);
  };

  const handleSubmit = async (openImmediately: boolean) => {
    if (sortedQueue.length === 0) {
      setErrorMsg('Agrega al menos una página de manga para continuar.');
      return;
    }

    if (destination === 'existing' && !targetChapterId) {
      setErrorMsg('Selecciona un capítulo existente o crea uno nuevo.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);

    try {
      const orderedFiles = sortedQueue.map((item) => item.file);

      if (destination === 'new') {
        const cleanTitle =
          title.trim() || `Mi Manga (${orderedFiles.length} págs.)`;
        await onCreateChapter({
          title: cleanTitle,
          subtitle: subtitle.trim() || 'Capítulo 01',
          author: author.trim() || 'Colección personal',
          readingDirection,
          readingMode,
          files: orderedFiles,
          openImmediately,
        });
      } else {
        await onAppendToChapter({
          chapterId: targetChapterId,
          files: orderedFiles,
          openImmediately,
        });
      }

      handleClearQueue();
      setTitle('');
      setSubtitle('Capítulo 01');
      setAuthor('');
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Ocurrió un problema al guardar las páginas en la memoria local. Inténtalo de nuevo.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181016]/60 backdrop-blur-xs p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#1A1520] border border-[#EADFE4] dark:border-[#2D2436] shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#EFE6EA] dark:border-[#2D2436]">
          <div>
            <h2
              id="upload-modal-title"
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#231920] dark:text-[#F4EFF6]"
            >
              Subir páginas de manga
            </h2>
            <p className="mt-0.5 text-sm text-[#6E5D66] dark:text-[#A596AE]">
              {isCloudAdminReady
                ? 'Las imágenes se ordenan automáticamente (01, 02, 10…) y se publican en la nube para todos los dispositivos.'
                : 'Las imágenes se ordenan automáticamente por número (01, 02, 10…) y se guardan en tu dispositivo.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Cerrar ventana"
            className="h-10 w-10 flex items-center justify-center rounded-xl text-[#6E5D66] hover:text-[#231920] hover:bg-[#FAF4F6] dark:text-[#A596AE] dark:hover:text-white dark:hover:bg-[#261E2E] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Destination segmented control */}
          {chapters.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F6EEF1] dark:bg-[#251D2C]">
                <button
                  type="button"
                  onClick={() => setDestination('new')}
                  className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    destination === 'new'
                      ? 'bg-white dark:bg-[#35293F] text-[#231920] dark:text-white shadow-xs'
                      : 'text-[#6E5D66] dark:text-[#A596AE] hover:text-[#231920] dark:hover:text-white'
                  }`}
                >
                  Nuevo capítulo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDestination('existing');
                    if (
                      !targetChapterId ||
                      !chapters.some((c) => c.id === targetChapterId)
                    ) {
                      setTargetChapterId(chapters[0]?.id ?? '');
                    }
                  }}
                  className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    destination === 'existing'
                      ? 'bg-white dark:bg-[#35293F] text-[#231920] dark:text-white shadow-xs'
                      : 'text-[#6E5D66] dark:text-[#A596AE] hover:text-[#231920] dark:hover:text-white'
                  }`}
                >
                  Agregar a existente
                </button>
              </div>
              <span className="text-xs text-[#6E5D66] dark:text-[#A596AE]">
                JPG · PNG · WEBP · AVIF · GIF
              </span>
            </div>
          )}

          {/* Drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setIsDragging(false);
              }
            }}
            onDrop={handleDrop}
            className={`relative rounded-xl border-2 border-dashed p-7 text-center transition-colors bg-screentone ${
              isDragging
                ? 'border-[#C83E6B] bg-[#FBF0F4] dark:border-[#E56B94] dark:bg-[#2B1D2B]'
                : 'border-[#DFCFD6] dark:border-[#3A2E46] bg-[#FCF9FA] dark:bg-[#15101B]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addIncomingFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              accept="image/*"
              multiple
              webkitdirectory=""
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addIncomingFiles(e.target.files);
                e.target.value = '';
              }}
            />

            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F6E8EE] dark:bg-[#2E2133] text-[#C83E6B] dark:text-[#E56B94]">
              <Upload className="w-5 h-5" />
            </div>

            <p className="text-base font-medium text-[#231920] dark:text-[#F4EFF6]">
              Arrastra tus páginas de manga aquí
            </p>
            <p className="mt-1 text-sm text-[#6E5D66] dark:text-[#A596AE]">
              Puedes subir varias imágenes a la vez o importar una carpeta completa
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white transition-colors whitespace-nowrap shrink-0"
              >
                <ImagePlus className="w-4 h-4" />
                Seleccionar imágenes
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#221A2A] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#2C2235] transition-colors whitespace-nowrap shrink-0"
              >
                <FolderOpen className="w-4 h-4" />
                Importar carpeta
              </button>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[#E7B5C4] dark:border-[#5D2A3C] bg-[#FDF2F5] dark:bg-[#2D1821] px-4 py-3 text-sm text-[#9A2148] dark:text-[#F7A8C2]"
            >
              {errorMsg}
            </div>
          )}

          {/* Metadata form */}
          {destination === 'new' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="manga-title"
                  className="block text-xs font-medium text-[#5B4B54] dark:text-[#B9AAC2] mb-1.5"
                >
                  Título del manga
                </label>
                <input
                  id="manga-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Cartas de Primavera"
                  className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#14101A] px-3.5 py-2.5 text-sm text-[#231920] dark:text-[#F4EFF6] placeholder:text-[#9D8D96] dark:placeholder:text-[#6B5D75]"
                />
              </div>

              <div>
                <label
                  htmlFor="manga-subtitle"
                  className="block text-xs font-medium text-[#5B4B54] dark:text-[#B9AAC2] mb-1.5"
                >
                  Capítulo o tomo
                </label>
                <input
                  id="manga-subtitle"
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Capítulo 01"
                  className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#14101A] px-3.5 py-2.5 text-sm text-[#231920] dark:text-[#F4EFF6]"
                />
              </div>

              <div>
                <label
                  htmlFor="manga-author"
                  className="block text-xs font-medium text-[#5B4B54] dark:text-[#B9AAC2] mb-1.5"
                >
                  Autor / Círculo (opcional)
                </label>
                <input
                  id="manga-author"
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Ej. Colección personal"
                  className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#14101A] px-3.5 py-2.5 text-sm text-[#231920] dark:text-[#F4EFF6]"
                />
              </div>

              <div>
                <label
                  htmlFor="manga-direction"
                  className="block text-xs font-medium text-[#5B4B54] dark:text-[#B9AAC2] mb-1.5"
                >
                  Sentido de lectura
                </label>
                <select
                  id="manga-direction"
                  value={readingDirection}
                  onChange={(e) =>
                    setReadingDirection(e.target.value as ReadingDirection)
                  }
                  className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#14101A] px-3.5 py-2.5 text-sm text-[#231920] dark:text-[#F4EFF6]"
                >
                  <option value="rtl">Derecha a izquierda (Manga japonés)</option>
                  <option value="ltr">Izquierda a derecha (Occidental)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="manga-mode"
                  className="block text-xs font-medium text-[#5B4B54] dark:text-[#B9AAC2] mb-1.5"
                >
                  Formato de lectura inicial
                </label>
                <select
                  id="manga-mode"
                  value={readingMode}
                  onChange={(e) =>
                    setReadingMode(e.target.value as ReadingMode)
                  }
                  className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#14101A] px-3.5 py-2.5 text-sm text-[#231920] dark:text-[#F4EFF6]"
                >
                  <option value="single">Página única</option>
                  <option value="double">Doble página (Tomo abierto)</option>
                  <option value="vertical">Cascada vertical (Webtoon)</option>
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="existing-chapter-select"
                className="block text-xs font-medium text-[#5B4B54] dark:text-[#B9AAC2] mb-1.5"
              >
                Elegir capítulo de destino
              </label>
              <select
                id="existing-chapter-select"
                value={targetChapterId}
                onChange={(e) => setTargetChapterId(e.target.value)}
                className="w-full rounded-xl border border-[#E2D4DA] dark:border-[#34293F] bg-white dark:bg-[#14101A] px-3.5 py-2.5 text-sm text-[#231920] dark:text-[#F4EFF6]"
              >
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title} — {ch.subtitle} ({ch.pages.length} págs.)
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Queued thumbnails preview */}
          {sortedQueue.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-[#EFE6EA] dark:border-[#2D2436]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-medium text-[#231920] dark:text-[#F4EFF6] tabular-nums">
                  {sortedQueue.length}{' '}
                  {sortedQueue.length === 1
                    ? 'página lista'
                    : 'páginas ordenadas'}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDescendingOrder((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2D4DA] dark:border-[#34293F] text-[#4E3F48] dark:text-[#D5C9DD] hover:bg-[#FAF4F6] dark:hover:bg-[#251D2C] transition-colors whitespace-nowrap shrink-0"
                  >
                    {descendingOrder ? (
                      <>
                        <ArrowUpZA className="w-3.5 h-3.5" />
                        Orden inverso (Z → A)
                      </>
                    ) : (
                      <>
                        <ArrowDownAZ className="w-3.5 h-3.5" />
                        Orden natural (A → Z)
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearQueue}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg text-[#9A2148] dark:text-[#F088AA] hover:bg-[#FDF2F5] dark:hover:bg-[#2C1A23] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Limpiar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5 max-h-56 overflow-y-auto pr-1">
                {sortedQueue.map((item, index) => (
                  <div
                    key={item.id}
                    className="group relative rounded-lg overflow-hidden border border-[#EAE0E5] dark:border-[#32273C] bg-[#F7F2F4] dark:bg-[#15101B]"
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden">
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="px-2 py-1 flex items-center justify-between gap-1 text-[11px] text-[#5B4B54] dark:text-[#B9AAC2]">
                      <span className="font-semibold tabular-nums">
                        {formatPageNumber(index, sortedQueue.length)}
                      </span>
                      <span className="truncate" title={item.file.name}>
                        {item.file.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveQueued(item.id)}
                      aria-label={`Quitar ${item.file.name}`}
                      className="absolute top-1.5 right-1.5 h-6 w-6 flex items-center justify-center rounded-md bg-[#181016]/75 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#EFE6EA] dark:border-[#2D2436] bg-[#FCF9FA] dark:bg-[#16111C] space-y-3">
          {isSaving && uploadProgress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#231920] dark:text-[#F4EFF6]">
                  {uploadProgress.label}
                </span>
                <span className="tabular-nums font-semibold text-[#C83E6B] dark:text-[#E56B94]">
                  {uploadProgress.total > 0
                    ? `${Math.round(
                        (uploadProgress.current / uploadProgress.total) * 100
                      )}%`
                    : '…'}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#EFE3E8] dark:bg-[#292032] overflow-hidden">
                <div
                  className="h-full bg-[#C83E6B] dark:bg-[#E56B94] transition-all duration-200"
                  style={{
                    width: `${
                      uploadProgress.total > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (uploadProgress.current / uploadProgress.total) *
                                100
                            )
                          )
                        : 12
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2.5 text-sm font-medium rounded-xl text-[#5B4B54] dark:text-[#C5B6CF] hover:bg-[#F3E9EE] dark:hover:bg-[#261E2E] transition-colors whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isSaving || sortedQueue.length === 0}
              onClick={() => handleSubmit(false)}
              className="px-4 py-2.5 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#221A2A] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#2C2235] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {isSaving ? 'Subiendo…' : 'Guardar y organizar'}
            </button>
            <button
              type="button"
              disabled={isSaving || sortedQueue.length === 0}
              onClick={() => handleSubmit(true)}
              className="px-5 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {isSaving ? 'Publicando…' : 'Guardar y leer ahora'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
