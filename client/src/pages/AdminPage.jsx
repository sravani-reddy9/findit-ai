import { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  Users,
  AlertCircle,
  Loader2,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ClipboardList,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  checkAdminAccess,
  fetchAdminAuditLogs,
  fetchAdminVerifications,
  submitAdminVerificationDecision,
} from '../services/api.js';

export default function AdminPage() {
  const { token } = useAuth();
  const [data, setData] = useState(null);
  const [verifications, setVerifications] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [reviewNotes, setReviewNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadAdminData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const [accessRes, verRes, auditRes] = await Promise.all([
        checkAdminAccess(token),
        fetchAdminVerifications(token),
        fetchAdminAuditLogs(token),
      ]);
      setData(accessRes);
      setVerifications(verRes.verifications || []);
      setAuditLogs(auditRes.logs || []);
    } catch (err) {
      setError(err.message || 'Failed to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  async function handleDecision(verificationId, decision) {
    setActingId(verificationId);
    setError('');
    setFeedback('');
    try {
      const note =
        (reviewNotes[verificationId] || '').trim() ||
        `Administrator decision: ${decision.replace(/_/g, ' ')}`;
      await submitAdminVerificationDecision(verificationId, { decision, note }, token);
      setFeedback(`Recorded admin decision (${decision}) for ${verificationId}.`);
      await loadAdminData();
    } catch (err) {
      setError(err.message || 'Could not apply admin decision.');
    } finally {
      setActingId('');
    }
  }

  return (
    <div className="min-h-screen bg-[#081028] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-white">Administrator Console</h1>
            <p className="text-sm text-slate-300">
              Review inconclusive verification cases, manage accounts, and inspect the audit trail.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="mt-8 flex items-center gap-2 text-slate-300" role="status">
            <Loader2 className="h-5 w-5 animate-spin text-blue-400" aria-hidden="true" />
            <span>Verifying admin permissions with backend...</span>
          </div>
        ) : error && !data ? (
          <div
            role="alert"
            className="mt-8 flex items-center gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-sm text-rose-200"
          >
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-200"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {feedback && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-sm text-emerald-200"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                <span>{feedback}</span>
              </div>
            )}

            <section className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl" aria-label="Verification review queue">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-lg font-bold">Ownership Verification Review Queue ({verifications.length})</h2>
                  <p className="text-xs text-slate-500">
                    Private ownership clues are kept hidden on the backend; review case summaries and evaluation reasoning below.
                  </p>
                </div>
              </div>

              {verifications.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No verification cases submitted yet.
                </p>
              ) : (
                <div className="mt-4 space-y-4">
                  {verifications.map((ver) => (
                    <article key={ver.verificationId} className="rounded-xl border border-slate-200 bg-[#f4f6fa] p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-bold uppercase text-blue-800">
                            {ver.status}
                          </span>
                          <span className="ml-2 text-xs font-semibold text-slate-600">
                            Match Confidence: {ver.confidenceScore}%
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">{ver.verificationId}</span>
                      </div>

                      <p className="mt-2 text-sm font-bold text-slate-900">
                        {ver.lostItem?.itemName || 'Lost Item'} ↔ {ver.foundItem?.itemName || 'Found Item'}
                      </p>

                      {ver.attemptHistory && ver.attemptHistory.length > 0 && (
                        <div className="mt-3 space-y-1.5 text-xs">
                          {ver.attemptHistory.map((att) => (
                            <div key={att.attemptNumber} className="rounded-lg bg-white p-2.5">
                              <span className="font-semibold">
                                Attempt #{att.attemptNumber}: {att.score}/100 ({att.verdict})
                              </span>
                              <p className="text-slate-600">{att.reasoning}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          aria-label={`Review note for ${ver.verificationId}`}
                          value={reviewNotes[ver.verificationId] || ''}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({
                              ...prev,
                              [ver.verificationId]: e.target.value,
                            }))
                          }
                          placeholder="Add admin audit note..."
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={actingId === ver.verificationId}
                            onClick={() => handleDecision(ver.verificationId, 'approve')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={actingId === ver.verificationId}
                            onClick={() => handleDecision(ver.verificationId, 'request_more_info')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Request More Info
                          </button>
                          <button
                            type="button"
                            disabled={actingId === ver.verificationId}
                            onClick={() => handleDecision(ver.verificationId, 'reject')}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Reject
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl" aria-label="Admin audit trail">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-4">
                <ClipboardList className="h-5 w-5 text-blue-600" aria-hidden="true" />
                <h2 className="text-lg font-bold">Admin Audit Trail ({auditLogs.length})</h2>
              </div>
              {auditLogs.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No admin review actions recorded yet.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 uppercase tracking-wider text-slate-500">
                        <th className="py-2 pr-4">Action</th>
                        <th className="py-2 pr-4">Admin</th>
                        <th className="py-2 pr-4">Target</th>
                        <th className="py-2 pr-4">Note</th>
                        <th className="py-2">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {auditLogs.map((log) => (
                        <tr key={log.auditId}>
                          <td className="py-2.5 pr-4 font-bold uppercase text-blue-700">{log.action}</td>
                          <td className="py-2.5 pr-4">{log.adminEmail}</td>
                          <td className="py-2.5 pr-4 font-mono">{log.targetId}</td>
                          <td className="py-2.5 pr-4">{log.note}</td>
                          <td className="py-2.5 text-slate-500">{new Date(log.timestamp).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-blue-600" aria-hidden="true" />
                  <h2 className="text-lg font-bold">Registered Accounts ({data.totalUsers})</h2>
                </div>
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                  RBAC Verified
                </span>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 pr-4">Name</th>
                      <th className="py-2.5 pr-4">Email</th>
                      <th className="py-2.5 pr-4">Role</th>
                      <th className="py-2.5">Provider</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.users.map((u) => (
                      <tr key={u.uid}>
                        <td className="py-3 pr-4 font-medium">{u.displayName}</td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600">{u.email}</td>
                        <td className="py-3 pr-4">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                              u.role === 'admin'
                                ? 'bg-blue-100 text-blue-700'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 text-xs text-slate-500">{u.authProvider}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
