import type { Metadata } from "next";
import Link from "next/link";
import { Oswald, Geist_Mono, Roboto, Rubik_Mono_One } from "next/font/google";
import "./globals.css";

const oswald = Oswald({
  variable: "--font-oswald",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const roboto = Roboto({
  variable: "--font-roboto",
  weight: ["300", "400", "700", "900"],
  subsets: ["latin"],
});

const rubikMonoOne = Rubik_Mono_One({
  variable: "--font-rubik-mono-one",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "VSMK",
  description: "VSMK competitive leaderboard",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${oswald.variable} ${geistMono.variable} ${roboto.variable} ${rubikMonoOne.variable} dark h-full antialiased`}
    >
      <body className="flex min-h-full flex-col font-sans text-white">
        <div className="earth-content" aria-hidden="true">
          <div id="earth" />
        </div>
        <header className="site-foreground bg-[#222]">
          <nav className="mx-auto flex max-w-[1500px] items-center px-2 text-[1.2em]">
            <Link
              href="/leaderboard"
              className="!text-white px-3 py-3 no-underline"
            >
              VSMK
            </Link>
            <Link
              href="/leaderboard"
              className="!text-white px-3 py-3 no-underline transition-colors hover:!bg-[#09c]"
            >
              Leaderboard
            </Link>
            <Link
              href="/stats"
              className="!text-white px-3 py-3 no-underline transition-colors hover:!bg-[#09c]"
            >
              Stats
            </Link>
            <Link
              href="/seasons"
              className="!text-white px-3 py-3 no-underline transition-colors hover:!bg-[#09c]"
            >
              Seasons
            </Link>
            <Link
              href="/records"
              className="!text-white px-3 py-3 no-underline transition-colors hover:!bg-[#09c]"
            >
              Records
            </Link>
            <a
              href="https://discord.gg/eppyhCER33"
              target="_blank"
              rel="noopener noreferrer"
              className="!text-white flex items-center gap-2 px-3 py-3 no-underline transition-colors hover:!bg-[#09c]"
            >
              <svg
                aria-hidden="true"
                className="h-4 w-4 text-[#5865f2]"
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.08.08 0 0 0-.08.04 13.9 13.9 0 0 0-.61 1.25 18.3 18.3 0 0 0-5.48 0 12.7 12.7 0 0 0-.62-1.25.08.08 0 0 0-.08-.04 19.7 19.7 0 0 0-4.88 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .09-.03c.46-.63.87-1.3 1.22-1.99a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13c.13-.1.25-.19.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01c.12.1.25.2.37.29a.08.08 0 0 1-.01.13 12.3 12.3 0 0 1-1.87.89.08.08 0 0 0-.04.11c.36.7.77 1.36 1.23 1.99a.08.08 0 0 0 .08.03 19.8 19.8 0 0 0 6-3.03.08.08 0 0 0 .03-.05c.5-5.18-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.04ZM8.02 15.33c-1.18 0-2.16-1.09-2.16-2.42s.96-2.42 2.16-2.42c1.21 0 2.18 1.1 2.16 2.42 0 1.33-.96 2.42-2.16 2.42Zm7.98 0c-1.18 0-2.16-1.09-2.16-2.42s.96-2.42 2.16-2.42c1.21 0 2.18 1.1 2.16 2.42 0 1.33-.95 2.42-2.16 2.42Z" />
              </svg>
              Discord
            </a>
            <Link
              href="/admin"
              className="!text-white ml-auto px-3 py-3 no-underline transition-colors hover:!bg-[#09c]"
            >
              Admin
            </Link>
          </nav>
        </header>
        <main className="site-foreground mx-auto w-full max-w-[1500px] flex-1 px-4 py-8">
          {children}
        </main>
        <footer className="site-foreground border-t-2 border-[#555] bg-[#222] py-2 text-center text-xs text-zinc-400">
          VSMK, made by misete {"\u02da\u025a\u2661\u025e\u02da"}
        </footer>
      </body>
    </html>
  );
}
