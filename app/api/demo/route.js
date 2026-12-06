import demo from "../../../lib/demo.cjs";
import { handle } from "../handler.js";

export const dynamic = "force-dynamic";

// The shared demo market: none, open (with its clock), closed, or settled.
export async function GET() {
  return handle(() => demo.status());
}

// Open a demo market if none is running.
export async function POST() {
  return handle(() => demo.start());
}
