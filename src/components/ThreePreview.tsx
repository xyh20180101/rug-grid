import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Camera,
  Eye,
  EyeOff,
  Info,
  RotateCcw,
  Scan,
} from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { effectiveDesign } from '../core/design';
import { downloadBlob, safeFileName } from '../core/export';
import {
  findFloorColor,
  floorSettingsLabel,
  floorTextureDef,
  resolveFloorSettings,
} from '../core/floor';
import {
  getFloorTextureCanvas,
  getFloorTextureDataUrl,
} from '../core/floorTextures';
import type { GeoShape } from '../core/geometry';
import {
  findColor,
  materialKey,
  normalizeMaterial,
} from '../core/materials';
import { getTextureCanvas } from '../core/texture';
import type {
  DesignPiece,
  MaterialSpec,
  Project,
} from '../core/types';
import type { ProjectEditor } from '../hooks/useProjectEditor';
import { FloorPicker } from './FloorPicker';
import { MaterialThumb } from './MaterialBits';
import { useToast } from './Toast';

const THICKNESS_M = 0.012;
const CARPET_BASE_Y = 0.0012;
const WALL_THICKNESS = 0.09;
const FLOOR_SIZE_M = 70;
const CAMERA_KEYS = {
  obliqueDir: new THREE.Vector3(0.43, 0.86, 0.68).normalize(),
};

interface ThreeRuntime {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  worldRoot: THREE.Group;
  wallRoot: THREE.Group;
  carpetRoot: THREE.Group;
  keyLight: THREE.DirectionalLight;
  floor: THREE.Mesh;
  host: HTMLDivElement;
  requestRender: () => void;
  lastRoomKey: string | null;
}

function buildShapeGeometry(shape: GeoShape): THREE.Shape {
  const path = new THREE.Shape();
  path.moveTo(shape.start[0], shape.start[1]);
  let current = shape.start;
  for (const seg of shape.segments) {
    if (seg.type === 'L') {
      path.lineTo(seg.to[0], seg.to[1]);
    } else {
      const a0 = Math.atan2(current[1] - seg.center[1], current[0] - seg.center[0]);
      const a1 = Math.atan2(seg.to[1] - seg.center[1], seg.to[0] - seg.center[0]);
      // Shape coordinates follow the 2D top-down y-axis. SVG sweep=1 is a positive-angle
      // traversal in this system, which corresponds to anticlockwise=false in Three.
      path.absarc(seg.center[0], seg.center[1], seg.r, a0, a1, seg.sweep === 0);
    }
    current = seg.to;
  }
  path.closePath();
  return path;
}

function disposeChildren(root: THREE.Object3D): void {
  for (const child of [...root.children]) {
    root.remove(child);
    child.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) value.dispose();
        }
        material.dispose();
      }
    });
  }
}

function wallHeightFor(widthM: number, heightM: number): number {
  return Math.max(1.55, Math.min(2.3, Math.min(widthM, heightM) * 0.85));
}

function fitRadius(widthM: number, heightM: number, wallHeight: number): number {
  return Math.hypot(widthM / 2, (wallHeight * 0.42) + 0.15, heightM / 2) * 1.04;
}

