import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

/**
 * true : connecté, false : AUCUNE connexion, null : on ne sait pas encore.
 * On ne bloque le client que sur un `false` certain, jamais sur un doute.
 */
export function isOnline(state: NetInfoState): boolean | null {
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === false) return false;
  if (state.isConnected === null) return null;
  return true;
}

export function useOnlineStatus(): boolean | null {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => setOnline(isOnline(state)));
    const appState = Platform.OS === 'ios' ? AppState.addEventListener('change', (state) => {
      // iOS peut manquer un changement de réseau pendant l'ouverture du Centre de contrôle.
      if (state === 'active') void NetInfo.refresh().catch(() => {});
    }) : undefined;
    return () => {
      unsubscribe();
      appState?.remove();
    };
  }, []);
  return online;
}

export async function currentOnlineStatus(): Promise<boolean | null> {
  return NetInfo.refresh().then(isOnline, () => null);
}

/** Appelle `onOffline` dès que le téléphone perd sa connexion. Renvoie la fonction de désabonnement. */
export function watchConnectionLoss(onOffline: () => void): () => void {
  return NetInfo.addEventListener((state) => {
    if (isOnline(state) === false) onOffline();
  });
}
