// Real-time multiplayer 3D Holiday Party Table (Three.js) synced over Netlify Server WebSockets.
// Renders live wrapped 3D boxes under the tree, 3D player pedestals with rarity auras, rising fire embers
// on hot gifts, translucent 3D ice cubes on frozen gifts, flying 3D audience snowballs, and a cinematic
// 3D camera swoop + stretched glowing braided ribbon during 20Hz YOINK Showdown duels!
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { PublicDuel, PublicGift, PublicPlayer, PublicRoom, ServerMsg } from "../shared/types.ts";
import { PLAYER_COLORS } from "../shared/rules.ts";
import {
  type BurstParticle,
  createGiftRig,
  createHolidayTree,
  createIceShell,
  createSnowPoints,
  getIconTexture,
  rarityColor,
  spawnConfettiBurst,
  spawnSnowBurst,
  stepParticles,
  type GiftRig,
} from "./materials.ts";

interface Props {
  room: PublicRoom;
  duel: PublicDuel | null;
  selectedId: string | null;
  myGiftId: string | null;
  eyes: Record<string, string | null>;
  onSelectGift: (g: PublicGift) => void;
  subscribeFx: (fn: (m: ServerMsg) => void) => () => void;
  stageMode?: boolean;
}

interface FlyingBall {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  t: number;
  dur: number;
}

