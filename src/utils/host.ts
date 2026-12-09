/**
 * Where the app is running. Some hosts (for example a sandboxed preview frame
 * such as a Claude artifact) never allow the camera or microphone; there the
 * app goes straight to touch / mouse mode instead of showing a permission error.
 */
type PolicyDoc = Document & {
  permissionsPolicy?: { allowsFeature(f: string): boolean };
  featurePolicy?: { allowsFeature(f: string): boolean };
};

export function cameraBlockedByHost(): boolean {
  const d = document as PolicyDoc;
  const policy = d.permissionsPolicy ?? d.featurePolicy;
  try {
    if (policy && !policy.allowsFeature('camera')) return true;
  } catch {
    /* ignore */
  }
  return !window.isSecureContext && location.hostname !== 'localhost';
}

export const inFrame = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

interface DownloadsNS {
  save(r: { filename: string; data: Blob }): Promise<{ status: string }>;
}
type ClaudeWindow = Window & { claude?: { use(name: string): Promise<unknown> } };

let downloadsPromise: Promise<DownloadsNS | null> | null = null;
function hostDownloads(): Promise<DownloadsNS | null> {
  const w = window as ClaudeWindow;
  if (!w.claude?.use) return Promise.resolve(null);
  downloadsPromise ??= w.claude.use('downloads').then((d) => (d as DownloadsNS) ?? null).catch(() => null);
  return downloadsPromise;
}

/** Save a file: via the host's download capability when embedded, else a normal browser download. */
export async function saveFile(blob: Blob, filename: string): Promise<'saved' | 'declined' | 'failed'> {
  const host = await hostDownloads();
  if (host) {
    try {
      await host.save({ filename, data: blob });
      return 'saved';
    } catch (e) {
      return (e as { code?: string })?.code === 'declined' ? 'declined' : 'failed';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'saved';
}

/** Warm up the host capability lookup so the first Save click is instant. */
export function prepareSaving() {
  void hostDownloads();
}
