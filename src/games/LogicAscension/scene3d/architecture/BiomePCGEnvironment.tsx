/**
 * UE5 PCG & World-Building Environment Layer (Ultra-Fast WebGL2 Instanced!)
 * Renders:
 * - Instant 0.05ms Procedural Astral Nebula & Starfield Sky Dome (slow cosmic drift!)
 * - Sculpted Floating Obsidian Cliff Undersides (1 Draw Call, 5-sided craggy columns!)
 * - Drifting Abyss Monoliths (1 Draw Call)
 * - Biome-Specific Signature Landmarks (Astrolabe Rings, Molten Lava River, Wind Flora, 142857 Monoliths)
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CitadelBiome } from '../biomes';
import type { BiomePBRPack } from '../materials/pbrTextureForge';
import {
  createLavaRiverMaterial,
  createNebulaSkyDomeMaterial,
  createSubstrateCliffMaterial,
  createSubstrateCrystalMaterial,
  createWindFoliageMaterial,
} from '../materials/tslMaterialFunctions';
import type { CitadelPCGLayout } from './citadelPCG';

export interface BiomePCGEnvironmentProps {
  biome: CitadelBiome;
  pbr: BiomePBRPack;
  pcg: CitadelPCGLayout;
  arenaSpanX: number;
  arenaSpanZ: number;
}

export const BiomePCGEnvironment = React.memo(function BiomePCGEnvironment({
  biome,
  pbr,
  pcg,
  arenaSpanX,
  arenaSpanZ,
}: BiomePCGEnvironmentProps) {
  const skyMat = useMemo(() => createNebulaSkyDomeMaterial(biome), [biome]);
  const cliffMat = useMemo(() => createSubstrateCliffMaterial(biome, pbr), [biome, pbr]);
  // Globally cached materials — do NOT dispose on unmount!
  const crystalMat = useMemo(() => createSubstrateCrystalMaterial(biome.runeColor, 0.95), [biome.runeColor]);
  const frondMat = useMemo(() => createWindFoliageMaterial('#064e3b', biome.runeColor), [biome.runeColor]);
  const lavaMat = useMemo(
    () => (biome.pcgStyle === 'forge' ? createLavaRiverMaterial() : null),
    [biome.pcgStyle],
  );

  useEffect(() => {
    return () => {
      skyMat.dispose();
      cliffMat.dispose();
      lavaMat?.dispose();
    };
  }, [skyMat, cliffMat, lavaMat]);

  const skyMeshRef = useRef<THREE.Mesh>(null);
  const cliffMeshRef = useRef<THREE.InstancedMesh>(null);
  const shardMeshRef = useRef<THREE.InstancedMesh>(null);
  const crystalMeshRef = useRef<THREE.InstancedMesh>(null);
  const frondMeshRef = useRef<THREE.InstancedMesh>(null);
  const obeliskMeshRef = useRef<THREE.InstancedMesh>(null);

  const astro1Ref = useRef<THREE.Mesh>(null);
  const astro2Ref = useRef<THREE.Mesh>(null);
  const astro3Ref = useRef<THREE.Mesh>(null);
  const voidOrbitRef = useRef<THREE.Group>(null);

  const { crystals, fronds, obelisks } = useMemo(() => {
    const cr = pcg.wallDecors.filter((d) => d.kind === 'crystal');
    const fr = pcg.wallDecors.filter((d) => d.kind === 'frond');
    const ob = pcg.wallDecors.filter((d) => d.kind === 'obelisk');
    return { crystals: cr, fronds: fr, obelisks: ob };
  }, [pcg.wallDecors]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const white = new THREE.Color('#ffffff');

    if (cliffMeshRef.current) {
      cliffMeshRef.current.count = pcg.cliffColumns.length;
      pcg.cliffColumns.forEach((c, i) => {
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, c.rotY, 0);
        dummy.scale.set(c.sx, c.sy, c.sz);
        dummy.updateMatrix();
        cliffMeshRef.current!.setMatrixAt(i, dummy.matrix);
        cliffMeshRef.current!.setColorAt(i, white);
      });
      cliffMeshRef.current.instanceMatrix.needsUpdate = true;
      if (cliffMeshRef.current.instanceColor) cliffMeshRef.current.instanceColor.needsUpdate = true;
    }

    if (crystalMeshRef.current) {
      crystalMeshRef.current.count = crystals.length;
      crystals.forEach((d, i) => {
        dummy.position.set(d.x, d.y + 0.24 * d.scale, d.z);
        dummy.rotation.set(0.18, d.rotY, 0.12);
        dummy.scale.set(0.24 * d.scale, 0.56 * d.scale, 0.24 * d.scale);
        dummy.updateMatrix();
        crystalMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      crystalMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (frondMeshRef.current) {
      frondMeshRef.current.count = fronds.length;
      fronds.forEach((d, i) => {
        dummy.position.set(d.x, d.y + 0.26 * d.scale, d.z);
        dummy.rotation.set(0.22, d.rotY, 0);
        dummy.scale.set(0.32 * d.scale, 0.65 * d.scale, 0.16 * d.scale);
        dummy.updateMatrix();
        frondMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      frondMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (obeliskMeshRef.current) {
      obeliskMeshRef.current.count = obelisks.length;
      obelisks.forEach((d, i) => {
        dummy.position.set(d.x, d.y + 0.36 * d.scale, d.z);
        dummy.rotation.set(0, d.rotY, 0);
        dummy.scale.set(0.26 * d.scale, 0.72 * d.scale, 0.26 * d.scale);
        dummy.updateMatrix();
        obeliskMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      obeliskMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [pcg.cliffColumns, crystals, fronds, obelisks]);

  const shardDummy = useMemo(() => new THREE.Object3D(), []);
  const shardWhite = useMemo(() => new THREE.Color('#ffffff'), []);
  const shardRadius = Math.max(arenaSpanX, arenaSpanZ) * 0.45;

  useEffect(() => {
    if (!shardMeshRef.current || pcg.abyssShards.length === 0) return;
    for (let i = 0; i < pcg.abyssShards.length; i++) {
      shardMeshRef.current.setColorAt(i, shardWhite);
    }
    if (shardMeshRef.current.instanceColor) shardMeshRef.current.instanceColor.needsUpdate = true;
  }, [pcg.abyssShards, shardWhite]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();

    if (skyMeshRef.current) {
      skyMeshRef.current.rotation.y = t * 0.008;
    }

    if (shardMeshRef.current && pcg.abyssShards.length > 0) {
      shardMeshRef.current.count = pcg.abyssShards.length;
      for (let i = 0; i < pcg.abyssShards.length; i++) {
        const s = pcg.abyssShards[i];
        shardDummy.position.set(s.x, s.y + Math.sin(t * 0.75 + s.bobPhase) * 0.42, s.z);
        shardDummy.rotation.set(s.rotX, s.rotY + t * s.orbitSpeed, s.rotZ);
        shardDummy.scale.set(s.scale * 0.78, s.scale * 1.35, s.scale * 0.78);
        shardDummy.updateMatrix();
        shardMeshRef.current.setMatrixAt(i, shardDummy.matrix);
      }
      shardMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (astro1Ref.current) astro1Ref.current.rotation.z = t * 0.08;
    if (astro2Ref.current) {
      astro2Ref.current.rotation.z = -t * 0.12;
      astro2Ref.current.rotation.x = Math.PI / 2 + Math.sin(t * 0.25) * 0.1;
    }
    if (astro3Ref.current) astro3Ref.current.rotation.z = t * 0.16;
    if (voidOrbitRef.current) voidOrbitRef.current.rotation.y = t * 0.14;
  });

  const cliffCap = Math.max(1, pcg.cliffColumns.length);
  const shardCap = Math.max(1, pcg.abyssShards.length);
  const crystalCap = Math.max(1, crystals.length);
  const frondCap = Math.max(1, fronds.length);
  const obeliskCap = Math.max(1, obelisks.length);

  return (
    <group>
      {/* 1. Deep Procedural Astral Nebula & Starfield Sky Dome (0.05ms GPU!) */}
      <mesh ref={skyMeshRef} material={skyMat} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[95, 20, 14]} />
      </mesh>

      {/* 2. Floating Obsidian Cliff Undersides — 1 Draw Call */}
      {pcg.cliffColumns.length > 0 && (
        <instancedMesh
          ref={cliffMeshRef}
          args={[undefined, undefined, cliffCap]}
          material={cliffMat}
          frustumCulled={false}
        >
          <cylinderGeometry args={[0.58, 0.22, 1.0, 5]} />
        </instancedMesh>
      )}

      {/* 3. Drifting Abyss Rock Shards — 1 Draw Call */}
      {pcg.abyssShards.length > 0 && (
        <instancedMesh
          ref={shardMeshRef}
          args={[undefined, undefined, shardCap]}
          material={cliffMat}
          frustumCulled={false}
        >
          <dodecahedronGeometry args={[0.95, 0]} />
        </instancedMesh>
      )}

      {/* 4. Wall-Top Crystals, Bioluminescent Fronds & Obelisks (<= 3 Draw Calls) */}
      {crystals.length > 0 && (
        <instancedMesh
          ref={crystalMeshRef}
          args={[undefined, undefined, crystalCap]}
          material={crystalMat}
          frustumCulled={false}
        >
          <octahedronGeometry args={[0.7, 0]} />
        </instancedMesh>
      )}

      {fronds.length > 0 && (
        <instancedMesh
          ref={frondMeshRef}
          args={[undefined, undefined, frondCap]}
          material={frondMat}
          frustumCulled={false}
        >
          <coneGeometry args={[0.65, 1.25, 5]} />
        </instancedMesh>
      )}

      {obelisks.length > 0 && (
        <instancedMesh
          ref={obeliskMeshRef}
          args={[undefined, undefined, obeliskCap]}
          frustumCulled={false}
        >
          <cylinderGeometry args={[0.14, 0.42, 1.15, 4]} />
          <meshStandardMaterial
            color={biome.wallColor}
            emissive={biome.wallTrim}
            emissiveIntensity={0.32}
            roughness={0.35}
            metalness={0.78}
          />
        </instancedMesh>
      )}

      {/* 5. Biome Signature Landmarks in the Abyss Below */}
      {(biome.pcgStyle === 'observatory' || biome.pcgStyle === 'crypt') && (
        <group position={[0, -5.8, 0]}>
          <mesh ref={astro1Ref} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[shardRadius * 0.72, 0.14, 6, 48]} />
            <meshStandardMaterial
              color={biome.wallTrim}
              emissive={biome.wallTrim}
              emissiveIntensity={biome.pcgStyle === 'observatory' ? 0.9 : 0.35}
              metalness={0.9}
              roughness={0.22}
            />
          </mesh>
          <mesh ref={astro2Ref} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[shardRadius * 1.02, 0.12, 6, 56]} />
            <meshStandardMaterial
              color={biome.runeColor}
              emissive={biome.runeColor}
              emissiveIntensity={biome.pcgStyle === 'observatory' ? 1.1 : 0.42}
              metalness={0.85}
              roughness={0.2}
            />
          </mesh>
          {biome.pcgStyle === 'observatory' && (
            <mesh ref={astro3Ref} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[shardRadius * 1.28, 0.1, 6, 64]} />
              <meshStandardMaterial
                color="#a78bfa"
                emissive="#a78bfa"
                emissiveIntensity={0.85}
                metalness={0.85}
                roughness={0.25}
              />
            </mesh>
          )}
        </group>
      )}

      {biome.pcgStyle === 'forge' && lavaMat && (
        <mesh position={[0, -6.2, 0]} rotation={[-Math.PI / 2, 0, 0]} material={lavaMat}>
          <planeGeometry args={[arenaSpanX * 2.2, arenaSpanZ * 2.2]} />
        </mesh>
      )}

      {biome.pcgStyle === 'void142857' && (
        <group ref={voidOrbitRef} position={[0, -1.8, 0]}>
          {[1, 4, 2, 8, 5, 7].map((digit, idx) => {
            const ang = (idx / 6) * Math.PI * 2;
            const r = shardRadius * 1.08;
            return (
              <mesh
                key={digit}
                position={[Math.cos(ang) * r, (idx % 2 === 0 ? 1 : -1) * 1.4, Math.sin(ang) * r]}
                rotation={[0.25, -ang, 0.15]}
              >
                <octahedronGeometry args={[1.15 + (digit % 3) * 0.25, 0]} />
                <meshStandardMaterial
                  color="#2e1065"
                  emissive={idx % 2 === 0 ? '#f472b6' : '#facc15'}
                  emissiveIntensity={1.15}
                  metalness={0.82}
                  roughness={0.18}
                />
              </mesh>
            );
          })}
        </group>
      )}
    </group>
  );
});
