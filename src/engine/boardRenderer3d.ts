import * as THREE from 'three';
import { Text as TroikaText, preloadFont } from 'troika-three-text';
import type {
  AspectRatio,
  Board2DLyricLine,
  Board2DLyricStyle,
  Board2DLyricWord,
  Board3DCameraPose,
  Board3DCameraStop,
  Board3DPhoto,
  Board3DSettings,
  BoardFrameStyle,
  BoardGizmoMode,
} from '../types/project';
import { ASPECT_DIMENSIONS, DEFAULT_BOARD2D_LYRIC_STYLE } from '../types/project';
import {
  BOARD3D_FAR,
  BOARD3D_FOV,
  BOARD3D_NEAR,
  buildCameraPathPoints,
  compute3DLyricPoseInFrontOfCamera,
  getPhotoWorldSize,
  sampleBoard3DCamera,
} from './boardCamera3d';
import { hasDevanagari, splitLineIntoEstimatedWords } from './boardLyricsMath';
import { sanitizeLyricText } from './lyricText';

const DEVANAGARI_FONT_URL =
  'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/notosansdevanagari/NotoSansDevanagari%5Bwdth%2Cwght%5D.ttf';
const LATIN_FALLBACK_URL =
  'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/plusjakartasans/PlusJakartaSans%5Bwght%5D.ttf';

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
}

interface LyricWordEntry {
  mesh: TroikaText;
  word: Board2DLyricWord;
  baseX: number;
  baseY: number;
  fullText: string;
  lastText: string;
}

interface LyricEntry {
  group: THREE.Group;
  words: LyricWordEntry[];
  pickPlane: THREE.Mesh;
  outlineMesh: THREE.LineLoop;
  line: Board2DLyricLine;
  styleKey: string;
  textKey: string;
  baseScale: number;
  baseFontSize: number;
}

const _vec2 = new THREE.Vector2();
const _vec3A = new THREE.Vector3();
const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();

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

