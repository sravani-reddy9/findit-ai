import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Check, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import Navbar from '../components/Navbar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/api.js';

export default function NotificationsPage() {
  const { token } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetchNotifications(token);
      setNotifications(res.notifications || []);
      setUnreadCount(res.unreadCount || 0);
    } catch (err) {
      setError(err.message || 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  async function handleMarkRead(notificationId) {
    try {
      await markNotificationRead(notificationId, token);
      setNotifications((prev) =>
        prev.map((n) => (n.notificationId === notificationId ? { ...n, read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(err.message || 'Could not update notification.');
    }
  }

  async function handleMarkAllRead() {
    try {
      await markAllNotificationsRead(token);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (err) {
      setError(err.message || 'Could not mark all notifications as read.');
    }
  }

  const visible = filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div className="min-h-screen bg-[#081028] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-white">Notifications</h1>
              <p className="text-xs text-slate-300">
                In-app alerts for potential matches, ownership verification, and recovery updates ({unreadCount} unread).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-xl bg-[#0f1b3d] p-1 text-xs">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`rounded-lg px-3 py-1.5 font-semibold ${
                  filter === 'all' ? 'bg-blue-600 text-white' : 'text-slate-300'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                className={`rounded-lg px-3 py-1.5 font-semibold ${
                  filter === 'unread' ? 'bg-blue-600 text-white' : 'text-slate-300'
                }`}
              >
                Unread ({unreadCount})
              </button>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/10"
              >
                <CheckCheck className="h-4 w-4 text-blue-400" aria-hidden="true" />
                Mark All Read
              </button>
            )}
          </div>
        </div>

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
          <div className="mt-10 flex items-center gap-2 text-sm text-slate-300" role="status">
            <Loader2 className="h-4 w-4 animate-spin text-blue-400" aria-hidden="true" />
            <span>Loading notifications...</span>
          </div>
        ) : visible.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-white/10 bg-[#0f1b3d] p-10 text-center">
            <Bell className="mx-auto h-9 w-9 text-blue-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-bold text-white">No notifications to display</h2>
            <p className="mt-1 text-xs text-slate-300">
              Match discoveries, verification decisions, and recovery updates will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {visible.map((notif) => (
              <article
                key={notif.notificationId}
                className={`rounded-2xl p-5 shadow-md transition ${
                  notif.read
                    ? 'bg-[#f4f6fa] text-slate-800'
                    : 'border-l-4 border-blue-600 bg-white text-slate-900'
                }`}
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold">{notif.title}</h2>
                      {!notif.read && (
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700">
                          New
                        </span>
                      )}
                      {notif.isSimulated && (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          DEMO In-App
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{notif.message}</p>
                    <p className="mt-2 text-[11px] text-slate-400">
                      {new Date(notif.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {notif.link && (
                      <Link
                        to={notif.link}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                      >
                        Open <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                    {!notif.read && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(notif.notificationId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Mark Read
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
