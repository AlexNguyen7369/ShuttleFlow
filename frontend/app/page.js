"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { money, request, until, when } from "../lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useAuth } from "./auth";
import { GymInfo } from "./gyms/shared";
import { AssistantLink } from "./help-chat";
import Reveal from "./reveal";

// What the app does, one card each.
const FEATURES = [
  { title: "Reserve a court", text: "See every open hour at a partner gym and reserve a court in two taps. Each gym sets its own price and rules.", href: "/browse", link: "See open court slots" },
  { title: "Open play", text: "Check a gym's drop-in price and hours before you go. You pay at the front desk, never online." },
  { title: "Group classes", text: "Beginner to elite, juniors to adults. See each gym's levels, schedule and price, then enroll with the gym." },
  { title: "Private lessons", text: "Browse the coaches at each gym and what they teach, then contact the gym to arrange a lesson." },
  { title: "Ask the assistant", text: "Ask anything about ShuttleFlow from the chat in the corner. Signed in, book or cancel by chat: it always shows the details and asks you to confirm first.", assistant: true, link: "Open the assistant" },
  { title: "Reminders", text: "Get a confirmation when you book and a reminder about a day before you play." },
];

const PROMPTS = [
  "Book me a court at Bintang Fremont this Saturday at 4 PM",
  "What does open play cost at Bay Badminton Milpitas?",
  "Cancel my booking for tomorrow",
];

const STEPS = [
  ["Pick a gym", "Choose from the gyms that partner with ShuttleFlow and read its prices and policy."],
  ["Choose an hour", "Open slots are listed earliest first, with the court and price."],
  ["Confirm", "You see the details once more, then the court is yours. Two players can never get the same slot."],
];

const heading = "mb-6 text-2xl font-semibold tracking-tight";
const band = "scroll-mt-4 border-t py-16 sm:py-20"; // one scroll section each

