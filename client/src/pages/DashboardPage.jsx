import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Shield,
  ShieldCheck,
  User,
  Search,
  FilePlus2,
  CheckCircle2,
  ArrowRight,
  Trash2,
  Lock,
  Package,
  PackageCheck,
  Sparkles,
  Loader2,
  Bell,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import MatchCard from '../components/MatchCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  deleteReport,
  fetchMatches,
  fetchNotifications,
  fetchRecoveries,
  fetchReports,
  fetchVerifications,
  investigateReport,
} from '../services/api.js';

export default function DashboardPage() {
  const { user, token, authMode, isAdmin } = useAuth();
  const [myReports, setMyReports] = useState([]);
  const [myMatches, setMyMatches] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [recoveries, setRecoveries] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const [loadingReports, setLoadingReports] = useState(true);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [investigatingId, setInvestigatingId] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [statusIsError, setStatusIsError] = useState(false);

  const loadDashboardData = useCallback(async () => {
    if (!token) {
      setLoadingReports(false);
      setLoadingMatches(false);
      return;
    }

    setLoadingReports(true);
    setLoadingMatches(true);

    const [reportsRes, matchesRes, verRes, recRes, notifRes] = await Promise.allSettled([
      fetchReports({ mine: true }, token),
      fetchMatches(token),
      fetchVerifications(token),
      fetchRecoveries(token),
      fetchNotifications(token),
    ]);

    if (reportsRes.status === 'fulfilled') {
      setMyReports(reportsRes.value.reports || []);
    }
    setLoadingReports(false);

    if (matchesRes.status === 'fulfilled') {
      setMyMatches(matchesRes.value.matches || []);
    }
    setLoadingMatches(false);

    setVerifications(verRes.status === 'fulfilled' ? verRes.value.verifications || [] : []);
    setRecoveries(recRes.status === 'fulfilled' ? recRes.value.recoveries || [] : []);
    setUnreadNotifications(
      notifRes.status === 'fulfilled' ? notifRes.value.unreadCount || 0 : 0
    );

    const failedRequests = [
      reportsRes.status === 'rejected' ? 'reports' : '',
      matchesRes.status === 'rejected' ? 'matches' : '',
      verRes.status === 'rejected' ? 'verification' : '',
      recRes.status === 'rejected' ? 'recovery' : '',
      notifRes.status === 'rejected' ? 'notification' : '',
    ].filter(Boolean);
    if (failedRequests.length > 0) {
      const message = `Could not load ${failedRequests.join(', ')} data. Please retry.`;
      setStatusMessage(message);
      setStatusIsError(true);
    }
    return failedRequests;
  }, [token]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  async function handleDelete(reportId) {
    if (!token) return;
    await deleteReport(reportId, token);
    setMyReports((prev) => prev.filter((r) => r.reportId !== reportId));
    setMyMatches((prev) =>
      prev.filter((m) => m.lostReportId !== reportId && m.foundReportId !== reportId)
    );
  }

  async function handleRunInvestigation(reportId) {
    if (!token) return;
    setInvestigatingId(reportId);
    setStatusMessage('');
    setStatusIsError(false);
    try {
      const res = await investigateReport(reportId, token);
      if (res.status === 'failed_gracefully') {
        throw new Error(res.errorMessage || 'The investigation could not be completed. Please retry.');
      }
      if (res.status === 'not_found') {
        throw new Error('This report could not be found. Refresh the dashboard and try again.');
      }

      const candidateCount = res.candidatesEvaluated || 0;
      const matchCount = res.matchesFound || 0;
      setStatusMessage(
        matchCount > 0
          ? `Investigation complete: evaluated ${candidateCount} candidate(s) and found ${matchCount} potential match(es).`
          : `Investigation complete: evaluated ${candidateCount} candidate(s), but found no potential matches. Try again if new reports are added.`
      );
      if (Array.isArray(res.matches) && res.matches.length > 0) {
        setMyMatches((current) => {
          const matchesById = new Map(current.map((match) => [match.matchId, match]));
          res.matches.forEach((match) => matchesById.set(match.matchId, match));
          return Array.from(matchesById.values()).sort(
            (a, b) => b.confidenceScore - a.confidenceScore
          );
        });
      }
      const reloadErrors = await loadDashboardData();
      if (reloadErrors.length > 0) {
        setStatusMessage(
          `Investigation finished, but the dashboard could not refresh ${reloadErrors.join(', ')} data.`
        );
        setStatusIsError(true);
      }
    } catch (err) {
      setStatusMessage(`Investigation failed: ${err.message || 'Please try again.'}`);
      setStatusIsError(true);
    } finally {
      setInvestigatingId('');
    }
  }

  return (
    <div className="min-h-screen bg-[#081028] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="rounded-full border border-blue-400/30 bg-blue-500/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-blue-300">
                {user?.role === 'admin' ? 'Administrator' : 'Standard User'}
              </span>
              <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-300">
                Auth: {authMode === 'firebase' ? 'Firebase Auth' : 'Demo Mode'}
              </span>
            </div>
            <h1 className="mt-3 text-3xl font-bold text-white">Welcome back, {user?.displayName}</h1>
            <p className="mt-1 text-sm text-slate-300">
              File lost or found item reports, complete ownership verification, and coordinate safe recoveries.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              to="/report-lost"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              Report Lost
            </Link>
            <Link
              to="/report-found"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              <Package className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Report Found
            </Link>
            <Link
              to="/notifications"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              <Bell className="h-4 w-4 text-blue-400" aria-hidden="true" />
              Notifications ({unreadNotifications})
            </Link>
            <Link
              to="/profile"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              <User className="h-4 w-4 text-blue-400" aria-hidden="true" />
              Profile
            </Link>
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 rounded-xl border border-blue-400/30 bg-blue-500/15 px-4 py-2.5 text-sm font-semibold text-blue-200 transition hover:bg-blue-500/25"
              >
                <Shield className="h-4 w-4" aria-hidden="true" />
                Admin Console
              </Link>
            )}
          </div>
        </div>

        <section className="mt-8 grid gap-6 md:grid-cols-4" aria-label="Workspace overview">
          <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Potential Matches</span>
              <Sparkles className="h-5 w-5 text-blue-600" aria-hidden="true" />
            </div>
            <p className="mt-3 text-3xl font-extrabold">{myMatches.length}</p>
            <p className="mt-1 text-xs text-slate-600">Candidate matches awaiting or passing verification.</p>
          </div>

          <div className="rounded-2xl bg-[#f4f6fa] p-6 text-slate-900 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Verifications</span>
              <ShieldCheck className="h-5 w-5 text-blue-600" aria-hidden="true" />
            </div>
            <p className="mt-3 text-3xl font-extrabold">{verifications.length}</p>
            <p className="mt-1 text-xs text-slate-600">Private clue challenges protecting ownership.</p>
          </div>

          <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Recoveries</span>
              <PackageCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-3 text-3xl font-extrabold">{recoveries.length}</p>
            <p className="mt-1 text-xs text-slate-600">Active item recovery &amp; handover timelines.</p>
          </div>

          <div className="rounded-2xl bg-[#f4f6fa] p-6 text-slate-900 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Unread Alerts</span>
              <Bell className="h-5 w-5 text-blue-600" aria-hidden="true" />
            </div>
            <p className="mt-3 text-3xl font-extrabold">{unreadNotifications}</p>
            <Link
              to="/notifications"
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
            >
              View notifications <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {statusMessage && (
          <div
            role={statusIsError ? 'alert' : 'status'}
            className={`mt-6 flex items-center gap-2 rounded-xl border p-4 text-sm ${
              statusIsError
                ? 'border-rose-400/30 bg-rose-500/10 text-rose-200'
                : 'border-blue-400/30 bg-blue-500/10 text-blue-200'
            }`}
          >
            {statusIsError ? (
              <Shield className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
            )}
            <span>{statusMessage}</span>
          </div>
        )}

        <section className="mt-10" aria-label="My Potential Matches">
          <div>
            <h2 className="text-xl font-bold text-white">My Matches</h2>
            <p className="mt-1 text-xs text-slate-300">
              Candidate matches require private ownership verification before safe handover unlocks.
            </p>
          </div>

          {loadingMatches ? (
            <div className="mt-6 flex items-center gap-2 text-sm text-slate-300" role="status">
              <Loader2 className="h-4 w-4 animate-spin text-blue-400" aria-hidden="true" />
              <span>Checking potential matches...</span>
            </div>
          ) : myMatches.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-white/10 bg-[#0f1b3d] p-8 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-blue-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-white">No potential matches detected yet</p>
              <p className="mt-1 text-xs text-slate-300">
                Submit a report or click &ldquo;Run Investigation&rdquo; on any of your reports below to scan opposite-type listings.
              </p>
            </div>
          ) : (
            <div className="mt-5 grid gap-6">
              {myMatches.map((match) => (
                <MatchCard key={match.matchId} match={match} />
              ))}
            </div>
          )}
        </section>

        <section className="mt-10 grid gap-6 md:grid-cols-2" aria-label="Verification and Recovery Tracking">
          <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="flex items-center gap-2 text-base font-bold">
                <ShieldCheck className="h-5 w-5 text-blue-600" aria-hidden="true" />
                Ownership Verification
              </h2>
            </div>
            {verifications.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No ownership verification workflows active yet.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {verifications.map((ver) => (
                  <div key={ver.verificationId} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">
                        Role: <span className="uppercase">{ver.viewerRole}</span> • Status:{' '}
                        <span className="font-bold text-blue-700">{ver.status}</span>
                      </p>
                      <p className="text-slate-500">
                        Attempts used: {ver.attemptsCount}/{ver.maxAttempts}
                      </p>
                    </div>
                    <Link
                      to={`/verifications/${ver.matchId}`}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500"
                    >
                      Open
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="flex items-center gap-2 text-base font-bold">
                <PackageCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                Recovery Tracking
              </h2>
            </div>
            {recoveries.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No active recovery timelines yet.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {recoveries.map((rec) => (
                  <div key={rec.recoveryId} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{rec.currentStatusLabel}</p>
                      <p className="text-slate-500">
                        {rec.handoverDetails?.location
                          ? `Handover: ${rec.handoverDetails.location}`
                          : 'Awaiting handover scheduling'}
                      </p>
                    </div>
                    <Link
                      to={`/recoveries/${rec.matchId}`}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Track
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="mt-10 rounded-2xl bg-white p-6 text-slate-900 shadow-xl" aria-label="My submitted reports">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <h2 className="text-lg font-bold">My Submitted Reports</h2>
            <Link to="/browse" className="text-xs font-semibold text-blue-600 hover:underline">
              View All Directory Items
            </Link>
          </div>

          {loadingReports ? (
            <p className="py-8 text-center text-sm text-slate-500">Loading your reports...</p>
          ) : myReports.length === 0 ? (
            <div className="py-10 text-center">
              <Search className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-700">You have not filed any reports yet.</p>
              <div className="mt-4 flex justify-center gap-3">
                <Link
                  to="/report-lost"
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  Report a Lost Item
                </Link>
                <Link
                  to="/report-found"
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Report a Found Item
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {myReports.map((report) => (
                <div key={report.reportId} className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-4">
                    {report.imageUrl ? (
                      <img
                        src={report.imageUrl}
                        alt={report.itemName}
                        className="h-14 w-14 rounded-xl bg-[#f4f6fa] object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#f4f6fa] text-slate-400">
                        <Package className="h-6 w-6" aria-hidden="true" />
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            report.type === 'lost'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {report.type}
                        </span>
                        <span className="font-bold text-slate-900">{report.itemName}</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {report.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {report.category} • {report.locationText} • {report.eventDate}
                      </p>
                      {report.hasPrivateClues && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-blue-700">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Private clues secured
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={investigatingId === report.reportId}
                      onClick={() => handleRunInvestigation(report.reportId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                    >
                      {investigatingId === report.reportId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {investigatingId === report.reportId ? 'Investigating...' : 'Run Investigation'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(report.reportId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
