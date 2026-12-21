/**
 * Dynamically loads tesseract.js only when OCR is actually triggered,
 * keeping the main bundle lightweight.
 */
export async function readPlateFromImageDataUrl(photoDataUrl: string): Promise<string> {
  const { default: Tesseract } = await import('tesseract.js');
  const { data } = await Tesseract.recognize(photoDataUrl, 'eng', {
    logger: () => {},
  });

  const raw = (data?.text ?? '').toUpperCase();
  const cleaned = raw.replace(/[^A-Z0-9]/g, ' ');

  const candidates = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 5 && t.length <= 8);

  candidates.sort((a, b) => b.length - a.length);

  return candidates[0] ?? '';
}
