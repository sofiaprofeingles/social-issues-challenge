const $ = (id) => document.getElementById(id);
const storageKey = 'unit3-vocabulary-showdown-v1';
const alphabet = ['A', 'B', 'C', 'D'];
const numbers = new Intl.NumberFormat('en-GB');
const boardSize = questionBank.length;
let game = loadGame();
let pendingAction = null;
const teamNames = [];

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function button(label, className, onClick) {
  const node = element('button', className, label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function shuffle(items) {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function loadGame() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.deck?.length === boardSize && saved.teams?.length >= 2 && Array.isArray(saved.played)) {
      return saved;
    }
  } catch {
    // The game can still run when browser storage is unavailable.
  }
  return null;
}

function saveGame() {
  try {
    if (game) localStorage.setItem(storageKey, JSON.stringify(game));
    else localStorage.removeItem(storageKey);
  } catch {
    // Keep the current match playable even if storage is unavailable.
  }
}

function updateTeamFields() {
  const count = Number($('team-count').value);
  const formations = {
    8: 'For 30 students: 6 teams of 4 and 2 teams of 3.',
    9: 'For 30 students: 3 teams of 4 and 6 teams of 3.',
    10: 'For 30 students: 10 teams of 3.',
  };
  $('team-hint').textContent = formations[count] ?? 'For 30 students in teams of 3 or 4, choose 8, 9 or 10 teams.';

  const fields = Array.from({ length: count }, (_, i) => {
    const input = element('input');
    const label = `Team ${i + 1}`;
    input.type = 'text';
    input.maxLength = 24;
    input.placeholder = label;
    input.value = teamNames[i] ?? '';
    input.setAttribute('aria-label', label);
    input.addEventListener('input', () => { teamNames[i] = input.value; });
    return input;
  });
  $('team-fields').replaceChildren(...fields);
}

function startGame(event) {
  event.preventDefault();
  const count = Number($('team-count').value);
  const rounds = $('round-count').value;
  game = {
    teams: Array.from({ length: count }, (_, i) => ({
      name: teamNames[i]?.trim() || `Team ${i + 1}`,
      score: 0,
    })),
    deck: shuffle(questionBank.map((_, i) => i)),
    rebound: $('rebound-enabled').checked,
    limit: rounds === 'all' ? boardSize : Number(rounds) * count,
    rounds,
    played: [],
    turn: 0,
    active: null,
    finished: false,
  };
  commit();
}

function nextTeam() {
  return (game.turn + 1) % game.teams.length;
}

function currentQuestion() {
  return questionBank[game.deck[game.active.number - 1]];
}

function openTile(number) {
  if (game.active || game.finished || game.played.includes(number)) return;
  game.active = {
    number,
    order: shuffle([0, 1, 2, 3]),
    stage: 'primary',
    selected: null,
    missed: [],
    outcome: null,
  };
  commit();
}

function answer(option) {
  const active = game.active;
  if (!active || active.stage === 'reveal') return;
  const question = currentQuestion();
  const isRebound = active.stage === 'rebound';

  if (option === 0) {
    const team = isRebound ? nextTeam() : game.turn;
    const points = isRebound ? question.points / 2 : question.points;
    game.teams[team].score += points;
    reveal({ team, points, isRebound });
    return;
  }

  if (option !== null) active.missed.push(option);
  if (game.rebound && !isRebound) {
    active.stage = 'rebound';
    active.selected = null;
    active.firstResult = option === null ? 'passed' : 'missed';
    commit();
    return;
  }

  reveal({ team: null, points: 0, isRebound });
}

function reveal(outcome) {
  game.active.stage = 'reveal';
  game.active.outcome = outcome;
  game.played.push(game.active.number);
  commit();
}

function advance() {
  if (game.active?.stage !== 'reveal') return;
  game.active = null;
  if (game.played.length >= game.limit) game.finished = true;
  else game.turn = nextTeam();
  commit();
}

function commit() {
  saveGame();
  render(true);
}

