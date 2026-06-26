const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEFAULT_CONFIG_DIR = path.join(process.env.HOME || os.homedir(), '.config', 'matrix-manager');
const TARGET_JSON = process.env.TARGET_JSON || path.join(DEFAULT_CONFIG_DIR, 'target.json');
const APPS_DIR = process.env.APPS_DIR || path.join(ROOT, 'apps');

function ensureConfigFile() {
  if (fs.existsSync(TARGET_JSON)) return;

  const dir = path.dirname(TARGET_JSON);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const example = path.join(ROOT, 'target.json.example');
  if (fs.existsSync(example)) {
    fs.copyFileSync(example, TARGET_JSON);
    console.log(`Created ${TARGET_JSON} from target.json.example`);
    return;
  }

  throw new Error(
    `Config not found: ${TARGET_JSON}. Set TARGET_JSON or copy target.json.example to that path.`
  );
}

function load() {
  ensureConfigFile();
  const raw = fs.readFileSync(TARGET_JSON, 'utf-8');
  return JSON.parse(raw);
}

function save(data) {
  // Create timestamped backup before overwriting
  const backupDir = path.join(path.dirname(TARGET_JSON), 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `target-${ts}.json`);
  try {
    fs.copyFileSync(TARGET_JSON, backupPath);
  } catch (_) { /* first run, no file to back up */ }

  // Prune backups older than 7 days
  try {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    for (const f of fs.readdirSync(backupDir)) {
      const fp = path.join(backupDir, f);
      if (fs.statSync(fp).mtimeMs < cutoff) fs.unlinkSync(fp);
    }
  } catch (_) { /* ignore cleanup errors */ }

  fs.writeFileSync(TARGET_JSON, JSON.stringify(data, null, '\t'), 'utf-8');
}

function listApps() {
  try {
    const entries = fs.readdirSync(APPS_DIR, { withFileTypes: true });
    return entries
      .filter(e => e.isDirectory() && !e.name.startsWith('.'))
      .map(e => {
        const appDir = path.join(APPS_DIR, e.name);
        const files = fs.readdirSync(appDir);
        const starFile = files.find(f => f.endsWith('.star'));
        return {
          name: e.name,
          starFile: starFile || null,
          hasManifest: files.includes('manifest.yaml') || files.includes('manifest.yml'),
          files,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.error('Error listing apps:', err.message);
    return [];
  }
}

function readStarFile(appName) {
  const appDir = path.join(APPS_DIR, appName);
  if (!fs.existsSync(appDir)) return null;
  const files = fs.readdirSync(appDir);
  const starFile = files.find(f => f.endsWith('.star'));
  if (!starFile) return null;
  const filePath = path.join(appDir, starFile);
  return {
    filename: starFile,
    path: filePath,
    content: fs.readFileSync(filePath, 'utf-8'),
  };
}

function writeStarFile(appName, content) {
  const appDir = path.join(APPS_DIR, appName);
  if (!fs.existsSync(appDir)) throw new Error(`App directory not found: ${appName}`);
  const files = fs.readdirSync(appDir);
  const starFile = files.find(f => f.endsWith('.star'));
  if (!starFile) throw new Error(`No .star file found in ${appName}`);
  const filePath = path.join(appDir, starFile);

  // Backup the original star file
  const backupPath = filePath + '.bak';
  fs.copyFileSync(filePath, backupPath);

  fs.writeFileSync(filePath, content, 'utf-8');
  return { filename: starFile, path: filePath };
}

/**
 * Read app metadata from manifest.yaml or .star docstring.
 * Returns { name, summary, description, author } or null.
 */
function readAppMetadata(appName) {
  const appDir = path.join(APPS_DIR, appName);
  if (!fs.existsSync(appDir)) return null;

  // Try manifest.yaml first
  const manifestPath = path.join(appDir, 'manifest.yaml');
  const manifestYml = path.join(appDir, 'manifest.yml');
  const manifestFile = fs.existsSync(manifestPath) ? manifestPath : (fs.existsSync(manifestYml) ? manifestYml : null);
  if (manifestFile) {
    try {
      const content = fs.readFileSync(manifestFile, 'utf-8');
      const parsed = {};
      for (const line of content.split('\n')) {
        const m = line.match(/^\s*(\w+):\s*(.+)$/);
        if (m) parsed[m[1]] = m[2].trim();
      }
      return {
        name: parsed.name || parsed.id || appName,
        summary: parsed.summary || '',
        description: parsed.desc || parsed.description || '',
        author: parsed.author || '',
      };
    } catch (_) { /* fall through to star */ }
  }

  // Fallback: parse docstring from .star file
  const starResult = readStarFile(appName);
  if (!starResult?.content) return null;
  const match = starResult.content.match(/^"""\s*\n([\s\S]*?)\n"""\s*\n/);
  if (!match) return null;
  const doc = match[1];
  const meta = {};
  for (const line of doc.split('\n')) {
    const m = line.match(/^(Applet|Summary|Description|Desc|Author):\s*(.+)$/i);
    if (m) meta[m[1].toLowerCase()] = m[2].trim();
  }
  if (meta.desc && !meta.description) meta.description = meta.desc;
  return {
    name: meta.applet || appName,
    summary: meta.summary || '',
    description: meta.description || meta.summary || '',
    author: meta.author || '',
  };
}

module.exports = { load, save, listApps, readStarFile, writeStarFile, readAppMetadata, APPS_DIR, TARGET_JSON };
