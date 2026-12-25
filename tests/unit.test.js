import test from 'node:test';
import assert from 'node:assert/strict';
import { formatOvers, computeRunRate, scorePrediction, computeScorecard } from '../server/src/cricket.js';
import { moderateChatMessage, answerMatchQuestion, fallbackCommentary } from '../server/src/ai.js';

test('formatOvers and computeRunRate handle legal balls only', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(13), '2.1');
  assert.equal(computeRunRate(12, 6), 12);
  assert.equal(computeRunRate(15, 12), 7.5);
  assert.equal(computeRunRate(0, 0), 0);
});

test('scorePrediction awards 10 for exact, 3 for adjacent, 0 otherwise', () => {
  assert.equal(scorePrediction('0-5', 4), 10);
  assert.equal(scorePrediction('6-10', 4), 3);
  assert.equal(scorePrediction('11+', 4), 0);
  assert.equal(scorePrediction('6-10', 8), 10);
  assert.equal(scorePrediction('0-5', 8), 3);
  assert.equal(scorePrediction('11+', 8), 3);
  assert.equal(scorePrediction('11+', 14), 10);
  assert.equal(scorePrediction('6-10', 14), 3);
  assert.equal(scorePrediction('0-5', 14), 0);
});

test('computeScorecard counts legal balls, extras, and player stats accurately', () => {
  const match = { id: 'demo', title: 'IND vs AUS', team_a: 'IND', team_b: 'AUS', format: 'T5', max_overs: 5, status: 'live', current_innings: 1, target_runs: null, last_seq: 3 };
  const balls = [
    { seq: 1, innings: 1, over_num: 1, ball_in_over: 1, batter: 'R. Sharma', non_striker: 'Y. Jaiswal', bowler: 'M. Starc', batting_team: 'IND', bowling_team: 'AUS', runs_off_bat: 4, extras: 0, extra_type: null, total_runs: 4, is_legal: 1, is_wicket: 0 },
    { seq: 2, innings: 1, over_num: 1, ball_in_over: 2, batter: 'R. Sharma', non_striker: 'Y. Jaiswal', bowler: 'M. Starc', batting_team: 'IND', bowling_team: 'AUS', runs_off_bat: 0, extras: 1, extra_type: 'WD', total_runs: 1, is_legal: 0, is_wicket: 0 },
    { seq: 3, innings: 1, over_num: 1, ball_in_over: 2, batter: 'R. Sharma', non_striker: 'Y. Jaiswal', bowler: 'M. Starc', batting_team: 'IND', bowling_team: 'AUS', runs_off_bat: 0, extras: 0, extra_type: null, total_runs: 0, is_legal: 1, is_wicket: 1, wicket_type: 'Bowled', dismissed_batter: 'R. Sharma' },
  ];
  const sc = computeScorecard(match, balls);
  assert.equal(sc.runs, 5);
  assert.equal(sc.wickets, 1);
  assert.equal(sc.overs, '0.2');
  assert.equal(sc.innings[0].batters[0].runs, 4);
  assert.equal(sc.innings[0].batters[0].balls, 2); // wide does not count as ball faced
  assert.equal(sc.innings[0].batters[0].out, true);
  assert.equal(sc.innings[0].bowlers[0].wickets, 1);
});

test('moderateChatMessage blocks abuse and allows normal fan banter', async () => {
  const ok = await moderateChatMessage('What a six by Kohli! Go India!');
  assert.equal(ok.allowed, true);

  const bad = await moderateChatMessage('You are an asshole');
  assert.equal(bad.allowed, false);
});

test('answerMatchQuestion grounds stats and refuses unanswerable queries', async () => {
  const match = { id: 'demo', title: 'IND vs AUS', team_a: 'IND', team_b: 'AUS', format: 'T5', max_overs: 5, status: 'live', current_innings: 1, target_runs: null, last_seq: 2 };
  const balls = [
    { seq: 1, innings: 1, over_num: 1, ball_in_over: 1, batter: 'V. Kohli', non_striker: 'R. Sharma', bowler: 'M. Starc', batting_team: 'IND', bowling_team: 'AUS', runs_off_bat: 6, extras: 0, extra_type: null, total_runs: 6, is_legal: 1, is_wicket: 0 },
    { seq: 2, innings: 1, over_num: 1, ball_in_over: 2, batter: 'R. Sharma', non_striker: 'V. Kohli', bowler: 'M. Starc', batting_team: 'IND', bowling_team: 'AUS', runs_off_bat: 1, extras: 0, extra_type: null, total_runs: 1, is_legal: 1, is_wicket: 0 },
  ];

  const top = await answerMatchQuestion('Who is the top scorer?', match, balls);
  assert.match(top.answer, /V\. Kohli/);
  assert.match(top.answer, /6 runs/);

  const weather = await answerMatchQuestion('What is the weather forecast at the stadium?', match, balls);
  assert.match(weather.answer, /cannot answer/i);

  const line = fallbackCommentary(balls[0]);
  assert.match(line, /V\. Kohli/);
  assert.match(line, /SIX/);
});
