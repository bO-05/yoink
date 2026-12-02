// Interactive 360° drag-to-spin 3D Gift Box preview for the Wrapping screen.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { WrapStyle } from "../shared/types.ts";
import { createGiftRig, getIconTexture } from "./materials.ts";

export default function GiftPreview3D({
  wrap,
  icon,
  wrapping,
}: {
  wrap: WrapStyle;
  icon: string;
  wrapping: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<ReturnType<typeof createGiftRig> | null>(null);
  const spriteRef = useRef<THREE.Sprite | null>(null);
  const wrappingRef = useRef(wrapping);
  wrappingRef.current = wrapping;

  useEffect(() => {
    rigRef.current?.updateWrap(wrap);
  }, [wrap]);

  useEffect(() => {
    if (spriteRef.current) {
      const m = spriteRef.current.material as THREE.SpriteMaterial;
      m.map = getIconTexture(icon);
      m.needsUpdate = true;
    }
  }, [icon]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
    camera.position.set(0, 2.05, 4.45);
    camera.lookAt(0, 0.85, 0);

    scene.add(new THREE.AmbientLight(0xd9f2e6, 0.85));
    const key = new THREE.DirectionalLight(0xffd79b, 1.8);
    key.position.set(-2.5, 4, 3);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9be7ff, 0.8);
    rim.position.set(3, 2.5, -2.5);
    scene.add(rim);

    // Pedestal disc
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.0, 0.1, 32),
      new THREE.MeshStandardMaterial({ color: 0x102c22, roughness: 0.75, metalness: 0.15 }),
    );
    disc.position.y = -0.05;
    scene.add(disc);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.025, 10, 48),
      new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.25, metalness: 0.8 }),
    );
    ring.rotation.x = Math.PI / 2;
    scene.add(ring);

    const root = new THREE.Group();
    scene.add(root);

    const rig = createGiftRig(wrap, 1.05);
    rigRef.current = rig;
    root.add(rig.group);

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: getIconTexture(icon), transparent: true }));
    sprite.position.set(0, 1.25, 0);
    sprite.scale.set(0.88, 0.88, 1);
    spriteRef.current = sprite;
    root.add(sprite);

    const resize = () => {
      const w = el.clientWidth || 220;
      const h = el.clientHeight || 220;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // Drag to spin 360°!
    let dragging = false;
    let lastX = 0;
    let spinVel = 0;
    const dom = renderer.domElement;
    dom.style.cursor = "grab";
    const down = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      dom.style.cursor = "grabbing";
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      root.rotation.y += dx * 0.014;
      spinVel = dx * 0.014;
    };
    const up = () => {
      dragging = false;
      dom.style.cursor = "grab";
    };
    dom.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);

    let lidOpen = 0.72;
    let raf = 0;
    let prev = performance.now();
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      const t = now * 0.001;

      if (!dragging) {
        root.rotation.y += dt * 0.45 + spinVel;
        spinVel *= 0.92;
      }

      const targetLid = wrappingRef.current ? 0 : 0.74;
      lidOpen += (targetLid - lidOpen) * Math.min(1, dt * 8);
      rig.lidGroup.position.y = 1.05 * 0.78 + lidOpen * 0.48;
      rig.lidGroup.rotation.z = -lidOpen * 0.62;
      rig.lidGroup.rotation.x = -lidOpen * 0.18;

      const spTargetScale = wrappingRef.current ? 0.01 : 0.86;
      const sc = sprite.scale.x + (spTargetScale - sprite.scale.x) * Math.min(1, dt * 10);
      sprite.scale.set(sc, sc, 1);
      sprite.position.y = wrappingRef.current ? 0.55 : 1.18 + Math.sin(t * 2.6) * 0.06;

      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      renderer.dispose();
      dom.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={hostRef} className="preview-3d-canvas" aria-label="Interactive 3D gift preview (drag to spin)" />;
}
