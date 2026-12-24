import * as THREE from 'three';
import { Text as TroikaText, preloadFont } from 'troika-three-text';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import type {
  AspectRatio,
  Board2DLyricLine,
  Board2DLyricStyle,
  Board2DLyricWord,
  Board3DCameraPose,
  Board3DCameraStop,
  Board3DPhoto,
  Board3DSettings,
  Board3DTextFacing,
  Board3DTextPreset,
  BoardFrameStyle,
  BoardGizmoMode,
} from '../types/project';
import { ASPECT_DIMENSIONS, DEFAULT_BOARD2D_LYRIC_STYLE } from '../types/project';
import {
  BOARD3D_FAR,
  BOARD3D_FOV,
  BOARD3D_NEAR,
  buildCameraPathPoints,
  clampCameraFov,
  compute3DLyricPoseInFrontOfCamera,
  computeFocusPlanePlacement,
  computeSurfacePlacement,
  getCameraBasis,
  getPhotoWorldSize,
  sampleBoard3DCamera,
} from './boardCamera3d';
import { hasDevanagari, splitLineIntoEstimatedWords } from './boardLyricsMath';
import { sanitizeLyricText } from './lyricText';

const DEVANAGARI_FONT_URL =
  'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/notosansdevanagari/NotoSansDevanagari%5Bwdth%2Cwght%5D.ttf';
const LATIN_FALLBACK_URL =
  'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/plusjakartasans/PlusJakartaSans%5Bwght%5D.ttf';

const FONT_URLS: Record<string, string> = {
  'Plus Jakarta Sans': LATIN_FALLBACK_URL,
  Montserrat: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/montserrat/Montserrat%5Bwght%5D.ttf',
  'Playfair Display': 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf',
  'Space Grotesk': 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf',
  'Noto Sans': 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/notosans/NotoSans%5Bwdth%2Cwght%5D.ttf',
  'Noto Sans Devanagari': DEVANAGARI_FONT_URL,
};

export type BoardRenderView = 'fly' | 'overview-top' | 'overview-side';
export type GizmoAxis = 'x' | 'y' | 'z' | 'xy' | 'uniform';

export interface OverviewViewState {
  panX: number;
  panY: number;
  panZ: number;
  zoom: number; // world units visible vertically = 18 / zoom
}

export interface Board3DRenderOptions {
  view: BoardRenderView;
  aspect: AspectRatio;
  time: number;
  overridePose?: Board3DCameraPose;
  overview?: OverviewViewState;
  selectedId?: string | null;
  gizmoMode?: BoardGizmoMode;
  gizmoSpace?: 'world' | 'local';
  activeGizmoAxis?: GizmoAxis | null;
  showHelpers?: boolean; // camera path + move handles + selection border (false during export)
  showGrid?: boolean;
  themeBgHex?: number;
  disablePostFx?: boolean;
}

export interface WordPlacementHit {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  hitPhotoId: string | null;
}

interface PhotoEntry {
  group: THREE.Group;
  photoMesh: THREE.Mesh;
  frameMesh: THREE.Mesh;
  outlineMesh: THREE.LineLoop;
  texture: THREE.Texture | null;
  urlKey: string;
  frameStyle: BoardFrameStyle;
  width: number;
  height: number;
  pose: { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number };
}

interface WordEntry {
  id: string;
  lineId: string;
  wordIndex: number;
  group: THREE.Group;
  mainMesh: TroikaText;
  extrudeMeshes: TroikaText[];
  glassCardMesh: THREE.Mesh | null;
  glassBorderMesh: THREE.LineLoop | null;
  pickPlane: THREE.Mesh;
  outlineMesh: THREE.LineLoop;
  word: Board2DLyricWord;
  line: Board2DLyricLine;
  style: Board2DLyricStyle;
  facing: Board3DTextFacing;
  styleKey: string;
  textKey: string;
  fullText: string;
  lastText: string;
  baseScale: number;
  baseFontSize: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  baseRotX: number;
  baseRotY: number;
  baseRotZ: number;
  liveOverride: boolean;
}

const _vec2 = new THREE.Vector2();
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _colorTmp = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/** Query the WebGL device's maximum texture size once safely. */
export function queryWebGLMaxTextureSize(): number {
  if (typeof document === 'undefined') return 4096;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return 4096;
    const max = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return Math.max(2048, Math.min(16384, max));
  } catch {
    return 4096;
  }
}

function createPlaceholderTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2B2930';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#49454F';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.fillStyle = '#CAC4D0';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.slice(0, 16), 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function darkenHex(hex: string, factor = 0.38): string {
  try {
    _colorTmp.set(hex || '#FFFFFF');
    _colorTmp.multiplyScalar(factor);
    return `#${_colorTmp.getHexString()}`;
  } catch {
    return '#1E1B24';
  }
}

/**
 * Pure HD Three.js WebGL renderer shared by BOTH live preview and video export.
 * Renders full-resolution photos, per-word 3D Troika typography (Clean, Bold outline,
 * Neon glow, Gradient, Glass, 3D thick), optional Bokeh soft focus, and Overview helpers.
 */
