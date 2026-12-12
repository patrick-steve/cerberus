import Link from "next/link";
import { redirect } from "next/navigation";
import { draftLock, Draft } from "@/lib/create";
import { storeGet, storePut } from "@/lib/store";
import { createDevnetLock, webLocksLastHour } from "@/lib/chain/createLock";
import { COPY } from "@/lib/copy";
import { agentAvailable, settingsFromWords, AgentSettings } from "@/lib/agent";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "Create a lock" };

const WEB_CAP = 5;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const yearAhead = () => new Date(Date.now() + 365 * 86400e3).toISOString().slice(0, 10);

async function createLock(form: FormData) {
  "use server";
  const hash = String(form.get("hash") ?? "");
  if (!/^[0-9a-f]{64}$/.test(hash)) redirect("/create?error=draft");
  const d = await storeGet<Draft & { at: number }>(`drafts/${hash}`);
  if (!d || Date.now() / 1000 - d.at > 1800) redirect("/create?error=stale");
  if ((await webLocksLastHour()) >= WEB_CAP) redirect("/create?error=busy");
  const r = await createDevnetLock(d.rule, {
    title: `${d.symbol ?? "Token"} lock`, token: d.symbol ?? d.rule.mint.slice(0, 6), watch: true, createdBy: "web",
    label: `Live rule on ${d.symbol ?? "this token"}, judged by the watcher on CoinGecko data. The lock holds a ${COPY.standInLabel}: no ${d.symbol ?? "real"} tokens move.${d.rule.hold_hours < 168 ? ` Demo setting: a ${d.rule.hold_hours}-hour hold window.` : ""}`,
    milestoneWords: d.rule.milestones.map((m: any) => `${m.x}× its average over the week before the lock`), pools: d.pools, team: d.team,
  });
  redirect(`/lock/${r.lock}?created=1`);
}

const ERR: Record<string, string> = {
  draft: "That draft wasn't found. Draft the lock again.",
  stale: "That draft is over 30 minutes old, so its start time and data are out of date. Draft it again.",
  busy: `${WEB_CAP} locks were already created from this page in the last hour, which is all the demo wallet allows. Try again later.`,
};

