import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  HardDrive,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { MangaChapter, StorageSummary } from '../types/manga';
import {
  exportLibraryBackup,
  formatBytesEs,
  getStorageSummary,
  importLibraryBackup,
  requestPersistentMemory,
} from '../storage/mangaDb';

interface MemoryModalProps {
  isOpen: boolean;
  chapters: MangaChapter[];
  onClose: () => void;
  onBackupImported: (importedChapters: MangaChapter[]) => void;
}

export function MemoryModal({
  isOpen,
  chapters,
  onClose,
  onBackupImported,
}: MemoryModalProps) {
  const [summary, setSummary] = useState<StorageSummary | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isRequestingPersist, setIsRequestingPersist] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMessage(null);
    setErrorMessage(null);
    let mounted = true;
    getStorageSummary(chapters).then((res) => {
      if (mounted) setSummary(res);
    });
    return () => {
      mounted = false;
    };
  }, [isOpen, chapters]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting && !isImporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isExporting, isImporting, onClose]);

  if (!isOpen) return null;

  const handleEnablePersistent = async () => {
    setIsRequestingPersist(true);
    setErrorMessage(null);
    try {
      const granted = await requestPersistentMemory();
      const refreshed = await getStorageSummary(chapters);
      setSummary(refreshed);
      if (granted || refreshed.isPersistent) {
        setStatusMessage(
          'Memoria persistente activada: el navegador protegerá tus archivos guardados.'
        );
      } else {
        setStatusMessage(
          'Tus archivos ya se guardan en IndexedDB. Para máxima seguridad, guarda también un respaldo descargable.'
        );
      }
    } finally {
      setIsRequestingPersist(false);
    }
  };

  const handleExport = async () => {
    setIsExporting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const blob = await exportLibraryBackup(chapters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `hanabira-respaldo-${dateStr}.hanabira.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusMessage(
        'Respaldo descargado con todos tus capítulos, orden e imágenes.'
      );
    } catch {
      setErrorMessage('No se pudo generar el archivo de respaldo.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportFile = async (file: File) => {
    setIsImporting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const imported = await importLibraryBackup(file);
      onBackupImported(imported);
      const refreshed = await getStorageSummary(imported);
      setSummary(refreshed);
      setStatusMessage(
        `Se restauraron ${imported.length} ${
          imported.length === 1 ? 'capítulo' : 'capítulos'
        } en la memoria local.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No se pudo importar el respaldo seleccionado.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const chapterStorageRows = chapters.map((ch) => {
    const bytes = ch.pages.reduce(
      (acc, p) => acc + (p.isStaticAsset ? 0 : (p.sizeBytes ?? 0)),
      0
    );
    const uploadedCount = ch.pages.filter((p) => !p.isStaticAsset).length;
    return { chapter: ch, bytes, uploadedCount };
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181016]/60 backdrop-blur-xs p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="memory-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isExporting && !isImporting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#1A1520] border border-[#EADFE4] dark:border-[#2D2436] shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#EFE6EA] dark:border-[#2D2436]">
          <div>
            <h2
              id="memory-modal-title"
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#231920] dark:text-[#F4EFF6]"
            >
              Memoria de archivos
            </h2>
            <p className="mt-0.5 text-sm text-[#6E5D66] dark:text-[#A596AE]">
              Tus imágenes subidas se guardan automáticamente en la memoria local del navegador.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar memoria"
            className="h-10 w-10 flex items-center justify-center rounded-xl text-[#6E5D66] hover:text-[#231920] hover:bg-[#FAF4F6] dark:text-[#A596AE] dark:hover:text-white dark:hover:bg-[#261E2E] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Storage Overview */}
          <div className="rounded-xl border border-[#EAE0E5] dark:border-[#2E2438] bg-[#FCF9FA] dark:bg-[#15101B] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-[#F6E8EE] dark:bg-[#2C1F31] text-[#C83E6B] dark:text-[#E56B94] flex items-center justify-center shrink-0">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#231920] dark:text-[#F4EFF6] tabular-nums">
                    {summary ? formatBytesEs(summary.totalBytes) : 'Calculando…'}{' '}
                    en archivos subidos
                  </p>
                  <p className="text-xs text-[#6E5D66] dark:text-[#A596AE] tabular-nums">
                    {summary
                      ? `${summary.uploadedPageCount} imágenes guardadas · ${summary.chapterCount} ${
                          summary.chapterCount === 1 ? 'capítulo' : 'capítulos'
                        }`
                      : 'Cargando resumen…'}
                    {summary?.quotaBytes
                      ? ` · Capacidad aprox. ${formatBytesEs(summary.quotaBytes)}`
                      : ''}
                  </p>
                </div>
              </div>

              {summary?.isPersistent ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2A6F4E] dark:text-[#7CD3A6]">
                  <ShieldCheck className="w-4 h-4" />
                  Protección persistente activa
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleEnablePersistent}
                  disabled={isRequestingPersist}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#221A2A] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#2C2235] transition-colors whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#C83E6B] dark:text-[#E56B94]" />
                  {isRequestingPersist
                    ? 'Activando…'
                    : 'Activar memoria persistente'}
                </button>
              )}
            </div>
          </div>

          {/* Per-chapter stored memory list */}
          {chapterStorageRows.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-medium text-[#6E5D66] dark:text-[#A596AE]">
                Archivos guardados por capítulo
              </h3>
              <div className="divide-y divide-[#F0E7EB] dark:divide-[#292033] rounded-xl border border-[#EAE0E5] dark:border-[#2E2438] overflow-hidden">
                {chapterStorageRows.map(({ chapter, bytes, uploadedCount }) => (
                  <div
                    key={chapter.id}
                    className="flex items-center justify-between gap-4 px-4 py-3 bg-white dark:bg-[#1A1520] text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#231920] dark:text-[#F4EFF6] truncate">
                        {chapter.title}
                      </p>
                      <p className="text-xs text-[#6E5D66] dark:text-[#A596AE] truncate tabular-nums">
                        {chapter.subtitle} · {chapter.pages.length}{' '}
                        {chapter.pages.length === 1 ? 'página' : 'páginas'}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-[#5E4E57] dark:text-[#B4A5BE] tabular-nums whitespace-nowrap shrink-0">
                      {uploadedCount > 0
                        ? formatBytesEs(bytes)
                        : 'Muestra integrada'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Portable Backup & Restore */}
          <div className="space-y-3 pt-2 border-t border-[#EFE6EA] dark:border-[#2D2436]">
            <div>
              <h3 className="text-sm font-semibold text-[#231920] dark:text-[#F4EFF6]">
                Respaldo portable entre dispositivos
              </h3>
              <p className="mt-0.5 text-xs text-[#6E5D66] dark:text-[#A596AE]">
                Descarga toda tu biblioteca (imágenes, orden y progreso) en un solo archivo para restaurarla en otro navegador o celular.
              </p>
            </div>

            <input
              ref={importInputRef}
              type="file"
              accept=".json,.hanabira.json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleImportFile(file);
                }
                e.target.value = '';
              }}
            />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isExporting || chapters.length === 0}
                onClick={handleExport}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-[#C83E6B] hover:bg-[#A92E57] text-white disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                {isExporting ? 'Generando respaldo…' : 'Exportar respaldo'}
              </button>

              <button
                type="button"
                disabled={isImporting}
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#DFCFD6] dark:border-[#3A2E46] bg-white dark:bg-[#221A2A] text-[#231920] dark:text-[#F4EFF6] hover:bg-[#FAF4F6] dark:hover:bg-[#2C2235] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" />
                {isImporting ? 'Restaurando…' : 'Importar respaldo'}
              </button>
            </div>
          </div>

          {statusMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-[#CBE4D6] dark:border-[#244A39] bg-[#F2FBF6] dark:bg-[#14271F] px-4 py-3 text-sm text-[#1E5C3E] dark:text-[#8BE0B5]">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-[#E7B5C4] dark:border-[#5D2A3C] bg-[#FDF2F5] dark:bg-[#2D1821] px-4 py-3 text-sm text-[#9A2148] dark:text-[#F7A8C2]"
            >
              {errorMessage}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-6 py-4 border-t border-[#EFE6EA] dark:border-[#2D2436] bg-[#FCF9FA] dark:bg-[#16111C]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-xl text-[#5B4B54] dark:text-[#C5B6CF] hover:bg-[#F3E9EE] dark:hover:bg-[#261E2E] transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
