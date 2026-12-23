import fs from 'node:fs';
import sharp from 'sharp';

/**
 * Processes the existing avatar image into a 40x40 pixel luminance grid mapped to 7 shades
 * (index 0 = darkest feature/hair/eyes/collar, index 6 = brightest highlight/shirt).
 *
 * Privacy & security guarantees:
 * - Reads source image strictly in memory without altering profile/avatar.jpg.
 * - Does not copy or embed EXIF/ICC/XMP metadata into any generated SVG asset.
 * - Reports any detected source metadata segments so privacy concerns can be flagged.
 */
export async function processAvatarToGrid(avatarFilePath, cropConfig = { x: 0.04, y: 0.24, size: 0.56 }, gridSize = 40) {
  if (!fs.existsSync(avatarFilePath)) {
    throw new Error(`Avatar file not found at ${avatarFilePath}`);
  }

  const image = sharp(avatarFilePath).rotate(); // auto-orient if EXIF orientation exists
  const meta = await image.metadata();

  const privacyReport = {
    width: meta.width,
    height: meta.height,
    format: meta.format,
    hasExif: Boolean(meta.exif),
    hasIcc: Boolean(meta.icc),
    hasIptc: Boolean(meta.iptc),
    hasXmp: Boolean(meta.xmp),
    metadataStrippedInPublishedAssets: true
  };

  const srcWidth = meta.width || 800;
  const srcHeight = meta.height || 800;

  const side = Math.max(
    40,
    Math.min(
      srcWidth,
      srcHeight,
      Math.round(Math.min(srcWidth, srcHeight) * (cropConfig.size ?? 0.56))
    )
  );
  const left = Math.max(0, Math.min(srcWidth - side, Math.round(srcWidth * (cropConfig.x ?? 0.04))));
  const top = Math.max(0, Math.min(srcHeight - side, Math.round(srcHeight * (cropConfig.y ?? 0.24))));

  // Extract face region, convert to grayscale, sharpen slightly to preserve eyes/eyebrows/lips/hairline at 40x40
  const { data } = await sharp(avatarFilePath)
    .rotate()
    .extract({ left, top, width: side, height: side })
    .resize(gridSize, gridSize, {
      kernel: sharp.kernel.lanczos3,
      fit: 'cover'
    })
    .grayscale()
    .normalise({ lower: 2, upper: 98 })
    .sharpen({ sigma: 0.85, m1: 1.0, m2: 1.8 })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Compute adaptive percentile thresholds across the 1,600 pixels so all 7 shades
  // preserve facial structure (dark hair/eyes/brows, mid-tone facial contours, bright skin/collar).
  const values = Array.from(data);
  const sorted = [...values].sort((a, b) => a - b);

  // Non-uniform percentile cutoffs tuned to allocate crisp darks for eyes/brows/hair and smooth midtones for face
  const cutoffs = [0.16, 0.28, 0.42, 0.57, 0.72, 0.86].map(
    (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
  );

  const grid = [];
  for (let r = 0; r < gridSize; r++) {
    const row = [];
    for (let c = 0; c < gridSize; c++) {
      const lum = values[r * gridSize + c];
      let shadeIdx = 6;
      for (let k = 0; k < cutoffs.length; k++) {
        if (lum <= cutoffs[k]) {
          shadeIdx = k;
          break;
        }
      }
      row.push(shadeIdx);
    }
    grid.push(row);
  }

  return {
    gridSize,
    grid,
    privacyReport
  };
}
