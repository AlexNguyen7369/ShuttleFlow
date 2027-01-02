import "./globals.css";
import { AuthProvider } from "./auth";
import HelpChat from "./help-chat";
import Nav from "./nav";

export const metadata = {
  title: "ShuttleFlow",
  description: "Badminton court and coach booking",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-svh antialiased">
        <AuthProvider>
          <Nav />
          <main className="mx-auto w-full max-w-5xl px-4 pb-24">{children}</main>
          <HelpChat />
        </AuthProvider>
      </body>
    </html>
  );
}
