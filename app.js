// ==========================================
// HULA DOODLE
// Drawing pad, trained neural network and Challenge mode
// ==========================================


// 1. GET HTML ELEMENTS
// ==========================================

const pad = document.getElementById("pad");
const ctx = pad.getContext("2d");

const tiny = document.getElementById("tiny");
const tinyCtx = tiny.getContext("2d");

const headline = document.getElementById("headline");
const bars = document.getElementById("bars");

const undoButton = document.getElementById("undo");
const clearButton = document.getElementById("clear");

const freeDrawButton = document.getElementById("freeDraw");
const challengeButton = document.getElementById("challenge");
const skipWordButton = document.getElementById("skipWord");

const challengePanel = document.getElementById("challengePanel");
const roundLabel = document.getElementById("roundLabel");
const challengeWord = document.getElementById("challengeWord");
const timerText = document.getElementById("timerText");
const timerTrack = document.getElementById("timerTrack");
const timerBar = document.getElementById("timerBar");
const challengeMessage = document.getElementById("challengeMessage");

const resultsPanel = document.getElementById("resultsPanel");
const finalScore = document.getElementById("finalScore");
const finalMessage = document.getElementById("finalMessage");
const roundGallery = document.getElementById("roundGallery");
const playAgainButton = document.getElementById("playAgain");


// ==========================================
// 2. DRAWING VARIABLES
// ==========================================

// Every stroke contains a list of [x, y] points.
let strokes = [];
let currentStroke = null;


// ==========================================
// 3. MODEL VARIABLES
// ==========================================

let model = null;
let labels = [];
let modelReady = false;

let lastGuessTime = 0;
let guessTimer = null;
let isGuessing = false;
let guessPending = false;


// ==========================================
// 4. CHALLENGE VARIABLES
// ==========================================

const TOTAL_ROUNDS = 5;
const ROUND_SECONDS = 20;
const REQUIRED_CONFIDENCE = 0.60;
const REQUIRED_STREAK = 3;
const MIN_LINE_LENGTH = 800;

let gameMode = "free";
let challengeWords = [];
let currentRound = 0;
let roundWins = 0;
let correctStreak = 0;
let roundDeadline = 0;
let roundTimer = null;
let roundActive = false;
let roundRecords = [];


// ==========================================
// 5. LOAD THE NEURAL NETWORK
// ==========================================

async function loadModel() {
  headline.textContent = "Loading neural network...";

  try {
    const loadedModel = await tf.loadLayersModel("model/model.json");

    const response = await fetch("model/labels.json");

    if (!response.ok) {
      throw new Error("Could not load labels.json");
    }

    const loadedLabels = await response.json();

    if (!Array.isArray(loadedLabels) || loadedLabels.length !== 20) {
      throw new Error("Expected exactly 20 labels.");
    }

    if (loadedModel.outputs.length !== 1) {
      throw new Error("Expected one model output.");
    }

    const outputShape = loadedModel.outputs[0].shape;

    if (outputShape[outputShape.length - 1] !== 20) {
      throw new Error("Model must output 20 scores.");
    }

    model = loadedModel;
    labels = loadedLabels;
    modelReady = true;

    if (gameMode === "free") {
      headline.textContent = "Draw anything";
    }

    console.log("Hula Doodle model loaded!");
    console.log("Labels:", labels);

    requestGuess();

  } catch (error) {
    console.error("Model loading failed:", error);
    modelReady = false;

    headline.textContent =
      "Oops! Could not load the neural network. Check your model folder and try again.";

    challengeMessage.textContent =
      "Challenge mode needs the model to load first.";
  }
}


// ==========================================
// 6. DRAWING STYLE
// ==========================================

function setupCanvas() {
  ctx.lineWidth = 14;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#2B1416";
}


// ==========================================
// 7. GET CANVAS POSITION
// ==========================================

function getCanvasPosition(event) {
  const rect = pad.getBoundingClientRect();

  const scaleX = pad.width / rect.width;
  const scaleY = pad.height / rect.height;

  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY
  };
}


// ==========================================
// 8. START DRAWING
// ==========================================

function startDrawing(event) {
  event.preventDefault();

  if (gameMode === "challenge" && !roundActive) {
    return;
  }

  pad.setPointerCapture(event.pointerId);

  const point = getCanvasPosition(event);

  currentStroke = [[point.x, point.y]];
  strokes.push(currentStroke);

  redrawCanvas();
}


