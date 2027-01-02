"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { post } from "../../lib/api";
import { useAuth } from "../auth";

export default function Assistant() {
  const { user } = useAuth();
  const [lines, setLines] = useState([]);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(null);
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

  async function ask(event) {
    event.preventDefault();
    setAnswer({ text: "Thinking…", sources: [] });
    try {
      const result = await post("/ai/ask", { question });
      setAnswer({ text: result.answer, sources: result.sources });
    } catch (err) {
      setAnswer({ text: err.status === 401 ? "Please sign in to ask a question." : err.message, sources: [] });
    }
  }

  return (
    <section className="pt-10">
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Book by chat or ask a question</h1>
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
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
        <Card>
          <CardHeader><CardTitle><h2>Ask about our policies</h2></CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <form className="flex gap-2" onSubmit={ask}>
              <Input id="ask-input" maxLength={500} required aria-label="Question" value={question}
                placeholder="e.g. Can I cancel a booking?" onChange={(e) => setQuestion(e.target.value)} />
              <Button type="submit">Ask</Button>
            </form>
            {answer && <p className="whitespace-pre-wrap">{answer.text}</p>}
            {answer?.sources?.length > 0 && <p className="text-muted-foreground">Sources: {answer.sources.join(", ")}</p>}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
