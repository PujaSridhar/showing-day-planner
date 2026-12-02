"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DayView, SlotScore } from "@/lib/scoring";
import { FriendlyError, request } from "./api";
import { BookingForm } from "./BookingForm";
import { RatingChip } from "./RatingChip";
import { SavedShowings } from "./SavedShowings";
import type { BookingDraft, CityOption, ForecastResponse } from "./types";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: ForecastResponse };

const CITY_KEY = "sdp.city";

function updatedLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-CA", { timeZone: "America/Toronto", hour: "numeric", minute: "2-digit" });
}

export function Planner({ cities, defaultCity }: { cities: CityOption[]; defaultCity: string }) {
  const [city, setCity] = useState(defaultCity);
  const [state, setState] = useState<State>({ status: "loading" });
  const [sortBest, setSortBest] = useState(true);
  const [draft, setDraft] = useState<BookingDraft | null>(null);
  const [showingsVersion, setShowingsVersion] = useState(0);
  const formRef = useRef<HTMLDivElement>(null);

  // Remember the agent's city between visits (and honour ?city= links).
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("city");
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(CITY_KEY);
    } catch {
      /* private mode */
    }
    const pick = [fromUrl, saved].find((c) => c && cities.some((x) => x.slug === c));
    if (pick) setCity(pick);
  }, [cities]);

  const load = useCallback(async (slug: string, signal?: AbortSignal) => {
    setState({ status: "loading" });
    try {
      const data = await request<ForecastResponse>(`/api/forecast?city=${encodeURIComponent(slug)}`, { signal });
      setState({ status: "ready", data });
    } catch (err) {
      if (signal?.aborted) return;
      setState({ status: "error", message: err instanceof FriendlyError ? err.message : "Something went wrong." });
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    load(city, ctrl.signal);
    return () => ctrl.abort();
  }, [city, load]);

  function chooseCity(slug: string) {
    setCity(slug);
    setDraft(null);
    try {
      localStorage.setItem(CITY_KEY, slug);
    } catch {
      /* ignore */
    }
    const url = new URL(window.location.href);
    url.searchParams.set("city", slug);
    window.history.replaceState(null, "", url);
  }

  function book(slot: SlotScore) {
    setDraft({ date: slot.date, slotStart: slot.start });
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  const cityName = cities.find((c) => c.slug === city)?.name ?? city;

  return (
    <main className="page">
      <header className="top">
        <h1>Showing Day Planner</h1>
        <label className="city-picker">
          <span>City</span>
          <select value={city} onChange={(e) => chooseCity(e.target.value)}>
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </header>

      {state.status === "loading" && <LoadingWeek />}

      {state.status === "error" && (
        <section className="card notice notice-error" role="alert">
          <h2>Weather for {cityName} isn&apos;t available right now</h2>
          <p>{state.message} Your saved showings below are safe.</p>
          <button className="btn" onClick={() => load(city)}>
            Try again
          </button>
        </section>
      )}

      {state.status === "ready" && (
        <>
          {state.data.stale ? (
            <p className="notice notice-warn" role="status">
              Live weather is unavailable, so this is the forecast from {updatedLabel(state.data.updatedAt)}. It may have
              changed since.
            </p>
          ) : (
            <p className="updated">Forecast updated {updatedLabel(state.data.updatedAt)} Toronto time</p>
          )}

          <BestTimes slots={state.data.week.bestSlots.slice(0, 3)} cityName={cityName} onBook={book} />

          <section>
            <div className="section-head">
              <h2>Next 7 days</h2>
              <div className="toggle" role="group" aria-label="Order days">
                <button aria-pressed={sortBest} onClick={() => setSortBest(true)}>
                  Best first
                </button>
                <button aria-pressed={!sortBest} onClick={() => setSortBest(false)}>
                  By date
                </button>
              </div>
            </div>
            {state.data.week.days.length === 0 ? (
              <p className="card muted">No forecast is available for the coming days yet.</p>
            ) : (
              (sortBest ? [...state.data.week.bestDays, ...state.data.week.days.filter((d) => !d.best)] : state.data.week.days).map(
                (day) => <DayCard key={day.date} day={day} sortBest={sortBest} onBook={book} />,
              )
            )}
          </section>
        </>
      )}

      <div ref={formRef}>
        <BookingForm
          city={city}
          cityName={cityName}
          draft={draft}
          onSaved={() => setShowingsVersion((v) => v + 1)}
        />
      </div>

      <SavedShowings version={showingsVersion} onChanged={() => setShowingsVersion((v) => v + 1)} />

      <footer className="foot">
        Weather data by <a href="https://open-meteo.com/">Open-Meteo</a>. Times are Toronto time.
      </footer>
    </main>
  );
}

function BestTimes({ slots, cityName, onBook }: { slots: SlotScore[]; cityName: string; onBook: (s: SlotScore) => void }) {
  if (slots.length === 0) {
    return <p className="card muted">There are no daytime showing slots left in this week&apos;s forecast.</p>;
  }
  return (
    <section className="card best">
      <h2>Best times in {cityName} this week</h2>
      <ol className="best-list">
        {slots.map((s) => (
          <li key={`${s.date}-${s.start}`}>
            <div>
              <div className="best-when">
                <RatingChip rating={s.rating} /> {dayLabel(s.date)}, {s.label}
              </div>
              <div className="reason">{s.reason}</div>
            </div>
            <button className="btn btn-small" onClick={() => onBook(s)}>
              Book
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function DayCard({ day, sortBest, onBook }: { day: DayView; sortBest: boolean; onBook: (s: SlotScore) => void }) {
  const slots = sortBest ? [...day.slots].sort((a, b) => b.score - a.score || a.start - b.start) : day.slots;
  return (
    <article className="card day">
      <header className="day-head">
        <div>
          <h3>{day.label}</h3>
          <div className="muted">
            <span aria-hidden="true">{day.icon}</span> {day.summary}
            {day.high !== null && day.low !== null && ` · ${day.high}° / ${day.low}°`}
            {day.showingRainMax !== null
              ? ` · ${day.showingRainMax}% rain 10 AM–6 PM`
              : day.precipProbMax !== null && ` · ${day.precipProbMax}% rain`}
            {day.sunset && ` · sunset ${day.sunset}`}
          </div>
        </div>
        {day.best && <RatingChip rating={day.best.rating} />}
      </header>
      {slots.length === 0 ? (
        <p className="muted small">No showing slots left today.</p>
      ) : (
        <ul className="slots">
          {slots.map((s) => (
            <li key={s.start} className={day.best && s.start === day.best.start ? "slot slot-best" : "slot"}>
              <span className="slot-time">{s.label}</span>
              <RatingChip rating={s.rating} />
              <span className="reason">{s.reason}</span>
              <button className="link" onClick={() => onBook(s)} aria-label={`Book ${day.label} ${s.label}`}>
                Book
              </button>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function dayLabel(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-CA", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
}

function LoadingWeek() {
  return (
    <div aria-busy="true" aria-live="polite">
      <p className="updated">Getting the latest forecast…</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className="card skeleton" />
      ))}
    </div>
  );
}
