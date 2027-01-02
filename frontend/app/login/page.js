"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "../auth";

export default function Login() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [asProvider, setAsProvider] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      const user = await login(email, password, asProvider);
      setPassword("");
      router.push(user.role === "PROVIDER" ? "/provider" : "/");
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="mx-auto max-w-sm pt-14">
      <Card>
        <CardHeader><CardTitle><h1 className="text-xl font-semibold">Sign in</h1></CardTitle></CardHeader>
        <CardContent>
          <form className="grid gap-4" onSubmit={submit}>
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required autoComplete="username" value={email}
                onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" required autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="provider-login" checked={asProvider} onCheckedChange={(checked) => setAsProvider(checked === true)} />
              <Label htmlFor="provider-login" className="font-normal">I manage a gym</Label>
            </div>
            <Button type="submit" size="lg">Sign in</Button>
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
