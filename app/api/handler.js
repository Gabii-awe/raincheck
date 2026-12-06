// Shared JSON handling for the relay routes: user mistakes come back as 400 with
// a plain message; anything else is logged and returned as 500.
export async function handle(fn) {
  try {
    return Response.json(await fn());
  } catch (err) {
    if (err.status === 400) return Response.json({ error: err.message }, { status: 400 });
    console.error(err);
    const msg = /429|Too Many/i.test(String(err.message)) ? "Solana devnet is busy, try again in a moment" : "Something went wrong on our side";
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function body(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}
