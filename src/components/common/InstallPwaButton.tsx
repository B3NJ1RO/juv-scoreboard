import React, { useEffect, useState } from 'react';
import { Button } from '@/components/common/Button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
  if (mediaQuery?.matches) return true;
  return Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
}

/**
 * Muestra el botón de instalación PWA cuando el navegador expone
 * `beforeinstallprompt`. Si la app ya está instalada o el navegador no
 * soporta instalación programática (p. ej. iOS), no se muestra.
 */
export const InstallPwaButton: React.FC<{ className?: string }> = ({
  className = '',
}) => {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(isStandaloneDisplay);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (installed || !deferredPrompt) return null;

  const handleInstall = async () => {
    const promptEvent = deferredPrompt;
    setDeferredPrompt(null);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      }
    } catch {
      // El navegador rechazó el prompt; el usuario puede reintentarlo luego.
    }
  };

  return (
    <Button
      variant="secondary"
      size="sm"
      className={`min-h-11 ${className}`}
      onClick={() => void handleInstall()}
      title="Instalar Scoreboard Juvenil como aplicación"
    >
      <span aria-hidden="true">📲</span>
      <span>Instalar app</span>
    </Button>
  );
};
