import relay from "../../../lib/relay.cjs";
import { handle, body } from "../handler.js";

export const dynamic = "force-dynamic";

// Builds a claim transaction for a settled market, fee paid by the keeper.
export async function POST(req) {
  const { owner, market } = await body(req);
  return handle(() => relay.buildClaim({ owner, market }));
}
