import { parseArgs } from 'node:util';
import { hostname } from 'node:os';
import { isAbsolute } from 'node:path';

export function parseOptions(args) {
  const { values } = parseArgs({ args, options: {
    url: { type: 'string' }, name: { type: 'string', default: hostname() },
    allow: { type: 'string', multiple: true, default: [] },
    ssh: { type: 'string', multiple: true, default: [] }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return { help: true };
  if (!values.url) throw new Error('Pass --url with your What To Do Next application URL.');
  const url = new URL(values.url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw new Error('Use an HTTPS origin, or HTTP on localhost for development.');
  }
  if (!values.name.trim() || values.name.length > 80) throw new Error('Connector names must contain 1–80 characters.');
  for (const directory of values.allow) {
    if (!isAbsolute(directory) || /[\x00-\x1f\x7f]/.test(directory)) throw new Error('--allow requires an absolute directory.');
  }
  const ssh = values.ssh.map(value => {
    const split = value.indexOf(':');
    const host = value.slice(0, split), directory = value.slice(split + 1);
    if (split < 1 || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(host) || !directory.startsWith('/') || /[\x00-\x1f\x7f]/.test(directory)) {
      throw new Error('Use --ssh with an existing SSH alias and absolute directory: dev:/srv/project');
    }
    return { host, directory };
  });
  if (!values.allow.length && !ssh.length) throw new Error('Approve at least one directory with --allow or --ssh.');
  return { url: url.origin, name: values.name.trim(), local: values.allow, ssh };
}

export class ConnectorRequestError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function connectorRequest(origin, operation, body, token, signal) {
  const response = await fetch(`${origin}/api/connectors/${operation}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body), redirect: 'error',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    // Never print arbitrary HTTP bodies: proxies may include headers/secrets.
    throw new ConnectorRequestError(response.status === 401 ? 'Connector was disconnected. Pair it again.'
      : response.status === 410 ? 'Pairing expired or was already used. Restart the connector.'
      : response.status === 429 ? 'Too many requests. Wait a minute before pairing again.'
      : `Connection request failed (${response.status}). Check the application setup.`, response.status);
  }
  return response.json();
}
