'use client';

import { useState, useSyncExternalStore } from 'react';
import { Copy, Laptop, Plus, Terminal, X } from 'lucide-react';
import { approvePairingAction, checkMachineAction, deleteMachineAction, inspectPairingAction, revokeDeviceAction, saveMachineAction } from '@/app/actions/connections';
import type { ConnectionSnapshot, MachineInput, MachineSummary } from '@/lib/connections/types';
import { useConnectionAction } from './useConnections';

const emptySubscribe = () => () => {};
const blank: MachineInput = { name: '', deviceId: '', kind: 'local', directory: '', host: '', isDefault: false };
const statusLabel: Record<MachineSummary['status'], string> = {
  unverified: 'Not tested', queued: 'Waiting for connector', checking: 'Checking…', ready: 'Verified', error: 'Check failed', expired: 'Check expired', disconnected: 'Disconnected',
};

export function MachinesSection({ data, refresh }: { data: ConnectionSnapshot; refresh: () => Promise<void> }) {
  const origin = useSyncExternalStore(emptySubscribe, () => window.location.origin, () => 'https://your-app.example');
  const { pending, error, notice, run } = useConnectionAction(refresh);
  const [code, setCode] = useState('');
  const [pairing, setPairing] = useState<{ name: string; code: string } | null>(null);
  const [editing, setEditing] = useState<string | null | undefined>(undefined);
  const [form, setForm] = useState<MachineInput>(blank);
  const [confirm, setConfirm] = useState<{ kind: 'device' | 'profile'; id: string; name: string } | null>(null);
  const [copied, setCopied] = useState('');
  const [setupKind, setSetupKind] = useState<'local' | 'ssh'>('local');
  const command = `npm run connector -- --url "${origin}" ${setupKind === 'local' ? '--allow "/absolute/project"' : '--ssh "dev:/srv/project"'}`;
  function edit(machine?: MachineSummary) {
    setEditing(machine?.id ?? null);
    setForm(machine ? { name: machine.name, deviceId: machine.deviceId, kind: machine.kind, directory: machine.directory, host: machine.host, isDefault: machine.isDefault }
      : { ...blank, deviceId: data.devices[0]?.id ?? '', isDefault: data.machines.length === 0 });
  }
  return <section className="st-section" aria-labelledby="st-machines">
    <div className="st-section-head"><div><h2 className="st-section-title" id="st-machines">Machines & SSH</h2>
      <p className="st-section-lede">Pair your computer, then choose the projects it can reach. SSH keys stay on your machine.</p></div></div>
    {error && <p className="st-feedback" role="alert">{error}</p>}
    {notice && <p className="st-feedback" role="status">{notice}</p>}

    <details className="st-setup" open={data.devices.length === 0 ? true : undefined}>
      <summary><Terminal size={16} aria-hidden /> Pair a connector</summary>
      <div className="st-setup-body">
        <p className="st-detail">In a terminal on your computer, open this app’s repository and run the connector with Node.js 20.3 or later. Replace the example directory with your project.</p>
        <fieldset className="st-inline-choice"><legend>Connection type</legend>
          <label><input type="radio" name="setup-kind" checked={setupKind === 'local'} onChange={() => setSetupKind('local')} /> Local folder</label>
          <label><input type="radio" name="setup-kind" checked={setupKind === 'ssh'} onChange={() => setSetupKind('ssh')} /> SSH host</label>
        </fieldset>
        <div className="st-command"><code>{command}</code><button type="button" aria-label="Copy connector command" onClick={async () => {
          try { await navigator.clipboard.writeText(command); setCopied('Command copied. Replace the example directory before running it.'); }
          catch { setCopied('Copy was unavailable. Select the command to copy it manually.'); }
        }}><Copy size={15} aria-hidden /></button></div>
        {copied && <p className="st-field-hint" role="status">{copied}</p>}
        <p className="st-field-hint">{setupKind === 'ssh' ? 'Use an existing SSH alias from your SSH config. The host needs Python 3.10+ and an already trusted host key.' : 'Repeat --allow to approve more directories. The connector only checks folders within those paths.'} Keep the terminal running. Restarting requires a new pairing.</p>
        <form className="st-pair-form" onSubmit={event => {
          event.preventDefault(); run(() => inspectPairingAction(code), result => setPairing({ ...result, code }));
        }}>
          <label className="st-field">Code from your terminal<input value={code} onChange={event => { setCode(event.target.value); setPairing(null); }} placeholder="ABCD-1234-EF56" autoComplete="off" spellCheck={false} maxLength={14} required disabled={pending} /></label>
          <button className="btn btn-outline btn-sm" disabled={pending || !code.trim()}>Find connector</button>
        </form>
        {pairing && <div className="st-note"><strong>Pair {pairing.name}?</strong><p>Only continue if this name and code match the connector you started. The code expires after five minutes.</p>
          <div className="st-actions"><button className="btn btn-primary btn-sm" disabled={pending} onClick={() => run(() => approvePairingAction(pairing.code), () => { setPairing(null); setCode(''); }, 'Pairing approved. Your connector will appear here within a few seconds.')}>Pair connector</button>
            <button className="btn btn-outline btn-sm" disabled={pending} onClick={() => setPairing(null)}>Cancel</button></div></div>}
      </div>
    </details>

    {data.devices.length > 0 && <div className="st-group"><h3 className="st-group-title">Paired connectors</h3><ul className="st-rows">
      {data.devices.map(device => <li className="st-row" key={device.id}>
        <div className="st-device-label"><Laptop size={17} aria-hidden /><div><p className="st-row-label">{device.name}</p><p className="st-row-hint">{device.online ? 'Online · available for connection checks' : 'Offline · start a connector and pair it again if it was stopped'}</p></div></div>
        <button className="st-text-button" disabled={pending} onClick={() => setConfirm({ kind: 'device', id: device.id, name: device.name })}>Disconnect</button>
      </li>)}
    </ul></div>}

    <div className="st-group">
      <div className="st-form-title"><h3 className="st-group-title">Project directories</h3><button className="btn btn-outline btn-sm" disabled={!data.devices.length || pending} onClick={() => edit()}><Plus size={14} aria-hidden /> Add project</button></div>
      {!data.machines.length && editing === undefined && <div className="st-empty"><p>No projects connected yet.</p><p>Pair a connector, then add a local directory or an SSH project.</p></div>}
      {editing !== undefined && <form className="st-profile-form" onSubmit={event => {
        event.preventDefault(); run(() => saveMachineAction(form, editing ?? undefined), () => setEditing(undefined), 'Project saved. Test its connection to verify access.');
      }}>
        <div className="st-form-title"><h4>{editing ? 'Edit project' : 'Add project'}</h4><button type="button" aria-label="Cancel project changes" disabled={pending} onClick={() => setEditing(undefined)}><X size={17} aria-hidden /></button></div>
        <fieldset disabled={pending} className="st-form-grid">
          <label className="st-field">Project name<input required maxLength={80} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="My application" /></label>
          <label className="st-field">Connector<select required value={form.deviceId} onChange={event => setForm({ ...form, deviceId: event.target.value })}><option value="" disabled>Choose a connector</option>{data.devices.map(device => <option key={device.id} value={device.id}>{device.name}{device.online ? '' : ' (offline)'}</option>)}</select></label>
          <label className="st-field">Location<select value={form.kind} onChange={event => setForm({ ...form, kind: event.target.value as MachineInput['kind'], host: '' })}><option value="local">Local folder</option><option value="ssh">SSH host</option></select></label>
          {form.kind === 'ssh' && <label className="st-field">SSH host alias<input required value={form.host} onChange={event => setForm({ ...form, host: event.target.value })} placeholder="dev-server" maxLength={100} spellCheck={false} /></label>}
          <label className="st-field st-field-wide">Absolute project directory<input required value={form.directory} onChange={event => setForm({ ...form, directory: event.target.value })} placeholder={form.kind === 'ssh' ? '/srv/project' : '/Users/you/projects/application'} maxLength={1024} spellCheck={false} /></label>
          <label className="st-checkbox st-field-wide"><input type="checkbox" checked={form.isDefault} onChange={event => setForm({ ...form, isDefault: event.target.checked })} /><span>Use as the default project</span></label>
        </fieldset>
        <p className="st-field-hint">The path must also be approved in the connector’s --allow or --ssh options. Saving a project does not grant broader machine access.</p>
        <div className="st-actions"><button className="btn btn-primary btn-sm" disabled={pending}>{pending ? 'Saving…' : 'Save project'}</button><button type="button" className="btn btn-outline btn-sm" disabled={pending} onClick={() => setEditing(undefined)}>Cancel</button></div>
      </form>}
      <ul className="st-projects">{data.machines.map(machine => <li className="st-project" key={machine.id}>
        <div className="st-form-title"><div><h4>{machine.name} {machine.isDefault && <span className="st-status">Default</span>}</h4><p className="st-field-hint">{machine.deviceName} · {machine.kind === 'ssh' ? `SSH: ${machine.host}` : 'Local folder'}</p></div><span className="st-status">{statusLabel[machine.status]}</span></div>
        <p className="st-path">{machine.directory}</p>
        {machine.message && <p className="st-field-hint">{machine.message}</p>}
        {machine.status === 'expired' && <p className="st-field-hint">The connector did not return a result in time. Check its terminal and test again.</p>}
        {machine.checkedAt && <p className="st-field-hint">Last checked {new Date(machine.checkedAt).toLocaleString()}</p>}
        {!machine.deviceOnline && machine.status !== 'disconnected' && <p className="st-field-hint">Connector offline. Checks resume when it is online.</p>}
        <div className="st-actions"><button className="btn btn-outline btn-sm" disabled={pending || !machine.deviceOnline || ['queued', 'checking', 'disconnected'].includes(machine.status)} onClick={() => run(() => checkMachineAction(machine.id), undefined, 'Connection check queued. Waiting for your connector…')}>Test connection</button>
          <button className="st-text-button" disabled={pending} onClick={() => edit(machine)}>Edit</button>
          <button className="st-text-button" disabled={pending} onClick={() => setConfirm({ kind: 'profile', id: machine.id, name: machine.name })}>Remove</button></div>
      </li>)}</ul>
    </div>
    {confirm && <div className="st-note" role="group" aria-label={confirm.kind === 'device' ? 'Disconnect connector' : 'Remove project'}>
      <strong>{confirm.kind === 'device' ? 'Disconnect' : 'Remove'} {confirm.name}?</strong>
      <p>{confirm.kind === 'device' ? 'This immediately revokes the connector’s credential. Its project profiles remain, but cannot run checks until you edit them to use a new connector.' : 'This removes the saved profile and its checks. Files on your computer or SSH host are not deleted.'}</p>
      <div className="st-actions"><button className="btn btn-outline btn-sm" disabled={pending} onClick={() => setConfirm(null)}>Cancel</button>
        <button className="btn btn-outline btn-sm st-destructive" disabled={pending} onClick={() => run(() => confirm.kind === 'device' ? revokeDeviceAction(confirm.id) : deleteMachineAction(confirm.id), () => { setConfirm(null); setEditing(undefined); }, confirm.kind === 'device' ? 'Connector disconnected.' : 'Project removed.')}>{confirm.kind === 'device' ? 'Disconnect connector' : 'Remove project'}</button></div>
    </div>}
    <p className="st-setup-scope">Connected for setup. This release checks project access; AI file edits and command execution are not available yet.</p>
  </section>;
}
