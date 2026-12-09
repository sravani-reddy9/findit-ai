import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  MapPin,
  Calendar,
  Lock,
  Trash2,
  Package,
  AlertCircle,
  Loader2,
  PlusCircle,
  X,
} from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { REPORT_CATEGORIES } from '../components/ReportForm.jsx';
import { deleteReport, fetchReports } from '../services/api.js';

export default function BrowseReportsPage() {
  const { token, isAuthenticated } = useAuth();

  const [reports, setReports] = useState([]);
  const [typeFilter, setTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchText, setSearchText] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedReport, setSelectedReport] = useState(null);
  const [deletingId, setDeletingId] = useState('');

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchReports(
        {
          type: typeFilter,
          category: categoryFilter,
          q: searchText,
          mine: mineOnly && isAuthenticated,
        },
        token
      );
      setReports(res.reports || []);
    } catch (err) {
      setError(err.message || 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, categoryFilter, searchText, mineOnly, isAuthenticated, token]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  async function handleDelete(reportId) {
    if (!token) return;
    setDeletingId(reportId);
    setError('');
    try {
      await deleteReport(reportId, token);
      setReports((prev) => prev.filter((r) => r.reportId !== reportId));
      if (selectedReport?.reportId === reportId) {
        setSelectedReport(null);
      }
    } catch (err) {
      setError(err.message || 'Unable to delete report.');
    } finally {
      setDeletingId('');
    }
  }

  return (
    <div className="min-h-screen bg-[#081028] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 md:flex-row md:items-end">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">Browse Lost &amp; Found Items</h1>
            <p className="mt-2 text-sm text-slate-300">
              Public-safe case directory. Private ownership clues and personal contact details are strictly hidden.
            </p>
          </div>
          {isAuthenticated && (
            <div className="flex flex-wrap gap-3">
              <Link
                to="/report-lost"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-500"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Report Lost
              </Link>
              <Link
                to="/report-found"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Report Found
              </Link>
            </div>
          )}
        </div>

        <section
          aria-label="Filter reports"
          className="mt-8 rounded-2xl border border-white/10 bg-[#0f1b3d] p-5"
        >
          <div className="grid gap-4 md:grid-cols-12 md:items-center">
            <div className="flex rounded-xl bg-[#081028] p-1 md:col-span-4" role="group" aria-label="Report type filter">
              {[
                { key: 'all', label: 'All' },
                { key: 'lost', label: 'Lost' },
                { key: 'found', label: 'Found' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTypeFilter(tab.key)}
                  className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
                    typeFilter === tab.key
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="md:col-span-3">
              <label htmlFor="browse-category" className="sr-only">
                Filter by category
              </label>
              <select
                id="browse-category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#081028] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="all">All Categories</option>
                {REPORT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative md:col-span-3">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search reports"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search item, color, location..."
                className="w-full rounded-xl border border-white/15 bg-[#081028] py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              {isAuthenticated && (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-[#081028] px-3 py-2.5 text-xs font-medium text-slate-200">
                  <input
                    type="checkbox"
                    checked={mineOnly}
                    onChange={(e) => setMineOnly(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                  My Reports
                </label>
              )}
            </div>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="mt-6 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="mt-12 flex items-center justify-center gap-2 text-slate-300" role="status">
            <Loader2 className="h-5 w-5 animate-spin text-blue-400" aria-hidden="true" />
            <span>Loading reports...</span>
          </div>
        ) : reports.length === 0 ? (
          <div className="mt-12 rounded-2xl border border-white/10 bg-[#0f1b3d] p-12 text-center">
            <Package className="mx-auto h-10 w-10 text-blue-400" aria-hidden="true" />
            <h2 className="mt-4 text-lg font-bold text-white">No matching reports found</h2>
            <p className="mt-1 text-sm text-slate-300">
              Try clearing your filters or file a new Lost or Found report.
            </p>
          </div>
        ) : (
          <section className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-label="Reports list">
            {reports.map((report) => (
              <article
                key={report.reportId}
                className="flex flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-lg transition hover:-translate-y-0.5"
              >
                <div className="relative h-44 bg-[#f4f6fa]">
                  {report.imageUrl ? (
                    <img
                      src={report.imageUrl}
                      alt={report.itemName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center text-slate-400">
                      <Package className="h-10 w-10" aria-hidden="true" />
                      <span className="mt-2 text-xs font-medium">No photo attached</span>
                    </div>
                  )}
                  <span
                    className={`absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
                      report.type === 'lost'
                        ? 'bg-rose-600 text-white'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {report.type}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-[#f4f6fa] px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {report.category}
                    </span>
                    <span className="text-xs font-medium text-slate-500">{report.color}</span>
                  </div>

                  <h2 className="mt-3 text-lg font-bold text-slate-900">{report.itemName}</h2>
                  <p className="mt-1.5 line-clamp-2 text-sm text-slate-600">{report.description}</p>

                  <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                      <span>{report.locationText}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                      <span>
                        {report.eventDate}
                        {report.eventTime ? ` at ${report.eventTime}` : ''}
                      </span>
                    </p>
                  </div>

                  {report.hasPrivateClues && (
                    <div className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Private clues protected
                    </div>
                  )}

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      onClick={() => setSelectedReport(report)}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      View Details
                    </button>

                    {report.canManage && (
                      <button
                        type="button"
                        disabled={deletingId === report.reportId}
                        onClick={() => handleDelete(report.reportId)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {deletingId === report.reportId ? 'Deleting...' : 'Delete'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>

      {selectedReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-report-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span
                  className={`inline-block rounded-full px-3 py-1 text-xs font-bold uppercase ${
                    selectedReport.type === 'lost'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {selectedReport.type} report
                </span>
                <h2 id="modal-report-title" className="mt-2 text-xl font-bold">
                  {selectedReport.itemName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                aria-label="Close details modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedReport.imageUrl && (
              <img
                src={selectedReport.imageUrl}
                alt={selectedReport.itemName}
                className="mt-4 max-h-60 w-full rounded-xl bg-[#f4f6fa] object-contain"
              />
            )}

            <dl className="mt-4 space-y-2.5 text-sm">
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-500">Description</dt>
                <dd className="mt-0.5 text-slate-800">{selectedReport.description}</dd>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">Category</dt>
                  <dd className="mt-0.5">{selectedReport.category}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">Color / Brand</dt>
                  <dd className="mt-0.5">
                    {selectedReport.color}
                    {selectedReport.brand ? ` • ${selectedReport.brand}` : ''}
                  </dd>
                </div>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-500">Approximate Location</dt>
                <dd className="mt-0.5">{selectedReport.locationText}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-500">Date &amp; Time</dt>
                <dd className="mt-0.5">
                  {selectedReport.eventDate}
                  {selectedReport.eventTime ? ` at ${selectedReport.eventTime}` : ''}
                </dd>
              </div>
              {selectedReport.identifyingFeatures && (
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">Visible Characteristics</dt>
                  <dd className="mt-0.5">{selectedReport.identifyingFeatures}</dd>
                </div>
              )}
              {selectedReport.custodyStatus && (
                <div>
                  <dt className="text-xs font-semibold uppercase text-slate-500">Custody Status</dt>
                  <dd className="mt-0.5 font-medium text-emerald-700">{selectedReport.custodyStatus}</dd>
                </div>
              )}
            </dl>

            <div className="mt-5 rounded-xl bg-blue-50 p-3.5 text-xs text-blue-900">
              <p className="flex items-center gap-1.5 font-semibold">
                <Lock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                Private Ownership Clues Protected
              </p>
              <p className="mt-1 text-blue-800">
                Sensitive verification details are stored separately on the backend and are never disclosed here.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
