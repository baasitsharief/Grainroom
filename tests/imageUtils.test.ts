import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodeImageBitmap,
  defaultExportBaseName,
  sanitizeExportFileName,
} from '../src/lib/imageUtils';

function fakeBitmap(width = 640, height = 480): ImageBitmap {
  return {
    width,
    height,
    close: vi.fn(),
  } as unknown as ImageBitmap;
}

describe('decodeImageBitmap', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('retries with a buffered Blob when the initial content handle fails', async () => {
    const expected = fakeBitmap();
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Unreadable handle', 'NotReadableError'))
      .mockResolvedValueOnce(expected);
    vi.stubGlobal('createImageBitmap', createMock);

    const file = new File(['abc'], '36.jpg', { type: 'image/jpeg' });
    const result = await decodeImageBitmap(file);

    expect(result).toBe(expected);
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0][0]).toBe(file);
    expect(createMock.mock.calls[1][0]).not.toBe(file);
    expect(createMock.mock.calls[1][0]).toBeInstanceOf(Blob);
    expect(createMock.mock.calls[1][1]).toEqual({ imageOrientation: 'from-image' });
  });

  it('falls back to createImageBitmap without options when imageOrientation is rejected', async () => {
    const expected = fakeBitmap();
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Unsupported option', 'InvalidStateError'))
      .mockRejectedValueOnce(new DOMException('Unsupported option', 'InvalidStateError'))
      .mockResolvedValueOnce(expected);
    vi.stubGlobal('createImageBitmap', createMock);

    const file = new File(['abc'], '36.jpg', { type: 'image/jpeg' });
    const result = await decodeImageBitmap(file);

    expect(result).toBe(expected);
    expect(createMock).toHaveBeenCalledTimes(3);
    expect(createMock.mock.calls[2]).toHaveLength(1);
  });

  it('rethrows the original error when every decode attempt fails', async () => {
    const original = new DOMException('Corrupt image', 'EncodingError');
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(original)
      .mockRejectedValueOnce(new Error('retry 1'))
      .mockRejectedValueOnce(new Error('retry 2'));
    vi.stubGlobal('createImageBitmap', createMock);

    await expect(
      decodeImageBitmap(new File(['bad'], 'bad.jpg', { type: 'image/jpeg' }))
    ).rejects.toBe(original);
  });
});

describe('export filename helpers', () => {
  it('builds default base names without extensions', () => {
    expect(defaultExportBaseName('cafe.jpg')).toBe('cafe-edited');
    expect(defaultExportBaseName('sunset.shot.PNG')).toBe('sunset.shot-edited');
    expect(defaultExportBaseName('   ')).toBe('grainroom-edit');
  });

  it('sanitizes invalid characters, strips duplicate extensions, and falls back when empty', () => {
    expect(sanitizeExportFileName('my:cafe/photo?.jpg', 'image/jpeg')).toBe('mycafephoto.jpg');
    expect(sanitizeExportFileName('morning-walk.JPEG', 'image/png')).toBe('morning-walk.png');
    expect(sanitizeExportFileName('  golden hour..  ', 'image/jpeg')).toBe('golden hour.jpg');
    expect(sanitizeExportFileName('///', 'image/png', 'cafe-edited')).toBe('cafe-edited.png');
    expect(sanitizeExportFileName('', 'image/jpeg', '')).toBe('grainroom-edit.jpg');
  });
});
