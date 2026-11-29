import { glance } from '../i18n/glance';
import type { Language } from '../i18n';
import { growthZoneMessages } from '../i18n/growth-zone';
import { describeZone, fadingHelp, zoneSamples } from '../model/growth';
import { HELP_TARGETS } from '../model/help';
import { posteriorFor } from '../model/listener';
import { comfortRadii } from '../model/memory';
import { referenceSnapshot } from '../model/snapshots';
import type { Settings } from '../store';
import { predictUnknown, type TwinState } from '../twin';
import { button, element } from './dom';
import './growth-zone.css';

function format(template: string, data: Record<string, string>): string {
  return template.replace(/\{([a-z]+)\}/gu, (match, key: string) => data[key] ?? match);
}

export function growthZone(twin: TwinState, settings: Settings, lang: Language): HTMLElement {
  const t = growthZoneMessages[lang];
  const posterior = posteriorFor(twin);
  const target = HELP_TARGETS[settings.help ?? 'normal'];
  const earlier = referenceSnapshot(twin.snapshots ?? [], Date.now());
  const prior = earlier && comfortRadii(earlier.means, target);
  const today = comfortRadii(posterior.means, target);
  const info = describeZone(posterior, today, prior);
  const counts = earlier && fadingHelp(posterior, earlier, target, (id, level) => Number(predictUnknown(twin, id, level)));
  const nf = new Intl.NumberFormat(lang);
  const date = earlier ? new Intl.DateTimeFormat(lang, { month: 'long', day: 'numeric', year: 'numeric' }).format(earlier.at) : '';
  const headline = counts?.before === undefined ? t.opening : counts.now < counts.before ? t.expanded
    : counts.now > counts.before ? t.reduced : t.steady;
  const fading = counts ? format(t.current, { now: nf.format(counts.now), total: nf.format(counts.total) }) : t.wait;
  const comparison = counts?.before === undefined ? '' : ' ' + format(t.compare.trimStart(), { date, before: nf.format(counts.before) });
  const evidence = info.thin ? format(t.thin, { axis: t.axes[info.weakestEvidence] }) : t.evidence;
  const improved = info.improvement ? ' ' + format(t.improved.trimStart(), { axis: t.axes[info.improvement] }) : '';

  const zone = element('section', 'growth-zone');
  const details = element('div', 'growth-zone-drawing');
  details.id = 'comfort-zone-drawing';
  details.setAttribute('aria-hidden', 'true');
  details.hidden = true;
  const frame = element('div', 'growth-zone-chart');
  const legends = element('div', 'growth-zone-legend quiet');
  if (date) legends.append(element('p', '', format(t.old, { date })));
  if (twin.memories?.some(({ moments }) => moments.length)) legends.append(element('p', '', t.legend));
  details.append(frame, legends);
  const text = element('div', 'growth-zone-text');
  const heading = element('h2', '', headline);
  heading.id = 'comfort-zone-summary';
  zone.setAttribute('aria-labelledby', heading.id);
  const about = element('details', 'more');
  about.append(element('summary', '', glance[lang].how), element('p', '', evidence + improved));
  text.append(heading, element('p', '', fading + comparison), about);
  const status = element('p', 'growth-zone-status quiet');
  status.setAttribute('role', 'status');
  status.hidden = true;
  let open = false;
  let available = true;
  let attempt = 0;
  let dispose: (() => void) | undefined;
  let context: WebGL2RenderingContext | undefined;
  let cleanup: MutationObserver | undefined;

  function collapse(): void {
    attempt++;
    open = false;
    if (dispose) dispose();
    else context?.getExtension('WEBGL_lose_context')?.loseContext();
    dispose = undefined;
    context = undefined;
    cleanup?.disconnect();
    cleanup = undefined;
    frame.replaceChildren();
    details.hidden = true;
    toggle.removeAttribute('aria-busy');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = t.show;
  }

  async function show(): Promise<void> {
    if (!available || open) return;
    open = true;
    const generation = ++attempt;
    const canvas = element('canvas');
    const unavailable = () => {
      collapse();
      available = false;
      toggle.setAttribute('aria-disabled', 'true');
      status.hidden = false;
      status.textContent = t.unavailable;
    };
    try {
      const surface = canvas.getContext('webgl2', { alpha: false, antialias: true });
      if (!surface) {
        unavailable();
        return;
      }
      context = surface;
      toggle.setAttribute('aria-busy', 'true');
      toggle.setAttribute('aria-expanded', 'true');
      toggle.textContent = t.hide;
      const { drawGrowthZone } = await import('./growth-scene');
      if (generation !== attempt || !zone.isConnected) {
        if (context === surface) collapse();
        return;
      }
      const loss = () => { if (generation === attempt) unavailable(); };
      canvas.addEventListener('webglcontextlost', loss);
      const stop = drawGrowthZone(canvas, surface, {
        current: today, previous: prior, samples: zoneSamples(posterior, target),
        moments: (twin.memories ?? []).flatMap(({ moments }) => moments),
      });
      dispose = () => {
        canvas.removeEventListener('webglcontextlost', loss);
        stop();
      };
      const label = (axis: keyof typeof t.axes) => element('span', 'growth-axis growth-axis-' + axis, t.axes[axis]);
      frame.append(canvas, label('words'), label('logic'), label('figures'));
      details.hidden = false;
      toggle.removeAttribute('aria-busy');
      cleanup = new MutationObserver(() => { if (!zone.isConnected) collapse(); });
      cleanup.observe(document.body, { childList: true, subtree: true });
    } catch {
      if (generation === attempt) {
        if (zone.isConnected) unavailable();
        else collapse();
      }
    }
  }

  const toggle = button(t.show, () => { if (open) collapse(); else void show(); }, 'button growth-zone-toggle');
  toggle.setAttribute('aria-controls', details.id);
  toggle.setAttribute('aria-expanded', 'false');
  text.append(toggle, status);
  zone.append(details, text);
  return zone;
}
