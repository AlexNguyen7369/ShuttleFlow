import Link from "next/link";

// Shared by the gym list and gym detail pages.
export const courtCount = (gym) =>
  gym.totalCourts == null ? "Court count not published" : `${gym.courtsApproximate ? "About " : ""}${gym.totalCourts} courts`;

export function SignInPrompt() {
  return (
    <section className="view">
      <p className="eyebrow">Partner gyms</p>
      <h2>Sign in to see partner gyms</h2>
      <p className="muted">Gym details, prices and contact information are shown to signed-in players.</p>
      <p><Link className="button" href="/login">Sign in</Link></p>
    </section>
  );
}
