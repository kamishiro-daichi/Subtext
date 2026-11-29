// Decorative divider between conversation text and its meaning.
export function waterline(): SVGSVGElement {
  const namespace = 'http://www.w3.org/2000/svg';
  const line = document.createElementNS(namespace, 'svg');
  line.setAttribute('class', 'line');
  line.setAttribute('viewBox', '0 0 390 22');
  line.setAttribute('preserveAspectRatio', 'none');
  line.setAttribute('aria-hidden', 'true');
  line.setAttribute('focusable', 'false');
  const path = document.createElementNS(namespace, 'path');
  path.setAttribute('d', 'M0 12 C65 2 130 2 195 12 S325 22 390 12 L390 22 L0 22 Z');
  line.append(path);
  return line;
}
