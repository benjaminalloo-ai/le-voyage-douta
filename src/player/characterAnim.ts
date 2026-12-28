import * as THREE from 'three';

/**
 * Shared articulated rig references supporting BOTH:
 * - V10 Mii hierarchy (Pelvis -> Torso -> Head, Arm -> Forearm, Leg -> Shin)
 * - V8 Outa hierarchy (Torso, Arm_L/R, Leg_L/R)
 */
export interface HumanoidRigRefs {
  pelvis: THREE.Object3D | null;
  torso: THREE.Object3D | null;
  head: THREE.Object3D | null;
  armL: THREE.Object3D | null;
  armR: THREE.Object3D | null;
  forearmL: THREE.Object3D | null;
  forearmR: THREE.Object3D | null;
  legL: THREE.Object3D | null;
  legR: THREE.Object3D | null;
  shinL: THREE.Object3D | null;
  shinR: THREE.Object3D | null;
  pelvisBaseY: number;
  isMii: boolean;
}

export interface HumanoidAnimParams {
  speedNorm: number; // 0..1
  onGround: boolean;
  swimming: boolean;
  swingProgress: number; // 0 = not swinging, 0..1 = swing arc
  hasTool: boolean;
  workPose?: 'none' | 'chop' | 'mine' | 'gather_low' | 'fish' | 'aim' | 'guard' | 'build';
  flinch?: number; // 0..1 hit recoil
  phaseOffset?: number;
}

export function bindHumanoidRig(root: THREE.Object3D): HumanoidRigRefs {
  const rig: HumanoidRigRefs = {
    pelvis: null,
    torso: null,
    head: null,
    armL: null,
    armR: null,
    forearmL: null,
    forearmR: null,
    legL: null,
    legR: null,
    shinL: null,
    shinR: null,
    pelvisBaseY: 0,
    isMii: false,
  };

  root.traverse((obj) => {
    switch (obj.name) {
      case 'Mii_Pelvis':
        rig.pelvis = obj;
        rig.pelvisBaseY = obj.position.y;
        rig.isMii = true;
        break;
      case 'Mii_Torso':
        rig.torso = obj;
        rig.isMii = true;
        break;
      case 'Mii_Head':
        rig.head = obj;
        break;
      case 'Mii_Arm_L':
        rig.armL = obj;
        break;
      case 'Mii_Arm_R':
        rig.armR = obj;
        break;
      case 'Mii_Forearm_L':
        rig.forearmL = obj;
        break;
      case 'Mii_Forearm_R':
        rig.forearmR = obj;
        break;
      case 'Mii_Leg_L':
        rig.legL = obj;
        break;
      case 'Mii_Leg_R':
        rig.legR = obj;
        break;
      case 'Mii_Shin_L':
        rig.shinL = obj;
        break;
      case 'Mii_Shin_R':
        rig.shinR = obj;
        break;
      case 'Outa_Torso':
        if (!rig.torso) rig.torso = obj;
        break;
      case 'Outa_Arm_L':
        if (!rig.armL) rig.armL = obj;
        break;
      case 'Outa_Arm_R':
        if (!rig.armR) rig.armR = obj;
        break;
      case 'Outa_Leg_L':
        if (!rig.legL) rig.legL = obj;
        break;
      case 'Outa_Leg_R':
        if (!rig.legR) rig.legR = obj;
        break;
    }
  });

  return rig;
}

/**
 * Zero-allocation articulated procedural animator shared by hero, remote MP peers,
 * friendly artisans, and rival tribe warriors!
 * Remember: Blender -Y forward exports to glTF +Z forward, so negative X rotation
 * swings forward limbs UP/FORWARD in front of the character.
 */