export class Board3DRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly isSoftwareGl: boolean;
  public readonly maxTextureSize: number;
  public readonly maxAnisotropy: number;
  public readonly scene: THREE.Scene;
  public readonly flyCamera: THREE.PerspectiveCamera;
  public readonly overviewCamera: THREE.OrthographicCamera;
  public readonly gizmoRoot: THREE.Group;

  private readonly textureLoader = new THREE.TextureLoader();
  private readonly photoGroup = new THREE.Group();
  private readonly lyricsGroup = new THREE.Group();
  private readonly helpersGroup = new THREE.Group();
  private readonly gridHelper: THREE.GridHelper;
  private readonly stopMarkersGroup = new THREE.Group();
  private readonly pathLine: THREE.Line;
  private readonly cameraIndicator: THREE.Group;
  private readonly raycaster = new THREE.Raycaster();

  private photoEntries = new Map<string, PhotoEntry>();
  private wordEntries = new Map<string, WordEntry>();
  private pendingLoads = new Set<string>();
  private disposed = false;

  private gizmoTranslateGroup = new THREE.Group();
  private gizmoRotateGroup = new THREE.Group();
  private gizmoScaleGroup = new THREE.Group();
  private gizmoHitTargets: THREE.Object3D[] = [];
  private gizmoVisualMats = new Map<GizmoAxis, THREE.MeshBasicMaterial[]>();

  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bokehPass: BokehPass | null = null;
  private postFxFailed = false;
  private viewportW = 360;
  private viewportH = 640;

  private currentAspect: AspectRatio = '9:16';
  private onAsyncLoad?: () => void;

  constructor(options?: { canvas?: HTMLCanvasElement; preserveDrawingBuffer?: boolean; onAsyncLoad?: () => void }) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.onAsyncLoad = options?.onAsyncLoad;

    this.renderer = new THREE.WebGLRenderer({
      canvas: options?.canvas,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: Boolean(options?.preserveDrawingBuffer),
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.maxAnisotropy = Math.max(1, this.renderer.capabilities.getMaxAnisotropy());
    const gl = this.renderer.getContext();
    this.maxTextureSize = Math.max(2048, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0e0d11);

    this.flyCamera = new THREE.PerspectiveCamera(BOARD3D_FOV, 9 / 16, BOARD3D_NEAR, BOARD3D_FAR);
    this.flyCamera.rotation.order = 'YXZ';
    this.overviewCamera = new THREE.OrthographicCamera(-9, 9, 9, -9, -120, 120);

    this.scene.add(this.photoGroup);
    this.scene.add(this.lyricsGroup);
    this.scene.add(this.helpersGroup);

    // Preload Latin & Devanagari fonts safely in browser (fails gracefully offline)
    if (typeof window !== 'undefined') {
      try {
        preloadFont(
          {
            font: LATIN_FALLBACK_URL,
            characters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?\'-:; ',
          },
          () => {},
        );
        preloadFont(
          {
            font: DEVANAGARI_FONT_URL,
            characters: 'अआइईउऊएऐओऔकखगघचछजझटठडढणतथदधनपफबभमयरलवशषसहक्षत्रज्ञािीुूेैोौंः्।',
          },
          () => {},
        );
      } catch {
        /* ignore offline preload failure */
      }
    }

    this.gridHelper = new THREE.GridHelper(64, 32, 0x49454f, 0x26232d);
    this.gridHelper.position.y = -4.2;
    this.helpersGroup.add(this.gridHelper);

    const pathGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const pathMat = new THREE.LineBasicMaterial({ color: 0xd0bcff, transparent: true, opacity: 0.9 });
    this.pathLine = new THREE.Line(pathGeo, pathMat);
    this.helpersGroup.add(this.pathLine);
    this.helpersGroup.add(this.stopMarkersGroup);

    this.cameraIndicator = this.buildCameraIndicator();
    this.helpersGroup.add(this.cameraIndicator);

    this.gizmoRoot = new THREE.Group();
    this.gizmoRoot.visible = false;
    this.gizmoRoot.renderOrder = 999;
    this.buildGizmo();
    this.scene.add(this.gizmoRoot);
  }

  public getMaxTextureSize(): number {
    return this.maxTextureSize;
  }

  private buildCameraIndicator(): THREE.Group {
    const group = new THREE.Group();
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.72, 4),
      new THREE.MeshBasicMaterial({ color: 0xd0bcff, wireframe: true }),
    );
    cone.rotation.x = Math.PI / 2;
    cone.rotation.y = Math.PI / 4;
    cone.position.z = -0.36;
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    group.add(cone, core);
    return group;
  }

  private registerAxisMat(axis: GizmoAxis, colorHex: number): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.95,
    });
    const list = this.gizmoVisualMats.get(axis) ?? [];
    list.push(mat);
    this.gizmoVisualMats.set(axis, list);
    return mat;
  }

  private addHitTarget(obj: THREE.Object3D, axis: GizmoAxis, parent: THREE.Object3D) {
    obj.userData.gizmoAxis = axis;
    this.gizmoHitTargets.push(obj);
    parent.add(obj);
  }

  private buildGizmo() {
    const hitMat = new THREE.MeshBasicMaterial({
      visible: false,
      depthTest: false,
      depthWrite: false,
    });

    const axes: Array<{ axis: 'x' | 'y' | 'z'; color: number; dir: THREE.Vector3; rot: THREE.Euler }> = [
      { axis: 'x', color: 0xef4444, dir: new THREE.Vector3(1, 0, 0), rot: new THREE.Euler(0, 0, -Math.PI / 2) },
      { axis: 'y', color: 0x22c55e, dir: new THREE.Vector3(0, 1, 0), rot: new THREE.Euler(0, 0, 0) },
      { axis: 'z', color: 0x3b82f6, dir: new THREE.Vector3(0, 0, 1), rot: new THREE.Euler(Math.PI / 2, 0, 0) },
    ];

    for (const a of axes) {
      const mat = this.registerAxisMat(a.axis, a.color);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 10), mat);
      shaft.position.copy(a.dir).multiplyScalar(0.5);
      shaft.rotation.copy(a.rot);
      shaft.renderOrder = 1000;
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 12), mat);
      head.position.copy(a.dir).multiplyScalar(1.08);
      head.rotation.copy(a.rot);
      head.renderOrder = 1000;
      this.gizmoTranslateGroup.add(shaft, head);

      const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.45, 8), hitMat);
      hit.position.copy(a.dir).multiplyScalar(0.68);
      hit.rotation.copy(a.rot);
      this.addHitTarget(hit, a.axis, this.gizmoTranslateGroup);
    }
    const xyMat = this.registerAxisMat('xy', 0xfacc15);
    const centerBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), xyMat);
    centerBox.renderOrder = 1001;
    this.gizmoTranslateGroup.add(centerBox);
    const centerHit = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), hitMat);
    this.addHitTarget(centerHit, 'xy', this.gizmoTranslateGroup);

    for (const a of axes) {
      const mat = this.registerAxisMat(a.axis, a.color);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.032, 10, 40), mat);
      if (a.axis === 'x') ring.rotation.y = Math.PI / 2;
      if (a.axis === 'y') ring.rotation.x = Math.PI / 2;
      ring.renderOrder = 1000;
      this.gizmoRotateGroup.add(ring);

      const hit = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.24, 8, 24), hitMat);
      if (a.axis === 'x') hit.rotation.y = Math.PI / 2;
      if (a.axis === 'y') hit.rotation.x = Math.PI / 2;
      this.addHitTarget(hit, a.axis, this.gizmoRotateGroup);
    }

    for (const a of axes) {
      const mat = this.registerAxisMat(a.axis, a.color);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), mat);
      shaft.position.copy(a.dir).multiplyScalar(0.45);
      shaft.rotation.copy(a.rot);
      shaft.renderOrder = 1000;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mat);
      box.position.copy(a.dir).multiplyScalar(0.95);
      box.renderOrder = 1000;
      this.gizmoScaleGroup.add(shaft, box);

      const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.35, 8), hitMat);
      hit.position.copy(a.dir).multiplyScalar(0.65);
      hit.rotation.copy(a.rot);
      this.addHitTarget(hit, a.axis, this.gizmoScaleGroup);
    }
    const uniMat = this.registerAxisMat('uniform', 0xfacc15);
    const uniBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), uniMat);
    uniBox.renderOrder = 1001;
    this.gizmoScaleGroup.add(uniBox);
    const uniHit = new THREE.Mesh(new THREE.SphereGeometry(0.44, 10, 10), hitMat);
    this.addHitTarget(uniHit, 'uniform', this.gizmoScaleGroup);

    this.gizmoRoot.add(this.gizmoTranslateGroup, this.gizmoRotateGroup, this.gizmoScaleGroup);
  }

  private ensureBokehComposer(): boolean {
    if (this.isSoftwareGl || this.postFxFailed) return false;
    if (this.composer && this.bokehPass && this.renderPass) return true;
    try {
      const composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.flyCamera);
      const bokehPass = new BokehPass(this.scene, this.flyCamera, {
        focus: 4.6,
        aperture: 0.00018,
        maxblur: 0.0065,
      });
      composer.addPass(renderPass);
      composer.addPass(bokehPass);
      composer.setSize(this.viewportW, this.viewportH);
      this.composer = composer;
      this.renderPass = renderPass;
      this.bokehPass = bokehPass;
      return true;
    } catch {
      this.postFxFailed = true;
      this.composer?.dispose();
      this.composer = null;
      this.renderPass = null;
      this.bokehPass = null;
      return false;
    }
  }

  public setSize(width: number, height: number) {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    this.viewportW = w;
    this.viewportH = h;
    this.renderer.setSize(w, h, false);
    this.flyCamera.aspect = w / h;
    this.flyCamera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  }

  public setThemeBackground(hex: number) {
    this.scene.background = new THREE.Color(hex);
  }

  /** Synchronize pure HD photo planes, loading textures at full resolution up to MAX_TEXTURE_SIZE. */
  public syncPhotos(photos: Board3DPhoto[]) {
    const activeIds = new Set(photos.map((p) => p.id));

    for (const [id, entry] of this.photoEntries.entries()) {
      if (!activeIds.has(id)) {
        this.disposePhotoEntry(entry);
        this.photoGroup.remove(entry.group);
        this.photoEntries.delete(id);
      }
    }

    for (const photo of photos) {
      const size = getPhotoWorldSize(photo);
      const frameStyle: BoardFrameStyle = photo.frameStyle || 'none';
      let entry = this.photoEntries.get(photo.id);

      if (!entry) {
        entry = this.createPhotoEntry(photo, size.width, size.height, frameStyle);
        this.photoEntries.set(photo.id, entry);
        this.photoGroup.add(entry.group);
      } else if (
        Math.abs(entry.width - size.width) > 0.002 ||
        Math.abs(entry.height - size.height) > 0.002 ||
        entry.frameStyle !== frameStyle
      ) {
        this.rebuildPhotoGeometry(entry, size.width, size.height, frameStyle);
      }

      entry.pose = {
        x: photo.x,
        y: photo.y,
        z: photo.z,
        rotX: photo.rotX || 0,
        rotY: photo.rotY || 0,
        rotZ: photo.rotZ || 0,
      };
      entry.group.position.set(photo.x, photo.y, photo.z);
      entry.group.rotation.order = 'YXZ';
      entry.group.rotation.set(
        THREE.MathUtils.degToRad(photo.rotX || 0),
        THREE.MathUtils.degToRad(photo.rotY || 0),
        THREE.MathUtils.degToRad(photo.rotZ || 0),
      );

      if (photo.photoUrl && entry.urlKey !== photo.photoUrl && !this.pendingLoads.has(`${photo.id}:${photo.photoUrl}`)) {
        this.loadPhotoTexture(photo.id, photo.photoUrl);
      }
    }
  }

  private createPhotoEntry(photo: Board3DPhoto, width: number, height: number, frameStyle: BoardFrameStyle): PhotoEntry {
    const group = new THREE.Group();
    group.userData = { entityType: 'photo', entityId: photo.id };

    const placeholder = createPlaceholderTexture(photo.name);
    const photoMat = new THREE.MeshBasicMaterial({
      map: placeholder,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), photoMat);
    photoMesh.position.z = 0;
    photoMesh.userData = { entityType: 'photo', entityId: photo.id };

    const frameMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const frameMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.018), frameMat);
    frameMesh.position.z = -0.012;
    frameMesh.visible = false;
    frameMesh.userData = { entityType: 'photo', entityId: photo.id };

    const outlineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.5, -0.5, 0.025),
      new THREE.Vector3(0.5, -0.5, 0.025),
      new THREE.Vector3(0.5, 0.5, 0.025),
      new THREE.Vector3(-0.5, 0.5, 0.025),
    ]);
    const outlineMat = new THREE.LineBasicMaterial({ color: 0xd0bcff });
    const outlineMesh = new THREE.LineLoop(outlineGeo, outlineMat);
    outlineMesh.visible = false;

    group.add(frameMesh, photoMesh, outlineMesh);

    const entry: PhotoEntry = {
      group,
      photoMesh,
      frameMesh,
      outlineMesh,
      texture: placeholder,
      urlKey: '',
      frameStyle,
      width,
      height,
      pose: { x: photo.x, y: photo.y, z: photo.z, rotX: photo.rotX || 0, rotY: photo.rotY || 0, rotZ: photo.rotZ || 0 },
    };
    this.rebuildPhotoGeometry(entry, width, height, frameStyle);
    return entry;
  }

  private rebuildPhotoGeometry(entry: PhotoEntry, width: number, height: number, style: BoardFrameStyle) {
    entry.width = width;
    entry.height = height;
    entry.frameStyle = style;

    entry.photoMesh.geometry.dispose();
    entry.photoMesh.geometry = new THREE.PlaneGeometry(width, height);

    if (style === 'none') {
      entry.frameMesh.visible = false;
      entry.photoMesh.position.set(0, 0, 0);
      entry.outlineMesh.scale.set(width + 0.06, height + 0.06, 1);
      entry.outlineMesh.position.set(0, 0, 0.02);
    } else if (style === 'thin') {
      entry.frameMesh.visible = true;
      const border = Math.max(0.08, Math.min(0.16, width * 0.032));
      entry.frameMesh.geometry.dispose();
      entry.frameMesh.geometry = new THREE.BoxGeometry(width + border * 2, height + border * 2, 0.018);
      entry.frameMesh.position.set(0, 0, -0.014);
      entry.photoMesh.position.set(0, 0, 0.004);
      entry.outlineMesh.scale.set(width + border * 2 + 0.06, height + border * 2 + 0.06, 1);
      entry.outlineMesh.position.set(0, 0, 0.025);
    } else {
      entry.frameMesh.visible = true;
      const side = Math.max(0.16, width * 0.065);
      const top = Math.max(0.16, width * 0.065);
      const bottom = Math.max(0.56, width * 0.22);
      const fw = width + side * 2;
      const fh = height + top + bottom;
      const yOffset = (bottom - top) / 2;
      entry.frameMesh.geometry.dispose();
      entry.frameMesh.geometry = new THREE.BoxGeometry(fw, fh, 0.02);
      entry.frameMesh.position.set(0, -yOffset, -0.014);
      entry.photoMesh.position.set(0, 0, 0.004);
      entry.outlineMesh.scale.set(fw + 0.06, fh + 0.06, 1);
      entry.outlineMesh.position.set(0, -yOffset, 0.025);
    }
  }

  private applyHighQualityTextureParams(tex: THREE.Texture) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
  }

  private loadPhotoTexture(photoId: string, url: string) {
    const loadId = `${photoId}:${url}`;
    this.pendingLoads.add(loadId);
    this.textureLoader.load(
      url,
      (tex) => {
        this.pendingLoads.delete(loadId);
        if (this.disposed) {
          tex.dispose();
          return;
        }
        const entry = this.photoEntries.get(photoId);
        if (!entry) {
          tex.dispose();
          return;
        }
        this.applyHighQualityTextureParams(tex);
        const mat = entry.photoMesh.material as THREE.MeshBasicMaterial;
        const prev = entry.texture;
        entry.texture = tex;
        entry.urlKey = url;
        mat.map = tex;
        mat.needsUpdate = true;
        if (prev && prev !== tex) prev.dispose();
        this.onAsyncLoad?.();
      },
      undefined,
      () => {
        this.pendingLoads.delete(loadId);
      },
    );
  }

  public syncCameraPath(stops: Board3DCameraStop[]) {
    const pts = buildCameraPathPoints(stops, 16).map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.pathLine.geometry.dispose();
    this.pathLine.geometry = new THREE.BufferGeometry().setFromPoints(
      pts.length >= 2 ? pts : [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0)],
    );
    this.pathLine.visible = pts.length >= 2;

    while (this.stopMarkersGroup.children.length > 0) {
      const child = this.stopMarkersGroup.children[0] as THREE.Mesh;
      this.stopMarkersGroup.remove(child);
      child.geometry?.dispose();
      if (child.material instanceof THREE.Material) child.material.dispose();
    }

    const sorted = [...stops].sort((a, b) => a.time - b.time);
    sorted.forEach((stop) => {
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({
          color: stop.targetType === 'lyric' ? 0xefb8c8 : 0xd0bcff,
        }),
      );
      marker.position.set(stop.x, stop.y, stop.z);
      marker.userData = { stopId: stop.id, stopTime: stop.time };
      this.stopMarkersGroup.add(marker);
    });
  }

  private resolveWordStyle(
    base: Board2DLyricStyle | undefined,
    line: Board2DLyricLine,
    word: Board2DLyricWord,
  ): Board2DLyricStyle {
    return {
      ...DEFAULT_BOARD2D_LYRIC_STYLE,
      ...(base || {}),
      ...(line.styleOverride || {}),
      ...(word.styleOverride || {}),
    };
  }

  private pickFontUrl(fontName: string, text: string): string {
    if (hasDevanagari(text)) return DEVANAGARI_FONT_URL;
    return FONT_URLS[fontName] ?? LATIN_FALLBACK_URL;
  }

  /** Synchronize per-word 3D WebGL troika-three-text meshes with rich presets & 3D tilt. */
  public syncLyrics(lines: Board2DLyricLine[], stops: Board3DCameraStop[], baseStyle?: Board2DLyricStyle, defaultFov = BOARD3D_FOV) {
    const activeIds = new Set<string>();

    for (const line of lines) {
      const words = line.words?.length
        ? line.words
        : splitLineIntoEstimatedWords(line.text, line.start, line.end, line.lineId);

      words.forEach((w, idx) => {
        const wordId = w.id || `${line.lineId}:w:${idx}`;
        activeIds.add(wordId);

        const clean = sanitizeLyricText(w.text) || w.text;
        const style = this.resolveWordStyle(baseStyle, line, w);
        const preset: Board3DTextPreset = style.preset ?? 'clean';
        const facing: Board3DTextFacing = w.facing ?? style.facing ?? 'fixed';
        const opacity = style.opacity ?? 1;
        const glow = style.glow ?? (preset === 'neon-glow' ? 55 : 0);
        const thickness = style.thickness ?? (preset === '3d-thick' ? 50 : 0);
        const outlineColor = style.outlineColor ?? '#000000';

        const textKey = `${clean}|${w.start}|${w.end}`;
        const styleKey = [
          style.font,
          style.fontSize,
          style.color,
          style.outline ? 1 : 0,
          outlineColor,
          style.shadow ? 1 : 0,
          preset,
          opacity,
          glow,
          thickness,
          facing,
          style.revealStyle,
        ].join('|');

        let entry = this.wordEntries.get(wordId);
        if (!entry || entry.textKey !== textKey || entry.styleKey !== styleKey) {
          if (entry) {
            this.disposeWordEntry(entry);
            this.lyricsGroup.remove(entry.group);
          }
          entry = this.createWordEntry(wordId, line, idx, w, clean, style, facing, textKey, styleKey);
          this.wordEntries.set(wordId, entry);
          this.lyricsGroup.add(entry.group);
        } else {
          entry.word = w;
          entry.line = line;
          entry.style = style;
          entry.facing = facing;
        }

        // Compute world pose: placed words keep their exact surface/focus coordinates;
        // unplaced fallback words fan nicely in front of camera at word.start
        let pose: { x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number; scale: number };
        if (w.placed3d && w.x !== undefined && w.y !== undefined && w.z !== undefined) {
          pose = {
            x: w.x,
            y: w.y,
            z: w.z,
            rotX: w.rotX ?? 0,
            rotY: w.rotY ?? 0,
            rotZ: w.rotZ ?? 0,
            scale: w.scale ?? 1,
          };
        } else if (line.placed3d && line.x !== undefined && line.y !== undefined && line.z !== undefined) {
          const offsetX = (idx - (words.length - 1) / 2) * 0.9;
          pose = {
            x: line.x + offsetX,
            y: line.y,
            z: line.z,
            rotX: line.rotX ?? 0,
            rotY: line.rotY ?? 0,
            rotZ: line.rotZ ?? 0,
            scale: line.scale ?? 1,
          };
        } else {
          const camPose = sampleBoard3DCamera(stops, w.start, defaultFov);
          const basis = getCameraBasis(camPose);
          const horiz = (idx - (words.length - 1) / 2) * 0.72;
          const vert = style.position === 'top' ? 0.9 : style.position === 'center' ? 0 : -0.55;
          const raw = compute3DLyricPoseInFrontOfCamera(stops, w.start, 4.6, vert, camPose);
          pose = {
            ...raw,
            x: raw.x + basis.right.x * horiz,
            y: raw.y + basis.right.y * horiz,
            z: raw.z + basis.right.z * horiz,
          };
        }

        entry.baseScale = Math.max(0.2, Math.min(4.5, pose.scale));
        entry.baseX = pose.x;
        entry.baseY = pose.y;
        entry.baseZ = pose.z;
        entry.baseRotX = pose.rotX;
        entry.baseRotY = pose.rotY;
        entry.baseRotZ = pose.rotZ;
        entry.liveOverride = false;

        entry.group.position.set(pose.x, pose.y, pose.z);
        entry.group.rotation.order = 'YXZ';
        entry.group.rotation.set(
          THREE.MathUtils.degToRad(pose.rotX),
          THREE.MathUtils.degToRad(pose.rotY),
          THREE.MathUtils.degToRad(pose.rotZ),
        );
        entry.group.scale.setScalar(entry.baseScale);
      });
    }

    for (const [id, entry] of this.wordEntries.entries()) {
      if (!activeIds.has(id)) {
        this.disposeWordEntry(entry);
        this.lyricsGroup.remove(entry.group);
        this.wordEntries.delete(id);
      }
    }
  }

  private createWordEntry(
    wordId: string,
    line: Board2DLyricLine,
    wordIndex: number,
    word: Board2DLyricWord,
    cleanText: string,
    style: Board2DLyricStyle,
    facing: Board3DTextFacing,
    textKey: string,
    styleKey: string,
  ): WordEntry {
    const group = new THREE.Group();
    group.userData = { entityType: 'word', entityId: wordId };
    group.renderOrder = 14;

    const worldFontSize = Math.max(0.22, Math.min(1.05, (style.fontSize || 52) / 110));
    const fontUrl = this.pickFontUrl(style.font, cleanText);
    const preset: Board3DTextPreset = style.preset ?? 'clean';
    const glowNorm = Math.max(0, Math.min(1, (style.glow ?? (preset === 'neon-glow' ? 55 : 0)) / 100));
    const thickNorm = Math.max(0, Math.min(1, (style.thickness ?? (preset === '3d-thick' ? 50 : 0)) / 100));
    const outlineCol = style.outlineColor || '#000000';

    const mainMesh = new TroikaText();
    mainMesh.text = cleanText;
    mainMesh.font = fontUrl;
    mainMesh.fontSize = worldFontSize;
    mainMesh.anchorX = 'center';
    mainMesh.anchorY = 'middle';
    mainMesh.textAlign = 'center';
    mainMesh.color = style.color || '#FFFFFF';
    mainMesh.depthOffset = -1;
    mainMesh.renderOrder = 16;
    mainMesh.userData = { entityType: 'word', entityId: wordId };

    if (preset === 'bold-outline') {
      mainMesh.outlineWidth = worldFontSize * 0.115;
      mainMesh.outlineColor = outlineCol;
      mainMesh.outlineBlur = glowNorm * worldFontSize * 0.18;
      mainMesh.outlineOpacity = 0.96;
    } else if (preset === 'neon-glow') {
      const neonGlow = Math.max(0.35, glowNorm);
      mainMesh.outlineWidth = worldFontSize * (0.04 + neonGlow * 0.05);
      mainMesh.outlineColor = outlineCol !== '#000000' ? outlineCol : style.color || '#D0BCFF';
      mainMesh.outlineBlur = worldFontSize * (0.14 + neonGlow * 0.36);
      mainMesh.outlineOpacity = 0.95;
    } else if (preset === 'gradient') {
      mainMesh.outlineWidth = worldFontSize * 0.05;
      mainMesh.outlineColor = outlineCol !== '#000000' ? outlineCol : '#D0BCFF';
      mainMesh.outlineBlur = worldFontSize * (0.1 + glowNorm * 0.22);
      mainMesh.outlineOpacity = 0.85;
      mainMesh.strokeWidth = worldFontSize * 0.022;
      mainMesh.strokeColor = '#38BDF8';
    } else if (preset === 'glass') {
      mainMesh.outlineWidth = style.outline ? worldFontSize * 0.045 : 0;
      mainMesh.outlineColor = outlineCol;
      mainMesh.outlineBlur = glowNorm * worldFontSize * 0.18;
      mainMesh.outlineOpacity = style.outline ? 0.75 : 0;
    } else {
      // 'clean' or '3d-thick'
      mainMesh.outlineWidth = style.outline ? worldFontSize * 0.065 : 0;
      mainMesh.outlineColor = outlineCol;
      mainMesh.outlineBlur = glowNorm > 0.02 ? worldFontSize * glowNorm * 0.28 : style.shadow ? worldFontSize * 0.035 : 0;
      mainMesh.outlineOpacity = style.outline || glowNorm > 0.02 || style.shadow ? 0.9 : 0;
    }

    mainMesh.sync(() => {
      if (!this.disposed) this.onAsyncLoad?.();
    });
    group.add(mainMesh);

    // 3D Thick extruded slices behind front face (only built when thickness > 5% or preset === '3d-thick')
    const extrudeMeshes: TroikaText[] = [];
    const wantExtrude = preset === '3d-thick' || thickNorm > 0.08;
    if (wantExtrude) {
      const sliceCount = this.isSoftwareGl ? 2 : 3;
      const totalDepth = Math.max(0.03, thickNorm * 0.14);
      const backColor = darkenHex(style.color || '#FFFFFF', 0.34);
      for (let s = 1; s <= sliceCount; s++) {
        const back = new TroikaText();
        back.text = cleanText;
        back.font = fontUrl;
        back.fontSize = worldFontSize;
        back.anchorX = 'center';
        back.anchorY = 'middle';
        back.textAlign = 'center';
        back.color = backColor;
        back.outlineWidth = worldFontSize * 0.05;
        back.outlineColor = outlineCol;
        back.outlineOpacity = 0.85;
        back.position.z = -(s / sliceCount) * totalDepth;
        back.position.y = -(s / sliceCount) * totalDepth * 0.18;
        back.renderOrder = 14 - s;
        back.userData = { entityType: 'word', entityId: wordId };
        back.sync(() => {
          if (!this.disposed) this.onAsyncLoad?.();
        });
        group.add(back);
        extrudeMeshes.push(back);
      }
    }

    const estW = Math.max(0.65, cleanText.length * worldFontSize * 0.58 + 0.36);
    const estH = Math.max(0.48, worldFontSize * 1.45);

    let glassCardMesh: THREE.Mesh | null = null;
    let glassBorderMesh: THREE.LineLoop | null = null;
    if (preset === 'glass') {
      const cardMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      glassCardMesh = new THREE.Mesh(new THREE.PlaneGeometry(estW, estH), cardMat);
      glassCardMesh.position.z = -0.015;
      glassCardMesh.renderOrder = 13;
      glassCardMesh.userData = { entityType: 'word', entityId: wordId };

      const borderGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-estW / 2, -estH / 2, -0.01),
        new THREE.Vector3(estW / 2, -estH / 2, -0.01),
        new THREE.Vector3(estW / 2, estH / 2, -0.01),
        new THREE.Vector3(-estW / 2, estH / 2, -0.01),
      ]);
      const borderMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.42,
      });
      glassBorderMesh = new THREE.LineLoop(borderGeo, borderMat);
      glassBorderMesh.renderOrder = 14;
      group.add(glassCardMesh, glassBorderMesh);
    }

    const pickMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    const pickPlane = new THREE.Mesh(new THREE.PlaneGeometry(estW + 0.18, estH + 0.18), pickMat);
    pickPlane.position.z = 0.01;
    pickPlane.userData = { entityType: 'word', entityId: wordId };
    group.add(pickPlane);

    const outlineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-estW / 2, -estH / 2, 0.03),
      new THREE.Vector3(estW / 2, -estH / 2, 0.03),
      new THREE.Vector3(estW / 2, estH / 2, 0.03),
      new THREE.Vector3(-estW / 2, estH / 2, 0.03),
    ]);
    const outlineMat = new THREE.LineBasicMaterial({ color: 0xefb8c8 });
    const outlineMesh = new THREE.LineLoop(outlineGeo, outlineMat);
    outlineMesh.visible = false;
    group.add(outlineMesh);

    return {
      id: wordId,
      lineId: line.lineId,
      wordIndex,
      group,
      mainMesh,
      extrudeMeshes,
      glassCardMesh,
      glassBorderMesh,
      pickPlane,
      outlineMesh,
      word,
      line,
      style,
      facing,
      styleKey,
      textKey,
      fullText: cleanText,
      lastText: cleanText,
      baseScale: 1,
      baseFontSize: worldFontSize,
      baseX: 0,
      baseY: 0,
      baseZ: 0,
      baseRotX: 0,
      baseRotY: 0,
      baseRotZ: 0,
      liveOverride: false,
    };
  }

  private updateActiveWords(board: Board3DSettings, options: Board3DRenderOptions, activeCam: THREE.Camera) {
    const t = options.time;
    const isOverview = options.view !== 'fly';

    for (const [wordId, entry] of this.wordEntries.entries()) {
      const w = entry.word;
      const isSelected = Boolean(options.selectedId && options.selectedId === wordId);
      const isShown = w.shown === true;
      const inTimeWindow = t >= w.start && t <= w.end;

      // Words default to hidden (`shown: false`): never visible in Fly preview unless shown.
      // In Overview with helpers on, a selected word is previewed so users can drag/place/tilt it cleanly.
      const visible = Boolean(
        (isShown && inTimeWindow) || (isOverview && options.showHelpers && isSelected),
      );
      entry.group.visible = visible;
      entry.outlineMesh.visible = Boolean(options.showHelpers && isSelected);
      if (!visible) continue;

      if (!entry.liveOverride) {
        if (entry.facing === 'camera') {
          entry.group.quaternion.copy(activeCam.quaternion);
        } else {
          entry.group.rotation.order = 'YXZ';
          entry.group.rotation.set(
            THREE.MathUtils.degToRad(entry.baseRotX),
            THREE.MathUtils.degToRad(entry.baseRotY),
            THREE.MathUtils.degToRad(entry.baseRotZ),
          );
        }
      }

      const style = entry.style;
      const styleOpacity = style.opacity !== undefined ? Math.max(0.05, Math.min(1, style.opacity)) : 1;
      const baseColor = style.color || '#FFFFFF';
      const elapsed = Math.max(0, t - w.start);
      const dur = Math.max(0.08, w.end - w.start);

      let animAlpha = 1;
      let offsetY = 0;
      let scale = 1;
      let color: string = baseColor;
      let textToShow = entry.fullText;

      if (!isShown && isSelected) {
        animAlpha = 0.52;
      } else if (isShown && !inTimeWindow && isSelected) {
        animAlpha = 0.78;
      } else {
        switch (style.revealStyle) {
          case 'pop': {
            const p = Math.min(1, elapsed / 0.16);
            animAlpha = Math.min(1, p * 2.4);
            scale = p < 0.65 ? 0.68 + (p / 0.65) * 0.44 : 1.12 - ((p - 0.65) / 0.35) * 0.12;
            break;
          }
          case 'fade': {
            animAlpha = Math.min(1, elapsed / 0.22);
            break;
          }
          case 'slide-up': {
            const p = Math.min(1, elapsed / 0.22);
            const eased = 1 - Math.pow(1 - p, 3);
            animAlpha = eased;
            offsetY = -(1 - eased) * entry.baseFontSize * 0.65;
            break;
          }
          case 'typewriter': {
            const p = Math.min(1, elapsed / Math.max(0.08, dur * 0.85));
            const chars = Math.max(1, Math.ceil(entry.fullText.length * p));
            textToShow = entry.fullText.slice(0, chars);
            break;
          }
          case 'highlight':
          default: {
            const p = Math.min(1, elapsed / 0.12);
            scale = 1 + (1 - p) * 0.08;
            break;
          }
        }
      }

      const finalAlpha = Math.max(0, Math.min(1, animAlpha * styleOpacity));
      const mesh = entry.mainMesh;
      mesh.visible = finalAlpha > 0.02;
      if (mesh.visible) {
        mesh.fillOpacity = finalAlpha;
        const baseOutOp = style.preset === 'bold-outline' ? 0.96 : 0.9;
        mesh.outlineOpacity =
          style.outline || style.preset === 'neon-glow' || style.preset === 'bold-outline' || style.preset === 'gradient'
            ? finalAlpha * baseOutOp
            : 0;
        mesh.color = color;
        mesh.position.set(0, offsetY, 0);
        mesh.scale.setScalar(scale);
        if (entry.lastText !== textToShow) {
          entry.lastText = textToShow;
          mesh.text = textToShow;
          mesh.sync();
        }
      }

      for (const ex of entry.extrudeMeshes) {
        ex.visible = finalAlpha > 0.05;
        ex.fillOpacity = finalAlpha * 0.92;
        ex.outlineOpacity = finalAlpha * 0.75;
        ex.position.y = offsetY - 0.02;
        ex.scale.setScalar(scale);
        if (ex.text !== textToShow) {
          ex.text = textToShow;
          ex.sync();
        }
      }

      if (entry.glassCardMesh) {
        const cardMat = entry.glassCardMesh.material as THREE.MeshBasicMaterial;
        cardMat.opacity = 0.18 * finalAlpha;
      }
      if (entry.glassBorderMesh) {
        const borderMat = entry.glassBorderMesh.material as THREE.LineBasicMaterial;
        borderMat.opacity = 0.42 * finalAlpha;
      }
    }
  }

  public syncBoard(board: Board3DSettings) {
    this.syncPhotos(board.photos);
    this.syncCameraPath(board.stops);
    this.syncLyrics(board.lyricLines || [], board.stops || [], board.lyricStyle, board.cameraLens ?? BOARD3D_FOV);
  }

  public applyLivePhotoPose(id: string, pose: Partial<Board3DPhoto>) {
    const entry = this.photoEntries.get(id);
    if (!entry) return;
    if (pose.x !== undefined || pose.y !== undefined || pose.z !== undefined) {
      entry.group.position.set(
        pose.x ?? entry.group.position.x,
        pose.y ?? entry.group.position.y,
        pose.z ?? entry.group.position.z,
      );
      entry.pose.x = entry.group.position.x;
      entry.pose.y = entry.group.position.y;
      entry.pose.z = entry.group.position.z;
    }
    if (pose.rotX !== undefined || pose.rotY !== undefined || pose.rotZ !== undefined) {
      entry.group.rotation.order = 'YXZ';
      entry.group.rotation.set(
        pose.rotX !== undefined ? THREE.MathUtils.degToRad(pose.rotX) : entry.group.rotation.x,
        pose.rotY !== undefined ? THREE.MathUtils.degToRad(pose.rotY) : entry.group.rotation.y,
        pose.rotZ !== undefined ? THREE.MathUtils.degToRad(pose.rotZ) : entry.group.rotation.z,
      );
      if (pose.rotX !== undefined) entry.pose.rotX = pose.rotX;
      if (pose.rotY !== undefined) entry.pose.rotY = pose.rotY;
      if (pose.rotZ !== undefined) entry.pose.rotZ = pose.rotZ;
    }
    if (pose.scale !== undefined) {
      const ratio = pose.scale / Math.max(0.05, entry.width / 3.2);
      entry.group.scale.setScalar(Math.max(0.15, Math.min(4, ratio)));
    }
  }

  public resetLivePhotoScale(id: string) {
    const entry = this.photoEntries.get(id);
    if (entry) entry.group.scale.set(1, 1, 1);
  }

  public applyLiveWordPose(
    wordId: string,
    pose: Partial<Pick<Board2DLyricWord, 'x' | 'y' | 'z' | 'rotX' | 'rotY' | 'rotZ' | 'scale'>>,
  ) {
    const entry = this.wordEntries.get(wordId);
    if (!entry) return;
    entry.liveOverride = true;
    if (pose.x !== undefined || pose.y !== undefined || pose.z !== undefined) {
      entry.group.position.set(
        pose.x ?? entry.group.position.x,
        pose.y ?? entry.group.position.y,
        pose.z ?? entry.group.position.z,
      );
    }
    if (pose.rotX !== undefined || pose.rotY !== undefined || pose.rotZ !== undefined) {
      entry.group.rotation.order = 'YXZ';
      entry.group.rotation.set(
        pose.rotX !== undefined ? THREE.MathUtils.degToRad(pose.rotX) : entry.group.rotation.x,
        pose.rotY !== undefined ? THREE.MathUtils.degToRad(pose.rotY) : entry.group.rotation.y,
        pose.rotZ !== undefined ? THREE.MathUtils.degToRad(pose.rotZ) : entry.group.rotation.z,
      );
    }
    if (pose.scale !== undefined) {
      entry.group.scale.setScalar(Math.max(0.2, Math.min(4.5, pose.scale)));
    }
  }

  public resetLiveWordScale(wordId: string) {
    const entry = this.wordEntries.get(wordId);
    if (entry) {
      entry.liveOverride = false;
      entry.group.scale.setScalar(entry.baseScale);
    }
  }

  /** Compute an Overview camera view framing every photo cleanly ("Fit all"). */
  public computeFitAllOverview(photos: Board3DPhoto[]): OverviewViewState {
    if (!photos.length) return { panX: 0, panY: 0, panZ: 0, zoom: 0.72 };
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (const p of photos) {
      const s = getPhotoWorldSize(p);
      minX = Math.min(minX, p.x - s.width * 0.6);
      maxX = Math.max(maxX, p.x + s.width * 0.6);
      minY = Math.min(minY, p.y - s.height * 0.6);
      maxY = Math.max(maxY, p.y + s.height * 0.6);
      minZ = Math.min(minZ, p.z - 1);
      maxZ = Math.max(maxZ, p.z + 1);
    }
    const spanX = Math.max(4, maxX - minX);
    const spanY = Math.max(4, maxY - minY);
    const span = Math.max(spanX * 1.15, spanY * 1.2);
    const zoom = Math.max(0.16, Math.min(2.2, 16 / span));
    return {
      panX: (minX + maxX) / 2,
      panY: (minY + maxY) / 2,
      panZ: (minZ + maxZ) / 2,
      zoom,
    };
  }

  /** Grab a tiny JPEG thumbnail of the current camera frame for camera spot chips. */
  public captureSpotThumbnail(maxW = 128, maxH = 72): string | undefined {
    try {
      const src = this.renderer.domElement;
      if (!src.width || !src.height) return undefined;
      const aspect = src.width / src.height;
      const w = aspect >= 1 ? maxW : Math.max(40, Math.round(maxH * aspect));
      const h = aspect >= 1 ? Math.max(40, Math.round(maxW / aspect)) : maxH;
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      const ctx = tmp.getContext('2d');
      if (!ctx) return undefined;
      ctx.drawImage(src, 0, 0, w, h);
      return tmp.toDataURL('image/jpeg', 0.72);
    } catch {
      return undefined;
    }
  }

  /** Nearest photo distance in front of the active fly camera, or fallback 4.6. */
  private getNearestPhotoFocusDistance(): number {
    const camPos = this.flyCamera.position;
    let best = Infinity;
    for (const entry of this.photoEntries.values()) {
      const d = camPos.distanceTo(entry.group.position);
      if (d > 0.6 && d < 32 && d < best) best = d;
    }
    return Number.isFinite(best) ? best : 4.6;
  }

  /**
   * Raycast pointer coordinates (NDC [-1..1]) into the 3D scene to place a word:
   * - Hits a photo -> returns surface coordinate offset +0.045 along camera-facing normal + photo tilt.
   * - Misses photos -> returns point on camera focus plane facing the camera.
   */
  public raycastForPlacement(
    ndcX: number,
    ndcY: number,
    view: BoardRenderView,
    camPose: Board3DCameraPose,
    fallbackFocusDist?: number,
  ): WordPlacementHit {
    const cam = view === 'fly' ? this.flyCamera : this.overviewCamera;
    cam.updateMatrixWorld();
    this.raycaster.setFromCamera(_vec2.set(ndcX, ndcY), cam);

    const targets: THREE.Object3D[] = [];
    for (const entry of this.photoEntries.values()) {
      if (entry.group.visible) targets.push(entry.photoMesh, entry.frameMesh);
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const hit = hits[0];
      const photoId = hit.object.userData.entityId as string | undefined;
      const photoEntry = photoId ? this.photoEntries.get(photoId) : undefined;
      if (photoEntry) {
        const placement = computeSurfacePlacement(
          { x: hit.point.x, y: hit.point.y, z: hit.point.z },
          photoEntry.pose,
          { x: cam.position.x, y: cam.position.y, z: cam.position.z },
          0.045,
        );
        return { ...placement, hitPhotoId: photoId! };
      }
    }

    const focusDist = fallbackFocusDist ?? this.getNearestPhotoFocusDistance();
    const ro = this.raycaster.ray.origin;
    const rd = this.raycaster.ray.direction;
    const placement = computeFocusPlanePlacement(
      camPose,
      { x: ro.x, y: ro.y, z: ro.z },
      { x: rd.x, y: rd.y, z: rd.z },
      focusDist,
    );
    return { ...placement, hitPhotoId: null };
  }

  public projectToScreen(
    point: { x: number; y: number; z: number },
    view: BoardRenderView,
    viewportW: number,
    viewportH: number,
  ): { x: number; y: number; visible: boolean } {
    const activeCam = view === 'fly' ? this.flyCamera : this.overviewCamera;
    _vec3A.set(point.x, point.y, point.z).project(activeCam);
    const visible = _vec3A.z >= -1 && _vec3A.z <= 1;
    return {
      x: ((_vec3A.x + 1) / 2) * viewportW,
      y: ((-_vec3A.y + 1) / 2) * viewportH,
      visible,
    };
  }

  public pick(ndcX: number, ndcY: number, view: BoardRenderView):
    | { kind: 'gizmo'; axis: GizmoAxis }
    | { kind: 'photo'; id: string }
    | { kind: 'word'; id: string }
    | null {
    const cam = view === 'fly' ? this.flyCamera : this.overviewCamera;
    this.raycaster.setFromCamera(_vec2.set(ndcX, ndcY), cam);

    if (this.gizmoRoot.visible) {
      const gizmoHits = this.raycaster.intersectObjects(this.gizmoHitTargets, false);
      if (gizmoHits.length > 0) {
        const axis = gizmoHits[0].object.userData.gizmoAxis as GizmoAxis | undefined;
        if (axis) return { kind: 'gizmo', axis };
      }
    }

    const targets: THREE.Object3D[] = [];
    for (const entry of this.wordEntries.values()) {
      if (entry.group.visible) targets.push(entry.pickPlane);
    }
    for (const entry of this.photoEntries.values()) {
      if (entry.group.visible) targets.push(entry.photoMesh, entry.frameMesh);
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const { entityType, entityId } = hits[0].object.userData;
      if (entityType === 'word' && entityId) return { kind: 'word', id: entityId };
      if (entityType === 'photo' && entityId) return { kind: 'photo', id: entityId };
    }
    return null;
  }

  private updateGizmoVisuals(options: Board3DRenderOptions, activeCam: THREE.Camera) {
    const show = Boolean(options.showHelpers && options.selectedId);
    if (!show || !options.selectedId) {
      this.gizmoRoot.visible = false;
      return;
    }

    const targetObj =
      this.photoEntries.get(options.selectedId)?.group ??
      this.wordEntries.get(options.selectedId)?.group ??
      null;
    if (!targetObj || !targetObj.visible) {
      this.gizmoRoot.visible = false;
      return;
    }

    this.gizmoRoot.visible = true;
    this.gizmoRoot.position.copy(targetObj.position);
    if (options.gizmoSpace === 'local') {
      this.gizmoRoot.quaternion.copy(targetObj.quaternion);
    } else {
      this.gizmoRoot.quaternion.identity();
    }

    if (activeCam instanceof THREE.OrthographicCamera) {
      const viewH = Math.abs(activeCam.top - activeCam.bottom) / Math.max(0.05, activeCam.zoom);
      this.gizmoRoot.scale.setScalar(viewH * 0.13);
    } else {
      const dist = activeCam.position.distanceTo(targetObj.position);
      this.gizmoRoot.scale.setScalar(Math.max(0.45, dist * 0.15));
    }

    const mode = options.gizmoMode || 'translate';
    this.gizmoTranslateGroup.visible = mode === 'translate';
    this.gizmoRotateGroup.visible = mode === 'rotate';
    this.gizmoScaleGroup.visible = mode === 'scale';

    const baseColors: Record<GizmoAxis, number> = {
      x: 0xef4444,
      y: 0x22c55e,
      z: 0x3b82f6,
      xy: 0xfacc15,
      uniform: 0xfacc15,
    };
    for (const [axis, mats] of this.gizmoVisualMats.entries()) {
      const active = options.activeGizmoAxis === axis;
      const color = active ? 0xffffff : baseColors[axis];
      for (const m of mats) {
        m.color.setHex(color);
        m.opacity = options.activeGizmoAxis && !active ? 0.35 : 0.95;
      }
    }
  }

  public renderFrame(board: Board3DSettings, options: Board3DRenderOptions) {
    if (this.disposed) return;

    this.currentAspect = options.aspect;
    if (options.themeBgHex !== undefined) {
      this.setThemeBackground(options.themeBgHex);
    }

    const defaultFov = clampCameraFov(board.cameraLens ?? BOARD3D_FOV);
    const pose = options.overridePose ?? sampleBoard3DCamera(board.stops, options.time, defaultFov);

    this.flyCamera.position.set(pose.x, pose.y, pose.z);
    this.flyCamera.rotation.order = 'YXZ';
    this.flyCamera.rotation.set(
      THREE.MathUtils.degToRad(pose.tilt || 0),
      THREE.MathUtils.degToRad(pose.yaw || 0),
      THREE.MathUtils.degToRad(pose.roll || 0),
    );
    this.flyCamera.fov = clampCameraFov(pose.fov ?? defaultFov);

    const dims = ASPECT_DIMENSIONS[this.currentAspect] || ASPECT_DIMENSIONS['9:16'];
    const targetAspect = dims.width / dims.height;

    for (const [photoId, entry] of this.photoEntries.entries()) {
      entry.outlineMesh.visible = Boolean(options.showHelpers && options.selectedId === photoId);
    }

    const isOverview = options.view !== 'fly';
    this.helpersGroup.visible = Boolean(options.showHelpers && isOverview);
    this.gridHelper.visible = options.showGrid !== false;
    this.cameraIndicator.position.set(pose.x, pose.y, pose.z);
    _euler.set(
      THREE.MathUtils.degToRad(pose.tilt || 0),
      THREE.MathUtils.degToRad(pose.yaw || 0),
      THREE.MathUtils.degToRad(pose.roll || 0),
      'YXZ',
    );
    _quat.setFromEuler(_euler);
    this.cameraIndicator.quaternion.copy(_quat);

    let activeCam: THREE.Camera = this.flyCamera;
    if (isOverview) {
      const ov = options.overview ?? { panX: 0, panY: 0, panZ: 0, zoom: 1 };
      const canvasSize = this.renderer.getSize(_vec2);
      const viewAspect = canvasSize.x > 0 && canvasSize.y > 0 ? canvasSize.x / canvasSize.y : targetAspect;
      const halfH = 9 / Math.max(0.1, ov.zoom);
      const halfW = halfH * viewAspect;

      this.overviewCamera.left = -halfW;
      this.overviewCamera.right = halfW;
      this.overviewCamera.top = halfH;
      this.overviewCamera.bottom = -halfH;
      this.overviewCamera.zoom = 1;
      this.overviewCamera.updateProjectionMatrix();

      if (options.view === 'overview-side') {
        this.overviewCamera.position.set(ov.panX, ov.panY + 40, ov.panZ);
        this.overviewCamera.up.set(0, 0, -1);
        this.overviewCamera.lookAt(ov.panX, ov.panY, ov.panZ);
      } else {
        this.overviewCamera.position.set(ov.panX, ov.panY, ov.panZ + 40);
        this.overviewCamera.up.set(0, 1, 0);
        this.overviewCamera.lookAt(ov.panX, ov.panY, ov.panZ);
      }
      activeCam = this.overviewCamera;
    } else {
      this.flyCamera.aspect = targetAspect;
      this.flyCamera.updateProjectionMatrix();
    }

    this.updateActiveWords(board, options, activeCam);
    this.updateGizmoVisuals(options, activeCam);

    const wantBokeh =
      Boolean(board.softFocus) &&
      !isOverview &&
      !options.disablePostFx &&
      !this.isSoftwareGl &&
      this.ensureBokehComposer();

    if (wantBokeh && this.composer && this.bokehPass) {
      const focusDist = this.getNearestPhotoFocusDistance();
      const uniforms = this.bokehPass.uniforms as Record<string, { value: number }>;
      if (uniforms['focus']) uniforms['focus'].value = focusDist;
      if (uniforms['aperture']) uniforms['aperture'].value = 0.00018;
      if (uniforms['maxblur']) uniforms['maxblur'].value = 0.0065;
      this.composer.render();
      return;
    }

    this.renderer.render(this.scene, activeCam);
  }

  public async waitForAllTextures(photos: Board3DPhoto[]): Promise<void> {
    this.syncPhotos(photos);
    const promises = photos.map((photo) => {
      if (!photo.photoUrl) return Promise.resolve();
      const existing = this.photoEntries.get(photo.id);
      if (existing && existing.urlKey === photo.photoUrl) return Promise.resolve();
      return new Promise<void>((resolve) => {
        this.textureLoader.load(
          photo.photoUrl!,
          (tex) => {
            if (this.disposed) {
              tex.dispose();
              resolve();
              return;
            }
            this.applyHighQualityTextureParams(tex);
            const entry = this.photoEntries.get(photo.id);
            if (entry) {
              const mat = entry.photoMesh.material as THREE.MeshBasicMaterial;
              const prev = entry.texture;
              entry.texture = tex;
              entry.urlKey = photo.photoUrl!;
              mat.map = tex;
              mat.needsUpdate = true;
              if (prev && prev !== tex) prev.dispose();
            } else {
              tex.dispose();
            }
            resolve();
          },
          undefined,
          () => resolve(),
        );
      });
    });
    await Promise.all(promises);
  }

  private disposeWordEntry(entry: WordEntry) {
    entry.mainMesh.dispose();
    for (const ex of entry.extrudeMeshes) ex.dispose();
    if (entry.glassCardMesh) {
      entry.glassCardMesh.geometry.dispose();
      (entry.glassCardMesh.material as THREE.Material).dispose();
    }
    if (entry.glassBorderMesh) {
      entry.glassBorderMesh.geometry.dispose();
      (entry.glassBorderMesh.material as THREE.Material).dispose();
    }
    entry.pickPlane.geometry.dispose();
    (entry.pickPlane.material as THREE.Material).dispose();
    entry.outlineMesh.geometry.dispose();
    (entry.outlineMesh.material as THREE.Material).dispose();
  }

  private disposePhotoEntry(entry: PhotoEntry) {
    entry.texture?.dispose();
    entry.photoMesh.geometry.dispose();
    (entry.photoMesh.material as THREE.Material).dispose();
    entry.frameMesh.geometry.dispose();
    (entry.frameMesh.material as THREE.Material).dispose();
    entry.outlineMesh.geometry.dispose();
    (entry.outlineMesh.material as THREE.Material).dispose();
  }

  public dispose() {
    this.disposed = true;
    for (const entry of this.photoEntries.values()) this.disposePhotoEntry(entry);
    this.photoEntries.clear();
    for (const entry of this.wordEntries.values()) this.disposeWordEntry(entry);
    this.wordEntries.clear();
    this.pathLine.geometry.dispose();
    (this.pathLine.material as THREE.Material).dispose();
    this.bokehPass?.dispose();
    this.renderPass?.dispose();
    this.composer?.dispose();
    this.composer = null;
    this.renderPass = null;
    this.bokehPass = null;
    this.renderer.dispose();
  }
}
