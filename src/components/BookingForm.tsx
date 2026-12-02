"use client";

import { useEffect, useState } from "react";
import { slotLabel, SLOT_STARTS } from "@/lib/slots";
import { addDays, torontoNow } from "@/lib/time";
import { FriendlyError, request } from "./api";
import type { BookingDraft } from "./types";

const AGENT_KEY = "sdp.agent";

export function BookingForm({
  city,
  cityName,
  draft,
  onSaved,
}: {
  city: string;
  cityName: string;
  draft: BookingDraft | null;
  onSaved: () => void;
}) {
  // "Today" must be worked out in the browser at run time (in Toronto time), not when the page was built.
  const [today, setToday] = useState("");
  const [address, setAddress] = useState("");
  const [agentName, setAgentName] = useState("");
  const [date, setDate] = useState("");
  const [slotStart, setSlotStart] = useState<number>(14);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const t = torontoNow().date;
    setToday(t);
    setDate((d) => d || t);
    try {
      setAgentName(localStorage.getItem(AGENT_KEY) ?? "");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (draft) {
      setDate(draft.date);
      setSlotStart(draft.slotStart);
      setMessage(null);
    }
  }, [draft]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setFieldErrors({});
    try {
      await request("/api/showings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address, agentName, city, date, slotStart }),
      });
      try {
        localStorage.setItem(AGENT_KEY, agentName.trim());
      } catch {
        /* ignore */
      }
      setMessage({ kind: "ok", text: `Saved: ${address.trim()}, ${slotLabel(slotStart)}.` });
      setAddress("");
      onSaved();
    } catch (err) {
      if (err instanceof FriendlyError) {
        setFieldErrors(err.fields);
        setMessage({ kind: "error", text: err.message });
      } else {
        setMessage({ kind: "error", text: "Something went wrong. Please try again." });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card">
      <h2>Save a showing in {cityName}</h2>
      <form onSubmit={submit} className="form" noValidate>
        <Field label="Property address" error={fieldErrors.address}>
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="12 Maple Ave" autoComplete="street-address" required />
        </Field>
        <div className="row">
          <Field label="Date" error={fieldErrors.date}>
            <input type="date" value={date} min={today || undefined} max={today ? addDays(today, 60) : undefined} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Time" error={fieldErrors.slotStart}>
            <select value={slotStart} onChange={(e) => setSlotStart(Number(e.target.value))}>
              {SLOT_STARTS.map((s) => (
                <option key={s} value={s}>
                  {slotLabel(s)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Agent name" error={fieldErrors.agentName}>
          <input value={agentName} onChange={(e) => setAgentName(e.target.value)} placeholder="Your name" autoComplete="name" required />
        </Field>
        {fieldErrors.city && <p className="field-error">{fieldErrors.city}</p>}
        <button className="btn btn-wide" disabled={saving}>
          {saving ? "Saving…" : "Save showing"}
        </button>
        {message && (
          <p className={message.kind === "ok" ? "form-ok" : "field-error"} role={message.kind === "ok" ? "status" : "alert"}>
            {message.text}
          </p>
        )}
      </form>
    </section>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}
