import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, normalizePath, type Plugin, type Rolldown } from 'vite';
import { APP_NAME } from './src/i18n/index.ts';

const optionalFontPaths = new Set([
  '/fonts/BIZUDPGothic-Regular.woff2',
  '/fonts/BIZUDPGothic-Bold.woff2',
]);

const visualEntries = ['/src/practice/room-scene.ts', '/src/ui/growth-scene.ts'];
const roomBudget = 200_000;
const externalStyle = /(?:@import\s+|url\(\s*)["']?(?:[a-z][a-z\d+.-]*:)?\/\//iu;

function bundleClosure(
  bundle: Rolldown.OutputBundle, entries: readonly string[], alreadyLoaded?: ReadonlySet<string>,
): Set<string> {
  const seen = new Set<string>();
  const pending = [...entries];
  while (pending.length) {
    const file = pending.pop()!;
    if (seen.has(file) || alreadyLoaded?.has(file)) continue;
    const output = bundle[file];
    if (!output) {
      if (alreadyLoaded) throw new Error('The optional practice room imports a file outside the bundle: ' + file);
      continue;
    }
    seen.add(file);
    const metadata = output.viteMetadata;
    if (metadata) pending.push(...metadata.importedCss, ...metadata.importedAssets);
    if (output.type === 'chunk') {
      pending.push(...output.imports);
      if (alreadyLoaded) pending.push(...output.dynamicImports);
    }
  }
  return seen;
}

function visualAssets(bundle: Rolldown.OutputBundle): { files: string[]; bytes: number } {
  const chunks = Object.values(bundle).filter((output) => output.type === 'chunk');
  const isVisualEntry = (id: string) => visualEntries.some((entry) => normalizePath(id).endsWith(entry));
  const visuals = chunks.filter((chunk) => chunk.facadeModuleId && isVisualEntry(chunk.facadeModuleId));
  const startup = bundleClosure(bundle, chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName));

  if (visuals.some((chunk) => !chunk.isDynamicEntry || startup.has(chunk.fileName))) {
    throw new Error('Load optional visualizations with a dynamic import.');
  }
  // Dependencies already in the shell are budgeted with the main application.
  const roomBundle = bundleClosure(bundle, visuals.map((chunk) => chunk.fileName), startup);
  for (const chunk of chunks) {
    if (!roomBundle.has(chunk.fileName) && chunk.moduleIds.some((id) => {
      const path = normalizePath(id);
      return isVisualEntry(path) || path.endsWith('/src/practice/room-scene.css') || path.includes('/node_modules/three/');
    })) {
      throw new Error('The optional visualizations and Three.js must stay out of the startup bundle.');
    }
  }

  const files = [...roomBundle].sort();
  const bytes = files.reduce((total, file) => {
    const output = bundle[file];
    const content = output.type === 'chunk' ? output.code : output.source;
    if (file.endsWith('.css') && externalStyle.test(typeof content === 'string' ? content : Buffer.from(content).toString('utf8'))) {
      throw new Error('The optional practice room stylesheet references an external resource: ' + file);
    }
    return total + gzipSync(content).byteLength;
  }, 0);
  if (bytes > roomBudget) {
    throw new Error(`The optional practice room uses ${bytes} gzip bytes, exceeding its ${roomBudget}-byte budget.`);
  }
  return { files, bytes };
}

export function appShell(): Plugin {
  let root: string;
  return {
    name: 'subtext-app-shell',
    apply: 'build',
    configResolved(config) { root = config.root; },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const { files, bytes } = visualAssets(bundle);
        if (files.length) this.info(`Optional visualizations: ${bytes} gzip bytes across ${files.length} files.`);
        const chunks = Object.values(bundle).filter((output) => output.type === 'chunk');
        const startup = bundleClosure(bundle, chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName));
        const startupBytes = chunks.filter((chunk) => startup.has(chunk.fileName))
          .reduce((total, chunk) => total + gzipSync(chunk.code).byteLength, 0);
        if (startupBytes > 140_000) throw new Error(`Initial JavaScript exceeds 140000 gzip bytes: ${startupBytes}`);
        this.info(`Initial JavaScript: ${startupBytes} gzip bytes.`);
        const sdk = chunks.find((chunk) => chunk.facadeModuleId && normalizePath(chunk.facadeModuleId).endsWith('/src/ai/firebase-sdk.ts'));
        const deferred = new Set([...files, ...bundleClosure(bundle, sdk ? [sdk.fileName] : [], startup)]);
        const deferredPaths = [...deferred].sort().map((file) => '/' + file);
        const paths = Object.keys(bundle).filter((file) => !deferred.has(file)).sort().map((file) => '/' + file);
        paths.push('/index.html', '/manifest.webmanifest');
        const japaneseFonts: string[] = [];

        const hash = createHash('sha256');
        const html = readFileSync(join(root, 'index.html'));
        hash.update(html);
        for (const directory of ['fonts', 'icons']) {
          for (const file of readdirSync(join(root, 'public', directory)).sort()) {
            if (!/\.(?:woff2|ttf|png)$/.test(file)) continue;
            const path = '/' + directory + '/' + file;
            (optionalFontPaths.has(path) ? japaneseFonts : paths).push(path);
            hash.update(readFileSync(join(root, 'public', directory, file)));
          }
        }
        hash.update(readFileSync(join(root, 'public/manifest.webmanifest')));
        hash.update(JSON.stringify([paths, japaneseFonts, deferredPaths]));
        const template = readFileSync(join(root, 'src/service-worker.js'), 'utf8');
        hash.update(template);
        const version = hash.digest('hex').slice(0, 16);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: template
            .replace('__APP_CACHE__', JSON.stringify('subtext-shell-' + version))
            .replace('__APP_PATHS__', JSON.stringify([...new Set(paths)]))
            .replace('__APP_JAPANESE_FONTS__', JSON.stringify(japaneseFonts))
            .replace('__APP_DEFERRED_PATHS__', JSON.stringify(deferredPaths)),
        });
      },
    },
  };
}

export default defineConfig({
  plugins: [
    { name: 'subtext-page-title', transformIndexHtml: () => [{ tag: 'title', children: APP_NAME }] },
    appShell(),
  ],
});
