const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'www');
const ANDROID_PUBLIC = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public');

const FILES_TO_COPY = [
  'index.html',
  'manifest.webmanifest',
  'sw.js'
];

const DIRS_TO_COPY = [
  'assets',
  'css',
  'js'
];

function copyDirRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

if (process.argv.includes('--clean-android') && fs.existsSync(ANDROID_PUBLIC)) {
  fs.rmSync(ANDROID_PUBLIC, { recursive: true, force: true });
}

for (const file of FILES_TO_COPY) {
  const srcPath = path.join(ROOT, file);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, path.join(OUT, file));
  }
}

for (const dir of DIRS_TO_COPY) {
  const srcPath = path.join(ROOT, dir);
  if (fs.existsSync(srcPath)) {
    copyDirRecursive(srcPath, path.join(OUT, dir));
  }
}

console.log('Built web bundle into www/ successfully.');
