/**
 * Extract frames from an animated GIF as base64-encoded PNGs.
 * Used by TrendGIF to preserve animation (Pixlet's render.Image only uses the first frame).
 */
const { parseGIF, decompressFrames } = require('gifuct-js');
const { PNG } = require('pngjs');
const https = require('https');
const http = require('http');

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    client.get(url, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', (ch) => chunks.push(ch));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    }).on('error', reject);
  });
}

/** Apply frame patch to canvas; handle disposal. */
function applyPatch(canvas, frame, prevCanvas, canvasWidth, canvasHeight) {
  const { patch, dims, disposalType } = frame;
  const { left, top, width, height } = dims;

  if (disposalType === 2) {
    canvas.fill(0);
  } else if (disposalType === 3 && prevCanvas) {
    canvas.set(prevCanvas);
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dstX = left + x;
      const dstY = top + y;
      if (dstX >= 0 && dstX < canvasWidth && dstY >= 0 && dstY < canvasHeight) {
        const srcIdx = (y * width + x) * 4;
        const dstIdx = (dstY * canvasWidth + dstX) * 4;
        canvas[dstIdx] = patch[srcIdx];
        canvas[dstIdx + 1] = patch[srcIdx + 1];
        canvas[dstIdx + 2] = patch[srcIdx + 2];
        canvas[dstIdx + 3] = patch[srcIdx + 3];
      }
    }
  }
}

function frameToPng(canvas, width, height) {
  return new Promise((resolve, reject) => {
    const png = new PNG({ width, height });
    png.data = Buffer.from(canvas);
    const chunks = [];
    png.pack()
      .on('data', (ch) => chunks.push(ch))
      .on('end', () => resolve(Buffer.concat(chunks).toString('base64')))
      .on('error', reject);
  });
}

/**
 * Extract all frames from a GIF buffer as base64-encoded PNGs.
 */
async function extractFrames(gifBuffer) {
  const arrayBuf = gifBuffer.buffer || gifBuffer;
  const gif = parseGIF(arrayBuf);
  const rawFrames = decompressFrames(gif, true);
  if (rawFrames.length === 0) {
    return { frames: [], delays: [] };
  }

  const fullWidth = gif.lsd?.width || 64;
  const fullHeight = gif.lsd?.height || 32;
  const pixelCount = fullWidth * fullHeight;

  const frames = [];
  const delays = [];
  let canvas = new Uint8ClampedArray(pixelCount * 4);
  let prevCanvas = new Uint8ClampedArray(pixelCount * 4);

  for (const frame of rawFrames) {
    prevCanvas.set(canvas);
    applyPatch(canvas, frame, prevCanvas, fullWidth, fullHeight);

    const b64 = await frameToPng(canvas, fullWidth, fullHeight);
    frames.push(b64);
    delays.push((frame.delay || 10) * 10 || 50);
  }

  return { frames, delays };
}

/**
 * Fetch a GIF from URL and return frames as base64 PNGs.
 */
async function getFramesFromUrl(url) {
  const buffer = await fetchUrl(url);
  return extractFrames(buffer);
}

module.exports = { extractFrames, getFramesFromUrl };
