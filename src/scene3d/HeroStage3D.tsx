// Real-time interactive 3D Winter Lodge Hero for the Landing Page (Three.js).
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { AnimatePresence, motion } from "motion/react";
import { Icon } from "../ui/kit.tsx";
import { sfx, unlockAudio } from "../fx/sound.ts";
import type { WrapStyle } from "../shared/types.ts";
import {
  type BurstParticle,
  createGiftRig,
  createHolidayTree,
  createSnowPoints,
  getIconTexture,
  spawnConfettiBurst,
  stepParticles,
} from "./materials.ts";

const HERO_BOXES: {
  wrap: WrapStyle;
  pos: [number, number, number];
  rotY: number;
  size: number;
  peek: { icon: string; title: string; rarity: string };
}[] = [
  {
    wrap: { pattern: "stripes", paper: 0, ribbon: 0 },
    pos: [-1.55, 0, 1.15],
    rotY: 0.35,
    size: 0.92,
    peek: { icon: "keyboard", title: "Gold-Plated Mech Keyboard", rarity: "LEGENDARY" },
  },
  {
    wrap: { pattern: "dots", paper: 1, ribbon: 1 },
    pos: [1.5, 0, 1.05],
    rotY: -0.42,
    size: 0.88,
    peek: { icon: "hot-beverage", title: "Tiny Espresso Machine", rarity: "RARE" },
  },
  {
    wrap: { pattern: "stars", paper: 2, ribbon: 0 },
    pos: [-0.05, 0, 1.72],
    rotY: 0.14,
    size: 0.98,
    peek: { icon: "crown", title: "Inflatable Crown of Chaos", rarity: "LEGENDARY" },
  },
  {
    wrap: { pattern: "candy", paper: 7, ribbon: 3 },
    pos: [2.05, 0, -0.35],
    rotY: -0.9,
    size: 0.76,
    peek: { icon: "socks", title: "Socks With Your Boss's Face", rarity: "CHAOTIC" },
  },
  {
    wrap: { pattern: "plaid", paper: 4, ribbon: 0 },
    pos: [-2.05, 0, -0.3],
    rotY: 0.75,
    size: 0.8,
    peek: { icon: "teddy-bear", title: "Heated Weighted Sloth", rarity: "COZY" },
  },
  {
    wrap: { pattern: "kraft", paper: 0, ribbon: 2 },
    pos: [0.95, 0, -1.25],
    rotY: 0.5,
    size: 0.74,
    peek: { icon: "potato", title: "Emotional Support Potato", rarity: "CURSED" },
  },
];

