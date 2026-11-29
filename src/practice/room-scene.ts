import {
  BackSide, CapsuleGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, OrthographicCamera,
  Scene, Shape, SphereGeometry, Vector3, WebGLRenderer, type BufferGeometry,
} from 'three';
import './room-scene.css';

export interface RoomState {
  speaker?: string;
  addressed: boolean;
}

export interface RoomScene {
  update(state: RoomState): void;
  reduceMotion(reduced: boolean): void;
  dispose(): void;
}

const paper = 0xffffff;
const ink = 0x000000;
const resting = { addressed: false };

function roundedSlab(width: number, depth: number, height: number, corner: number): ExtrudeGeometry {
  const w = width / 2;
  const d = depth / 2;
  const shape = new Shape();
  shape.moveTo(-w + corner, -d);
  shape.lineTo(w - corner, -d);
  shape.quadraticCurveTo(w, -d, w, -d + corner);
  shape.lineTo(w, d - corner);
  shape.quadraticCurveTo(w, d, w - corner, d);
  shape.lineTo(-w + corner, d);
  shape.quadraticCurveTo(-w, d, -w, d - corner);
  shape.lineTo(-w, -d + corner);
  shape.quadraticCurveTo(-w, -d, -w + corner, -d);
  return new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2);
}

export function createRoomScene(canvas: HTMLCanvasElement, context: WebGL2RenderingContext, reduced: boolean): RoomScene {
  const renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: true });
  renderer.setClearColor(paper);
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  const stage = new Scene();
  const camera = new OrthographicCamera();
  const aim = new Vector3();
  const face = new MeshBasicMaterial({ color: paper });
  const edge = new MeshBasicMaterial({ color: ink, side: BackSide });
  const line = new MeshBasicMaterial({ color: ink });
  const shapes = new Set<BufferGeometry>();
  let width = 0;
  let height = 0;

  function outlined(geometry: BufferGeometry, x: number, y: number, z: number) {
    shapes.add(geometry);
    const packageMesh = new Group();
    const fill = new Mesh(geometry, face);
    const rim = new Mesh(geometry, edge);
    packageMesh.position.set(x, y, z);
    packageMesh.add(fill, rim);
    return { mesh: packageMesh, rim };
  }

  const tableBase = roundedSlab(3.14, 1.48, 0.105, 0.26);
  const tableFace = roundedSlab(2.98, 1.32, 0.05, 0.20);
  const table = new Mesh(tableBase, line);
  const tableTop = new Mesh(tableFace, face);
  shapes.add(tableBase).add(tableFace);
  table.position.y = 0.55;
  tableTop.position.y = 0.606;
  stage.add(table, tableTop);

  const chairBase = roundedSlab(0.69, 0.56, 0.078, 0.16);
  const chairFace = roundedSlab(0.59, 0.46, 0.045, 0.12);
  shapes.add(chairBase).add(chairFace);
  for (const [x, z, rotation] of [[-1.9, -0.39, Math.PI / 2], [-0.78, -1.05, 0], [1.9, -0.28, -Math.PI / 2], [0, 1.02, 0]]) {
    const chair = new Group();
    const base = new Mesh(chairBase, line);
    const top = new Mesh(chairFace, face);
    top.position.y = 0.034;
    chair.add(base, top);
    chair.position.set(x, 0.30, z);
    chair.rotation.y = rotation;
    stage.add(chair);
  }

  const head = new SphereGeometry(0.151, 20, 14);
  const torso = new CapsuleGeometry(0.21, 0.29, 6, 18).scale(1.16, 1, 0.77);
  const figures = [
    { id: 'avery', x: -1.9, z: -0.39, lean: -0.18, scale: 1 },
    { id: 'rin', x: -0.78, z: -1.05, lean: -0.04, scale: 0.95 },
    { id: 'vale', x: 1.9, z: -0.28, lean: 0.17, scale: 1.03 },
  ].map(({ id, x, z, lean, scale }) => {
    const person = new Group();
    person.position.set(x, 0.20, z);
    person.rotation.y = Math.atan2(-x, -z);
    person.rotation.z = lean;
    person.scale.setScalar(scale);
    const shoulders = outlined(torso, 0, 0.47, 0);
    const faceShape = outlined(head, 0, 0.94, 0.025);
    person.add(shoulders.mesh, faceShape.mesh);
    stage.add(person);
    return { id, shoulders: shoulders.rim, head: faceShape.rim };
  });

  let current: RoomState = resting;
  let viewAngle = 0;
  function draw(): void {
    if (!width || !height) return;
    const radians = 0.53 - viewAngle * 0.45;
    camera.position.set(8 * Math.sin(radians), 5.7, 8 * Math.cos(radians));
    aim.set(-0.02, 0.81, viewAngle * 0.15);
    camera.lookAt(aim);
    renderer.render(stage, camera);
  }

  function paint(next: RoomState): void {
    for (const figure of figures) {
      const active = figure.id === next.speaker;
      figure.shoulders.scale.set(active ? 1.29 : 1.19, active ? 1.17 : 1.11, active ? 1.40 : 1.28);
      figure.head.scale.setScalar(active ? 1.46 : 1.27);
    }
    draw();
  }

  function resize(): void {
    const fit = canvas.getBoundingClientRect();
    if (!fit.width || !fit.height || (width === fit.width && height === fit.height)) return;
    width = fit.width;
    height = fit.height;
    const halfHeight = 1.42;
    const halfWidth = Math.max(2.5, halfHeight * width / height);
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfWidth * height / width;
    camera.bottom = -camera.top;
    camera.near = 0.1;
    camera.far = 28;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    draw();
  }

  paint(resting);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  return {
    update(state) {
      if (state.speaker === current.speaker && state.addressed === current.addressed) return;
      current = state;
      if (reduced) return;
      viewAngle = state.addressed ? 1 : 0;
      paint(state);
    },
    reduceMotion(value) {
      if (reduced === value) return;
      reduced = value;
      viewAngle = !reduced && current.addressed ? 1 : 0;
      paint(reduced ? resting : current);
    },
    dispose() {
      observer.disconnect();
      for (const geometry of shapes) geometry.dispose();
      face.dispose();
      edge.dispose();
      line.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
