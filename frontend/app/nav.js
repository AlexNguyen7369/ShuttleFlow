"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAuth } from "./auth";
import { AssistantLink } from "./help-chat";

const link = "text-muted-foreground hover:text-foreground";

export default function Nav() {
  const { user, logout } = useAuth();
  const router = useRouter();

  async function signOut() {
    try {
      await logout();
    } catch {
      // logout() already cleared the user; nothing more to show
    }
    router.push("/");
  }

  return (
    <header className="border-b">
      <div className="mx-auto flex min-h-14 w-full max-w-5xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 text-sm">
        <Link className="mr-auto text-base font-semibold" href="/">ShuttleFlow</Link>
        <nav className="flex flex-wrap gap-x-5 gap-y-1">
          {/* Signed out, the bar offers only the help chat and sign-in. */}
          {user && <Link className={link} href="/">Gyms</Link>}
          {user && <Link className={link} href="/browse">Court slots</Link>}
          {user?.role === "CUSTOMER" && <Link className={link} href="/bookings">My bookings</Link>}
          {user?.role === "PROVIDER" && <Link className={link} href="/provider">Manage courts</Link>}
          <AssistantLink className={link}>Assistant</AssistantLink>
        </nav>
        {!user && <Button asChild size="sm"><Link href="/login">Sign in</Link></Button>}
        {user && <span className="text-muted-foreground">{user.fullName}, {user.role === "PROVIDER" ? "gym manager" : "player"}</span>}
        {user && <Button variant="outline" size="sm" onClick={signOut}>Log out</Button>}
      </div>
    </header>
  );
}