export default function HeroStage3D() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [popped, setPopped] = useState<number | null>(null);
  const poppedRef = useRef<number | null>(null);
  poppedRef.current = popped;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
    camera.position.set(0, 4.45, 7.95);
    camera.lookAt(0, 1.35, 0.1);

    // Warm fireplace key light + emerald rim + festive tree point glow
    scene.add(new THREE.AmbientLight(0xd9f2e6, 0.72));
    const hearth = new THREE.DirectionalLight(0xffcf87, 1.75);
    hearth.position.set(-4, 7, 5);
    hearth.castShadow = true;
    hearth.shadow.mapSize.set(1024, 1024);
    hearth.shadow.camera.near = 1;
    hearth.shadow.camera.far = 20;
    hearth.shadow.camera.left = -4.5;
    hearth.shadow.camera.right = 4.5;
    hearth.shadow.camera.top = 4.5;
    hearth.shadow.camera.bottom = -4.5;
    scene.add(hearth);

    const rim = new THREE.DirectionalLight(0x88d8ff, 0.7);
    rim.position.set(5, 4, -4);
    scene.add(rim);

    const treeGlow = new THREE.PointLight(0xffb84d, 2.2, 8);
    treeGlow.position.set(0, 2.4, 0.3);
    scene.add(treeGlow);

    // Root stage group for gentle sway/rotation
    const stage = new THREE.Group();
    scene.add(stage);

    // Circular velvet holiday tabletop with brushed gold rim
    const tableTop = new THREE.Mesh(
      new THREE.CylinderGeometry(3.25, 3.35, 0.28, 48),
      new THREE.MeshStandardMaterial({ color: 0x0f2d22, roughness: 0.82, metalness: 0.08 }),
    );
    tableTop.position.y = -0.14;
    tableTop.receiveShadow = true;
    stage.add(tableTop);

    const goldRim = new THREE.Mesh(
      new THREE.TorusGeometry(3.27, 0.055, 14, 64),
      new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.28, metalness: 0.8 }),
    );
    goldRim.rotation.x = Math.PI / 2;
    goldRim.position.y = 0.01;
    stage.add(goldRim);

    // Tree in center-back
    const tree = createHolidayTree();
    tree.group.position.set(-0.15, 0, -0.55);
    tree.group.scale.setScalar(0.95);
    stage.add(tree.group);

    // 6 interactive 3D gift boxes + hidden holographic prize sprites inside each
    const rigs = HERO_BOXES.map((cfg, idx) => {
      const rig = createGiftRig(cfg.wrap, cfg.size);
      rig.group.position.set(...cfg.pos);
      rig.group.rotation.y = cfg.rotY;
      rig.group.userData.idx = idx;
      rig.group.traverse((o) => {
        o.userData.idx = idx;
      });
      stage.add(rig.group);

      const spriteMat = new THREE.SpriteMaterial({
        map: getIconTexture(cfg.peek.icon),
        transparent: true,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(cfg.pos[0], cfg.size * 0.85, cfg.pos[2]);
      sprite.scale.set(0.01, 0.01, 1);
      stage.add(sprite);

      return { cfg, rig, sprite, spriteMat, lidOpen: 0, hover: false, popAt: 0 };
    });

    const snow = createSnowPoints(180, 12, 7);
    scene.add(snow);
    const particles: BurstParticle[] = [];

    // Resize observer
    const resize = () => {
      const w = el.clientWidth || 500;
      const h = el.clientHeight || 440;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // Pointer raycasting + parallax
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2(9, 9);
    let targetYaw = 0;
    let targetPitch = 0;
    let hoveredIdx = -1;

    const updatePointer = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      targetYaw = ndc.x * 0.24;
      targetPitch = ndc.y * 0.08;
    };
    const onMove = (e: PointerEvent) => {
      updatePointer(e);
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(
        rigs.map((x) => x.rig.group),
        true,
      );
      hoveredIdx = hits.length ? (hits[0].object.userData.idx ?? -1) : -1;
      renderer.domElement.style.cursor = hoveredIdx >= 0 ? "pointer" : "grab";
    };
    const onLeave = () => {
      hoveredIdx = -1;
      targetYaw = 0;
      targetPitch = 0;
    };
    const onClick = (e: PointerEvent) => {
      updatePointer(e);
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(
        rigs.map((x) => x.rig.group),
        true,
      );
      const idx = hits.length ? hits[0].object.userData.idx : undefined;
      if (typeof idx === "number") {
        unlockAudio();
        sfx.rip();
        setTimeout(() => sfx.reveal(), 110);
        const item = rigs[idx];
        item.popAt = performance.now();
        const origin = new THREE.Vector3(...item.cfg.pos).add(new THREE.Vector3(0, item.cfg.size * 0.9, 0));
        spawnConfettiBurst(scene, particles, origin, [0xffd166, 0xff4d57, 0x3ddc97, 0xfff8ec], 32);
        setPopped(idx);
        setTimeout(() => setPopped((cur) => (cur === idx ? null : cur)), 2700);
      }
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerleave", onLeave);
    dom.addEventListener("pointerdown", onClick);

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let prev = performance.now();
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      const t = now * 0.001;

      // Gentle ambient rotation + pointer parallax
      const autoYaw = reduced ? 0 : Math.sin(t * 0.25) * 0.12;
      stage.rotation.y += (autoYaw + targetYaw - stage.rotation.y) * Math.min(1, dt * 4);
      camera.position.y += (4.45 + targetPitch * 1.2 - camera.position.y) * Math.min(1, dt * 4);
      camera.lookAt(0, 1.35, 0.1);

      // Twinkling tree bulbs + spinning gold star
      tree.star.rotation.y = t * 1.2;
      for (const b of tree.bulbs) {
        const m = b.material as THREE.MeshStandardMaterial;
        m.emissiveIntensity = 0.55 + Math.sin(t * 3.2 + b.userData.phase) * 0.45;
      }

      // Animate each gift box lid, bounce & popped prize hologram
      rigs.forEach((item, i) => {
        const isPopped = poppedRef.current === i;
        const isHover = hoveredIdx === i;
        const targetLid = isPopped ? 1 : isHover ? 0.28 : 0;
        item.lidOpen += (targetLid - item.lidOpen) * Math.min(1, dt * 9);
        const s = item.cfg.size;
        item.rig.lidGroup.position.y = s * 0.78 + item.lidOpen * 0.65;
        item.rig.lidGroup.rotation.z = -item.lidOpen * 0.55;
        item.rig.lidGroup.rotation.x = -item.lidOpen * 0.25;
        const hoverScale = isHover && !isPopped ? 1.07 : 1;
        item.rig.group.scale.lerp(new THREE.Vector3(hoverScale, hoverScale, hoverScale), Math.min(1, dt * 10));
        if (!reduced && !isPopped) {
          item.rig.group.position.y = Math.sin(t * 1.8 + i * 1.1) * 0.035;
        }

        // Prize hologram rising out of popped box
        const targetOp = isPopped ? 1 : 0;
        item.spriteMat.opacity += (targetOp - item.spriteMat.opacity) * Math.min(1, dt * 8);
        const spScale = isPopped ? 1.15 : 0.01;
        item.sprite.scale.x += (spScale - item.sprite.scale.x) * Math.min(1, dt * 8);
        item.sprite.scale.y = item.sprite.scale.x;
        item.sprite.position.y = s * 0.85 + item.lidOpen * 0.95 + Math.sin(t * 4) * 0.05;
      });

      // Snowfall
      if (!reduced) {
        const attr = snow.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i++) {
          let y = attr.getY(i) - dt * 0.55;
          if (y < -0.5) y = 6.5;
          attr.setY(i, y);
        }
        attr.needsUpdate = true;
      }

      stepParticles(scene, particles, dt);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerleave", onLeave);
      dom.removeEventListener("pointerdown", onClick);
      renderer.dispose();
      dom.remove();
    };
  }, []);

  return (
    <div className="hero-3d-shell" ref={hostRef}>
      <AnimatePresence>
        {popped !== null && (
          <motion.div
            key={popped}
            className="hero-peek card"
            initial={{ opacity: 0, scale: 0.65, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: -10 }}
            transition={{ type: "spring", stiffness: 360, damping: 22 }}
          >
            <span className={`rarity-pill r-${HERO_BOXES[popped].peek.rarity.toLowerCase()}`}>
              {HERO_BOXES[popped].peek.rarity}
            </span>
            <Icon slug={HERO_BOXES[popped].peek.icon} size={52} />
            <strong>{HERO_BOXES[popped].peek.title}</strong>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="sticker" aria-hidden>
        YOINK!
      </div>
      <span className="hero-hint dim small" aria-hidden>
        3D WebGL tabletop · tap any gift to pop it open ✨
      </span>
    </div>
  );
}
