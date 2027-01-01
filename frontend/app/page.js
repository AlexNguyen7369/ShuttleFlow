"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { request } from "../lib/api";
import { useAuth } from "./auth";

export default function Home() {
  const { user, ready } = useAuth();
  const [count, setCount] = useState("");

  useEffect(() => {
    request("/")
      .then((home) => setCount(`${home.openSlotCount} open court slots across our partner gyms right now.`))
      .catch(() => setCount("The booking API is not reachable. Check that PostgreSQL is running."));
  }, []);

  return (
    <section className="view hero">
      <p className="eyebrow">Partner badminton gyms · San Jose area</p>
      <h1>Find a partner gym and reserve your court.</h1>
      <p>
        Every gym runs differently. Pick a gym to see its court reservations, open play, group classes,
        private lessons and contact details.
      </p>
      <p className="notice">Not all gyms in your area may be supported. ShuttleFlow only lists gyms that partner with us.</p>
      <p className="muted small">{count}</p>
      <div className="row-actions">
        <Link className="button" href="/gyms">Look for available gyms</Link>
        <Link className="button secondary" href="/browse">Browse open court slots</Link>
        <Link className="button secondary" href="/assistant">Ask the assistant</Link>
      </div>
      {ready && !user && (
        <p className="muted small">Gym information is for signed-in players. <Link href="/login">Sign in</Link> to see it.</p>
      )}
    </section>
  );
}
