import { useState } from 'react';
import { Target, Trophy, Lock, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../api';

const BUCKETS = [
  { id: '0-5', label: '0 - 5 Runs', hint: 'Tight / Wicket over' },
  { id: '6-10', label: '6 - 10 Runs', hint: 'Balanced over' },
  { id: '11+', label: '11+ Runs', hint: 'Big hitting over' },
];

export default function PredictionsTab({
  match,
  token,
  user,
  myPredictions,
  leaderboard,
  onOpenAuth,
  onPredictionCreated,
}) {
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const nextOver = match?.nextPredictableOver || 1;
  const currentInnings = match?.currentInnings || 1;
  const maxOvers = match?.maxOvers || 5;
  const isOverAvailable = match?.status === 'live' && nextOver <= maxOvers;

  const existingForNextOver = myPredictions.find(
    (p) => p.innings === currentInnings && p.over === nextOver
  );

  async function submitPrediction() {
    if (!token) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const data = await apiFetch(`/api/matches/${match.id}/predictions`, {
        method: 'POST',
        token,
        body: {
          innings: currentInnings,
          over: nextOver,
          bucket: selectedBucket,
        },
      });
      setFeedback({ type: 'success', text: `Locked in ${selectedBucket} for Innings ${currentInnings}, Over ${nextOver}!` });
      onPredictionCreated(data.prediction);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Predict Next Over Card */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white/95 p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            <h2 className="font-display text-xl font-extrabold text-slate-900">Predict Next Over</h2>
          </div>
          {isOverAvailable && (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
              Inn {currentInnings} • Over {nextOver}
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Exact bucket: <strong className="text-emerald-700">+10 pts</strong> • Adjacent bucket:{' '}
          <strong className="text-amber-600">+3 pts</strong>. Locks as soon as the over begins.
        </p>

        {!isOverAvailable ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>No upcoming overs left in this innings. Wait for the next innings or match loop.</span>
          </div>
        ) : existingForNextOver ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              You predicted <strong>{existingForNextOver.bucket}</strong> for Over {nextOver}. Results score automatically at the end of the over.
            </span>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs bucket for next over">
              {BUCKETS.map((b) => {
                const active = selectedBucket === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setSelectedBucket(b.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
                    }`}
                  >
                    <div className="font-display text-base font-extrabold">{b.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{b.hint}</div>
                  </button>
                );
              })}
            </div>

            {feedback && (
              <div
                role="alert"
                className={`rounded-xl px-3 py-2 text-xs font-medium ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <button
              type="button"
              onClick={submitPrediction}
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
            >
              {!user
                ? 'Sign in to Predict'
                : submitting
                ? 'Locking prediction...'
                : `Lock Prediction (${selectedBucket})`}
            </button>
          </div>
        )}
      </section>

      {/* My Predictions */}
      {user && myPredictions.length > 0 && (
        <section className="rounded-2xl border border-emerald-900/10 bg-white/95 p-4 shadow-sm">
          <h3 className="font-display text-lg font-extrabold text-slate-900">Your Predictions</h3>
          <div className="mt-3 space-y-2">
            {myPredictions.slice(0, 8).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-800">
                    Inn {p.innings} • Over {p.over}
                  </span>
                  <span className="ml-2 rounded bg-white px-1.5 py-0.5 font-semibold text-slate-700 border border-slate-200">
                    {p.bucket}
                  </span>
                </div>
                {p.status === 'pending' ? (
                  <span className="font-semibold text-amber-600">Pending</span>
                ) : (
                  <span className={p.pointsAwarded > 0 ? 'font-bold text-emerald-700' : 'text-slate-400'}>
                    {p.actualRuns} runs • +{p.pointsAwarded} pts
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Leaderboard */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white/95 p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-500" aria-hidden="true" />
          <h3 className="font-display text-xl font-extrabold text-slate-900">Match Leaderboard</h3>
        </div>
        {leaderboard.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No predictions scored yet. Be the first on the board!</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Fan</th>
                  <th className="py-2 pr-2 text-right">Exact</th>
                  <th className="py-2 text-right">Points</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((row, idx) => (
                  <tr key={row.userId} className="border-b border-slate-100 last:border-0">
                    <td className="py-2.5 pr-2 font-bold text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 pr-2 font-semibold text-slate-900">{row.name}</td>
                    <td className="py-2.5 pr-2 text-right text-slate-600 tabular-nums">{row.exactHits}</td>
                    <td className="py-2.5 text-right font-bold text-emerald-700 tabular-nums">{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
