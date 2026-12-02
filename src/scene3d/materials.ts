// Shared procedural Three.js materials, 3D gift boxes, holiday tree, ice shells, and particle helpers.
// Zero external 3D model downloads: everything is procedurally built at 60fps from lightweight geometries.
import * as THREE from "three";
import type { GiftRarity, WrapStyle } from "../shared/types.ts";
import { PAPER_COLORS, RIBBON_COLORS } from "../shared/rules.ts";

const paperCache = new Map<string, THREE.CanvasTexture>();
const iconCache = new Map<string, THREE.Texture>();
const loader = new THREE.TextureLoader();

let webglCached: boolean | null = null;
/** Memoized WebGL check so we never leak throwaway browser contexts on re-render. */
export function hasWebGL(): boolean {
  if (webglCached !== null) return webglCached;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    webglCached = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglCached = false;
  }
  return webglCached;
}

let snowSpriteTex: THREE.CanvasTexture | null = null;
function getSnowSpriteTexture(): THREE.CanvasTexture {
  if (snowSpriteTex) return snowSpriteTex;
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, "rgba(255,250,240,1)");
  g.addColorStop(0.55, "rgba(255,250,240,0.75)");
  g.addColorStop(1, "rgba(255,250,240,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  snowSpriteTex = new THREE.CanvasTexture(c);
  return snowSpriteTex;
}

