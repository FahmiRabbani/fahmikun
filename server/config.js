// server/config.js
// Simple config for PTY server – add allowed commands here
module.exports = {
  // If empty, all commands are allowed.
  commandWhitelist: [
    'opencode',
    'npm',
    'git',
    'node',
    'python',
    // add more as needed
  ],
};
