import { computeScorecard } from './cricket.js';

const ABUSIVE_PATTERNS = [
  /\b(fuck(ing|ed|er|s)?|shit(ty)?|bitch(es)?|asshole(s)?|bastard(s)?|dick(head)?|cunt|slut|whore|motherfucker|madarchod|bhenchod|chutiya)\b/i,
  /\b(kill\s+yourself|kys|die\s+idiot|i\s+will\s+kill)\b/i,
  /\b(nigger|faggot|retard(ed)?)\b/i,
];

function getLlmConfig() {
  if (process.env.GEMINI_API_KEY) {
    return { provider: 'gemini', apiKey: process.env.GEMINI_API_KEY };
  }
  if (process.env.GROQ_API_KEY) {
    return {
      provider: 'openai-compat',
      apiKey: process.env.GROQ_API_KEY,
      url: 'https://api.groq.com/openai/v1/chat/completions',
      model: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
    };
  }
  if (process.env.OPENROUTER_API_KEY) {
    return {
      provider: 'openai-compat',
      apiKey: process.env.OPENROUTER_API_KEY,
      url: 'https://openrouter.ai/api/v1/chat/completions',
      model: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free',
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: 'openai-compat',
      apiKey: process.env.OPENAI_API_KEY,
      url: 'https://api.openai.com/v1/chat/completions',
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    };
  }
  return null;
}

async function callLlm(systemPrompt, userPrompt, timeoutMs = 4500) {
  const cfg = getLlmConfig();
  if (!cfg) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (cfg.provider === 'gemini') {
      const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${cfg.apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 220 },
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    }

    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        max_tokens: 220,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * M6(a): One line of AI commentary for every ball, generated from ball data only.
 */
export async function generateBallCommentary(ball) {
  const ballFact = {
    over: `${ball.over_num - 1}.${ball.ball_in_over}`,
    bowler: ball.bowler,
    batter: ball.batter,
    runsOffBat: ball.runs_off_bat,
    extras: ball.extras,
    extraType: ball.extra_type,
    totalRuns: ball.total_runs,
    isWicket: Boolean(ball.is_wicket),
    wicketType: ball.wicket_type,
    dismissedBatter: ball.dismissed_batter,
  };

  const llmText = await callLlm(
    'You are a crisp cricket commentator. Write exactly ONE short, exciting commentary sentence using ONLY the facts in the JSON. Do not invent fielders, speeds, pitch conditions, or match totals not present in the JSON.',
    JSON.stringify(ballFact),
    3000
  );
  if (llmText) {
    return llmText.split('\n')[0].slice(0, 220);
  }

  return fallbackCommentary(ball);
}

export function fallbackCommentary(ball) {
  const overLabel = `${ball.over_num - 1}.${ball.ball_in_over}`;
  if (ball.is_wicket) {
    const outBatter = ball.dismissed_batter || ball.batter;
    const how = ball.wicket_type ? ` (${ball.wicket_type})` : '';
    return `${overLabel}: WICKET! ${ball.bowler} strikes — ${outBatter} is out${how}!`;
  }
  if (ball.extra_type === 'WD') {
    return `${overLabel}: Wide ball from ${ball.bowler}, ${ball.total_runs} extra run${ball.total_runs > 1 ? 's' : ''} added.`;
  }
  if (ball.extra_type === 'NB') {
    return `${overLabel}: No-ball by ${ball.bowler}! ${ball.total_runs} run${ball.total_runs > 1 ? 's' : ''} to the total.`;
  }
  if (ball.runs_off_bat === 6) {
    return `${overLabel}: MAXIMUM! ${ball.batter} launches ${ball.bowler} for a huge SIX!`;
  }
  if (ball.runs_off_bat === 4) {
    return `${overLabel}: FOUR! ${ball.batter} dispatches ${ball.bowler} to the boundary.`;
  }
  if (ball.total_runs === 0) {
    return `${overLabel}: Dot ball — ${ball.bowler} keeps ${ball.batter} quiet.`;
  }
  return `${overLabel}: ${ball.batter} takes ${ball.total_runs} run${ball.total_runs > 1 ? 's' : ''} off ${ball.bowler}.`;
}

/**
 * M5: AI moderation that blocks abuse (HTTP 422).
 */
export async function moderateChatMessage(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Message cannot be empty.' };
  }

  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(trimmed)) {
      return { allowed: false, reason: 'Message blocked by moderation: abusive or offensive language.' };
    }
  }

  const cfg = getLlmConfig();
  if (cfg) {
    const verdict = await callLlm(
      'You are a chat moderator for a live cricket fan chat. Reply ONLY with "ALLOW" or "BLOCK: <short reason>". Block hate speech, slurs, harassment, threats, or severe profanity. Allow normal cricket banter and excitement.',
      trimmed,
      2500
    );
    if (verdict && verdict.toUpperCase().startsWith('BLOCK')) {
      return {
        allowed: false,
        reason: verdict.slice(6).replace(/^[:\s]+/, '') || 'Message blocked by AI moderation.',
      };
    }
  }

  return { allowed: true };
}

