function canUseDocument(): boolean {
  return typeof document !== 'undefined';
}

/**
 * Copia texto al portapapeles con fallback para navegadores sin Clipboard API.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!canUseDocument()) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
