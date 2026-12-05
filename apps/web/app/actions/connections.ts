'use server';

import { z } from 'zod';
import * as github from '@/lib/connections/github';
import * as connector from '@/lib/connections/connector';
import { safeError } from '@/lib/connections/http';
import { requireConnectionUser } from '@/lib/connections/auth';
import type { ActionResult, MachineInput } from '@/lib/connections/types';

async function action<T>(run: (userId: string) => Promise<T>): Promise<ActionResult<T>> {
  try { return { ok: true, data: await run(await requireConnectionUser()) }; }
  catch (error) { return { ok: false, error: safeError(error).error }; }
}

export async function connectGitHubAction(privateAccess: boolean) {
  return action(userId => github.beginGitHub(userId, z.boolean().parse(privateAccess)));
}
export async function checkGitHubAction() { return action(github.checkGitHub); }
export async function disconnectGitHubAction() { return action(github.disconnectGitHub); }
export async function listRepositoriesAction(page: number) { return action(userId => github.listRepositories(userId, page)); }
export async function saveRepositoriesAction(ids: number[]) { return action(userId => github.saveRepositories(userId, ids)); }
export async function inspectPairingAction(code: string) { return action(userId => connector.inspectPairing(userId, z.string().max(30).parse(code))); }
export async function approvePairingAction(code: string) { return action(userId => connector.approvePairing(userId, z.string().max(30).parse(code))); }
export async function saveMachineAction(input: MachineInput, id?: string) { return action(userId => connector.saveMachine(userId, input, id)); }
export async function deleteMachineAction(id: string) { return action(userId => connector.deleteMachine(userId, id)); }
export async function checkMachineAction(id: string) { return action(userId => connector.queueCheck(userId, id)); }
export async function revokeDeviceAction(id: string) { return action(userId => connector.revokeDevice(userId, id)); }
