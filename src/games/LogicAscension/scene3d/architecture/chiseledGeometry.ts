/**
 * Ultra-Low-Poly Chiseled Beveled Stone Slab Geometry (20 triangles vs 540 in RoundedBoxGeometry!)
 * Delivers razor-sharp architectural chamfer bevels that catch directional key light & PMREM IBL
 * gold specular highlights at 27x fewer triangles than RoundedBoxGeometry!
 */

import * as THREE from 'three';

const geometryCache = new Map<string, THREE.BufferGeometry>();

export function createChiseledSlabGeometry(
  width: number,
  height: number,
  depth: number,
  bevel = 0.06,
): THREE.BufferGeometry {
  const key = `${width.toFixed(3)}_${height.toFixed(3)}_${depth.toFixed(3)}_${bevel.toFixed(3)}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;

  const hw = width * 0.5;
  const hh = height * 0.5;
  const hd = depth * 0.5;
  const b = Math.min(bevel, hw * 0.35, hd * 0.35, height * 0.35);
  const iw = hw - b;
  const id = hd - b;
  const ty = hh - b;
  const uvInset = Math.min(0.18, b / Math.max(0.001, Math.min(width, depth)));

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: [number, number, number],
    bPt: [number, number, number],
    c: [number, number, number],
    n: [number, number, number],
    uva: [number, number],
    uvb: [number, number],
    uvc: [number, number],
  ) => {
    positions.push(...a, ...bPt, ...c);
    normals.push(...n, ...n, ...n);
    uvs.push(...uva, ...uvb, ...uvc);
  };

  const pushQuad = (
    a: [number, number, number],
    bPt: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    n: [number, number, number],
    uva: [number, number],
    uvb: [number, number],
    uvc: [number, number],
    uvd: [number, number],
  ) => {
    pushTri(a, bPt, c, n, uva, uvb, uvc);
    pushTri(a, c, d, n, uva, uvc, uvd);
  };

  const T0: [number, number, number] = [-iw, hh, -id];
  const T1: [number, number, number] = [iw, hh, -id];
  const T2: [number, number, number] = [iw, hh, id];
  const T3: [number, number, number] = [-iw, hh, id];

  const U0: [number, number, number] = [-hw, ty, -hd];
  const U1: [number, number, number] = [hw, ty, -hd];
  const U2: [number, number, number] = [hw, ty, hd];
  const U3: [number, number, number] = [-hw, ty, hd];

  const B0: [number, number, number] = [-hw, -hh, -hd];
  const B1: [number, number, number] = [hw, -hh, -hd];
  const B2: [number, number, number] = [hw, -hh, hd];
  const B3: [number, number, number] = [-hw, -hh, hd];

  const invSqrt2 = Math.SQRT1_2;

  // 1. Top chiseled cap (+Y)
  pushQuad(
    T3,
    T2,
    T1,
    T0,
    [0, 1, 0],
    [uvInset, uvInset],
    [1 - uvInset, uvInset],
    [1 - uvInset, 1 - uvInset],
    [uvInset, 1 - uvInset],
  );

  // 2. Four crisp 45-degree chamfer bevel shoulders (catch key & rim specular!)
  pushQuad(
    U3,
    U2,
    T2,
    T3,
    [0, invSqrt2, invSqrt2],
    [0, 0],
    [1, 0],
    [1 - uvInset, uvInset],
    [uvInset, uvInset],
  );
  pushQuad(
    U1,
    U0,
    T0,
    T1,
    [0, invSqrt2, -invSqrt2],
    [1, 1],
    [0, 1],
    [uvInset, 1 - uvInset],
    [1 - uvInset, 1 - uvInset],
  );
  pushQuad(
    U2,
    U1,
    T1,
    T2,
    [invSqrt2, invSqrt2, 0],
    [1, 0],
    [1, 1],
    [1 - uvInset, 1 - uvInset],
    [1 - uvInset, uvInset],
  );
  pushQuad(
    U0,
    U3,
    T3,
    T0,
    [-invSqrt2, invSqrt2, 0],
    [0, 1],
    [0, 0],
    [uvInset, uvInset],
    [uvInset, 1 - uvInset],
  );

  // 3. Four vertical ashlar wall faces (full [0..1] UV mapping for masonry & gold cornice)
  pushQuad(B3, B2, U2, U3, [0, 0, 1], [0, 0], [1, 0], [1, 1], [0, 1]);
  pushQuad(B1, B0, U0, U1, [0, 0, -1], [0, 0], [1, 0], [1, 1], [0, 1]);
  pushQuad(B2, B1, U1, U2, [1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
  pushQuad(B0, B3, U3, U0, [-1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);

  // 4. Bottom cap (-Y, watertight for crisp shadow-casting)
  pushQuad(B0, B1, B2, B3, [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeBoundingSphere();

  geometryCache.set(key, geom);
  return geom;
}
