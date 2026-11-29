import { randomBytes } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { appShell } from '../vite.config.ts';

let root: string;
const main = "import { label } from './shared'; document.title = label;\n";
const importRoom = "document.addEventListener('click', () => void import('./practice/room-scene').then((room) => room.show()));\n";

function write(file: string, text: string | Uint8Array) {
  return writeFile(join(root, file), text);
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'subtext-room-'));
  await Promise.all(['src/practice', 'public/fonts', 'public/icons']
    .map((path) => mkdir(join(root, path), { recursive: true })));
  await Promise.all([
    cp(new URL('../src/service-worker.js', import.meta.url), join(root, 'src/service-worker.js')),
    write('public/manifest.webmanifest', '{}'),
    write('index.html', '<!doctype html><script type="module" src="/src/main.ts"></script>'),
    write('src/main.ts', main + importRoom),
    write('src/shared.ts', 'export const label = document.documentElement.tagName;'),
    write('src/practice/room-vendor.ts', 'export const vendor = window.innerWidth;'),
    write('src/practice/room-scene.ts', [
      "import { label } from '../shared';",
      "import { vendor } from './room-vendor';",
      "import './room-scene.css';",
      "export function show() { document.title = label + vendor; }",
    ].join('\n')),
    write('src/practice/room-scene.css', '.room-scene { background: url("./scene.svg"); }'),
    write('src/practice/scene.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0 1 1"/></svg>'),
  ]);
});

afterEach(async () => { await rm(root, { recursive: true, force: true }); });

function buildFixture() {
  return build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [appShell()],
    build: {
      assetsInlineLimit: 0,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'room-vendor', test: /room-vendor\.ts$/u },
              { name: 'shared', test: /shared\.ts$/u },
            ],
          },
        },
      },
    },
  });
}

it('excludes the room, vendor chunk, stylesheet, and local asset from startup and precaching', async () => {
  await buildFixture();
  const worker = await readFile(join(root, 'dist/sw.js'), 'utf8');
  const head = await readFile(join(root, 'dist/index.html'), 'utf8');
  const shell: string[] = JSON.parse(worker.match(/^const PATHS = (.*);$/m)![1]);
  const deferred: string[] = JSON.parse(worker.match(/^const DEFERRED_PATHS = (.*);$/m)![1]);

  expect(deferred).toHaveLength(4);
  expect(deferred).toEqual(expect.arrayContaining([
    expect.stringMatching(/^\/assets\/room-scene-.*\.css$/u),
    expect.stringMatching(/^\/assets\/room-scene-.*\.js$/u),
    expect.stringMatching(/^\/assets\/room-vendor-.*\.js$/u),
    expect.stringMatching(/^\/assets\/scene-.*\.svg$/u),
  ]));
  expect(shell.some((path) => /^\/assets\/shared-.*\.js$/u.test(path))).toBe(true);
  for (const path of deferred) {
    expect(shell).not.toContain(path);
    expect(head).not.toContain(path);
  }
});

it('enforces the combined gzip size of deferred files including assets referenced from CSS', async () => {
  const first = randomBytes(110_000);
  const second = randomBytes(110_000);
  expect(gzipSync(first).byteLength).toBeLessThan(200_000);
  expect(gzipSync(second).byteLength).toBeLessThan(200_000);
  await Promise.all([
    write('src/practice/one.png', first),
    write('src/practice/two.png', second),
    write('src/practice/room-scene.css', '.room-scene { background: url("./one.png"), url("./two.png"); }'),
  ]);
  await expect(buildFixture()).rejects.toThrow(/gzip bytes, exceeding its 200000-byte budget/u);
});

it('defers the Firebase runtime until an AI operation needs it', async () => {
  await mkdir(join(root, 'src/ai'), { recursive: true });
  await write('src/ai/firebase-sdk.ts', 'export const ready = navigator.onLine;');
  await write('src/main.ts', main + importRoom +
    "document.addEventListener('click', () => import('./ai/firebase-sdk').then((sdk) => document.title = String(sdk.ready)));");
  await buildFixture();
  const worker = await readFile(join(root, 'dist/sw.js'), 'utf8');
  const shell: string[] = JSON.parse(worker.match(/^const PATHS = (.*);$/m)![1]);
  const optional: string[] = JSON.parse(worker.match(/^const DEFERRED_PATHS = (.*);$/m)![1]);
  expect(optional.some((path) => path.includes('/firebase-sdk-'))).toBe(true);
  expect(shell.some((path) => path.includes('/firebase-sdk-'))).toBe(false);
});

it('checks the complete initial JavaScript budget independently of the deferred views', async () => {
  // Low-compression data in a statically imported dependency must count as startup.
  await write('src/shared.ts', 'export const label = ' + JSON.stringify(randomBytes(160_000).toString('base64')));
  await expect(buildFixture()).rejects.toThrow(/Initial JavaScript exceeds 140000 gzip bytes/u);
});

it('rejects a room facade included in startup even if it has no lazy chunk', async () => {
  await write('src/main.ts', main + "import { show } from './practice/room-scene'; show();");
  await expect(buildFixture()).rejects.toThrow(/dynamic import|stay out of the startup bundle/u);
});

it('rejects an external import in the deferred dependency graph', async () => {
  await write('src/practice/room-vendor.ts', "export { vendor } from 'https://example.com/room.js';");
  await expect(buildFixture()).rejects.toThrow(/imports a file outside the bundle: https:\/\/example\.com\/room\.js/u);
});

it('rejects a remote resource URL that remains in the room stylesheet', async () => {
  await write('src/practice/room-scene.css', '@import "https://example.com/room.css"; .room-scene { color: black; }');
  await expect(buildFixture()).rejects.toThrow(/stylesheet references an external resource/u);
});

it('defers both visualization entries and their shared vendor chunk', async () => {
  await mkdir(join(root, 'src/ui'), { recursive: true });
  await Promise.all([
    write('src/ui/growth-scene.ts', "import { vendor } from '../practice/room-vendor'; export const show = () => document.title = String(vendor);"),
    write('src/main.ts', main + importRoom +
      "document.addEventListener('dblclick', () => void import('./ui/growth-scene').then((scene) => scene.show()));"),
  ]);
  await buildFixture();
  const worker = await readFile(join(root, 'dist/sw.js'), 'utf8');
  const head = await readFile(join(root, 'dist/index.html'), 'utf8');
  const shell: string[] = JSON.parse(worker.match(/^const PATHS = (.*);$/m)![1]);
  const deferred: string[] = JSON.parse(worker.match(/^const DEFERRED_PATHS = (.*);$/m)![1]);
  expect(deferred.filter((path) => /growth-scene-.*\.js$/u.test(path))).toHaveLength(1);
  expect(deferred.filter((path) => /room-vendor-.*\.js$/u.test(path))).toHaveLength(1);
  for (const path of deferred) {
    expect(shell).not.toContain(path);
    expect(head).not.toContain(path);
  }
});
