"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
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
  const dialog = useRef(null);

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
    dialog.current.showModal();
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

  return (
    <section className="view">
      <div className="section-head">
        <h1>Open court slots</h1>
        <form className="filters" onSubmit={applyFilters}>
          <select id="gym-filter" aria-label="Gym" {...field("gymId")}>
            <option value="">All gyms</option>
            {gyms.length === 0 && filters.gymId && <option value={filters.gymId}>Selected gym</option>}
            {gyms.map((gym) => <option key={gym.gymId} value={gym.gymId}>{gym.name}</option>)}
          </select>
          <input id="slot-date" type="date" aria-label="Date" {...field("date")} />
          <button className="button secondary compact">Show</button>
        </form>
      </div>
      <p className="muted">{message}</p>
      <div className="grid">
        {slots.length === 0 && !message && <p className="muted">No open slots match those filters.</p>}
        {slots.map((slot) => (
          <article key={slot.slotId}>
            <span className="when">{when(slot.startTime)} – {until(slot.endTime)}</span>
            <span className="what">
              <b>{slot.providerName}, {slot.gymName}</b>
              <span className="muted small">{slot.serviceName}</span>
            </span>
            <span className="act">
              <span className="price">{money(slot.price)}</span>
              {user?.role !== "PROVIDER" && <button className="button compact" onClick={() => openBooking(slot)}>Book</button>}
            </span>
          </article>
        ))}
      </div>
      <div className="pager">
        <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page}</span>
        <button disabled={slots.length < PAGE_SIZE} onClick={() => setPage(page + 1)}>Next</button>
      </div>

      {/* Step 1 confirms the choice, step 2 shows the stored booking. */}
      <dialog ref={dialog}>
        {pending && !booked && (
          <div>
            
            <h3>Confirm your booking</h3>
            <p>{pending.providerName}, {pending.gymName}<br />{pending.serviceName}<br />
              <span className="when">{when(pending.startTime)} – {until(pending.endTime)}</span></p>
            <p className="price">{money(pending.price)}</p>
          </div>
        )}
        {booked && (
          <div>
            
            <h3>Booking confirmed</h3>
            <p>{booked.providerName}, {booked.gymName}<br />{booked.serviceName}<br />
              <span className="when">{when(booked.startTime)} – {until(booked.endTime)}</span></p>
            <p>Confirmation number {booked.appointmentId}.</p>
          </div>
        )}
        <p className="error" role="alert">{bookingError}</p>
        <div className="dialog-actions">
          <button type="button" onClick={() => dialog.current.close()}>Close</button>
          {!booked && !bookingError && <button className="button" type="button" onClick={confirm}>Confirm booking</button>}
        </div>
      </dialog>
    </section>
  );
}
