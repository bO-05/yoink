import type { Recap, ServerStats } from "../shared/types.ts";

export async function createRoom(bots = 0, solo = false): Promise<string> {
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ bots, solo }),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || "Couldn't create a party. Try again?");
  }
  return (await res.json()).code;
}

export interface RoomInfo {
  exists: boolean;
  code?: string;
  phase?: string;
  players?: number;
  host?: string | null;
  names?: string[];
}

export async function roomInfo(code: string): Promise<RoomInfo> {
  const res = await fetch(`/api/rooms/${code}`);
  if (res.status === 404) return { exists: false };
  if (!res.ok) throw new Error("network");
  return res.json();
}

export type StatsResponse = ServerStats & { ai: { enabled: boolean; calls: number; failures: number; lastMs: number } };

export async function serverStats(): Promise<StatsResponse> {
  const res = await fetch("/api/stats");
  if (!res.ok) throw new Error("stats");
  return res.json();
}

export async function fetchRecap(code: string): Promise<Recap | null> {
  const res = await fetch(`/api/recap/${code}`);
  if (!res.ok) return null;
  return res.json();
}

// ---------- local profile ----------
const FESTIVE = [
  "Jolly Judge",
  "Merry Maverick",
  "Snowy Sam",
  "Tinsel Toni",
  "Cocoa Casey",
  "Frosty Fran",
  "Jingle Jo",
  "Sleigh Sasha",
  "Holly Hayes",
  "Pine Parker",
];

export function loadProfile(): { name: string; avatar: string } {
  try {
    const raw = localStorage.getItem("yoink:profile");
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return { name: "", avatar: "" };
}
export function saveProfile(p: { name: string; avatar: string }) {
  try {
    localStorage.setItem("yoink:profile", JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
export function festiveName() {
  return FESTIVE[Math.floor(Math.random() * FESTIVE.length)];
}
