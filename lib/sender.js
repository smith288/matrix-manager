const { execFile } = require('child_process');

const SEND_IMAGE_PATH = process.env.SEND_IMAGE_PATH || '/home/pi/pixletcommunity/send-image';

/**
 * Send a rendered GIF to a matrix board.
 * @param {string} geometry - e.g. "128x64"
 * @param {string} host - board hostname or IP
 * @param {string} filePath - path to the GIF file
 * @returns {Promise<void>}
 */
function send(geometry, host, filePath) {
  return new Promise((resolve, reject) => {
    const args = ['-g', geometry, '-h', host, filePath, '-c'];

    execFile(SEND_IMAGE_PATH, args, { timeout: 15000 }, (err, stdout, stderr) => {
      if (err) {
        // Timeout or error -- still resolve so the scheduler continues
        console.error(`send-image error for ${host}: ${err.message}`);
        return resolve();
      }
      resolve();
    });
  });
}

module.exports = { send };
