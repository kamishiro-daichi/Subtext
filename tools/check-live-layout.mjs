import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { preview } from 'vite';

const chrome = process.env.CHROME_BIN ?? [
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(existsSync);
assert.ok(chrome, 'Set CHROME_BIN to a local Chromium or Chrome executable.');
assert.ok(existsSync('dist/index.html'), 'Run npm run build before checking layout.');

const fixtures = [
  {
    lang: 'en', width: 1280, height: 800, minVisible: 5, maxRow: 84, maxQuestion: 96,
    assistedRequest: "Avery, please send the vendor estimate by Friday if the budget stays under 240 dollars.",
    settings: 'Settings', name: 'Avery', question: 'Avery, what do you think about the plan?',
    lines: [
      'Please read the draft.', 'Please close the door.', 'Please check the list.',
      'The budget is 240 dollars.', 'Please share the agenda.', 'Please move the desk.',
      'Please open the file.', 'Please book the room.',
    ],
  },
  {
    lang: 'ja', width: 390, height: 844, minVisible: 3, maxRow: 120, maxQuestion: 180,
    assistedRequest: '佐藤さん、金曜までに資料を送ってください。',
    settings: '設定', name: '佐藤', question: '佐藤さん、計画についてどう思いますか？',
    lines: [
      '資料を共有してください。', 'ドアを閉めてください。', '一覧を確認してください。',
      '予算は二万円です。', '議題を送ってください。', '机を移動してください。',
      '資料を開いてください。', '会議室を予約してください。',
    ],
  },
];

const localSpeech = 'Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: class {'
  + 'static async available(options) { return options.processLocally ? "available" : "unavailable" }'
  + 'processLocally = false; start() { if (!this.processLocally) throw Error("Expected local speech");'
  + 'window.layoutSpeech = this; this.onstart?.() } abort() {} }});';

async function until(probe, description, timeoutMs = 10_000) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    const value = await probe();
    if (value) return value;
    await wait(80);
  }
  throw new Error('Timed out waiting for ' + description);
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let nextId = 0;
  const requests = new Map();
  socket.addEventListener('message', ({ data }) => {
    const response = JSON.parse(data);
    const request = requests.get(response.id);
    if (!request) return;
    requests.delete(response.id);
    clearTimeout(request.timer);
    if (response.error) request.reject(new Error(response.error.message));
    else request.resolve(response.result);
  });
  function call(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        requests.delete(id);
        reject(new Error('Chrome did not answer ' + method));
      }, 10_000);
      requests.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const { result, exceptionDetails } = await call('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  return { call, evaluate, close: () => socket.close() };
}

