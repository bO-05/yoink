// Netlify Blobs persistence: rooms survive deploys, restarts and scale-to-zero.
import { getStore } from "@netlify/blobs";
import type { Recap } from "../../src/shared/types.ts";
import type { RoomState } from "./game.ts";

let disabled = false;
const mem = new Map<string, string>();

function store(name: string) {
  return getStore({ name, consistency: "strong" });
}

async function guard<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  if (disabled) return fallback;
  try {
    return await fn();
  } catch (err) {
    const msg = (err as Error).message || "";
    if (/environment has not been configured|MissingBlobsEnvironment/i.test(msg)) {
      disabled = true;
      console.warn("[store] Netlify Blobs unavailable here; using memory only.");
    } else {
      console.error("[store] blobs error:", msg);
    }
    return fallback;
  }
}

export async function saveRoom(s: RoomState): Promise<void> {
  const body = JSON.stringify(s);
  mem.set(`room:${s.code}`, body);
  await guard(() => store("rooms").set(s.code, body), undefined);
}

export async function loadRoom(code: string): Promise<RoomState | null> {
  const raw = await guard(() => store("rooms").get(code, { type: "text" }), mem.get(`room:${code}`) ?? null);
  if (!raw) return mem.has(`room:${code}`) ? (JSON.parse(mem.get(`room:${code}`)!) as RoomState) : null;
  try {
    return JSON.parse(raw) as RoomState;
  } catch {
    return null;
  }
}

export async function deleteRoom(code: string): Promise<void> {
  mem.delete(`room:${code}`);
  await guard(() => store("rooms").delete(code), undefined);
}

export async function saveRecap(r: Recap, round: number): Promise<void> {
  const body = JSON.stringify({ ...r, round });
  mem.set(`recap:${r.code}`, body);
  await guard(() => store("recaps").set(r.code, body), undefined);
}

export async function loadRecap(code: string): Promise<Recap | null> {
  const raw = await guard(() => store("recaps").get(code, { type: "text" }), mem.get(`recap:${code}`) ?? null);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Recap;
  } catch {
    return null;
  }
}
