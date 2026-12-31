import * as THREE from 'three';

/**
 * Custom GLSL Shaders for Logic Ascension: Citadel of the Oracle
 * Strictly mobile-safe (no heavy raymarching loops; pure analytic noise + Fresnel).
 */

export function createFogOfWarMaterial(primaryHex: string, secondaryHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(primaryHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec4 localPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        vec4 worldPos = modelMatrix * localPos;
        // Gentle mystical billow wave
        worldPos.y += sin(worldPos.x * 0.7 + uTime * 1.1) * 0.06
                    + cos(worldPos.z * 0.65 - uTime * 0.85) * 0.06;
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec2 wp = vWorldPos.xz * 0.42;
        float n1 = noise(wp + vec2(uTime * 0.14, -uTime * 0.11));
        float n2 = noise(wp * 2.1 - vec2(uTime * 0.22, uTime * 0.15));
        float swirl = n1 * 0.65 + n2 * 0.35;

        // Soft feathered edge per fog tile
        vec2 c = vUv - 0.5;
        float boxDist = max(abs(c.x), abs(c.y));
        float edgeMask = 1.0 - smoothstep(0.38, 0.52, boxDist);

        // Subtle glowing arcane stars drifting inside the mist
        float sparkle = smoothstep(0.84, 0.96, n2) * 0.45;
        vec3 col = mix(uPrimary, uSecondary, swirl) + vec3(0.45, 0.72, 1.0) * sparkle;
        float alpha = (0.64 + swirl * 0.26) * edgeMask;

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createTorchHaloMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        if (d > 1.0) discard;
        float flicker = 0.88 + 0.08 * sin(uTime * 9.3) + 0.04 * cos(uTime * 17.1);
        float radial = pow(1.0 - d, 2.2);
        float ring = smoothstep(0.46, 0.52, d) * (1.0 - smoothstep(0.52, 0.60, d)) * 0.35;
        float alpha = (radial * 0.58 + ring) * flicker;
        gl_FragColor = vec4(uColor * (1.15 + radial * 0.5), alpha);
      }
    `,
  });
}

export function createBossSanctumMaterial(isPortal: boolean = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(isPortal ? '#38bdf8' : '#ec4899') },
      uGold: { value: new THREE.Color('#fbbf24') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uGold;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x);

        // Rotating octagonal oracle rune rings
        float ringOuter = smoothstep(0.76, 0.80, r) * (1.0 - smoothstep(0.84, 0.88, r));
        float ringInner = smoothstep(0.42, 0.46, r) * (1.0 - smoothstep(0.50, 0.54, r));
        float spokes = smoothstep(0.75, 0.98, abs(cos(a * 4.0 + uTime * 1.4))) * smoothstep(0.25, 0.82, r) * (1.0 - smoothstep(0.82, 0.92, r));
        float corePulse = pow(max(0.0, 1.0 - r * 1.3), 2.0) * (0.65 + 0.35 * sin(uTime * 4.5));

        vec3 col = uGold * (ringOuter + spokes * 0.85) + uPrimary * (ringInner * 1.2 + corePulse * 1.4);
        float alpha = clamp(ringOuter + ringInner + spokes * 0.7 + corePulse * 0.85, 0.0, 0.95);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createChronoGhostMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying float vLocalY;
      void main() {
        vLocalY = position.y;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying float vLocalY;
      uniform float uTime;
      uniform vec3 uColor;
      void main() {
        float fresnel = pow(1.0 - abs(dot(vNormal, vViewDir)), 1.9);
        float scan = 0.65 + 0.35 * sin(vLocalY * 26.0 - uTime * 8.0);
        float alpha = clamp((0.28 + fresnel * 0.72) * scan, 0.15, 0.92);
        vec3 col = uColor * (1.1 + fresnel * 0.85);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
