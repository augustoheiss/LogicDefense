/**
 * Cached 0-KB Procedural HDR Biome Environment (PMREM IBL) + Tight Camera-Tracking Key Shadow Rig
 * Caches baked PMREM cubemaps per (WebGLRenderer, biomeId) so live tier switching and biome
 * revisits take 0ms with zero GPU stall, while giving gold trim, obsidian and crystals rich PBR reflections!
 */

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { CitadelBiome } from '../biomes';
import type { GraphicsPreset } from './graphicsQuality';

export interface BiomeEnvironmentIBLProps {
  biome: CitadelBiome;
  preset: GraphicsPreset;
  focusWorldRef: React.MutableRefObject<THREE.Vector3>;
  mainLightRef: React.MutableRefObject<THREE.DirectionalLight | null>;
}

const pmremCacheByRenderer = new WeakMap<THREE.WebGLRenderer, Map<number, THREE.WebGLRenderTarget>>();

function buildSyntheticBiomeEnvScene(biome: CitadelBiome): THREE.Scene {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(biome.envGround);

  // Overhead zenith softbox panel (broad specular highlights on beveled stone & gold)
  const zenithMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(biome.directionalColor).multiplyScalar(2.3),
      side: THREE.DoubleSide,
    }),
  );
  zenithMesh.position.set(4, 14, 4);
  zenithMesh.rotation.x = Math.PI / 2;
  envScene.add(zenithMesh);

  // Warm torchlight horizon panel (amber reflections on gold filigree)
  const warmMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 6),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(biome.torchColor).multiplyScalar(2.7),
      side: THREE.DoubleSide,
    }),
  );
  warmMesh.position.set(14, 4, 8);
  warmMesh.lookAt(0, 0, 0);
  envScene.add(warmMesh);

  // Cool arcane rim strip opposite the warm key (Hades/UE5 warm-vs-cool contrast!)
  const coolMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 7),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(biome.rimLightColor).multiplyScalar(2.4),
      side: THREE.DoubleSide,
    }),
  );
  coolMesh.position.set(-14, 6, -10);
  coolMesh.lookAt(0, 0, 0);
  envScene.add(coolMesh);

  // Subtle colored ground bounce (Lumen-style warm-cool floor fill)
  const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(biome.envZenith).multiplyScalar(0.95),
      side: THREE.DoubleSide,
    }),
  );
  groundMesh.position.y = -10;
  groundMesh.rotation.x = -Math.PI / 2;
  envScene.add(groundMesh);

  return envScene;
}

function disposeEnvScene(envScene: THREE.Scene): void {
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
}

function getOrBakeBiomePMREM(gl: THREE.WebGLRenderer, biome: CitadelBiome): THREE.WebGLRenderTarget | null {
  let map = pmremCacheByRenderer.get(gl);
  if (!map) {
    map = new Map();
    pmremCacheByRenderer.set(gl, map);
  }
  const hit = map.get(biome.id);
  if (hit) return hit;

  const envScene = buildSyntheticBiomeEnvScene(biome);
  let pmremGen: THREE.PMREMGenerator | null = null;
  try {
    pmremGen = new THREE.PMREMGenerator(gl);
    const rt = pmremGen.fromScene(envScene, 0.04);
    map.set(biome.id, rt);
    return rt;
  } catch (err) {
    console.warn('[BiomeEnvironmentIBL] PMREM bake skipped:', err);
    return null;
  } finally {
    disposeEnvScene(envScene);
    pmremGen?.dispose();
  }
}

export function BiomeEnvironmentIBL({
  biome,
  preset,
  focusWorldRef,
  mainLightRef,
}: BiomeEnvironmentIBLProps) {
  const { gl, scene } = useThree();
  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const targetObj = useRef<THREE.Object3D>(new THREE.Object3D());

  // Bind cached PMREM HDR environment texture (0ms on tier switch or biome revisit!)
  useEffect(() => {
    const rt = getOrBakeBiomePMREM(gl, biome);
    if (rt) {
      scene.environment = rt.texture;
    }
  }, [gl, scene, biome]);

  // Adjust IBL intensity instantaneously without re-baking
  useEffect(() => {
    scene.environmentIntensity = preset.tier === 'low' ? 0.68 : 0.96;
  }, [scene, preset.tier]);

  // Attach shadow light target to scene & update mainLightRef
  useEffect(() => {
    const target = targetObj.current;
    scene.add(target);
    if (dirLightRef.current) {
      dirLightRef.current.target = target;
      mainLightRef.current = dirLightRef.current;
    }
    return () => {
      scene.remove(target);
      if (mainLightRef.current === dirLightRef.current) {
        mainLightRef.current = null;
      }
    };
  }, [scene, mainLightRef]);

  // Update directional shadow map size cleanly when tier changes
  useEffect(() => {
    const light = dirLightRef.current;
    if (!light) return;
    light.castShadow = preset.shadows;
    if (light.shadow.mapSize.width !== preset.shadowMapSize) {
      light.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      light.shadow.map?.dispose();
      light.shadow.map = null;
    }
  }, [preset.shadows, preset.shadowMapSize]);

  // Track active arena tightly so shadows stay crisp at 1024²!
  useFrame(() => {
    const light = dirLightRef.current;
    if (!light) return;
    const fx = focusWorldRef.current.x;
    const fz = focusWorldRef.current.z;
    light.position.set(fx + 14, 24, fz + 12);
    targetObj.current.position.set(fx, 0, fz);
    targetObj.current.updateMatrixWorld();
  });

  const shadowExtent = 18;

  return (
    <group>
      <ambientLight color={biome.ambientColor} intensity={preset.tier === 'low' ? 0.85 : 0.54} />
      <hemisphereLight
        args={[biome.directionalColor, biome.envGround, preset.tier === 'low' ? 0.78 : 0.68]}
      />

      <directionalLight
        ref={dirLightRef}
        position={[14, 24, 12]}
        intensity={preset.shadows ? 2.1 : 1.85}
        color={biome.directionalColor}
        castShadow={preset.shadows}
        shadow-mapSize-width={preset.shadowMapSize}
        shadow-mapSize-height={preset.shadowMapSize}
        shadow-camera-near={2}
        shadow-camera-far={58}
        shadow-camera-left={-shadowExtent}
        shadow-camera-right={shadowExtent}
        shadow-camera-top={shadowExtent}
        shadow-camera-bottom={-shadowExtent}
        shadow-bias={-0.0006}
        shadow-normalBias={0.035}
      />

      {/* Cool Astral Rim Backlight carving obsidian & gold edges */}
      <directionalLight position={[-18, 12, -16]} intensity={1.08} color={biome.rimLightColor} />
    </group>
  );
}
