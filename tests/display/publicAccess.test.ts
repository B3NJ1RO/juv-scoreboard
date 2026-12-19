import { describe, expect, it } from 'vitest';
import {
  buildPublicDisplayUrl,
  isLocalhostUrl,
} from '@/utils/publicAccess';

describe('Enlace público de proyección para observadores', () => {
  it('usa la URL pública configurada y asegura el sufijo /display', () => {
    expect(
      buildPublicDisplayUrl({
        configuredUrl: 'https://scoreboard.ejemplo.com',
        origin: 'http://localhost:3000',
      })
    ).toBe('https://scoreboard.ejemplo.com/display');

    expect(
      buildPublicDisplayUrl({
        configuredUrl: 'https://scoreboard.ejemplo.com/display/',
      })
    ).toBe('https://scoreboard.ejemplo.com/display');

    expect(
      buildPublicDisplayUrl({
        configuredUrl: 'https://scoreboard.ejemplo.com/app?foo=1#bar',
      })
    ).toBe('https://scoreboard.ejemplo.com/app/display');
  });

  it('cae al origen actual cuando no hay URL pública configurada', () => {
    expect(
      buildPublicDisplayUrl({
        configuredUrl: null,
        origin: 'https://evento.ejemplo.com',
      })
    ).toBe('https://evento.ejemplo.com/display');
    expect(buildPublicDisplayUrl({ origin: 'http://localhost:3000/' })).toBe(
      'http://localhost:3000/display'
    );
    expect(buildPublicDisplayUrl({})).toBe('/display');
  });

  it('detecta URLs locales para advertir que el QR no funciona en celulares', () => {
    expect(isLocalhostUrl('http://localhost:3000/display')).toBe(true);
    expect(isLocalhostUrl('http://127.0.0.1:3000/display')).toBe(true);
    expect(isLocalhostUrl('http://[::1]:3000/display')).toBe(true);
    expect(isLocalhostUrl('https://scoreboard.ejemplo.com/display')).toBe(false);
  });
});
