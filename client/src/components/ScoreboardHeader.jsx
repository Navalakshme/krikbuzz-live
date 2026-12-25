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
  const recentBalls = [];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/95 backdrop-blur-md">
      <div className="mx-auto max-w-4xl px-4 py-3">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 text-xs font-black text-slate-950">
              KB
            </span>
            <span className="text-sm font-bold tracking-tight text-white">Krikbuzz Live</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                isOffline
                  ? 'bg-amber-500/15 text-amber-300'
                  : wsStatus === 'connected'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-slate-800 text-slate-400'
              }`}
              aria-label={`Connection status: ${isOffline ? 'Offline' : wsStatus}`}
            >
              {isOffline ? (
                <WifiOff className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Wifi className="h-3 w-3" aria-hidden="true" />
              )}
              {isOffline ? 'Offline Cache' : wsStatus === 'connected' ? 'LIVE' : 'Reconnecting'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={onAdminSimulate}
                disabled={simulating}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/30 disabled:opacity-50"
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
                  ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
                  : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {notificationsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1 text-xs">
                <User className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span className="max-w-[90px] truncate font-medium text-slate-200">{user.name}</span>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Log out"
                  className="ml-1 text-slate-400 hover:text-rose-400"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Live Scoreboard */}
        <div
          className="mt-3 rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-3.5 shadow-lg"
          aria-live="polite"
        >
          {!match ? (
            <div className="h-14 animate-pulse rounded-xl bg-slate-800/60" />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
                  <span>{match.title}</span>
                  <span>•</span>
                  <span>Innings {match.currentInnings}</span>
                  {match.targetRuns && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                      Target {match.targetRuns}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span className="text-lg font-bold text-emerald-400">{match.battingTeam}</span>
                  <span className="text-3xl font-black tracking-tight text-white tabular-nums">
                    {match.runs}/{match.wickets}
                  </span>
                  <span className="text-sm font-semibold text-slate-300 tabular-nums">
                    ({match.overs}/{match.maxOvers} ov)
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4 text-right">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">CRR</div>
                  <div className="text-base font-bold text-white tabular-nums">{match.runRate.toFixed(2)}</div>
                </div>
                {currentInn && (
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-400">4s / 6s</div>
                    <div className="text-base font-bold text-slate-200 tabular-nums">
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
