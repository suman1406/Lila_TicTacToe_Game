"use client";
import { useEffect, useState } from 'react';
import { useNakama } from '../../../lib/NakamaContext';
import { useParams, useRouter } from 'next/navigation';
import { MatchData } from '@heroiclabs/nakama-js';

export enum Mark { EMPTY = 0, X = 1, O = 2 }

export default function Game() {
  const params = useParams();
  const router = useRouter();
  const matchId = params.matchId as string;
  const { socket, session } = useNakama();

  const [gameState, setGameState] = useState<any>(null);
  const [myMark, setMyMark] = useState<Mark>(Mark.EMPTY);
  const [marks, setMarks] = useState<any>({});
  
  useEffect(() => {
    if (!socket || !session) return;

    const joinMatch = async () => {
        try {
            const token = sessionStorage.getItem('matchToken');
            const validMatchId = (matchId !== 'undefined' && matchId !== 'match') ? matchId : undefined;
            // The Nakama JS client `joinMatch` handles undefined strings correctly
            await socket.joinMatch(validMatchId || "", token || "");
        } catch(e) {
            console.error("Failed to join match", e);
            router.push('/');
        }
    };
    joinMatch();

    socket.onmatchdata = (matchData: MatchData) => {
        const opCode = matchData.op_code;
        if (opCode === 1 || opCode === 2) {
            const payloadStr = new TextDecoder().decode(matchData.data);
            try {
                const payload = JSON.parse(payloadStr);
                setGameState(payload.state);
                setMarks(payload.marks);
                
                if (payload.marks && session.user_id) {
                    setMyMark(payload.marks[session.user_id]);
                }
            } catch(e) {}
        }
    };

    return () => {
        socket.leaveMatch(matchId);
        socket.onmatchdata = null;
    };
  }, [socket, matchId, session, router]);

  const makeMove = async (index: number) => {
      if (!socket || !gameState) return;
      if (gameState.currentTurn !== myMark) return;
      if (gameState.board[index] !== Mark.EMPTY) return;
      
      const payload = JSON.stringify({ index });
      await socket.sendMatchState(matchId, 10, new TextEncoder().encode(payload));
  };

  const getMarkSymbol = (m: Mark) => {
      if (m === Mark.X) return 'X';
      if (m === Mark.O) return 'O';
      return '';
  };

  const isMyTurn = gameState?.currentTurn === myMark;

  if (!gameState) {
      return <div className="container"><div className="spinner"></div><h2>Joining Match...</h2></div>;
  }

  const resultMessage = gameState.winner === myMark ? "WINNER!" : gameState.isDraw ? "DRAW" : "YOU LOSE";

  return (
      <main className="container game-container">
          <div className="header" style={{textAlign: 'center', marginBottom: '2rem'}}>
             <h2 style={{color: isMyTurn ? 'var(--primary)' : 'var(--foreground)'}}>
                 {isMyTurn ? "Your Turn" : "Opponent's Turn"}
             </h2>
             <p style={{color: '#94a3b8'}}>You are: {getMarkSymbol(myMark)}</p>
          </div>

          <div className="board">
              {gameState.board.map((cell: Mark, i: number) => (
                  <div key={i} className="cell" onClick={() => makeMove(i)}>
                      <span style={{color: cell === Mark.X ? '#38bdf8' : cell === Mark.O ? '#f43f5e' : 'inherit'}}>
                          {getMarkSymbol(cell)}
                      </span>
                  </div>
              ))}
          </div>

          {(gameState.winner || gameState.isDraw) && (
              <div className="modal" style={{position: 'absolute', zIndex: 10}}>
                  <h2 style={{fontSize: '3rem', color: gameState.winner === myMark ? 'var(--primary)' : '#f43f5e', margin: 0}}>
                      {resultMessage}
                  </h2>
                  <p style={{marginTop: '0.5rem', marginBottom: '2rem'}}>
                      {gameState.winner === myMark ? "+1 Win" : ""}
                  </p>
                  <button className="btn primary" onClick={() => router.push('/')}>Play Again</button>
              </div>
          )}

          <button className="btn mt-8" onClick={() => router.push('/')} style={{background: 'transparent', border: '1px solid #475569', color: '#cbd5e1'}}>Leave Room</button>
      </main>
  );
}
