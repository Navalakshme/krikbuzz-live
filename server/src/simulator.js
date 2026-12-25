import crypto from 'node:crypto';
import { computeScorecard, scorePrediction, getBucketForRuns } from './cricket.js';
import { fallbackCommentary, generateBallCommentary, generateInningsSummary } from './ai.js';
import { formatBallMessage } from './wsHub.js';

const TEAM_LINEUPS = {
  IND: {
    batters: ['R. Sharma', 'Y. Jaiswal', 'V. Kohli', 'S. Yadav', 'H. Pandya', 'R. Jadeja', 'R. Pant', 'A. Patel', 'J. Bumrah', 'M. Siraj', 'A. Singh'],
    bowlers: ['J. Bumrah', 'A. Singh', 'M. Siraj', 'H. Pandya', 'A. Patel', 'R. Jadeja'],
  },
  AUS: {
    batters: ['T. Head', 'M. Marsh', 'S. Smith', 'G. Maxwell', 'M. Stoinis', 'T. David', 'J. Inglis', 'P. Cummins', 'M. Starc', 'A. Zampa', 'J. Hazlewood'],
    bowlers: ['M. Starc', 'P. Cummins', 'J. Hazlewood', 'A. Zampa', 'G. Maxwell', 'M. Stoinis'],
  },
};

const WICKET_TYPES = ['Bowled', 'Caught', 'LBW', 'Caught Behind', 'Run Out'];

function pickRandomOutcome() {
  const r = Math.random();
  if (r < 0.28) return { runsOffBat: 0, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.56) return { runsOffBat: 1, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.68) return { runsOffBat: 2, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.80) return { runsOffBat: 4, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.88) return { runsOffBat: 6, extras: 0, extraType: null, isLegal: true, isWicket: false };
  if (r < 0.93) return { runsOffBat: 0, extras: 1, extraType: 'WD', isLegal: false, isWicket: false };
  if (r < 0.96) return { runsOffBat: 1, extras: 1, extraType: 'NB', isLegal: false, isWicket: false };
  return {
    runsOffBat: 0,
    extras: 0,
    extraType: null,
    isLegal: true,
    isWicket: true,
    wicketType: WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)],
  };
}

