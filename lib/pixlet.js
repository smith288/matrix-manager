const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const PIXLET_PATH = process.env.PIXLET_PATH || '/usr/local/bin/pixlet';
const APPS_DIR = process.env.APPS_DIR || '/home/pi/pixletcommunity/apps';
const TMP_DIR = process.env.TMP_DIR || '/home/pi/matrix-manager/tmp';

function ensureTmpDir() {
  if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });
}

function findStarFile(appName) {
  const appDir = path.join(APPS_DIR, appName);
  if (!fs.existsSync(appDir)) return null;
  const files = fs.readdirSync(appDir);
  return files.find(f => f.endsWith('.star')) || null;
}

/**
 * Render a pixlet app to a GIF.
 * Returns the output file path on success.
 */
function render(appName, configStr, outputFilename) {
  return new Promise((resolve, reject) => {
    ensureTmpDir();

    const starFile = findStarFile(appName);
    if (!starFile) return reject(new Error(`No .star file found for app: ${appName}`));

    const starPath = path.join(APPS_DIR, appName, starFile);
    const outputPath = path.join(TMP_DIR, outputFilename);

    const args = ['render', starPath];

    // Parse config string into key=value args
    if (configStr && configStr.trim()) {
      const parts = configStr.trim().split(/\s+/);
      for (const part of parts) {
        if (part.includes('=')) {
          args.push(part);
        }
      }
    }

    args.push('--gif', '--output', outputPath);

    execFile(PIXLET_PATH, args, { timeout: 30000 }, (err, stdout, stderr) => {
      if (err) {
        return reject(new Error(`pixlet render failed for ${appName}: ${err.message} ${stderr || ''}`));
      }
      resolve(outputPath);
    });
  });
}

function cleanTmp() {
  ensureTmpDir();
  for (const f of fs.readdirSync(TMP_DIR)) {
    try { fs.unlinkSync(path.join(TMP_DIR, f)); } catch (_) {}
  }
}

module.exports = { render, cleanTmp, findStarFile, TMP_DIR };
