"use client";

import { useCallback, useEffect, useState } from "react";
import { FriendlyError, request } from "./api";
import { RatingChip } from "./RatingChip";
import type { ShowingsResponse } from "./types";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: ShowingsResponse };

export function SavedShowings({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    setState((s) => (s.status === "ready" ? s : { status: "loading" }));
    try {
      setState({ status: "ready", data: await request<ShowingsResponse>("/api/showings") });
    } catch (err) {
      setState({ status: "error", message: err instanceof FriendlyError ? err.message : "Something went wrong." });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, version]);

  async function cancel(id: number, address: string) {
    if (!window.confirm(`Cancel the showing at ${address}?`)) return;
    try {
      await request(`/api/showings/${id}`, { method: "DELETE" });
      onChanged();
    } catch (err) {
      window.alert(err instanceof FriendlyError ? err.message : "Couldn't cancel that showing. Please try again.");
    }
  }

  return (
    <section>
      <div className="section-head">
        <h2>Upcoming showings</h2>
        <button className="link" onClick={load}>
          Refresh
        </button>
      </div>

      {state.status === "loading" && <div className="card skeleton short" aria-busy="true" />}
      {state.status === "error" && (
        <div className="card notice notice-error" role="alert">
          <p>{state.message}</p>
          <button className="btn" onClick={load}>
            Try again
          </button>
        </div>
      )}
      {state.status === "ready" && state.data.showings.length === 0 && (
        <p className="card muted">No showings saved yet. Pick a good slot above and tap Book.</p>
      )}
      {state.status === "ready" && state.data.forecastUnavailable.length > 0 && (
        <p className="notice notice-warn">
          Couldn&apos;t check the latest weather for {state.data.forecastUnavailable.join(", ")}. Showings there may be out of date.
        </p>
      )}
      {state.status === "ready" &&
        state.data.showings.map((s) => (
          <article key={s.id} className={`card showing alert-${s.alert.kind}`}>
            {s.alert.kind === "turned_bad" && <p className="flag">⚠ Weather has turned bad since this was booked</p>}
            <header className="day-head">
              <div>
                <h3>{s.address}</h3>
                <div className="muted">
                  {s.dateLabel}, {s.slotLabel} · {s.cityName} · {s.agentName}
                </div>
              </div>
              {s.current && <RatingChip rating={s.current.rating} />}
            </header>
            <p className="reason">{s.alert.message}</p>
            <button className="link danger" onClick={() => cancel(s.id, s.address)}>
              Cancel showing
            </button>
          </article>
        ))}
    </section>
  );
}
