import { describe, expect, it, vi } from 'vitest';
import { shareFile, shareLink } from './shareMethod';

const data = { title: 't', text: 'x', url: 'https://example.test/#c=a' };
const failure = (name: string) => Object.assign(new Error(name), { name });

describe('shareLink', () => {
  it('uses the share sheet first', async () => {
    const writeText = vi.fn();
    expect(await shareLink({ share: async () => {}, clipboard: { writeText } }, data)).toBe(
      'shared',
    );
    expect(writeText).not.toHaveBeenCalled();
  });

  it('does not copy behind the back of a player who cancelled', async () => {
    const writeText = vi.fn();
    const share = vi.fn().mockRejectedValue(failure('AbortError'));
    expect(await shareLink({ share, clipboard: { writeText } }, data)).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies when sharing fails, and otherwise leaves it to the player', async () => {
    const share = vi.fn().mockRejectedValue(failure('NotAllowedError'));
    const writeText = vi.fn(async () => {});
    expect(await shareLink({ share, clipboard: { writeText } }, data)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(data.url);
    expect(await shareLink({}, data)).toBe('manual');
  });
});

describe('shareFile', () => {
  const file = { name: 'a.png' } as File;

  it('downloads where files cannot be shared', async () => {
    const download = vi.fn();
    const share = vi.fn();
    expect(await shareFile({ share, canShare: () => false }, file, download)).toBe('downloaded');
    expect(share).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledWith(file);
  });

  it('downloads when the share sheet fails, but not when cancelled or refused', async () => {
    const download = vi.fn();
    const share = vi.fn().mockRejectedValueOnce(failure('AbortError'));
    const target = { share, canShare: () => true };
    expect(await shareFile(target, file, download)).toBe('cancelled');
    // Refused: the tap was used up while the picture was made. Ask for another.
    share.mockRejectedValueOnce(failure('NotAllowedError'));
    expect(await shareFile(target, file, download)).toBe('needs-tap');
    expect(download).not.toHaveBeenCalled();
    share.mockRejectedValueOnce(failure('DataError'));
    expect(await shareFile(target, file, download)).toBe('downloaded');
    expect(download).toHaveBeenCalledTimes(1);
  });
});
