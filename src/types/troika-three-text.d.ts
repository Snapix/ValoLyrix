declare module 'troika-three-text' {
  import type * as THREE from 'three';

  export class Text extends THREE.Mesh {
    text: string;
    font: string | null;
    fontSize: number;
    maxWidth: number;
    lineHeight: number | string;
    letterSpacing: number;
    textAlign: 'left' | 'right' | 'center' | 'justify';
    anchorX: number | 'left' | 'center' | 'right';
    anchorY: number | 'top' | 'top-baseline' | 'middle' | 'bottom-baseline' | 'bottom';
    color: THREE.ColorRepresentation;
    fillOpacity: number;
    outlineWidth: number | string;
    outlineColor: THREE.ColorRepresentation;
    outlineOpacity: number;
    outlineBlur: number | string;
    strokeWidth: number | string;
    strokeColor: THREE.ColorRepresentation;
    strokeOpacity: number;
    depthOffset: number;
    overflowWrap: 'normal' | 'break-word';
    whiteSpace: 'normal' | 'nowrap';
    direction: 'auto' | 'ltr' | 'rtl';
    sdfGlyphSize: number;
    textRenderInfo: {
      blockBounds: [number, number, number, number];
      visibleBounds: [number, number, number, number];
    } | null;
    sync(callback?: () => void): void;
    dispose(): void;
  }

  export function preloadFont(
    options: { font?: string; characters?: string; sdfGlyphSize?: number },
    callback?: () => void,
  ): void;
}