function shadeHex(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255,
    g = (n >> 8) & 255,
    b = n & 255;
  if (amt >= 0) {
    r = Math.round(r + (255 - r) * amt);
    g = Math.round(g + (255 - g) * amt);
    b = Math.round(b + (255 - b) * amt);
  } else {
    r = Math.round(r * (1 + amt));
    g = Math.round(g * (1 + amt));
    b = Math.round(b * (1 + amt));
  }
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Generate a crisp tiled CanvasTexture for any of the 8 wrapping paper patterns. */
export function getPaperTexture(wrap: WrapStyle): THREE.CanvasTexture {
  const key = `${wrap.pattern}:${wrap.paper}`;
  const cached = paperCache.get(key);
  if (cached) return cached;

  const S = 256;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d")!;
  const base = wrap.pattern === "kraft" ? "#c8996a" : (PAPER_COLORS[wrap.paper] ?? PAPER_COLORS[0]);
  const light = shadeHex(base, base === "#f4ede1" ? -0.14 : 0.36);
  const dark = shadeHex(base, -0.25);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);

  switch (wrap.pattern) {
    case "stripes": {
      ctx.save();
      ctx.translate(S / 2, S / 2);
      ctx.rotate(Math.PI / 5);
      ctx.fillStyle = light;
      for (let x = -S; x < S; x += 36) ctx.fillRect(x, -S, 13, S * 2);
      ctx.restore();
      break;
    }
    case "dots": {
      ctx.fillStyle = light;
      for (let y = 16; y < S; y += 44) {
        for (let x = 16; x < S; x += 44) {
          ctx.beginPath();
          ctx.arc(x, y, 7, 0, Math.PI * 2);
          ctx.arc(x + 22, y + 22, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case "plaid": {
      ctx.fillStyle = dark;
      ctx.globalAlpha = 0.5;
      for (let i = 20; i < S; i += 64) {
        ctx.fillRect(0, i, S, 18);
        ctx.fillRect(i, 0, 18, S);
      }
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = light;
      for (let i = 52; i < S; i += 64) {
        ctx.fillRect(0, i, S, 4);
        ctx.fillRect(i, 0, 4, S);
      }
      ctx.globalAlpha = 1;
      break;
    }
    case "stars": {
      const drawStar = (cx: number, cy: number, r: number, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? r : r * 0.45;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const px = cx + Math.cos(a) * rad;
          const py = cy + Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      };
      for (let y = 26; y < S; y += 64) {
        for (let x = 26; x < S; x += 64) {
          drawStar(x, y, 12, "#ffd166");
          drawStar(x + 32, y + 32, 9, light);
        }
      }
      break;
    }
    case "candy": {
      ctx.fillStyle = "#fffaf0";
      ctx.fillRect(0, 0, S, S);
      ctx.save();
      ctx.translate(S / 2, S / 2);
      ctx.rotate(-Math.PI / 4);
      const c1 = base === "#f4ede1" ? "#e63946" : base;
      const c2 = base === "#f4ede1" ? "#1f8a5b" : dark;
      for (let x = -S; x < S; x += 48) {
        ctx.fillStyle = c1;
        ctx.fillRect(x, -S, 16, S * 2);
        ctx.fillStyle = c2;
        ctx.fillRect(x + 22, -S, 5, S * 2);
      }
      ctx.restore();
      break;
    }
    case "zigzag": {
      ctx.strokeStyle = light;
      ctx.lineWidth = 7;
      for (let y = 18; y < S; y += 36) {
        ctx.beginPath();
        for (let x = 0; x <= S; x += 24) {
          const py = (x / 24) % 2 === 0 ? y + 10 : y - 10;
          if (x === 0) ctx.moveTo(x, py);
          else ctx.lineTo(x, py);
        }
        ctx.stroke();
      }
      break;
    }
    case "snow": {
      ctx.strokeStyle = light;
      ctx.fillStyle = light;
      ctx.lineWidth = 3;
      for (let y = 24; y < S; y += 64) {
        for (let x = 24; x < S; x += 64) {
          for (let k = 0; k < 3; k++) {
            const a = (k * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(x - Math.cos(a) * 11, y - Math.sin(a) * 11);
            ctx.lineTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(x + 32, y + 30, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case "kraft":
    default: {
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(110,70,35,0.22)" : "rgba(255,235,205,0.2)";
        ctx.fillRect((i * 53) % S, (i * 97) % S, 2, 2);
      }
      break;
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  paperCache.set(key, tex);
  return tex;
}

export function getIconTexture(slug?: string): THREE.Texture {
  const key = slug || "wrapped-gift";
  const cached = iconCache.get(key);
  if (cached) return cached;
  const tex = loader.load(`/icons/${key}.webp`);
  tex.colorSpace = THREE.SRGBColorSpace;
  iconCache.set(key, tex);
  return tex;
}

export interface GiftRig {
  group: THREE.Group;
  lidGroup: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  ribbonMat: THREE.MeshStandardMaterial;
  updateWrap: (wrap: WrapStyle) => void;
}

/** Build a tactile 3D wrapped gift box with removable lid, crossed satin ribbons, and sculpted bow. */
export function createGiftRig(wrap: WrapStyle, size = 1): GiftRig {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    map: getPaperTexture(wrap),
    roughness: 0.45,
    metalness: 0.06,
  });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(RIBBON_COLORS[wrap.ribbon] ?? RIBBON_COLORS[0]),
    roughness: 0.24,
    metalness: 0.35,
  });

  // Main box body
  const body = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.78, size), bodyMat);
  body.position.y = size * 0.39;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Dark inner cavity visible when lid lifts
  const cavity = new THREE.Mesh(
    new THREE.PlaneGeometry(size * 0.9, size * 0.9),
    new THREE.MeshBasicMaterial({ color: 0x0b1510 }),
  );
  cavity.rotation.x = -Math.PI / 2;
  cavity.position.y = size * 0.782;
  group.add(cavity);

  // Crossed body ribbons
  const ribW = size * 0.16;
  const rib1 = new THREE.Mesh(new THREE.BoxGeometry(ribW, size * 0.79, size * 1.02), ribbonMat);
  rib1.position.y = size * 0.39;
  group.add(rib1);
  const rib2 = new THREE.Mesh(new THREE.BoxGeometry(size * 1.02, size * 0.79, ribW), ribbonMat);
  rib2.position.y = size * 0.39;
  group.add(rib2);

  // Separate lid group so it can hinge/pop off into the air!
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, size * 0.78, 0);

  const lidH = size * 0.23;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(size * 1.09, lidH, size * 1.09), bodyMat);
  lid.position.y = lidH * 0.5;
  lid.castShadow = true;
  lidGroup.add(lid);

  const lRib1 = new THREE.Mesh(new THREE.BoxGeometry(ribW * 1.05, lidH * 1.04, size * 1.11), ribbonMat);
  lRib1.position.y = lidH * 0.5;
  lidGroup.add(lRib1);
  const lRib2 = new THREE.Mesh(new THREE.BoxGeometry(size * 1.11, lidH * 1.04, ribW * 1.05), ribbonMat);
  lRib2.position.y = lidH * 0.5;
  lidGroup.add(lRib2);

  // Sculpted 3D ribbon bow on top of lid
  const loopGeo = new THREE.TorusGeometry(size * 0.18, size * 0.048, 10, 22);
  for (let i = 0; i < 4; i++) {
    const loop = new THREE.Mesh(loopGeo, ribbonMat);
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    loop.position.set(Math.cos(angle) * size * 0.13, lidH + size * 0.12, Math.sin(angle) * size * 0.13);
    loop.rotation.y = -angle;
    loop.rotation.z = Math.PI / 5;
    lidGroup.add(loop);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(size * 0.095, 12, 10), ribbonMat);
  knot.position.y = lidH + size * 0.06;
  lidGroup.add(knot);

  group.add(lidGroup);

  return {
    group,
    lidGroup,
    bodyMat,
    ribbonMat,
    updateWrap(next: WrapStyle) {
      bodyMat.map = getPaperTexture(next);
      bodyMat.needsUpdate = true;
      ribbonMat.color.set(RIBBON_COLORS[next.ribbon] ?? RIBBON_COLORS[0]);
    },
  };
}

/** Build a glowing layered 3D Christmas Tree with twinkling fairy bulbs & spinning golden star. */
export function createHolidayTree(): { group: THREE.Group; star: THREE.Mesh; bulbs: THREE.Mesh[] } {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.26, 0.7, 10),
    new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }),
  );
  trunk.position.y = 0.35;
  group.add(trunk);

  const pineMat = new THREE.MeshStandardMaterial({ color: 0x13593a, roughness: 0.78, metalness: 0.05 });
  const tiers = [
    { r: 1.35, h: 1.35, y: 1.15 },
    { r: 1.05, h: 1.2, y: 1.9 },
    { r: 0.74, h: 1.0, y: 2.55 },
    { r: 0.44, h: 0.78, y: 3.12 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 14), pineMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    cone.receiveShadow = true;
    group.add(cone);
  }

  // Spinning golden star topper
  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffaa00,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.65,
    }),
  );
  star.position.y = 3.68;
  group.add(star);

  // Twinkling multicolored fairy bulbs spiraling around the tree
  const bulbColors = [0xffd166, 0xff4d57, 0x3ddc97, 0x9be7ff, 0xff9f1c];
  const bulbGeo = new THREE.SphereGeometry(0.068, 8, 8);
  const bulbs: THREE.Mesh[] = [];
  for (let i = 0; i < 28; i++) {
    const frac = i / 28;
    const y = 0.72 + frac * 2.55;
    const radius = (1 - frac * 0.78) * 1.18;
    const angle = i * 1.35;
    const color = bulbColors[i % bulbColors.length];
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const b = new THREE.Mesh(bulbGeo, mat);
    b.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    b.userData.phase = i * 0.7;
    group.add(b);
    bulbs.push(b);
  }

  return { group, star, bulbs };
}

