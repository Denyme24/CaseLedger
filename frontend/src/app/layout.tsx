import type { Metadata } from "next";
// Fonts are bundled with the app, so the UI looks the same with no internet.
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import GuidedTour from "@/components/GuidedTour";

export const metadata: Metadata = {
  title: "CaseLedger: verified citations for Indian case law",
  description:
    "Verified citation and outcome intelligence for Indian case law. Every cited precedent is checked against the Supreme Court judgment itself.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="bg-bg">
      <body className="bg-bg font-sans text-ink">
        <div className="min-h-screen flex flex-col bg-bg">
          <Navbar />
          <GuidedTour />
          <main className="flex-grow">{children}</main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
