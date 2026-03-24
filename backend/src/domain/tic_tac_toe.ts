export enum Mark {
  EMPTY = 0,
  X = 1,
  O = 2,
}

export interface GameState {
  board: Mark[];
  currentTurn: Mark;
  winner: Mark | null;
  isDraw: boolean;
  marksPlaced: number;
}

export function createInitialState(startingMark: Mark = Mark.X): GameState {
  return {
    board: new Array(9).fill(Mark.EMPTY),
    currentTurn: startingMark,
    winner: null,
    isDraw: false,
    marksPlaced: 0,
  };
}

export function checkWin(board: Mark[]): Mark | null {
  const winLines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
    [0, 3, 6], [1, 4, 7], [2, 5, 8], // cols
    [0, 4, 8], [2, 4, 6]             // diagonals
  ];
  for (const [a, b, c] of winLines) {
    if (board[a] !== Mark.EMPTY && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }
  return null;
}

export function makeMove(state: GameState, index: number, mark: Mark): { success: boolean, state: GameState, error?: string } {
  if (state.winner || state.isDraw) {
    return { success: false, state, error: "Game is already over" };
  }
  if (state.currentTurn !== mark) {
    return { success: false, state, error: "Not your turn" };
  }
  if (index < 0 || index > 8 || state.board[index] !== Mark.EMPTY) {
    return { success: false, state, error: "Invalid move" };
  }

  const newBoard = [...state.board];
  newBoard[index] = mark;
  const marksPlaced = state.marksPlaced + 1;
  const winner = checkWin(newBoard);
  const isDraw = !winner && marksPlaced === 9;

  return {
    success: true,
    state: {
      board: newBoard,
      currentTurn: mark === Mark.X ? Mark.O : Mark.X,
      winner,
      isDraw,
      marksPlaced
    }
  };
}
