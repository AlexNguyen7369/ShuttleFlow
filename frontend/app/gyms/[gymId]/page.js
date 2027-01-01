"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { money, request } from "../../../lib/api";
import { useAuth } from "../../auth";
import { courtCount, SignInPrompt } from "../shared";

export default function Gym() {
  const { gymId } = useParams();
  const { user, ready } = useAuth();
  const [gym, setGym] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    request(`/gyms/${gymId}`).then(setGym).catch((err) => setError(err.message));
  }, [user, gymId]);

  if (ready && !user) return <SignInPrompt />;
  if (!gym) return <section className="view"><p className="error" role="alert">{error}</p></section>;

  // Courts at one gym mostly share a price; show each distinct reservation once.
  const prices = [...new Map(gym.courts.flatMap((court) => court.services)
    .map((s) => [`${s.name}|${s.price}`, s])).values()];

  return (
    <section className="view">
      <p><Link href="/gyms">← All gyms</Link></p>
      <div className="section-head">
        <div>
          <p className="eyebrow">Partner gym · {gym.area}</p>
          <h2>{gym.name}</h2>
          <p className="muted">{gym.address}, {gym.city}, CA {gym.zip} · {courtCount(gym)}</p>
        </div>
      </div>
      <div className="provider-grid">
        <div className="stack">
          <div className="card" id="court-reservations">
            <h3>Court reservations</h3>
            {prices.map((s) => (
              <div className="row" key={`${s.name}|${s.price}`}>
                <span><b>{s.name}</b><br /><small>{s.durationMin} min · up to {s.maxPlayers} players</small></span>
                <span className="price">{money(s.price)}</span>
              </div>
            ))}
            <p className="small">Reservable online: {gym.courts.map((court) => court.name).join(", ") || "none yet"}.</p>
            <p>{gym.reservationPolicy}</p>
            <Link className="button" href={`/browse?gymId=${gym.gymId}`}>See open court slots</Link>
          </div>
          <div className="card" id="open-play">
            <h3>Open play</h3>
            <p>{gym.openPlayInfo}</p>
            <p className="muted small">Open play and drop-in are paid at the gym&apos;s front desk, not through ShuttleFlow.</p>
          </div>
          <div className="card" id="contact">
            <h3>Contact</h3>
            <p>
              Phone: <a href={`tel:${gym.phone}`}>{gym.phone}</a><br />
              {gym.email && <>Email: <a href={`mailto:${gym.email}`}>{gym.email}</a><br /></>}
              {gym.website && <>Website: <a href={gym.website} target="_blank" rel="noreferrer">{gym.website}</a></>}
            </p>
            <h4>Operating hours</h4>
            {gym.hours.map((row) => (
              <div className="row" key={row.days}><span>{row.days}</span><span>{row.hours}</span></div>
            ))}
            <p className="muted small">For class enrollment and private lessons, contact the gym directly.</p>
          </div>
        </div>
        <div className="stack">
          <div className="card" id="group-classes">
            <h3>Group classes</h3>
            {gym.classes.map((row) => (
              <div className="class" key={row.level}>
                <b>{row.level}</b>{row.ages && <span className="muted small"> · Ages: {row.ages}</span>}
                {row.description && <p className="small">{row.description}</p>}
                {row.schedule && <p className="small"><b>Schedule:</b> {row.schedule}</p>}
                {row.price && <p className="small"><b>Price:</b> {row.price}</p>}
              </div>
            ))}
            <p className="muted small">Enrollment is handled by the gym. Use the contact details on this page.</p>
          </div>
          <div className="card" id="private-lessons">
            <h3>Private lessons</h3>
            <p>{gym.lessonInfo}</p>
            {gym.coaches.map((coach) => (
              <div className="row" key={coach.name}>
                <span><b>{coach.name}</b>{coach.focus && <><br /><small>{coach.focus}</small></>}</span>
                {coach.isDemo && <span className="muted small">Demo coach</span>}
              </div>
            ))}
            <p className="muted small">Interested in a coach? Contact the gym to arrange a lesson; lessons are not booked through ShuttleFlow.</p>
          </div>
        </div>
      </div>
      <p className="notice">
        Demo data. ShuttleFlow is not affiliated with this gym; details come from its public website and may be outdated.
        Coaches are fictional.
      </p>
    </section>
  );
}
