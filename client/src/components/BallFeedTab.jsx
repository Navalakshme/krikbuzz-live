import { Sparkles, Trophy } from 'lucide-react';

function getBallBadge(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'bg-rose-600 text-white shadow-sm' };
  if (ball.extraType) return { label: `${ball.totalRuns}${ball.extraType}`, cls: 'bg-amber-100 text-amber-800 border border-amber-300' };
  if (ball.runsOffBat === 6) return { label: '6', cls: 'bg-emerald-600 text-white font-black shadow-sm' };
  if (ball.runsOffBat === 4) return { label: '4', cls: 'bg-sky-600 text-white font-black shadow-sm' };
  return { label: String(ball.totalRuns), cls: 'bg-slate-100 text-slate-700 border border-slate-200' };
}

export default function BallFeedTab({ balls, summaries, loading }) {
  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3" aria-label="Loading ball feed">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/80" />
        ))}
      </div>
    );
  }

  const ordered = [...balls].sort((a, b) => b.seq - a.seq);
  const recentSix = ordered.slice(0, 6).reverse();

  return (
    <div className="space-y-4">
      {/* Recent balls strip */}
      {recentSix.length > 0 && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-900/10 bg-white/95 px-4 py-2.5 shadow-sm">
          <span className="font-display text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Recent Balls
          </span>
          <div className="flex items-center gap-1.5">
            {recentSix.map((b) => {
              const badge = getBallBadge(b);
              return (
                <span
                  key={b.seq}
                  className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-xs font-bold ${badge.cls}`}
                  title={`Over ${b.over - 1}.${b.ballInOver}: ${b.batter}`}
                >
                  {badge.label}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Innings Summaries (G2) */}
      {summaries && summaries.length > 0 && (
        <div className="space-y-3">
          {summaries.map((sum) => (
            <section
              key={sum.innings}
              className="rounded-2xl border border-emerald-200 bg-emerald-50/95 p-4 shadow-sm"
              aria-label={`Innings ${sum.innings} summary`}
            >
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                <Trophy className="h-4 w-4" aria-hidden="true" />
                Innings {sum.innings} Summary • {sum.battingTeam} {sum.runs}/{sum.wickets} ({sum.overs})
              </div>
              <p className="mt-1.5 text-sm font-semibold text-slate-900">{sum.summaryText}</p>
              <ul className="mt-2.5 space-y-1 text-xs text-slate-700">
                {sum.highlights.map((hl, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                    <span>{hl}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Empty state */}
      {ordered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-emerald-300 bg-white/90 p-8 text-center shadow-sm">
          <p className="text-sm font-semibold text-slate-700">Waiting for the first delivery...</p>
          <p className="mt-1 text-xs text-slate-500">Live balls arrive automatically every few seconds.</p>
        </div>
      ) : (
        <ul className="space-y-2.5" aria-label="Ball-by-ball commentary">
          {ordered.map((ball) => {
            const badge = getBallBadge(ball);
            return (
              <li
                key={ball.seq}
                className={`rounded-2xl border p-3.5 shadow-sm transition ${
                  ball.isWicket
                    ? 'border-rose-300 bg-rose-50/95'
                    : ball.runsOffBat === 6
                    ? 'border-emerald-300 bg-emerald-50/95'
                    : ball.runsOffBat === 4
                    ? 'border-sky-300 bg-sky-50/95'
                    : 'border-emerald-900/10 bg-white/95'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1 pt-0.5">
                    <span
                      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-bold ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {ball.over - 1}.{ball.ballInOver}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="font-bold text-slate-800">
                        {ball.bowler} to {ball.batter}
                      </span>
                      <span className="text-[11px] font-medium text-slate-400 tabular-nums">#{ball.seq}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-slate-700">
                      {ball.commentary || `${ball.totalRuns} run(s)`}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>AI Commentary • Inn {ball.innings}</span>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
