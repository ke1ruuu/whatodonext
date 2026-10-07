import { access, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isAbsolute, relative, sep } from 'node:path';

const exec = promisify(execFile);
const alias = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const validDirectory = value => typeof value === 'string' && value.length <= 1024 && isAbsolute(value) && !/[\x00-\x1f\x7f]/.test(value);
const within = (root, target) => { const rel = relative(root, target); return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`); };

// This is the entire remote program. No shell or file-reading tool is exposed.
// Variable paths are a base64 JSON argument, never part of executable code.
const remoteCheck = `import base64,json,os,sys
try:
 p=json.loads(base64.b64decode(sys.argv[1]))
 target=os.path.realpath(p["directory"],strict=True)
 roots=[os.path.realpath(r,strict=True) for r in p["roots"]]
 allowed=any(os.path.commonpath([r,target])==r for r in roots)
 result="not_allowed" if not allowed else ("ok" if os.path.isdir(target) and os.access(target,os.R_OK|os.X_OK) else "missing")
except (OSError,ValueError,KeyError): result="missing"
print(result)`;

export function sshArguments(host, directory, roots) {
  if (!alias.test(host)) throw new Error('Invalid SSH alias.');
  const payload = Buffer.from(JSON.stringify({ directory, roots })).toString('base64');
  const fixedProgram = `'${remoteCheck.replaceAll("'", "'\\''")}'`;
  return ['-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ForwardAgent=no',
    '-o', 'ClearAllForwardings=yes', '-o', 'ConnectTimeout=10', host, `python3 -c ${fixedProgram} ${payload}`];
}

export async function runCheck(job, grants, signal) {
  if (!job || !['local', 'ssh'].includes(job.kind) || !validDirectory(job.directory)) return 'unsupported';
  if (job.kind === 'local') {
    try {
      const target = await realpath(job.directory);
      if (!grants.local.some(root => within(root, target))) return 'not_allowed';
      if (!(await stat(target)).isDirectory()) return 'missing';
      await access(target, constants.R_OK | constants.X_OK);
      return 'ok';
    } catch { return 'missing'; }
  }
  if (typeof job.host !== 'string' || !alias.test(job.host) || !job.directory.startsWith('/')) return 'unsupported';
  const roots = grants.ssh.filter(grant => grant.host === job.host).map(grant => grant.directory);
  if (!roots.length) return 'not_allowed';
  try {
    const { stdout } = await exec('ssh', sshArguments(job.host, job.directory, roots), {
      timeout: 20_000, maxBuffer: 8192, windowsHide: true, signal,
    });
    const result = stdout.trim();
    return ['ok', 'not_allowed', 'missing'].includes(result) ? result : 'ssh_failed';
  } catch (error) { return error.killed || error.name === 'AbortError' ? 'timeout' : 'ssh_failed'; }
}
