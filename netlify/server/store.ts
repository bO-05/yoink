// Netlify Blobs persistence: rooms survive deploys, restarts and scale-to-zero.
// In local/test environments without Blobs, falls back cleanly to a bounded in-memory map.
import { getStore } from "@netlify/blobs";
import type { Recap } from "../../src/shared/types.ts";
import type { RoomState } from "./game.ts";

let disabled = false;
const mem = new Map<string, string>();
const MEM_CAP = 300;

function store(name: string) {
  return getStore({ name, consistency: "strong" });
}

function memSet(k: string, v: string) {
  if (!disabled) return;
  if (mem.size >= MEM_CAP && !mem.has(k)) {
    const oldest = mem.keys().next().value;
    if (oldest) mem.delete(oldest);
  }
  mem.set(k, v);
}

async function guard<T>(fn: () => Promise<T>, fallback: () => T): Promise<T> {
  if (disabled) return fallback();
  try {
    return await fn();
  } catch (err) {
    const msg = (err as Error).message || "";
    if (/environment has not been configured|MissingBlobsEnvironment/i.test(msg)) {
      disabled = true;
      console.warn("[store] Netlify Blobs unavailable here; using bounded memory fallback.");
    } else {
      console.error("[store] blobs error:", msg);
    }
    return fallback();
  }
}

/** Called from onStart() to warm up the Blobs client before the server accepts traffic. */
export async function warmStore(): Promise<boolean> {
  return guard(
    async () => {
      await store("rooms").get("__health__", { type: "text" });
      return true;
    },
    () => false,
  );
}

export async function saveRoom(s: RoomState): Promise<void> {
  const body = JSON.stringify(s);
  await guard<void>(
    async () => {
      await store("rooms").set(s.code, body);
    },
    () => {
      memSet(`room:${s.code}`, body);
    },
  );
}

export async function loadRoom(code: string): Promise<RoomState | null> {
  const raw = await guard(
    () => store("rooms").get(code, { type: "text" }),
    () => mem.get(`room:${code}`) ?? null,
  );
  if (!raw) return null;
  try {
    return JSON.parse(raw) as RoomState;
  } catch {
    return null;
  }
}

export async function deleteRoom(code: string): Promise<void> {
  mem.delete(`room:${code}`);
  await guard(
    () => store("rooms").delete(code),
    () => undefined,
  );
}

export async function saveRecap(r: Recap, round: number): Promise<void> {
  const body = JSON.stringify({ ...r, round });
  await guard<void>(
    async () => {
      await store("recaps").set(r.code, body);
    },
    () => {
      memSet(`recap:${r.code}`, body);
    },
  );
}

export async function loadRecap(code: string): Promise<Recap | null> {
  const raw = await guard(
    () => store("recaps").get(code, { type: "text" }),
    () => mem.get(`recap:${code}`) ?? null,
  );
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Recap;
  } catch {
    return null;
  }
}