export function animateHumanoid(rig: HumanoidRigRefs, elapsed: number, p: HumanoidAnimParams): void {
  const ph = p.phaseOffset ?? 0;
  const speed = p.speedNorm;
  const moving = speed > 0.06;
  const cycle = elapsed * (3.2 + speed * 8.4) + ph;
  const s1 = Math.sin(cycle);
  const c1 = Math.cos(cycle);
  const breath = Math.sin(elapsed * 2.3 + ph);
  const flinch = p.flinch ?? 0;

  const isHeroicIdle =
    rig.isMii && !moving && p.onGround && !p.swimming && (!p.workPose || p.workPose === 'none') && p.swingProgress <= 0;

  // Pelvis bounce, sway & heroic contrapposto hip shift
  if (rig.pelvis) {
    const bounce = p.swimming
      ? Math.sin(elapsed * 3.8 + ph) * 0.04
      : moving && p.onGround
        ? Math.abs(s1) * (0.015 + speed * 0.048)
        : isHeroicIdle
          ? -0.008 + breath * 0.008
          : breath * 0.008;
    rig.pelvis.position.y = rig.pelvisBaseY + bounce;
    rig.pelvis.rotation.y =
      moving && p.onGround
        ? -s1 * 0.10 * speed
        : isHeroicIdle
          ? -0.08 + Math.sin(elapsed * 0.55 + ph) * 0.025
          : Math.sin(elapsed * 0.9 + ph) * 0.02;
    rig.pelvis.rotation.z =
      moving && p.onGround
        ? c1 * 0.045 * speed
        : isHeroicIdle
          ? 0.032 + Math.sin(elapsed * 0.7 + ph) * 0.01
          : 0;
  }

  // Torso counter-twist, breathing & lean
  if (rig.torso) {
    const lean = p.swimming ? 0.34 : p.onGround ? (moving ? speed * 0.13 : isHeroicIdle ? 0.025 : -0.05) : -0.05;
    rig.torso.rotation.x = lean - flinch * 0.28;
    rig.torso.rotation.y =
      moving && p.onGround
        ? s1 * 0.14 * speed
        : isHeroicIdle
          ? 0.075 + Math.sin(elapsed * 0.6 + ph) * 0.025
          : Math.sin(elapsed * 0.8 + ph) * 0.035;
    rig.torso.rotation.z = isHeroicIdle ? -0.026 - Math.sin(elapsed * 0.7 + ph) * 0.008 : 0;
    rig.torso.scale.y = 1.0 + breath * 0.012;
  }

  // Head stabilization & curious look-around while idle
  if (rig.head) {
    if (moving && p.onGround) {
      rig.head.rotation.x = -speed * 0.06 + Math.abs(s1) * 0.025 * speed;
      rig.head.rotation.y = -s1 * 0.06 * speed;
      rig.head.rotation.z = -c1 * 0.02 * speed;
    } else if (isHeroicIdle) {
      rig.head.rotation.x = 0.01 + breath * 0.02;
      rig.head.rotation.y = -0.02 + Math.sin(elapsed * 0.7 + ph * 1.7) * 0.085;
      rig.head.rotation.z = -0.01 + Math.sin(elapsed * 0.45 + ph) * 0.024;
    } else {
      rig.head.rotation.x = breath * 0.025;
      rig.head.rotation.y = Math.sin(elapsed * 0.7 + ph * 1.7) * 0.11;
      rig.head.rotation.z = Math.sin(elapsed * 0.45 + ph) * 0.03;
    }
  }

  // Legs + real knee bends on Shin
  if (p.swimming) {
    const kick = Math.sin(elapsed * 7.2 + ph) * 0.42;
    if (rig.legL) { rig.legL.rotation.x = kick; rig.legL.rotation.z = 0; }
    if (rig.legR) { rig.legR.rotation.x = -kick; rig.legR.rotation.z = 0; }
    if (rig.shinL) rig.shinL.rotation.x = Math.max(0.1, 0.35 + kick * 0.4);
    if (rig.shinR) rig.shinR.rotation.x = Math.max(0.1, 0.35 - kick * 0.4);
  } else if (!p.onGround) {
    // Airborne tucked jump pose
    if (rig.legL) { rig.legL.rotation.x = -0.36; rig.legL.rotation.z = 0; }
    if (rig.legR) { rig.legR.rotation.x = 0.24; rig.legR.rotation.z = 0; }
    if (rig.shinL) rig.shinL.rotation.x = 0.58;
    if (rig.shinR) rig.shinR.rotation.x = 0.32;
  } else if (moving) {
    const legAmp = 0.68 * speed;
    if (rig.legL) { rig.legL.rotation.x = s1 * legAmp; rig.legL.rotation.z = 0; }
    if (rig.legR) { rig.legR.rotation.x = -s1 * legAmp; rig.legR.rotation.z = 0; }
    // Knee bends positively (backward) when leg lifts/recovers
    if (rig.shinL) rig.shinL.rotation.x = Math.max(0.04, (c1 * 0.5 + 0.5) * 0.72 * speed);
    if (rig.shinR) rig.shinR.rotation.x = Math.max(0.04, (-c1 * 0.5 + 0.5) * 0.72 * speed);
  } else if (isHeroicIdle) {
    // Relaxed contrapposto stance: weight on left-visual leg (R), slight bend on L
    if (rig.legL) { rig.legL.rotation.x = -0.09; rig.legL.rotation.z = 0.025; }
    if (rig.legR) { rig.legR.rotation.x = 0.02; rig.legR.rotation.z = -0.025; }
    if (rig.shinL) rig.shinL.rotation.x = 0.14;
    if (rig.shinR) rig.shinR.rotation.x = 0.03;
  } else {
    if (rig.legL) { rig.legL.rotation.x = 0; rig.legL.rotation.z = 0; }
    if (rig.legR) { rig.legR.rotation.x = 0; rig.legR.rotation.z = 0; }
    if (rig.shinL) rig.shinL.rotation.x = 0.03;
    if (rig.shinR) rig.shinR.rotation.x = 0.03;
  }

  // Arms + relaxed / dynamic elbows on Forearm
  const armAmp = moving && p.onGround ? 0.62 * speed : 0;
  if (p.swimming) {
    const stroke = Math.sin(elapsed * 4.4 + ph);
    if (rig.armR) {
      rig.armR.rotation.x = -1.2 + stroke * 0.6;
      rig.armR.rotation.z = 0.35 + Math.cos(elapsed * 4.4 + ph) * 0.25;
    }
    if (rig.forearmR) rig.forearmR.rotation.x = -0.35;
    if (rig.armL) {
      rig.armL.rotation.x = -1.2 - stroke * 0.6;
      rig.armL.rotation.z = -0.35 - Math.cos(elapsed * 4.4 + ph) * 0.25;
    }
    if (rig.forearmL) rig.forearmL.rotation.x = -0.35;
    return;
  }

  // Left-side visual arm (Arm_R in Blender +X)
  if (rig.armR) {
    rig.armR.rotation.x =
      isHeroicIdle ? -0.04 + breath * 0.018 : s1 * armAmp + (p.workPose === 'aim' ? -0.95 : 0);
    rig.armR.rotation.z = rig.isMii ? (isHeroicIdle ? 0.03 + breath * 0.01 : 0.06 + breath * 0.015) : 0;
  }
  if (rig.forearmR) {
    rig.forearmR.rotation.x =
      p.workPose === 'aim'
        ? -0.25
        : moving
          ? -0.32 - Math.max(0, -s1) * 0.48 * speed
          : isHeroicIdle
            ? -0.22 - breath * 0.025
            : -0.18 - breath * 0.03;
  }

  // Right-side weapon hand (Arm_L in Blender -X)
  if (p.swingProgress > 0) {
    // 3-phase heroic strike: anticipation -> fast chop -> follow-through
    const t = p.swingProgress;
    let shoulderX = 0;
    let shoulderZ = 0;
    let elbowX = -0.35;
    let torsoTwist = 0;
    if (t < 0.28) {
      const k = t / 0.28;
      shoulderX = -2.1 * k;
      shoulderZ = -0.38 * k;
      elbowX = -0.85 * k;
      torsoTwist = -0.28 * k;
    } else if (t < 0.62) {
      const k = (t - 0.28) / 0.34;
      shoulderX = -2.1 + 2.85 * k;
      shoulderZ = -0.38 + 0.65 * k;
      elbowX = -0.85 + 0.7 * k;
      torsoTwist = -0.28 + 0.66 * k;
    } else {
      const k = (t - 0.62) / 0.38;
      shoulderX = 0.75 * (1 - k) - 0.42 * k;
      shoulderZ = 0.27 * (1 - k);
      elbowX = -0.15 - 0.35 * k;
      torsoTwist = 0.38 * (1 - k);
    }
    if (rig.armL) {
      rig.armL.rotation.x = shoulderX;
      rig.armL.rotation.z = shoulderZ;
    }
    if (rig.forearmL) rig.forearmL.rotation.x = elbowX;
    if (rig.torso) rig.torso.rotation.y += torsoTwist;
  } else if (p.workPose === 'chop') {
    const swing = Math.sin(elapsed * 5.2 + ph);
    const windup = Math.max(0, -swing);
    const strike = Math.max(0, swing);
    if (rig.armL) {
      rig.armL.rotation.x = -0.95 - windup * 1.15 + strike * 1.25;
      rig.armL.rotation.z = -0.25 - windup * 0.25 + strike * 0.35;
    }
    if (rig.forearmL) rig.forearmL.rotation.x = -0.55 - windup * 0.45;
    if (rig.armR) rig.armR.rotation.x = -0.65 + strike * 0.45;
    if (rig.torso) {
      rig.torso.rotation.y += -windup * 0.28 + strike * 0.34;
      rig.torso.rotation.x += strike * 0.24;
    }
  } else if (p.workPose === 'mine') {
    const swing = Math.sin(elapsed * 4.8 + ph);
    const raise = Math.max(0, -swing);
    const hit = Math.max(0, swing);
    if (rig.armL) {
      rig.armL.rotation.x = -1.1 - raise * 1.2 + hit * 1.35;
      rig.armL.rotation.z = -0.1;
    }
    if (rig.forearmL) rig.forearmL.rotation.x = -0.42 - raise * 0.65;
    if (rig.armR) rig.armR.rotation.x = -0.95 - raise * 0.9 + hit * 1.1;
    if (rig.torso) rig.torso.rotation.x += hit * 0.34 - raise * 0.14;
    if (rig.pelvis) rig.pelvis.position.y = rig.pelvisBaseY - hit * 0.045;
  } else if (p.workPose === 'gather_low') {
    const pick = Math.sin(elapsed * 5.6 + ph);
    if (rig.pelvis) rig.pelvis.position.y = rig.pelvisBaseY - 0.16;
    if (rig.torso) rig.torso.rotation.x += 0.56 + Math.abs(pick) * 0.10;
    if (rig.legL) rig.legL.rotation.x = -0.52;
    if (rig.legR) rig.legR.rotation.x = -0.35;
    if (rig.shinL) rig.shinL.rotation.x = 0.85;
    if (rig.shinR) rig.shinR.rotation.x = 0.65;
    if (rig.armL) rig.armL.rotation.x = -1.12 + pick * 0.32;
    if (rig.forearmL) rig.forearmL.rotation.x = -0.35 + pick * 0.25;
    if (rig.armR) rig.armR.rotation.x = -1.05 - pick * 0.32;
    if (rig.forearmR) rig.forearmR.rotation.x = -0.35 - pick * 0.25;
  } else if (p.workPose === 'build') {
    const tap = Math.sin(elapsed * 8.2 + ph);
    const strike = Math.max(0, tap);
    if (rig.armL) {
      rig.armL.rotation.x = -0.85 - (1 - strike) * 0.85;
      rig.armL.rotation.z = -0.15;
    }
    if (rig.forearmL) rig.forearmL.rotation.x = -0.5 - (1 - strike) * 0.5;
    if (rig.torso) rig.torso.rotation.x += 0.14 + strike * 0.12;
  } else if (p.workPose === 'fish') {
    const cast = Math.sin(elapsed * 1.8 + ph) * 0.08;
    if (rig.armL) {
      rig.armL.rotation.x = -0.82 + cast;
      rig.armL.rotation.z = -0.08;
    }
    if (rig.forearmL) rig.forearmL.rotation.x = -0.58;
  } else if (p.workPose === 'aim') {
    if (rig.armL) {
      rig.armL.rotation.x = -1.15;
      rig.armL.rotation.z = -0.1;
    }
    if (rig.forearmL) rig.forearmL.rotation.x = -0.65;
  } else if (p.hasTool) {
    if (rig.armL) {
      rig.armL.rotation.x = isHeroicIdle ? -0.34 + breath * 0.018 : -0.36 + s1 * armAmp * 0.35;
      rig.armL.rotation.z = rig.isMii ? (isHeroicIdle ? -0.05 : -0.08) : 0;
    }
    if (rig.forearmL) {
      rig.forearmL.rotation.x = isHeroicIdle ? -0.58 - breath * 0.02 : -0.55 - Math.max(0, s1) * 0.25 * speed;
    }
  } else {
    if (rig.armL) {
      rig.armL.rotation.x = isHeroicIdle ? -0.03 + breath * 0.018 : -s1 * armAmp;
      rig.armL.rotation.z = rig.isMii ? (isHeroicIdle ? -0.03 - breath * 0.01 : -0.06 - breath * 0.015) : 0;
    }
    if (rig.forearmL) {
      rig.forearmL.rotation.x = moving
        ? -0.32 - Math.max(0, s1) * 0.48 * speed
        : isHeroicIdle
          ? -0.24 - breath * 0.025
          : -0.18 - breath * 0.03;
    }
  }
}

