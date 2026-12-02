import { useEffect, useState } from "react";
import { fetchRecap } from "../net/api.ts";
import { RecapView } from "./Reveal.tsx";
import { Icon, Logo, Snow } from "../ui/kit.tsx";
import { navigate } from "../App.tsx";
import type { Recap } from "../shared/types.ts";

export default function RecapPage({ code }: { code: string }) {
  const [recap, setRecap] = useState<Recap | null | undefined>(undefined);
  useEffect(() => {
    document.title = `YOINK! · Party ${code} recap`;
    fetchRecap(code).then(setRecap);
  }, [code]);
  return (
    <>
      <Snow density={0.5} />
      <main className="page room-page">
        <header className="topbar">
          <Logo small />
          <button className="btn btn-primary btn-sm" onClick={() => navigate("/")}>
            Host your own party
          </button>
        </header>
        {recap === undefined && <p className="muted center">Loading the recap…</p>}
        {recap === null && (
          <div className="center-card card">
            <Icon slug="ghost" size={80} />
            <h1 className="display" style={{ fontSize: 40 }}>
              No recap here (yet)
            </h1>
            <p className="muted">Party {code} hasn't finished, or it was a long time ago.</p>
          </div>
        )}
        {recap && <RecapView recap={recap} />}
        {recap && (
          <div className="reveal-actions">
            <button className="btn btn-primary btn-lg" onClick={() => navigate("/")}>
              Throw your own gift swap
            </button>
          </div>
        )}
      </main>
    </>
  );
}
