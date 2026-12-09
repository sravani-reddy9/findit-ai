import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Calendar,
  Package,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';

const BREAKDOWN_LABELS = [
  { key: 'image', label: 'Image Similarity', defaultWeight: '30%' },
  { key: 'description', label: 'Description Similarity', defaultWeight: '25%' },
  { key: 'attributes', label: 'Item Attributes', defaultWeight: '20%' },
  { key: 'location', label: 'Location Proximity', defaultWeight: '15%' },
  { key: 'timestamp', label: 'Date / Time Compatibility', defaultWeight: '10%' },
];

export default function MatchCard({ match }) {
  const [showBreakdown, setShowBreakdown] = useState(false);

  const score = match.confidenceScore ?? 0;
  const scoreBadgeColor =
    score >= 75
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : 'bg-blue-100 text-blue-800 border-blue-200';

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full border px-3 py-1 text-xs font-bold ${scoreBadgeColor}`}>
            {score}% Confidence
          </span>
          {match.isOwnershipVerified ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Ownership Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Potential Match (Unverified Ownership)
            </span>
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            match.isSimulated
              ? 'bg-slate-100 text-slate-700'
              : 'bg-blue-50 text-blue-700'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {match.isSimulated ? 'DEMO (Simulated)' : 'Gemini AI'}
        </span>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {[
          { role: 'Lost Item', item: match.lostItem, badge: 'bg-rose-100 text-rose-700' },
          { role: 'Found Item', item: match.foundItem, badge: 'bg-emerald-100 text-emerald-700' },
        ].map(({ role, item, badge }) => (
          <div key={role} className="flex gap-3.5 rounded-xl bg-[#f4f6fa] p-4">
            {item?.imageUrl ? (
              <img
                src={item.imageUrl}
                alt={item.itemName}
                className="h-20 w-20 shrink-0 rounded-xl bg-white object-cover"
              />
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-white text-slate-400">
                <Package className="h-7 w-7" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${badge}`}>
                {role}
              </span>
              <h3 className="mt-1 truncate text-sm font-bold text-slate-900">
                {item?.itemName || 'Unavailable Item'}
              </h3>
              <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{item?.description}</p>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-blue-600" aria-hidden="true" />
                  {item?.locationText}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-blue-600" aria-hidden="true" />
                  {item?.eventDate}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Why It Matched</h4>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
            {(match.reasons || []).map((reason, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Noted Differences</h4>
          {match.differences && match.differences.length > 0 ? (
            <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
              {match.differences.map((diff, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                  <span>{diff}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No major discrepancies detected.</p>
          )}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={() => setShowBreakdown((prev) => !prev)}
          aria-expanded={showBreakdown}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
        >
          {showBreakdown ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          {showBreakdown ? 'Hide Score Breakdown' : 'View Weighted Score Breakdown'}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {!match.isOwnershipVerified && (
            <Link
              to={`/verifications/${match.matchId}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Verify Ownership
            </Link>
          )}
          <Link
            to={`/recoveries/${match.matchId}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            Track Recovery <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {showBreakdown && match.breakdown && (
          <div className="mt-4 space-y-2.5 rounded-xl bg-[#f4f6fa] p-4">
            {BREAKDOWN_LABELS.map(({ key, label, defaultWeight }) => {
              const item = match.breakdown[key];
              if (!item) return null;
              const weightLabel =
                typeof item.effectiveWeightPercent === 'number'
                  ? `${item.effectiveWeightPercent.toFixed(1)}%`
                  : defaultWeight;
              return (
                <div key={key}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      {label} <span className="text-slate-400">({weightLabel})</span>
                    </span>
                    <span className="font-semibold text-slate-900">
                      {item.available ? `${item.score}/100` : 'Not available (0)'}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full ${item.available ? 'bg-blue-600' : 'bg-slate-300'}`}
                      style={{ width: `${item.available ? item.score : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
    </article>
  );
}
