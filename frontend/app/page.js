"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { request } from "../lib/api";
import { useAuth } from "./auth";
import { GymInfo } from "./gyms/shared";

export default function Home() {
  const { user, ready } = useAuth();
  const [gyms, setGyms] = useState([]);
  const [gymId, setGymId] = useState("");
  const [gym, setGym] = useState(null);
  const [error, setError] = useState("");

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
      <div className="hero">
      <h1>Find your gym. Book your court.</h1>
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
          <span className="hint" id="gym-picker-hint">
            Not all gyms in your area may be supported. Only gyms that partner with ShuttleFlow are listed.
          </span>
        </label>
      )}
      {ready && !user && (
        <p className="hint">Not all gyms in your area may be supported. Only gyms that partner with ShuttleFlow are listed.</p>
      )}
      <p className="error" role="alert">{error}</p>
      </div>

      <div aria-live="polite">{gym && <GymInfo gym={gym} />}</div>
    </section>
  );
}
