const ALLOWED_RASTER_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_RASTER_EXT_RE = /\.(?:jpe?g|png|webp)$/i;

const BASE64_RASTER_DATA_URI_RE =
  /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

const SAFE_LOCAL_ASSET_PATH_RE =
  /^\/(?:src\/assets\/images|assets)\/[A-Za-z0-9_./-]+$/;

function renderScaledDataUrl(
  img: HTMLImageElement,
  maxWidth: number,
  quality: number
): string {
  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar kanvas.');
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const webpDataUrl = canvas.toDataURL('image/webp', quality);
  if (webpDataUrl.startsWith('data:image/webp;base64,')) {
    return webpDataUrl;
  }
  return canvas.toDataURL('image/jpeg', quality);
}

export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 720,
  quality = 0.72,
  maxDataUrlChars?: number
): Promise<string> {
  const mime = String(file.type || '').toLowerCase();
  const hasAllowedExt = ALLOWED_RASTER_EXT_RE.test(String(file.name || ''));
  if (!ALLOWED_RASTER_MIME_TYPES.has(mime) && !(mime === '' && hasAllowedExt)) {
    throw new Error('Pilih file gambar JPG, PNG, atau WebP.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format gambar tidak dapat dimuat.'));
    el.src = rawDataUrl;
  });

  let result = renderScaledDataUrl(img, maxWidth, quality);
  if (maxDataUrlChars && result.length > maxDataUrlChars) {
    const steps: Array<[number, number]> = [
      [Math.min(maxWidth, 560), Math.min(quality, 0.68)],
      [Math.min(maxWidth, 480), Math.min(quality, 0.62)],
      [Math.min(maxWidth, 400), Math.min(quality, 0.56)],
      [Math.min(maxWidth, 320), 0.5],
      [256, 0.44],
    ];
    for (const [w, q] of steps) {
      result = renderScaledDataUrl(img, w, q);
      if (result.length <= maxDataUrlChars) break;
    }
    if (result.length > maxDataUrlChars) {
      throw new Error('Ukuran foto terlalu besar setelah dikompresi. Coba pilih foto lain.');
    }
  }
  return result;
}

export function isValidUploadedPhoto(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 1_200_000) return false;
  if (BASE64_RASTER_DATA_URI_RE.test(trimmed)) {
    return true;
  }
  if (SAFE_LOCAL_ASSET_PATH_RE.test(trimmed) && !trimmed.includes('..')) {
    return true;
  }
  return false;
}
