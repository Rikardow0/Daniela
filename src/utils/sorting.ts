const naturalCollator = new Intl.Collator('es', {
  numeric: true,
  sensitivity: 'base',
});

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;

export function naturalCompare(a: string, b: string): number {
  return naturalCollator.compare(a, b);
}

export function isImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) {
    return true;
  }
  return IMAGE_EXTENSIONS.test(file.name);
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
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

export function formatPageNumber(index: number, total: number): string {
  const pad = total >= 100 ? 3 : 2;
  return String(index + 1).padStart(pad, '0');
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
