import { z } from 'zod';

export const machineInput = z.object({
  name: z.string().trim().min(1, 'Give this project a name.').max(80),
  deviceId: z.string().uuid('Choose a paired connector.'),
  kind: z.enum(['local', 'ssh']),
  directory: z.string().trim().min(1).max(1024)
    .refine(value => !/[\x00-\x1f\x7f]/.test(value) && /^(\/|[A-Za-z]:[\\/])/.test(value), 'Use an absolute directory path without control characters.'),
  host: z.string().trim().max(100).default(''),
  isDefault: z.boolean().default(false),
}).superRefine((value, ctx) => {
  if (value.kind === 'ssh' && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(value.host)) {
    ctx.addIssue({ code: 'custom', path: ['host'], message: 'Use an existing SSH host alias, such as dev-server.' });
  }
  if (value.kind === 'ssh' && !value.directory.startsWith('/')) {
    ctx.addIssue({ code: 'custom', path: ['directory'], message: 'SSH directories must be absolute POSIX paths.' });
  }
  if (value.kind === 'local' && value.host) {
    ctx.addIssue({ code: 'custom', path: ['host'], message: 'Local projects do not need an SSH host.' });
  }
});

export type MachineInput = z.infer<typeof machineInput>;
export interface Repository { id: number; name: string; private: boolean; }
export interface GitHubSummary {
  login: string; scopes: string[]; repositories: Repository[];
  checkedAt: string | null; expiresAt: string | null;
  status: 'connected' | 'reconnect';
}
export interface DeviceSummary {
  id: string; name: string; lastSeenAt: string | null; online: boolean;
}
export interface MachineSummary extends MachineInput {
  id: string; deviceName: string; deviceOnline: boolean;
  status: 'unverified' | 'queued' | 'checking' | 'ready' | 'error' | 'expired' | 'disconnected';
  message: string | null; checkedAt: string | null;
}
export interface ConnectionSnapshot {
  github: GitHubSummary | null;
  githubSetup: string[];
  devices: DeviceSummary[];
  machines: MachineSummary[];
}
export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export interface CheckJob {
  id: string; kind: 'local' | 'ssh'; directory: string; host: string;
}
