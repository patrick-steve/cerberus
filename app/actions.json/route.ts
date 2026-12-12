// Solana Actions discovery: a link to a lock page unfurls as a Blink in Action-aware clients.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
export const GET = () => Response.json({ rules: [{ pathPattern: "/lock/*", apiPath: "/api/actions/lock/*" }] }, { headers: CORS });
export const OPTIONS = () => new Response(null, { headers: CORS });
