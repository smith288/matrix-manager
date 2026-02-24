const config = require('./config');
const pixlet = require('./pixlet');
const sender = require('./sender');
const wsServer = require('./ws');
const fs = require('fs');
const path = require('path');

const MAX_LOG = 200;
const MIN_LOOPTIME = 3;  // Prevent rapid flipping from accidental 0/1s values

class Scheduler {
  constructor() {
    this.running = false;
    this.runId = 0;                // Increments on each start; stale timeouts check this
    this.boardLoops = new Map();   // boardName -> timeout handle
    this.boardState = new Map();   // boardName -> { current, index, rendering, lastRender, lastSend }
    this.logs = [];
    this._configData = null;
  }

  log(msg) {
    const entry = { ts: new Date().toISOString(), msg };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOG) this.logs.shift();
    console.log(`[scheduler] ${msg}`);
  }

  getStatus() {
    const boards = {};
    for (const [name, state] of this.boardState) {
      boards[name] = { ...state };
    }
    return { running: this.running, boards, logCount: this.logs.length };
  }

  getLogs(since = 0) {
    return this.logs.slice(since);
  }

  start() {
    if (this.running) this.stop();
    this.running = true;
    this.runId += 1;
    this._configData = config.load();

    pixlet.cleanTmp();
    this.log('Scheduler started');
    wsServer.broadcast({ type: 'board-update', status: this.getStatus() });

    const boards = this._configData.boards || [];
    for (const board of boards) {
      this._startBoardLoop(board);
    }
  }

  stop() {
    this.running = false;
    for (const [name, handle] of this.boardLoops) {
      clearTimeout(handle);
    }
    this.boardLoops.clear();
    this.boardState.clear();
    this.log('Scheduler stopped');
    wsServer.broadcast({ type: 'board-update', status: this.getStatus() });
  }

  reload() {
    this.log('Reloading configuration...');
    this.stop();
    this.start();
  }

  _getTargetsForBoard(boardName) {
    if (!this._configData) return [];
    return (this._configData.targets || []).filter(t => {
      if (!t.enabled) return false;
      const boards = t.board.split(',').map(b => b.trim());
      return boards.includes(boardName);
    });
  }

  _startBoardLoop(board) {
    const targets = this._getTargetsForBoard(board.name);
    if (targets.length === 0) {
      this.log(`No enabled targets for board ${board.name}, skipping`);
      return;
    }

    this.boardState.set(board.name, {
      current: null,
      index: 0,
      rendering: false,
      lastRender: null,
      lastSend: null,
      targetCount: targets.length,
    });

    this.log(`Board ${board.name}: ${targets.length} target(s) queued`);
    this._runNext(board, targets);
  }

  async _runNext(board, targets) {
    if (!this.running) return;

    const state = this.boardState.get(board.name);
    if (!state) return;

    if (state.index >= targets.length) state.index = 0;
    const target = targets[state.index];
    state.index++;

    const looptime = Math.max(MIN_LOOPTIME, target.looptime || this._configData.looptime || 30);
    const displayName = target.filename
      ? `${target.pixlet} (${target.filename})`
      : target.pixlet;

    state.current = displayName;
    state.rendering = true;

    // Build a unique output filename
    const suffix = target.filename || target.pixlet;
    const outputFilename = `${board.host}_${suffix}_pixlet.gif`;
    const outputPath = path.join(pixlet.TMP_DIR, outputFilename);

    const cacheMinutes = Math.max(0, parseInt(target.cache_minutes, 10) || 0);
    const useCached = cacheMinutes > 0 && (() => {
      try {
        if (!fs.existsSync(outputPath)) return false;
        const stat = fs.statSync(outputPath);
        const ageMinutes = (Date.now() - stat.mtimeMs) / 60000;
        return ageMinutes < cacheMinutes;
      } catch (_) { return false; }
    })();

    try {
      if (useCached) {
        this.log(`${board.name}: using cached render for ${displayName} (skip WeatherKit/API)`);
      } else {
        this.log(`${board.name}: rendering ${displayName}`);
        await pixlet.render(target.pixlet, target.config, outputFilename);
      }
      state.rendering = false;
      state.lastRender = new Date().toISOString();

      this.log(`${board.name}: sending ${displayName} to ${board.host}`);
      await sender.send(board.geo, board.host, outputPath);
      state.lastSend = new Date().toISOString();
      this.log(`${board.name}: displaying ${displayName} for ${looptime}s`);
      wsServer.broadcast({ type: 'board-update', status: this.getStatus() });
    } catch (err) {
      state.rendering = false;
      this.log(`${board.name}: ERROR ${displayName} - ${err.message}`);
      wsServer.broadcast({ type: 'board-update', status: this.getStatus() });
    }

    // Don't schedule next if we were stopped during render/send (e.g. reload)
    if (!this.running) return;
    const myRunId = this.runId;

    // Schedule next target after looptime; ignore if we're from a stale run
    const handle = setTimeout(() => {
      if (myRunId !== this.runId || !this.running) return;
      this._runNext(board, targets);
    }, looptime * 1000);
    this.boardLoops.set(board.name, handle);
  }
}

// Singleton
const scheduler = new Scheduler();
module.exports = scheduler;
