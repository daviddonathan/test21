export type DesktopBridge = {
  isDesktop: true;
  keyFilePath: () => Promise<string>;
  openKeyFile: () => Promise<{ ok: boolean; path: string; error?: string }>;
  restartServer: () => Promise<{ ok: boolean; error?: string }>;
};

/** The Electron preload bridge, or null when running in a plain browser. */
export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as unknown as { openchatDesktop?: DesktopBridge }).openchatDesktop;
  return candidate && candidate.isDesktop ? candidate : null;
}
