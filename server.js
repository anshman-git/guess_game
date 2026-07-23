const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const rooms = {};

const ROUND_CONFIGS = [
  { round: 1, max: 100, time: 120 },
  { round: 2, max: 1000, time: 120 },
  { round: 3, max: 10000, time: 120 }
];

function generateRoomCode() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function generateNumber(max) {
  return Math.floor(Math.random() * max) + 1;
}

function calculateScore(attempts, timeLeft, maxTime) {
  const attemptScore = Math.max(0, 1000 - (attempts - 1) * 50);
  const timeBonus = Math.floor((timeLeft / maxTime) * 500);
  return attemptScore + timeBonus;
}

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('create-room', (playerName, callback) => {
    let code = generateRoomCode();
    while (rooms[code]) {
      code = generateRoomCode();
    }

    rooms[code] = {
      host: socket.id,
      players: [{ id: socket.id, name: playerName, score: 0 }],
      currentRound: 0,
      gameStarted: false,
      roundActive: false,
      number: null,
      maxNumber: 0,
      timeLeft: 0,
      timer: null,
      guesses: {},
      roundHistory: []
    };

    socket.join(code);
    socket.roomCode = code;
    socket.playerName = playerName;

    callback({ success: true, code, isHost: true });
    io.to(code).emit('room-update', getRoomData(code));
  });

  socket.on('join-room', (code, playerName, callback) => {
    const room = rooms[code];
    if (!room) {
      return callback({ success: false, error: 'Room not found' });
    }
    if (room.gameStarted) {
      return callback({ success: false, error: 'Game already in progress' });
    }
    if (room.players.length >= 8) {
      return callback({ success: false, error: 'Room is full (max 8 players)' });
    }

    room.players.push({ id: socket.id, name: playerName, score: 0 });
    socket.join(code);
    socket.roomCode = code;
    socket.playerName = playerName;

    callback({ success: true, code, isHost: false });
    io.to(code).emit('room-update', getRoomData(code));
  });

  socket.on('start-game', () => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room || room.host !== socket.id) return;

    room.gameStarted = true;
    room.currentRound = 0;
    startRound(code);
  });

  socket.on('make-guess', (guess) => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room || !room.roundActive) return;

    if (!room.guesses[socket.id]) {
      room.guesses[socket.id] = { attempts: 0, solved: false, timeSolved: 0 };
    }

    const playerGuess = room.guesses[socket.id];
    if (playerGuess.solved) return;

    playerGuess.attempts++;

    if (guess === room.number) {
      playerGuess.solved = true;
      playerGuess.timeSolved = room.timeLeft;

      const score = calculateScore(playerGuess.attempts, room.timeLeft, ROUND_CONFIGS[room.currentRound].time);
      const player = room.players.find(p => p.id === socket.id);
      if (player) player.score += score;

      io.to(code).emit('player-solved', {
        playerId: socket.id,
        playerName: socket.playerName,
        attempts: playerGuess.attempts,
        score: score
      });

      const allSolved = room.players.every(p =>
        room.guesses[p.id] && room.guesses[p.id].solved
      );

      if (allSolved) {
        endRound(code);
      }
    } else if (guess < room.number) {
      socket.emit('guess-result', { result: 'higher', attempts: playerGuess.attempts });
    } else {
      socket.emit('guess-result', { result: 'lower', attempts: playerGuess.attempts });
    }

    io.to(code).emit('update-attempts', {
      playerId: socket.id,
      attempts: playerGuess.attempts
    });
  });

  socket.on('next-round', () => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room || room.host !== socket.id) return;

    if (room.currentRound < ROUND_CONFIGS.length - 1) {
      room.currentRound++;
      startRound(code);
    } else {
      endGame(code);
    }
  });

  socket.on('play-again', () => {
    const code = socket.roomCode;
    const room = rooms[code];
    if (!room || room.host !== socket.id) return;

    room.gameStarted = false;
    room.currentRound = 0;
    room.roundActive = false;
    room.number = null;
    room.roundHistory = [];
    room.guesses = {};
    room.players.forEach(p => p.score = 0);

    io.to(code).emit('game-reset', getRoomData(code));
  });

  socket.on('rejoin-room', (code, name) => {
    const room = rooms[code];
    if (!room) {
      socket.emit('lobby-error', 'Room not found');
      return;
    }

    const existingPlayer = room.players.find(p => p.name === name);
    if (existingPlayer) {
      existingPlayer.id = socket.id;
    } else {
      room.players.push({ id: socket.id, name: name, score: 0 });
    }

    socket.join(code);
    socket.roomCode = code;
    socket.playerName = name;

    if (room.host === undefined || !room.players.find(p => p.id === room.host)) {
      room.host = socket.id;
    }

    io.to(code).emit('room-update', getRoomData(code));
  });

  socket.on('disconnect', () => {
    const code = socket.roomCode;
    if (!code || !rooms[code]) return;

    const room = rooms[code];
    room.players = room.players.filter(p => p.id !== socket.id);

    if (room.players.length === 0) {
      if (room.timer) clearInterval(room.timer);
      delete rooms[code];
      return;
    }

    if (room.host === socket.id) {
      room.host = room.players[0].id;
    }

    io.to(code).emit('room-update', getRoomData(code));
    io.to(code).emit('player-left', socket.playerName);
  });
});

function getRoomData(code) {
  const room = rooms[code];
  if (!room) return null;

  return {
    code,
    host: room.host,
    players: room.players,
    gameStarted: room.gameStarted,
    currentRound: room.currentRound,
    roundActive: room.roundActive
  };
}

function startRound(code) {
  const room = rooms[code];
  if (!room) return;

  const config = ROUND_CONFIGS[room.currentRound];
  room.number = generateNumber(config.max);
  room.maxNumber = config.max;
  room.timeLeft = config.time;
  room.roundActive = true;
  room.guesses = {};

  room.players.forEach(p => {
    room.guesses[p.id] = { attempts: 0, solved: false, timeSolved: 0 };
  });

  io.to(code).emit('round-start', {
    round: config.round,
    max: config.max,
    time: config.time,
    players: room.players.map(p => ({ id: p.id, name: p.name, score: p.score }))
  });

  if (room.timer) clearInterval(room.timer);

  room.timer = setInterval(() => {
    room.timeLeft--;

    io.to(code).emit('timer-update', room.timeLeft);

    if (room.timeLeft <= 0) {
      endRound(code);
    }
  }, 1000);
}

function endRound(code) {
  const room = rooms[code];
  if (!room || !room.roundActive) return;

  room.roundActive = false;
  if (room.timer) {
    clearInterval(room.timer);
    room.timer = null;
  }

  const roundResults = room.players.map(p => {
    const guess = room.guesses[p.id];
    return {
      id: p.id,
      name: p.name,
      score: p.score,
      attempts: guess ? guess.attempts : 0,
      solved: guess ? guess.solved : false
    };
  }).sort((a, b) => b.score - a.score);

  room.roundHistory.push({
    round: room.currentRound + 1,
    number: room.number,
    results: roundResults
  });

  io.to(code).emit('round-end', {
    round: room.currentRound + 1,
    number: room.number,
    results: roundResults,
    isLastRound: room.currentRound === ROUND_CONFIGS.length - 1
  });
}

function endGame(code) {
  const room = rooms[code];
  if (!room) return;

  const finalResults = room.players
    .map(p => ({ id: p.id, name: p.name, score: p.score }))
    .sort((a, b) => b.score - a.score);

  io.to(code).emit('game-end', {
    results: finalResults,
    roundHistory: room.roundHistory
  });
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
