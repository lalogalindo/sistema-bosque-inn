const DATA_URL_REGEX = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export function normalizePlate(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Placa inválida');
  }
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (cleaned.length < 3 || cleaned.length > 15) {
    throw new Error('La placa debe tener entre 3 y 15 caracteres alfanuméricos.');
  }
  return cleaned;
}

/**
 * Masks a license plate for audit logs so complete plates are never logged.
 */
export function maskPlate(plate: string): string {
  if (!plate || plate.length <= 3) return '***';
  return `${'*'.repeat(Math.max(3, plate.length - 2))}${plate.slice(-2)}`;
}

function hasValidMagicBytes(mime: string, buf: Buffer): boolean {
  if (buf.length < 12) return false;
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

export function validateVehiclePhotoDataUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('Imagen de vehículo requerida.');
  }

  const trimmed = raw.trim();
  const match = DATA_URL_REGEX.exec(trimmed);
  if (!match) {
    throw new Error('Formato de imagen no permitido. Usa JPEG, PNG o WebP.');
  }

  const mime = match[1].toLowerCase();
  const base64Body = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('La imagen excede el tamaño máximo permitido (2 MB).');
  }

  if (!hasValidMagicBytes(mime, buffer)) {
    throw new Error('El contenido de la imagen no corresponde al formato declarado.');
  }

  const canonicalMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
  return `data:${canonicalMime};base64,${base64Body}`;
}
