import { lazy, Suspense, useEffect, useState } from "react";
import { Landing } from "./screens/Landing.tsx";
import { Toasts } from "./ui/kit.tsx";
import { normalizeCode } from "./shared/rules.ts";

const Room = lazy(() => import("./screens/Room.tsx"));
const RecapPage = lazy(() => import("./screens/RecapPage.tsx"));
const How = lazy(() => import("./screens/How.tsx"));

export function navigate(to: string) {
  history.pushState(null, "", to);
  dispatchEvent(new PopStateEvent("popstate"));
  scrollTo({ top: 0 });
}

function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const f = () => setPath(location.pathname);
    addEventListener("popstate", f);
    return () => removeEventListener("popstate", f);
  }, []);
  return path;
}

function Loading() {
  return (
    <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
      <img src="/icons/wrapped-gift.webp" width={72} height={72} alt="Loading" style={{ animation: "bob 1.2s ease-in-out infinite" }} />
    </div>
  );
}

export function App() {
  const path = usePath();
  let view;
  const room = path.match(/^\/p\/([A-Za-z]{4})\/?$/);
  const stage = path.match(/^\/stage\/([A-Za-z]{4})\/?$/);
  const recap = path.match(/^\/recap\/([A-Za-z]{4})\/?$/);
  if (room) view = <Room key={room[1]} code={normalizeCode(room[1])} />;
  else if (stage) view = <Room key={`stage-${stage[1]}`} code={normalizeCode(stage[1])} forceStage />;
  else if (recap) view = <RecapPage code={normalizeCode(recap[1])} />;
  else if (path.startsWith("/how")) view = <How />;
  else view = <Landing />;
  return (
    <>
      <Suspense fallback={<Loading />}>{view}</Suspense>
      <Toasts />
    </>
  );
}
