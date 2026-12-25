import { useState, useRef, useEffect } from 'react';
import { Send, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../api';

export default function ChatTab({ matchId, token, user, messages, onOpenAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSend(e) {
    e.preventDefault();
    if (!token) {
      onOpenAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;
    setSending(true);
    setError('');
    try {
      await apiFetch(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: { text: trimmed },
      });
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-[calc(100vh-270px)] min-h-[380px] flex-col rounded-2xl border border-emerald-900/10 bg-white/95 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-slate-900">Stadium Fan Chat</h2>
          <p className="text-[11px] font-medium text-slate-500">AI-moderated • Max 5 messages / 10s</p>
        </div>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No chat messages yet. Start cheering for your team!
          </div>
        ) : (
          messages.map((m) => {
            const isMe = user && m.userId === user.id;
            return (
              <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                <span className="mb-0.5 text-[11px] font-semibold text-slate-500">{m.userName}</span>
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm shadow-xs ${
                    isMe
                      ? 'bg-emerald-600 text-white font-medium'
                      : 'border border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-slate-200 p-3">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Say something to the stadium...' : 'Sign in to join fan chat'}
          maxLength={300}
          aria-label="Chat message"
          className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send chat message"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
