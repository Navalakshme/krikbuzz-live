import { useState } from 'react';
import { Sparkles, Mic, MicOff, Send } from 'lucide-react';
import { apiFetch } from '../api';

const QUICK_QUESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What is the current run rate?',
  'How many sixes and fours?',
];

export default function AskMatchTab({ matchId }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');

  async function askQuestion(qText) {
    const q = qText.trim();
    if (!q) return;
    setLoading(true);
    setVoiceError('');
    setQuestion('');
    setHistory((prev) => [...prev, { role: 'user', text: q }]);

    try {
      const data = await apiFetch(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: { question: q },
      });
      setHistory((prev) => [...prev, { role: 'ai', text: data.answer }]);
    } catch (err) {
      setHistory((prev) => [...prev, { role: 'ai', text: `Error: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  }

  function handleVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Voice input is not supported in this browser.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setListening(true);
    setVoiceError('');

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript) {
        askQuestion(transcript);
      }
    };

    recognition.onerror = () => {
      setListening(false);
      setVoiceError('Could not capture voice. Please try again or type your question.');
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognition.start();
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-emerald-900/10 bg-white/95 p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-emerald-600" aria-hidden="true" />
          <h2 className="font-display text-xl font-extrabold text-slate-900">Ask the Match</h2>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Strictly grounded in live recorded ball data — never invents stats, and refuses unanswerable questions.
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => askQuestion(q)}
              disabled={loading}
              className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
            >
              {q}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askQuestion(question);
          }}
          className="mt-4 flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about top scorer, wickets, run rate..."
            aria-label="Ask a question about the match"
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleVoiceInput}
            aria-label={listening ? 'Listening for voice question' : 'Ask by voice'}
            title="Voice Ask the Match"
            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition ${
              listening
                ? 'border-rose-400 bg-rose-50 text-rose-600 animate-pulse'
                : 'border-slate-300 bg-white text-slate-600 hover:border-emerald-500 hover:text-emerald-700'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="Submit question"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>

        {voiceError && <p className="mt-2 text-xs font-medium text-amber-700">{voiceError}</p>}
      </div>

      {history.length > 0 && (
        <div className="space-y-2.5" aria-live="polite">
          {history.map((item, idx) => (
            <div
              key={idx}
              className={`rounded-2xl p-3.5 text-sm shadow-sm ${
                item.role === 'user'
                  ? 'ml-8 border border-slate-200 bg-white text-slate-900'
                  : 'mr-4 border border-emerald-200 bg-emerald-50 text-slate-900'
              }`}
            >
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                {item.role === 'user' ? 'You' : 'Match AI'}
              </div>
              <p className="leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