/**
 * Shared articulated animal rig references for V10 Blender wildlife
 * (deer, fox, wolf, bear, sheep). Gracefully no-ops on legacy V9 rabbit/boar.
 */
export interface AnimalRigRefs {
  body: THREE.Object3D | null;
  head: THREE.Object3D | null;
  tail: THREE.Object3D | null;
  legFL: THREE.Object3D | null;
  legFR: THREE.Object3D | null;
  legBL: THREE.Object3D | null;
  legBR: THREE.Object3D | null;
  bodyBaseY: number;
  headBaseX: number;
}

export function bindAnimalRig(root: THREE.Object3D): AnimalRigRefs | null {
  const rig: AnimalRigRefs = {
    body: null,
    head: null,
    tail: null,
    legFL: null,
    legFR: null,
    legBL: null,
    legBR: null,
    bodyBaseY: 0,
    headBaseX: 0,
  };
  let found = false;
  root.traverse((obj) => {
    switch (obj.name) {
      case 'Anim_Body':
        rig.body = obj;
        rig.bodyBaseY = obj.position.y;
        found = true;
        break;
      case 'Anim_Head':
        rig.head = obj;
        rig.headBaseX = obj.rotation.x;
        found = true;
        break;
      case 'Anim_Tail':
        rig.tail = obj;
        break;
      case 'Anim_Leg_FL':
        rig.legFL = obj;
        found = true;
        break;
      case 'Anim_Leg_FR':
        rig.legFR = obj;
        break;
      case 'Anim_Leg_BL':
        rig.legBL = obj;
        break;
      case 'Anim_Leg_BR':
        rig.legBR = obj;
        break;
    }
  });
  return found ? rig : null;
}

