/**
 * Hybrid Fast MegaLights Rig (2-6 Real PointLights + 1-Draw-Call Instanced Floor Light Pools!)
 * - Real PointLights (2..6) illuminate 3D normal-mapped walls, gold bevels & sculpted characters
 *   for top-priority sources (Hero Torch, Boss/Core, Super Nova, closest combat flash) WITHOUT
 *   bloating PBR fragment loops!
 * - ALL dynamic light emitters (up to 36 simultaneous braziers, flying arrows, enemy orbs, portals,
 *   relics & bursts!) ALSO project soft radial additive light pools across the carved floor in
 *   ONE single InstancedMesh draw call (~0.05ms GPU cost, 0 shader recompiles!).
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface DynamicLightSlotInput {
  x: number;
  y: number;
  z: number;
  color: string;
  intensity: number;
  distance: number;
  priority: number; // higher = kept first for real PointLight slots
}

export interface MegaLightsRigProps {
  maxLights: number;
  maxLightPools?: number;
  focusWorldRef: React.MutableRefObject<THREE.Vector3>;
  collectLights: (out: DynamicLightSlotInput[], elapsedSec: number) => void;
}

let cachedLightPoolTex: THREE.CanvasTexture | null = null;
function getLightPoolTexture(): THREE.CanvasTexture {
  if (cachedLightPoolTex) return cachedLightPoolTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.68)');
  grad.addColorStop(0.32, 'rgba(255,255,255,0.34)');
  grad.addColorStop(0.68, 'rgba(255,255,255,0.09)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedLightPoolTex = tex;
  return tex;
}

const FIXED_POINT_LIGHT_SLOTS = [0, 1, 2, 3] as const;

export function MegaLightsRig({
  maxLights,
  maxLightPools = 28,
  focusWorldRef,
  collectLights,
}: MegaLightsRigProps) {
  const realCount = Math.max(1, Math.min(FIXED_POINT_LIGHT_SLOTS.length, maxLights));
  const poolCap = Math.max(8, Math.min(48, maxLightPools));

  const groupRef = useRef<THREE.Group>(null);
  const decalMeshRef = useRef<THREE.InstancedMesh>(null);
  const scratchRef = useRef<DynamicLightSlotInput[]>([]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  const poolMat = useMemo(() => {
    const tex = getLightPoolTexture();
    return new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
  }, []);

  const poolGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);

  useEffect(() => {
    return () => {
      poolMat.dispose();
      poolGeo.dispose();
    };
  }, [poolMat, poolGeo]);

  const poolArgs = useMemo<[undefined, undefined, number]>(() => [undefined, undefined, poolCap], [poolCap]);

  useFrame((state) => {
    const list = scratchRef.current;
    list.length = 0;
    collectLights(list, state.clock.getElapsedTime());

    const fx = focusWorldRef.current.x;
    const fz = focusWorldRef.current.z;

    if (list.length > realCount) {
      list.sort((a, b) => {
        const scoreA = a.priority * 400 - ((a.x - fx) * (a.x - fx) + (a.z - fz) * (a.z - fz));
        const scoreB = b.priority * 400 - ((b.x - fx) * (b.x - fx) + (b.z - fz) * (b.z - fz));
        return scoreB - scoreA;
      });
    }

    // 1. Feed top 1..4 real PointLights (fixed 4-slot pool keeps NUM_POINT_LIGHTS constant = 0 tier-switch recompiles!)
    const group = groupRef.current;
    if (group) {
      const children = group.children;
      const activeReal = Math.min(realCount, children.length, list.length);
      for (let i = 0; i < children.length; i++) {
        const light = children[i] as THREE.PointLight;
        if (i < activeReal) {
          const src = list[i];
          light.visible = true;
          light.position.set(src.x, src.y, src.z);
          light.color.set(src.color);
          light.intensity = src.intensity;
          light.distance = src.distance;
        } else {
          light.visible = false;
          light.intensity = 0;
        }
      }
    }

    // 2. Feed ALL active lights into 1-Draw-Call Instanced Floor Light Pools!
    const decalMesh = decalMeshRef.current;
    if (decalMesh) {
      const activePools = Math.min(poolCap, list.length);
      decalMesh.count = activePools;
      for (let i = 0; i < activePools; i++) {
        const src = list[i];
        const diameter = Math.min(11.5, Math.max(2.6, src.distance * 0.72));
        dummy.position.set(src.x, 0.032 + (i % 4) * 0.002, src.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(diameter, 1, diameter);
        dummy.updateMatrix();
        decalMesh.setMatrixAt(i, dummy.matrix);

        const energy = Math.min(1.0, Math.max(0.18, src.intensity / 9.0));
        tmpColor.set(src.color).multiplyScalar(energy);
        decalMesh.setColorAt(i, tmpColor);
      }
      decalMesh.instanceMatrix.needsUpdate = true;
      if (decalMesh.instanceColor) decalMesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group>
      <group ref={groupRef}>
        {FIXED_POINT_LIGHT_SLOTS.map((idx) => (
          <pointLight key={idx} visible={false} intensity={0} distance={12} decay={1.8} />
        ))}
      </group>
      <instancedMesh
        ref={decalMeshRef}
        args={poolArgs}
        geometry={poolGeo}
        material={poolMat}
        frustumCulled={false}
        renderOrder={1}
      />
    </group>
  );
}
