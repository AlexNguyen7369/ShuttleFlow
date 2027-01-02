import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { money } from "../../lib/api";

// Shared by the home page's gym picker and the gym's own page.
export const courtCount = (gym) =>
  gym.totalCourts == null ? "Court count not published" : `${gym.courtsApproximate ? "About " : ""}${gym.totalCourts} courts`;

export function SignInPrompt({
  title = "Sign in to see partner gyms",
  text = "Gym details, prices and contact information are shown to signed-in players.",
}) {
  return (
    <section className="mx-auto max-w-xl pt-14 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 text-muted-foreground">{text}</p>
      <Button asChild size="lg" className="mt-6"><Link href="/login">Sign in</Link></Button>
    </section>
  );
}

const note = "text-sm text-muted-foreground";
const heading = "mt-12 mb-4 text-xl font-semibold tracking-tight";

/** Everything one gym offers: what you can book and how to reach it first, then classes and coaches. */
export function GymInfo({ gym }) {
  // Courts at one gym mostly share a price; show each distinct reservation once.
  const prices = [...new Map(gym.courts.flatMap((court) => court.services)
    .map((s) => [`${s.name}|${s.price}`, s])).values()].sort((a, b) => a.price - b.price);

  return (
    <div id="gym-info">
      <div className="mt-10 border-t pt-10 pb-8 text-center">
        <h2 className="text-2xl font-semibold tracking-tight">{gym.name}</h2>
        <p className="mt-2 text-muted-foreground">{gym.address}, {gym.city}, CA {gym.zip}</p>
        <p className={note}>{courtCount(gym)}, {gym.courts.length} reservable online</p>
        <Button asChild size="lg" className="mt-5"><Link href={`/browse?gymId=${gym.gymId}`}>See open court slots</Link></Button>
      </div>

      <div className="grid items-start gap-4 md:grid-cols-3">
        <Card id="court-reservations">
          <CardHeader><CardTitle><h3>Court reservations</h3></CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            {prices.map((s) => (
              <div key={`${s.name}|${s.price}`}>
                <p className="text-2xl font-semibold tabular-nums">{money(s.price)}</p>
                <p className={note}>{s.name}, {s.durationMin} minutes, up to {s.maxPlayers} players</p>
              </div>
            ))}
            <p>Reservable online: {gym.courts.map((court) => court.name).join(", ") || "none yet"}.</p>
            <p className={note}>{gym.reservationPolicy}</p>
          </CardContent>
        </Card>

        <Card id="open-play">
          <CardHeader><CardTitle><h3>Open play</h3></CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <p>{gym.openPlayInfo}</p>
            <p className={note}>Open play and drop-in are paid at the gym&apos;s front desk, not through ShuttleFlow.</p>
          </CardContent>
        </Card>

        <Card id="contact">
          <CardHeader><CardTitle><h3>Contact and hours</h3></CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableBody>
                <TableRow><TableCell className="font-medium">Phone</TableCell>
                  <TableCell className="text-right"><a className="text-primary hover:underline" href={`tel:${gym.phone}`}>{gym.phone}</a></TableCell></TableRow>
                {gym.email && <TableRow><TableCell className="font-medium">Email</TableCell>
                  <TableCell className="text-right"><a className="text-primary hover:underline" href={`mailto:${gym.email}`}>{gym.email}</a></TableCell></TableRow>}
                {gym.website && <TableRow><TableCell className="font-medium">Website</TableCell>
                  <TableCell className="text-right"><a className="text-primary hover:underline" href={gym.website} target="_blank" rel="noreferrer">{gym.website.replace(/^https?:\/\/(www\.)?/, "")}</a></TableCell></TableRow>}
                {gym.hours.map((row) => (
                  <TableRow key={row.days}><TableCell className="font-medium whitespace-normal">{row.days}</TableCell>
                    <TableCell className="text-right whitespace-normal tabular-nums">{row.hours}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <section id="group-classes">
        <h3 className={heading}>Group classes</h3>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {gym.classes.map((row) => (
            <Card key={row.level}>
              <CardHeader>
                <CardTitle><h4>{row.level}</h4></CardTitle>
                {row.ages && <CardDescription>Ages {row.ages.toLowerCase()}</CardDescription>}
              </CardHeader>
              <CardContent className="grid gap-2">
                {row.description && <p>{row.description}</p>}
                {row.schedule && <p><span className="font-medium">Schedule.</span> {row.schedule}</p>}
                {row.price && <p><span className="font-medium">Price.</span> {row.price}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
        <p className={`${note} mt-4`}>Enrollment is handled by the gym. Use the contact details above.</p>
      </section>

      <section id="private-lessons">
        <h3 className={heading}>Private lessons</h3>
        <p className="mb-4 max-w-prose">{gym.lessonInfo}</p>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {gym.coaches.map((coach) => (
            <Card key={coach.name}>
              <CardHeader>
                <CardTitle><h4>{coach.name}</h4></CardTitle>
                {coach.isDemo && <CardDescription>Demo coach</CardDescription>}
              </CardHeader>
              {coach.focus && <CardContent><p>{coach.focus}</p></CardContent>}
            </Card>
          ))}
        </div>
        <p className={`${note} mt-4`}>
          Interested in a coach? Contact the gym to arrange a lesson. Lessons are not booked through ShuttleFlow.
        </p>
      </section>

      <p className="mt-12 text-xs text-muted-foreground">
        Demo data. ShuttleFlow is not affiliated with this gym. Details come from its public website and may be outdated.
        Coaches are fictional.
      </p>
    </div>
  );
}
