#!/usr/bin/env node
import { realpath, stat } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { parseOptions, connectorRequest } from './client.mjs';
import { runCheck } from './diagnostics.mjs';

const controller = new AbortController();
process.once('SIGINT', () => controller.abort());
process.once('SIGTERM', () => controller.abort());
const { signal } = controller;
const pause = milliseconds => delay(milliseconds, undefined, { signal });

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) {
    console.log(`What To Do Next connector — connection checks only

Run from the application repository (Node.js 20.3 or later):
  npm run connector -- --url http://localhost:3000 --allow /absolute/project
  npm run connector -- --url https://your-app.example --ssh dev:/srv/project

Repeat --allow and --ssh to approve additional folders. --name sets the device name.
SSH uses existing aliases and known host keys; remote checks require Python 3.10+.
Keep this process running. Ctrl-C stops it. Credentials are held in memory only;
restarting requires pairing again. Disconnect old pairings in Settings.
No private keys are uploaded. This release cannot edit files or run AI commands.`);
    return;
  }
  const grants = { local: [], ssh: options.ssh };
  for (const directory of options.local) {
    const root = await realpath(directory);
    if (!(await stat(root)).isDirectory()) throw new Error('--allow must name an existing directory.');
    grants.local.push(root);
  }
  const request = (operation, body = {}, token) => connectorRequest(options.url, operation, body, token, signal);
  const pairing = await request('pair', { name: options.name });
  if (!/^[A-F0-9]{4}(-[A-F0-9]{4}){2}$/.test(pairing.code) || !/^[\w-]{43}$/.test(pairing.deviceSecret)) {
    throw new Error('The application returned an invalid pairing response.');
  }
  console.log(`Open ${options.url}/space/settings?section=machines\nPair ${options.name} using code: ${pairing.code}\nThe code expires in five minutes. Only approve a code from your own terminal.`);
  const deadline = Date.now() + 300_000;
  let token;
  while (!signal.aborted && Date.now() < deadline) {
    await pause(5_000);
    const result = await request('poll', { deviceSecret: pairing.deviceSecret });
    if (result.status === 'paired' && /^[\w-]{43}$/.test(result.token)) { token = result.token; break; }
  }
  if (!token) throw new Error('Pairing timed out. Restart the connector to try again.');
  console.log('Paired. Add a project in Settings, then choose Test connection. Keep this terminal running.');
  let offline = false;
  while (!signal.aborted) {
    try {
      const { job } = await request('heartbeat', {}, token);
      if (offline) console.log('Connection restored.');
      offline = false;
      if (job) {
        if (typeof job.id !== 'string' || !/^[\da-f-]{36}$/i.test(job.id)) throw new Error('Invalid check identifier.');
        const result = await runCheck(job, grants, signal);
        try { await request('result', { id: job.id, result }, token); }
        catch (error) { if (error.status !== 409) throw error; }
        console.log(`Directory check: ${result}.`);
      }
    } catch (error) {
      if (signal.aborted) break;
      if (error.status === 401) throw error;
      if (!offline) console.log('Application unreachable. Retrying; pending checks may expire.');
      offline = true;
    }
    await pause(offline ? 15_000 : 5_000);
  }
}

main().catch(error => {
  if (!signal.aborted) {
    // Parse/permission errors are local; HTTP errors were sanitized in client.mjs.
    console.error(error.code === 'ENOENT' ? 'An allowed directory does not exist.' : error.message);
    process.exitCode = 1;
  }
});
