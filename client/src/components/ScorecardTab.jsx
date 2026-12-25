export default function ScorecardTab({ match }) {
  const innings = match?.innings || [];

  if (innings.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
        Scorecard will appear as soon as the first ball is bowled.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {[...innings].reverse().map((inn) => (
        <section key={inn.innings} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-bold text-white">
                {inn.battingTeam} • Innings {inn.innings}
              </h2>
              <p className="text-xs text-slate-400">
                Overs {inn.overs} • Run Rate {inn.runRate.toFixed(2)} • Extras {inn.extras}
              </p>
            </div>
            <div className="text-xl font-black text-emerald-400 tabular-nums">
              {inn.runs}/{inn.wickets}
            </div>
          </div>

          {/* Batting table */}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-2">Batter</th>
                  <th className="py-2 px-2 text-right">R</th>
                  <th className="py-2 px-2 text-right">B</th>
                  <th className="py-2 px-2 text-right">4s</th>
                  <th className="py-2 px-2 text-right">6s</th>
                  <th className="py-2 pl-2 text-right">SR</th>
                </tr>
              </thead>
              <tbody>
                {inn.batters.map((b) => (
                  <tr key={b.name} className="border-b border-slate-800/50 last:border-0">
                    <td className="py-2 pr-2">
                      <div className="font-semibold text-slate-100">
                        {b.name} {!b.out && <span className="text-emerald-400">*</span>}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {b.out ? b.wicketType || 'out' : 'not out'}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-white tabular-nums">{b.runs}</td>
                    <td className="py-2 px-2 text-right text-slate-300 tabular-nums">{b.balls}</td>
                    <td className="py-2 px-2 text-right text-slate-400 tabular-nums">{b.fours}</td>
                    <td className="py-2 px-2 text-right text-slate-400 tabular-nums">{b.sixes}</td>
                    <td className="py-2 pl-2 text-right text-slate-300 tabular-nums">{b.strikeRate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Bowling table */}
          <div className="mt-4 overflow-x-auto border-t border-slate-800 pt-3">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-2">Bowler</th>
                  <th className="py-2 px-2 text-right">O</th>
                  <th className="py-2 px-2 text-right">R</th>
                  <th className="py-2 px-2 text-right">W</th>
                  <th className="py-2 pl-2 text-right">Econ</th>
                </tr>
              </thead>
              <tbody>
                {inn.bowlers.map((bw) => (
                  <tr key={bw.name} className="border-b border-slate-800/50 last:border-0">
                    <td className="py-2 pr-2 font-semibold text-slate-100">{bw.name}</td>
                    <td className="py-2 px-2 text-right text-slate-300 tabular-nums">{bw.overs}</td>
                    <td className="py-2 px-2 text-right text-slate-300 tabular-nums">{bw.runsConceded}</td>
                    <td className="py-2 px-2 text-right font-bold text-emerald-400 tabular-nums">{bw.wickets}</td>
                    <td className="py-2 pl-2 text-right text-slate-300 tabular-nums">{bw.economy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
