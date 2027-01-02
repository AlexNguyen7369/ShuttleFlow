"use client";

import { Minus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { post } from "../lib/api";
import { useAuth } from "./auth";

const OPEN_EVENT = "shuttleflow:open-help";
/** Earlier lines sent with each question so follow-ups make sense; the server caps it too. */
const HISTORY_LINES = 6;

/**
 * An "assistant" link. Signed in, it goes to the booking assistant page; signed out, it opens the
 * help chat, because booking by chat needs an account.
 */
export function AssistantLink({ className, children }) {
  const { user } = useAuth();
  if (user) return <Link className={className} href="/assistant">{children}</Link>;
  return (
    <button type="button" className={`cursor-pointer text-left ${className ?? ""}`}
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      {children}
    </button>
  );
}

/** The help chat in the bottom right corner of every page. Answers general questions; no sign-in. */
export default function HelpChat() {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState([]);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [minimized, setMinimized] = useState(false); // after the first minimize, focus returns to the launcher
  const log = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    // Also when already open: the visitor pressed "Assistant" and must see something happen.
    const show = () => { setOpen(true); input.current?.focus(); };
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [lines, open, sending]);

  function minimize() {
    setMinimized(true);
    setOpen(false);
  }

  async function ask(event) {
    event.preventDefault();
    const text = question.trim();
    if (!text || sending) return;
    input.current?.focus(); // the Ask button is disabled while sending and would drop focus
    const history = lines.filter((line) => !line.failed).slice(-HISTORY_LINES).map((line) => ({ role: line.who, content: line.text }));
    setQuestion("");
    setLines((l) => [...l, { who: "user", text }]);
    setSending(true);
    try {
      const { answer } = await post("/ai/ask", { question: text, history });
      setLines((l) => [...l, { who: "assistant", text: answer }]);
    } catch (err) {
      // A failed exchange is shown but never sent back as conversation history.
      setLines((l) => [...l.slice(0, -1), { who: "user", text, failed: true }, { who: "assistant", text: err.message, failed: true }]);
    } finally {
      setSending(false);
    }
  }

  if (!open) {
    return (
      <Button className="fixed right-4 bottom-4 z-50 size-14 rounded-full shadow-lg" aria-label="Ask ShuttleFlow"
        title="Ask ShuttleFlow" aria-expanded={false} autoFocus={minimized} onClick={() => setOpen(true)}>
        <Sparkles className="size-6" aria-hidden="true" />
      </Button>
    );
  }

  return (
    <section aria-label="ShuttleFlow help chat" onKeyDown={(e) => e.key === "Escape" && minimize()}
      className="fixed right-4 bottom-4 z-50 grid w-[calc(100vw-2rem)] max-w-sm gap-3 rounded-xl border bg-card p-4 text-sm text-card-foreground shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Ask ShuttleFlow</h2>
        <Button variant="ghost" size="icon" aria-label="Minimize" title="Minimize" aria-expanded onClick={minimize}>
          <Minus aria-hidden="true" />
        </Button>
      </div>
      <div ref={log} role="log" aria-label="Conversation" tabIndex={0} className="h-72 max-h-[50svh] overflow-y-auto rounded-lg border p-3">
        <p className="text-muted-foreground">
          Ask about partner gyms, prices, booking or cancelling. To book by chat, sign in and open Assistant.
        </p>
        {lines.map((line, i) => (
          <p key={i} className={`my-2 whitespace-pre-wrap ${line.who === "user" ? "text-primary" : ""}`}>
            <span className="font-medium">{line.who === "user" ? "You" : "ShuttleFlow"}:</span> {line.text}
          </p>
        ))}
        {sending && <p className="text-muted-foreground">Thinking…</p>}
      </div>
      <form className="flex gap-2" onSubmit={ask}>
        <Input ref={input} autoFocus maxLength={500} required aria-label="Question" value={question}
          placeholder="e.g. Can I cancel a booking?" onChange={(e) => setQuestion(e.target.value)} />
        <Button type="submit" disabled={sending}>Ask</Button>
      </form>
    </section>
  );
}
