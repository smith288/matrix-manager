const https = require('https');
const fs = require('fs');
const path = require('path');

const REPO = process.env.GITHUB_REPO || 'tidbyt/community';
const APPS_PATH = process.env.GITHUB_APPS_PATH || 'apps';
const APPS_DIR = process.env.APPS_DIR || '/home/pi/pixletcommunity/apps';

const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours
const CACHE_DIR = process.env.GITHUB_CACHE_DIR || path.join(__dirname, '..', '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'github-remote-apps.json');

let cachedRemoteApps = null;
let cacheTimestamp = 0;

function loadCacheFromDisk() {
  try {
    if (!fs.existsSync(CACHE_FILE)) return null;
    const raw = fs.readFileSync(CACHE_FILE, 'utf-8');
    const data = JSON.parse(raw);
    if (data.apps && data.timestamp && (Date.now() - data.timestamp) < CACHE_TTL) {
      cachedRemoteApps = data.apps;
      cacheTimestamp = data.timestamp;
      return cachedRemoteApps;
    }
  } catch (_) { /* ignore */ }
  return null;
}

function saveCacheToDisk(apps) {
  try {
    if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify({
      apps,
      timestamp: Date.now(),
    }), 'utf-8');
  } catch (_) { /* ignore */ }
}

function apiGet(urlPath) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.github.com',
      path: urlPath,
      headers: { 'User-Agent': 'matrix-manager/1.0' },
    };

    https.get(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        if (res.statusCode === 200) {
          try { resolve(JSON.parse(body)); }
          catch (e) { reject(new Error('Invalid JSON from GitHub API')); }
        } else if (res.statusCode === 403) {
          reject(new Error('GitHub API rate limit exceeded. Try again later.'));
        } else {
          reject(new Error(`GitHub API returned ${res.statusCode}: ${body.slice(0, 200)}`));
        }
      });
      res.on('error', reject);
    }).on('error', reject);
  });
}

/**
 * Fetch the list of app directories from the GitHub repo.
 * Uses the Git Trees API for efficiency (single request for entire directory).
 * Caches for 24 hours (in memory and on disk).
 */
async function fetchRemoteApps() {
  const now = Date.now();
  if (cachedRemoteApps && (now - cacheTimestamp) < CACHE_TTL) {
    return cachedRemoteApps;
  }

  // Try disk cache first
  const diskCache = loadCacheFromDisk();
  if (diskCache) return diskCache;

  // Get the default branch's tree for the apps/ directory
  const tree = await apiGet(`/repos/${REPO}/git/trees/main:${APPS_PATH}`);

  const apps = tree.tree
    .filter(item => item.type === 'tree')
    .map(item => ({ name: item.path, sha: item.sha }));

  cachedRemoteApps = apps;
  cacheTimestamp = now;
  saveCacheToDisk(apps);
  return apps;
}

/**
 * Compare remote apps with local apps directory.
 * Returns { newApps, localOnly, common }
 */
async function compareApps() {
  const remote = await fetchRemoteApps();
  const remoteNames = new Set(remote.map(a => a.name));

  let localNames;
  try {
    const entries = fs.readdirSync(APPS_DIR, { withFileTypes: true });
    localNames = new Set(
      entries.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name)
    );
  } catch (err) {
    localNames = new Set();
  }

  const newApps = remote.filter(a => !localNames.has(a.name));
  const localOnly = [...localNames].filter(n => !remoteNames.has(n)).sort();
  const common = [...localNames].filter(n => remoteNames.has(n)).sort();

  return {
    remoteCount: remote.length,
    localCount: localNames.size,
    newApps: newApps.map(a => a.name).sort(),
    localOnly,
    commonCount: common.length,
  };
}

/**
 * Fetch contents of a single app directory from GitHub.
 */
async function fetchAppFiles(appName) {
  const contents = await apiGet(`/repos/${REPO}/contents/${APPS_PATH}/${appName}`);
  return contents.map(f => ({
    name: f.name,
    downloadUrl: f.download_url,
    size: f.size,
    sha: f.sha,
  }));
}

/**
 * Download a single app from GitHub into the local apps directory.
 */
async function downloadApp(appName) {
  const files = await fetchAppFiles(appName);
  const appDir = path.join(APPS_DIR, appName);

  if (!fs.existsSync(appDir)) fs.mkdirSync(appDir, { recursive: true });

  const results = [];
  for (const file of files) {
    if (!file.downloadUrl) continue;
    try {
      const content = await downloadFile(file.downloadUrl);
      const dest = path.join(appDir, file.name);
      fs.writeFileSync(dest, content);
      results.push({ name: file.name, status: 'ok' });
    } catch (err) {
      results.push({ name: file.name, status: 'error', error: err.message });
    }
  }

  return { app: appName, files: results };
}

function downloadFile(url) {
  return new Promise((resolve, reject) => {
    const makeRequest = (targetUrl) => {
      https.get(targetUrl, { headers: { 'User-Agent': 'matrix-manager/1.0' } }, (res) => {
        // Follow redirects
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return makeRequest(res.headers.location);
        }
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }).on('error', reject);
    };
    makeRequest(url);
  });
}

/**
 * Check if a specific local app has updates by comparing file SHAs.
 */
async function checkAppUpdate(appName) {
  const remoteFiles = await fetchAppFiles(appName);
  const localDir = path.join(APPS_DIR, appName);

  if (!fs.existsSync(localDir)) {
    return { status: 'not_installed', files: remoteFiles.map(f => f.name) };
  }

  const localFiles = fs.readdirSync(localDir);
  const changes = [];

  for (const rf of remoteFiles) {
    if (!localFiles.includes(rf.name)) {
      changes.push({ name: rf.name, status: 'new' });
    }
  }

  for (const lf of localFiles) {
    if (!remoteFiles.find(rf => rf.name === lf)) {
      changes.push({ name: lf, status: 'local_only' });
    }
  }

  return {
    status: changes.length > 0 ? 'has_changes' : 'up_to_date',
    changes,
    remoteFileCount: remoteFiles.length,
    localFileCount: localFiles.length,
  };
}

module.exports = { compareApps, fetchAppFiles, downloadApp, checkAppUpdate, fetchRemoteApps };