/**
 * Pure HD Three.js WebGL renderer shared by BOTH live preview and video export.
 * Photos render at original resolution (up to WebGL MAX_TEXTURE_SIZE) with
 * trilinear mipmaps, max anisotropy, sRGB color space, and zero tone mapping,
 * shadow, fog, or frame distortion. No lyric objects exist in the 3D scene.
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
  private lyricEntries = new Map<string, LyricEntry>();
  private pendingLoads = new Set<string>();
  private disposed = false;

  private gizmoTranslateGroup = new THREE.Group();
  private gizmoRotateGroup = new THREE.Group();
  private gizmoScaleGroup = new THREE.Group();
  private gizmoHitTargets: THREE.Object3D[] = [];
  private gizmoVisualMats = new Map<GizmoAxis, THREE.MeshBasicMaterial[]>();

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
    // No tone mapping so photos display with exact imported colors & contrast
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.maxAnisotropy = Math.max(1, this.renderer.capabilities.getMaxAnisotropy());
    const gl = this.renderer.getContext();
    this.maxTextureSize = Math.max(2048, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0e0d11);

    // Cameras
    this.flyCamera = new THREE.PerspectiveCamera(BOARD3D_FOV, 9 / 16, BOARD3D_NEAR, BOARD3D_FAR);
    this.flyCamera.rotation.order = 'YXZ';
    this.overviewCamera = new THREE.OrthographicCamera(-9, 9, 9, -9, -120, 120);

    this.scene.add(this.photoGroup);
    this.scene.add(this.lyricsGroup);
    this.scene.add(this.helpersGroup);

    // Preload Latin font safely in browser (fails gracefully offline)
    if (typeof window !== 'undefined') {
      try {
        preloadFont({ font: LATIN_FALLBACK_URL, characters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?\'-:; ' });
      } catch {
        /* ignore offline preload failure */
      }
    }

    // Toggleable grid helper (shown in Overview when grid is on)
    this.gridHelper = new THREE.GridHelper(64, 32, 0x49454f, 0x26232d);
    this.gridHelper.position.y = -4.2;
    this.helpersGroup.add(this.gridHelper);

    // Camera flight spline line
    const pathGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const pathMat = new THREE.LineBasicMaterial({ color: 0xd0bcff, transparent: true, opacity: 0.9 });
    this.pathLine = new THREE.Line(pathGeo, pathMat);
    this.helpersGroup.add(this.pathLine);
    this.helpersGroup.add(this.stopMarkersGroup);

    // Camera position indicator in Overview
    this.cameraIndicator = this.buildCameraIndicator();
    this.helpersGroup.add(this.cameraIndicator);

    // 3D Move/Rotate/Scale handles ("Move handles")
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
      new THREE.MeshBasicMaterial({ color: 0xd0bcff, wireframe: true })
    );
    cone.rotation.x = Math.PI / 2;
    cone.rotation.y = Math.PI / 4;
    cone.position.z = -0.36;
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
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

  public setSize(width: number, height: number) {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    this.renderer.setSize(w, h, false);
    this.flyCamera.aspect = w / h;
    this.flyCamera.updateProjectionMatrix();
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

      entry.group.position.set(photo.x, photo.y, photo.z);
      entry.group.rotation.order = 'YXZ';
      entry.group.rotation.set(
        THREE.MathUtils.degToRad(photo.rotX || 0),
        THREE.MathUtils.degToRad(photo.rotY || 0),
        THREE.MathUtils.degToRad(photo.rotZ || 0)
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
    // MeshBasicMaterial with toneMapped: false renders the imported photo EXACTLY as-is!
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
      // Pure photo: zero frame, zero border, zero margin, zero shadow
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
      }
    );
  }

  public syncCameraPath(stops: Board3DCameraStop[]) {
    const pts = buildCameraPathPoints(stops, 16).map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.pathLine.geometry.dispose();
    this.pathLine.geometry = new THREE.BufferGeometry().setFromPoints(
      pts.length >= 2 ? pts : [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0)]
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
        })
      );
      marker.position.set(stop.x, stop.y, stop.z);
      marker.userData = { stopId: stop.id, stopTime: stop.time };
      this.stopMarkersGroup.add(marker);
    });
  }

  private resolveLyricStyle(base: Board2DLyricStyle | undefined, line: Board2DLyricLine): Board2DLyricStyle {
    return {
      ...DEFAULT_BOARD2D_LYRIC_STYLE,
      ...(base || {}),
      ...(line.styleOverride || {}),
    };
  }

  /** Synchronize true 3D WebGL troika-three-text lyric lines in world space. */
  public syncLyrics(lines: Board2DLyricLine[], stops: Board3DCameraStop[], baseStyle?: Board2DLyricStyle) {
    const activeIds = new Set(lines.map((l) => l.lineId));

    for (const [id, entry] of this.lyricEntries.entries()) {
      if (!activeIds.has(id)) {
        this.disposeLyricEntry(entry);
        this.lyricsGroup.remove(entry.group);
        this.lyricEntries.delete(id);
      }
    }

    for (const line of lines) {
      const style = this.resolveLyricStyle(baseStyle, line);
      const words = line.words?.length ? line.words : splitLineIntoEstimatedWords(line.text, line.start, line.end);
      const textKey = `${line.text}|${words.map((w) => `${w.text}:${w.start}:${w.end}`).join(',')}`;
      const styleKey = `${style.font}|${style.fontSize}|${style.color}|${style.outline}|${style.align}|${style.revealStyle}`;

      let entry = this.lyricEntries.get(line.lineId);
      if (!entry || entry.textKey !== textKey || entry.styleKey !== styleKey) {
        if (entry) {
          this.disposeLyricEntry(entry);
          this.lyricsGroup.remove(entry.group);
        }
        entry = this.createLyricEntry(line, words, style, textKey, styleKey);
        this.lyricEntries.set(line.lineId, entry);
        this.lyricsGroup.add(entry.group);
      } else {
        entry.line = line;
      }

      const pose = line.placed3d
        ? {
            x: line.x ?? 0,
            y: line.y ?? 0,
            z: line.z ?? 2,
            rotX: line.rotX ?? 0,
            rotY: line.rotY ?? 0,
            rotZ: line.rotZ ?? 0,
            scale: line.scale ?? 1,
          }
        : compute3DLyricPoseInFrontOfCamera(stops, line.start, 4.6, style.position === 'top' ? 0.9 : style.position === 'center' ? 0 : -0.6);

      entry.baseScale = Math.max(0.25, Math.min(4, pose.scale));
      entry.group.position.set(pose.x, pose.y, pose.z);
      entry.group.rotation.order = 'YXZ';
      entry.group.rotation.set(
        THREE.MathUtils.degToRad(pose.rotX),
        THREE.MathUtils.degToRad(pose.rotY),
        THREE.MathUtils.degToRad(pose.rotZ),
      );
      entry.group.scale.setScalar(entry.baseScale);
    }
  }

  private createLyricEntry(
    line: Board2DLyricLine,
    words: Board2DLyricWord[],
    style: Board2DLyricStyle,
    textKey: string,
    styleKey: string,
  ): LyricEntry {
    const group = new THREE.Group();
    group.userData = { entityType: 'lyric', entityId: line.lineId };
    group.renderOrder = 10;

    const worldFontSize = Math.max(0.22, Math.min(0.95, (style.fontSize || 52) / 115));
    const useDevanagari = hasDevanagari(line.text);
    const fontUrl = useDevanagari ? DEVANAGARI_FONT_URL : LATIN_FALLBACK_URL;

    // Simple character-width wrapping layout into up to 3 lines in world space
    const maxLineChars = 24;
    const rows: Board2DLyricWord[][] = [];
    let currentRow: Board2DLyricWord[] = [];
    let currentLen = 0;
    for (const w of words) {
      const wLen = Math.max(1, sanitizeLyricText(w.text).length);
      if (currentRow.length > 0 && currentLen + 1 + wLen > maxLineChars) {
        rows.push(currentRow);
        currentRow = [w];
        currentLen = wLen;
      } else {
        currentRow.push(w);
        currentLen += (currentRow.length > 1 ? 1 : 0) + wLen;
      }
    }
    if (currentRow.length > 0) rows.push(currentRow);

    const charW = worldFontSize * 0.56;
    const spaceW = worldFontSize * 0.34;
    const lineH = worldFontSize * 1.32;
    const totalH = rows.length * lineH;
    let maxRowW = 1.2;

    const wordEntries: LyricWordEntry[] = [];
    rows.forEach((row, rIdx) => {
      const widths = row.map((w) => Math.max(0.18, sanitizeLyricText(w.text).length * charW));
      const rowW = widths.reduce((a, b) => a + b, 0) + Math.max(0, row.length - 1) * spaceW;
      maxRowW = Math.max(maxRowW, rowW);
      let cursorX = style.align === 'left' ? -2.2 : style.align === 'right' ? 2.2 - rowW : -rowW / 2;
      const baseY = totalH / 2 - rIdx * lineH - lineH * 0.5;

      row.forEach((w, wIdx) => {
        const clean = sanitizeLyricText(w.text);
        const ww = widths[wIdx];
        const centerX = cursorX + ww / 2;

        const mesh = new TroikaText();
        mesh.text = clean;
        mesh.font = fontUrl;
        mesh.fontSize = worldFontSize;
        mesh.anchorX = 'center';
        mesh.anchorY = 'middle';
        mesh.textAlign = 'center';
        mesh.color = style.color || '#FFFFFF';
        mesh.outlineWidth = style.outline ? worldFontSize * 0.08 : 0;
        mesh.outlineColor = 0x000000;
        mesh.outlineOpacity = style.outline ? 0.92 : 0;
        mesh.depthOffset = -1;
        mesh.position.set(centerX, baseY, 0);
        mesh.renderOrder = 12;
        mesh.userData = { entityType: 'lyric', entityId: line.lineId };
        mesh.sync(() => {
          if (!this.disposed) this.onAsyncLoad?.();
        });
        group.add(mesh);

        wordEntries.push({
          mesh,
          word: w,
          baseX: centerX,
          baseY,
          fullText: clean,
          lastText: clean,
        });
        cursorX += ww + spaceW;
      });
    });

    const boxW = Math.max(1.8, maxRowW + 0.5);
    const boxH = Math.max(0.7, totalH + 0.35);
    const pickMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    const pickPlane = new THREE.Mesh(new THREE.PlaneGeometry(boxW, boxH), pickMat);
    pickPlane.position.z = -0.02;
    pickPlane.userData = { entityType: 'lyric', entityId: line.lineId };
    group.add(pickPlane);

    const outlineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-boxW / 2, -boxH / 2, 0.03),
      new THREE.Vector3(boxW / 2, -boxH / 2, 0.03),
      new THREE.Vector3(boxW / 2, boxH / 2, 0.03),
      new THREE.Vector3(-boxW / 2, boxH / 2, 0.03),
    ]);
    const outlineMat = new THREE.LineBasicMaterial({ color: 0xefb8c8 });
    const outlineMesh = new THREE.LineLoop(outlineGeo, outlineMat);
    outlineMesh.visible = false;
    group.add(outlineMesh);

    return {
      group,
      words: wordEntries,
      pickPlane,
      outlineMesh,
      line,
      styleKey,
      textKey,
      baseScale: 1,
      baseFontSize: worldFontSize,
    };
  }

  private updateActiveLyrics(board: Board3DSettings, options: Board3DRenderOptions) {
    const t = options.time;
    const isOverview = options.view !== 'fly';
    for (const [id, entry] of this.lyricEntries.entries()) {
      const line = entry.line;
      const isSelected = Boolean(options.selectedId && options.selectedId === id);
      const isActiveAtTime = !line.hidden && t >= line.start && t <= line.end;
      const visible = Boolean(isActiveAtTime || (isOverview && options.showHelpers && isSelected));
      entry.group.visible = visible;
      entry.outlineMesh.visible = Boolean(options.showHelpers && isSelected);
      if (!visible) continue;

      const style = this.resolveLyricStyle(board.lyricStyle, line);
      const baseColor = style.color || '#FFFFFF';

      for (const we of entry.words) {
        const w = we.word;
        const started = t >= w.start;
        const elapsed = Math.max(0, t - w.start);
        const dur = Math.max(0.08, w.end - w.start);
        const activeWord = t >= w.start && t <= w.end + 0.08;

        let alpha = 1;
        let offsetY = 0;
        let scale = 1;
        let color: string = baseColor;
        let textToShow = we.fullText;

        if (!isActiveAtTime && isSelected) {
          alpha = 0.85;
        } else {
          switch (style.revealStyle) {
            case 'pop': {
              if (!started) {
                alpha = 0;
              } else {
                const p = Math.min(1, elapsed / 0.18);
                alpha = Math.min(1, p * 2.2);
                scale = p < 0.65 ? 0.65 + (p / 0.65) * 0.5 : 1.15 - ((p - 0.65) / 0.35) * 0.15;
              }
              break;
            }
            case 'fade': {
              alpha = !started ? 0 : Math.min(1, elapsed / 0.24);
              break;
            }
            case 'slide-up': {
              if (!started) {
                alpha = 0;
              } else {
                const p = Math.min(1, elapsed / 0.24);
                const eased = 1 - Math.pow(1 - p, 3);
                alpha = eased;
                offsetY = -(1 - eased) * entry.baseFontSize * 0.7;
              }
              break;
            }
            case 'typewriter': {
              if (!started) {
                alpha = 0;
              } else {
                const p = Math.min(1, elapsed / Math.max(0.08, dur * 0.85));
                const chars = Math.max(1, Math.ceil(we.fullText.length * p));
                textToShow = we.fullText.slice(0, chars);
              }
              break;
            }
            case 'highlight':
            default: {
              if (!started) {
                alpha = 0.4;
              } else if (activeWord) {
                alpha = 1;
                color = '#FACC15';
                scale = 1.09;
              } else {
                alpha = 1;
              }
              break;
            }
          }
        }

        const mesh = we.mesh;
        mesh.visible = alpha > 0.02;
        if (mesh.visible) {
          mesh.fillOpacity = Math.max(0, Math.min(1, alpha));
          mesh.outlineOpacity = style.outline ? Math.max(0, Math.min(0.95, alpha * 0.92)) : 0;
          mesh.color = color;
          mesh.position.set(we.baseX, we.baseY + offsetY, 0);
          mesh.scale.setScalar(scale);
          if (we.lastText !== textToShow) {
            we.lastText = textToShow;
            mesh.text = textToShow;
            mesh.sync();
          }
        }
      }
    }
  }

  public syncBoard(board: Board3DSettings) {
    this.syncPhotos(board.photos);
    this.syncCameraPath(board.stops);
    this.syncLyrics(board.lyricLines || [], board.stops || [], board.lyricStyle);
  }

  public applyLivePhotoPose(id: string, pose: Partial<Board3DPhoto>) {
    const entry = this.photoEntries.get(id);
    if (!entry) return;
    if (pose.x !== undefined || pose.y !== undefined || pose.z !== undefined) {
      entry.group.position.set(
        pose.x ?? entry.group.position.x,
        pose.y ?? entry.group.position.y,
        pose.z ?? entry.group.position.z
      );
    }
    if (pose.rotX !== undefined || pose.rotY !== undefined || pose.rotZ !== undefined) {
      entry.group.rotation.order = 'YXZ';
      entry.group.rotation.set(
        pose.rotX !== undefined ? THREE.MathUtils.degToRad(pose.rotX) : entry.group.rotation.x,
        pose.rotY !== undefined ? THREE.MathUtils.degToRad(pose.rotY) : entry.group.rotation.y,
        pose.rotZ !== undefined ? THREE.MathUtils.degToRad(pose.rotZ) : entry.group.rotation.z
      );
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

  public applyLiveLyricPose(id: string, pose: Partial<Pick<Board2DLyricLine, 'x' | 'y' | 'z' | 'rotX' | 'rotY' | 'rotZ' | 'scale'>>) {
    const entry = this.lyricEntries.get(id);
    if (!entry) return;
    if (pose.x !== undefined || pose.y !== undefined || pose.z !== undefined) {
      entry.group.position.set(
        pose.x ?? entry.group.position.x,
        pose.y ?? entry.group.position.y,
        pose.z ?? entry.group.position.z
      );
    }
    if (pose.rotX !== undefined || pose.rotY !== undefined || pose.rotZ !== undefined) {
      entry.group.rotation.order = 'YXZ';
      entry.group.rotation.set(
        pose.rotX !== undefined ? THREE.MathUtils.degToRad(pose.rotX) : entry.group.rotation.x,
        pose.rotY !== undefined ? THREE.MathUtils.degToRad(pose.rotY) : entry.group.rotation.y,
        pose.rotZ !== undefined ? THREE.MathUtils.degToRad(pose.rotZ) : entry.group.rotation.z
      );
    }
    if (pose.scale !== undefined) {
      entry.group.scale.setScalar(Math.max(0.25, Math.min(4, pose.scale)));
    }
  }

  public resetLiveLyricScale(id: string) {
    const entry = this.lyricEntries.get(id);
    if (entry) entry.group.scale.setScalar(entry.baseScale);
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
    | { kind: 'lyric'; id: string }
    | null {
    const cam = view === 'fly' ? this.flyCamera : this.overviewCamera;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), cam);

    if (this.gizmoRoot.visible) {
      const gizmoHits = this.raycaster.intersectObjects(this.gizmoHitTargets, false);
      if (gizmoHits.length > 0) {
        const axis = gizmoHits[0].object.userData.gizmoAxis as GizmoAxis | undefined;
        if (axis) return { kind: 'gizmo', axis };
      }
    }

    const targets: THREE.Object3D[] = [];
    for (const entry of this.lyricEntries.values()) {
      if (entry.group.visible) targets.push(entry.pickPlane);
    }
    for (const entry of this.photoEntries.values()) {
      if (entry.group.visible) targets.push(entry.photoMesh, entry.frameMesh);
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const { entityType, entityId } = hits[0].object.userData;
      if (entityType === 'lyric' && entityId) return { kind: 'lyric', id: entityId };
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
      this.lyricEntries.get(options.selectedId)?.group ??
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

    const pose = options.overridePose ?? sampleBoard3DCamera(board.stops, options.time);

    this.flyCamera.position.set(pose.x, pose.y, pose.z);
    this.flyCamera.rotation.order = 'YXZ';
    this.flyCamera.rotation.set(
      THREE.MathUtils.degToRad(pose.tilt || 0),
      THREE.MathUtils.degToRad(pose.yaw || 0),
      THREE.MathUtils.degToRad(pose.roll || 0)
    );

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
      'YXZ'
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
        // Looking from above: left/right = X (along board), up/down = Z (closer/farther)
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

    this.updateActiveLyrics(board, options);
    this.updateGizmoVisuals(options, activeCam);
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
          () => resolve()
        );
      });
    });
    await Promise.all(promises);
  }

  private disposeLyricEntry(entry: LyricEntry) {
    for (const we of entry.words) we.mesh.dispose();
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
    for (const entry of this.lyricEntries.values()) this.disposeLyricEntry(entry);
    this.lyricEntries.clear();
    this.pathLine.geometry.dispose();
    (this.pathLine.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}
