// Small DOM helpers. Text only; no HTML strings anywhere.

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} is missing`);
  return el as T;
}

export function setText(id: string, text: string): void {
  byId(id).textContent = text;
}

/** Append a line to an <ol class="log">, keeping at most `max` lines. */
export function logLine(id: string, text: string, max = 200): void {
  const list = byId<HTMLOListElement>(id);
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()}  ${text}`;
  list.append(li);
  while (list.children.length > max) list.firstElementChild?.remove();
  list.scrollTop = list.scrollHeight;
}

export function onClick(id: string, handler: () => void | Promise<void>): void {
  const button = byId<HTMLButtonElement>(id);
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await handler();
    } catch (err) {
      console.error(err);
    } finally {
      button.disabled = false;
    }
  });
}

export function errorText(err: unknown): string {
  if (err instanceof Error) {
    const code = (err as { code?: unknown }).code;
    return code ? `${String(code)}: ${err.message}` : `${err.name}: ${err.message}`;
  }
  return String(err);
}

export function mmss(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
