"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { post } from "../../lib/api";
import { useAuth } from "../auth";
import { SignInPrompt } from "../gyms/shared";

// The booking assistant, for signed-in users. General questions go to the help chat (help-chat.js).
export default function Assistant() {
  const { user, ready } = useAuth();
  const [lines, setLines] = useState([]);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const log = useRef(null);

  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [lines]);

  async function sendChat(event) {
    event.preventDefault();
    const text = message.trim();
    if (!text) return;
    if (user?.role !== "CUSTOMER") {
      setLines((l) => [...l, { who: "assistant", text: "Please sign in with a customer account to book by chat." }]);
      return;
    }
    setMessage("");
    setLines((l) => [...l, { who: "user", text }]);
    setSending(true);
    try {
      const { reply } = await post("/ai/chat", { message: text });
      setLines((l) => [...l, { who: "assistant", text: reply }]);
    } catch (err) {
      setLines((l) => [...l, { who: "assistant", text: err.message }]);
    } finally {
      setSending(false);
    }
  }

  if (!ready) return null;
  if (!user) {
    return <SignInPrompt title="Sign in to book by chat"
      text="The booking assistant works on your own bookings, so it needs an account. For general questions, use the round sparkle button in the corner." />;
  }

  return (
    <section className="mx-auto max-w-2xl pt-10">
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Book by chat</h1>
      <Card>
        <CardHeader>
          <CardTitle><h2>Booking assistant</h2></CardTitle>
          <CardDescription>Customers only. It always asks you to confirm before it books or cancels.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div ref={log} className="h-80 overflow-y-auto rounded-lg border p-3" aria-live="polite">
            {lines.map((line, i) => (
              <p key={i} className={`my-2 whitespace-pre-wrap ${line.who === "user" ? "text-primary" : ""}`}>
                <span className="font-medium">{line.who === "user" ? "You" : "Assistant"}:</span> {line.text}
              </p>
            ))}
            {sending && <p className="text-muted-foreground">Assistant is typing…</p>}
          </div>
          <form className="flex gap-2" onSubmit={sendChat}>
            <Input id="chat-input" maxLength={1000} required aria-label="Message" value={message}
              placeholder="e.g. Book the earliest open court this week" onChange={(e) => setMessage(e.target.value)} />
            <Button type="submit" disabled={sending}>Send</Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
