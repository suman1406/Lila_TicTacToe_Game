"use client";
import { useState, useEffect } from 'react';
import { useNakama } from '../lib/NakamaContext';
import { useRouter } from 'next/navigation';

export default function Home() {
  const { session, socket, login, isReady } = useNakama();
  const [nickname, setNickname] = useState('');
  const [isFindingMatch, setIsFindingMatch] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!socket) return;
    
    socket.onmatchmakermatched = (matched) => {
      console.log("Match found!", matched);
      setIsFindingMatch(false);
      const matchId = matched.match_id || (matched as any).matchId || 'match';
      if (matched.token) sessionStorage.setItem('matchToken', matched.token);
      router.push(`/game/${matchId}`);
    };
  }, [socket, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickname) return;
    await login(nickname);
  };

  const findMatch = async () => {
    if (!socket) return;
    setIsFindingMatch(true);
    await socket.addMatchmaker("*", 2, 2, { "game": "tic-tac-toe" });
  };

  if (!isReady) return <div className="container"><div className="spinner"></div></div>;

  if (!session) {
    return (
      <main className="container login-container">
        <div className="modal">
          <h2>Who are you?</h2>
          <form onSubmit={handleLogin}>
            <input 
              type="text" 
              placeholder="Nickname" 
              value={nickname} 
              onChange={e => setNickname(e.target.value)} 
              className="input-field"
              required
            />
            <button type="submit" className="btn primary">Continue</button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="container dashboard">
      {isFindingMatch ? (
        <div className="modal finding-match">
          <div className="spinner"></div>
          <h2>Finding a random player...</h2>
          <p>It usually takes a few seconds.</p>
          <button onClick={() => setIsFindingMatch(false)} className="btn mt-4" style={{background: 'transparent', border: '1px solid #475569', color: 'white'}}>Cancel</button>
        </div>
      ) : (
        <div className="dashboard-content">
          <h1 style={{fontSize: '2.5rem', marginBottom: '1rem'}}>Welcome, {session.username}</h1>
          <button onClick={findMatch} className="btn primary mt-6" style={{fontSize: '1.25rem', padding: '1rem 2rem'}}>Play Now</button>
          
          <div className="leaderboard-preview mt-8 modal" style={{marginTop: '3rem', padding: '2rem'}}>
             <h3>🏆 Leaderboard</h3>
             <p style={{color: '#94a3b8', marginTop: '1rem'}}>Global rankings arriving soon...</p>
          </div>
        </div>
      )}
    </main>
  );
}
