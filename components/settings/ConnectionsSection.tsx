'use client';

import { useState } from 'react';
import { ArrowUpRight, Check, RefreshCw } from 'lucide-react';
import { GitHubMark } from '@/components/auth/providers';
import { checkGitHubAction, connectGitHubAction, disconnectGitHubAction, listRepositoriesAction, saveRepositoriesAction } from '@/app/actions/connections';
import type { ConnectionSnapshot, Repository } from '@/lib/connections/types';
import { useConnectionAction } from './useConnections';

export function ConnectionsSection({ data, refresh, callback }: {
  data: ConnectionSnapshot; refresh: () => Promise<void>; callback?: string;
}) {
  const { pending, error, notice, run } = useConnectionAction(refresh);
  const [privateAccess, setPrivateAccess] = useState(false);
  const [repositories, setRepositories] = useState<Repository[] | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [filter, setFilter] = useState('');
  const github = data.github;
  const needsSetup = data.githubSetup.length > 0;
  function loadRepositories(nextPage = 1) {
    run(() => listRepositoriesAction(nextPage), result => {
      if (nextPage === 1) {
        setRepositories([...new Map([...(github?.repositories ?? []), ...result.repositories].map(repo => [repo.id, repo])).values()]);
        setSelected(github?.repositories.map(repo => repo.id) ?? []);
      } else setRepositories(previous => [...new Map([...(previous ?? []), ...result.repositories].map(repo => [repo.id, repo])).values()]);
      setHasMore(result.hasMore); setPage(nextPage);
    });
  }
  return <section className="st-section" aria-labelledby="st-connections">
    <div className="st-section-head">
      <div><h2 className="st-section-title" id="st-connections">Connections</h2>
        <p className="st-section-lede">Bring your projects into the workspace. Connect an account, then choose the repositories you want to use.</p></div>
    </div>
    {error && <p className="st-feedback" role="alert">{error}</p>}
    {notice && <p className="st-feedback" role="status">{notice}</p>}
    {!notice && callback === 'connected' && <p className="st-feedback" role="status">GitHub connected. Choose repositories to finish setup.</p>}
    {!notice && callback === 'cancelled' && <p className="st-feedback" role="status">GitHub authorization was cancelled. You can connect whenever you’re ready.</p>}
    {!notice && callback === 'failed' && <p className="st-feedback" role="alert">GitHub authorization could not finish. The link may have expired; try connecting again.</p>}

    <div className="st-connection">
      <div className="st-connection-heading">
        <div className="st-provider-icon"><GitHubMark width={22} height={22} aria-hidden /></div>
        <div className="st-grow"><h3>GitHub</h3><p>Repositories, issues, and pull requests.</p></div>
        <span className="st-status">{github ? github.status === 'connected' ? 'Connected' : 'Reconnect needed' : needsSetup ? 'Setup required' : 'Not connected'}</span>
      </div>
      {github ? <>
        <dl className="st-facts">
          <div><dt>Account</dt><dd><a href={`https://github.com/${encodeURIComponent(github.login)}`} target="_blank" rel="noreferrer">@{github.login} <ArrowUpRight size={12} aria-hidden /></a></dd></div>
          <div><dt>GitHub access</dt><dd>{github.scopes.includes('repo') ? 'Public and private repositories (GitHub repo scope)' : 'Public repositories and profile'}</dd></div>
          <div><dt>Last verified</dt><dd>{github.checkedAt ? new Date(github.checkedAt).toLocaleString() : 'Not verified'}</dd></div>
          <div><dt>Selected repositories</dt><dd>{github.repositories.length ? github.repositories.map(repo => repo.name).join(', ') : 'None selected'}</dd></div>
        </dl>
        <div className="st-actions">
          <button className="btn btn-outline btn-sm" disabled={pending || needsSetup || github.status !== 'connected'} onClick={() => loadRepositories()}>Choose repositories</button>
          <button className="btn btn-outline btn-sm" disabled={pending || needsSetup} onClick={() => run(checkGitHubAction, undefined, 'GitHub connection verified.')}><RefreshCw size={14} aria-hidden /> Test connection</button>
          <button className="st-text-button" disabled={pending} onClick={() => setConfirmDisconnect(true)}>Disconnect</button>
        </div>
      </> : <p className="st-detail">Keep the source material for your next action close to your roadmap.</p>}

      {needsSetup ? <div className="st-note">
        <strong>GitHub is not configured on this installation.</strong>
        <p>The person hosting this app needs to finish: {data.githubSetup.join(', ').toLowerCase()}. The repository’s <code>docs/CONNECTIONS.md</code> has the setup steps.</p>
      </div> : (!github || github.status === 'reconnect') && <div className="st-connect-form">
        <label className="st-checkbox"><input type="checkbox" checked={privateAccess} onChange={event => setPrivateAccess(event.target.checked)} disabled={pending} /><span>Include private repositories</span></label>
        <p className="st-field-hint">{privateAccess ? 'GitHub’s repo permission also grants write access. This release only verifies your account and repositories; it does not change them.' : 'Starts with your profile and public repositories. You can reconnect later to include private repositories.'}</p>
        <button className="btn btn-primary btn-sm" disabled={pending} onClick={() => run(() => connectGitHubAction(privateAccess), url => { window.location.assign(url); })}>
          {pending ? 'Connecting…' : github ? 'Reconnect GitHub' : 'Connect GitHub'} <ArrowUpRight size={14} aria-hidden />
        </button>
      </div>}

      {confirmDisconnect && <div className="st-note" role="group" aria-label="Disconnect GitHub">
        <strong>Disconnect @{github?.login}?</strong>
        <p>This removes this app’s saved token and repository choices. You can also revoke the grant in <a href="https://github.com/settings/applications" target="_blank" rel="noreferrer">GitHub’s authorized apps</a>.</p>
        <div className="st-actions"><button className="btn btn-outline btn-sm" disabled={pending} onClick={() => setConfirmDisconnect(false)}>Keep connection</button>
          <button className="btn btn-outline btn-sm st-destructive" disabled={pending} onClick={() => run(disconnectGitHubAction, () => { setConfirmDisconnect(false); setRepositories(null); }, 'GitHub disconnected from this app.')}>Disconnect GitHub</button></div>
      </div>}

      {repositories && github && <form className="st-repo-picker" onSubmit={event => {
        event.preventDefault(); run(() => saveRepositoriesAction(selected), () => setRepositories(null), 'Repository choices saved.');
      }}>
        <div className="st-form-title"><h4>Choose repositories</h4><span>{selected.length} of 50 selected</span></div>
        <label className="st-field">Filter loaded repositories<input type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Find a repository…" /></label>
        <div className="st-repo-list">
          {repositories.filter(repo => repo.name.toLowerCase().includes(filter.toLowerCase())).map(repo => <label className="st-checkbox st-repo" key={repo.id}>
            <input type="checkbox" checked={selected.includes(repo.id)} disabled={pending || (!selected.includes(repo.id) && selected.length >= 50)} onChange={event => setSelected(current => event.target.checked ? [...current, repo.id] : current.filter(id => id !== repo.id))} />
            <span>{repo.name}</span><small>{repo.private ? 'Private' : 'Public'}</small>
          </label>)}
          {!repositories.length && <p className="st-detail">No repositories available with this GitHub grant.</p>}
          {repositories.length > 0 && !repositories.some(repo => repo.name.toLowerCase().includes(filter.toLowerCase())) && <p className="st-detail">No loaded repositories match this filter.</p>}
        </div>
        {hasMore && <button className="st-text-button" type="button" disabled={pending} onClick={() => loadRepositories(page + 1)}>Load more repositories</button>}
        <p className="st-field-hint">These choices limit what this app will use. They do not narrow the permissions granted at GitHub.</p>
        <div className="st-actions"><button className="btn btn-primary btn-sm" disabled={pending}><Check size={14} aria-hidden /> Save selection</button><button className="btn btn-outline btn-sm" type="button" disabled={pending} onClick={() => setRepositories(null)}>Cancel</button></div>
      </form>}
    </div>
    <p className="st-setup-scope">Connections are readying your workspace. AI access to connected repositories and coding tools comes in the next stage; current agents do not use this data yet.</p>
  </section>;
}
