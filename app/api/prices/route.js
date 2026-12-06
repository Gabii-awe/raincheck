import relay from "../../../lib/relay.cjs";
import { handle } from "../handler.js";

export const dynamic = "force-dynamic";

// Live pool prices for every market the keeper opened.
export async function GET() {
  return handle(() => relay.livePrices());
}