// ==========================================
// 9. CONTINUE DRAWING
// ==========================================

function draw(event) {
  if (!currentStroke) {
    return;
  }

  event.preventDefault();

  const point = getCanvasPosition(event);
  currentStroke.push([point.x, point.y]);

  redrawCanvas();
  requestGuess();
}


// ==========================================
// 10. STOP DRAWING
// ==========================================

function stopDrawing(event) {
  if (!currentStroke) {
    return;
  }

  currentStroke = null;

  if (event && pad.hasPointerCapture(event.pointerId)) {
    pad.releasePointerCapture(event.pointerId);
  }

  requestGuess();
}


// ==========================================
// 11. REDRAW ALL STROKES
// ==========================================

function redrawCanvas() {
  ctx.clearRect(0, 0, pad.width, pad.height);

  setupCanvas();

  for (const stroke of strokes) {
    if (stroke.length === 0) {
      continue;
    }

    ctx.beginPath();

    ctx.moveTo(
      stroke[0][0],
      stroke[0][1]
    );

    for (let i = 1; i < stroke.length; i++) {
      ctx.lineTo(
        stroke[i][0],
        stroke[i][1]
      );
    }

    // Make a visible dot for a single-point stroke.
    if (stroke.length === 1) {
      ctx.lineTo(
        stroke[0][0] + 0.1,
        stroke[0][1]
      );
    }

    ctx.stroke();
  }

  updateTinyPreview();
}


// ==========================================
// 12. PREPARE THE 28 x 28 DRAWING
// ==========================================

function makeTinyPicture() {

  // Collect all drawing points.
  const allPoints = strokes.flat();

  // Start with a black background.
  tinyCtx.setTransform(1, 0, 0, 1, 0, 0);

  tinyCtx.fillStyle = "black";

  tinyCtx.fillRect(
    0,
    0,
    tiny.width,
    tiny.height
  );

  // No drawing yet.
  if (allPoints.length === 0) {
    return new Float32Array(28 * 28);
  }


  // Find the drawing boundaries.
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;

  for (const [x, y] of allPoints) {
    left = Math.min(left, x);
    top = Math.min(top, y);

    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }


  // Find drawing width and height.
  const width = right - left;
  const height = bottom - top;

  // Avoid division by zero for a single point.
  const largestSide = Math.max(width, height, 1);


  // Scale the drawing.
  const scale = 255 / largestSide;


  // Center the scaled drawing in a 304 x 304 box.
  const scaledWidth = width * scale;
  const scaledHeight = height * scale;

  const offsetX = (304 - scaledWidth) / 2;
  const offsetY = (304 - scaledHeight) / 2;


  // Convert the 304 x 304 drawing space
  // into the 28 x 28 canvas.
  tinyCtx.setTransform(
    28 / 304,
    0,
    0,
    28 / 304,
    0,
    0
  );


  // Draw white lines on the black background.
  tinyCtx.strokeStyle = "white";
  tinyCtx.lineWidth = 16;
  tinyCtx.lineCap = "round";
  tinyCtx.lineJoin = "round";


  // Draw every stroke.
  for (const stroke of strokes) {

    if (stroke.length === 0) {
      continue;
    }

    tinyCtx.beginPath();

    const firstX =
      (stroke[0][0] - left) * scale + offsetX;

    const firstY =
      (stroke[0][1] - top) * scale + offsetY;

    tinyCtx.moveTo(firstX, firstY);

    for (let i = 1; i < stroke.length; i++) {

      const x =
        (stroke[i][0] - left) * scale + offsetX;

      const y =
        (stroke[i][1] - top) * scale + offsetY;

      tinyCtx.lineTo(x, y);
    }

    // Draw a dot for a single-point stroke.
    if (stroke.length === 1) {
      tinyCtx.lineTo(firstX + 0.01, firstY);
    }

    tinyCtx.stroke();
  }


  // Reset the transform.
  tinyCtx.setTransform(1, 0, 0, 1, 0, 0);


  // Read all 28 x 28 pixels.
  const imageData = tinyCtx.getImageData(
    0,
    0,
    28,
    28
  );

  const pixels = imageData.data;

  const input = new Float32Array(28 * 28);


  // Keep the red channel and normalize it.
  for (let i = 0; i < 28 * 28; i++) {
    input[i] = pixels[i * 4] / 255;
  }

  return input;
}


// ==========================================
// 13. UPDATE THE PREVIEW
// ==========================================

