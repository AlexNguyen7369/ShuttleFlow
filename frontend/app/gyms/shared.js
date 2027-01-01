import Link from "next/link";
import { money } from "../../lib/api";

// Shared by the home page's gym picker and the gym's own page.
export const courtCount = (gym) =>
  gym.totalCourts == null ? "court count not published" : `${gym.courtsApproximate ? "about " : ""}${gym.totalCourts} courts`;

export function SignInPrompt() {
  return (
    <section className="view">
      <h1>Sign in to see partner gyms</h1>
      <p>Gym details, prices and contact information are shown to signed-in players.</p>
      <p><Link className="button" href="/login">Sign in</Link></p>
    </section>
  );
}

/** Everything one gym offers, as plain sections: what you can book first, then what you arrange with the gym. */
export function GymInfo({ gym }) {
  // Courts at one gym mostly share a price; show each distinct reservation once.
  const prices = [...new Map(gym.courts.flatMap((court) => court.services)
    .map((s) => [`${s.name}|${s.price}`, s])).values()];

  return (
    <div className="stack" id="gym-info">
      <div>
        <h2>{gym.name}</h2>
        <p>{gym.address}, {gym.city}, CA {gym.zip}. The gym has {courtCount(gym)}.</p>
      </div>

      <section className="card" id="court-reservations">
        <h3>Court reservations</h3>
        <dl>
          {prices.map((s) => (
            <div key={`${s.name}|${s.price}`}>
              <dt className="price">{money(s.price)}</dt>
              <dd>{s.name}, {s.durationMin} minutes, up to {s.maxPlayers} players</dd>
            </div>
          ))}
        </dl>
        <p>Reservable online: {gym.courts.map((court) => court.name).join(", ") || "none yet"}.</p>
        <p>{gym.reservationPolicy}</p>
        <p><Link className="button" href={`/browse?gymId=${gym.gymId}`}>See open court slots</Link></p>
      </section>

      <section className="card" id="open-play">
        <h3>Open play</h3>
        <p>{gym.openPlayInfo}</p>
        <p className="notice">Open play and drop-in are paid at the gym&apos;s front desk, not through ShuttleFlow.</p>
      </section>

      <section className="card" id="group-classes">
        <h3>Group classes</h3>
        <ul className="plain">
          {gym.classes.map((row) => (
            <li key={row.level}>
              <b>{row.level}</b>{row.ages && <span className="muted">, ages {row.ages.toLowerCase()}</span>}
              {row.description && <><br />{row.description}</>}
              {row.schedule && <><br /><span className="small">Schedule: {row.schedule}</span></>}
              {row.price && <><br /><span className="small">Price: {row.price}</span></>}
            </li>
          ))}
        </ul>
        <p className="notice">Enrollment is handled by the gym. Use the contact details below.</p>
      </section>

      <section className="card" id="private-lessons">
        <h3>Private lessons</h3>
        <p>{gym.lessonInfo}</p>
        <ul className="plain">
          {gym.coaches.map((coach) => (
            <li key={coach.name}>
              <b>{coach.name}</b>{coach.isDemo && <span className="muted small"> (demo coach)</span>}
              {coach.focus && <><br />{coach.focus}</>}
            </li>
          ))}
        </ul>
        <p className="notice">Interested in a coach? Contact the gym to arrange a lesson. Lessons are not booked through ShuttleFlow.</p>
      </section>

      <section className="card" id="contact">
        <h3>Contact and hours</h3>
        <dl>
          <div><dt>Phone</dt><dd><a href={`tel:${gym.phone}`}>{gym.phone}</a></dd></div>
          {gym.email && <div><dt>Email</dt><dd><a href={`mailto:${gym.email}`}>{gym.email}</a></dd></div>}
          {gym.website && <div><dt>Website</dt><dd><a href={gym.website} target="_blank" rel="noreferrer">{gym.website.replace(/^https?:\/\/(www\.)?/, "")}</a></dd></div>}
          {gym.hours.map((row) => <div key={row.days}><dt>{row.days}</dt><dd className="when">{row.hours}</dd></div>)}
        </dl>
      </section>

      <p className="muted small">
        Demo data. ShuttleFlow is not affiliated with this gym. Details come from its public website and may be outdated.
        Coaches are fictional.
      </p>
    </div>
  );
}
