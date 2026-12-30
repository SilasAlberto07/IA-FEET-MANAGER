import { useSyncExternalStore } from 'react';

interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
/** ready: o navegador oferece instalar. ios: só pelo menu Compartilhar. installed: já está aberto como app. manual: pelo menu do navegador. */
export type InstallState = 'ready' | 'ios' | 'installed' | 'manual';

let prompt: InstallPrompt | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((run) => run());

const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const read = (): InstallState => (justInstalled || isStandalone() ? 'installed' : prompt ? 'ready' : isIos ? 'ios' : 'manual');

/** Chamar antes de desenhar a tela: o navegador avisa uma única vez, logo no início. */
export function setupInstall() {
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); prompt = event as InstallPrompt; changed(); });
  window.addEventListener('appinstalled', () => { prompt = null; justInstalled = true; changed(); });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}
export const useInstall = () => useSyncExternalStore((run) => { listeners.add(run); return () => listeners.delete(run); }, read);
export async function install() {
  const current = prompt;
  if (!current) return;
  prompt = null; // cada convite do navegador só pode ser usado uma vez
  await current.prompt();
  await current.userChoice;
  changed();
}