/**
 * Build strictly verified match facts from stored balls.
 */
export function buildVerifiedMatchFacts(match, balls) {
  const scorecard = computeScorecard(match, balls);
  const allBatters = scorecard.innings.flatMap((inn) =>
    inn.batters.map((b) => ({ ...b, innings: inn.innings, team: inn.battingTeam }))
  );
  const allBowlers = scorecard.innings.flatMap((inn) =>
    inn.bowlers.map((bw) => ({ ...bw, innings: inn.innings, team: inn.bowlingTeam }))
  );

  const topScorer = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null;
  const topBowler = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0] || null;
  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;

  return {
    matchTitle: match.title,
    status: match.status,
    currentInnings: scorecard.currentInnings,
    score: `${scorecard.runs}/${scorecard.wickets}`,
    overs: scorecard.overs,
    runRate: scorecard.runRate,
    targetRuns: scorecard.targetRuns,
    totalBallsRecorded: balls.length,
    topScorer,
    topBowler,
    innings: scorecard.innings,
    lastBall: lastBall
      ? {
          seq: lastBall.seq,
          innings: lastBall.innings,
          over: lastBall.over_num,
          ballInOver: lastBall.ball_in_over,
          batter: lastBall.batter,
          bowler: lastBall.bowler,
          totalRuns: lastBall.total_runs,
          isWicket: Boolean(lastBall.is_wicket),
          wicketType: lastBall.wicket_type,
        }
      : null,
  };
}

const UNANSWERABLE_TOPICS =
  /\b(weather|rain|temperature|humidity|forecast|salary|net worth|contract|age|birthday|wife|husband|girlfriend|umpire|referee|stadium|crowd|attendance|ticket|who will win|predict|prediction|odds|betting|coach|captaincy|toss)\b/i;

/**
 * M6(b): "Ask the match" grounded strictly in stored ball data, refusing what data cannot answer.
 */
export async function answerMatchQuestion(question, match, balls) {
  const q = String(question || '').trim();
  if (!q) {
    return { answer: 'Please ask a question about the live match.' };
  }

  if (!balls || balls.length === 0) {
    return {
      answer: 'I cannot answer that yet because no balls have been recorded in this match so far.',
    };
  }

  if (UNANSWERABLE_TOPICS.test(q)) {
    return {
      answer:
        'I cannot answer that from the recorded match data. I only have ball-by-ball delivery, batter, bowler, and score data.',
    };
  }

  const facts = buildVerifiedMatchFacts(match, balls);

  const cfg = getLlmConfig();
  if (cfg) {
    const llmAnswer = await callLlm(
      'You are Krikbuzz Match Q&A. Answer the user question using ONLY the verified JSON match facts provided. Never invent any number, player, or detail not present in the JSON. If the JSON does not contain enough information to answer, clearly refuse by saying you cannot answer from the recorded match data.',
      `Question: ${q}\n\nVerified Match Facts JSON:\n${JSON.stringify(facts)}`,
      4500
    );
    if (llmAnswer) {
      return { answer: llmAnswer };
    }
  }

  return { answer: deterministicMatchAnswer(q, facts) };
}

