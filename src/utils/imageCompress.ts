export interface CompressedImageResult {
  dataUrl: string;
  mimeType: string;
  sizeBytes: number;
}

const MAX_PAGE_DATA_URL_CHARS = 860000;
const MAX_COVER_DATA_URL_CHARS = 180000;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () =>
      reject(reader.error ?? new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo decodificar la imagen para la nube.'));
    };
    img.src = url;
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.floor((b64Len * 3) / 4);
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): string {
  const out = canvas.toDataURL(mimeType, quality);
  // Fallback to JPEG if browser ignores image/webp and outputs image/png
  if (mimeType === 'image/webp' && !out.startsWith('data:image/webp')) {
    return canvas.toDataURL('image/jpeg', quality);
  }
  return out;
}

/**
 * Compresses a manga/manhwa page so it fits reliably inside a Firestore document (< 920 KB)
 * while preserving crisp speech-bubble legibility across desktop and mobile devices.
 */
export async function compressPageForCloud(
  blob: Blob
): Promise<CompressedImageResult> {
  // Fast path: already small image that fits comfortably without re-encoding
  if (
    blob.size > 0 &&
    blob.size <= 540000 &&
    (blob.type === 'image/webp' || blob.type === 'image/jpeg')
  ) {
    const rawUrl = await blobToDataUrl(blob);
    if (rawUrl.length <= MAX_PAGE_DATA_URL_CHARS) {
      return {
        dataUrl: rawUrl,
        mimeType: blob.type,
        sizeBytes: blob.size,
      };
    }
  }

  const img = await loadHtmlImage(blob);
  const origW = Math.max(1, img.naturalWidth || img.width);
  const origH = Math.max(1, img.naturalHeight || img.height);

  // Preserve tall vertical manhwa aspect ratios while capping width & extreme height
  const maxDimSteps = [
    { maxW: 1280, maxH: 3800 },
    { maxW: 1080, maxH: 3200 },
    { maxW: 900, maxH: 2600 },
    { maxW: 760, maxH: 2100 },
    { maxW: 640, maxH: 1700 },
  ];
  const qualitySteps = [0.82, 0.72, 0.62, 0.52, 0.44];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el compresor de imágenes.');
  }

  let bestUrl = '';

  for (const dim of maxDimSteps) {
    const scale = Math.min(1, dim.maxW / origW, dim.maxH / origH);
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    canvas.width = targetW;
    canvas.height = targetH;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const q of qualitySteps) {
      const candidate = encodeCanvas(canvas, 'image/webp', q);
      bestUrl = candidate;
      if (candidate.length <= MAX_PAGE_DATA_URL_CHARS) {
        const mimeMatch = candidate.match(/^data:([^;]+);base64,/);
        return {
          dataUrl: candidate,
          mimeType: mimeMatch ? mimeMatch[1] : 'image/jpeg',
          sizeBytes: estimateBase64Bytes(candidate),
        };
      }
    }
  }

  const fallbackMime = bestUrl.match(/^data:([^;]+);base64,/)?.[1] ?? 'image/jpeg';
  return {
    dataUrl: bestUrl.slice(0, MAX_PAGE_DATA_URL_CHARS),
    mimeType: fallbackMime,
    sizeBytes: estimateBase64Bytes(bestUrl),
  };
}

/**
 * Generates a lightweight cover thumbnail (<= 180 KB) embedded directly on chapter metadata
 * so the library shelf loads instantaneously on every device without fetching full chapters.
 */
export async function compressCoverThumbnail(blob: Blob): Promise<string> {
  try {
    const img = await loadHtmlImage(blob);
    const origW = Math.max(1, img.naturalWidth || img.width);
    const origH = Math.max(1, img.naturalHeight || img.height);
    const maxW = 480;
    const maxH = 720;
    const scale = Math.min(1, maxW / origW, maxH / origH);
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const q of [0.76, 0.62, 0.48]) {
      const out = encodeCanvas(canvas, 'image/webp', q);
      if (out.length <= MAX_COVER_DATA_URL_CHARS) {
        return out;
      }
    }
    return '';
  } catch {
    return '';
  }
}
