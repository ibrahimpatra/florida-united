'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Play, RotateCcw, Sparkles, Pause, Zap, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'react-hot-toast';

interface Job { id: string; type: string; status: 'queued' | 'running' | 'done' | 'failed' | 'paused'; productId: string; productName: string; attempts: number; error?: string; result?: any; provider?: string; updatedAt: string }
const COLOR: Record<string, string> = { paused: 'badge-gray', queued: 'badge-blue', running: 'badge-yellow', done: 'badge-green', failed: 'badge-red' };

export default function AdminJobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [waiting, setWaiting] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState('all');
  const [cursors, setCursors] = useState<string[]>([]);   // cursor that opens each page we have visited (page 1 = none)
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const pageRef = useRef<{ filter: string; after?: string }>({ filter: 'all' });

  /** Loads one page (20 rows). Totals are fetched only when asked (first page, after an action): they cost a few reads. */
  const load = useCallback(async (opts: { filter?: string; after?: string; counts?: boolean } = {}) => {
    const f = opts.filter ?? pageRef.current.filter; const after = 'after' in opts ? opts.after : pageRef.current.after;
    pageRef.current = { filter: f, after };
    try {
      const qs = new URLSearchParams({ status: f }); if (after) qs.set('after', after); if (opts.counts !== false && !after) qs.set('counts', '1');
      const r = await fetch('/api/admin/jobs?' + qs, { cache: 'no-store' }); const d = await r.json();
      if (r.ok) { setJobs(d.jobs || []); setNext(d.next || null); if (d.counts) { setCounts(d.counts); setWaiting(Number(d.queued) || 0); setPaused(!!d.paused); } } else toast.error(d.error || 'Could not load jobs');
    } catch { toast.error('Could not load jobs'); }
    setLoading(false);
  }, []);
  const refresh = useCallback(() => { setCursors([]); return load({ after: undefined, counts: true }); }, [load]);
  const post = useCallback(async (body: any, quiet = false) => {
    if (busyRef.current) return; busyRef.current = true; setBusy(true);
    try {
      const r = await fetch('/api/admin/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) toast.error(d.error || 'Failed');
      else if (!quiet) toast.success(d.queued !== undefined ? `${d.queued} product(s) queued` : d.paused !== undefined && d.ran === undefined ? (d.paused ? 'Everything paused' : 'Running again') : d.changed !== undefined ? `${d.changed} job(s) updated` : d.ran !== undefined ? (d.paused ? 'Paused: nothing started' : `${d.ran} job(s) processed`) : 'Done');
    } catch { if (!quiet) toast.error('Request failed'); }
    busyRef.current = false; setBusy(false); refresh();
  }, [refresh]);

  useEffect(() => { load({ filter: 'all', after: undefined, counts: true }); }, [load]);
  // While this page is open, queued jobs are worked on automatically (Vercel Hobby has no always-on worker).
  useEffect(() => {
    // Only while jobs are waiting and nothing is paused, only while this tab is on screen, and no faster than every 30 s: every refresh is a database read.
    if (!waiting || paused) return;
    const t = setInterval(() => { if (!document.hidden) post({ action: 'run' }, true); }, 30000);
    return () => clearInterval(t);
  }, [waiting, paused, post]);

  const pick = (f: string) => { setFilter(f); setCursors([]); setLoading(true); load({ filter: f, after: undefined, counts: true }); };
  const goNext = () => { if (!next) return; setCursors(c => [...c, next]); setLoading(true); load({ after: next, counts: false }); };
  const goPrev = () => { const c = cursors.slice(0, -1); setCursors(c); setLoading(true); load({ after: c[c.length - 1], counts: !c.length }); };
  const page = cursors.length + 1;

  return (
    <div className="p-3 sm:p-4 lg:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 font-display">Background jobs</h1>
          <p className="text-gray-500 text-sm">When a product is saved without description, Arabic text, meta title, meta description or tags, the AI fills only the empty ones here.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => post({ action: 'queue-missing' })} disabled={busy} className="btn-secondary text-sm flex items-center gap-2"><Sparkles className="w-4 h-4" />Queue all products missing SEO</button>
          <button onClick={() => post({ action: 'run' })} disabled={busy} className="btn-primary text-sm flex items-center gap-2"><Play className="w-4 h-4" />{busy ? 'Working...' : 'Run queued jobs'}</button>
          <button onClick={() => post({ action: paused ? 'resume-all' : 'pause-all' })} disabled={busy} className={`text-sm flex items-center gap-2 ${paused ? 'btn-primary' : 'btn-secondary'}`}>{paused ? <><Play className="w-4 h-4" />Resume all</> : <><Pause className="w-4 h-4" />Pause all</>}</button>
          <button onClick={refresh} className="p-2 border border-gray-200 rounded-xl text-gray-600 hover:bg-gray-50" aria-label="Refresh"><RefreshCw className="w-4 h-4" /></button>
        </div>
      </div>
      {paused && <div className="mb-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm">Everything is paused: no job starts by itself (saves, daily cron, this page). Use "Run now" on a job for something urgent, or "Resume all".</div>}
      <div className="flex flex-wrap gap-2 mb-4 text-xs">
        {(['all', 'queued', 'running', 'paused', 'done', 'failed'] as const).map(s => (
          <button key={s} onClick={() => pick(s)} className={`badge ${s === 'all' ? 'badge-gray' : COLOR[s]} ${filter === s ? 'ring-2 ring-offset-1 ring-brand-400' : 'opacity-80'}`}>{s}{s !== 'all' ? `: ${counts[s] || 0}` : ''}</button>))}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-gray-500 text-xs"><th className="p-3">Product</th><th className="p-3">Status</th><th className="p-3">Result</th><th className="p-3">Updated</th><th className="p-3" /></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={5} className="p-4 text-center text-gray-400">Loading...</td></tr>
              : !jobs.length ? <tr><td colSpan={5} className="p-8 text-center text-gray-400">No jobs yet. They appear when you save a product with empty SEO fields.</td></tr>
              : jobs.map(j => (
                <tr key={j.id} className="border-t border-gray-100 align-top">
                  <td className="p-3 font-semibold text-gray-900">{j.productName || j.productId}<div className="text-xs font-normal text-gray-400">{j.type === 'images' ? 'Copy pictures' : j.type === 'fill' ? 'AI fill' : 'SEO text'}</div></td>
                  <td className="p-3"><span className={`badge ${COLOR[j.status]}`}>{j.status}</span>{j.attempts > 0 && <span className="ml-2 text-xs text-gray-400">try {j.attempts}</span>}</td>
                  <td className="p-3 text-gray-600 max-w-xs">
                    {j.result?.filled?.length ? <>Filled: {j.result.filled.join(', ')}{j.provider && <span className="text-xs text-gray-400"> via {j.provider}</span>}</> : null}
                    {j.error ? <div className="text-xs text-red-600 break-words">{j.error}</div> : null}
                  </td>
                  <td className="p-3 text-xs text-gray-500 whitespace-nowrap">{new Date(j.updatedAt).toLocaleString()}</td>
                  <td className="p-3 text-right">
                    <div className="flex flex-wrap justify-end gap-3">
                      {j.status === 'queued' && <button onClick={() => post({ action: 'pause', id: j.id })} disabled={busy} className="text-xs text-gray-600 hover:underline inline-flex items-center gap-1"><Pause className="w-3 h-3" />Pause</button>}
                      {j.status === 'paused' && <button onClick={() => post({ action: 'resume', id: j.id })} disabled={busy} className="text-xs text-gray-600 hover:underline inline-flex items-center gap-1"><Play className="w-3 h-3" />Resume</button>}
                      {j.status !== 'running' && <button onClick={() => post({ action: 'run-now', id: j.id })} disabled={busy} className="text-xs text-brand-600 hover:underline inline-flex items-center gap-1"><Zap className="w-3 h-3" />Run now</button>}
                    </div>
                  </td>
                </tr>))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between mt-3 text-sm text-gray-500">
        <button onClick={goPrev} disabled={page <= 1 || loading} className="btn-secondary text-sm flex items-center gap-1 disabled:opacity-40"><ChevronLeft className="w-4 h-4" />Previous</button>
        <span>Page {page}</span>
        <button onClick={goNext} disabled={!next || loading} className="btn-secondary text-sm flex items-center gap-1 disabled:opacity-40">Next<ChevronRight className="w-4 h-4" /></button>
      </div>
    </div>
  );
}
