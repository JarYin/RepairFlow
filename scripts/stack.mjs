// Starts and stops the API and the Web for local work, in the background.
//
//   pnpm stack:up     stop whatever holds ports 3000 and 4000, start both, and return
//                     when /api/health answers through the Web
//   pnpm stack:down   stop both
//
// Environment variables set when you run `stack:up` reach the API and the Web, so
// `SPIKE_ENABLED=true SPIKE_SECRET=x pnpm stack:up` turns the spike routes on.
// Logs go to .stack/api.log and .stack/web.log, which is where to look when start-up
// fails. Run `pnpm db:up` and `pnpm db:migrate` first.
//
// Each server is started with `node` on its own entry file, not through pnpm or a
// shell. A wrapper process can end while its server keeps running, which leaves a pid
// that neither the exit check nor stack:down can trust. The API runs without --watch
// because the watcher outlives the process that started it. Tested on Windows only.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const stateDir = join(root, '.stack');
const pidFile = join(stateDir, 'pids.json');
const isWindows = process.platform === 'win32';

function entry(appDir, specifier) {
  const fromApp = createRequire(join(root, appDir, 'package.json'));
  return fromApp.resolve(specifier);
}

const services = [
  {
    name: 'api',
    cwd: join(root, 'apps/api'),
    // No --watch: its watcher outlives the process that started it, so it leaks.
    args: [entry('apps/api', '@nestjs/cli/bin/nest.js'), 'start'],
    port: 4000,
    retry: false,
  },
  {
    name: 'web',
    cwd: join(root, 'apps/web'),
    args: [entry('apps/web', 'next/dist/bin/next'), 'dev', '-p', '3000'],
    port: 3000,
    // `next dev` 16.4.3 exits once on its first start to print an advisory and runs on
    // the second, so only the Web is started again.
    retry: true,
  },
];
const HEALTH_URL = 'http://localhost:3000/api/health';
const READY_TIMEOUT_MS = 120_000;
const STABLE_FOR_MS = 4_000;

// What the API needs, for local work only. A value already in the environment wins.
const LOCAL_ENV = {
  DATABASE_URL: 'postgres://app_tenant@127.0.0.1:5432/repairflow',
  JWT_SECRET: 'local-development-secret-not-for-production',
  WEB_ORIGIN: 'http://localhost:3000',
  // The tests sign up many Shops into this same local database.
  SIGNUP_LIMIT_PER_IP: '100000',
  SIGNUP_LIMIT_PER_DAY: '100000',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Ids of the processes listening on a TCP port, as a backstop for a lost pid. */
function listenerPids(port) {
  if (isWindows) {
    const { stdout } = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' });
    return stdout
      .split('\n')
      .map((line) => line.trim().split(/\s+/))
      .filter((cols) => cols[3] === 'LISTENING' && cols[1]?.endsWith(`:${port}`))
      .map((cols) => Number(cols[4]));
  }
  const { stdout } = spawnSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], {
    encoding: 'utf8',
  });
  return stdout.split('\n').filter(Boolean).map(Number);
}

function killTree(pid) {
  if (isWindows) {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    // The group is already gone.
  }
}

async function isHealthy() {
  try {
    const response = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    return false;
  }
}

// Each server runs under a supervisor: this script started again as `run <name>`. The
// supervisor is detached, so it outlives `stack:up` (a child that is not detached ends
// with its parent here), and on POSIX it leads its own process group for killTree. It
// starts the server as an ordinary child with the log file as its output, because a
// detached process gets no usable file handle for output on Windows. It lives exactly
// as long as the server does, so its pid says whether the server is up.
function start({ name }, logFlags) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'run', name, logFlags], {
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  });
  child.unref();
  return child.pid;
}

function supervise(name, logFlags) {
  const { cwd, args } = services.find((service) => service.name === name);
  const log = openSync(join(stateDir, `${name}.log`), logFlags);
  const server = spawn(process.execPath, args, {
    cwd,
    windowsHide: true,
    stdio: ['ignore', log, log],
    env: { ...LOCAL_ENV, ...process.env },
  });
  server.on('exit', (code) => process.exit(code ?? 1));
}

function savedPids() {
  try {
    return JSON.parse(readFileSync(pidFile, 'utf8'));
  } catch {
    return {};
  }
}

async function up() {
  if (Object.values(savedPids()).some(isRunning)) {
    console.error('The stack is already running. Run `pnpm stack:down` first.');
    process.exit(1);
  }
  mkdirSync(stateDir, { recursive: true });
  // Whatever holds the ports is a leftover from an earlier run, or a server of this
  // repo started by hand. Either way it would make the new one fail to bind.
  await freePorts(services);

  const pids = {};
  const retried = new Set();
  const save = () => writeFileSync(pidFile, JSON.stringify(pids));
  for (const service of services) pids[service.name] = start(service, 'w');
  save();
  console.log('Starting the API and the Web...');

  const deadline = Date.now() + READY_TIMEOUT_MS;
  let healthySince = null;
  while (Date.now() < deadline) {
    // `next dev` can answer for a moment and then exit, so one good answer is not
    // ready. Ready is a good answer that lasts, with both processes still alive.
    const allAlive = services.every(({ name }) => isRunning(pids[name]));
    if (allAlive && (await isHealthy())) {
      healthySince ??= Date.now();
      if (Date.now() - healthySince >= STABLE_FOR_MS) {
        console.log(`Ready: ${HEALTH_URL} answers. Logs are in .stack/. Stop with \`pnpm stack:down\`.`);
        return;
      }
    } else {
      healthySince = null;
    }
    for (const service of services) {
      if (isRunning(pids[service.name])) continue;
      if (!service.retry || retried.has(service.name)) {
        console.error(`The ${service.name} stopped. See .stack/${service.name}.log`);
        down();
        process.exit(1);
      }
      // The first attempt's output stays in the log ('a'). Its server can still hold
      // the port after the process we started has gone, and a second server cannot
      // bind to a port that is taken.
      retried.add(service.name);
      console.log(`The ${service.name} stopped before it was ready. Starting it once more...`);
      await freePorts([service]);
      pids[service.name] = start(service, 'a');
      save();
    }
    await sleep(500);
  }
  console.error(`Not ready after ${READY_TIMEOUT_MS / 1000}s. See .stack/api.log and .stack/web.log`);
  down();
  process.exit(1);
}

/** Kills whatever listens on these services' ports, and waits until the ports are free. */
async function freePorts(targets) {
  for (const { name, port } of targets) {
    for (const pid of listenerPids(port)) {
      console.log(`Freeing port ${port} (${name}): stopping process ${pid}`);
      killTree(pid);
    }
  }
  const deadline = Date.now() + 10_000;
  while (targets.some(({ port }) => listenerPids(port).length > 0)) {
    if (Date.now() > deadline) {
      console.error('A port is still taken after 10s. Stop that process by hand.');
      process.exit(1);
    }
    await sleep(250);
  }
}

function down() {
  const saved = Object.values(savedPids());
  const listeners = services.flatMap(({ port }) => listenerPids(port));
  const pids = new Set([...saved, ...listeners]);
  for (const pid of pids) killTree(pid);
  rmSync(pidFile, { force: true });
  console.log(pids.size ? 'Stopped.' : 'Nothing was running.');
}

const command = process.argv[2];
if (command === 'up') await up();
else if (command === 'down') down();
else if (command === 'run') supervise(process.argv[3], process.argv[4]);
else {
  console.error('Usage: node scripts/stack.mjs up|down');
  process.exit(2);
}
