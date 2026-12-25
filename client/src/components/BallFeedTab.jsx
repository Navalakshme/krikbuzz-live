import { Sparkles, Trophy } from 'lucide-react';

function getBallBadge(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'bg-rose-500 text-white' };
  if (ball.extraType) return { label: `${ball.totalRuns}${ball.extraType}`, cls: 'bg-amber-500/20 text-amber-300 border border-amber-500/40' };
  if (ball.runsOffBat === 6) return { label: '6', cls: 'bg-emerald-500 text-slate-950 font-black' };
  if (ball.runsOffBat === 4) return { label: '4', cls: 'bg-sky-500 text-slate-950 font-black' };
  return { label: String(ball.totalRuns), cls: 'bg-slate-800 text-slate-200' };
}

export default function BallFeedTab({ balls, summaries, loading }) {
  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3" aria-label="Loading ball feed">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-900/80" />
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
        <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/60 px-4 py-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Recent</span>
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
              className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4"
              aria-label={`Innings ${sum.innings} summary`}
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                <Trophy className="h-4 w-4" aria-hidden="true" />
                Innings {sum.innings} Summary • {sum.battingTeam} {sum.runs}/{sum.wickets} ({sum.overs})
              </div>
              <p className="mt-1.5 text-sm font-medium text-white">{sum.summaryText}</p>
              <ul className="mt-2.5 space-y-1 text-xs text-slate-300">
                {sum.highlights.map((hl, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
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
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
          <p className="text-sm font-medium text-slate-300">Waiting for the first delivery...</p>
          <p className="mt-1 text-xs text-slate-500">Live balls arrive automatically every few seconds.</p>
        </div>
      ) : (
        <ul className="space-y-2.5" aria-label="Ball-by-ball commentary">
          {ordered.map((ball) => {
            const badge = getBallBadge(ball);
            return (
              <li
                key={ball.seq}
                className={`rounded-2xl border p-3.5 transition ${
                  ball.isWicket
                    ? 'border-rose-500/40 bg-rose-950/20'
                    : ball.runsOffBat >= 4
                    ? 'border-emerald-500/30 bg-slate-900'
                    : 'border-slate-800/90 bg-slate-900/70'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1 pt-0.5">
                    <span
                      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-bold ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                      {ball.over - 1}.{ball.ballInOver}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-400">
                      <span className="font-semibold text-slate-200">
                        {ball.bowler} to {ball.batter}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">#{ball.seq}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-slate-200">
                      {ball.commentary || `${ball.totalRuns} run(s)`}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-500">
                      <Sparkles className="h-3 w-3 text-emerald-400" aria-hidden="true" />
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
