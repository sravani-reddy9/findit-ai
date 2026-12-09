import { PackageCheck } from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import ReportForm from '../components/ReportForm.jsx';

export default function ReportFoundPage() {
  return (
    <div className="min-h-screen bg-[#081028] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="mb-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-300">
            <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Found Item Custody Log
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white">Report a Found Item</h1>
          <p className="mt-2 text-sm text-slate-300">
            Log where you found the item and where it is safely stored. Keep specific hidden details in the private
            verification box so claimants can prove ownership.
          </p>
        </div>

        <ReportForm mode="found" />
      </main>
    </div>
  );
}