function updateTinyPreview() {
  makeTinyPicture();
}


// ==========================================
// 14. COUNT POINTS AND LINE LENGTH
// ==========================================

function countPoints() {
  return strokes.reduce(
    (total, stroke) => total + stroke.length,
    0
  );
}

// Sum the distance between adjacent points in every stroke.
// A single-point tap has zero line length.
function getTotalLineLength() {
  let totalLength = 0;

  for (const stroke of strokes) {
    for (let i = 1; i < stroke.length; i++) {
      const dx = stroke[i][0] - stroke[i - 1][0];
      const dy = stroke[i][1] - stroke[i - 1][1];

      totalLength += Math.hypot(dx, dy);
    }
  }

  return totalLength;
}


// ==========================================
// 15. MAKE A PREDICTION
// ==========================================

async function guess() {
  if (!modelReady || isGuessing || countPoints() < 5) {
    return;
  }

  isGuessing = true;
  const guessingRound = currentRound;
  const wasChallengeRound = gameMode === "challenge" && roundActive;

  try {
    const picture = makeTinyPicture();

    const scores = tf.tidy(() => {
      const input = tf.tensor4d(
        picture,
        [1, 28, 28, 1]
      );

      const prediction = model.predict(input);

      return Array.from(prediction.dataSync());
    });

    const results = scores.map((score, index) => ({
      name: labels[index],
      score: score
    }));

    results.sort((a, b) => b.score - a.score);

    const best = results[0];

    headline.textContent =
      "I think it's a " + best.name + "!";

    bars.innerHTML = "";

    for (let i = 0; i < Math.min(3, results.length); i++) {
      const result = results[i];
      const percentage = (result.score * 100).toFixed(1);
      const item = document.createElement("li");

      item.textContent = result.name + " - " + percentage + "%";
      bars.appendChild(item);
    }

    // Only predictions made for the currently active round
    // can contribute to a Challenge-mode streak.
    if (
      wasChallengeRound &&
      gameMode === "challenge" &&
      roundActive &&
      guessingRound === currentRound
    ) {
      checkChallengePrediction(best);
    }

  } catch (error) {
    console.error("Prediction failed:", error);
    headline.textContent = "Something went wrong while guessing.";

  } finally {
    isGuessing = false;

    // If drawing changed while a prediction was running,
    // schedule one fresh prediction for the latest drawing.
    if (guessPending) {
      guessPending = false;
      requestGuess();
    }
  }
}


// ==========================================
// 16. LIMIT PREDICTIONS TO ONCE EVERY 90ms
// ==========================================

function requestGuess() {
  if (!modelReady || countPoints() < 5) {
    return;
  }

  if (isGuessing) {
    guessPending = true;
    return;
  }

  if (guessTimer !== null) {
    return;
  }

  const elapsed = Date.now() - lastGuessTime;
  const delay = Math.max(0, 90 - elapsed);

  guessTimer = setTimeout(async () => {
    guessTimer = null;
    lastGuessTime = Date.now();
    await guess();
  }, delay);
}


// ==========================================
// 17. UNDO
// ==========================================

function undoDrawing() {
  if (strokes.length === 0) {
    return;
  }

  strokes.pop();
  currentStroke = null;

  redrawCanvas();
  correctStreak = 0;
  updateGuessAfterEditing();
}


// ==========================================
// 18. CLEAR
// ==========================================

function clearDrawing() {
  strokes = [];
  currentStroke = null;
  correctStreak = 0;

  if (guessTimer !== null) {
    clearTimeout(guessTimer);
    guessTimer = null;
  }

  guessPending = false;

  redrawCanvas();
  bars.innerHTML = "";

  if (gameMode === "challenge" && roundActive) {
    headline.textContent = "Keep drawing!";
    challengeMessage.textContent =
      "Your three-guess streak has reset. Draw at least 800 units of line.";
  } else {
    headline.textContent = "Draw anything";
  }
}


// ==========================================
// 19. UPDATE AFTER EDITING
// ==========================================

function updateGuessAfterEditing() {
  if (countPoints() < 5) {
    bars.innerHTML = "";

    if (gameMode === "free") {
      headline.textContent = "Draw anything";
    } else if (roundActive) {
      headline.textContent = "Keep drawing!";
    }

    if (guessTimer !== null) {
      clearTimeout(guessTimer);
      guessTimer = null;
    }

    return;
  }

  requestGuess();
}


// ==========================================
// 20. CHALLENGE HELPERS
// ==========================================

