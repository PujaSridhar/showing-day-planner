# Showing Day Planner

A one-page app for GTA real estate agents: pick a city and it ranks the next 7 days, and each 2-hour showing slot, by how good the weather will be for a showing, in plain English ("Dry and 12°C, light wind"). Agents can save showings, and the list warns them when a saved showing's forecast has turned bad since they booked it.

**Live:** https://showing-day-planner-xi.vercel.app · **Stack:** Next.js 16 (App Router), TypeScript, Postgres on Supabase, Open-Meteo, Vitest

## Run it locally

```bash
npm install
cp .env.example .env.local     # set DATABASE_URL (Supabase → Connect → Transaction pooler, port 6543)
npm run db:migrate             # applies supabase/migrations/*.sql
npm run dev                    # http://localhost:3000
```

No API key is needed for Open-Meteo, and there is no login.

**Tests:** `npm test`. The recommendation logic, time handling, Open-Meteo parsing and the caching rules are unit tests that always run. Integration tests call every API route against a real Postgres with Open-Meteo faked, so they can check things like "only one call per hour" and "a showing that turned rainy gets flagged". Point them at a throwaway database: `TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/planner_test npm test`. GitHub Actions runs everything, plus a type-check and a production build, on every push.

**Deploy:** create a Supabase project and run the migration in its SQL editor, then import this repo on Vercel. Connect the two with Supabase's Vercel integration (it sets `POSTGRES_URL`, which the app picks up) or set `DATABASE_URL` yourself to Supabase's transaction pooler string. That's the only secret the app uses, and only ever on the server.

## How it works

- **Week ahead:** today plus the next 6 days, in Toronto time. Each day shows its four slots (10–12, 12–2, 2–4, 4–6) and its best one. A **Best times this week** list at the top shows the three best slots with a Book button. Days can be sorted best-first or by date.
- **Saved showings:** address, city, date, slot and agent name. The upcoming list shows each one's current forecast and a red **Forecast turned worse** flag when it has.
- **Times:** everything is Toronto wall-clock time. Open-Meteo is asked for `timezone=America/Toronto` and times are kept as plain local strings, never converted through the browser's clock, so a reviewer in another country still sees "2 PM" for a 2 PM showing. Slots that have already started today aren't offered.
- **Mobile:** single column, large tap targets, works one-handed; dark mode follows the phone.

## What makes a slot good or bad

Each slot starts at 100 and loses points for what actually hurts a showing. Within a slot, rain chance and gusts use the worst hour; temperature uses the average.

| Factor | Penalty |
| --- | --- |
| Thunderstorms or freezing rain | −55 |
| Snow ≥ 1 cm / light snow ≥ 0.2 cm / flurries possible | −45 / −25 / −12 |
| Rain ≥ 70% or ≥ 2 mm / ≥ 50% or ≥ 0.5 mm / ≥ 30% / ≥ 15% | −45 / −28 / −15 / −5 |
| Fog (when otherwise dry) | −5 |
| Feels-like below 12°C | −1.5 per degree, up to −35 |
| Feels-like above 27°C | −2.5 per degree, up to −25 |
| Gusts ≥ 60 / ≥ 45 / ≥ 30 km/h | −25 / −12 / −4 |
| After sunset | up to −35, by the share of the slot that's dark |

**Great** is 80+, **Good** 60+, **Fair** 40+, **Poor** below 40. So a dry, mild, calm daylight slot scores in the 90s; "rain likely" on its own makes a slot Fair; a cold, rainy one is Poor. Wet weather weighs most because it keeps buyers away and makes the house look grey. "Feels like" is used so wind chill counts. Darkness matters because buyers can't judge the outside, and in a Toronto December the 4–6 PM slot is mostly after sunset. The weights are judgment calls; they live in one function (`src/lib/scoring.ts`) with tests pinning the behaviour, so they're easy to tune with agent feedback.

A saved showing is flagged **turned worse** when it is now Fair or Poor and its rating has dropped since booking, or its score has fallen 20+ points. The forecast at booking time is stored with the showing so there's something to compare against. A showing booked more than 7 days out says "No forecast yet" until it comes into range.

## Caching and how often it calls Open-Meteo

Forecasts are cached in Supabase (`weather_cache`, one row per city).

- Under an hour old: served from the cache, no call to Open-Meteo. Its models update about hourly, so fetching more often buys nothing.
- Older: fetched again and the cache updated.
- **At most one Open-Meteo call per city per hour**, however many agents use it. With 9 cities that's at most 216 calls a day, far inside the free tier. The saved-showings list also makes one lookup per city, not per showing.

## Failing gracefully

- **Open-Meteo down or slow** (8-second timeout): if a forecast under 24 hours old is cached, it's shown with a banner saying live weather is unavailable and which time the forecast is from. Otherwise the page says the weather service can't be reached, with a **Try again** button. Saved showings still load and can still be added; they just say the forecast couldn't be checked.
- **A response in the wrong shape or time zone** is refused rather than shown with every slot shifted.
- **Bad input** gets a message under the field it's about. Double-booking the same address and slot is refused.
- **No full-access keys in the browser.** The browser only talks to this app's own API routes; only the server holds the database connection. Row-level security is on with no policies, so Supabase's public `anon` key can't read or write these tables even if someone tried.

## Assumptions and what I skipped

- **Assumptions:** showings happen 10 AM–6 PM in 2-hour blocks; city centre coordinates are close enough for a city-level forecast; showings can be booked up to 60 days out.
- **Skipped:** logins and per-agent lists (the brief said no login, so anyone with the link sees every showing); editing a showing (cancel and rebook); notifications when a forecast turns bad (the flag only shows when the page is opened); per-address forecasts.
- **Next, with more time:** a daily email or text to the agent when one of their showings turns bad; letting agents tune what "bad" means for them (some don't mind cold); adding air-quality and UV warnings for summer.

## How I used AI

I built this with Claude (Claude Code): it wrote most of the code, tests and this README. Things it got wrong that had to be fixed:

- **Its own scoring didn't match its own rule.** The comment said "rain likely on its own drops a slot to Fair", but the weights only took it to 60, which is Good. A test written from the rule caught it, and the rain and snow penalties were raised.
- **The booking form used the wrong "today".** The page is pre-rendered when the app is built, so the earliest bookable date was frozen at the build date. It now works out today in the browser after the page loads.
- **It couldn't test against the live API.** Open-Meteo was blocked from the environment it ran in, so the response parser was written from Open-Meteo's documentation and tested with fixtures in the same format. The deployed app is where it first met live data.
