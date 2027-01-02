"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { request } from "../../../lib/api";
import { useAuth } from "../../auth";
import { GymInfo, SignInPrompt } from "../shared";

export default function Gym() {
  const { gymId } = useParams();
  const { user, ready } = useAuth();
  const [gym, setGym] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    request(`/gyms/${gymId}`).then(setGym).catch((err) => setError(err.message));
  }, [user, gymId]);

  if (ready && !user) return <SignInPrompt />;

  return (
    <section className="pt-8">
      <p className="text-sm"><Link className="text-primary hover:underline" href="/">Choose another gym</Link></p>
      {error && <Alert variant="destructive" className="mt-4"><AlertDescription>{error}</AlertDescription></Alert>}
      {gym && <GymInfo gym={gym} />}
    </section>
  );
}
