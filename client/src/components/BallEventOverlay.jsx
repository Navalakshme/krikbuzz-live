export default function BallEventOverlay({ event }) {
  if (!event) return null;

  const { ball } = event;

  // Big 6 animation
  if (ball.runsOffBat === 6 && !ball.isWicket) {
    return (
      <div
        key={event.id}
        className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4"
        aria-live="assertive"
      >
        <div className="animate-six-pop relative flex flex-col items-center rounded-3xl border-4 border-amber-300 bg-gradient-to-br from-emerald-600 via-emerald-500 to-teal-600 px-10 py-7 text-center text-white shadow-2xl shadow-emerald-900/30">
          <div className="font-display text-xs font-extrabold uppercase tracking-[0.28em] text-amber-200">
            Maximum! Out of the Park!
          </div>
          <div className="font-display mt-1 text-8xl font-black leading-none tracking-tight text-white drop-shadow-md">
            6
          </div>
          <div className="mt-2 rounded-full bg-white/20 px-4 py-1 text-xs font-bold backdrop-blur-sm">
            {ball.batter} • {ball.over - 1}.{ball.ballInOver} ov
          </div>
        </div>
      </div>
    );
  }

  // Wicket animation
  if (ball.isWicket) {
    return (
      <div
        key={event.id}
        className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4"
        aria-live="assertive"
      >
        <div className="animate-wicket-shake relative flex flex-col items-center rounded-3xl border-4 border-rose-200 bg-gradient-to-br from-rose-600 via-red-600 to-rose-700 px-9 py-6 text-center text-white shadow-2xl shadow-rose-900/30">
          <div className="font-display text-xs font-extrabold uppercase tracking-[0.25em] text-rose-100">
            {ball.wicketType || 'OUT'}!
          </div>
          <div className="font-display mt-1 text-6xl font-black leading-none tracking-tight">
            WICKET!
          </div>
          <div className="mt-2 rounded-full bg-black/20 px-4 py-1 text-xs font-bold">
            {ball.dismissedBatter || ball.batter} • b {ball.bowler}
          </div>
        </div>
      </div>
    );
  }

  // Four boundary animation
  if (ball.runsOffBat === 4) {
    return (
      <div
        key={event.id}
        className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4"
        aria-live="polite"
      >
        <div className="animate-four-sweep flex flex-col items-center rounded-3xl border-4 border-sky-200 bg-gradient-to-br from-sky-600 via-blue-600 to-indigo-600 px-9 py-6 text-center text-white shadow-2xl shadow-sky-900/25">
          <div className="font-display text-xs font-extrabold uppercase tracking-[0.25em] text-sky-100">
            Cracking Boundary!
          </div>
          <div className="font-display mt-1 text-7xl font-black leading-none">FOUR • 4</div>
          <div className="mt-2 rounded-full bg-white/20 px-4 py-1 text-xs font-bold">
            {ball.batter}
          </div>
        </div>
      </div>
    );
  }

  // Extras (Wide / No-ball)
  if (ball.extraType) {
    const label = ball.extraType === 'WD' ? 'WIDE BALL' : ball.extraType === 'NB' ? 'NO BALL!' : ball.extraType;
    return (
      <div
        key={event.id}
        className="pointer-events-none fixed inset-x-0 top-36 z-50 flex justify-center px-4"
        aria-live="polite"
      >
        <div className="animate-run-pill rounded-2xl border-2 border-amber-300 bg-amber-500 px-6 py-2.5 text-center text-white shadow-xl">
          <span className="font-display text-2xl font-black tracking-wide">
            {label} (+{ball.totalRuns})
          </span>
        </div>
      </div>
    );
  }

  // Dot / 1 / 2 / 3 runs subtle badge
  const runLabel =
    ball.totalRuns === 0
      ? 'DOT BALL'
      : `${ball.totalRuns} RUN${ball.totalRuns > 1 ? 'S' : ''}`;
  return (
    <div
      key={event.id}
      className="pointer-events-none fixed inset-x-0 top-36 z-50 flex justify-center px-4"
      aria-live="polite"
    >
      <div className="animate-run-pill rounded-2xl border border-emerald-300 bg-white/95 px-5 py-2 text-center shadow-lg backdrop-blur-sm">
        <span className="font-display text-xl font-extrabold tracking-wide text-emerald-800">
          {runLabel}
        </span>
        <span className="ml-2 text-xs font-semibold text-slate-500">
          {ball.batter}
        </span>
      </div>
    </div>
  );
}
