import { Navigate, Link, useLocation } from 'react-router-dom';
import { ShieldAlert, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function ProtectedRoute({ children, requiredRole }) {
  const { loading, isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#081028] text-slate-200" role="status">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-400" aria-hidden="true" />
        <span>Verifying detective session...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (requiredRole && user?.role !== requiredRole) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-[#081028] px-6">
        <div className="max-w-md rounded-2xl bg-white p-8 text-center text-slate-900 shadow-xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold">Access Restricted (403)</h1>
          <p className="mt-2 text-sm text-slate-600">
            Your account role (<span className="font-semibold">{user?.role}</span>) does not have permission to open
            this administrator page.
          </p>
          <Link
            to="/dashboard"
            className="mt-6 inline-flex rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return children;
}
