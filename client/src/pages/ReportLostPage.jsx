import { Search } from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import ReportForm from '../components/ReportForm.jsx';

export default function ReportLostPage() {
  return (
    <div className="min-h-screen bg-[#081028] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="mb-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-rose-300">
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            Lost Item Case File
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white">Report a Lost Item</h1>
          <p className="mt-2 text-sm text-slate-300">
            Provide public appearance details and private ownership clues. Private clues stay hidden from public views
            so only the true owner can verify ownership later.
          </p>
        </div>

        <ReportForm mode="lost" />
      </main>
    </div>
  );
}
