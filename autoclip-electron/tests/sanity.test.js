const fs = require('fs');
const path = require('path');

describe('AutoClip Sanity Checks', () => {
  test('Key files should exist', () => {
    const filesToCheck = [
      'main.js',
      'preload.js',
      'renderer/index.html',
      'engine/engine.py'
    ];

    filesToCheck.forEach(file => {
      const filePath = path.join(__dirname, '..', file);
      expect(fs.existsSync(filePath)).toBe(true);
    });
  });

  test('Package.json should have correct name', () => {
    const packageJsonPath = path.join(__dirname, '..', 'package.json');
    const packageJson = require(packageJsonPath);
    expect(packageJson.name).toBe('autoclip-electron');
  });
});
