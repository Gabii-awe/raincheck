import demo from "../../../../lib/demo.cjs";
import { handle, body } from "../../handler.js";

export const dynamic = "force-dynamic";

// Settle a closed keeper market from the weather data and return the proof.
// Safe for anyone to call: the outcome comes from the data, not the caller.
export async function POST(req) {
  const { market } = await body(req);
  return handle(() => demo.settle(market));
}
