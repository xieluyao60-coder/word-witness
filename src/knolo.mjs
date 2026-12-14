import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const pack = join(root, 'evidence');
export const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
export const save = (path, data) => writeFile(path, JSON.stringify(data, null, 2) + '\n');
export const digest = (data) => createHash('sha256').update(data).digest('hex');
const entry = {
  box: 'box/bin/knolo-box.mjs',
  mcp: 'mcp/bin/knolo-mcp.mjs',
  cli: 'cli/bin/knolo.mjs',
};
const bin = (name) => join(root, 'node_modules', '@knolo', entry[name]);

// No ambient agent history, account, audit directory or inherited tool tokens.
export async function isolated(run) {
  const home = await mkdtemp(join(tmpdir(), 'word-witness-'));
  try {
    const env = {
      HOME: home,
      USERPROFILE: home,
      TMPDIR: home,
      TEMP: home,
      TMP: home,
      LANG: 'en_US.UTF-8',
      TZ: 'UTC',
    };
    if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
    const opts = { cwd: home, env, windowsHide: true };
    const call = (name, ...args) =>
      execFileSync(process.execPath, [bin(name), ...args], {
        ...opts,
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
        timeout: 30000,
        maxBuffer: 2 ** 22,
      });
    await mkdir(join(home, 'audit'));
    return await run({ home, call, opts });
  } finally {
    await rm(home, { recursive: true, force: true, maxRetries: 3 });
  }
}

// Small sequential stdio client. No shell invocation or network listener.
export async function withServer({ home, opts }, use) {
  const child = spawn(process.execPath, [bin('mcp'), '--config', join(home, 'mount.json')], {
    ...opts,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '',
    id = 0;
  child.stderr.setEncoding('utf8').on('data', (s) => {
    stderr = (stderr + s).slice(-2000);
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const stream = lines[Symbol.asyncIterator]();
  const send = (msg) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  const closed = once(child, 'close');
  async function request(method, params) {
    const requestId = ++id;
    const timeout = setTimeout(() => child.kill(), 15000);
    try {
      send({ id: requestId, method, params });
      for (;;) {
        const { value, done } = await stream.next();
        if (done) throw new Error('MCP transport ended before ' + method + ' ' + stderr);
        const msg = JSON.parse(value);
        if (msg.id !== requestId) continue;
        if (msg.error || msg.result?.isError)
          throw new Error(JSON.stringify(msg.error ?? msg.result.content));
        return msg.result;
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  try {
    const info = await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'word-witness', version: '1.0.0' },
    });
    if (info.serverInfo?.name !== 'knolo' || info.protocolVersion !== '2025-11-25')
      throw new Error('unexpected MCP handshake');
    send({ method: 'notifications/initialized' });
    return await use(
      async (name, args) =>
        (await request('tools/call', { name, arguments: args })).structuredContent,
    );
  } finally {
    child.stdin.end();
    const ended = await Promise.race([closed, delay(1500, null, { ref: false })]);
    if (!ended) {
      child.kill();
      await closed;
    }
    lines.close();
  }
}