export function createMatchEngine({ db, wsHub }) {
  function resetMatch(matchId) {
    const now = new Date().toISOString();
    db.prepare('DELETE FROM balls WHERE match_id = ?').run(matchId);
    db.prepare('DELETE FROM innings_summaries WHERE match_id = ?').run(matchId);
    db.prepare(
      `UPDATE matches SET status = 'live', current_innings = 1, target_runs = NULL, last_seq = 0, updated_at = ? WHERE id = ?`
    ).run(now, matchId);
    // Reset pending predictions for this match on loop restart
    db.prepare('DELETE FROM predictions WHERE match_id = ?').run(matchId);
  }

  function scoreOverPredictions(matchId, innings, overNum, actualRuns) {
    const pending = db
      .prepare(
        `SELECT * FROM predictions WHERE match_id = ? AND innings = ? AND over_num = ? AND status = 'pending'`
      )
      .all(matchId, innings, overNum);

    if (pending.length === 0) return [];

    const updateStmt = db.prepare(
      `UPDATE predictions SET status = 'scored', actual_runs = ?, points_awarded = ? WHERE id = ?`
    );

    const results = [];
    for (const p of pending) {
      const pts = scorePrediction(p.bucket, actualRuns);
      updateStmt.run(actualRuns, pts, p.id);
      results.push({ userId: p.user_id, bucket: p.bucket, actualRuns, pointsAwarded: pts });
    }
    return results;
  }

  async function simulateBall(matchId = 'demo', overrides = {}) {
    let match = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId);
    if (!match) {
      throw new Error(`Match ${matchId} not found`);
    }

    // If match completed, loop forever for demo match
    if (match.status === 'completed') {
      resetMatch(matchId);
      match = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId);
    }

    const balls = db
      .prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC')
      .all(matchId);
    const scorecard = computeScorecard(match, balls);

    const currentInnings = match.current_innings;
    const innData = scorecard.innings.find((i) => i.innings === currentInnings);
    const legalBallsSoFar = innData ? innData.legalBalls : 0;
    const wicketsSoFar = innData ? innData.wickets : 0;

    const battingTeam = currentInnings === 1 ? match.team_a : match.team_b;
    const bowlingTeam = currentInnings === 1 ? match.team_b : match.team_a;
    const batLineup = TEAM_LINEUPS[battingTeam]?.batters || TEAM_LINEUPS.IND.batters;
    const bowlLineup = TEAM_LINEUPS[bowlingTeam]?.bowlers || TEAM_LINEUPS.AUS.bowlers;

    const overNum = Math.floor(legalBallsSoFar / 6) + 1;
    const baseOutcome =
      overrides && Object.keys(overrides).length > 0
        ? { runsOffBat: 0, extras: 0, extraType: null, isLegal: true, isWicket: false }
        : pickRandomOutcome();
    const outcome = {
      ...baseOutcome,
      ...overrides,
    };
    const isLegal = outcome.extraType === 'WD' || outcome.extraType === 'NB' ? false : outcome.isLegal !== false;
    const ballInOver = isLegal ? (legalBallsSoFar % 6) + 1 : Math.max(1, (legalBallsSoFar % 6) + 1);

    const strikerIdx = Math.min(wicketsSoFar, batLineup.length - 2);
    const nonStrikerIdx = Math.min(wicketsSoFar + 1, batLineup.length - 1);
    const batter = overrides.batter || batLineup[strikerIdx];
    const nonStriker = overrides.nonStriker || batLineup[nonStrikerIdx];
    const bowler = overrides.bowler || bowlLineup[(overNum - 1) % bowlLineup.length];

    const runsOffBat = Number(outcome.runsOffBat ?? outcome.runs ?? 0);
    const extras = Number(outcome.extras ?? (outcome.extraType ? 1 : 0));
    const totalRuns = runsOffBat + extras;
    const isWicket = Boolean(outcome.isWicket);

    const nextSeq = match.last_seq + 1;
    const now = new Date().toISOString();

    const draftRow = {
      match_id: matchId,
      seq: nextSeq,
      innings: currentInnings,
      over_num: overNum,
      ball_in_over: ballInOver,
      batter,
      non_striker: nonStriker,
      bowler,
      batting_team: battingTeam,
      bowling_team: bowlingTeam,
      runs_off_bat: runsOffBat,
      extras,
      extra_type: outcome.extraType || null,
      total_runs: totalRuns,
      is_legal: isLegal ? 1 : 0,
      is_wicket: isWicket ? 1 : 0,
      wicket_type: isWicket ? outcome.wicketType || 'Caught' : null,
      dismissed_batter: isWicket ? batter : null,
      commentary: null,
      created_at: now,
    };

    // Immediate grounded fallback commentary so the live feed is never blocked
    draftRow.commentary = fallbackCommentary(draftRow);

    db.prepare(
      `INSERT INTO balls (
        match_id, seq, innings, over_num, ball_in_over,
        batter, non_striker, bowler, batting_team, bowling_team,
        runs_off_bat, extras, extra_type, total_runs,
        is_legal, is_wicket, wicket_type, dismissed_batter, commentary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      draftRow.match_id,
      draftRow.seq,
      draftRow.innings,
      draftRow.over_num,
      draftRow.ball_in_over,
      draftRow.batter,
      draftRow.non_striker,
      draftRow.bowler,
      draftRow.batting_team,
      draftRow.bowling_team,
      draftRow.runs_off_bat,
      draftRow.extras,
      draftRow.extra_type,
      draftRow.total_runs,
      draftRow.is_legal,
      draftRow.is_wicket,
      draftRow.wicket_type,
      draftRow.dismissed_batter,
      draftRow.commentary,
      draftRow.created_at
    );

    db.prepare('UPDATE matches SET last_seq = ?, updated_at = ? WHERE id = ?').run(nextSeq, now, matchId);

    // Broadcast ball immediately (< 1s guarantee, never blocked by AI!)
    const ballMessage = formatBallMessage(draftRow);
    await wsHub.publishEvent(matchId, ballMessage);

    // Recompute updated scorecard
    const updatedBalls = [...balls, draftRow];
    const newLegalBalls = legalBallsSoFar + (isLegal ? 1 : 0);
    const newWickets = wicketsSoFar + (isWicket ? 1 : 0);
    const newRuns = (innData ? innData.runs : 0) + totalRuns;

    const overCompleted = isLegal && newLegalBalls % 6 === 0;
    const inningsEnded =
      newWickets >= 10 ||
      newLegalBalls >= match.max_overs * 6 ||
      (currentInnings === 2 && match.target_runs !== null && newRuns >= match.target_runs);

    if (overCompleted || inningsEnded) {
      const overRuns = updatedBalls
        .filter((b) => b.innings === currentInnings && b.over_num === overNum)
        .reduce((s, b) => s + b.total_runs, 0);

      const scored = scoreOverPredictions(matchId, currentInnings, overNum, overRuns);
      if (scored.length > 0) {
        await wsHub.publishEvent(matchId, {
          type: 'prediction_scored',
          matchId,
          innings: currentInnings,
          over: overNum,
          actualRuns: overRuns,
          actualBucket: getBucketForRuns(overRuns),
          scoredCount: scored.length,
        });
      }
    }

    if (inningsEnded) {
      const postInnScorecard = computeScorecard(match, updatedBalls);
      const finishedInn = postInnScorecard.innings.find((i) => i.innings === currentInnings);

      if (currentInnings === 1) {
        const target = newRuns + 1;
        db.prepare(
          'UPDATE matches SET current_innings = 2, target_runs = ?, updated_at = ? WHERE id = ?'
        ).run(target, now, matchId);
      } else {
        db.prepare("UPDATE matches SET status = 'completed', updated_at = ? WHERE id = ?").run(now, matchId);
      }

      // G2: Non-blocking AI innings summary with 3 highlights
      if (finishedInn) {
        generateInningsSummary(match, finishedInn)
          .then(async (summary) => {
            const id = crypto.randomUUID();
            db.prepare(
              `INSERT INTO innings_summaries (id, match_id, innings, batting_team, runs, wickets, overs, highlights_json, summary_text, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(
              id,
              matchId,
              currentInnings,
              finishedInn.battingTeam,
              finishedInn.runs,
              finishedInn.wickets,
              finishedInn.overs,
              JSON.stringify(summary.highlights),
              summary.summaryText,
              new Date().toISOString()
            );
            await wsHub.publishEvent(matchId, {
              type: 'innings_summary',
              matchId,
              innings: currentInnings,
              battingTeam: finishedInn.battingTeam,
              runs: finishedInn.runs,
              wickets: finishedInn.wickets,
              overs: finishedInn.overs,
              summaryText: summary.summaryText,
              highlights: summary.highlights,
            });
          })
          .catch(() => {});
      }
    }

    // Broadcast updated scoreboard snapshot
    const freshMatch = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId);
    const freshScorecard = computeScorecard(freshMatch, updatedBalls);
    await wsHub.publishEvent(matchId, { type: 'scoreboard', ...freshScorecard });

    // M6(a): Non-blocking AI commentary enhancement
    if (process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY || process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY) {
      generateBallCommentary(draftRow)
        .then(async (aiComment) => {
          if (aiComment && aiComment !== draftRow.commentary) {
            db.prepare('UPDATE balls SET commentary = ? WHERE match_id = ? AND seq = ?').run(
              aiComment,
              matchId,
              draftRow.seq
            );
            await wsHub.publishEvent(matchId, {
              type: 'commentary',
              matchId,
              seq: draftRow.seq,
              commentary: aiComment,
            });
          }
        })
        .catch(() => {});
    }

    return { ball: ballMessage, scorecard: freshScorecard };
  }

  let timer = null;
  function startDemoLoop(intervalMs = Number(process.env.SIMULATOR_INTERVAL_MS || 2500)) {
    if (timer) return;
    timer = setInterval(() => {
      simulateBall('demo').catch((err) => {
        console.error('Simulator tick error:', err.message);
      });
    }, intervalMs);
  }

  function stopDemoLoop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return { simulateBall, resetMatch, startDemoLoop, stopDemoLoop };
}
