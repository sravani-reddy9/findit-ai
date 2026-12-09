import { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  MapPin,
  Clock,
  Send,
  ShieldCheck,
  AlertCircle,
  Loader2,
  PackageCheck,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  fetchRecoveryByMatch,
  postRecoveryMessage,
  updateRecoveryStatus,
} from '../services/api.js';

export default function RecoveryPage() {
  const { matchId } = useParams();
  const { token } = useAuth();

  const [recovery, setRecovery] = useState(null);
  const [handoverLocation, setHandoverLocation] = useState('');
  const [handoverTime, setHandoverTime] = useState('');
  const [note, setNote] = useState('');
  const [messageText, setMessageText] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadRecovery = useCallback(async () => {
    if (!token || !matchId) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetchRecoveryByMatch(matchId, token);
      setRecovery(res.recovery);
    } catch (err) {
      setError(err.message || 'Unable to load recovery timeline.');
    } finally {
      setLoading(false);
    }
  }, [matchId, token]);

  useEffect(() => {
    loadRecovery();
  }, [loadRecovery]);

  async function handleAdvance(nextStatus, e) {
    if (e) e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await updateRecoveryStatus(
        matchId,
        {
          status: nextStatus,
          handoverLocation,
          handoverTime,
          note,
        },
        token
      );
      setRecovery(res.recovery);
      setNote('');
    } catch (err) {
      setError(err.message || 'Failed to update recovery status.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    if (!messageText.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await postRecoveryMessage(matchId, messageText.trim(), token);
      setRecovery(res.recovery);
      setMessageText('');
    } catch (err) {
      setError(err.message || 'Could not send message.');
    } finally {
      setSubmitting(false);
    }
  }

  const stages = recovery?.stages || [];
  const currentIdx = stages.findIndex((s) => s.key === recovery?.currentStatus);

  return (
    <div className="min-h-screen bg-[#081028] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
              <PackageCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-white">Recovery Tracking &amp; Safe Handover</h1>
              <p className="text-xs text-slate-300">
                Current stage: <span className="font-semibold text-blue-300">{recovery?.currentStatusLabel || '...'}</span>
              </p>
            </div>
          </div>

          <Link
            to="/dashboard"
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10"
          >
            Back to Dashboard
          </Link>
        </div>

        {loading ? (
          <div className="mt-10 flex items-center gap-2 text-sm text-slate-300" role="status">
            <Loader2 className="h-5 w-5 animate-spin text-blue-400" aria-hidden="true" />
            <span>Loading recovery workflow...</span>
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

            <section className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl" aria-label="Recovery progress stepper">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Recovery Lifecycle</h2>
              <ol className="mt-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {stages.map((stage, idx) => {
                  const completed = idx <= currentIdx;
                  return (
                    <li
                      key={stage.key}
                      className={`rounded-xl border p-3 text-xs ${
                        completed
                          ? 'border-blue-200 bg-blue-50 text-blue-900'
                          : 'border-slate-200 bg-[#f4f6fa] text-slate-500'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <CheckCircle2
                          className={`h-4 w-4 ${completed ? 'text-blue-600' : 'text-slate-300'}`}
                          aria-hidden="true"
                        />
                        <span>Step {idx + 1}</span>
                      </div>
                      <p className="mt-1.5 font-semibold">{stage.label}</p>
                    </li>
                  );
                })}
              </ol>
            </section>

            {['match_detected', 'verification_pending'].includes(recovery?.currentStatus) && (
              <section className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-6 text-sm text-amber-100">
                <p className="font-bold">Verification Required Before Handover</p>
                <p className="mt-1 text-xs text-amber-200">
                  Safe handover coordination unlocks automatically after ownership verification succeeds.
                </p>
                <Link
                  to={`/verifications/${matchId}`}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Go to Ownership Verification
                </Link>
              </section>
            )}

            {recovery?.currentStatus === 'ownership_verified' && (
              <form
                onSubmit={(e) => handleAdvance('handover_coordination', e)}
                className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl"
              >
                <h2 className="text-lg font-bold">Coordinate Safe Public Handover</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Choose a staffed public location (e.g., Campus Security Desk or Library Front Desk). Do not share
                  personal phone numbers, email addresses, or home addresses.
                </p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="handover-loc" className="block text-xs font-semibold text-slate-700">
                      Public Meetup Spot <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="handover-loc"
                      type="text"
                      required
                      value={handoverLocation}
                      onChange={(e) => setHandoverLocation(e.target.value)}
                      placeholder="e.g. Main Library Lost & Found Desk"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="handover-time" className="block text-xs font-semibold text-slate-700">
                      Proposed Time Window
                    </label>
                    <input
                      id="handover-time"
                      type="text"
                      value={handoverTime}
                      onChange={(e) => setHandoverTime(e.target.value)}
                      placeholder="e.g. Tomorrow 2:00 PM - 3:00 PM"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-4 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  Schedule Safe Handover
                </button>
              </form>
            )}

            {recovery?.handoverDetails && (
              <section className="rounded-2xl bg-[#f4f6fa] p-5 text-slate-900 shadow-md">
                <p className="flex items-center gap-2 text-sm font-bold">
                  <MapPin className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  Scheduled Handover Spot: {recovery.handoverDetails.location}
                </p>
                <p className="mt-1 flex items-center gap-2 text-xs text-slate-600">
                  <Clock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                  Window: {recovery.handoverDetails.scheduledWindow}
                </p>
              </section>
            )}

            {recovery?.currentStatus === 'handover_coordination' && (
              <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl">
                <h2 className="text-base font-bold">Confirm Item Handover</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Once the item has been physically handed over at the safe public location, mark it as returned.
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAdvance('item_returned')}
                  className="mt-4 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  Mark Item Returned
                </button>
              </div>
            )}

            {recovery?.currentStatus === 'item_returned' && (
              <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl">
                <h2 className="text-base font-bold">Finalize Recovery</h2>
                <p className="mt-1 text-xs text-slate-600">
                  Verified owner or administrator: confirm the item is safely back with its owner to close the case.
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAdvance('recovery_completed')}
                  className="mt-4 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  Confirm Recovery Completed
                </button>
              </div>
            )}

            {currentIdx >= 2 && (
              <section className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl" aria-label="Safe handover messages">
                <h2 className="text-base font-bold">Safe Handover Coordination Messages</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Personal phone numbers and email addresses are automatically blocked.
                </p>

                <div className="mt-4 max-h-60 space-y-2.5 overflow-y-auto rounded-xl bg-[#f4f6fa] p-4">
                  {(recovery.messages || []).length === 0 ? (
                    <p className="text-xs text-slate-500">No coordination messages yet.</p>
                  ) : (
                    recovery.messages.map((m) => (
                      <div key={m.messageId} className="rounded-lg bg-white p-3 text-xs shadow-sm">
                        <div className="flex items-center justify-between font-semibold">
                          <span>
                            {m.senderLabel} ({m.senderRole})
                          </span>
                          <span className="text-slate-400">{new Date(m.timestamp).toLocaleString()}</span>
                        </div>
                        <p className="mt-1 text-slate-700">{m.text}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    aria-label="Coordination message"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder="Coordinate meetup time at the public desk..."
                    className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Send
                  </button>
                </form>
              </section>
            )}

            <section className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl" aria-label="Auditable recovery timeline">
              <h2 className="text-base font-bold">Auditable Recovery Timeline</h2>
              <ol className="mt-4 space-y-3 border-l-2 border-blue-200 pl-4">
                {(recovery?.timeline || []).map((entry, idx) => (
                  <li key={idx} className="text-xs">
                    <p className="font-bold text-slate-900">{entry.label}</p>
                    <p className="mt-0.5 text-slate-600">{entry.note}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {new Date(entry.timestamp).toLocaleString()} • Actor: {entry.actorRole}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
