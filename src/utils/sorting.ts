const naturalCollator =
  typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
    ? new Intl.Collator('es', {
        numeric: true,
        sensitivity: 'base',
      })
    : null;

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;

export function naturalCompare(a: string, b: string): number {
  const strA = String(a ?? '');
  const strB = String(b ?? '');
  if (naturalCollator) {
    return naturalCollator.compare(strA, strB);
  }
  return strA.localeCompare(strB, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

export function isImageFile(file: File): boolean {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) {
    return true;
  }
  return IMAGE_EXTENSIONS.test(file.name || '');
}

export function sortFilesNaturally(
  files: File[],
  descending = false
): File[] {
  const filtered = files.filter(isImageFile);
  return filtered.sort((a, b) => {
    const cmp = naturalCompare(a.name, b.name);
    return descending ? -cmp : cmp;
  });
}

export function formatDateEs(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

export function formatPageNumber(index: number, total: number): string {
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  const safeTotal = Number.isFinite(total) ? Math.max(1, Math.floor(total)) : 1;
  const pad = safeTotal >= 100 ? 3 : 2;
  return String(safeIndex + 1).padStart(pad, '0');
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
