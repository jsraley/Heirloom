/**
 * Getting a link or a picture out of the game, with whatever the browser has:
 * the share sheet, then the clipboard or a download.
 */

/** The parts of `navigator` used here, all optional. */
export interface ShareTarget {
  share?(data: ShareData): Promise<void>;
  canShare?(data: ShareData): boolean;
  clipboard?: { writeText(text: string): Promise<void> };
}

/** 'manual' means nothing worked: show the link so the player can copy it. */
export type LinkOutcome = 'shared' | 'copied' | 'cancelled' | 'manual';

/** The player closed the share sheet; that is not a failure to work around. */
const wasCancelled = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';

export async function shareLink(
  target: ShareTarget,
  data: { title: string; text: string; url: string },
): Promise<LinkOutcome> {
  if (target.share) {
    try {
      // Called before any await, while the tap still allows it.
      await target.share(data);
      return 'shared';
    } catch (error) {
      if (wasCancelled(error)) return 'cancelled';
    }
  }
  try {
    if (target.clipboard) {
      await target.clipboard.writeText(data.url);
      return 'copied';
    }
  } catch {
    // Refused (no permission, or not a secure page).
  }
  return 'manual';
}

/**
 * 'needs-tap': the browser refused because the tap that asked was used up while
 * the picture was made (Safari). Sharing has to wait for another tap.
 */
export type FileOutcome = 'shared' | 'downloaded' | 'cancelled' | 'needs-tap';

const wasRefused = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'name' in error &&
  error.name === 'NotAllowedError';

export async function shareFile(
  target: ShareTarget,
  file: File,
  download: (file: File) => void,
): Promise<FileOutcome> {
  const data = { files: [file] };
  if (target.share && target.canShare?.(data)) {
    try {
      await target.share(data);
      return 'shared';
    } catch (error) {
      if (wasCancelled(error)) return 'cancelled';
      if (wasRefused(error)) return 'needs-tap';
    }
  }
  download(file);
  return 'downloaded';
}
