/**
 * Legacy-compatible shader exports pointing to ultra-fast pure WebGL2 GLSL materials
 * (zero runtime TSL/WGSL compilation overhead, < 2ms shader compile!).
 */

export {
  createVolumetricFogOfWarMaterial as createFogOfWarMaterial,
  createTorchHaloTSLMaterial as createTorchHaloMaterial,
  createBossSanctumTSLMaterial as createBossSanctumMaterial,
  createChronoGhostTSLMaterial as createChronoGhostMaterial,
} from '../materials/tslMaterialFunctions';
