// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { practiceMessages } from '../i18n/practice';
import { practiceRoom } from './room';
import type { RoomScene } from './room-scene';

const copy = practiceMessages.en;

function setup(available = true) {
  const lose = vi.fn();
  const context = { getExtension: () => ({ loseContext: lose }) } as unknown as WebGL2RenderingContext;
  const scene = {
    update: vi.fn<RoomScene['update']>(),
    reduceMotion: vi.fn<RoomScene['reduceMotion']>(),
    dispose: vi.fn<RoomScene['dispose']>(),
  };
  const createRoomScene = vi.fn(() => scene);
  const load = vi.fn(async () => ({ createRoomScene }));
  const motion = Object.assign(new EventTarget(), { matches: true }) as MediaQueryList;
  const activate = vi.fn();
  const room = practiceRoom(copy, false, activate, {
    context: () => available ? context : null,
    load,
    motion: () => motion,
  });
  return { ...room, createRoomScene, load, activate, motion, scene, context, lose };
}

describe('optional practice room', () => {
  it('loads only on request, applies latest state, and releases the scene', async () => {
    const room = setup();
    expect(room.display.hidden).toBe(true);
    expect(room.load).not.toHaveBeenCalled();
    room.control.click();
    room.update({ speaker: 'rin', addressed: true });
    await Promise.resolve();
    expect(room.createRoomScene).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), room.context, true);
    expect(room.scene.update).toHaveBeenCalledWith({ speaker: 'rin', addressed: true });
    expect(room.display.dataset.motion).toBe('static');
    expect(room.control.getAttribute('aria-expanded')).toBe('true');
    expect(room.display.hidden).toBe(false);
    expect(room.display.querySelector('.room-listener')?.textContent).toBe('You');
    room.motion.dispatchEvent(new Event('change'));
    expect(room.scene.reduceMotion).toHaveBeenCalledWith(true);
    room.control.click();
    expect(room.scene.dispose).toHaveBeenCalledTimes(1);
    expect(room.display.hidden).toBe(true);
    expect(room.control.getAttribute('aria-expanded')).toBe('false');
    expect(room.activate.mock.calls).toEqual([[true], [false]]);
  });

  it('does not load the renderer if WebGL is unavailable', () => {
    const room = setup(false);
    room.control.click();
    expect(room.load).not.toHaveBeenCalled();
    expect(room.control.getAttribute('aria-disabled')).toBe('true');
    expect(room.display.hidden).toBe(true);
    expect(room.status.hidden).toBe(false);
    expect(room.status.textContent).toBe(copy.roomUnavailable);
  });

  it('does not retain a renderer when a round ends during its import', async () => {
    const room = setup();
    room.control.click();
    room.dispose();
    await Promise.resolve();
    expect(room.createRoomScene).not.toHaveBeenCalled();
    expect(room.lose).toHaveBeenCalledTimes(1);
    expect(room.display.hidden).toBe(true);
  });
});