function normalizeWord(word) {
  return String(word).trim().toLowerCase();
}

function shuffleWords(source) {
  const shuffled = source.slice();

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  return shuffled;
}

function stopRoundTimer() {
  if (roundTimer !== null) {
    clearInterval(roundTimer);
    roundTimer = null;
  }
}

function cancelPendingGuess() {
  if (guessTimer !== null) {
    clearTimeout(guessTimer);
    guessTimer = null;
  }

  guessPending = false;
}

function setModeButtons(mode) {
  const freeIsActive = mode === "free";

  freeDrawButton.classList.toggle("active", freeIsActive);
  challengeButton.classList.toggle("active", !freeIsActive);

  freeDrawButton.setAttribute("aria-pressed", String(freeIsActive));
  challengeButton.setAttribute("aria-pressed", String(!freeIsActive));
}

function clearRoundDrawing() {
  strokes = [];
  currentStroke = null;
  correctStreak = 0;

  cancelPendingGuess();

  redrawCanvas();
  bars.innerHTML = "";
  headline.textContent = "Draw anything";
}

function captureRoundPicture() {
  // makeTinyPicture() updates the tiny canvas from the current strokes.
  makeTinyPicture();
  return tiny.toDataURL("image/png");
}


// ==========================================
// 21. START CHALLENGE MODE
// ==========================================

function startChallenge() {
  if (!modelReady) {
    headline.textContent = "Please wait for the neural network to load.";
    return;
  }

  if (labels.length < TOTAL_ROUNDS) {
    headline.textContent = "Not enough categories to start a challenge.";
    return;
  }

  stopRoundTimer();
  cancelPendingGuess();

  gameMode = "challenge";
  currentRound = 0;
  roundWins = 0;
  correctStreak = 0;
  roundRecords = [];

  challengeWords = shuffleWords(labels).slice(0, TOTAL_ROUNDS);

  setModeButtons("challenge");

  challengePanel.hidden = false;
  resultsPanel.hidden = true;
  skipWordButton.hidden = false;

  startNextRound();
}


// ==========================================
// 22. START THE NEXT ROUND
// ==========================================

function startNextRound() {
  stopRoundTimer();
  cancelPendingGuess();

  if (currentRound >= TOTAL_ROUNDS) {
    finishChallenge();
    return;
  }

  currentRound++;
  roundActive = true;
  correctStreak = 0;

  clearRoundDrawing();

  const target = challengeWords[currentRound - 1];

  roundLabel.textContent =
    "ROUND " + currentRound + " OF " + TOTAL_ROUNDS;

  challengeWord.textContent = target;
  timerText.textContent = ROUND_SECONDS + " seconds";
  timerBar.style.width = "100%";
  timerTrack.setAttribute("aria-valuenow", String(ROUND_SECONDS));

  challengeMessage.textContent =
    "Get the first guess right at 60% or higher, three times in a row. Draw at least 800 units!";

  const roundStartedAt = Date.now();
  roundDeadline = roundStartedAt + ROUND_SECONDS * 1000;

  roundTimer = setInterval(updateRoundTimer, 50);
}

function updateRoundTimer() {
  if (!roundActive) {
    return;
  }

  const remainingMs = Math.max(0, roundDeadline - Date.now());
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const progress = Math.max(0, remainingMs / (ROUND_SECONDS * 1000));

  timerText.textContent = remainingSeconds + " second" +
    (remainingSeconds === 1 ? "" : "s");

  timerBar.style.width = (progress * 100) + "%";
  timerTrack.setAttribute("aria-valuenow", String(remainingSeconds));

  if (remainingMs <= 0) {
    finishRound(false, "Time's up!");
  }
}


// ==========================================
// 23. CHECK A CHALLENGE PREDICTION
// ==========================================

function checkChallengePrediction(best) {
  if (!roundActive || gameMode !== "challenge") {
    return;
  }

  const target = challengeWords[currentRound - 1];
  const hasEnoughDrawing = getTotalLineLength() >= MIN_LINE_LENGTH;

  const isCorrect =
    normalizeWord(best.name) === normalizeWord(target);

  const hasConfidence =
    best.score >= REQUIRED_CONFIDENCE;

  if (!hasEnoughDrawing) {
    correctStreak = 0;
    challengeMessage.textContent =
      "Keep drawing! Your lines must total at least 800 units.";
    return;
  }

  if (isCorrect && hasConfidence) {
    correctStreak++;

    challengeMessage.textContent =
      "Correct! " + correctStreak + " of " +
      REQUIRED_STREAK + " qualifying guesses in a row.";

    if (correctStreak >= REQUIRED_STREAK) {
      finishRound(true, "You got it!");
    }
  } else {
    correctStreak = 0;

    if (!isCorrect) {
      challengeMessage.textContent =
        "Not quite — keep drawing and try again. Your streak reset.";
    } else {
      challengeMessage.textContent =
        "Right category, but confidence must be at least 60%.";
    }
  }
}


