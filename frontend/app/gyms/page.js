"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { request } from "../../lib/api";
import { useAuth } from "../auth";
import { courtCount, SignInPrompt } from "./shared";

export default function Gyms() {
  const { user, ready } = useAuth();
  const [gyms, setGyms] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    request("/gyms").then(setGyms).catch((err) => setError(err.message));
  }, [user]);

  if (ready && !user) return <SignInPrompt />;

  return (
    <section className="view">
      <div className="section-head">
        <div><p className="eyebrow">Partner gyms · San Jose area</p><h2>Available gyms</h2></div>
      </div>
      <p className="notice">Not all gyms in your area may be supported. Only gyms that partner with ShuttleFlow are listed.</p>
      <p className="error" role="alert">{error}</p>
      <div className="grid">
        {gyms?.length === 0 && <p className="muted">No partner gyms yet.</p>}
        {gyms?.map((gym) => (
          <article className="card slot" key={gym.gymId}>
            <strong>{gym.name}</strong>
            <span>{gym.address}, {gym.city}, CA {gym.zip}</span>
            <span className="muted small">{courtCount(gym)} · {gym.reservableCourts} reservable online</span>
            {gym.hours.map((row) => (
              <span className="small" key={row.days}><b>{row.days}:</b> {row.hours}</span>
            ))}
            <Link className="button" href={`/gyms/${gym.gymId}`}>View gym</Link>
          </article>
        ))}
      </div>
      <p className="muted small">
        Demo data. ShuttleFlow is not affiliated with these gyms; details come from their public websites and may be outdated.
      </p>
    </section>
  );
}