/** Build a translucent crystalline 3D ice cube shell for Frozen gifts. */
export function createIceShell(size = 0.95): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(size, size, size),
    new THREE.MeshPhysicalMaterial({
      color: 0x9be7ff,
      emissive: 0x1b6b8c,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0.1,
      depthWrite: false,
    }),
  );
  g.add(box);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(size * 1.01, size * 1.01, size * 1.01)),
    new THREE.LineBasicMaterial({ color: 0xcff4ff, transparent: true, opacity: 0.85 }),
  );
  g.add(edges);
  return g;
}

export function rarityColor(r?: GiftRarity): number {
  switch (r) {
    case "LEGENDARY":
      return 0xffd166;
    case "CURSED":
      return 0xc39bff;
    case "CHAOTIC":
      return 0xff6e48;
    case "RARE":
      return 0x4cc9f0;
    default:
      return 0x3ddc97;
  }
}

/** Build a gentle 3D falling snowfield. */
export function createSnowPoints(count = 220, spread = 14, height = 8): THREE.Points {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spread;
    pos[i * 3 + 1] = Math.random() * height;
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xfff8ec,
    map: getSnowSpriteTexture(),
    size: 0.14,
    transparent: true,
    opacity: 0.85,
    alphaTest: 0.02,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}

export interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  life: number;
  maxLife: number;
}

const burstGeo = new THREE.BoxGeometry(0.11, 0.11, 0.04);
const snowPuffGeo = new THREE.SphereGeometry(0.085, 6, 6);

export function spawnConfettiBurst(
  scene: THREE.Scene,
  pool: BurstParticle[],
  origin: THREE.Vector3,
  colors = [0xffd166, 0xff4d57, 0x3ddc97, 0xfff8ec, 0x4cc9f0],
  count = 28,
) {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: colors[i % colors.length],
      emissive: colors[i % colors.length],
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    const m = new THREE.Mesh(burstGeo, mat);
    m.position.copy(origin);
    scene.add(m);
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.4 + Math.random() * 2.4;
    pool.push({
      mesh: m,
      vx: Math.cos(angle) * speed,
      vy: 2.8 + Math.random() * 2.8,
      vz: Math.sin(angle) * speed,
      vrx: (Math.random() - 0.5) * 12,
      vry: (Math.random() - 0.5) * 12,
      life: 0,
      maxLife: 1.2 + Math.random() * 0.5,
    });
  }
}

export function spawnSnowBurst(scene: THREE.Scene, pool: BurstParticle[], origin: THREE.Vector3, count = 20) {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe6f8ff,
      emissive: 0x9be7ff,
      emissiveIntensity: 0.45,
      roughness: 0.5,
    });
    const m = new THREE.Mesh(snowPuffGeo, mat);
    m.position.copy(origin);
    scene.add(m);
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.0 + Math.random() * 2.2;
    pool.push({
      mesh: m,
      vx: Math.cos(angle) * speed,
      vy: 1.2 + Math.random() * 2.2,
      vz: Math.sin(angle) * speed,
      vrx: 0,
      vry: 0,
      life: 0,
      maxLife: 0.75 + Math.random() * 0.35,
    });
  }
}

export function stepParticles(scene: THREE.Scene, pool: BurstParticle[], dt: number) {
  for (let i = pool.length - 1; i >= 0; i--) {
    const p = pool[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
      pool.splice(i, 1);
      continue;
    }
    p.vy -= 7.2 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += p.vrx * dt;
    p.mesh.rotation.y += p.vry * dt;
    const s = Math.max(0.01, 1 - p.life / p.maxLife);
    p.mesh.scale.setScalar(s);
  }
}
