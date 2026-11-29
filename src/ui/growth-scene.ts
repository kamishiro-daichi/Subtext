import {
  BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial,
  LineDashedMaterial, LineSegments, Mesh, MeshBasicMaterial, OrthographicCamera, Scene, Vector3, WebGLRenderer,
  type Material,
} from 'three';
import type { ZoneAxes } from '../model/growth';

export interface ZoneDrawing {
  current: ZoneAxes;
  previous?: ZoneAxes;
  samples: readonly ZoneAxes[];
  moments: readonly { loads: ZoneAxes; value: number; mode: 'alone' | 'help' | 'repair' }[];
}

const ink = 0x000000;
const paper = 0xffffff;
const wash = 0xf4f4f1;
const quiet = 0x595959;
const rule = 0xd9d9d9;
const joint = new Vector3();
const vertical = new Vector3(0, 1, 0);
const edges = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]] as const;
const corners = ([words, logic, figures]: ZoneAxes) => [
  joint, new Vector3(words, 0, 0), new Vector3(0, logic, 0), new Vector3(0, 0, figures),
];

export function drawGrowthZone(canvas: HTMLCanvasElement, context: WebGL2RenderingContext, drawing: ZoneDrawing): () => void {
  const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: false });
  renderer.setClearColor(paper);
  renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  const scene = new Scene();
  const camera = new OrthographicCamera();
  camera.up.set(0, 0, 1);
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const bounds = [
    ...drawing.current, ...(drawing.previous ?? []), ...drawing.samples.flat(), ...drawing.moments.flatMap(({ loads }) => loads),
  ];
  const extent = bounds.reduce((largest, value) => Math.max(largest, value), 1) * 1.12;
  const center = new Vector3(0, 0, extent * 0.21);
  const sharedInk = new MeshBasicMaterial({ color: ink, depthTest: false });
  const sharedPaper = new MeshBasicMaterial({ color: paper, depthTest: false });
  const dots: Group[] = [];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let azimuth = 0;
  let drag: { id: number; x: number; azimuth: number } | undefined;
  let frame = 0;

  function linePaths(points: Vector3[], links: readonly (readonly [number, number])[], material: LineBasicMaterial | LineDashedMaterial,
    order: number): void {
    const geometry = new BufferGeometry().setFromPoints(links.flatMap(([a, b]) => [points[a], points[b]]));
    const lines = new LineSegments(geometry, material);
    lines.computeLineDistances();
    lines.renderOrder = order;
    geometries.add(geometry);
    materials.add(material);
    scene.add(lines);
  }

  linePaths(corners([extent, extent, extent]), edges.slice(0, 3), new LineBasicMaterial({ color: rule }), 1);

  const points = corners(drawing.current);
  const simplex = new BufferGeometry();
  simplex.setAttribute('position', new Float32BufferAttribute(points.flatMap((point) => point.toArray()), 3));
  simplex.setIndex([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]);
  const fill = new MeshBasicMaterial({ color: wash, side: DoubleSide, depthWrite: false });
  const body = new Mesh(simplex, fill);
  scene.add(body);
  geometries.add(simplex);
  materials.add(fill);

  const soft = new LineBasicMaterial({ color: ink, transparent: true, opacity: 0.20, depthTest: false });
  for (const sample of drawing.samples) linePaths(corners(sample), edges, soft, 2);

  const stroke = new CylinderGeometry(extent * 0.0044, extent * 0.0044, 1, 8);
  geometries.add(stroke);
  materials.add(sharedInk).add(sharedPaper);
  for (const [first, second] of edges) {
    const line = new Mesh(stroke, sharedInk);
    const vector = points[second].clone().sub(points[first]);
    line.position.copy(points[first]).addScaledVector(vector, 0.5);
    line.scale.y = vector.length();
    line.quaternion.setFromUnitVectors(vertical, vector.normalize());
    line.renderOrder = 3;
    scene.add(line);
  }

  if (drawing.previous) {
    linePaths(corners(drawing.previous), edges, new LineDashedMaterial({
      color: quiet, dashSize: extent * 0.019, gapSize: extent * 0.015, depthTest: false,
    }), 4);
  }

  const dotShape = new CircleGeometry(1, 24);
  geometries.add(dotShape);
  for (const { loads, value, mode } of drawing.moments) {
    const dot = new Group();
    const size = extent * (0.017 + Math.min(2, Math.max(0, value)) * 0.004);
    const edge = new Mesh(dotShape, sharedInk);
    edge.renderOrder = 5;
    dot.add(edge);
    if (mode !== 'alone') {
      const open = new Mesh(dotShape, sharedPaper);
      open.scale.setScalar(0.67);
      open.renderOrder = 6;
      dot.add(open);
    }
    dot.scale.setScalar(size);
    dot.position.set(...loads);
    dots.push(dot);
    scene.add(dot);
  }

  function draw(): void {
    frame = 0;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const angle = Math.PI / 4 + (motion.matches ? 0 : azimuth);
    camera.position.set(Math.cos(angle) * extent * 6, Math.sin(angle) * extent * 6, extent * 4.25).add(center);
    camera.lookAt(center);
    const ratio = box.width / box.height;
    const halfHeight = Math.max(extent * 0.69, extent * 0.82 / ratio);
    camera.left = -halfHeight * ratio;
    camera.right = halfHeight * ratio;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.near = 0.01;
    camera.far = extent * 18;
    camera.updateProjectionMatrix();
    for (const dot of dots) dot.quaternion.copy(camera.quaternion);
    const pixelRatio = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(box.width * pixelRatio) || canvas.height !== Math.floor(box.height * pixelRatio)) {
      renderer.setSize(box.width, box.height, false);
    }
    renderer.render(scene, camera);
  }

  function requestDraw(): void {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function start(event: PointerEvent): void {
    if (motion.matches || !event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, azimuth };
    canvas.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent): void {
    if (!drag || drag.id !== event.pointerId) return;
    // A shallow turn keeps the printed axis labels close to their projected axes.
    azimuth = Math.min(0.23, Math.max(-0.23, drag.azimuth + (event.clientX - drag.x) / 480));
    requestDraw();
  }

  function end(): void { drag = undefined; }
  function motionChanged(): void {
    end();
    requestDraw();
  }

  canvas.addEventListener('pointerdown', start);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('lostpointercapture', end);
  motion.addEventListener('change', motionChanged);
  const observer = new ResizeObserver(requestDraw);
  observer.observe(canvas);
  requestDraw();

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    motion.removeEventListener('change', motionChanged);
    canvas.removeEventListener('pointerdown', start);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('lostpointercapture', end);
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
