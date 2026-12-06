// Measures how long the first call to the API takes after it has had no traffic
// (ticket 07). Calls /api/spike/ping through the Web origin, the path a demo visitor
// takes, so the time includes the Web proxy.
//
//   SPIKE_SECRET=... node scripts/measure-cold-start.mjs https://<web-domain> [runs] [idleMinutes]
//
// Defaults: 5 runs, 20 minutes of silence before each, which is a guess at how long
// Vercel keeps a function warm. The response says how long the process has lived, so
// a run that hit a warm instance is reported and does not count toward the median.
const PASS_LIMIT_SECONDS = 10;
const WARM_IF_UPTIME_OVER_SECONDS = 30;

const [baseUrl, runsArg = '5', idleArg = '20'] = process.argv.slice(2);
const secret = process.env.SPIKE_SECRET;
if (!baseUrl || !secret) {
  console.error('Usage: SPIKE_SECRET=... node scripts/measure-cold-start.mjs <web-origin> [runs] [idleMinutes]');
  process.exit(2);
}
const runs = Number(runsArg);
const idleMinutes = Number(idleArg);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function timeOnePing() {
  const started = performance.now();
  const response = await fetch(new URL('/api/spike/ping', baseUrl), {
    headers: { 'x-spike-secret': secret },
  });
  const seconds = (performance.now() - started) / 1000;
  if (!response.ok) throw new Error(`ping answered ${response.status}`);
  const { uptimeSeconds } = await response.json();
  return { seconds, uptimeSeconds };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const cold = [];
for (let run = 1; run <= runs; run++) {
  console.log(`Run ${run}/${runs}: waiting ${idleMinutes} min with no traffic...`);
  await sleep(idleMinutes * 60_000);
  const { seconds, uptimeSeconds } = await timeOnePing();
  const wasCold = uptimeSeconds <= WARM_IF_UPTIME_OVER_SECONDS;
  console.log(
    `  ${seconds.toFixed(2)}s, process age ${uptimeSeconds.toFixed(1)}s${wasCold ? '' : ' (WARM, not counted: wait longer)'}`,
  );
  if (wasCold) cold.push(seconds);
}

if (cold.length === 0) {
  console.error('No run reached a cold instance, so there is no result.');
  process.exit(1);
}
const result = median(cold);
const pass = cold.length === runs && result <= PASS_LIMIT_SECONDS;
console.log(`\nMedian of ${cold.length} cold runs: ${result.toFixed(2)}s (limit ${PASS_LIMIT_SECONDS}s) -> ${pass ? 'PASS' : 'FAIL'}`);
process.exit(pass ? 0 : 1);
