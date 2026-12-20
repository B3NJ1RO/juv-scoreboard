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

/**
 * Construye la URL pública del enlace de juego de un grupo (`/play/:token`).
 * Usa la URL configurada de la app o, en su defecto, el origen actual.
 */
export function buildPublicPlayUrl(input: {
  configuredUrl?: string | null;
  origin?: string | null;
  token: string;
}): string {
  const token = encodeURIComponent(input.token);
  const configured = (input.configuredUrl ?? '').trim();
  const origin = (input.origin ?? '').trim();
  const baseRaw = configured || origin;
  if (!baseRaw) return `/play/${token}`;

  if (/^https?:\/\//i.test(baseRaw)) {
    try {
      const parsed = new URL(baseRaw);
      parsed.hash = '';
      parsed.search = '';
      let basePath = parsed.pathname.replace(/\/+$/, '');
      if (basePath.endsWith('/display')) {
        basePath = basePath.slice(0, -'/display'.length);
      }
      parsed.pathname = `${basePath}/play/${token}`;
      return parsed.toString();
    } catch {
      // continúa con el fallback relativo
    }
  }

  const normalized = baseRaw.replace(/\/+$/, '');
  return `${normalized}/play/${token}`;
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
