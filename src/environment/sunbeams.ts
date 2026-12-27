import * as THREE from 'three';
import { getTerrainHeight } from '../world/terrainMath';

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

    const beams: BeamDef[] = [
      // Hero spawn jungle trail -> rope bridge -> carved temple ruin diagonal golden rays!
      { x: -1.5, z: 16.5, w: 6.2, h: 24.0, rotY: 0.18, tiltZ: -0.44, phase: 0.0 },
      { x: 1.8, z: 10.5, w: 8.4, h: 26.0, rotY: -0.14, tiltZ: -0.42, phase: 1.4 },
      { x: 0.2, z: 2.0, w: 10.8, h: 28.0, rotY: 0.08, tiltZ: -0.40, phase: 2.7 },
      { x: -4.2, z: 19.5, w: 5.5, h: 22.0, rotY: 0.32, tiltZ: -0.46, phase: 0.8 },
      { x: 3.8, z: 15.0, w: 5.8, h: 23.0, rotY: -0.28, tiltZ: -0.43, phase: 1.9 },
      // Cross planes for volumetric parallax at any camera orbit angle
      { x: 0.5, z: 9.0, w: 7.5, h: 25.0, rotY: 1.42, tiltZ: -0.42, phase: 3.1 },
      { x: 0.2, z: 1.5, w: 8.8, h: 27.0, rotY: 1.55, tiltZ: -0.40, phase: 4.2 },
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
  }

  public update(elapsed: number, dayFactor: number, sunsetFactor: number, weatherDamp: number, baseGroundY: number): void {
    void baseGroundY;
    this.mat.uniforms.uTime.value = elapsed;
    const warm = new THREE.Color(0xffeaa8).lerp(new THREE.Color(0xffb454), sunsetFactor * 0.72);
    this.mat.uniforms.uColor.value.copy(warm);
    const vis = Math.max(0, dayFactor) * weatherDamp * (0.28 + sunsetFactor * 0.16);
    this.mat.uniforms.uOpacity.value = vis;
    this.group.visible = vis > 0.01;
  }
}
