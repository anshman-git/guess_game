const socket = io();

const roomCode = localStorage.getItem('roomCode');
const playerName = localStorage.getItem('playerName');
const isHost = localStorage.getItem('isHost') === 'true';

if (!roomCode || !playerName) {
  window.location.href = '/';
}

const elements = {
  lobby: document.getElementById('lobby'),
  gameScreen: document.getElementById('gameScreen'),
  roundEndScreen: document.getElementById('roundEndScreen'),
  gameEndScreen: document.getElementById('gameEndScreen'),
  displayCode: document.getElementById('displayCode'),
  copyCode: document.getElementById('copyCode'),
  playerList: document.getElementById('playerList'),
  startBtn: document.getElementById('startBtn'),
  waitingMsg: document.getElementById('waitingMsg'),
  lobbyError: document.getElementById('lobbyError'),
  currentRound: document.getElementById('currentRound'),
  rangeMax: document.getElementById('rangeMax'),
  timer: document.getElementById('timer'),
  guessInput: document.getElementById('guessInput'),
  guessBtn: document.getElementById('guessBtn'),
  guessResult: document.getElementById('guessResult'),
  gamePlayerList: document.getElementById('gamePlayerList'),
  solvedNotification: document.getElementById('solvedNotification'),
  endRoundNum: document.getElementById('endRoundNum'),
  revealNumber: document.getElementById('revealNumber'),
  roundResults: document.getElementById('roundResults'),
  nextRoundBtn: document.getElementById('nextRoundBtn'),
  roundEndWaiting: document.getElementById('roundEndWaiting'),
  winner: document.getElementById('winner'),
  finalResults: document.getElementById('finalResults'),
  roundHistory: document.getElementById('roundHistory'),
  playAgainBtn: document.getElementById('playAgainBtn'),
  gameEndWaiting: document.getElementById('gameEndWaiting')
};

