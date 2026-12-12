/** Shared types for the product photo pipeline (Node-only tooling, not part of the site bundle). */

/** 8-bit RGBA pixels, row-major, 4 bytes per pixel. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Single-channel float plane (0..1), e.g. an alpha mask. */
export interface Plane {
  width: number;
  height: number;
  data: Float32Array;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type StyleId = "white" | "cream" | "pink" | "lavender" | "minimal" | "luxury";
export type Ratio = "1:1" | "4:5" | "16:9";
/** flatlay: product lies on the surface (shot from above); standing: product stands on a floor. */
export type ShadowMode = "flatlay" | "standing" | "none";

export type Severity = "pass" | "warn" | "fail";

export interface Check {
  id: string;
  severity: Severity;
  message: string;
  value?: number;
}

export class PipelineError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PipelineError";
  }
}
