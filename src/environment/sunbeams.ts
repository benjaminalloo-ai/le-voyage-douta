import * as THREE from 'three';
import { getTerrainHeight, IS_NAMAQUALAND } from '../world/terrainMath';

interface BeamDef {
  x: number;
  z: number;
  w: number;
  h: number;
  rotY: number;
  tiltZ: number;
  phase: number;
}

/**
 * V6 Volumetric 3D diagonal golden sunbeam shafts anchored directly to terrain height
 * so luminous canopy rays pierce right down onto the trail, sagging rope bridge,
 * carved temple ruins, waterfalls, and ancient arches from every camera angle!
 */
export class SunbeamSystem {
  public readonly group = new THREE.Group();
  private mat: THREE.ShaderMaterial;

  constructor() {
    this.group.name = 'Volumetric_Sunbeams';
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0xffe6a0) },
        uOpacity: { value: 0.34 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;

        void main() {
          float horiz = sin(vUv.x * 3.14159265);
          horiz = pow(max(horiz, 0.0), 2.1);
          // Smooth vertical taper kissing ground at vUv.y=0 and strongest near canopy gap vUv.y=0.75..1.0
          float vert = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
          float streak = 0.65 + 0.35 * sin(vUv.x * 20.0 + uTime * 0.40 + vUv.y * 5.0);
          float shimmer = 0.86 + 0.14 * sin(vUv.y * 28.0 - uTime * 0.8 + vUv.x * 12.0);
          float a = horiz * vert * streak * shimmer * uOpacity;
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });

    const beams: BeamDef[] = IS_NAMAQUALAND
      ? [
          { x: -12.0, z: 12.0, w: 10.0, h: 30.0, rotY: 0.25, tiltZ: -0.46, phase: 0.2 },
          { x: 14.0, z: 8.0, w: 9.0, h: 28.0, rotY: -0.22, tiltZ: -0.44, phase: 1.5 },
          { x: -22.0, z: -16.0, w: 12.0, h: 32.0, rotY: 0.40, tiltZ: -0.42, phase: 2.6 },
          { x: 185.0, z: 42.0, w: 16.0, h: 34.0, rotY: 0.15, tiltZ: -0.42, phase: 0.8 },
        ]
      : [
          // Hero spawn jungle trail -> mossy arch -> rope bridge -> carved temple ruin diagonal golden rays!
          { x: -1.5, z: 16.5, w: 6.4, h: 25.0, rotY: 0.18, tiltZ: -0.44, phase: 0.0 },
          { x: 1.8, z: 10.5, w: 8.8, h: 27.0, rotY: -0.14, tiltZ: -0.42, phase: 1.4 },
          { x: 0.2, z: 2.0, w: 11.2, h: 28.0, rotY: 0.08, tiltZ: -0.40, phase: 2.7 },
          { x: -4.2, z: 19.5, w: 5.8, h: 23.0, rotY: 0.32, tiltZ: -0.46, phase: 0.8 },
          { x: 3.8, z: 15.0, w: 6.2, h: 24.0, rotY: -0.28, tiltZ: -0.43, phase: 1.9 },
          // V14 hero shafts directly illuminating the Start Menu mossy archway & bridge approach
          { x: -0.6, z: 25.5, w: 5.6, h: 22.0, rotY: 0.12, tiltZ: -0.44, phase: 0.4 },
          { x: -63.0, z: 36.0, w: 10.0, h: 28.0, rotY: 0.40, tiltZ: -0.42, phase: 2.2 },
          // Cross planes for volumetric parallax at any camera orbit angle
          { x: 0.5, z: 9.0, w: 7.8, h: 25.0, rotY: 1.42, tiltZ: -0.42, phase: 3.1 },
          { x: 0.2, z: 1.5, w: 9.0, h: 27.0, rotY: 1.55, tiltZ: -0.40, phase: 4.2 },
          // Waterfalls & ancient arch shafts
          { x: -42.0, z: -130.0, w: 16.0, h: 38.0, rotY: 0.3, tiltZ: -0.38, phase: 0.5 },
          { x: 112.0, z: -10.0, w: 14.0, h: 34.0, rotY: -0.4, tiltZ: -0.40, phase: 2.1 },
          { x: -72.0, z: -16.0, w: 12.0, h: 30.0, rotY: 0.6, tiltZ: -0.42, phase: 1.2 },
        ];

    const geo = new THREE.PlaneGeometry(1, 1);
    for (const b of beams) {
      const groundY = getTerrainHeight(b.x, b.z);
      const m = new THREE.Mesh(geo, this.mat);
      m.position.set(b.x + 2.2, groundY + b.h * 0.42, b.z);
      m.scale.set(b.w, b.h, 1);
      m.rotation.set(0, b.rotY, b.tiltZ);
      m.renderOrder = 8;
      this.group.add(m);
    }

    // V14: Soft drifting morning mist hovering gently above lakes & cascade basins
    this.mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0xeef6ff) },
        uOpacity: { value: 0.24 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 c = vUv * 2.0 - 1.0;
          float rad = 1.0 - smoothstep(0.18, 0.96, length(c));
          float w1 = sin(vUv.x * 9.0 + uTime * 0.16) * cos(vUv.y * 7.5 - uTime * 0.12);
          float w2 = sin((vUv.x + vUv.y) * 14.0 - uTime * 0.22);
          float puff = clamp(0.55 + 0.30 * w1 + 0.18 * w2, 0.0, 1.0);
          float a = rad * puff * uOpacity;
          if (a < 0.005) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });

    const mistSpots: [number, number, number, number][] = [
      // Behind mossy arch / over Meadow Lake, Grand Cascade basin & Fern Cascade
      [-18, 56, 78, 52],
      [-55, 86, 95, 62],
      [-42, -132, 46, 36],
      [112, -12, 42, 32],
    ];
    for (const [mx, mz, mw, md] of mistSpots) {
      const mesh = new THREE.Mesh(geo, this.mistMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(mx, Math.max(2.6, getTerrainHeight(mx, mz) + 0.85), mz);
      mesh.scale.set(mw, md, 1);
      mesh.renderOrder = 7;
      this.mistGroup.add(mesh);
    }
    this.group.add(this.mistGroup);
  }

  private mistMat: THREE.ShaderMaterial;
  private mistGroup = new THREE.Group();

  public update(elapsed: number, dayFactor: number, sunsetFactor: number, weatherDamp: number, baseGroundY: number): void {
    void baseGroundY;
    this.mat.uniforms.uTime.value = elapsed;
    this.mistMat.uniforms.uTime.value = elapsed;
    const warm = new THREE.Color(0xffeaa8).lerp(new THREE.Color(0xffb454), sunsetFactor * 0.72);
    this.mat.uniforms.uColor.value.copy(warm);
    const vis = Math.max(0, dayFactor) * weatherDamp * (0.31 + sunsetFactor * 0.18);
    this.mat.uniforms.uOpacity.value = vis;

    const mistCol = new THREE.Color(0xeef6ff).lerp(new THREE.Color(0xffd8b0), sunsetFactor * 0.65);
    this.mistMat.uniforms.uColor.value.copy(mistCol);
    this.mistMat.uniforms.uOpacity.value = Math.max(0, dayFactor) * (0.20 + sunsetFactor * 0.10 + (1.0 - weatherDamp) * 0.08);
    this.mistGroup.visible = dayFactor > 0.15;
    this.group.visible = vis > 0.01 || this.mistGroup.visible;
  }
}
