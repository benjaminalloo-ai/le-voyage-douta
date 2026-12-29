import * as THREE from 'three';

export type OutlineKind = 'char' | 'fur' | 'prop';

interface OutlineUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uThickness: THREE.IUniform<number>;
  uMinWidth: THREE.IUniform<number>;
  uMaxWidth: THREE.IUniform<number>;
  uFadeStart: THREE.IUniform<number>;
  uFadeEnd: THREE.IUniform<number>;
  uInkColor: THREE.IUniform<THREE.Color>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uFogDensity: THREE.IUniform<number>;
  uEnabled: THREE.IUniform<number>;
}

const OUTLINE_VERT = /* glsl */ `
  uniform float uThickness;
  uniform float uMinWidth;
  uniform float uMaxWidth;
  uniform float uEnabled;
  varying float vDist;

  void main() {
    #ifdef USE_INSTANCING
      mat4 instModel = modelMatrix * instanceMatrix;
      vec3 worldScaleV = vec3(
        length(instModel[0].xyz),
        length(instModel[1].xyz),
        length(instModel[2].xyz)
      );
      vec4 mvPos = viewMatrix * instModel * vec4(position, 1.0);
    #else
      vec3 worldScaleV = vec3(
        length(modelMatrix[0].xyz),
        length(modelMatrix[1].xyz),
        length(modelMatrix[2].xyz)
      );
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    #endif

    float dist = length(mvPos.xyz);
    vDist = dist;

    float baseWidth = clamp(dist * 0.0029 * uThickness, uMinWidth, uMaxWidth) * uEnabled;
    vec3 safeScale = max(worldScaleV, vec3(0.25));
    vec3 nLen = normal;
    float nl = length(nLen);
    vec3 safeN = nl > 1e-5 ? (nLen / nl) : vec3(0.0, 1.0, 0.0);
    vec3 extruded = position + safeN * (baseWidth / safeScale);

    #ifdef USE_INSTANCING
      gl_Position = projectionMatrix * viewMatrix * instModel * vec4(extruded, 1.0);
    #else
      gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
    #endif
  }
`;

const OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uInkColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uFadeStart;
  uniform float uFadeEnd;
  uniform float uEnabled;
  varying float vDist;

  void main() {
    if (uEnabled < 0.01 || vDist > uFadeEnd) discard;
    float distFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, vDist);
    float fogF = 1.0 - exp(-(uFogDensity * vDist) * (uFogDensity * vDist));
    vec3 col = mix(uInkColor, uFogColor, clamp(fogF * 1.15 + (1.0 - distFade) * 0.88, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const DAY_INK = new THREE.Color(0x231611);
const SUNSET_INK = new THREE.Color(0x361816);
const NIGHT_INK = new THREE.Color(0x0d1322);
const TMP_INK = new THREE.Color();

function makeOutlineMaterial(
  thickness: number,
  minWidth: number,
  maxWidth: number,
  fadeStart: number,
  fadeEnd: number
): THREE.ShaderMaterial {
  const uniforms: OutlineUniforms = {
    uThickness: { value: thickness },
    uMinWidth: { value: minWidth },
    uMaxWidth: { value: maxWidth },
    uFadeStart: { value: fadeStart },
    uFadeEnd: { value: fadeEnd },
    uInkColor: { value: DAY_INK.clone() },
    uFogColor: { value: new THREE.Color(0xc6e4fc) },
    uFogDensity: { value: 0.0021 },
    uEnabled: { value: 1.0 },
  };
  const mat = new THREE.ShaderMaterial({
    name: `Shared_ToonOutline_${thickness.toFixed(2)}`,
    uniforms,
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
    depthTest: true,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 1.5,
  });
  return mat;
}

const MATERIALS: Record<OutlineKind, THREE.ShaderMaterial> = {
  char: makeOutlineMaterial(1.05, 0.009, 0.036, 52, 108),
  fur: makeOutlineMaterial(1.75, 0.022, 0.062, 52, 108),
  prop: makeOutlineMaterial(0.95, 0.011, 0.058, 56, 118),
};

const smoothGeomCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

export function getToonOutlineMaterial(kind: OutlineKind): THREE.ShaderMaterial {
  return MATERIALS[kind];
}

/**
 * Updates global warm-ink cartoon outline colors & fog sync once per frame (O(1) cost).
 * Blends deep espresso (day), burnt sienna-plum (sunset), and cool indigo (night).
 */
export function updateToonOutlineUniforms(
  fogColor: THREE.Color,
  fogDensity: number,
  dayFactor: number,
  sunsetFactor: number
): void {
  TMP_INK.copy(NIGHT_INK).lerp(DAY_INK, Math.min(1, Math.max(0, dayFactor * 1.15)));
  if (sunsetFactor > 0.01) {
    TMP_INK.lerp(SUNSET_INK, Math.min(1, sunsetFactor * 0.72));
  }
  for (const kind of ['char', 'fur', 'prop'] as OutlineKind[]) {
    const u = MATERIALS[kind].uniforms as OutlineUniforms;
    u.uInkColor.value.copy(TMP_INK);
    u.uFogColor.value.copy(fogColor);
    u.uFogDensity.value = fogDensity;
  }
}

export function setToonOutlinesEnabled(enabled: boolean): void {
  const val = enabled ? 1.0 : 0.0;
  for (const kind of ['char', 'fur', 'prop'] as OutlineKind[]) {
    (MATERIALS[kind].uniforms as OutlineUniforms).uEnabled.value = val;
  }
}

export function isToonOutlinesEnabled(): boolean {
  return (MATERIALS.char.uniforms as OutlineUniforms).uEnabled.value > 0.5;
}

/**
 * Builds and caches a lightweight outline-only BufferGeometry with welded smooth normals
 * so flat-shaded rocks, boxes, roofs, and split-UV seams stay watertight with zero gaps.
 */
export function getSmoothOutlineGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const cached = smoothGeomCache.get(src);
  if (cached) return cached;

  const pos = src.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos || pos.count < 3 || pos.count > 45000) return null;

  const norm = src.attributes.normal as THREE.BufferAttribute | undefined;
  let workingNorm: Float32Array;
  if (norm && norm.count === pos.count) {
    workingNorm = new Float32Array(norm.count * 3);
    for (let i = 0; i < norm.count; i++) {
      workingNorm[i * 3] = norm.getX(i);
      workingNorm[i * 3 + 1] = norm.getY(i);
      workingNorm[i * 3 + 2] = norm.getZ(i);
    }
  } else {
    const tmp = src.clone();
    tmp.computeVertexNormals();
    const tn = tmp.attributes.normal as THREE.BufferAttribute;
    workingNorm = new Float32Array(tn.count * 3);
    for (let i = 0; i < tn.count; i++) {
      workingNorm[i * 3] = tn.getX(i);
      workingNorm[i * 3 + 1] = tn.getY(i);
      workingNorm[i * 3 + 2] = tn.getZ(i);
    }
    tmp.dispose();
  }

  // Accumulate normals by quantized spatial position (1mm grid)
  const buckets = new Map<string, [number, number, number]>();
  const keys = new Array<string>(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const kx = Math.round(pos.getX(i) * 1000);
    const ky = Math.round(pos.getY(i) * 1000);
    const kz = Math.round(pos.getZ(i) * 1000);
    const k = `${kx}|${ky}|${kz}`;
    keys[i] = k;
    const nx = workingNorm[i * 3];
    const ny = workingNorm[i * 3 + 1];
    const nz = workingNorm[i * 3 + 2];
    const acc = buckets.get(k);
    if (acc) {
      acc[0] += nx;
      acc[1] += ny;
      acc[2] += nz;
    } else {
      buckets.set(k, [nx, ny, nz]);
    }
  }

  const smoothArr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const acc = buckets.get(keys[i])!;
    const len = Math.hypot(acc[0], acc[1], acc[2]);
    if (len > 1e-5) {
      smoothArr[i * 3] = acc[0] / len;
      smoothArr[i * 3 + 1] = acc[1] / len;
      smoothArr[i * 3 + 2] = acc[2] / len;
    } else {
      smoothArr[i * 3] = workingNorm[i * 3];
      smoothArr[i * 3 + 1] = workingNorm[i * 3 + 1];
      smoothArr[i * 3 + 2] = workingNorm[i * 3 + 2];
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', pos);
  out.setAttribute('normal', new THREE.BufferAttribute(smoothArr, 3));
  if (src.index) out.setIndex(src.index);
  if (src.boundingSphere) out.boundingSphere = src.boundingSphere.clone();
  else out.computeBoundingSphere();

  smoothGeomCache.set(src, out);
  return out;
}

/** Attaches a lightweight BackSide cartoon outline child mesh onto an opaque solid Mesh. */
export function attachToonOutline(mesh: THREE.Mesh, kind: OutlineKind = 'prop'): THREE.Mesh | null {
  if (mesh.name.startsWith('ToonOutline_')) return null;
  if (mesh.children.some((c) => c.name.startsWith('ToonOutline_'))) return null;
  const geom = getSmoothOutlineGeometry(mesh.geometry);
  if (!geom) return null;
  const out = new THREE.Mesh(geom, MATERIALS[kind]);
  out.name = `ToonOutline_${mesh.name || 'Mesh'}`;
  out.castShadow = false;
  out.receiveShadow = false;
  out.frustumCulled = mesh.frustumCulled;
  mesh.add(out);
  return out;
}

/** True for opaque solid world parts suitable for comic ink contours (excludes alpha-tested foliage/glass/glow). */
export function shouldOutlineWorldPart(part: {
  name: string;
  material: THREE.Material;
  isFoliage?: boolean;
  isPine?: boolean;
  isGrass?: boolean;
  isMaple?: boolean;
  isFlower?: boolean;
}): boolean {
  if (part.isFoliage || part.isPine || part.isGrass || part.isMaple || part.isFlower) return false;
  const mat = part.material as THREE.MeshStandardMaterial;
  if (!mat || mat.transparent || mat.alphaTest > 0) return false;
  const s = `${part.name} ${mat.name || ''}`.toLowerCase();
  if (
    s.includes('window') ||
    s.includes('lantern_glow') ||
    s.includes('leaf') ||
    s.includes('leaves') ||
    s.includes('frond') ||
    s.includes('foliage') ||
    s.includes('blossom') ||
    s.includes('needle') ||
    s.includes('canopy') ||
    s.includes('vine') ||
    s.includes('curtain') ||
    s.includes('grass') ||
    s.includes('flower') ||
    s.includes('petal') ||
    s.includes('fern') ||
    s.includes('moss_patch') ||
    s.includes('reed') ||
    s.includes('lily') ||
    s.includes('water') ||
    s.includes('ao_disc') ||
    s.includes('flame') ||
    s.includes('ember') ||
    s.includes('scaffold')
  ) {
    return false;
  }
  return true;
}

/** Creates a paired InstancedMesh outline sharing the parent instanceMatrix GPU buffer directly. */
export function createInstancedOutline(
  srcIM: THREE.InstancedMesh,
  kind: OutlineKind = 'prop'
): THREE.InstancedMesh | null {
  const geom = getSmoothOutlineGeometry(srcIM.geometry);
  if (!geom) return null;
  const out = new THREE.InstancedMesh(geom, MATERIALS[kind], srcIM.instanceMatrix.count);
  out.name = `ToonOutline_IM_${srcIM.name || 'Props'}`;
  out.instanceMatrix = srcIM.instanceMatrix;
  out.count = srcIM.count;
  out.castShadow = false;
  out.receiveShadow = false;
  out.frustumCulled = srcIM.frustumCulled;
  if (srcIM.boundingSphere) out.boundingSphere = srcIM.boundingSphere.clone();
  return out;
}
