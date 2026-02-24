require('dotenv').config();

const http = require('http');
const express = require('express');
const path = require('path');
const apiRouter = require('./routes/api');
const scheduler = require('./lib/scheduler');
const wsServer = require('./lib/ws');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api', apiRouter);

// SPA fallback (Express 5 syntax)
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const server = http.createServer(app);
wsServer.attach(server);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Matrix Manager running at http://0.0.0.0:${PORT}`);
  scheduler.start();
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('Shutting down...');
  scheduler.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('Shutting down...');
  scheduler.stop();
  process.exit(0);
});