function deterministicMatchAnswer(q, facts) {
  const lower = q.toLowerCase();

  if (/\b(top scorer|highest scorer|most runs|leading run|best batter|best batsman)\b/.test(lower)) {
    if (!facts.topScorer) {
      return 'No batter statistics are available yet.';
    }
    const b = facts.topScorer;
    return `The top scorer so far is ${b.name} (${b.team}, Innings ${b.innings}) with ${b.runs} runs off ${b.balls} balls (${b.fours} fours, ${b.sixes} sixes, SR ${b.strikeRate}).`;
  }

  if (/\b(most wickets|top bowler|best bowler|leading wicket)\b/.test(lower)) {
    if (!facts.topBowler || facts.topBowler.wickets === 0) {
      const economical = [...facts.innings.flatMap((i) => i.bowlers)].sort((a, b) => a.economy - b.economy)[0];
      if (!economical) return 'No bowler statistics are available yet.';
      return `No wickets have fallen yet. ${economical.name} has the best economy at ${economical.economy} (${economical.runsConceded} runs in ${economical.overs} overs).`;
    }
    const bw = facts.topBowler;
    return `The leading wicket-taker is ${bw.name} (${bw.team}) with ${bw.wickets} wicket${bw.wickets > 1 ? 's' : ''} for ${bw.runsConceded} runs in ${bw.overs} overs (Econ ${bw.economy}).`;
  }

  if (/\b(run rate|crr|scoring rate)\b/.test(lower)) {
    return `The current run rate in Innings ${facts.currentInnings} is ${facts.runRate} (${facts.score} in ${facts.overs} overs).`;
  }

  if (/\b(score|total|wickets|overs|how many runs)\b/.test(lower)) {
    const targetNote = facts.targetRuns ? ` Chasing a target of ${facts.targetRuns}.` : '';
    return `${facts.matchTitle}: Current score is ${facts.score} in ${facts.overs} overs (Run Rate ${facts.runRate}).${targetNote}`;
  }

  if (/\b(sixes|fours|boundaries)\b/.test(lower)) {
    const totalFours = facts.innings.reduce((s, i) => s + i.fours, 0);
    const totalSixes = facts.innings.reduce((s, i) => s + i.sixes, 0);
    return `Across the recorded deliveries, there have been ${totalFours} fours and ${totalSixes} sixes.`;
  }

  if (/\b(extras|wides|no balls)\b/.test(lower)) {
    const totalExtras = facts.innings.reduce((s, i) => s + i.extras, 0);
    return `Total extras conceded so far: ${totalExtras}.`;
  }

  if (/\b(last ball|latest ball|recent ball)\b/.test(lower) && facts.lastBall) {
    const lb = facts.lastBall;
    const outcome = lb.isWicket ? `WICKET (${lb.wicketType || 'out'})` : `${lb.totalRuns} run(s)`;
    return `Last ball (#${lb.seq}, Over ${lb.over - 1}.${lb.ballInOver}): ${lb.bowler} to ${lb.batter} — ${outcome}.`;
  }

  if (/\b(target|need to win|chase)\b/.test(lower)) {
    if (!facts.targetRuns) {
      return 'No target has been set yet because the first innings is still in progress.';
    }
    const currRuns = Number(facts.score.split('/')[0]);
    const needed = Math.max(0, facts.targetRuns - currRuns);
    return `The target is ${facts.targetRuns}. Currently ${needed} more run${needed === 1 ? '' : 's'} needed.`;
  }

  return 'I cannot answer that from the recorded match data. Try asking about the score, run rate, top scorer, leading bowler, boundaries, extras, target, or the last ball.';
}

/**
 * G2: AI innings summary with 3 highlights when an innings ends.
 */
export async function generateInningsSummary(match, inningsData) {
  const topBat = [...inningsData.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowl = [...inningsData.bowlers].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0];

  const fallbackHighlights = [
    `${inningsData.battingTeam} posted ${inningsData.runs}/${inningsData.wickets} in ${inningsData.overs} overs (RR ${inningsData.runRate}).`,
    topBat
      ? `Top batter: ${topBat.name} scored ${topBat.runs} off ${topBat.balls} balls (${topBat.fours}x4, ${topBat.sixes}x6).`
      : `Boundary count: ${inningsData.fours} fours and ${inningsData.sixes} sixes.`,
    topBowl
      ? `Best bowling: ${topBowl.name} took ${topBowl.wickets}/${topBowl.runsConceded} in ${topBowl.overs} overs.`
      : `Extras conceded: ${inningsData.extras}.`,
  ];

  const cfg = getLlmConfig();
  if (cfg) {
    const raw = await callLlm(
      'Summarize the cricket innings using ONLY the JSON provided. Return valid JSON: {"summary": "...", "highlights": ["...", "...", "..."]} with exactly 3 concise highlights.',
      JSON.stringify({ matchTitle: match.title, innings: inningsData }),
      4000
    );
    if (raw) {
      try {
        const cleaned = raw.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        if (parsed.summary && Array.isArray(parsed.highlights) && parsed.highlights.length === 3) {
          return {
            summaryText: String(parsed.summary),
            highlights: parsed.highlights.map(String),
          };
        }
      } catch {
        // fallback below
      }
    }
  }

  return {
    summaryText: `${inningsData.battingTeam} finished Innings ${inningsData.innings} at ${inningsData.runs}/${inningsData.wickets} (${inningsData.overs} ov).`,
    highlights: fallbackHighlights,
  };
}
