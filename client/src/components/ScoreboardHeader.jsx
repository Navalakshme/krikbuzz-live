import { Bell, BellOff, Wifi, WifiOff, LogOut, User, Zap } from 'lucide-react';

export default function ScoreboardHeader({
  match,
  wsStatus,
  isOffline,
  user,
  notificationsEnabled,
  onToggleNotifications,
  onOpenAuth,
  onLogout,
  onAdminSimulate,
  simulating,
}) {
  const currentInn = match?.innings?.find((i) => i.innings === match.currentInnings);

  return (
    <header className="sticky top-0 z-30 border-b border-emerald-900/10 bg-white/90 backdrop-blur-md">
      <div className="mx-auto max-w-4xl px-4 py-3">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-display inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-sm font-black tracking-wide text-white shadow-sm">
              KB
            </span>
            <span className="font-display text-xl font-extrabold tracking-tight text-slate-900">
              Krikbuzz <span className="text-emerald-600">Live</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isOffline
                  ? 'bg-amber-100 text-amber-800'
                  : wsStatus === 'connected' || wsStatus === 'polling'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-100 text-slate-600'
              }`}
              aria-label={`Connection status: ${isOffline ? 'Offline' : wsStatus}`}
            >
              {isOffline ? (
                <WifiOff className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Wifi className="h-3 w-3" aria-hidden="true" />
              )}
              {isOffline ? 'Offline Cache' : wsStatus === 'connected' || wsStatus === 'polling' ? 'LIVE' : 'Reconnecting'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={onAdminSimulate}
                disabled={simulating}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-200 disabled:opacity-50"
                title="Simulate next ball (Admin)"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{simulating ? 'Bowling...' : 'Bowl Ball'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleNotifications}
              aria-label={notificationsEnabled ? 'Disable wicket notifications' : 'Enable wicket notifications'}
              title={notificationsEnabled ? 'Wicket alerts ON' : 'Enable wicket alerts'}
              className={`rounded-lg p-1.5 transition ${
                notificationsEnabled
                  ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {notificationsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
                <User className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                <span className="max-w-[90px] truncate font-semibold text-slate-800">{user.name}</span>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Log out"
                  className="ml-1 text-slate-400 hover:text-rose-600"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-500"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Pitch-Green Stadium Scoreboard */}
        <div
          className="mt-3 rounded-2xl border border-emerald-700/20 bg-gradient-to-br from-emerald-700 via-emerald-600 to-teal-700 p-4 text-white shadow-md shadow-emerald-900/10"
          aria-live="polite"
        >
          {!match ? (
            <div className="h-14 animate-pulse rounded-xl bg-white/15" />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-100">
                  <span>{match.title}</span>
                  <span>•</span>
                  <span>Innings {match.currentInnings}</span>
                  {match.targetRuns && (
                    <span className="rounded-md bg-amber-400 px-2 py-0.5 text-[11px] font-extrabold text-slate-950">
                      Target {match.targetRuns}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span className="font-display text-2xl font-extrabold tracking-wide text-amber-200">
                    {match.battingTeam}
                  </span>
                  <span className="font-display text-4xl font-black tracking-tight text-white tabular-nums">
                    {match.runs}/{match.wickets}
                  </span>
                  <span className="text-sm font-semibold text-emerald-100 tabular-nums">
                    ({match.overs}/{match.maxOvers} ov)
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-5 text-right">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-100">CRR</div>
                  <div className="font-display text-xl font-extrabold text-white tabular-nums">
                    {match.runRate.toFixed(2)}
                  </div>
                </div>
                {currentInn && (
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-100">4s / 6s</div>
                    <div className="font-display text-xl font-extrabold text-amber-200 tabular-nums">
                      {currentInn.fours} / {currentInn.sixes}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
