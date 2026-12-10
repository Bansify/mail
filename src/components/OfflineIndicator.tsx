import React, { useEffect, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC<{ onReconnect?: () => void }> = ({ onReconnect }) => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        onReconnect?.();
      }
    };
    const handleOffline = () => {
      wasOfflineRef.current = true;
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [onReconnect]);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 left-4 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant/60 shadow-xl text-xs select-none animate-in fade-in slide-in-from-bottom-2"
    >
      <WifiOff className="w-4 h-4 text-card-peach" />
      <span>You're offline. Mail will load again when you reconnect.</span>
    </div>
  );
};
