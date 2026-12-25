import { useEffect, useRef, useState, useCallback } from 'react';
import { Radio, ClipboardList, Target, MessageSquare, Sparkles } from 'lucide-react';
import { apiFetch, cacheOfflineMatch, getOfflineMatch, getStoredAuth, setStoredAuth } from './api';
import ScoreboardHeader from './components/ScoreboardHeader';
import AuthModal from './components/AuthModal';
import BallFeedTab from './components/BallFeedTab';
import ScorecardTab from './components/ScorecardTab';
import PredictionsTab from './components/PredictionsTab';
import ChatTab from './components/ChatTab';
import AskMatchTab from './components/AskMatchTab';

const MATCH_ID = 'demo';

const TABS = [
  { id: 'feed', label: 'Live', icon: Radio },
  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Sparkles },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('feed');
  const [auth, setAuth] = useState(() => getStoredAuth());
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [match, setMatch] = useState(() => getOfflineMatch());
  const [balls, setBalls] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wsStatus, setWsStatus] = useState('connecting');
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [simulating, setSimulating] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const lastSeqRef = useRef(0);
  const wsRef = useRef(null);
  const notificationsRef = useRef(notificationsEnabled);
  notificationsRef.current = notificationsEnabled;

  const refreshLeaderboardAndPredictions = useCallback(
    async (tokenOverride) => {
      try {
        const lb = await apiFetch(`/api/matches/${MATCH_ID}/leaderboard`);
        setLeaderboard(lb.leaderboard || []);
        const tk = tokenOverride !== undefined ? tokenOverride : auth.token;
        if (tk) {
          const mine = await apiFetch(`/api/matches/${MATCH_ID}/predictions/me`, { token: tk });
          setMyPredictions(mine.predictions || []);
        }
      } catch {
        // ignore transient errors
      }
    },
    [auth.token]
  );

  // Initial data load
  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      setLoading(true);
      setError('');
      try {
        const [matchRes, ballsRes, chatRes] = await Promise.all([
          apiFetch(`/api/matches/${MATCH_ID}`),
          apiFetch(`/api/matches/${MATCH_ID}/balls?since=0`),
          apiFetch(`/api/matches/${MATCH_ID}/chat`),
        ]);
        if (cancelled) return;
        setMatch(matchRes.match);
        setSummaries(matchRes.match?.summaries || []);
        cacheOfflineMatch(matchRes.match);

        const loadedBalls = ballsRes.balls || [];
        setBalls(loadedBalls);
        if (loadedBalls.length > 0) {
          lastSeqRef.current = loadedBalls[loadedBalls.length - 1].seq;
        }
        setChatMessages(chatRes.messages || []);
        await refreshLeaderboardAndPredictions();
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [refreshLeaderboardAndPredictions]);

  // Online/Offline listeners for PWA
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // WebSocket with automatic reconnect & since=<lastSeq> replay
  useEffect(() => {
    let stopped = false;
    let reconnectTimer = null;

    function connect() {
      if (stopped) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current || 0;
      const wsUrl = `${proto}//${window.location.host}/ws?matchId=${MATCH_ID}&since=${since}`;
      setWsStatus('connecting');

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!stopped) setWsStatus('connected');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ball') {
            // If match looped back to seq 1, reset local ball list
            if (msg.seq === 1 && lastSeqRef.current > 1) {
              setBalls([msg]);
              setSummaries([]);
              setMyPredictions([]);
            } else {
              setBalls((prev) => {
                if (prev.some((b) => b.seq === msg.seq)) return prev;
                return [...prev, msg];
              });
            }
            lastSeqRef.current = msg.seq;

            // Bonus: Wicket Push Notification
            if (msg.isWicket && notificationsRef.current && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              new Notification('WICKET! • Krikbuzz Live', {
                body: `${msg.dismissedBatter || msg.batter} is out (${msg.wicketType || 'Out'}) — ${msg.bowler}`,
              });
            }
          } else if (msg.type === 'commentary') {
            setBalls((prev) =>
              prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b))
            );
          } else if (msg.type === 'scoreboard') {
            const { type: _t, ...scoreData } = msg;
            setMatch((prev) => {
              const updated = { ...(prev || {}), ...scoreData, id: MATCH_ID };
              cacheOfflineMatch(updated);
              return updated;
            });
          } else if (msg.type === 'chat') {
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === msg.id)) return prev;
              return [...prev.slice(-99), msg];
            });
          } else if (msg.type === 'prediction_scored') {
            refreshLeaderboardAndPredictions();
          } else if (msg.type === 'innings_summary') {
            setSummaries((prev) => {
              if (prev.some((s) => s.innings === msg.innings)) return prev;
              return [...prev, msg];
            });
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (stopped) return;
        setWsStatus('reconnecting');
        reconnectTimer = setTimeout(connect, 1500);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();
    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [refreshLeaderboardAndPredictions]);

  async function handleToggleNotifications() {
    if (typeof Notification === 'undefined') return;
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      return;
    }
    const perm = await Notification.requestPermission();
    setNotificationsEnabled(perm === 'granted');
  }

  function handleAuthSuccess(token, user) {
    setStoredAuth(token, user);
    setAuth({ token, user });
    refreshLeaderboardAndPredictions(token);
  }

  function handleLogout() {
    setStoredAuth(null, null);
    setAuth({ token: null, user: null });
    setMyPredictions([]);
  }

  async function handleAdminSimulate() {
    if (!auth.token) return;
    setSimulating(true);
    try {
      await apiFetch(`/api/matches/${MATCH_ID}/simulate`, {
        method: 'POST',
        token: auth.token,
        body: {},
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSimulating(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 pb-20 text-slate-100">
      <ScoreboardHeader
        match={match}
        wsStatus={wsStatus}
        isOffline={isOffline}
        user={auth.user}
        notificationsEnabled={notificationsEnabled}
        onToggleNotifications={handleToggleNotifications}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onAdminSimulate={handleAdminSimulate}
        simulating={simulating}
      />

      <main className="mx-auto max-w-4xl px-4 py-4">
        {error && !match && (
          <div role="alert" className="mb-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300">
            {error}
          </div>
        )}

        {activeTab === 'feed' && <BallFeedTab balls={balls} summaries={summaries} loading={loading} />}
        {activeTab === 'scorecard' && <ScorecardTab match={match} />}
        {activeTab === 'predict' && (
          <PredictionsTab
            match={match}
            token={auth.token}
            user={auth.user}
            myPredictions={myPredictions}
            leaderboard={leaderboard}
            onOpenAuth={() => setAuthModalOpen(true)}
            onPredictionCreated={(pred) => setMyPredictions((prev) => [pred, ...prev])}
          />
        )}
        {activeTab === 'chat' && (
          <ChatTab
            matchId={MATCH_ID}
            token={auth.token}
            user={auth.user}
            messages={chatMessages}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}
        {activeTab === 'ask' && <AskMatchTab matchId={MATCH_ID} />}
      </main>

      {/* Mobile-first Bottom Navigation */}
      <nav
        aria-label="Match centre sections"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-4xl grid-cols-5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition ${
                  active ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
