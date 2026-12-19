/**
 * Construye la URL pública y reutilizable de proyección (`/display`).
 * Si no hay URL pública configurada, usa el origen actual de la app.
 */
export function buildPublicDisplayUrl(input: {
  configuredUrl?: string | null;
  origin?: string | null;
}): string {
  const configured = (input.configuredUrl ?? '').trim();
  const baseRaw = configured || (input.origin ?? '').trim();

  if (!baseRaw) return '/display';

  let normalized = baseRaw.replace(/\/+$/, '');
  const suffix = '/display';

  try {
    const parsed = new URL(normalized);
    parsed.hash = '';
    parsed.search = '';
    normalized = parsed.toString().replace(/\/+$/, '');
    if (!normalized.endsWith(suffix)) {
      normalized = `${normalized}${suffix}`;
    }
    return normalized;
  } catch {
    // Fallback para URLs relativas
    normalized = baseRaw.replace(/\/+$/, '');
    if (!normalized.endsWith(suffix)) {
      normalized = `${normalized}${suffix}`;
    }
    return normalized;
  }
}

export function isLocalhostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1' ||
      parsed.hostname === '[::1]'
    );
  } catch {
    return /localhost|127\.0\.0\.1/i.test(url);
  }
}
