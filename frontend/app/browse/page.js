"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { money, post, request, until, when } from "../../lib/api";
import { useAuth } from "../auth";

const PAGE_SIZE = 10; // the API pages 10 at a time with SQL LIMIT/OFFSET

export default function Browse() {
  const { user } = useAuth();
  const router = useRouter();
  const [filters, setFilters] = useState({ gymId: "", date: "" });
  const [applied, setApplied] = useState(null);
  const [gyms, setGyms] = useState([]);
  const [page, setPage] = useState(1);
  const [slots, setSlots] = useState([]);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(null);   // slot chosen, waiting for confirmation
  const [booked, setBooked] = useState(null);     // stored booking returned by the API
  const [bookingError, setBookingError] = useState("");
  const [open, setOpen] = useState(false);
  const opener = useRef(null); // the Book button that opened the dialog; focus returns to it on close

  const load = useCallback(async (pageNumber, current) => {
    const params = new URLSearchParams({ page: pageNumber });
    Object.entries(current).forEach(([key, value]) => { if (value) params.set(key, value); });
    try {
      setSlots(await request(`/slots?${params}`));
      setMessage("");
    } catch (error) {
      setMessage(error.message);
    }
  }, []);

  // A gym page links here with ?gymId=; read it once, then load. (window, not useSearchParams: no Suspense needed.)
  // `applied` is the filter set in force; the list reloads whenever it or the page changes.
  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.search).get("gymId") || "";
    const start = { gymId: /^[1-9]\d*$/.test(fromLink) ? fromLink : "", date: "" };
    setFilters(start);
    setApplied(start);
  }, []);
  useEffect(() => { if (applied) load(page, applied); }, [page, applied, load]);

  // The gym list needs a signed-in user; signed-out visitors browse all gyms unfiltered.
  useEffect(() => { if (user) request("/gyms").then(setGyms).catch(() => setGyms([])); }, [user]);

  function applyFilters(event) {
    event.preventDefault();
    setPage(1);
    setApplied({ ...filters });
  }

  function openBooking(slot) {
    if (!user) {
      router.push("/login");
      return;
    }
    setPending(slot);
    setBooked(null);
    setBookingError("");
    opener.current = document.activeElement;
    setOpen(true);
  }

  async function confirm() {
    try {
      setBooked(await post("/appointments", { slotId: pending.slotId }));
      load(page, applied);
    } catch (error) {
      // 409 means another player won the race for this slot.
      setBookingError(error.message);
      load(page, applied);
    }
  }

  const field = (key) => ({ value: filters[key], onChange: (e) => setFilters({ ...filters, [key]: e.target.value }) });

  const shown = booked || pending;

  return (
    <section className="pt-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Open court slots</h1>
        <form className="flex flex-wrap items-center gap-2" onSubmit={applyFilters}>
          <NativeSelect id="gym-filter" aria-label="Gym" {...field("gymId")}>
            <NativeSelectOption value="">All gyms</NativeSelectOption>
            {gyms.length === 0 && filters.gymId && <NativeSelectOption value={filters.gymId}>Selected gym</NativeSelectOption>}
            {gyms.map((gym) => <NativeSelectOption key={gym.gymId} value={gym.gymId}>{gym.name}</NativeSelectOption>)}
          </NativeSelect>
          <Input id="slot-date" type="date" aria-label="Date" className="w-auto" {...field("date")} />
          <Button type="submit" variant="outline">Show</Button>
        </form>
      </div>
      {message && <Alert variant="destructive" className="mb-4"><AlertDescription>{message}</AlertDescription></Alert>}
      <div className="divide-y border-y">
        {slots.length === 0 && !message && <p className="py-6 text-muted-foreground">No open slots match those filters.</p>}
        {slots.map((slot) => (
          <article className="grid gap-1 py-3 sm:grid-cols-[17rem_1fr_auto] sm:items-center sm:gap-6" key={slot.slotId}>
            <span className="font-medium tabular-nums">{when(slot.startTime)} – {until(slot.endTime)}</span>
            <span className="grid">
              <span className="font-medium">{slot.providerName}, {slot.gymName}</span>
              <span className="text-sm text-muted-foreground">{slot.serviceName}</span>
            </span>
            <span className="flex items-center justify-between gap-5">
              <span className="font-semibold tabular-nums">{money(slot.price)}</span>
              {user?.role !== "PROVIDER" && <Button onClick={() => openBooking(slot)}>Book</Button>}
            </span>
          </article>
        ))}
      </div>
      <div className="mt-6 flex items-center justify-center gap-4 text-sm">
        <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <span>Page {page}</span>
        <Button variant="outline" size="sm" disabled={slots.length < PAGE_SIZE} onClick={() => setPage(page + 1)}>Next</Button>
      </div>

      {/* Step 1 confirms the choice, step 2 shows the stored booking. */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false}
          onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus(); }}>
          {shown && (
            <DialogHeader>
              <DialogTitle>{booked ? "Booking confirmed" : "Confirm your booking"}</DialogTitle>
              <DialogDescription>{shown.providerName}, {shown.gymName}</DialogDescription>
            </DialogHeader>
          )}
          {shown && (
            <div className="grid gap-1">
              <p>{shown.serviceName}</p>
              <p className="tabular-nums">{when(shown.startTime)} – {until(shown.endTime)}</p>
              {booked
                ? <p>Confirmation number {booked.appointmentId}.</p>
                : <p className="font-semibold tabular-nums">{money(pending.price)}</p>}
            </div>
          )}
          {bookingError && <Alert variant="destructive"><AlertDescription>{bookingError}</AlertDescription></Alert>}
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Close</Button></DialogClose>
            {!booked && !bookingError && <Button onClick={confirm}>Confirm booking</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