// ==========================================
// 24. FINISH A ROUND
// ==========================================

function finishRound(won, message) {
  if (!roundActive) {
    return;
  }

  roundActive = false;
  stopRoundTimer();
  cancelPendingGuess();

  const target = challengeWords[currentRound - 1];
  const picture = captureRoundPicture();

  if (won) {
    roundWins++;
  }

  roundRecords.push({
    round: currentRound,
    word: target,
    won: won,
    picture: picture
  });

  challengeMessage.textContent = message;

  // Move to the next round after a short pause.
  window.setTimeout(() => {
    if (gameMode === "challenge" && !roundActive) {
      startNextRound();
    }
  }, 900);
}


// ==========================================
// 25. SKIP THE CURRENT WORD
// ==========================================

function skipCurrentWord() {
  if (gameMode !== "challenge" || !roundActive) {
    return;
  }

  finishRound(false, "Word skipped.");
}


// ==========================================
// 26. SHOW THE FINAL SCORE AND DRAWINGS
// ==========================================

function finishChallenge() {
  roundActive = false;
  stopRoundTimer();
  cancelPendingGuess();

  challengePanel.hidden = true;
  skipWordButton.hidden = true;
  resultsPanel.hidden = false;

  finalScore.textContent = roundWins + " / " + TOTAL_ROUNDS;

  if (roundWins === TOTAL_ROUNDS) {
    finalMessage.textContent = "Amazing! You won every round!";
  } else if (roundWins >= 3) {
    finalMessage.textContent = "Great doodling! You won " + roundWins + " rounds.";
  } else {
    finalMessage.textContent =
      "Nice effort! Keep practicing and try another five-round challenge.";
  }

  roundGallery.innerHTML = "";

  for (const record of roundRecords) {
    const card = document.createElement("article");
    card.className = "round-card" + (record.won ? " won" : "");

    const image = document.createElement("img");
    image.src = record.picture;
    image.alt = "Your drawing for " + record.word;

    const title = document.createElement("strong");
    title.textContent = "Round " + record.round + ": " + record.word;

    const status = document.createElement("span");
    status.textContent = record.won ? "✓ Won" : "Not won";

    card.appendChild(image);
    card.appendChild(title);
    card.appendChild(status);

    roundGallery.appendChild(card);
  }

  headline.textContent = "Challenge complete!";
}


// ==========================================
// 27. RETURN TO FREE DRAW
// ==========================================

function startFreeDraw() {
  stopRoundTimer();
  cancelPendingGuess();

  gameMode = "free";
  roundActive = false;
  correctStreak = 0;

  setModeButtons("free");

  challengePanel.hidden = true;
  resultsPanel.hidden = true;
  skipWordButton.hidden = true;

  clearRoundDrawing();

  headline.textContent = "Draw anything";
  challengeMessage.textContent = "";

  if (modelReady) {
    requestGuess();
  }
}


// ==========================================
// 28. PLAY AGAIN
// ==========================================

function playAgain() {
  startChallenge();
}


// ==========================================
// 29. POINTER EVENTS
// ==========================================

pad.addEventListener("pointerdown", startDrawing);
pad.addEventListener("pointermove", draw);
pad.addEventListener("pointerup", stopDrawing);
pad.addEventListener("pointercancel", stopDrawing);
pad.addEventListener("lostpointercapture", () => {
  currentStroke = null;
});


// ==========================================
// 30. BUTTON EVENTS
// ==========================================

undoButton.addEventListener("click", undoDrawing);
clearButton.addEventListener("click", clearDrawing);

freeDrawButton.addEventListener("click", startFreeDraw);
challengeButton.addEventListener("click", startChallenge);
skipWordButton.addEventListener("click", skipCurrentWord);
playAgainButton.addEventListener("click", playAgain);


// ==========================================
// 31. START THE APPLICATION
// ==========================================

setupCanvas();
redrawCanvas();
loadModel();