function cameraDistance(
  rt: ThreeRuntime,
  widthM: number,
  heightM: number,
  wallHeight: number,
  includeWalls = true,
): number {
  const aspect = Math.max(0.35, rt.camera.aspect);
  const vFov = THREE.MathUtils.degToRad(rt.camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const radius = includeWalls
    ? fitRadius(widthM, heightM, wallHeight)
    : Math.hypot(widthM, heightM) / 2 * 1.035;
  return (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 1.025;
}

function applyCameraPreset(
  rt: ThreeRuntime,
  project: Project,
  preset: 'oblique' | 'top',
  includeWalls = true,
): void {
  const widthM = project.room.widthCm / 100;
  const heightM = project.room.heightCm / 100;
  const wallHeight = wallHeightFor(widthM, heightM);
  const target = new THREE.Vector3(0, 0.08, 0);
  const dist = cameraDistance(rt, widthM, heightM, wallHeight, preset !== 'top' && includeWalls);
  rt.camera.up.set(0, 1, 0);
  if (preset === 'top') {
    rt.camera.position.set(0, dist, dist * 0.0012);
  } else {
    rt.camera.position.copy(target).addScaledVector(CAMERA_KEYS.obliqueDir, dist);
  }
  rt.controls.target.copy(target);
  const radius = fitRadius(widthM, heightM, wallHeight);
  rt.controls.minDistance = Math.max(0.5, radius * 0.45);
  rt.controls.maxDistance = Math.max(9, radius * 6);
  rt.controls.update();
  rt.requestRender();
}

interface GroupBucket {
  material: MaterialSpec;
  pieces: DesignPiece[];
}

function buildCarpet(
  rt: ThreeRuntime,
  project: Project,
  pieces: DesignPiece[],
): void {
  const { room } = project;
  const tileM = room.tileSizeCm / 100;
  const halfW = room.widthCm / 200;
  const halfH = room.heightCm / 200;
  const buckets = new Map<string, GroupBucket>();
  for (const piece of pieces) {
    if (!piece.material) continue;
    const material = normalizeMaterial(piece.material);
    const key = materialKey(material);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material, pieces: [] };
      buckets.set(key, bucket);
    }
    bucket.pieces.push(piece);
  }

  for (const bucket of buckets.values()) {
    const geometries: THREE.BufferGeometry[] = [];
    for (const piece of bucket.pieces) {
      const shape = buildShapeGeometry(piece.shape);
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: THICKNESS_M,
        bevelEnabled: false,
        curveSegments: 16,
        steps: 1,
      });
      // Shape plane is tile-local [0,1]². Scale the footprint, lay it flat so
      // local y → +Z (the room's top-down y axis), and put its top-left corner
      // on the cell's world position. Rotating +90° sends extrusion depth downward,
      // so translate up by one thickness to put the top face at CARPET_BASE_Y+thickness.
      geometry.scale(tileM, tileM, 1);
      geometry.rotateX(Math.PI / 2);
      const tileX = room.offsetX + piece.col * room.tileSizeCm;
      const tileY = room.offsetY + piece.row * room.tileSizeCm;
      geometry.translate(tileX / 100 - halfW, CARPET_BASE_Y + THICKNESS_M, tileY / 100 - halfH);
      geometries.push(geometry);
    }
    const merged =
      geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
    if (geometries.length > 1) for (const g of geometries) g.dispose();
    if (!merged) continue;
    const color = findColor(project, bucket.material.colorId);
    const canvas = getTextureCanvas(color.hex, bucket.material.textureId, bucket.material.texRotation);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, rt.renderer.capabilities.getMaxAnisotropy());
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      bumpMap: texture,
      bumpScale: 0.012,
      roughness: 0.94,
      metalness: 0,
    });
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `carpet-${bucket.material.colorId}-${bucket.material.textureId}-${bucket.material.texRotation}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    rt.carpetRoot.add(mesh);
  }
}

function buildRoomShell(rt: ThreeRuntime, project: Project): void {
  const widthM = project.room.widthCm / 100;
  const heightM = project.room.heightCm / 100;
  const wallHeight = wallHeightFor(widthM, heightM);
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: '#D7D2C7',
    roughness: 0.95,
    metalness: 0,
  });
  const baseboardMaterial = new THREE.MeshStandardMaterial({
    color: '#ECE8DD',
    roughness: 0.82,
    metalness: 0,
  });

  // Back (-Z) wall and left (-X) wall make a restrained cutaway corner.
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(widthM + WALL_THICKNESS * 2, wallHeight, WALL_THICKNESS),
    wallMaterial,
  );
  back.position.set(0, wallHeight / 2, -heightM / 2 - WALL_THICKNESS / 2);
  back.receiveShadow = true;
  rt.wallRoot.add(back);

  const left = new THREE.Mesh(
    new THREE.BoxGeometry(WALL_THICKNESS, wallHeight, heightM + WALL_THICKNESS * 2),
    wallMaterial,
  );
  left.position.set(-widthM / 2 - WALL_THICKNESS / 2, wallHeight / 2, 0);
  left.receiveShadow = true;
  rt.wallRoot.add(left);

  // Subtle skirting strips catch the light and ground the walls.
  const backBase = new THREE.Mesh(
    new THREE.BoxGeometry(widthM, 0.085, 0.022),
    baseboardMaterial,
  );
  backBase.position.set(0, 0.0425, -heightM / 2 + 0.011);
  backBase.receiveShadow = true;
  rt.wallRoot.add(backBase);

  const leftBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.085, heightM),
    baseboardMaterial,
  );
  leftBase.position.set(-widthM / 2 + 0.011, 0.0425, 0);
  leftBase.receiveShadow = true;
  rt.wallRoot.add(leftBase);

  // Light & shadow frustum follow the room size.
  rt.keyLight.position.set(widthM * 0.36 + 2.2, 5.0 + Math.min(2, widthM * 0.15), heightM * 0.32 + 2.6);
  rt.keyLight.target.position.set(0, 0, 0);
  rt.keyLight.target.updateMatrixWorld();
  const radius = fitRadius(widthM, heightM, wallHeight) * 1.15;
  const shadowCam = rt.keyLight.shadow.camera;
  shadowCam.left = -radius;
  shadowCam.right = radius;
  shadowCam.top = radius;
  shadowCam.bottom = -radius;
  shadowCam.near = 0.5;
  shadowCam.far = 22;
  shadowCam.updateProjectionMatrix();
  rt.keyLight.shadow.bias = -0.00035;
  rt.keyLight.shadow.normalBias = 0.026;
  rt.keyLight.shadow.radius = 3.5;

  rt.scene.fog = new THREE.Fog('#D1CCC0', Math.max(10, radius * 4.2), Math.max(26, radius * 9));
}

/** Creates renderer, lights, controls and the render-on-demand loop. */
function initRuntime(
  host: HTMLDivElement,
  onReady: (rt: ThreeRuntime) => void,
  onError: (message: string) => void,
): () => void {
  let renderer: THREE.WebGLRenderer | null = null;
  let controls: OrbitControls | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let raf = 0;
  let disposed = false;
  try {
    const canvas = document.createElement('canvas');
    canvas.className = 'three-canvas';
    canvas.setAttribute('aria-label', '3D 地毯铺设场景：拖动旋转，双指或滚轮缩放，双指或右键平移。');
    canvas.setAttribute('role', 'img');
    host.appendChild(canvas);
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#D1CCC0');
    const camera = new THREE.PerspectiveCamera(38, 1, 0.025, 90);
    camera.position.set(4, 4.5, 5);
    camera.lookAt(0, 0, 0);

    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.68;
    controls.zoomSpeed = 0.85;
    controls.panSpeed = 0.82;
    controls.screenSpacePanning = true;
    controls.enablePan = true;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI / 2 - 0.025;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    controls.target.set(0, 0.08, 0);

    // Soft overcast studio lighting: warm key + cool fill + broad sky/ground bounce.
    const hemi = new THREE.HemisphereLight('#FFF8EA', '#6D665A', 1.16);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight('#FFF1DA', 2.9);
    keyLight.castShadow = true;
    const compact = Math.min(window.innerWidth, window.innerHeight) < 700;
    keyLight.shadow.mapSize.set(compact ? 1024 : 2048, compact ? 1024 : 2048);
    scene.add(keyLight);
    scene.add(keyLight.target);
    const fill = new THREE.DirectionalLight('#D5E2EC', 0.48);
    fill.position.set(-3.5, 3.2, 2.8);
    scene.add(fill);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(FLOOR_SIZE_M, FLOOR_SIZE_M),
      new THREE.MeshStandardMaterial({ color: '#AAA496', roughness: 0.98, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.004;
    floor.receiveShadow = true;
    scene.add(floor);

    const worldRoot = new THREE.Group();
    worldRoot.name = 'world-root';
    const wallRoot = new THREE.Group();
    wallRoot.name = 'walls';
    const carpetRoot = new THREE.Group();
    carpetRoot.name = 'carpets';
    worldRoot.add(wallRoot, carpetRoot);
    scene.add(worldRoot);

    const renderFrame = () => {
      raf = 0;
      if (disposed || !renderer || !controls) return;
      const changed = controls.update();
      renderer.render(scene, camera);
      if (changed && !disposed) requestRender();
    };
    const requestRender = () => {
      if (disposed || raf) return;
      raf = window.requestAnimationFrame(renderFrame);
    };
    controls.addEventListener('change', requestRender);

    const resize = () => {
      if (disposed || !renderer) return;
      const width = Math.max(1, Math.round(host.clientWidth));
      const height = Math.max(1, Math.round(host.clientHeight));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      requestRender();
    };
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    const runtime: ThreeRuntime = {
      renderer,
      scene,
      camera,
      controls,
      worldRoot,
      wallRoot,
      carpetRoot,
      keyLight,
      floor,
      host,
      requestRender,
      lastRoomKey: null,
    };
    onReady(runtime);
    requestRender();

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      controls?.removeEventListener('change', requestRender);
      controls?.dispose();
      disposeChildren(worldRoot);
      floor.geometry.dispose();
      const floorMaterial = floor.material as THREE.MeshStandardMaterial;
      floorMaterial.map?.dispose();
      floorMaterial.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
      canvas.remove();
    };
  } catch (error) {
    if (raf) cancelAnimationFrame(raf);
    resizeObserver?.disconnect();
    controls?.dispose();
    renderer?.dispose();
    host.replaceChildren();
    onError(
      error instanceof Error
        ? `3D 场景初始化失败：${error.message}`
        : '3D 场景初始化失败，当前浏览器可能未启用 WebGL。',
    );
    return () => {
      // nothing was kept alive
    };
  }
}

interface ThreePreviewProps {
  project: Project;
  editor: ProjectEditor;
}

/**
 * Real-time WebGL preview that consumes the same EffectiveDesign as the 2D editor and
 * purchasing report. Geometry is merged per material, so a 1,000-piece design still
 * draws in as many calls as it has distinct materials, not as many as it has tiles.
 */
export function ThreePreview({ project, editor }: ThreePreviewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<ThreeRuntime | null>(null);
  const floorTextureRef = useRef<THREE.Texture | null>(null);
  const wallsVisibleRef = useRef(true);
  const cameraPresetRef = useRef<'oblique' | 'top'>('oblique');
  const [wallsVisible, setWallsVisible] = useState(true);
  const [cameraPreset, setCameraPresetUi] = useState<'oblique' | 'top'>('oblique');
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [floorPickerOpen, setFloorPickerOpen] = useState(false);
  const toast = useToast();
  // Floor/loss/custom-colour edits keep the same room and cell objects, so the 3D
  // carpet meshes are not rebuilt when only the floor finish changes.
  const design = useMemo(() => effectiveDesign(project), [project.room, project.cells]);
  const floorSettings = resolveFloorSettings(project.floor);
  const floorColor = findFloorColor(project, floorSettings.colorId);
  const floorSwatchUrl = getFloorTextureDataUrl(floorColor.hex, floorSettings.textureId, 96);
  const materials = useMemo(() => {
    const seen = new Set<string>();
    const list: MaterialSpec[] = [];
    for (const piece of design.pieces) {
      if (!piece.material) continue;
      const m = normalizeMaterial(piece.material);
      const key = materialKey(m);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(m);
    }
    return list;
  }, [design]);
  const totalCarpetPieces = design.pieces.filter((piece) => piece.material).length;
  const materialGroups = materials.length;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cleanup: (() => void) | null = null;
    cleanup = initRuntime(
      host,
      (rt) => {
        runtimeRef.current = rt;
      },
      (message) => setInitError(message),
    );
    return () => {
      runtimeRef.current = null;
      cleanup?.();
    };
  }, []);

  // Build / rebuild the world when the shared design changes. The camera is only
  // refitted when room dimensions or the tile module change; edits keep the view.
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    disposeChildren(rt.wallRoot);
    disposeChildren(rt.carpetRoot);
    buildRoomShell(rt, project);
    buildCarpet(rt, project, design.pieces);
    rt.wallRoot.visible = wallsVisibleRef.current;
    const roomKey = `${project.room.widthCm}|${project.room.heightCm}|${project.room.tileSizeCm}`;
    if (rt.lastRoomKey !== roomKey) {
      rt.lastRoomKey = roomKey;
      applyCameraPreset(rt, project, cameraPresetRef.current, wallsVisibleRef.current);
      setCameraPresetUi(cameraPresetRef.current);
    }
    setReady(true);
    rt.requestRender();
  }, [project.room, design]);

  // The floor plane is shared by the whole scene; only its PBR maps and roughness change.
  // Empty cells and keep-out holes have no carpet mesh, so this finish is exposed there.
  useEffect(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    const previous = floorTextureRef.current;
    const texture = new THREE.CanvasTexture(
      getFloorTextureCanvas(floorColor.hex, floorSettings.textureId),
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, rt.renderer.capabilities.getMaxAnisotropy());
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    const def = floorTextureDef(floorSettings.textureId);
    texture.needsUpdate = true;
    const material = rt.floor.material as THREE.MeshStandardMaterial;
    material.map = texture;
    material.bumpMap = texture;
    material.bumpScale = def.bumpScale;
    material.roughness = def.roughness;
    material.metalness = 0;
    material.color.set('#FFFFFF');
    material.needsUpdate = true;
    floorTextureRef.current = texture;
    previous?.dispose();
  }, [floorColor.hex, floorSettings.textureId]);

  // Keep the texture and its bump map anchored to the room centre during scaling.
  useEffect(() => {
    const texture = floorTextureRef.current;
    if (!texture) return;
    const initialRepeat = FLOOR_SIZE_M / floorTextureDef(floorSettings.textureId).periodMeters;
    const repeat = initialRepeat * 100 / floorSettings.scalePercent;
    const offset = (initialRepeat - repeat) / 2;
    texture.repeat.set(repeat, repeat);
    texture.offset.set(offset, offset);
    runtimeRef.current?.requestRender();
  }, [floorColor.hex, floorSettings.textureId, floorSettings.scalePercent]);

  useEffect(() => {
    if (!floorPickerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setFloorPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [floorPickerOpen]);

  useEffect(() => {
    wallsVisibleRef.current = wallsVisible;
    const rt = runtimeRef.current;
    if (rt) {
      rt.wallRoot.visible = wallsVisible;
      rt.requestRender();
    }
  }, [wallsVisible]);

  const applyPreset = (preset: 'oblique' | 'top') => {
    const rt = runtimeRef.current;
    if (!rt) return;
    applyCameraPreset(rt, project, preset, wallsVisible);
    setCameraPresetUi(preset);
    cameraPresetRef.current = preset;
  };

  const captureScreenshot = async () => {
    const rt = runtimeRef.current;
    if (!rt) return;
    try {
      const host = rt.host;
      const cssW = Math.max(1, Math.round(host.clientWidth));
      const cssH = Math.max(1, Math.round(host.clientHeight));
      const factor = Math.max(1.5, Math.min(3, 2800 / Math.max(cssW, cssH)));
      const targetW = Math.round(cssW * factor);
      const targetH = Math.round(cssH * factor);
      const prevDpr = rt.renderer.getPixelRatio();
      const prevSize = new THREE.Vector2();
      rt.renderer.getSize(prevSize);
      rt.renderer.setPixelRatio(1);
      rt.renderer.setSize(targetW, targetH, false);
      rt.camera.aspect = targetW / targetH;
      rt.camera.updateProjectionMatrix();
      rt.renderer.render(rt.scene, rt.camera);
      const blob = await new Promise<Blob | null>((resolve) => rt.renderer.domElement.toBlob(resolve, 'image/png'));
      rt.renderer.setPixelRatio(prevDpr);
      rt.renderer.setSize(prevSize.x, prevSize.y, false);
      rt.camera.aspect = prevSize.x / prevSize.y;
      rt.camera.updateProjectionMatrix();
      rt.requestRender();
      rt.controls.update();
      if (!blob) throw new Error('浏览器没有返回截图数据。');
      downloadBlob(blob, `${safeFileName(project.name)}-3D视角截图.png`);
      toast.notify('已导出当前视角的 3D 截图。', 'success');
    } catch (error) {
      toast.notify(error instanceof Error ? error.message : '3D 截图失败，请重试。', 'error');
    }
  };

  return (
    <div className="three-preview">
      <div className="three-host" ref={hostRef} />
      {initError ? (
        <div className="three-fallback" role="alert">
          <span className="three-fallback__mark">3D</span>
          <h2>3D 预览不可用</h2>
          <p>{initError}</p>
          <p>2D 编辑、采购和导出仍可使用。请启用 WebGL 或更换浏览器后重试。</p>
        </div>
      ) : null}
      {!ready && !initError ? (
        <div className="three-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>正在加载 3D 场景…</span>
        </div>
      ) : null}

      <div className="three-caption">
        <span className="three-caption__badge">实时 3D</span>
        <p>
          {totalCarpetPieces} 片 · {materialGroups} 种材质
          <span className="three-caption__hint">单指旋转 · 双指缩放 / 平移</span>
        </p>
      </div>

      {floorPickerOpen ? (
        <>
          <button
            type="button"
            className="floor-scrim"
            onClick={() => setFloorPickerOpen(false)}
            aria-label="关闭地板设置"
          />
          <FloorPicker project={project} editor={editor} onClose={() => setFloorPickerOpen(false)} />
        </>
      ) : null}

      <div className="three-tools" role="group" aria-label="3D 工具栏">
        <button
          type="button"
          className={`three-tool floor-toggle ${floorPickerOpen ? 'is-active' : ''}`}
          onClick={() => setFloorPickerOpen((value) => !value)}
          aria-haspopup="dialog"
          aria-expanded={floorPickerOpen}
          aria-label={`地板设置。当前：${floorSettingsLabel(project, floorSettings)}`}
        >
          <span className="floor-toggle__swatch" style={{ backgroundImage: `url("${floorSwatchUrl}")` }} />
          地板
        </button>
        <button
          type="button"
          className={`three-tool ${cameraPreset === 'oblique' ? 'is-active' : ''}`}
          onClick={() => applyPreset('oblique')}
          aria-pressed={cameraPreset === 'oblique'}
        >
          <Box size={17} /> 斜视
        </button>
        <button
          type="button"
          className={`three-tool ${cameraPreset === 'top' ? 'is-active' : ''}`}
          onClick={() => applyPreset('top')}
          aria-pressed={cameraPreset === 'top'}
        >
          <Scan size={17} /> 顶视
        </button>
        <button type="button" className="three-tool" onClick={() => applyPreset('oblique')}>
          <RotateCcw size={16} /> 重置
        </button>
        <span className="three-tools__divider" aria-hidden="true" />
        <button
          type="button"
          className={`three-tool ${!wallsVisible ? 'is-active' : ''}`}
          onClick={() => setWallsVisible((v) => !v)}
          aria-pressed={!wallsVisible}
        >
          {wallsVisible ? <EyeOff size={16} /> : <Eye size={16} />}
          {wallsVisible ? '隐藏墙' : '显示墙'}
        </button>
        <button type="button" className="three-tool three-tool--accent" onClick={captureScreenshot}>
          <Camera size={16} /> 截图
        </button>
      </div>

      <aside className="three-legend" aria-label="当前 3D 材质">
        <span className="three-legend__title">
          <Info size={13} aria-hidden="true" /> 已用材质
        </span>
        <div className="three-legend__swatches">
          {materials.slice(0, 7).map((material) => {
            return (
              <MaterialThumb
                key={materialKey(material)}
                project={project}
                material={material}
                className="three-legend__thumb"
              />
            );
          })}
          {materials.length > 7 ? <span className="three-legend__more">+{materials.length - 7}</span> : null}
        </div>
      </aside>
    </div>
  );
}