async function measure(origin, fixture, baseline) {
  const profile = await mkdtemp(join(tmpdir(), 'subtext-layout-'));
  const child = spawn(chrome, [
    '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore' });
  let spawnError;
  child.on('error', (error) => { spawnError = error; });
  let session;
  try {
    const port = await until(async () => {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null || child.signalCode !== null) throw new Error('Chrome exited before opening DevTools');
      const content = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
      return Number(content.split('\n')[0]);
    }, 'Chrome', 45_000);
    const tab = await until(async () => {
      const tabs = await fetch('http://127.0.0.1:' + port + '/json/list').then((response) => response.json());
      return tabs.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
    }, 'Chrome page');
    session = await connect(tab.webSocketDebuggerUrl);
    const { call, evaluate } = session;
    const { lang, width, height } = fixture;
    await call('Page.enable');
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
    await call('Page.addScriptToEvaluateOnNewDocument', { source: localSpeech });
    await call('Page.navigate', { url: origin });
    await until(() => evaluate("Boolean(document.querySelector('.start-more > summary'))"), 'Start');
    await evaluate('document.querySelector(".start-more > summary").click()');
    await evaluate('(() => { const select = document.querySelector("#ui-language"); select.value = '
      + JSON.stringify(lang) + '; select.dispatchEvent(new Event("change")); })()');
    await until(() => evaluate('document.documentElement.lang === ' + JSON.stringify(lang)), 'App language');
    await evaluate('Array.from(document.querySelectorAll(".start-more .header-nav button")).find((button) => button.textContent === '
      + JSON.stringify(fixture.settings) + ').click()');
    await evaluate('document.querySelector("#own-name").value = ' + JSON.stringify(fixture.name));
    await evaluate('document.querySelector("#conversation-language").value = ' + JSON.stringify(lang));
    if (baseline) {
      await evaluate('document.querySelector(".twin-settings input[type=checkbox]").click()');
      await until(() => evaluate('document.querySelector(".twin-settings input[type=checkbox]:enabled") && '
        + '!document.querySelector(".twin-settings input[type=checkbox]").checked'), 'learning setting saved');
    }
    await evaluate('document.querySelector(".settings-view form").requestSubmit()');
    await until(() => evaluate('Boolean(document.querySelector("#start-listening:enabled"))'), 'Start after Settings');
    await evaluate('document.querySelector("#start-listening").click()');
    await evaluate('document.querySelector("#participant-confirm").click(); document.querySelector(".notice-view .primary").click()');
    await until(() => evaluate('Boolean(window.layoutSpeech)'), 'local speech recognizer');
    const lines = baseline ? fixture.lines : [...fixture.lines.slice(0, -1), fixture.assistedRequest];
    const results = [...lines, fixture.question].map((transcript) => ({ isFinal: true, 0: { transcript } }));
    await evaluate('window.layoutSpeech.onresult({ resultIndex: 0, results: ' + JSON.stringify(results) + ' })');
    assert.equal(await evaluate('document.querySelector(".live-all").hidden'), true);
    assert.equal(await evaluate('document.querySelectorAll(".said-line").length'), 2);
    assert.equal(await evaluate('document.querySelectorAll(".glance-card").length'), 3);
    await evaluate('document.querySelector(".everything-said").click()');
    const result = await evaluate('(async () => { await document.fonts.ready; return (' + measurements.toString() + ')(); })()');
    console.log([baseline ? 'One-line baseline' : 'Default help', lang, width + '×' + height, 'question ' + result.questionHeight + ' px',
      'rows ' + result.rowMin + '–' + result.rowMax + ' px', result.visible + ' fully visible'].join(' | '));

    assert.equal(result.questions, 1, 'Expected one open question');
    assert.equal(result.rows, fixture.lines.length, 'Expected a pin from every fixture line');
    if (baseline) {
      assert.ok(result.visible > 0, 'No complete row is visible in Everything said');
      assert.ok(result.questionHeight <= fixture.maxQuestion, 'The question exceeds its height limit');
      assert.ok(result.rowMax <= fixture.maxRow, 'A one-line row exceeds its height limit');
    } else {
      assert.ok(result.withHelp > 0, 'The default ledger should exercise assisted rows');
      assert.ok(result.visible > 0, 'Assisted rows leave too little room to read the ledger');
      assert.ok(result.controlsVisible, 'The action bar is outside the viewport');
    }
    assert.equal(result.sourceInSession, width < 500, 'The source button is in the wrong header');
    assert.equal(result.topbarVisible, width >= 500, 'The app header has the wrong visibility');
    if (width < 500) assert.equal(result.ackHeight, 44, 'The phone acknowledgement is 44 px');
    await evaluate('document.querySelector(".row-you summary").click()');
    await until(() => evaluate('!document.querySelector(".row-you .row-original-panel").hidden'), 'original question');
    await evaluate('document.querySelector(".row-you summary").click()');
    await until(() => evaluate('document.querySelector(".row-you .row-original-panel").hidden'), 'question disclosure close');
  } finally {
    session?.close();
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

function measurements() {
  const clip = document.querySelector('.live-scroller').getBoundingClientRect();
  const rows = [...document.querySelectorAll('.pin-rows > .row')].map((row) => row.getBoundingClientRect());
  const question = document.querySelector('.row-questions').getBoundingClientRect();
  return {
    rows: rows.length,
    questions: document.querySelectorAll('.pending-questions > .row-you').length,
    questionHeight: Math.round(question.height * 10) / 10,
    rowMin: Math.round(Math.min(...rows.map((row) => row.height)) * 10) / 10,
    rowMax: Math.round(Math.max(...rows.map((row) => row.height)) * 10) / 10,
    visible: rows.filter((row) => row.top >= clip.top - 0.5 && row.bottom <= Math.min(clip.bottom, window.innerHeight) + 0.5).length,
    withHelp: document.querySelectorAll('.row[data-help-level="2"], .row[data-help-level="3"]').length,
    controlsVisible: [...document.querySelectorAll('.live .actionbar button')].filter((button) => !button.hidden)
      .every((button) => button.getBoundingClientRect().bottom <= window.innerHeight + 0.5),
    ackHeight: document.querySelector('.question-ack').getBoundingClientRect().height,
    sourceInSession: Boolean(document.querySelector('.session .source')),
    topbarVisible: document.querySelector('.topbar').getClientRects().length > 0,
  };
}

const host = '127.0.0.1';
const server = await preview({ preview: { host, port: 0, strictPort: true } });
try {
  const { port } = server.httpServer.address();
  for (const fixture of fixtures) {
    await measure('http://' + host + ':' + port + '/', fixture, true);
    await measure('http://' + host + ':' + port + '/', fixture, false);
  }
} finally {
  await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
}