export default function Home() {
  const { user, ready } = useAuth();
  const [gyms, setGyms] = useState([]);
  const [gymId, setGymId] = useState("");
  const [gym, setGym] = useState(null);
  const [error, setError] = useState("");
  const [totals, setTotals] = useState(null);
  const [next, setNext] = useState([]);
  const info = useRef(null);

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
    request(`/gyms/${gymId}`).then((found) => {
      if (!current) return;
      setGym(found);
      setError("");
      // The gym's details render below the first screen: bring them into view.
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() => info.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth" }));
    })
      .catch((err) => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [gymId]);

  return (
    <section>
      {/* The first screen: headline, gym picker and the live totals. Everything else is below the fold. */}
      <div className="flex min-h-[calc(100svh-3.5rem)] flex-col items-center justify-center gap-8 py-10 text-center sm:gap-10">
        <Reveal className="max-w-2xl">
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-6xl">Find your gym. Book your court.</h1>
          <p className="mt-5 text-lg text-muted-foreground text-pretty">
            Every partner gym runs differently. Pick one to see its court reservations, open play, group
            classes, private lessons and how to reach it.
          </p>
        </Reveal>

        <Reveal delay={150} className="w-full max-w-sm">
          {ready && !user && (
            <Button asChild size="lg"><Link href="/login">Sign in to look for available gyms</Link></Button>
          )}
          {user && (
            <div className="grid gap-2 text-left">
              <Label htmlFor="gym-picker">Look for available gyms</Label>
              <NativeSelect id="gym-picker" className="w-full" aria-describedby="gym-picker-hint" value={gymId}
                onChange={(e) => setGymId(e.target.value)}>
                <NativeSelectOption value="">Choose a gym</NativeSelectOption>
                {gyms.map((g) => <NativeSelectOption key={g.gymId} value={g.gymId}>{g.name}, {g.city}</NativeSelectOption>)}
              </NativeSelect>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground" id="gym-picker-hint">
            Not all gyms in your area may be supported. Only gyms that partner with ShuttleFlow are listed.
          </p>
          {error && <Alert variant="destructive" className="mt-4 text-left"><AlertDescription>{error}</AlertDescription></Alert>}
        </Reveal>

        {totals && (
          <dl className="grid w-full max-w-3xl grid-cols-3 gap-2 sm:gap-4" aria-label="ShuttleFlow right now">
            {[[totals.gymCount, "partner gyms"], [totals.courtCount, "courts to reserve online"], [totals.openSlotCount, "open court slots"]].map(([count, label], i) => (
              <Reveal delay={300 + i * 120} key={label}>
                <Card className="h-full py-5 sm:py-8">
                  <CardContent>
                    <dt className="text-3xl font-semibold tracking-tight tabular-nums sm:text-6xl">{count}</dt>
                    <dd className="mt-2 text-xs text-muted-foreground sm:text-base">{label}</dd>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </dl>
        )}

        <a className="text-sm text-primary hover:underline" href="#features">See what ShuttleFlow does</a>
      </div>

      <div aria-live="polite" ref={info} className="scroll-mt-4">{gym && <GymInfo gym={gym} />}</div>

      <Reveal as="section" id="features" className={band}>
        <h2 className={heading}>Everything a gym offers, in one place</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <Card key={feature.title}>
              <CardHeader><CardTitle><h3>{feature.title}</h3></CardTitle></CardHeader>
              <CardContent className="grid gap-2">
                <p className="text-muted-foreground">{feature.text}</p>
                {feature.assistant && <p><AssistantLink className="text-primary hover:underline">{feature.link}</AssistantLink></p>}
                {feature.href && <p><Link className="text-primary hover:underline" href={feature.href}>{feature.link}</Link></p>}
              </CardContent>
            </Card>
          ))}
        </div>
      </Reveal>

      <Reveal as="section" id="how-it-works" className={band}>
        <h2 className={heading}>How booking works</h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title}>
              <Card className="h-full">
                <CardHeader><CardTitle><h3>{i + 1}. {title}</h3></CardTitle></CardHeader>
                <CardContent><p className="text-muted-foreground">{text}</p></CardContent>
              </Card>
            </li>
          ))}
        </ol>
      </Reveal>

      {next.length > 0 && (
        <Reveal as="section" id="next-slots" className={band}>
          <h2 className={heading}>Open right now</h2>
          <div className="divide-y border-y">
            {next.map((slot) => (
              <article className="grid gap-1 py-3 sm:grid-cols-[17rem_1fr_auto] sm:items-center sm:gap-6" key={slot.slotId}>
                <span className="font-medium tabular-nums">{when(slot.startTime)} – {until(slot.endTime)}</span>
                <span className="grid">
                  <span className="font-medium">{slot.providerName}, {slot.gymName}</span>
                  <span className="text-sm text-muted-foreground">{slot.serviceName}</span>
                </span>
                <span className="font-semibold tabular-nums">{money(slot.price)}</span>
              </article>
            ))}
          </div>
          <Button asChild variant="outline" className="mt-5"><Link href="/browse">See all open court slots</Link></Button>
        </Reveal>
      )}

      <Reveal as="section" id="assistant-demo" className={band}>
        <h2 className={heading}>Or just ask</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {PROMPTS.map((prompt) => (
            <AssistantLink className="rounded-xl hover:bg-muted" key={prompt}>
              <span className="block h-full rounded-xl border p-6 text-base">&ldquo;{prompt}&rdquo;</span>
            </AssistantLink>
          ))}
        </div>
      </Reveal>

      {ready && !user && (
        <Reveal as="section" id="demo-accounts" className={band}>
          <h2 className={heading}>Try the demo</h2>
          <div className="grid items-start gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader><CardTitle><h3>As a player</h3></CardTitle></CardHeader>
              <CardContent className="grid gap-2">
                <p className="text-muted-foreground">Browse gyms, reserve a court, cancel it, chat with the assistant.</p>
                <p><span className="font-medium">alex@shuttleflow.com</span><br />Password: alex-test</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle><h3>As a gym manager</h3></CardTitle></CardHeader>
              <CardContent className="grid gap-2">
                <p className="text-muted-foreground">Publish and remove court slots for every court at one gym. Tick &ldquo;I manage a gym&rdquo; when signing in.</p>
                <p><span className="font-medium break-all">manager.milpitas@shuttleflow.com</span><br />Password: court-manager-test</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle><h3>About this demo</h3></CardTitle></CardHeader>
              <CardContent className="grid gap-3">
                <p className="text-muted-foreground">The gyms are real Bay Area gyms shown as example partners. ShuttleFlow is not affiliated with them, and coaches are fictional.</p>
                <Button asChild className="justify-self-start"><Link href="/login">Sign in</Link></Button>
              </CardContent>
            </Card>
          </div>
        </Reveal>
      )}
    </section>
  );
}
