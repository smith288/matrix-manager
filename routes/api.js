const express = require('express');
const path = require('path');
const fs = require('fs');
const config = require('../lib/config');
const scheduler = require('../lib/scheduler');
const pixlet = require('../lib/pixlet');
const github = require('../lib/github');
const schemaParser = require('../lib/schemaParser');
const gifFrames = require('../lib/gifFrames');

const router = express.Router();

// Parse displayName (e.g. "customclock" or "customclock (myconfig)") to get suffix for filename
function parseSuffixFromCurrent(current) {
  if (!current || current === 'idle') return null;
  const match = current.match(/\(([^)]+)\)\s*$/);
  return match ? match[1] : current;
}

// ── Config (full) ───────────────────────────────────────────────────
router.get('/config', (req, res) => {
  try {
    res.json(config.load());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/config', (req, res) => {
  try {
    config.save(req.body);
    scheduler.reload();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Boards ──────────────────────────────────────────────────────────
router.get('/boards', (req, res) => {
  try {
    const data = config.load();
    res.json(data.boards || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/boards', (req, res) => {
  try {
    const data = config.load();
    const board = req.body;
    if (!board.name || !board.host || !board.geo) {
      return res.status(400).json({ error: 'name, host, and geo are required' });
    }
    if (data.boards.find(b => b.name === board.name)) {
      return res.status(409).json({ error: `Board "${board.name}" already exists` });
    }
    data.boards.push({ name: board.name, host: board.host, geo: board.geo });
    config.save(data);
    scheduler.reload();
    res.json({ ok: true, boards: data.boards });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/boards/:name', (req, res) => {
  try {
    const data = config.load();
    const idx = data.boards.findIndex(b => b.name === req.params.name);
    if (idx === -1) return res.status(404).json({ error: 'Board not found' });
    data.boards[idx] = { ...data.boards[idx], ...req.body };
    config.save(data);
    scheduler.reload();
    res.json({ ok: true, board: data.boards[idx] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/boards/:name', (req, res) => {
  try {
    const data = config.load();
    data.boards = data.boards.filter(b => b.name !== req.params.name);
    config.save(data);
    pixlet.cleanTmp();
    scheduler.reload();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Targets ─────────────────────────────────────────────────────────
router.get('/targets', (req, res) => {
  try {
    const data = config.load();
    res.json(data.targets || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/targets', (req, res) => {
  try {
    const data = config.load();
    const target = req.body;
    if (!target.pixlet || !target.board) {
      return res.status(400).json({ error: 'pixlet and board are required' });
    }
    if (!data.targets) data.targets = [];
    data.targets.push({
      board: target.board,
      pixlet: target.pixlet,
      config: target.config || '',
      enabled: target.enabled !== false,
      looptime: target.looptime || 10,
      cache_minutes: Math.max(0, parseInt(target.cache_minutes, 10) || 0),
      ...(target.filename ? { filename: target.filename } : {}),
    });
    config.save(data);
    scheduler.reload();
    res.json({ ok: true, index: data.targets.length - 1 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/targets/:index', (req, res) => {
  try {
    const data = config.load();
    const idx = parseInt(req.params.index, 10);
    if (idx < 0 || idx >= data.targets.length) {
      return res.status(404).json({ error: 'Target not found' });
    }
    data.targets[idx] = { ...data.targets[idx], ...req.body };
    config.save(data);
    scheduler.reload();
    res.json({ ok: true, target: data.targets[idx] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/targets/:index', (req, res) => {
  try {
    const data = config.load();
    const idx = parseInt(req.params.index, 10);
    if (idx < 0 || idx >= data.targets.length) {
      return res.status(404).json({ error: 'Target not found' });
    }
    data.targets.splice(idx, 1);
    config.save(data);
    pixlet.cleanTmp();
    scheduler.reload();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reorder targets
router.post('/targets/reorder', (req, res) => {
  try {
    const data = config.load();
    const { order } = req.body; // array of indices in new order
    if (!Array.isArray(order)) {
      return res.status(400).json({ error: 'order must be an array of indices' });
    }
    const reordered = order.map(i => data.targets[i]).filter(Boolean);
    data.targets = reordered;
    config.save(data);
    scheduler.reload();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Available Apps ──────────────────────────────────────────────────
router.get('/apps', (req, res) => {
  try {
    const apps = config.listApps();
    res.json(apps);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Star File Editor ────────────────────────────────────────────────
router.get('/apps/:name/star', (req, res) => {
  try {
    const result = config.readStarFile(req.params.name);
    if (!result) return res.status(404).json({ error: 'Star file not found' });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/apps/:name/star', (req, res) => {
  try {
    const { content } = req.body;
    if (typeof content !== 'string') {
      return res.status(400).json({ error: 'content is required as a string' });
    }
    const result = config.writeStarFile(req.params.name, content);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── App metadata (manifest or .star docstring) ────────────────────────
router.get('/apps/:name/metadata', (req, res) => {
  try {
    const metadata = config.readAppMetadata(req.params.name);
    if (!metadata) return res.status(404).json({ error: 'App not found' });
    res.json(metadata);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Config schema (parsed from .star for structured config UI) ───────
router.get('/apps/:name/config-schema', (req, res) => {
  try {
    const result = config.readStarFile(req.params.name);
    if (!result) return res.status(404).json({ error: 'App not found' });
    const schema = schemaParser.parseConfigSchema(result.content);
    res.json(schema);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Scheduler ───────────────────────────────────────────────────────
router.get('/status', (req, res) => {
  res.json(scheduler.getStatus());
});

router.get('/logs', (req, res) => {
  const since = parseInt(req.query.since || '0', 10);
  res.json(scheduler.getLogs(since));
});

// Extract animated GIF frames (for TrendGIF - Pixlet's Image only shows first frame)
router.get('/gif-frames', async (req, res) => {
  try {
    const url = req.query.url;
    if (!url) {
      return res.status(400).json({ error: 'url query parameter is required' });
    }
    const { frames, delays } = await gifFrames.getFramesFromUrl(url);
    res.json({ frames, delays });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Preview page: HTML wrapper that embeds the GIF so browsers animate it reliably
router.get('/preview', (req, res) => {
  const appName = req.query.app || '';
  const configStr = (req.query.config || '').replace(/\s+/g, ' ').trim();
  let imgUrl = '/api/preview/image';
  if (appName) {
    const params = new URLSearchParams({ app: appName });
    if (configStr) params.set('config', configStr);
    params.set('t', Date.now()); // cache bust
    imgUrl += '?' + params.toString();
  }
  res.type('text/html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Preview: ${appName || 'App'}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; background: #0a0a0f; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: system-ui, sans-serif; color: #888; }
    .frame { background: #111; border: 2px solid #333; border-radius: 8px; padding: 16px; box-shadow: 0 0 24px rgba(0,0,0,0.5); }
    img { display: block; image-rendering: pixelated; image-rendering: crisp-edges; }
    .meta { margin-top: 12px; font-size: 12px; text-align: center; }
    .error { color: #e44; padding: 16px; }
  </style>
</head>
<body>
  <div class="frame">
    <img id="preview" src="${imgUrl}" alt="App preview" onerror="this.parentElement.innerHTML='<div class=error>Failed to render</div>'">
  </div>
  <p class="meta">${appName ? appName + ' preview' : 'Select an app'}</p>
</body>
</html>`);
});

// Raw GIF for preview (called by the HTML page's img tag)
router.get('/preview/image', async (req, res) => {
  try {
    const appName = req.query.app;
    const configStr = (req.query.config || '').replace(/\s+/g, ' ').trim();
    if (!appName) {
      return res.status(400).json({ error: 'app query parameter is required' });
    }
    const outputFilename = `preview_${Date.now()}.gif`;
    const outputPath = await pixlet.render(appName, configStr, outputFilename);
    res.type('image/gif').set('Cache-Control', 'no-cache, no-store').sendFile(path.resolve(outputPath));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Serve the current image displayed on a board (from tmp folder)
router.get('/board-preview/:boardName', (req, res) => {
  try {
    const data = config.load();
    const status = scheduler.getStatus();
    const board = (data.boards || []).find(b => b.name === req.params.boardName);
    if (!board) return res.status(404).json({ error: 'Board not found' });

    const bs = status.boards?.[board.name];
    const current = bs?.current || 'idle';
    const suffix = parseSuffixFromCurrent(current);
    if (!suffix) return res.status(404).send('No image (idle)');

    const filename = `${board.host}_${suffix}_pixlet.gif`;
    const filePath = path.join(pixlet.TMP_DIR, filename);
    if (!fs.existsSync(filePath)) return res.status(404).send('Image not found');

    res.type('image/gif').sendFile(path.resolve(filePath));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/restart', (req, res) => {
  scheduler.reload();
  res.json({ ok: true, status: scheduler.getStatus() });
});

router.post('/stop', (req, res) => {
  scheduler.stop();
  res.json({ ok: true });
});

router.post('/start', (req, res) => {
  scheduler.start();
  res.json({ ok: true, status: scheduler.getStatus() });
});

// ── GitHub Integration ──────────────────────────────────────────────
router.get('/github/compare', async (req, res) => {
  try {
    const result = await github.compareApps();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/github/check/:name', async (req, res) => {
  try {
    const result = await github.checkAppUpdate(req.params.name);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/github/download/:name', async (req, res) => {
  try {
    const result = await github.downloadApp(req.params.name);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
