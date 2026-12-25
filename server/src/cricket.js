export const BUCKETS = ['0-5', '6-10', '11+'];

export function getBucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = getBucketForRuns(actualRuns);
  if (predictedBucket === actualBucket) return 10;
  const predIdx = BUCKETS.indexOf(predictedBucket);
  const actIdx = BUCKETS.indexOf(actualBucket);
  if (predIdx !== -1 && actIdx !== -1 && Math.abs(predIdx - actIdx) === 1) {
    return 3;
  }
  return 0;
}

export function formatOvers(legalBalls) {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

export function computeRunRate(runs, legalBalls) {
  if (legalBalls === 0) return 0;
  const oversFloat = legalBalls / 6;
  return Number((runs / oversFloat).toFixed(2));
}

/**
 * Compute full live scorecard and player stats strictly from stored balls.
 */
export function computeScorecard(match, balls) {
  const inningsMap = new Map();

  for (const b of balls) {
    if (!inningsMap.has(b.innings)) {
      inningsMap.set(b.innings, {
        innings: b.innings,
        battingTeam: b.batting_team,
        bowlingTeam: b.bowling_team,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: 0,
        fours: 0,
        sixes: 0,
        batters: new Map(),
        bowlers: new Map(),
        overRuns: new Map(),
        lastBall: null,
      });
    }

    const inn = inningsMap.get(b.innings);
    inn.runs += b.total_runs;
    inn.extras += b.extras;
    if (b.is_legal) inn.legalBalls += 1;
    if (b.is_wicket) inn.wickets += 1;
    if (b.runs_off_bat === 4) inn.fours += 1;
    if (b.runs_off_bat === 6) inn.sixes += 1;
    inn.lastBall = b;

    inn.overRuns.set(b.over_num, (inn.overRuns.get(b.over_num) || 0) + b.total_runs);

    // Batter stats
    if (!inn.batters.has(b.batter)) {
      inn.batters.set(b.batter, {
        name: b.batter,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        wicketType: null,
      });
    }
    const bat = inn.batters.get(b.batter);
    bat.runs += b.runs_off_bat;
    if (b.extra_type !== 'WD') {
      bat.balls += 1;
    }
    if (b.runs_off_bat === 4) bat.fours += 1;
    if (b.runs_off_bat === 6) bat.sixes += 1;

    if (b.is_wicket) {
      const outName = b.dismissed_batter || b.batter;
      if (!inn.batters.has(outName)) {
        inn.batters.set(outName, {
          name: outName,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          out: true,
          wicketType: b.wicket_type || 'out',
        });
      } else {
        const outBat = inn.batters.get(outName);
        outBat.out = true;
        outBat.wicketType = b.wicket_type || 'out';
      }
    }

    // Bowler stats
    if (!inn.bowlers.has(b.bowler)) {
      inn.bowlers.set(b.bowler, {
        name: b.bowler,
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
      });
    }
    const bowl = inn.bowlers.get(b.bowler);
    if (b.is_legal) bowl.legalBalls += 1;
    if (b.extra_type !== 'LB' && b.extra_type !== 'B') {
      bowl.runsConceded += b.total_runs;
    }
    if (b.is_wicket && b.wicket_type !== 'Run Out') {
      bowl.wickets += 1;
    }
  }

  const inningsSummaries = [];
  for (const [, inn] of [...inningsMap.entries()].sort((a, b) => a[0] - b[0])) {
    const batters = [...inn.batters.values()].map((bt) => ({
      ...bt,
      strikeRate: bt.balls > 0 ? Number(((bt.runs / bt.balls) * 100).toFixed(1)) : 0,
    }));
    const bowlers = [...inn.bowlers.values()].map((bw) => ({
      ...bw,
      overs: formatOvers(bw.legalBalls),
      economy: bw.legalBalls > 0 ? Number((bw.runsConceded / (bw.legalBalls / 6)).toFixed(2)) : 0,
    }));
    inningsSummaries.push({
      innings: inn.innings,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
      overs: formatOvers(inn.legalBalls),
      runRate: computeRunRate(inn.runs, inn.legalBalls),
      extras: inn.extras,
      fours: inn.fours,
      sixes: inn.sixes,
      batters,
      bowlers,
      overRuns: Object.fromEntries(inn.overRuns),
    });
  }

  const currentInnData =
    inningsSummaries.find((i) => i.innings === match.current_innings) ||
    inningsSummaries[inningsSummaries.length - 1] || {
      innings: match.current_innings,
      battingTeam: match.current_innings === 1 ? match.team_a : match.team_b,
      bowlingTeam: match.current_innings === 1 ? match.team_b : match.team_a,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
      extras: 0,
      fours: 0,
      sixes: 0,
      batters: [],
      bowlers: [],
      overRuns: {},
    };

  const completedOvers = Math.floor(currentInnData.legalBalls / 6);
  const currentOverStarted = currentInnData.legalBalls % 6 > 0 ||
    balls.some((b) => b.innings === currentInnData.innings && b.over_num === completedOvers + 1);
  const nextPredictableOver = completedOvers + (currentOverStarted ? 2 : 1);

  return {
    matchId: match.id,
    title: match.title,
    teamA: match.team_a,
    teamB: match.team_b,
    format: match.format,
    maxOvers: match.max_overs,
    status: match.status,
    currentInnings: match.current_innings,
    targetRuns: match.target_runs,
    lastSeq: match.last_seq,
    runs: currentInnData.runs,
    wickets: currentInnData.wickets,
    legalBalls: currentInnData.legalBalls,
    overs: currentInnData.overs,
    runRate: currentInnData.runRate,
    battingTeam: currentInnData.battingTeam,
    bowlingTeam: currentInnData.bowlingTeam,
    nextPredictableOver,
    innings: inningsSummaries,
  };
}
