"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "./auth";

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
    <header className="topbar">
      <Link className="brand" href="/">ShuttleFlow</Link>
      <nav>
        <Link href="/">Gyms</Link>
        <Link href="/browse">Court slots</Link>
        {user?.role !== "PROVIDER" && <Link href="/bookings">My bookings</Link>}
        {user?.role !== "CUSTOMER" && <Link href="/provider">Manage courts</Link>}
        <Link href="/assistant">Assistant</Link>
        {!user && <Link href="/login">Sign in</Link>}
      </nav>
      {user && <span className="muted small">{user.fullName}, {user.role === "PROVIDER" ? "gym manager" : "player"}</span>}
      {user && <button onClick={signOut}>Log out</button>}
    </header>
  );
}
