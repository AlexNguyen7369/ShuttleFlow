"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { money, request, until, when } from "../lib/api";
import { useAuth } from "./auth";
import { GymInfo } from "./gyms/shared";

// What the app does, one tile each. The colour names map to the tints in globals.css.
const FEATURES = [
  { tint: "blue", title: "Reserve a court", text: "See every open hour at a partner gym and reserve a court in two taps. Each gym sets its own price and rules.", href: "/browse", link: "See open court slots" },
  { tint: "green", title: "Open play", text: "Check a gym's drop-in price and hours before you go. You pay at the front desk, never online." },
  { tint: "orange", title: "Group classes", text: "Beginner to elite, juniors to adults. See each gym's levels, schedule and price, then enroll with the gym." },
  { tint: "purple", title: "Private lessons", text: "Browse the coaches at each gym and what they teach, then contact the gym to arrange a lesson." },
  { tint: "teal", title: "Ask the assistant", text: "Book or cancel by chat. It always shows the details and asks you to confirm first.", href: "/assistant", link: "Open the assistant" },
  { tint: "pink", title: "Reminders", text: "Get a confirmation when you book and a reminder about a day before you play." },
];

const PROMPTS = [
  "Book me a court at Bintang Fremont this Saturday at 4 PM",
  "What does open play cost at Bay Badminton Milpitas?",
  "Cancel my booking for tomorrow",
];

export default function Home() {
  const { user, ready } = useAuth();
  const [gyms, setGyms] = useState([]);
  const [gymId, setGymId] = useState("");
  const [gym, setGym] = useState(null);
  const [error, setError] = useState("");
  const [totals, setTotals] = useState(null);
  const [next, setNext] = useState([]);

  // Public numbers and the next open slots: shown to everyone, signed in or not.
  useEffect(() => {
    request("/").then(setTotals).catch(() => setTotals(null));
    request("/slots").then((slots) => setNext(slots.slice(0, 4))).catch(() => setNext([]));
  }, []);

  useEffect(() => {
    if (!user) { setGyms([]); setGymId(""); return; }
    request("/gyms").then(setGyms).catch((err) => setError(err.message));
  }, [user]);

  useEffect(() => {
    setGym(null);
    if (!gymId) return;
    let current = true; // ignore a slow answer for a gym the user has since switched away from
    request(`/gyms/${gymId}`).then((found) => { if (current) { setGym(found); setError(""); } })
      .catch((err) => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [gymId]);

  return (
    <section className="view">
      <div className="hero hero-band">
        <h1>Find your gym. <span className="accent">Book your court.</span></h1>
        <p className="intro">
          Every partner gym runs differently. Pick one to see its court reservations, open play, group
          classes, private lessons and how to reach it.
        </p>

        {ready && !user && (
          <p><Link className="button" href="/login">Sign in to look for available gyms</Link></p>
        )}
        {user && (
          <label htmlFor="gym-picker">Look for available gyms
            <select id="gym-picker" aria-describedby="gym-picker-hint" value={gymId} onChange={(e) => setGymId(e.target.value)}>
              <option value="">Choose a gym</option>
              {gyms.map((g) => <option key={g.gymId} value={g.gymId}>{g.name}, {g.city}</option>)}
            </select>
          </label>
        )}
        <p className="hint" id="gym-picker-hint">
          Not all gyms in your area may be supported. Only gyms that partner with ShuttleFlow are listed.
        </p>
        <p className="error" role="alert">{error}</p>

        {totals && (
          <dl className="stats" aria-label="ShuttleFlow right now">
            <div><dt>{totals.gymCount}</dt><dd>partner gyms</dd></div>
            <div><dt>{totals.courtCount}</dt><dd>courts to reserve online</dd></div>
            <div><dt>{totals.openSlotCount}</dt><dd>open court slots</dd></div>
          </dl>
        )}
      </div>

      <div aria-live="polite">{gym && <GymInfo gym={gym} />}</div>

      <section className="band" id="features">
        <h3>Everything a gym offers, in one place</h3>
        <div className="tiles">
          {FEATURES.map((feature) => (
            <div className={`tile tint-${feature.tint}`} key={feature.title}>
              <h4>{feature.title}</h4>
              <p className="small">{feature.text}</p>
              {feature.href && <p className="small"><Link href={feature.href}>{feature.link} ›</Link></p>}
            </div>
          ))}
        </div>
      </section>

      <section className="band" id="how-it-works">
        <h3>How booking works</h3>
        <ol className="steps">
          <li><b>Pick a gym.</b> Choose from the gyms that partner with ShuttleFlow and read its prices and policy.</li>
          <li><b>Choose an hour.</b> Open slots are listed earliest first, with the court and price.</li>
          <li><b>Confirm.</b> You see the details once more, then the court is yours. Two players can never get the same slot.</li>
        </ol>
      </section>

      {next.length > 0 && (
        <section className="band" id="next-slots">
          <h3>Open right now</h3>
          <div className="grid">
            {next.map((slot) => (
              <article key={slot.slotId}>
                <span className="when">{when(slot.startTime)} – {until(slot.endTime)}</span>
                <span className="what">
                  <b>{slot.providerName}, {slot.gymName}</b>
                  <span className="muted small">{slot.serviceName}</span>
                </span>
                <span className="act"><span className="price">{money(slot.price)}</span></span>
              </article>
            ))}
          </div>
          <p style={{ marginTop: 20 }}><Link className="button secondary" href="/browse">See all open court slots</Link></p>
        </section>
      )}

      <section className="band" id="assistant-demo">
        <h3>Or just ask</h3>
        <div className="summary">
          {PROMPTS.map((prompt) => (
            <Link className="tile prompt" href="/assistant" key={prompt}>&ldquo;{prompt}&rdquo;</Link>
          ))}
        </div>
      </section>

      {ready && !user && (
        <section className="band" id="demo-accounts">
          <h3>Try the demo</h3>
          <div className="summary">
            <div className="tile tint-blue">
              <h4>As a player</h4>
              <p className="small">Browse gyms, reserve a court, cancel it, chat with the assistant.</p>
              <p className="small"><b>alex@shuttleflow.com</b><br />Password: alex-test</p>
            </div>
            <div className="tile tint-green">
              <h4>As a gym manager</h4>
              <p className="small">Publish and remove court slots for every court at one gym. Tick &ldquo;I manage a gym&rdquo; when signing in.</p>
              <p className="small"><b>manager.milpitas@shuttleflow.com</b><br />Password: court-manager-test</p>
            </div>
            <div className="tile">
              <h4>About this demo</h4>
              <p className="small">The gyms are real Bay Area gyms shown as example partners. ShuttleFlow is not affiliated with them, and coaches are fictional.</p>
              <p><Link className="button compact" href="/login">Sign in</Link></p>
            </div>
          </div>
        </section>
      )}
    </section>
  );
}
