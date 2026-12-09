import { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ShieldCheck,
  Lock,
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  fetchMatchById,
  fetchVerificationByMatch,
  submitVerificationAnswers,
} from '../services/api.js';

const STATUS_BADGES = {
  pending: { label: 'Pending Answers', cls: 'bg-amber-100 text-amber-800' },
  in_progress: { label: 'In Progress (Retry Available)', cls: 'bg-blue-100 text-blue-800' },
  verified: { label: 'Ownership Verified', cls: 'bg-emerald-100 text-emerald-800' },
  needs_manual_review: { label: 'Pending Admin Review', cls: 'bg-purple-100 text-purple-800' },
  rejected: { label: 'Verification Rejected', cls: 'bg-rose-100 text-rose-800' },
};

export default function VerificationPage() {
  const { matchId } = useParams();
  const { token } = useAuth();

  const [match, setMatch] = useState(null);
  const [verification, setVerification] = useState(null);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    if (!token || !matchId) return;
    setLoading(true);
    setError('');
    try {
      const [matchRes, verRes] = await Promise.all([
        fetchMatchById(matchId, token),
        fetchVerificationByMatch(matchId, token),
      ]);
      setMatch(matchRes.match);
      setVerification(verRes.verification);
    } catch (err) {
      setError(err.message || 'Could not load ownership verification.');
    } finally {
      setLoading(false);
    }
  }, [matchId, token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await submitVerificationAnswers(matchId, answers, token);
      setVerification(res.verification);
    } catch (err) {
      setError(err.message || 'Verification submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const badge = STATUS_BADGES[verification?.status] || STATUS_BADGES.pending;
  const canAnswer =
    verification?.viewerRole === 'claimant' &&
    ['pending', 'in_progress'].includes(verification?.status) &&
    verification?.remainingAttempts > 0;

  return (
    <div className="min-h-screen bg-[#081028] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-white">Ownership Verification</h1>
              <p className="text-xs text-slate-300">
                Match confidence never confirms ownership automatically. Private clue verification is required.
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
            <span>Loading verification challenge...</span>
          </div>
        ) : error && !verification ? (
          <div
            role="alert"
            className="mt-8 flex items-center gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-5 text-sm text-rose-200"
          >
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : (
          <div className="mt-8 space-y-6">
            {match && (
              <section className="rounded-2xl bg-[#0f1b3d] p-5 border border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-slate-400">Matched Pair</p>
                    <p className="mt-1 text-base font-bold text-white">
                      {match.lostItem?.itemName} ↔ {match.foundItem?.itemName}
                    </p>
                  </div>
                  <span className="rounded-full bg-blue-500/20 px-3 py-1 text-xs font-bold text-blue-200">
                    {match.confidenceScore}% Match Score
                  </span>
                </div>
              </section>
            )}

            <section className="rounded-2xl bg-white p-8 text-slate-900 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${badge.cls}`}>
                    {badge.label}
                  </span>
                  <span className="text-xs text-slate-500">
                    Attempts: {verification.attemptsCount} / {verification.maxAttempts}
                  </span>
                </div>

                {verification.source && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                    <Sparkles className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                    {verification.isSimulated ? 'DEMO (Simulated)' : 'Gemini AI'}
                  </span>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {verification.viewerRole === 'finder' ? (
                <div className="mt-6 rounded-xl border border-blue-200 bg-[#f4f6fa] p-6">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Lock className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    Finder Confidentiality Protection
                  </div>
                  <p className="mt-2 text-sm text-slate-600">{verification.notice}</p>
                  {verification.status === 'verified' && (
                    <Link
                      to={`/recoveries/${matchId}`}
                      className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                    >
                      Proceed to Handover Coordination <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              ) : (
                <>
                  {verification.status === 'verified' && (
                    <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
                      <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                        Ownership Confirmed!
                      </div>
                      <p className="mt-1 text-xs text-emerald-800">
                        You can now coordinate a safe public handover and track recovery progress.
                      </p>
                      <Link
                        to={`/recoveries/${matchId}`}
                        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        Open Recovery Tracking <ArrowRight className="h-4 w-4" />
                      </Link>
                    </div>
                  )}

                  {verification.status === 'needs_manual_review' && (
                    <div className="mt-6 rounded-xl border border-purple-200 bg-purple-50 p-5">
                      <div className="flex items-center gap-2 text-sm font-bold text-purple-900">
                        <Clock className="h-5 w-5 text-purple-600" aria-hidden="true" />
                        Queued for Administrator Review
                      </div>
                      <p className="mt-1 text-xs text-purple-800">
                        Automated scoring was inconclusive. An administrator will review your verification attempt shortly.
                      </p>
                    </div>
                  )}

                  {verification.adminReviewNote && (
                    <div className="mt-4 rounded-xl bg-[#f4f6fa] p-4 text-xs text-slate-700">
                      <span className="font-bold">Admin Review Note:</span> {verification.adminReviewNote}
                    </div>
                  )}

                  {canAnswer && (
                    <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                      <div className="rounded-xl bg-blue-50 p-4 text-xs text-blue-900">
                        <p className="flex items-center gap-1.5 font-semibold">
                          <Lock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                          Answer using details only the true owner knows
                        </p>
                        <p className="mt-1 text-blue-800">
                          Generic descriptions already visible publicly will not pass verification.
                        </p>
                      </div>

                      {(verification.questions || []).map((q, idx) => (
                        <div key={q.id}>
                          <label htmlFor={`ver-q-${q.id}`} className="block text-sm font-semibold text-slate-800">
                            Question {idx + 1}: {q.prompt}
                          </label>
                          <textarea
                            id={`ver-q-${q.id}`}
                            required
                            rows={2}
                            value={answers[q.id] || ''}
                            onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                            placeholder="Enter your specific answer..."
                            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      ))}

                      <button
                        type="submit"
                        disabled={submitting}
                        className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
                      >
                        {submitting ? 'Evaluating Answers...' : 'Submit Verification Answers'}
                      </button>
                    </form>
                  )}

                  {verification.attemptHistory && verification.attemptHistory.length > 0 && (
                    <div className="mt-8 border-t border-slate-200 pt-6">
                      <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                        Verification Attempt History
                      </h2>
                      <div className="mt-3 space-y-3">
                        {verification.attemptHistory.map((att) => (
                          <div key={att.attemptNumber} className="rounded-xl bg-[#f4f6fa] p-4 text-xs">
                            <div className="flex items-center justify-between font-semibold text-slate-900">
                              <span>
                                Attempt #{att.attemptNumber} — Score: {att.score}/100 ({att.verdict})
                              </span>
                              <span className="text-slate-400">
                                {new Date(att.submittedAt).toLocaleString()}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-600">{att.reasoning}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
