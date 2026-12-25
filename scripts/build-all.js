import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();

// Paths for Sekundo (includes unified Coin-Engine financial module at /laboratorio/sekundo/coin)
const sekundoRootDir = path.join(rootDir, 'Sekundo');
const sekundoAppDir = path.join(sekundoRootDir, 'packages', 'app');
const targetSekundoPublicDir = path.join(rootDir, 'public', 'laboratorio', 'sekundo');
const legacyMoedaPublicDir = path.join(rootDir, 'public', 'laboratorio', 'assistente-moeda');

process.env.NODE_OPTIONS = (process.env.NODE_OPTIONS || '') + ' --max-old-space-size=4096';

console.log('🚀 Starting full production build process...');

// Remove any leftover legacy standalone Assistente-Moeda web output (consolidated inside Sekundo)
if (fs.existsSync(legacyMoedaPublicDir)) {
  fs.rmSync(legacyMoedaPublicDir, { recursive: true, force: true });
}

// -----------------------------------------------------------------------------
// 1. Build Sekundo (includes unified Coin-Engine)
// -----------------------------------------------------------------------------
console.log('📦 Installing Sekundo monorepo dependencies...');
execSync('npm install --no-audit --no-fund', { cwd: sekundoRootDir, stdio: 'inherit' });

console.log('📦 Building Sekundo Expo Web app...');
execSync('npm run build:web', { cwd: sekundoAppDir, stdio: 'inherit' });

console.log('🧹 Cleaning Sekundo target public directory...');
if (fs.existsSync(targetSekundoPublicDir)) {
  fs.rmSync(targetSekundoPublicDir, { recursive: true, force: true });
}
fs.mkdirSync(targetSekundoPublicDir, { recursive: true });

console.log('📋 Copying Sekundo web build to public assets...');
copyRecursiveSync(path.join(sekundoAppDir, 'dist'), targetSekundoPublicDir);

// -----------------------------------------------------------------------------
// 2. Ensure Open Graph Preview Cards (1200x630) & Page Icons exist in public/
// -----------------------------------------------------------------------------
console.log('🎨 Ensuring Open Graph preview cards and route icons...');
execSync('node scripts/generate-og-assets.mjs', { cwd: rootDir, stdio: 'inherit' });

// -----------------------------------------------------------------------------
// 3. Build main Vite App + Materialize Route SEO Shells & Sitemap
// -----------------------------------------------------------------------------
console.log('⚡ Building main LogicDefense portal & per-route SEO shells...');
execSync('npm run build:vite', { cwd: rootDir, stdio: 'inherit' });

console.log('✅ Full build completed successfully!');

function copyRecursiveSync(src, dest) {
  const exists = fs.existsSync(src);
  const stats = exists && fs.statSync(src);
  const isDirectory = exists && stats.isDirectory();
  if (isDirectory) {
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest);
    }
    fs.readdirSync(src).forEach((childItemName) => {
      copyRecursiveSync(path.join(src, childItemName), path.join(dest, childItemName));
    });
  } else {
    fs.copyFileSync(src, dest);
  }
}
