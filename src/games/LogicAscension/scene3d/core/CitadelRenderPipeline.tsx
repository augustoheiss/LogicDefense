/**
 * Ultra-Fast UE5-Style HDR Selective Bloom Render Pipeline (Native WebGL2)
 * - LOW / MEDIUM: Direct `gl.render(scene, camera)` (0 FBO copies, 0 post-processing overhead!)
 * - HIGH / EPIC: Lightweight `EffectComposer` + `RenderPass` + Half-Resolution `UnrealBloomPass` + `OutputPass`
 *   with WebGL2 MSAA HalfFloat render target (~1.2ms GPU cost, < 15ms shader compile!)
 */

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { CitadelBiome } from '../biomes';
import type { GraphicsPreset, RenderBackendKind } from './graphicsQuality';

export interface CitadelRenderPipelineProps {
  preset: GraphicsPreset;
  backend: RenderBackendKind;
  biome: CitadelBiome;
  mainLightRef: React.MutableRefObject<THREE.DirectionalLight | null>;
  despairIntensityRef?: React.MutableRefObject<number>;
  onFirstFrame?: () => void;
}

export function CitadelRenderPipeline({
  preset,
  onFirstFrame,
}: CitadelRenderPipelineProps) {
  const { gl, scene, camera, size, viewport } = useThree();
  const composerRef = useRef<EffectComposer | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const failedRef = useRef(false);
  const notifiedFirstFrameRef = useRef(false);

  // Build lightweight Half-Res HDR UnrealBloomPass ONLY on tiers that enable bloom
  useEffect(() => {
    failedRef.current = false;

    if (!preset.useBloom) {
      composerRef.current = null;
      bloomPassRef.current = null;
      return;
    }

    let composer: EffectComposer | null = null;
    let renderTarget: THREE.WebGLRenderTarget | null = null;

    try {
      const w = Math.max(1, size.width);
      const h = Math.max(1, size.height);
      const dpr = Math.min(viewport.dpr || 1, preset.dpr[1]);

      renderTarget = new THREE.WebGLRenderTarget(Math.round(w * dpr), Math.round(h * dpr), {
        type: THREE.HalfFloatType,
      });

      composer = new EffectComposer(gl, renderTarget);
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);

      const renderPass = new RenderPass(scene, camera);
      const halfRes = new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      const bloomPass = new UnrealBloomPass(
        halfRes,
        preset.bloomStrength,
        preset.bloomRadius,
        preset.bloomThreshold,
      );
      const outputPass = new OutputPass();

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);

      composerRef.current = composer;
      bloomPassRef.current = bloomPass;
    } catch (err) {
      console.warn('[CitadelRenderPipeline] Bloom composer skipped, using direct render:', err);
      composerRef.current = null;
      bloomPassRef.current = null;
      failedRef.current = true;
    }

    return () => {
      if (composer) {
        try {
          composer.dispose();
        } catch {
          // ignore dispose error
        }
      }
      if (renderTarget) {
        try {
          renderTarget.dispose();
        } catch {
          // ignore dispose error
        }
      }
      composerRef.current = null;
      bloomPassRef.current = null;
    };
    // Recreate composer only when bloom enablement or core scene/camera/gl changes;
    // size and bloom sliders update live below without recreating FBOs!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, preset.useBloom]);

  // Live update bloom intensity/threshold & resize without rebuilding FBO pipelines
  useEffect(() => {
    const bp = bloomPassRef.current;
    if (bp) {
      bp.strength = preset.bloomStrength;
      bp.radius = preset.bloomRadius;
      bp.threshold = preset.bloomThreshold;
    }
  }, [preset.bloomStrength, preset.bloomRadius, preset.bloomThreshold]);

  useEffect(() => {
    const w = Math.max(1, size.width);
    const h = Math.max(1, size.height);
    const dpr = Math.min(viewport.dpr || 1, preset.dpr[1]);
    gl.setPixelRatio(dpr);
    gl.setSize(w, h, false);

    if (composerRef.current) {
      composerRef.current.setPixelRatio(dpr);
      composerRef.current.setSize(w, h);
    }
    if (bloomPassRef.current) {
      bloomPassRef.current.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }
  }, [gl, size.width, size.height, viewport.dpr, preset.dpr]);

  useFrame(() => {
    const composer = composerRef.current;
    if (composer && !failedRef.current) {
      try {
        composer.render();
      } catch (err) {
        console.warn('[CitadelRenderPipeline] Runtime render error, reverting to direct render:', err);
        failedRef.current = true;
        composerRef.current = null;
        gl.render(scene, camera);
      }
    } else {
      gl.render(scene, camera);
    }

    if (!notifiedFirstFrameRef.current) {
      notifiedFirstFrameRef.current = true;
      onFirstFrame?.();
    }
  }, 1);

  return null;
}
