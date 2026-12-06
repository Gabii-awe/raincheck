import Link from "next/link";
import { Inter_Tight, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { WalletProvider, WalletButton } from "./components/Wallet.jsx";

const sans = Inter_Tight({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-serif", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata = {
  title: "Raincheck — weather cover on Solana",
  description:
    "Buy cover against a dry week or a heat wave in Lilongwe, Harare and Lusaka. Priced by a market, settled from public weather data anyone can check.",
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#060b0a" };

function Logo() {
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8ff0c4" />
          <stop offset="1" stopColor="#3aa9ff" />
        </linearGradient>
      </defs>
      <path d="M16 3c4.5 6 9 10.6 9 15.5A9 9 0 0 1 7 18.5C7 13.6 11.5 9 16 3Z" fill="url(#lg)" />
      <path d="M11.5 19.5l3 3 6-6.5" fill="none" stroke="#06100c" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body>
        <WalletProvider>
        <header className="site-header">
          <div className="wrap header-row">
            <Link href="/" className="brand">
              <Logo />
              Raincheck
            </Link>
            <nav className="nav">
              <Link href="/#markets">Markets</Link>
              <Link href="/demo">
                <span className="nav-long">Watch it settle</span>
                <span className="nav-short">Demo</span>
              </Link>
              <Link href="/check" className="nav-check">
                Check a result
              </Link>
              <span className="net-pill">
                <i /> Devnet
              </span>
              <WalletButton />
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <div className="wrap footer-row">
            <span className="brand brand-sm">
              <Logo />
              Raincheck
            </span>
            <p>
              Devnet demo with test dollars (tUSD), no real money. Weather data from{" "}
              <a href="https://open-meteo.com" target="_blank" rel="noreferrer">
                Open-Meteo
              </a>
              . Prices from the PREDICT pm-AMM on Solana. Code on{" "}
              <a href="https://github.com/Gabii-awe/raincheck" target="_blank" rel="noreferrer">
                GitHub
              </a>
              .
            </p>
          </div>
        </footer>
        </WalletProvider>
      </body>
    </html>
  );
}