export default async function Create({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const mint = q.mint?.trim() ?? "";
  let ms = q.milestones ?? "2,4,8";
  let holdDays = q.hold ?? "7";
  let release = q.release ?? yearAhead();
  let team = q.team ?? "";
  const words = q.words?.trim() ?? "";
  const agentOn = agentAvailable();
  let agent: { settings: AgentSettings | null; note: string | null } | null = null;
  if (words && agentOn) {
    agent = await settingsFromWords(words, new Date().toISOString().slice(0, 10));
    if (agent.settings) {
      ms = agent.settings.milestones.join(",");
      holdDays = String(agent.settings.hold_days);
      release = agent.settings.release_date;
      team = [...new Set([...team.split(/[\s,]+/).filter(Boolean), ...agent.settings.team_wallets])].join("\n");
    }
  }
  let d: Draft | null = null;
  if ((q.draft || agent?.settings) && mint) {
    d = await draftLock({
      mint, milestones: ms.split(/[,\s]+/).filter(Boolean).map(Number), holdDays: Number(holdDays), releaseDate: release,
      teamWallets: team.split(/[\s,]+/).filter(Boolean),
    });
    if (d.hash) await storePut(`drafts/${d.hash}`, { ...d, at: Math.floor(Date.now() / 1000) });
  }
  return (
    <>
      <h1>Create a lock</h1>
      <p className="lede">Lock a slice of the team&rsquo;s tokens for each milestone. Before anything is signed, the checker reads it back in plain words and shows what it will and won&rsquo;t count.</p>
      {q.error && <p role="alert">{ERR[q.error] ?? "Something went wrong. Draft the lock again."}</p>}
      <form className="create" action="/create">
        <label>Describe the lock in your own words (optional)
          <textarea name="words" rows={3} defaultValue={words} disabled={!agentOn}
            placeholder="e.g. Three slices. Release one each time we hold double, then 4x, then 8x our launch-week average for two weeks. Anything left opens on 1 March 2028. Our wallets are …" />
          <span className="muted small" style={{ fontWeight: 400 }}>{agentOn ? "The agent turns this into the settings below. You check them before anything is created." : "The agent that reads plain words isn't switched on in this demo yet. Fill in the settings below."}</span>
        </label>
        <label>Token mint address<input type="text" name="mint" defaultValue={mint} required spellCheck={false} autoComplete="off" placeholder="the token's Solana mint address" /></label>
        <label>Milestones, as multiples of the token&rsquo;s average in the week before the lock<input type="text" name="milestones" defaultValue={ms} /></label>
        <label>How long each milestone must hold
          <select name="hold" defaultValue={holdDays}>
            <option value="7">7 days</option><option value="14">14 days</option><option value="3">3 days</option>
            <option value="1">1 day (demo setting)</option>
            {!["7", "14", "3", "1"].includes(holdDays) && <option value={holdDays}>{holdDays} days</option>}
          </select>
        </label>
        <label>Release date for anything not earned<input type="date" name="release" defaultValue={release} /></label>
        <label>Team wallets, one per line (optional: wallets that locked this token on Streamflow and the mint authority are added automatically)
          <textarea name="team" rows={3} defaultValue={team} spellCheck={false} />
        </label>
        <button className="button" type="submit" name="draft" value="1">Draft the lock</button>
      </form>

      {agent && (
        <div className="panel" aria-live="polite">
          {agent.note ? <p>{agent.note}</p> : agent.settings && (
            <>
              <h3>How the agent read your words</h3>
              <p>Milestones {agent.settings.milestones.map((x) => `${x}×`).join(", ")}; each must hold {agent.settings.hold_days} days; anything left opens on {agent.settings.release_date}{agent.settings.team_wallets.length ? `; ${agent.settings.team_wallets.length} team wallet${agent.settings.team_wallets.length > 1 ? "s" : ""}` : ""}. The settings above now match. Change any of them and draft again.</p>
              {agent.settings.assumptions.length > 0 && <><p><strong>It assumed:</strong></p><ul>{agent.settings.assumptions.map((a) => <li key={a}>{a}</li>)}</ul></>}
              {agent.settings.cannot_express.length > 0 && <><p><strong>A lock like this can&rsquo;t do:</strong></p><ul>{agent.settings.cannot_express.map((a) => <li key={a}>{a}</li>)}</ul></>}
            </>
          )}
        </div>
      )}

      {d && (
        <section aria-live="polite">
          {d.problems.length > 0 ? (
            <div className="panel"><h2>Fix these first</h2><ul>{d.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>
          ) : null}
          {d.rule && (
            <>
              <h2>What this lock does{d.symbol ? `, on ${d.symbol}` : ""}</h2>
              <ol className="readback">{d.readBack.map((s) => <li key={s}>{s}</li>)}</ol>

              {d.warnings.length > 0 && (
                <div className="panel warnings">
                  <h3>Before you lock</h3>
                  <ul>{d.warnings.map((w) => <li key={w.text} className={w.level}>{w.level === "stop" ? <strong>Serious: </strong> : null}{w.text}</li>)}</ul>
                </div>
              )}

              <h3>Markets</h3>
              <p>{d.pools.filter((p) => p.kept).length} of {d.pools.length} markets count.</p>
              <table className="log">
                <thead><tr><th>Market</th><th>Counted?</th><th>Why</th></tr></thead>
                <tbody>{d.pools.slice(0, 6).map((p) => (
                  <tr key={p.address}><td>{p.name} <span className="muted">on {p.dex}</span></td><td>{p.kept ? "Counted" : "Left out"}</td><td>{p.why}</td></tr>
                ))}</tbody>
              </table>
              {d.pools.length > 6 && <p className="muted small">{d.pools.length - 6} more markets are left out for the same reasons. The full list is on <Link href={`/token/${d.rule.mint}`}>the token&rsquo;s evidence page</Link>.</p>}

              <h3>Wallets that count as the team</h3>
              {d.team.length ? <ul>{d.team.map((t) => <li key={t.address}><a href={`https://solscan.io/account/${t.address}`}>{short(t.address)}</a>: {t.source}</li>)}</ul> : <p className="muted">None. Add the team&rsquo;s wallets above so buying they funded can be caught.</p>}

              {d.hash && (
                <>
                  <h3>The rule</h3>
                  <p className="muted small">Rule fingerprint {d.hash}, written into the lock. The full rule is published on the lock&rsquo;s page so anyone can re-run the checker on it.</p>
                  <details><summary>Show the rule</summary><pre className="rule">{JSON.stringify(d.rule, null, 2)}</pre></details>
                  <form action={createLock} className="actions">
                    <input type="hidden" name="hash" value={d.hash} />
                    <button className="button" type="submit">Create this lock on devnet</button>
                  </form>
                  <p className="muted small">On {COPY.devnetLabel}, the lock holds a {COPY.standInLabel}, one slice per milestone; the rule and its verdicts use the real token&rsquo;s CoinGecko data. The watcher starts checking it right away.</p>
                </>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