export function animateAnimal(
  rig: AnimalRigRefs,
  elapsed: number,
  speedNorm: number,
  hostile: boolean,
  phaseOffset: number,
  isGrazing: boolean
): void {
  const gallop = speedNorm > 0.65;
  const freq = gallop ? 11.5 : 6.2;
  const ph = elapsed * freq + phaseOffset;
  const stride = speedNorm > 0.05 ? (gallop ? 0.62 : 0.42) * Math.min(1, speedNorm * 1.15) : 0;

  if (stride > 0.01) {
    if (gallop) {
      // Bound / gallop gait: front pair vs rear pair slightly offset
      const f = Math.sin(ph) * stride;
      const b = Math.sin(ph + 1.85) * stride;
      if (rig.legFL) rig.legFL.rotation.x = f;
      if (rig.legFR) rig.legFR.rotation.x = Math.sin(ph + 0.35) * stride;
      if (rig.legBL) rig.legBL.rotation.x = b;
      if (rig.legBR) rig.legBR.rotation.x = Math.sin(ph + 2.2) * stride;
    } else {
      // Diagonal natural quadruped walk (FL+BR together, FR+BL together)
      const s = Math.sin(ph) * stride;
      if (rig.legFL) rig.legFL.rotation.x = s;
      if (rig.legBR) rig.legBR.rotation.x = s;
      if (rig.legFR) rig.legFR.rotation.x = -s;
      if (rig.legBL) rig.legBL.rotation.x = -s;
    }
  } else {
    if (rig.legFL) rig.legFL.rotation.x = 0;
    if (rig.legFR) rig.legFR.rotation.x = 0;
    if (rig.legBL) rig.legBL.rotation.x = 0;
    if (rig.legBR) rig.legBR.rotation.x = 0;
  }

  if (rig.body) {
    const bob = stride > 0 ? Math.abs(Math.sin(ph)) * (gallop ? 0.09 : 0.032) : Math.sin(elapsed * 2.1 + phaseOffset) * 0.01;
    rig.body.position.y = rig.bodyBaseY + bob;
    rig.body.rotation.x = hostile && stride > 0 ? 0.09 : gallop ? Math.cos(ph) * 0.06 : 0;
  }

  if (rig.head) {
    if (isGrazing && stride < 0.02) {
      rig.head.rotation.x = rig.headBaseX + 0.36 + Math.sin(elapsed * 2.8 + phaseOffset) * 0.08;
      rig.head.rotation.y = Math.sin(elapsed * 0.9 + phaseOffset) * 0.14;
    } else {
      rig.head.rotation.x = rig.headBaseX + (stride > 0 ? Math.sin(ph * 0.5) * 0.08 : Math.sin(elapsed * 1.4 + phaseOffset) * 0.04);
      rig.head.rotation.y = stride > 0 ? 0 : Math.sin(elapsed * 0.8 + phaseOffset * 1.3) * 0.18;
    }
  }

  if (rig.tail) {
    const wagFreq = hostile ? 7.5 : stride > 0 ? 5.2 : 2.6;
    const wagAmp = hostile ? 0.42 : 0.24;
    rig.tail.rotation.y = Math.sin(elapsed * wagFreq + phaseOffset) * wagAmp;
  }
}
