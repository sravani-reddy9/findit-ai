import { Link } from 'react-router-dom';
import { Search, ShieldCheck, Cpu, ArrowRight } from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function LandingShell() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-[#081028] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-6 py-16">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-blue-300">
            AI Investigation Platform
          </span>
          <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
            FINDIT AI — <span className="accent-highlight-text">The Lost &amp; Found Detective</span>
          </h1>
          <p className="mt-4 text-lg text-slate-300">
            Lost something? Let AI find it. Multimodal visual analysis, semantic matching, private ownership
            verification, and autonomous recovery coordination.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
              >
                Open Dashboard <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
                >
                  Create Account <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
                >
                  Sign In
                </Link>
              </>
            )}
            <Link
              to="/browse"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              Browse Lost &amp; Found
            </Link>
            <Link
              to="/status"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-slate-300 transition hover:bg-white/5 hover:text-white"
            >
              System Status
            </Link>
          </div>
        </div>

        <section className="mt-14 grid gap-6 md:grid-cols-3" aria-label="Core platform pillars">
          <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-lg">
            <Cpu className="h-6 w-6 text-blue-600" aria-hidden="true" />
            <h2 className="mt-4 text-base font-semibold">Multimodal Gemini Analysis</h2>
            <p className="mt-2 text-sm text-slate-600">
              Extracts structured visual attributes and compares descriptions semantically across lost and found reports.
            </p>
          </div>
          <div className="rounded-2xl bg-[#f4f6fa] p-6 text-slate-900 shadow-lg">
            <ShieldCheck className="h-6 w-6 text-blue-600" aria-hidden="true" />
            <h2 className="mt-4 text-base font-semibold">Private Ownership Verification</h2>
            <p className="mt-2 text-sm text-slate-600">
              Generates verification challenges from hidden owner clues without exposing sensitive details to finders.
            </p>
          </div>
          <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-lg">
            <Search className="h-6 w-6 text-blue-600" aria-hidden="true" />
            <h2 className="mt-4 text-base font-semibold">Agentic Recovery Workflow</h2>
            <p className="mt-2 text-sm text-slate-600">
              Coordinates investigation, matching, verification, notifications, and safe handover tracking end-to-end.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