export default function TableStage3D({
  room,
  duel,
  selectedId,
  myGiftId,
  eyes,
  onSelectGift,
  subscribeFx,
  stageMode = false,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef({ room, duel, selectedId, myGiftId, eyes, onSelectGift, stageMode });
  propsRef.current = { room, duel, selectedId, myGiftId, eyes, onSelectGift, stageMode };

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
    renderer.toneMappingExposure = 1.18;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    camera.position.set(0, 6.45, 9.4);
    camera.lookAt(0, 0.55, 0);

    // Warm holiday lodge lighting
    scene.add(new THREE.AmbientLight(0xd9f2e6, 0.72));
    const key = new THREE.DirectionalLight(0xffd28c, 1.75);
    key.position.set(-5, 9, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -7;
    scene.add(key);

    const coolRim = new THREE.DirectionalLight(0x88d4ff, 0.75);
    coolRim.position.set(6, 5, -6);
    scene.add(coolRim);

    const treeLight = new THREE.PointLight(0xffb84d, 2.0, 9);
    treeLight.position.set(0, 2.4, 0);
    scene.add(treeLight);

    // Turn spotlight beam swinging to active player
    const turnSpot = new THREE.PointLight(0xffd166, 2.6, 5.5);
    turnSpot.position.set(0, 2.4, 0);
    scene.add(turnSpot);

    const world = new THREE.Group();
    scene.add(world);

    // Large circular velvet party table with brushed gold edge
    const tableR = 4.65;
    const felt = new THREE.Mesh(
      new THREE.CylinderGeometry(tableR, tableR + 0.16, 0.34, 60),
      new THREE.MeshStandardMaterial({ color: 0x0f2d22, roughness: 0.84, metalness: 0.08 }),
    );
    felt.position.y = -0.17;
    felt.receiveShadow = true;
    world.add(felt);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.15, 2.22, 60),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.25, side: THREE.DoubleSide }),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.008;
    world.add(innerRing);

    const outerGold = new THREE.Mesh(
      new THREE.TorusGeometry(tableR + 0.02, 0.065, 14, 72),
      new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.26, metalness: 0.82 }),
    );
    outerGold.rotation.x = Math.PI / 2;
    outerGold.position.y = 0.015;
    world.add(outerGold);

    // Center glowing Christmas Tree
    const tree = createHolidayTree();
    tree.group.scale.setScalar(0.86);
    world.add(tree.group);

    // Dynamic groups synced from room state
    const pileGroup = new THREE.Group();
    const seatsGroup = new THREE.Group();
    const duelGroup = new THREE.Group();
    duelGroup.visible = false;
    world.add(pileGroup, seatsGroup, duelGroup);

    // 3D Tug-of-War Showdown visuals (stretching ribbon + contested prize + sparks!)
    const duelRibbonMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xff5a3c,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.45,
    });
    const duelRibbon = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 4.8, 12), duelRibbonMat);
    duelRibbon.rotation.z = Math.PI / 2;
    duelRibbon.position.set(0, 1.55, 0.9);
    duelGroup.add(duelRibbon);

    const duelSpriteMat = new THREE.SpriteMaterial({ map: getIconTexture("wrapped-gift"), transparent: true });
    const duelPrize = new THREE.Sprite(duelSpriteMat);
    duelPrize.scale.set(1.35, 1.35, 1);
    duelPrize.position.set(0, 1.55, 0.95);
    duelGroup.add(duelPrize);

    const duelLeftOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0xff4d57, emissive: 0xff4d57, emissiveIntensity: 0.8 }),
    );
    duelLeftOrb.position.set(-2.4, 1.55, 0.9);
    const duelRightOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0x3ddc97, emissive: 0x3ddc97, emissiveIntensity: 0.8 }),
    );
    duelRightOrb.position.set(2.4, 1.55, 0.9);
    duelGroup.add(duelLeftOrb, duelRightOrb);

    // Persistent lookup tables so we don't rebuild every frame
    const pileRigs = new Map<string, { rig: GiftRig; basePos: THREE.Vector3; shakeAt: number }>();
    const seatNodes = new Map<
      string,
      {
        group: THREE.Group;
        pos: THREE.Vector3;
        ringMat: THREE.MeshStandardMaterial;
        prizeSprite: THREE.Sprite;
        prizeMat: THREE.SpriteMaterial;
        ice: THREE.Group;
        heatLight: THREE.PointLight;
        lastIcon?: string;
      }
    >();

    const snow = createSnowPoints(200, 16, 9);
    scene.add(snow);
    const particles: BurstParticle[] = [];
    const flyingBalls: FlyingBall[] = [];
    const ballGeo = new THREE.SphereGeometry(0.16, 10, 10);
    const ballMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x9be7ff,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });

    // Listen to live server FX & snowballs for instant 3D particle feedback!
    const unsub = subscribeFx((m) => {
      if (m.t === "snowball") {
        const start = new THREE.Vector3((Math.random() - 0.5) * 9, 4.2, 6.2);
        const end = new THREE.Vector3((m.x - 0.5) * 6.5, 0.4, (m.y - 0.5) * 5.5);
        const mesh = new THREE.Mesh(ballGeo, ballMat);
        mesh.position.copy(start);
        world.add(mesh);
        flyingBalls.push({ mesh, start, end, t: 0, dur: 0.52 });
      } else if (m.t === "shake") {
        const p = pileRigs.get(m.giftId);
        if (p) p.shakeAt = performance.now();
      } else if (m.t === "fx") {
        const seat = seatNodes.get(m.actor);
        const origin = seat ? seat.pos.clone().add(new THREE.Vector3(0, 1.1, 0)) : new THREE.Vector3(0, 1.2, 0);
        if (m.kind === "open" || m.kind === "own") {
          spawnConfettiBurst(scene, particles, origin, [0xffd166, 0xff4d57, 0x3ddc97, 0xfff8ec], 34);
        } else if (m.kind === "steal" || m.kind === "swap") {
          spawnConfettiBurst(scene, particles, origin, [0xff4d57, 0xff8e3c, 0xffd166], 30);
        } else if (m.kind === "block") {
          spawnConfettiBurst(scene, particles, origin, [0x3ddc97, 0xffd166, 0xffffff], 32);
        } else if (m.kind === "frozen") {
          spawnSnowBurst(scene, particles, origin, 28);
        }
      }
    });

    // Sync scene objects cleanly whenever room version changes
    let syncedVersion = -1;
    function syncRoom(r: PublicRoom) {
      syncedVersion = r.version;

      // 1. Wrapped gifts in inner circle around the tree
      const wrapped = r.gifts.filter((g) => !g.opened);
      const wrappedIds = new Set(wrapped.map((g) => g.id));
      for (const [id, entry] of pileRigs) {
        if (!wrappedIds.has(id)) {
          // Opened! Spawn confetti at old position and remove box
          spawnConfettiBurst(scene, particles, entry.basePos.clone().add(new THREE.Vector3(0, 0.7, 0)), undefined, 26);
          pileGroup.remove(entry.rig.group);
          pileRigs.delete(id);
        }
      }
      const nW = Math.max(1, wrapped.length);
      wrapped.forEach((g, i) => {
        const angle = (i / nW) * Math.PI * 2 + 0.3;
        const radius = nW <= 6 ? 1.55 : 1.75;
        const basePos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
        let entry = pileRigs.get(g.id);
        if (!entry) {
          const rig = createGiftRig(g.wrap, 0.64);
          rig.group.position.copy(basePos);
          rig.group.rotation.y = -angle + Math.PI / 2;
          rig.group.traverse((o) => {
            o.userData.giftId = g.id;
          });
          pileGroup.add(rig.group);
          entry = { rig, basePos, shakeAt: 0 };
          pileRigs.set(g.id, entry);
        } else {
          entry.basePos.copy(basePos);
        }
      });

      // 2. Player pedestals around the outer perimeter
      const players = r.players;
      const pIds = new Set(players.map((p) => p.id));
      for (const [id, node] of seatNodes) {
        if (!pIds.has(id)) {
          seatsGroup.remove(node.group);
          seatNodes.delete(id);
        }
      }
      const nP = Math.max(1, players.length);
      players.forEach((p: PublicPlayer, i: number) => {
        const angle = (i / nP) * Math.PI * 2 + Math.PI / 2;
        const rad = 3.55;
        const pos = new THREE.Vector3(Math.cos(angle) * rad, 0, Math.sin(angle) * rad);
        let node = seatNodes.get(p.id);
        if (!node) {
          const group = new THREE.Group();
          group.position.copy(pos);
          const col = new THREE.Color(PLAYER_COLORS[p.color % PLAYER_COLORS.length]);
          const ped = new THREE.Mesh(
            new THREE.CylinderGeometry(0.56, 0.64, 0.22, 24),
            new THREE.MeshStandardMaterial({ color: 0x162f26, roughness: 0.65, metalness: 0.2 }),
          );
          ped.position.y = 0.11;
          ped.receiveShadow = true;
          group.add(ped);

          const ringMat = new THREE.MeshStandardMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: 0.45,
            roughness: 0.3,
            metalness: 0.5,
          });
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.57, 0.04, 10, 32), ringMat);
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.22;
          group.add(ring);

          // Small player avatar disc hovering near pedestal front
          const avSprite = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: getIconTexture(p.avatar), transparent: true }),
          );
          avSprite.position.set(0, 0.36, 0.56);
          avSprite.scale.set(0.42, 0.42, 1);
          group.add(avSprite);

          const prizeMat = new THREE.SpriteMaterial({ transparent: true, opacity: 0 });
          const prizeSprite = new THREE.Sprite(prizeMat);
          prizeSprite.position.set(0, 0.92, 0);
          prizeSprite.scale.set(0.95, 0.95, 1);
          group.add(prizeSprite);

          const ice = createIceShell(1.02);
          ice.position.set(0, 0.92, 0);
          ice.visible = false;
          group.add(ice);

          const heatLight = new THREE.PointLight(0xff5a3c, 0, 2.8);
          heatLight.position.set(0, 0.95, 0);
          group.add(heatLight);

          seatsGroup.add(group);
          node = { group, pos, ringMat, prizeSprite, prizeMat, ice, heatLight };
          seatNodes.set(p.id, node);
        } else {
          node.pos.copy(pos);
          node.group.position.copy(pos);
        }

        // Update held gift, rarity aura, heat, ice shell & clickable giftId
        const g = r.gifts.find((x) => x.id === p.giftId);
        node.group.traverse((o) => {
          o.userData.giftId = g?.id;
        });
        if (g) {
          if (node.lastIcon !== g.icon) {
            node.prizeMat.map = getIconTexture(g.icon);
            node.prizeMat.needsUpdate = true;
            node.lastIcon = g.icon;
          }
          node.prizeMat.opacity = 1;
          node.ice.visible = g.frozen;
          if (g.frozen) {
            node.ringMat.color.set(0x9be7ff);
            node.ringMat.emissive.set(0x9be7ff);
            node.ringMat.emissiveIntensity = 0.85;
            node.heatLight.intensity = 0;
          } else if (g.steals >= r.settings.maxSteals - 1) {
            node.ringMat.color.set(0xff4d57);
            node.ringMat.emissive.set(0xff4d57);
            node.ringMat.emissiveIntensity = 1.25;
            node.heatLight.color.set(0xff4d57);
            node.heatLight.intensity = 1.8;
          } else if (g.steals >= 1) {
            node.ringMat.color.set(0xff9f1c);
            node.ringMat.emissive.set(0xff9f1c);
            node.ringMat.emissiveIntensity = 0.8;
            node.heatLight.color.set(0xff9f1c);
            node.heatLight.intensity = 0.9;
          } else {
            const rc = rarityColor(g.rarity);
            node.ringMat.color.set(rc);
            node.ringMat.emissive.set(rc);
            node.ringMat.emissiveIntensity = 0.55;
            node.heatLight.intensity = 0;
          }
        } else {
          node.prizeMat.opacity = 0;
          node.ice.visible = false;
          node.heatLight.intensity = 0;
        }
      });
    }

    // Resize
    const resize = () => {
      const w = el.clientWidth || 640;
      const h = el.clientHeight || 300;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // Click raycasting on 3D gifts + horizontal drag-to-orbit!
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let orbitYaw = 0;
    const dom = renderer.domElement;

    const down = (e: PointerEvent) => {
      dragging = true;
      moved = false;
      lastX = e.clientX;
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      if (Math.abs(dx) > 3) moved = true;
      lastX = e.clientX;
      orbitYaw += dx * 0.008;
    };
    const up = (e: PointerEvent) => {
      const wasDrag = moved;
      dragging = false;
      if (wasDrag) return;
      const rect = dom.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects([pileGroup, seatsGroup], true);
      const gid = hits.find((h) => h.object.userData.giftId)?.object.userData.giftId;
      if (typeof gid === "string") {
        const g = propsRef.current.room.gifts.find((x) => x.id === gid);
        if (g) propsRef.current.onSelectGift(g);
      }
    };
    dom.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    dom.addEventListener("pointerup", up);

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let prev = performance.now();
    let duelIconSlug = "";
    let emberTick = 0;

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      const t = now * 0.001;
      const cur = propsRef.current;

      if (cur.room.version !== syncedVersion) syncRoom(cur.room);

      // Camera swoops in dynamically during a live 20Hz YOINK Showdown!
      const isDuel = !!cur.duel;
      const targetCam = isDuel
        ? new THREE.Vector3(0, 2.75, 5.25)
        : cur.stageMode
          ? new THREE.Vector3(0, 5.9, 8.6)
          : new THREE.Vector3(0, 6.45, 9.4);
      camera.position.lerp(targetCam, Math.min(1, dt * 4.5));
      camera.lookAt(0, isDuel ? 1.45 : 0.55, isDuel ? 0.85 : 0);

      // Gentle tabletop orbit when not in a duel
      if (!dragging && !reduced && !isDuel) orbitYaw += dt * 0.1;
      world.rotation.y += ((isDuel ? 0 : orbitYaw) - world.rotation.y) * Math.min(1, dt * 4.5);

      // Tree twinkle
      tree.star.rotation.y = t * 1.1;
      for (const b of tree.bulbs) {
        (b.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.55 + Math.sin(t * 3 + b.userData.phase) * 0.45;
      }

      // Spotlight active turn seat
      const activeSeat = cur.room.turn ? seatNodes.get(cur.room.turn.playerId) : undefined;
      if (activeSeat) {
        turnSpot.position.lerp(activeSeat.pos.clone().add(new THREE.Vector3(0, 2.1, 0)), Math.min(1, dt * 6));
      }

      // Animate wrapped boxes (selected lift, eyeing bounce, shake rattle)
      const eyedSet = new Set(Object.values(cur.eyes).filter(Boolean));
      for (const [id, entry] of pileRigs) {
        entry.rig.group.position.x += (entry.basePos.x - entry.rig.group.position.x) * Math.min(1, dt * 6);
        entry.rig.group.position.z += (entry.basePos.z - entry.rig.group.position.z) * Math.min(1, dt * 6);
        const isSel = cur.selectedId === id;
        const isEyed = eyedSet.has(id);
        const isMine = cur.myGiftId === id;
        const shaking = now - entry.shakeAt < 550;
        const lift = isSel ? 0.3 : isEyed ? 0.14 : 0;
        entry.rig.group.position.y += (lift - entry.rig.group.position.y) * Math.min(1, dt * 10);
        entry.rig.lidGroup.position.y = 0.64 * 0.78 + (isSel ? 0.18 : 0);
        entry.rig.lidGroup.rotation.z = isSel ? -0.25 : 0;
        entry.rig.group.rotation.z = shaking ? Math.sin(t * 48) * 0.24 : 0;
        const sc = isSel ? 1.16 : isMine ? 0.88 : 1;
        entry.rig.group.scale.lerp(new THREE.Vector3(sc, sc, sc), Math.min(1, dt * 10));
      }

      // Animate player seat prizes, spinning ice shells, and rising embers on fiery gifts
      emberTick += dt;
      for (const [pid, node] of seatNodes) {
        node.prizeSprite.position.y = 0.94 + Math.sin(t * 2.4 + pid.charCodeAt(0)) * 0.06;
        if (node.ice.visible) node.ice.rotation.y = t * 0.7;
        if (node.heatLight.intensity > 1.2 && emberTick > 0.18 && !reduced) {
          spawnConfettiBurst(scene, particles, node.pos.clone().add(new THREE.Vector3(0, 0.55, 0)), [0xff4d57, 0xff8e3c, 0xffd166], 2);
        }
      }
      if (emberTick > 0.18) emberTick = 0;

      // Live 20Hz 3D Tug-of-War Showdown ribbon & vibrating prize!
      duelGroup.visible = isDuel;
      if (cur.duel) {
        const g = cur.room.gifts.find((x) => x.id === cur.duel!.giftId);
        if (g?.icon && g.icon !== duelIconSlug) {
          duelIconSlug = g.icon;
          duelSpriteMat.map = getIconTexture(g.icon);
          duelSpriteMat.needsUpdate = true;
        }
        const knotX = cur.duel.pos * 1.95;
        duelPrize.position.x += (knotX - duelPrize.position.x) * Math.min(1, dt * 20);
        duelPrize.position.y = 1.55 + Math.sin(t * 36) * 0.05;
        duelRibbon.scale.x = 1 + Math.abs(cur.duel.pos) * 0.35;
        duelRibbonMat.emissive.set(cur.duel.pos <= 0 ? 0xff4d57 : 0x3ddc97);
        if (!reduced && Math.random() < 0.35) {
          spawnConfettiBurst(
            scene,
            particles,
            new THREE.Vector3(duelPrize.position.x, 1.55, 0.95),
            [0xffd166, cur.duel.pos <= 0 ? 0xff4d57 : 0x3ddc97],
            2,
          );
        }
      }

      // Flying 3D Snowballs
      for (let i = flyingBalls.length - 1; i >= 0; i--) {
        const b = flyingBalls[i];
        b.t += dt / b.dur;
        if (b.t >= 1) {
          spawnSnowBurst(scene, particles, b.end, 22);
          world.remove(b.mesh);
          flyingBalls.splice(i, 1);
          continue;
        }
        b.mesh.position.lerpVectors(b.start, b.end, b.t);
        b.mesh.position.y += Math.sin(b.t * Math.PI) * 2.4;
      }

      // 3D Snowfall
      if (!reduced) {
        const attr = snow.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i++) {
          let y = attr.getY(i) - dt * 0.6;
          if (y < -0.5) y = 8.5;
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
      unsub();
      ro.disconnect();
      dom.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      dom.removeEventListener("pointerup", up);
      renderer.dispose();
      dom.remove();
    };
  }, [subscribeFx]);

  return (
    <div className={`table-3d-wrap card ${stageMode ? "stage-3d" : ""}`} ref={hostRef}>
      <span className="pill stage-3d-badge">
        <span className="live-dot" /> Live 3D Table
        <span className="hide-sm"> · drag to orbit · tap any 3D gift</span>
      </span>
    </div>
  );
}
