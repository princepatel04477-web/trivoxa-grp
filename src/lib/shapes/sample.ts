import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Shape } from "./types";

/**
 * Sample `count` points off any BufferGeometry surface.
 *
 * Disposes the geometry it is handed — callers pass a throwaway.
 */
export function sampleGeometry(geo: THREE.BufferGeometry, name: string, count: number): Shape {
  const mesh = new THREE.Mesh(geo);
  const sampler = new MeshSurfaceSampler(mesh).build();
  const data = new Float32Array(count * 3);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    sampler.sample(tmp);
    data[i * 3] = tmp.x;
    data[i * 3 + 1] = tmp.y;
    data[i * 3 + 2] = tmp.z;
  }
  geo.dispose();
  return { name, data };
}

/**
 * Merge a set of primitive parts into one geometry and sample it, disposing
 * every part. All parts must be indexed (every THREE primitive is), or
 * mergeGeometries returns null.
 */
export function sampleParts(parts: THREE.BufferGeometry[], name: string, count: number): Shape {
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((g) => g.dispose());
  return sampleGeometry(merged, name, count);
}

/**
 * Sample `count` points from an image's alpha channel.
 *
 * The source is downscaled to at most 260px wide before sampling — a silhouette
 * only needs enough resolution to place points along its own shape, and decoding a
 * full-size bitmap to read opacity would be wasted work. Points are taken on an
 * even stride through the collected opaque pixels (rather than at random) so the
 * mark's density is uniform, with sub-pixel jitter so it reads as grain instead of
 * a visible pixel grid.
 *
 * No colour is read or produced here: a Shape carries geometry and an accent mask
 * only, and the hues come from the scene's palette tokens.
 */
export function sampleAlphaMask(
  url: string,
  name: string,
  targetWidth: number,
  count: number
): Promise<Shape> {
  return new Promise((resolve) => {
    const data = new Float32Array(count * 3);
    // A silhouette is one clean tone — no accent nodes, so it reads as a single
    // settled mark rather than introducing focal points.
    const accent = new Float32Array(count);
    const fallback = (): Shape => ({ name, data, accent, flat: true });

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const maxW = 260;
      const scale = Math.min(1, maxW / img.width);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const cx = canvas.getContext("2d");
      if (!cx) {
        resolve(fallback());
        return;
      }
      cx.drawImage(img, 0, 0, w, h);
      const px = cx.getImageData(0, 0, w, h).data;

      const opaque: number[] = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (px[(y * w + x) * 4 + 3] > 128) opaque.push(x, y);
        }
      }

      const unit = targetWidth / w;
      const n = opaque.length / 2 || 1;
      for (let i = 0; i < count; i++) {
        const s = (Math.floor((i / count) * n) % n) * 2;
        const jx = opaque[s] + Math.random();
        const jy = opaque[s + 1] + Math.random();
        data[i * 3] = (jx - w / 2) * unit;
        data[i * 3 + 1] = -(jy - h / 2) * unit;
        data[i * 3 + 2] = (Math.random() - 0.5) * targetWidth * 0.04;
      }
      resolve({ name, data, accent, flat: true });
    };
    img.onerror = () => resolve(fallback());
    img.src = url;
  });
}