function showScreen(screen) {
  [elements.lobby, elements.gameScreen, elements.roundEndScreen, elements.gameEndScreen]
    .forEach(s => s.classList.add('hidden'));
  screen.classList.remove('hidden');
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

elements.displayCode.textContent = roomCode;
elements.copyCode.addEventListener('click', () => {
  navigator.clipboard.writeText(roomCode).then(() => {
    elements.copyCode.textContent = 'Copied!';
    setTimeout(() => elements.copyCode.textContent = 'Copy', 2000);
  });
});

if (isHost) {
  elements.startBtn.classList.remove('hidden');
} else {
  elements.waitingMsg.classList.remove('hidden');
}

elements.startBtn.addEventListener('click', () => {
  socket.emit('start-game');
});

elements.guessBtn.addEventListener('click', submitGuess);
elements.guessInput.addEventListener('keyup', (e) => {
  if (e.key === 'Enter') submitGuess();
});

function submitGuess() {
  const val = parseInt(elements.guessInput.value);
  if (isNaN(val)) return;
  socket.emit('make-guess', val);
  elements.guessInput.value = '';
  elements.guessInput.focus();
}

elements.nextRoundBtn.addEventListener('click', () => {
  socket.emit('next-round');
});

elements.playAgainBtn.addEventListener('click', () => {
  socket.emit('play-again');
});

socket.emit('join-game', roomCode, playerName);

socket.on('room-update', (data) => {
  if (!data) return;

  elements.playerList.innerHTML = '';
  data.players.forEach(p => {
    const li = document.createElement('li');
    li.textContent = p.name;
    if (p.id === data.host) li.classList.add('host');
    elements.playerList.appendChild(li);
  });

  if (isHost && !data.gameStarted) {
    elements.startBtn.classList.remove('hidden');
    elements.startBtn.disabled = data.players.length < 2;
    if (data.players.length < 2) {
      elements.startBtn.textContent = 'Need 2+ players';
    } else {
      elements.startBtn.textContent = 'Start Game';
    }
  }
});

socket.on('round-start', (data) => {
  showScreen(elements.gameScreen);

  elements.currentRound.textContent = data.round;
  elements.rangeMax.textContent = data.max;
  elements.guessInput.max = data.max;
  elements.guessInput.value = '';
  elements.guessResult.classList.add('hidden');
  elements.timer.className = 'timer';
  elements.timer.textContent = formatTime(data.time);
  elements.guessInput.disabled = false;
  elements.guessBtn.disabled = false;

  renderGamePlayers(data.players);
});

socket.on('timer-update', (timeLeft) => {
  elements.timer.textContent = formatTime(timeLeft);

  elements.timer.classList.remove('warning', 'danger');
  if (timeLeft <= 10) {
    elements.timer.classList.add('danger');
  } else if (timeLeft <= 30) {
    elements.timer.classList.add('warning');
  }
});

socket.on('guess-result', (data) => {
  elements.guessResult.classList.remove('hidden', 'higher', 'lower');
  elements.guessResult.classList.add(data.result);
  elements.guessResult.textContent = data.result === 'higher'
    ? `Higher! (Attempt ${data.attempts})`
    : `Lower! (Attempt ${data.attempts})`;
});

socket.on('update-attempts', (data) => {
  const el = document.getElementById(`attempts-${data.playerId}`);
  if (el) el.textContent = `${data.attempts} attempts`;
});

socket.on('player-solved', (data) => {
  if (data.playerId === socket.id) {
    elements.guessInput.disabled = true;
    elements.guessBtn.disabled = true;
    elements.guessResult.classList.add('hidden');
    elements.solvedNotification.textContent = `You got it in ${data.attempts} attempts! +${data.score} pts`;
    elements.solvedNotification.classList.remove('hidden');
    setTimeout(() => elements.solvedNotification.classList.add('hidden'), 3000);
  } else {
    const temp = document.createElement('div');
    temp.className = 'solved-notification';
    temp.style.background = 'rgba(100, 100, 255, 0.9)';
    temp.textContent = `${data.playerName} solved it in ${data.attempts} attempts!`;
    document.body.appendChild(temp);
    setTimeout(() => temp.remove(), 3000);
  }

  const scoreEl = document.getElementById(`score-${data.playerId}`);
  if (scoreEl) {
    const player = currentPlayers.find(p => p.id === data.playerId);
    if (player) scoreEl.textContent = player.score + data.score;
  }

  const item = document.getElementById(`player-${data.playerId}`);
  if (item) {
    item.classList.add('solved');
    const attemptsEl = item.querySelector('.player-attempts');
    if (attemptsEl) attemptsEl.textContent = `${data.attempts} attempts`;
  }
});

let currentPlayers = [];

function renderGamePlayers(players) {
  currentPlayers = players;
  elements.gamePlayerList.innerHTML = '';
  players.forEach(p => {
    const div = document.createElement('div');
    div.className = 'score-item';
    div.id = `player-${p.id}`;
    div.innerHTML = `
      <span class="player-name">${p.name}${p.id === socket.id ? ' (You)' : ''}</span>
      <span class="player-attempts" id="attempts-${p.id}">0 attempts</span>
      <span class="player-score" id="score-${p.id}">${p.score}</span>
    `;
    elements.gamePlayerList.appendChild(div);
  });
}

socket.on('round-end', (data) => {
  showScreen(elements.roundEndScreen);

  elements.endRoundNum.textContent = data.round;
  elements.revealNumber.textContent = data.number;

  elements.roundResults.innerHTML = '';
  data.results.forEach((r, i) => {
    const rankClass = i === 0 ? 'gold' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
    const div = document.createElement('div');
    div.className = 'result-item';
    div.innerHTML = `
      <span class="rank ${rankClass}">#${i + 1}</span>
      <span class="name">${r.name}${r.id === socket.id ? ' (You)' : ''}</span>
      <span class="details">${r.solved ? r.attempts + ' attempts' : 'No solve'}</span>
      <span class="total-score">${r.score} pts</span>
    `;
    elements.roundResults.appendChild(div);
  });

  if (isHost) {
    elements.nextRoundBtn.classList.remove('hidden');
    elements.roundEndWaiting.classList.add('hidden');
    if (data.isLastRound) {
      elements.nextRoundBtn.textContent = 'See Final Results';
    } else {
      elements.nextRoundBtn.textContent = 'Next Round';
    }
  } else {
    elements.nextRoundBtn.classList.add('hidden');
    elements.roundEndWaiting.classList.remove('hidden');
  }
});

socket.on('game-end', (data) => {
  showScreen(elements.gameEndScreen);

  const winner = data.results[0];
  elements.winner.innerHTML = `
    <h3>Winner</h3>
    <div class="winner-name">${winner.name}</div>
    <div class="winner-score">${winner.score} points</div>
  `;

  elements.finalResults.innerHTML = '';
  data.results.forEach((r, i) => {
    const rankClass = i === 0 ? 'gold' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
    const div = document.createElement('div');
    div.className = 'result-item';
    div.innerHTML = `
      <span class="rank ${rankClass}">#${i + 1}</span>
      <span class="name">${r.name}${r.id === socket.id ? ' (You)' : ''}</span>
      <span class="total-score">${r.score} pts</span>
    `;
    elements.finalResults.appendChild(div);
  });

  elements.roundHistory.innerHTML = '';
  data.roundHistory.forEach(round => {
    const div = document.createElement('div');
    div.className = 'history-round';
    div.innerHTML = `
      <h4>Round ${round.round} <span class="history-number">(Number: ${round.number})</span></h4>
    `;
    round.results.forEach((r, i) => {
      const p = document.createElement('div');
      p.className = 'result-item';
      p.style.padding = '8px 12px';
      p.style.fontSize = '0.9rem';
      p.innerHTML = `
        <span class="rank">#${i + 1}</span>
        <span class="name">${r.name}</span>
        <span class="details">${r.solved ? r.attempts + ' attempts' : 'No solve'}</span>
        <span class="total-score">${r.score} pts</span>
      `;
      div.appendChild(p);
    });
    elements.roundHistory.appendChild(div);
  });

  if (isHost) {
    elements.playAgainBtn.classList.remove('hidden');
    elements.gameEndWaiting.classList.add('hidden');
  } else {
    elements.playAgainBtn.classList.add('hidden');
    elements.gameEndWaiting.classList.remove('hidden');
  }
});

socket.on('game-reset', (data) => {
  showScreen(elements.lobby);

  elements.playerList.innerHTML = '';
  data.players.forEach(p => {
    const li = document.createElement('li');
    li.textContent = p.name;
    if (p.id === data.host) li.classList.add('host');
    elements.playerList.appendChild(li);
  });

  if (isHost) {
    elements.startBtn.classList.remove('hidden');
    elements.startBtn.disabled = data.players.length < 2;
    elements.startBtn.textContent = data.players.length < 2 ? 'Need 2+ players' : 'Start Game';
    elements.waitingMsg.classList.add('hidden');
  }
});

socket.on('player-left', (name) => {
  const temp = document.createElement('div');
  temp.className = 'solved-notification';
  temp.style.background = 'rgba(255, 71, 87, 0.9)';
  temp.textContent = `${name} left the game`;
  document.body.appendChild(temp);
  setTimeout(() => temp.remove(), 3000);
});

socket.on('connect', () => {
  socket.emit('rejoin-room', roomCode, playerName);
});

socket.on('lobby-error', (msg) => {
  elements.lobbyError.textContent = msg;
  elements.lobbyError.classList.remove('hidden');
});
