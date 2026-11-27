import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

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
  useEffect(() => NetInfo.addEventListener((state) => setOnline(isOnline(state))), []);
  return online;
}

export async function currentOnlineStatus(): Promise<boolean | null> {
  return isOnline(await NetInfo.fetch());
}

/** Appelle `onOffline` dès que le téléphone perd sa connexion. Renvoie la fonction de désabonnement. */
export function watchConnectionLoss(onOffline: () => void): () => void {
  return NetInfo.addEventListener((state) => {
    if (isOnline(state) === false) onOffline();
  });
}
