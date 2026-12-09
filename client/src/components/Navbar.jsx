import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Search, Activity, LogOut, User, Shield, LayoutDashboard, Menu, X, Compass, PlusCircle, Bell } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function Navbar() {
  const { user, health, healthError, isAuthenticated, isAdmin, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    setMenuOpen(false);
    navigate('/');
  }

  const navLinkClass = ({ isActive }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#081028]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
        <Link to="/" className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
            <Search className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>FINDIT AI</span>
        </Link>

        <nav className="hidden items-center gap-1.5 md:flex" aria-label="Main navigation">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/browse" className={navLinkClass}>
            <span className="inline-flex items-center gap-1.5">
              <Compass className="h-4 w-4" aria-hidden="true" />
              Browse
            </span>
          </NavLink>
          {isAuthenticated && (
            <>
              <NavLink to="/report-lost" className={navLinkClass}>
                <span className="inline-flex items-center gap-1.5">
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  Report Lost
                </span>
              </NavLink>
              <NavLink to="/report-found" className={navLinkClass}>
                Report Found
              </NavLink>
              <NavLink to="/dashboard" className={navLinkClass}>
                <span className="inline-flex items-center gap-1.5">
                  <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                  Dashboard
                </span>
              </NavLink>
              <NavLink to="/notifications" className={navLinkClass}>
                <span className="inline-flex items-center gap-1.5">
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  Alerts
                </span>
              </NavLink>
              <NavLink to="/profile" className={navLinkClass}>
                <span className="inline-flex items-center gap-1.5">
                  <User className="h-4 w-4" aria-hidden="true" />
                  Profile
                </span>
              </NavLink>
            </>
          )}
          {isAdmin && (
            <NavLink to="/admin" className={navLinkClass}>
              <span className="inline-flex items-center gap-1.5">
                <Shield className="h-4 w-4" aria-hidden="true" />
                Admin
              </span>
            </NavLink>
          )}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200"
            aria-live="polite"
          >
            <Activity className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
            {health ? `API Online (${health.mode.toUpperCase()} MODE)` : healthError ? 'API Offline' : 'Checking API...'}
          </span>

          {isAuthenticated ? (
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-blue-400/30 bg-blue-500/15 px-3 py-1 text-xs font-medium text-blue-200">
                {user.displayName} ({user.role})
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/15"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Logout
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
              >
                Get Started
              </Link>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex items-center justify-center rounded-lg border border-white/15 p-2 text-slate-200 md:hidden"
          aria-expanded={menuOpen}
          aria-label="Toggle navigation menu"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-white/10 bg-[#081028] px-6 py-4 md:hidden">
          <div className="flex flex-col gap-2">
            <Link to="/" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10">
              Home
            </Link>
            <Link to="/browse" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10">
              Browse Items
            </Link>
            {isAuthenticated ? (
              <>
                <Link to="/report-lost" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10">
                  Report Lost Item
                </Link>
                <Link to="/report-found" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10">
                  Report Found Item
                </Link>
                <Link to="/dashboard" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10">
                  Dashboard
                </Link>
                <Link to="/notifications" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10">
                  Notifications
                </Link>
                <Link to="/profile" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10">
                  Profile
                </Link>
                {isAdmin && (
                  <Link to="/admin" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10">
                    Admin Console
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-2 inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Logout ({user.displayName})
                </button>
              </>
            ) : (
              <div className="mt-2 flex gap-2">
                <Link to="/login" onClick={() => setMenuOpen(false)} className="flex-1 rounded-xl border border-white/20 px-4 py-2 text-center text-sm font-semibold text-white">
                  Sign In
                </Link>
                <Link to="/register" onClick={() => setMenuOpen(false)} className="flex-1 rounded-xl bg-blue-600 px-4 py-2 text-center text-sm font-semibold text-white">
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
