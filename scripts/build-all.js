import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();

// Paths for Sekundo (includes unified Coin-Engine financial module at /laboratorio/sekundo/coin)
const sekundoRootDir = path.join(rootDir, 'Sekundo');
const sekundoAppDir = path.join(sekundoRootDir, 'packages', 'app');
const targetSekundoPublicDir = path.join(rootDir, 'public', 'laboratorio', 'sekundo');
const targetSekundoRootDir = path.join(rootDir, 'dist-sekundo-root');
const legacyMoedaPublicDir = path.join(rootDir, 'public', 'laboratorio', 'assistente-moeda');

process.env.NODE_OPTIONS = (process.env.NODE_OPTIONS || '') + ' --max-old-space-size=4096';

console.log('🚀 Starting full production build process...');

// Remove any leftover legacy standalone Assistente-Moeda web output (consolidated inside Sekundo)
if (fs.existsSync(legacyMoedaPublicDir)) {
  fs.rmSync(legacyMoedaPublicDir, { recursive: true, force: true });
}

// -----------------------------------------------------------------------------
// 0. Ensure Sekundo Per-Route Open Graph Cards (1200x630) & Icons (128x128) exist
// -----------------------------------------------------------------------------
console.log('🎨 Ensuring Sekundo per-route Open Graph cards and route icons...');
execSync('node scripts/generate-sekundo-og-assets.mjs', { cwd: rootDir, stdio: 'inherit' });

// -----------------------------------------------------------------------------
// 1. Build Sekundo (includes unified Coin-Engine) — Subpath (/laboratorio/sekundo)
// -----------------------------------------------------------------------------
console.log('📦 Installing Sekundo monorepo dependencies...');
execSync('npm install --no-audit --no-fund', { cwd: sekundoRootDir, stdio: 'inherit' });

console.log('📦 Building Sekundo Expo Web app (subpath /laboratorio/sekundo)...');
execSync('npm run build:web', {
  cwd: sekundoAppDir,
  stdio: 'inherit',
  env: { ...process.env, SEKUNDO_WEB_BASE_URL: '/laboratorio/sekundo' },
});

console.log('🧹 Cleaning Sekundo target public directory...');
if (fs.existsSync(targetSekundoPublicDir)) {
  fs.rmSync(targetSekundoPublicDir, { recursive: true, force: true });
}
fs.mkdirSync(targetSekundoPublicDir, { recursive: true });

console.log('📋 Copying Sekundo subpath build to public/laboratorio/sekundo...');
copyRecursiveSync(path.join(sekundoAppDir, 'dist'), targetSekundoPublicDir);

// -----------------------------------------------------------------------------
// 1B. Build Sekundo Root Standalone PWA (for https://sekundo.heisslab.com.br/)
// -----------------------------------------------------------------------------
console.log('📦 Building Sekundo Expo Web app (isolated root PWA for sekundo.heisslab.com.br)...');
execSync('npm run build:web', {
  cwd: sekundoAppDir,
  stdio: 'inherit',
  env: { ...process.env, SEKUNDO_WEB_BASE_URL: '/' },
});

console.log('🧹 Cleaning Sekundo root standalone directory...');
if (fs.existsSync(targetSekundoRootDir)) {
  fs.rmSync(targetSekundoRootDir, { recursive: true, force: true });
}
fs.mkdirSync(targetSekundoRootDir, { recursive: true });

console.log('📋 Copying Sekundo root PWA build to dist-sekundo-root...');
copyRecursiveSync(path.join(sekundoAppDir, 'dist'), targetSekundoRootDir);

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

// -----------------------------------------------------------------------------
// 4. Enrich Sekundo Standalone Root PWA + Subpath Sub-Routes (First-Bytes OG,
//    robots.txt, sitemap.xml, llms.txt, llms-full.txt & /s/index.html)
// -----------------------------------------------------------------------------
console.log('🧭 Materializing Sekundo per-route SEO, WhatsApp OG cards, robots/sitemap & llms.txt...');
execSync('node scripts/generate-sekundo-seo.mjs', { cwd: rootDir, stdio: 'inherit' });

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
