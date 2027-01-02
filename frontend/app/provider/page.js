"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { money, post, request, when } from "../../lib/api";
import { useAuth } from "../auth";

const PAGE_SIZE = 10; // GET /provider/slots pages 10 at a time

export default function Provider() {
  const { user, ready } = useAuth();
  const [services, setServices] = useState([]);
  const [slots, setSlots] = useState([]);
  const [page, setPage] = useState(1);
  const [bookings, setBookings] = useState([]);
  const [form, setForm] = useState({ serviceId: "", startTime: "", endTime: "" });
  const [message, setMessage] = useState("");
  const [removeMessage, setRemoveMessage] = useState("");
  const [reminders, setReminders] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [own, open, booked] = await Promise.all([
        request("/provider/services"), request(`/provider/slots?page=${page}`), request("/provider/appointments"),
      ]);
      if (open.length === 0 && page > 1) return setPage(page - 1); // the last slot on this page was removed
      setServices(own);
      setSlots(open);
      setBookings(booked);
      setForm((current) => ({ ...current, serviceId: current.serviceId || String(own[0]?.serviceId || "") }));
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [page]);

  useEffect(() => { if (user?.role === "PROVIDER") load(); }, [user, load]);

  async function create(event) {
    event.preventDefault();
    try {
      const slot = await post("/provider/slots", { ...form, serviceId: Number(form.serviceId) });
      setMessage(`Slot #${slot.slotId} created for ${when(slot.startTime)}.`);
      load();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function remove(slotId) {
    try {
      await request(`/provider/slots/${slotId}`, { method: "DELETE" });
      setRemoveMessage(`Slot #${slotId} removed.`);
      load();
    } catch (err) {
      setRemoveMessage(err.message); // e.g. 409 when the slot is booked
    }
  }

  async function runReminders() {
    try {
      const run = await post("/ai/reminders/run");
      setReminders(`Scanned ${run.scanned}, queued ${run.queued} (${run.fallbacks} used the template).`);
    } catch (err) {
      setReminders(err.message);
    }
  }

  if (ready && user?.role !== "PROVIDER") {
    return <section className="pt-10"><p className="text-muted-foreground">Sign in with a provider account to manage availability.</p></section>;
  }

  const status = "text-sm text-muted-foreground empty:hidden";

  return (
    <section className="pt-10">
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Manage court availability</h1>
      {error && <Alert variant="destructive" className="mb-4"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid gap-4">
          <Card>
            <CardHeader><CardTitle><h2>Add an open slot</h2></CardTitle></CardHeader>
            <CardContent>
              <form className="grid gap-4" onSubmit={create}>
                <div className="grid gap-2">
                  <Label htmlFor="availability-service">Court and service</Label>
                  <NativeSelect id="availability-service" className="w-full" required value={form.serviceId}
                    onChange={(e) => setForm({ ...form, serviceId: e.target.value })}>
                    {services.map((s) => (
                      <NativeSelectOption key={s.serviceId} value={s.serviceId}>{s.providerName}: {s.name} ({s.durationMin} min, {money(s.price)})</NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="availability-start">Start</Label>
                  <Input id="availability-start" type="datetime-local" required value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="availability-end">End</Label>
                  <Input id="availability-end" type="datetime-local" required value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
                </div>
                <Button type="submit" className="justify-self-start">Create slot</Button>
                <p className={status} role="status">{message}</p>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle><h2>My open slots</h2></CardTitle></CardHeader>
            <CardContent>
              {slots.length === 0 && <p className="text-muted-foreground">No upcoming open slots.</p>}
              <ul className="divide-y">
                {slots.map((slot) => (
                  <li className="flex items-center justify-between gap-4 py-2.5" key={slot.slotId}>
                    <span><span className="font-medium">{slot.providerName}</span>, {slot.serviceName}<br />
                      <span className="text-muted-foreground tabular-nums">{when(slot.startTime)}, slot {slot.slotId}</span></span>
                    <Button variant="outline" size="sm" onClick={() => remove(slot.slotId)}>Remove</Button>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-center justify-center gap-4">
                <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <span>Page {page}</span>
                <Button variant="outline" size="sm" disabled={slots.length < PAGE_SIZE} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
              <p className={`${status} mt-3`} role="status">{removeMessage}</p>
            </CardContent>
          </Card>
        </div>
        <div className="grid gap-4">
          <Card>
            <CardHeader><CardTitle><h2>Booked appointments</h2></CardTitle></CardHeader>
            <CardContent>
              {bookings.length === 0 && <p className="text-muted-foreground">No booked appointments.</p>}
              <ul className="divide-y">
                {bookings.map((row) => (
                  <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5" key={row.appointmentId}>
                    <span><span className="font-medium">{row.providerName}</span>, {row.serviceName}<br />
                      <span className="text-muted-foreground tabular-nums">{when(row.startTime)}, slot {row.slotId}</span></span>
                    <span>{row.customerName}<br /><span className="text-muted-foreground">{row.customerEmail}</span></span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle><h2>Reminder agent</h2></CardTitle>
              <CardDescription>Runs on a schedule; run it now to remind customers whose appointments start within about a day.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <Button variant="outline" className="justify-self-start" onClick={runReminders}>Run reminders now</Button>
              <p className={status} role="status">{reminders}</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
