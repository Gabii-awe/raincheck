import demo from "../../lib/demo.cjs";
import DemoClient from "./DemoClient.jsx";

export const dynamic = "force-dynamic";
export const metadata = { title: "Watch it settle — Raincheck" };

export default async function DemoPage() {
  let initial;
  try {
    initial = await demo.status();
  } catch {
    initial = { phase: "none", id: demo.DEMO_ID, town: "Lilongwe", start: "2026-11-23", end: "2026-11-29", threshold: 10, unit: "mm", type: "dry", historical: { p: 0.513 }, now: Math.floor(Date.now() / 1000) };
  }
  return (
    <div className="wrap demo-page">
      <section className="demo-hero">
        <p className="pill-eyebrow">
          <span className="live-dot" /> Live on Solana devnet
        </p>
        <h1>
          Watch a week settle. <em>In six minutes.</em>
        </h1>
        <p className="lede">
          Real cover is settled the Monday after the week ends. Here you can see the whole thing now: a market on a week that
          already happened, settled from the real rain data when the clock runs out.
        </p>
      </section>
      <DemoClient initial={initial} />
    </div>
  );
}
