import Link from "next/link";
import { money } from "../../lib/api";

// Shared by the home page's gym picker and the gym's own page.
export const courtCount = (gym) =>
  gym.totalCourts == null ? "Court count not published" : `${gym.courtsApproximate ? "About " : ""}${gym.totalCourts} courts`;

export function SignInPrompt() {
  return (
    <section className="view hero">
      <h1>Sign in to see partner gyms</h1>
      <p className="intro">Gym details, prices and contact information are shown to signed-in players.</p>
      <p><Link className="button" href="/login">Sign in</Link></p>
    </section>
  );
}

/** Everything one gym offers: what you can book and how to reach it first, then classes and coaches. */
export function GymInfo({ gym }) {
  // Courts at one gym mostly share a price; show each distinct reservation once.
  const prices = [...new Map(gym.courts.flatMap((court) => court.services)
    .map((s) => [`${s.name}|${s.price}`, s])).values()].sort((a, b) => a.price - b.price);

  return (
    <div id="gym-info">
      <div className="gym-head">
        <h2>{gym.name}</h2>
        <p className="intro">{gym.address}, {gym.city}, CA {gym.zip}</p>
        <p className="muted">{courtCount(gym)}, {gym.courts.length} reservable online</p>
        <p><Link className="button" href={`/browse?gymId=${gym.gymId}`}>See open court slots</Link></p>
      </div>

      <div className="summary">
        <section className="tile" id="court-reservations">
          <h3>Court reservations</h3>
          <dl className="rates">
            {prices.map((s) => (
              <div key={`${s.name}|${s.price}`}>
                <dt className="price">{money(s.price)}</dt>
                <dd>{s.name}, {s.durationMin} minutes, up to {s.maxPlayers} players</dd>
              </div>
            ))}
          </dl>
          <p className="small">Reservable online: {gym.courts.map((court) => court.name).join(", ") || "none yet"}.</p>
          <p className="notice">{gym.reservationPolicy}</p>
        </section>

        <section className="tile" id="open-play">
          <h3>Open play</h3>
          <p>{gym.openPlayInfo}</p>
          <p className="notice">Open play and drop-in are paid at the gym&apos;s front desk, not through ShuttleFlow.</p>
        </section>

        <section className="tile" id="contact">
          <h3>Contact and hours</h3>
          <dl>
            <div><dt>Phone</dt><dd><a href={`tel:${gym.phone}`}>{gym.phone}</a></dd></div>
            {gym.email && <div><dt>Email</dt><dd><a href={`mailto:${gym.email}`}>{gym.email}</a></dd></div>}
            {gym.website && <div><dt>Website</dt><dd><a href={gym.website} target="_blank" rel="noreferrer">{gym.website.replace(/^https?:\/\/(www\.)?/, "")}</a></dd></div>}
          </dl>
          <dl>
            {gym.hours.map((row) => <div key={row.days}><dt>{row.days}</dt><dd className="when">{row.hours}</dd></div>)}
          </dl>
        </section>
      </div>

      <section className="band" id="group-classes">
        <h3>Group classes</h3>
        <div className="tiles">
          {gym.classes.map((row) => (
            <div className="tile" key={row.level}>
              <h4 style={{ marginTop: 0 }}>{row.level}</h4>
              {row.ages && <p className="small muted">Ages {row.ages.toLowerCase()}</p>}
              {row.description && <p className="small">{row.description}</p>}
              {row.schedule && <p className="small"><b>Schedule.</b> {row.schedule}</p>}
              {row.price && <p className="small"><b>Price.</b> {row.price}</p>}
            </div>
          ))}
        </div>
        <p className="notice" style={{ marginTop: 16 }}>Enrollment is handled by the gym. Use the contact details above.</p>
      </section>

      <section className="band" id="private-lessons">
        <h3>Private lessons</h3>
        <p style={{ maxWidth: "44em" }}>{gym.lessonInfo}</p>
        <div className="tiles">
          {gym.coaches.map((coach) => (
            <div className="tile" key={coach.name}>
              <h4 style={{ marginTop: 0 }}>{coach.name}</h4>
              {coach.focus && <p className="small">{coach.focus}</p>}
              {coach.isDemo && <p className="note">Demo coach</p>}
            </div>
          ))}
        </div>
        <p className="notice" style={{ marginTop: 16 }}>
          Interested in a coach? Contact the gym to arrange a lesson. Lessons are not booked through ShuttleFlow.
        </p>
      </section>

      <p className="note" style={{ marginTop: 56 }}>
        Demo data. ShuttleFlow is not affiliated with this gym. Details come from its public website and may be outdated.
        Coaches are fictional.
      </p>
    </div>
  );
}
