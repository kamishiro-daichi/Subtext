import './style.css';
import { collectEnv } from './env';
import { appCheckToken, cloudTen, initFirebaseLabel, leakCheck, preferCall, prepareDevice } from './firebase';
import { checkNano, runNano } from './nano';
import { renderSummary, setExtra, setResult, snapshot } from './results';
import { checkSpeech, installSpeech, startSpeech, startTab, stopSpeech, stopTab } from './speech';
import { byId, logLine, onClick, setText } from './ui';

const env = collectEnv();
byId('env').textContent = JSON.stringify(env, null, 2);
renderSummary();
initFirebaseLabel();

// ---- CSP violations (meaningful on the deployed URL, where _headers applies) ----
const violations: Array<Record<string, string>> = [];
document.addEventListener('securitypolicyviolation', (e) => {
  const v = { directive: e.effectiveDirective, blocked: e.blockedURI, disposition: e.disposition };
  violations.push(v);
  logLine('csp-log', `${v.disposition} ${v.directive} ← ${v.blocked}`);
  publishCsp();
});
function publishCsp(): void {
  setExtra('csp', violations);
  const enforced = violations.filter((v) => v.disposition === 'enforce').length;
  const reported = violations.length - enforced;
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (isLocal && violations.length === 0) return; // headers are not applied by the dev server
  setResult('csp', enforced === 0 ? 'pass' : 'fail', `Enforced: ${enforced}. Report-only: ${reported}.`);
}
window.setTimeout(publishCsp, 8000);

// ---- Buttons ----
onClick('speech-check', checkSpeech);
onClick('speech-install', installSpeech);
onClick('speech-start', startSpeech);
onClick('speech-stop', stopSpeech);
onClick('tab-start', startTab);
onClick('tab-stop', stopTab);
onClick('nano-check', checkNano);
onClick('nano-run', runNano);
onClick('fb-token', appCheckToken);
onClick('fb-cloud', cloudTen);
onClick('fb-init', prepareDevice);
onClick('fb-prefer', preferCall);
onClick('fb-leak', leakCheck);

onClick('copy', async () => {
  const text = snapshot(env);
  try {
    await navigator.clipboard.writeText(text);
    setText('copy-status', 'Results copied. The summary contains no transcript text.');
  } catch {
    byId('env').textContent = text;
    setText('copy-status', 'Clipboard access failed. Copy the results from the Device and browser section.');
  }
});

if (!window.isSecureContext) {
  setResult('speech_local', 'fail', 'Open this page over HTTPS or on localhost.');
}