function render(focus = false) {
  $('setup').hidden = Boolean(game);
  $('game').hidden = !game;
  if (!game) {
    if (focus) $('team-count').focus();
    return;
  }

  const stage = game.active?.stage;
  const rebound = stage === 'rebound';
  const speakingTeam = rebound ? nextTeam() : game.turn;
  const hasQuestion = Boolean(game.active);
  $('board-panel').hidden = game.finished || hasQuestion;
  $('question-panel').hidden = game.finished || !hasQuestion;
  $('results-panel').hidden = !game.finished;
  $('finish-button').hidden = game.finished;
  $('board-kicker').textContent = game.finished
    ? 'Unit 3 · Final scores'
    : hasQuestion ? 'Unit 3 · Vocabulary challenge' : 'Unit 3 · Vocabulary board';

  let title = 'Choose a number';
  let banner = `${game.teams[speakingTeam].name}’s turn`;
  if (hasQuestion) title = `Question ${String(game.active.number).padStart(2, '0')}`;
  if (rebound) banner = `Rebound · ${game.teams[speakingTeam].name}`;
  if (stage === 'reveal') {
    const outcome = game.active.outcome;
    banner = outcome.points
      ? `${game.teams[outcome.team].name} +${numbers.format(outcome.points)} pts`
      : 'No points awarded';
  }
  if (game.finished) {
    title = 'Game over';
    banner = `${game.played.length} ${game.played.length === 1 ? 'question' : 'questions'} played`;
  }

  $('game-title').textContent = title;
  if ($('turn-banner').textContent !== banner) $('turn-banner').textContent = banner;
  $('turn-banner').classList.toggle('rebound-turn', rebound);
  renderScores(game.finished || stage === 'reveal' ? null : speakingTeam);

  if (game.finished) renderResults();
  else if (hasQuestion) renderQuestion();
  else renderBoard();

  if (focus) {
    $('game-title').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function renderBoard() {
  const played = new Set(game.played);
  const total = game.played.length;
  const length = `${total} / ${game.limit} played`;
  $('board-progress').textContent = length;

  const tiles = Array.from({ length: boardSize }, (_, i) => {
    const number = i + 1;
    const used = played.has(number);
    const tile = button(String(number).padStart(2, '0'), 'tile', () => openTile(number));
    tile.setAttribute('aria-label', used ? `Question ${number}, played` : `Open question ${number}`);
    tile.disabled = used;
    return tile;
  });
  $('board').replaceChildren(...tiles);
}

function renderScores(activeTeam) {
  const teamRows = game.teams.map((team, i) => {
    const row = element('li', 'score-row');
    const isActive = i === activeTeam;
    row.classList.toggle('active-team', isActive);
    if (isActive) row.setAttribute('aria-current', 'true');
    const marker = element('span', 'team-marker', String(i + 1).padStart(2, '0'));
    marker.setAttribute('aria-hidden', 'true');
    const name = element('span', 'team-name', team.name);
    name.title = team.name;
    const points = element('strong', 'team-points', numbers.format(team.score));
    row.append(marker, name, points);
    return row;
  });
  $('scores').replaceChildren(...teamRows);
}

function renderQuestion() {
  const active = game.active;
  const question = currentQuestion();
  const revealed = active.stage === 'reveal';
  const rebound = active.stage === 'rebound';
  const kind = element('span', 'question-kind', `${question.topic} / ${question.type}`);
  const award = rebound ? question.points / 2 : question.points;
  const value = element('span', 'question-value', `${award} pts`);
  if (revealed) {
    value.textContent = active.outcome.points ? `+${active.outcome.points} pts` : '0 pts';
  }
  const meta = element('div', 'question-meta');
  meta.append(kind, value);
  const prompt = element('h2', 'question-prompt', question.prompt);

  const choices = element('div', 'choices');
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', 'Answer options');
  const lock = button('Lock answer', 'primary', () => {
    if (active.selected !== null) answer(active.selected);
  });
  lock.disabled = active.selected === null;
  const optionButtons = active.order.map((option, i) => {
    const choice = button('', 'choice', () => {
      active.selected = option;
      lock.disabled = false;
      for (const [j, optionButton] of optionButtons.entries()) {
        optionButton.setAttribute('aria-pressed', String(active.order[j] === option));
      }
      saveGame();
    });
    const letter = element('span', 'choice-letter', alphabet[i]);
    const label = element('span', 'choice-label', question.options[option]);
    choice.append(letter, label);
    choice.disabled = revealed || active.missed.includes(option);
    if (!revealed) choice.setAttribute('aria-pressed', String(active.selected === option));
    if (revealed && option === 0) {
      choice.classList.add('correct-choice');
      choice.append(element('span', 'choice-status', 'Correct'));
    } else if (active.missed.includes(option)) {
      choice.classList.add('missed-choice');
      choice.append(element('span', 'choice-status', revealed ? 'Incorrect' : 'Tried'));
    }
    return choice;
  });
  choices.append(...optionButtons);

  const footer = element('div', 'question-footer');
  const content = [meta, prompt, choices];
  if (rebound) {
    const name = game.teams[game.turn].name;
    const signal = element('p', 'rebound-note', `${name} ${active.firstResult}. The next team has one try for half the points.`);
    content.splice(1, 0, signal);
  }
  if (revealed) {
    const review = element('div', 'answer-review');
    const explanation = element('p', 'explanation', question.explanation);
    const example = element('p', 'example', `“${question.example}”`);
    const related = element('p', 'related');
    related.append(element('strong', '', 'Related vocabulary'), document.createTextNode(` · ${question.related}`));
    review.append(explanation, example, related);
    content.push(review);
    const next = game.played.length >= game.limit ? 'See results' : 'Next turn';
    footer.append(button(next, 'primary', advance));
  } else {
    footer.append(button(rebound ? 'Pass rebound' : 'Pass', 'quiet outlined', () => answer(null)), lock);
  }
  content.push(footer);
  $('question-panel').replaceChildren(...content);
}

function renderResults() {
  const best = Math.max(...game.teams.map((team) => team.score));
  const winners = game.teams.filter((team) => team.score === best);
  const tied = winners.length > 1;
  const played = game.played.length > 0;
  const label = element('p', 'eyebrow', !played ? 'Match ended' : tied ? 'Joint winners' : 'Winner');
  const names = new Intl.ListFormat('en-GB', {style: 'long', type: 'conjunction'}).format(winners.map((team) => team.name));
  const heading = element('h2', 'result-name', played ? names : 'No questions completed');
  const points = element('p', 'result-points', played ? `${numbers.format(best)} points` : '');
  const action = button('Set up a new game', 'primary', resetGame);
  $('results-panel').replaceChildren(label, heading, points, action);
}

function confirmAction(title, message, label, action) {
  pendingAction = action;
  $('confirm-title').textContent = title;
  $('confirm-text').textContent = message;
  $('confirm-action').textContent = label;
  const dialog = $('confirm-dialog');
  dialog.returnValue = 'cancel';
  dialog.showModal();
}

function resetGame() {
  game = null;
  commit();
}

for (let count = 2; count <= 12; count++) {
  const option = element('option', '', String(count));
  option.value = count;
  $('team-count').append(option);
}
$('team-count').value = game?.teams.length ?? 8;
if (game) {
  for (const [i, team] of game.teams.entries()) teamNames[i] = team.name;
  $('round-count').value = game.rounds;
  $('rebound-enabled').checked = game.rebound;
}
updateTeamFields();
$('team-count').addEventListener('change', updateTeamFields);
$('setup-form').addEventListener('submit', startGame);
$('rules-button').addEventListener('click', () => $('rules-dialog').showModal());
$('finish-button').addEventListener('click', () => {
  confirmAction('End this game?', 'Show the final scores using the points earned so far.', 'End game', () => {
    game.finished = true;
    game.active = null;
    commit();
  });
});
$('reset-button').addEventListener('click', () => {
  if (game.finished) resetGame();
  else confirmAction('Start a new game?', 'The current board and scores will be cleared.', 'New game', resetGame);
});
$('confirm-dialog').addEventListener('close', () => {
  const action = pendingAction;
  pendingAction = null;
  if ($('confirm-dialog').returnValue === 'confirm') action?.();
});

const fullscreen = $('fullscreen-button');
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    // Some classroom browsers disable full screen.
  }
});
document.addEventListener('fullscreenchange', () => {
  const label = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  fullscreen.setAttribute('aria-label', label);
  fullscreen.title = label;
});

render();
