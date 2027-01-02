"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { request, until, when } from "../../lib/api";
import { useAuth } from "../auth";

// Green only for a live booking, red for a cancelled one, grey for the rest.
const STATUS = {
  BOOKED: { variant: "outline", className: "border-success/30 text-success" },
  CANCELLED: { variant: "destructive" },
};

export default function Bookings() {
  const { user, ready } = useAuth();
  const [view, setView] = useState("upcoming");
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(null);

  const load = useCallback(async () => {
    try {
      setRows(await request(`/appointments?view=${view}`));
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [view]);

  useEffect(() => { if (user?.role === "CUSTOMER") load(); }, [user, load]);

  async function cancel(id) {
    try {
      await request(`/appointments/${id}`, { method: "DELETE" });
      setCancelling(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (ready && user?.role !== "CUSTOMER") {
    return <section className="pt-10"><p className="text-muted-foreground">Sign in with a customer account to view your bookings.</p></section>;
  }

  return (
    <section className="pt-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">My bookings</h1>
        <NativeSelect id="appointment-view" aria-label="Booking view" value={view} onChange={(e) => setView(e.target.value)}>
          <NativeSelectOption value="upcoming">Upcoming</NativeSelectOption>
          <NativeSelectOption value="history">History</NativeSelectOption>
        </NativeSelect>
      </div>
      {error && <Alert variant="destructive" className="mb-4"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className="divide-y border-y">
        {rows.length === 0 && <p className="py-6 text-muted-foreground">No bookings in this view.</p>}
        {rows.map((row) => (
          <article className="grid gap-1 py-3 sm:grid-cols-[17rem_1fr_auto] sm:items-center sm:gap-6" key={row.appointmentId}>
            <span className="font-medium tabular-nums">{when(row.startTime)} – {until(row.endTime)}</span>
            <span className="grid">
              <span className="font-medium">{row.providerName}, {row.gymName}</span>
              <span className="text-sm text-muted-foreground">{row.serviceName}</span>
            </span>
            <span className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
              <Badge {...(STATUS[row.status] || { variant: "secondary" })}>{row.status[0] + row.status.slice(1).toLowerCase()}</Badge>
              {row.status === "BOOKED" && cancelling !== row.appointmentId && (
                <Button variant="outline" size="sm" onClick={() => setCancelling(row.appointmentId)}>Cancel booking</Button>
              )}
              {cancelling === row.appointmentId && (
                <span className="grid justify-items-end gap-2 text-right">
                  <span className="text-sm text-muted-foreground">The slot will be released to other players.</span>
                  <span className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => setCancelling(null)}>Keep booking</Button>
                    <Button variant="destructive" size="sm" onClick={() => cancel(row.appointmentId)}>Cancel booking</Button>
                  </span>
                </span>
              )}
            </span>
          </article>
        ))}
      </div>
    </section>
  );
}
