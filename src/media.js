/**
 * Comprime una imagen capturada o subida usando Canvas.
 * Devuelve dataURL comprimido para ver en grande y una miniatura ligera.
 */
export async function compressTaskPhoto(file) {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Por favor selecciona una imagen válida.');
  }

  const bitmap = await loadDrawableImage(file);
  try {
    const width = bitmap.width;
    const height = bitmap.height;

    const photoDataUrl = renderResizedJpeg(bitmap, width, height, 960, 0.72);
    const thumbDataUrl = renderResizedJpeg(bitmap, width, height, 220, 0.68);

    return {
      photoDataUrl,
      thumbDataUrl,
      capturedAt: new Date().toISOString(),
    };
  } finally {
    if (typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}

async function loadDrawableImage(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Respaldo con Image si el navegador no soporta imageOrientation
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la foto seleccionada.'));
    };
    img.src = url;
  });
}

function renderResizedJpeg(source, origW, origH, maxDim, quality) {
  const scale = Math.min(1, maxDim / Math.max(origW, origH));
  const targetW = Math.max(1, Math.round(origW * scale));
  const targetH = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0B0F17';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  return canvas.toDataURL('image/jpeg', quality);
}
