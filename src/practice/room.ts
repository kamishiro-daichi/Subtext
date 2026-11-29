import type { PracticeCopy } from '../i18n/practice';
import { button, element } from '../ui/dom';
import type { RoomScene, RoomState } from './room-scene';

interface RoomDependencies {
  context(canvas: HTMLCanvasElement): WebGL2RenderingContext | null;
  load(): Promise<typeof import('./room-scene')>;
  motion(): MediaQueryList | undefined;
}

const browser: RoomDependencies = {
  context: (canvas) => canvas.getContext('webgl2', { alpha: false, antialias: true }),
  load: () => import('./room-scene'),
  motion: () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'),
};

export function practiceRoom(copy: PracticeCopy, startsOpen: boolean, onToggle: (open: boolean) => void,
  dependencies: RoomDependencies = browser) {
  const display = element('div', 'practice-room');
  display.hidden = true;
  display.setAttribute('aria-hidden', 'true');
  const status = element('p', 'practice-room-status quiet');
  status.setAttribute('role', 'status');
  status.hidden = true;
  const motion = dependencies.motion();
  let state: RoomState = { addressed: false };
  let open = false;
  let usable = true;
  let scene: RoomScene | undefined;
  let context: WebGL2RenderingContext | undefined;
  let canvas: HTMLCanvasElement | undefined;
  let generation = 0;

  function setExpanded(value: boolean): void {
    control.setAttribute('aria-expanded', String(value));
    control.textContent = value ? copy.hideRoom : copy.showRoom;
  }

  function close(): void {
    generation++;
    open = false;
    setExpanded(false);
    control.removeAttribute('aria-busy');
    canvas?.removeEventListener('webglcontextlost', unavailable);
    if (scene) scene.dispose();
    else context?.getExtension('WEBGL_lose_context')?.loseContext();
    scene = undefined;
    context = undefined;
    canvas = undefined;
    display.hidden = true;
    display.replaceChildren();
  }

  function unavailable(): void {
    close();
    usable = false;
    onToggle(false);
    control.setAttribute('aria-disabled', 'true');
    status.hidden = false;
    status.textContent = copy.roomUnavailable;
  }

  async function show(): Promise<void> {
    if (open || !usable) return;
    open = true;
    const attempt = ++generation;
    const surface = element('canvas');
    try {
      context = dependencies.context(surface) ?? undefined;
      if (!context) {
        unavailable();
        return;
      }
      canvas = surface;
      canvas.addEventListener('webglcontextlost', unavailable);
      setExpanded(true);
      control.setAttribute('aria-busy', 'true');
      onToggle(true);
      const { createRoomScene } = await dependencies.load();
      if (attempt !== generation) return;
      scene = createRoomScene(canvas, context, motion?.matches ?? false);
      display.replaceChildren(canvas, element('span', 'room-listener', copy.you));
      display.hidden = false;
      display.dataset.motion = 'static';
      scene.update(state);
      control.removeAttribute('aria-busy');
    } catch {
      if (attempt === generation) unavailable();
    }
  }

  const control = button(copy.showRoom, () => {
    if (open) {
      close();
      onToggle(false);
    } else void show();
  }, 'button link-button practice-room-toggle');
  display.id = 'practice-room-view';
  control.setAttribute('aria-controls', display.id);
  setExpanded(false);

  function handleMotion(): void {
    display.dataset.motion = 'static';
    scene?.reduceMotion(motion?.matches ?? false);
  }
  motion?.addEventListener('change', handleMotion);
  if (startsOpen) void show();

  return {
    control, display, status,
    update(next: RoomState) {
      state = next;
      display.dataset.speaker = next.speaker ?? '';
      display.dataset.addressed = String(next.addressed);
      scene?.update(next);
    },
    dispose() {
      close();
      motion?.removeEventListener('change', handleMotion);
    },
  };
}
