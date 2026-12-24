import * as THREE from 'three';
import type {
  AspectRatio,
  Board3DCameraPose,
  Board3DCameraStop,
  Board3DPhoto,
  Board3DSettings,
  BoardFrameStyle,
  BoardGizmoMode,
} from '../types/project';
import { ASPECT_DIMENSIONS } from '../types/project';
import {
  BOARD3D_FAR,
  BOARD3D_FOV,
  BOARD3D_NEAR,
  buildCameraPathPoints,
  getPhotoWorldSize,
  sampleBoard3DCamera,
} from './boardCamera3d';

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
  private readonly helpersGroup = new THREE.Group();
  private readonly gridHelper: THREE.GridHelper;
  private readonly stopMarkersGroup = new THREE.Group();
  private readonly pathLine: THREE.Line;
  private readonly cameraIndicator: THREE.Group;
  private readonly raycaster = new THREE.Raycaster();

  private photoEntries = new Map<string, PhotoEntry>();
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
    this.scene.add(this.helpersGroup);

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

  public syncBoard(board: Board3DSettings) {
    this.syncPhotos(board.photos);
    this.syncCameraPath(board.stops);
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
    for (const entry of this.photoEntries.values()) {
      if (entry.group.visible) targets.push(entry.photoMesh, entry.frameMesh);
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const { entityType, entityId } = hits[0].object.userData;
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

    const targetObj = this.photoEntries.get(options.selectedId)?.group ?? null;
    if (!targetObj) {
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
    this.pathLine.geometry.dispose();
    (this.pathLine.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}
