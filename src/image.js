// -----------------------------------------------------------------------------
// Camera snapshots, made to fit Gladys: an `image/jpg;base64,…` string of
// 150 KB at most (the whole string, SDK MAX_CAMERA_IMAGE_SIZE).
//
// No image decoding in the container: image.jpg takes a `size` and a
// `quality` (10 to 90), and the camera scales and encodes the snapshot
// itself. First 640×480 at quality 60; when that is still too large (a busy
// scene, a noisy night image), 320×240 at quality 40.
// -----------------------------------------------------------------------------

export const CAMERA_PREFIX = 'image/jpg;base64,';
export const MAX_CAMERA_IMAGE = 150 * 1024; // the full string, prefix included

export const ATTEMPTS = Object.freeze([
  { size: '640x480', quality: 60 },
  { size: '320x240', quality: 40 },
]);

export const isJpeg = (bytes) =>
  Buffer.isBuffer(bytes) && bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8;

export const fitsCamera = (bytes) =>
  CAMERA_PREFIX.length + Math.ceil(bytes.length / 3) * 4 <= MAX_CAMERA_IMAGE;

/**
 * A snapshot that fits Gladys, or null.
 * @param {(options: { size: string, quality: number }) => Promise<Buffer>} take
 * @param {{ retry?: () => boolean }} [options] whether a smaller size can help
 * @returns {Promise<string|null>}
 */
export async function fittedSnapshot(take, { retry = () => true } = {}) {
  for (const [index, attempt] of ATTEMPTS.entries()) {
    if (index > 0 && !retry()) {
      return null;
    }
    const bytes = await take(attempt);
    if (isJpeg(bytes) && fitsCamera(bytes)) {
      return `${CAMERA_PREFIX}${bytes.toString('base64')}`;
    }
  }
  return null;
}
