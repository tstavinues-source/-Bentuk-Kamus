/* script.js — Versi final super lengkap dengan perbaikan konjugasi golongan III
   - Membaca Kotoba_database.json
   - Konversi ます -> 辞書形 -> て / ない (akurat untuk gol I/II/III)
   - Perbaikan khusus: bentuk て untuk golongan III (する→して, bukan すて)
   - Mode: Belajar (daftar), Flashcard, Quiz Pilihan Ganda, Quiz Mengetik
   - Pencarian realtime
   - Progress bar neon, suara, efek, tombol lanjut, navigation visibility
*/

/* ==========================
   GLOBAL STATE
   ========================== */
let kotobaData = [];
let filteredData = [];
let currentMode = "belajar";        // "belajar", "flashcard", "quiz-pg", "quiz-ketik"
let selectedGolongan = "all";       // "all", "I", "II", "III"
let selectedForms = ["kamus"];      // possible values: "kamus","te","nai"
let numberOfQuestions = 10;
let quizPool = [];
let quizIndex = 0;
let score = 0;

/* UI hooks (will be retrieved after DOM loaded) */
let startBtn, golonganSelect, modeSelect, jumlahSoalInput, formCheckboxes, searchInput, contentArea, flashcardNav;

/* Sounds (optional) */
const soundCorrect = new Audio("sounds/correct.mp3");
const soundWrong = new Audio("sounds/wrong.mp3");

/* ==========================
   DATA LOAD
   ========================== */
fetch("Kotoba_database.json")
  .then(r => r.json())
  .then(d => {
    kotobaData = Array.isArray(d) ? d : [];
    // normalize entries: ensure keys exist
    kotobaData = kotobaData.map(e => ({
      verba_masu: e.verba_masu || e.masuke || "",
      hiragana: e.hiragana || e.kana || "",
      arti: e.arti || e.meaning || e.terjemahan || "",
      golongan: (e.golongan || e.gol || e.group || "").toString() || undefined
    }));
    // If some entries lack golongan, keep undefined (we attempt guesses later if needed)
    console.log("Kotoba DB loaded:", kotobaData.length, "entries");
    // Optional quick sanity check (uncomment to show in console)
    // consoleSanityCheck();
  })
  .catch(err => {
    console.error("Gagal memuat Kotoba_database.json:", err);
    kotobaData = [];
  });

/* ==========================
   DOM INIT
   ========================== */
document.addEventListener("DOMContentLoaded", () => {
  // Hook elements (try several common ids to be tolerant)
  startBtn = document.getElementById("startBtn") || document.getElementById("mulai");
  golonganSelect = document.getElementById("golonganSelect") || document.getElementById("golongan");
  modeSelect = document.getElementById("modeSelect") || document.getElementById("mode");
  jumlahSoalInput = document.getElementById("jumlahSoal") || document.getElementById("jumlah");
  formCheckboxes = document.querySelectorAll(".checkbox-bentuk input, .checkbox-group input, .bentuk");
  searchInput = document.getElementById("searchInput") || document.getElementById("search");
  contentArea = document.getElementById("content-area") || document.getElementById("output");
  flashcardNav = document.getElementById("flashcard-nav") || document.getElementById("nav");

  // Make sure navigation hidden until start
  if (flashcardNav) flashcardNav.style.display = "none";

  // Bind events
  if (startBtn) startBtn.addEventListener("click", onStart);
  if (searchInput) searchInput.addEventListener("input", onSearchInput);
  if (golonganSelect) golonganSelect.addEventListener("change", () => { selectedGolongan = golonganSelect.value; });
  if (modeSelect) modeSelect.addEventListener("change", () => { currentMode = modeSelect.value; });

  // friendly default values
  if (modeSelect) currentMode = modeSelect.value || currentMode;
  if (golonganSelect) selectedGolongan = golonganSelect.value || selectedGolongan;
  if (jumlahSoalInput) numberOfQuestions = parseInt(jumlahSoalInput.value || numberOfQuestions, 10);
});

/* ==========================
   UTILITY: SANITIZE / HELPERS
   ========================== */
function qSelForms() {
  const arr = [];
  (formCheckboxes || []).forEach(cb => {
    if (cb.checked) arr.push(cb.value);
  });
  return arr.length ? arr : ["kamus"];
}
function shuffleArray(arr) {
  return arr.slice().sort(() => Math.random() - 0.5);
}
function randomChoice(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/* ==========================
   KONJUGASI: ます -> 辞書形 -> て / ない
   Principles:
   - Always derive 辞書形 (dictionary) first using golongan info
   - Then create て and ない from dictionary form
   ========================== */

/* mapping i-row -> u-row (for masu stem to dictionary)
   These are kana strings (hiragana).
*/
const mapIToU = { 'い':'う','き':'く','ぎ':'ぐ','し':'す','ち':'つ','に':'ぬ','び':'ぶ','み':'む','り':'る','う':'う' };
const mapUToA = { 'う':'わ','く':'か','ぐ':'が','す':'さ','つ':'た','ぬ':'な','ぶ':'ば','む':'ま','る':'ら' };
const uEndings = ['う','く','ぐ','す','つ','ぬ','ぶ','む','る'];

/* Helper: attempt to normalize golongan string variations (user DB may use "I","1","godan", etc.) */
function normalizeGolongan(g) {
  if (!g) return undefined;
  const s = String(g).toLowerCase();
  if (s === "1" || s === "i" || s.includes("godan") || s.includes("五")) return "I";
  if (s === "2" || s === "ii" || s.includes("ichidan") || s.includes("一")) return "II";
  if (s === "3" || s === "iii" || s.includes("irregular") || s.includes("不")) return "III";
  // if already "I"/"II"/"III"
  if (s === "i" || s === "ii" || s === "iii") return s.toUpperCase();
  if (s === "i" || s === "1") return "I";
  return undefined;
}

/* masuToDict: convert masu-form (e.g. かきます) -> dictionary (かく) using provided golongan when available
   - masu must be hiragana form. We assume DB uses hiragana strings for verbs.
*/
function masuToDict(masu, rawGol) {
  if (!masu) return "";
  if (!masu.endsWith("ます")) {
    // maybe already dictionary or other form - return as-is
    return masu;
  }
  const gol = normalizeGolongan(rawGol);
  const stem = masu.slice(0, -2); // remove "ます", e.g. "かき" from "かきます"

  // Irregular / group III
  if (gol === "III" || masu === "します" || masu === "きます" || stem.endsWith("し")) {
    // handle します family and きます
    if (masu === "します") return "する";
    if (masu === "きます") return "くる";
    if (masu.endsWith("します")) {
      // e.g. けんきゅうします -> けんきゅうする
      return masu.slice(0, -3) + "する";
    }
    // fallback: remove ます and append る
    return stem + "る";
  }

  // Ichidan (group II): stem + る
  if (gol === "II") {
    return stem + "る";
  }

  // Godan (group I): change final i-row kana to u-row
  // e.g. stem 'かき' -> lastI='き', base='か', dict='か'+'く' = 'かく'
  const lastI = stem.charAt(stem.length - 1);
  const base = stem.slice(0, -1);
  const dictLast = mapIToU[lastI] || lastI; // if unknown, keep it (defensive)
  return base + dictLast;
}

/* dictToTe: dictionary -> te-form
   Use dictionary last kana and gol info for Ichidan/Irr/Godan
*/
function dictToTe(dict, rawGol) {
  if (!dict) return "";
  const gol = normalizeGolongan(rawGol);

  // Special-case いく -> いって
  if (dict === "いく") return "いって";

  // Irregular (group III)
  if (gol === "III") {
    if (dict === "する") return "して";
    if (dict === "くる") return "きて";
    if (dict.endsWith("する")) {
      // e.g. 勉強する -> 勉強して
      return dict.slice(0, -2) + "して"; // Perbaikan di sini (dari slice(0,-1) ke slice(0,-2))
    }
    // fallback for other irregular verbs
    return dict + "て";
  }

  // Ichidan (group II): drop る, add て
  if (gol === "II") {
    if (dict.endsWith("る")) return dict.slice(0, -1) + "て";
    // fallback: append て
    return dict + "て";
  }

  // Godan (group I)
  const last = dict.charAt(dict.length - 1);
  const base = dict.slice(0, -1);
  if (['う','つ','る'].includes(last)) return base + "って";
  if (['む','ぶ','ぬ'].includes(last)) return base + "んで";
  if (last === 'く') return base + "いて";
  if (last === 'ぐ') return base + "いで";
  if (last === 'す') return base + "して";
  // fallback
  return dict + "て";
}

/* dictToNai: dictionary -> nai-form
   Use gol info for special cases
*/
function dictToNai(dict, rawGol) {
  if (!dict) return "";
  const gol = normalizeGolongan(rawGol);
  // Irregular
  if (gol === "III") {
    if (dict === "する") return "しない";
    if (dict === "くる") return "こない";
    if (dict.endsWith("する")) {
      // 勉強する -> 勉強しない
      return dict.slice(0, -1) + "ない";
    }
  }
  // Ichidan
  if (gol === "II") {
    if (dict.endsWith("る")) return dict.slice(0, -1) + "ない";
    return dict + "ない";
  }
  // Godan
  const last = dict.charAt(dict.length - 1);
  const base = dict.slice(0, -1);
  const a = mapUToA[last] || last;
  return base + a + "ない";
}

/* Full konjugasi helper: returns object {kamus, te, nai}
   Accepts entry object (with .verba_masu and .golongan)
*/
function konjugasiFromEntry(entry) {
  const masu = entry.verba_masu || "";
  const gol = entry.golongan;
  const kamus = masuToDict(masu, gol);
  const te = dictToTe(kamus, gol);
  const nai = dictToNai(kamus, gol);
  return { kamus, te, nai };
}

/* ==========================
   GENERATE OPTIONS (decoys) — realistic kecohan
   Strategy:
   - Start from correct dictionary form
   - Generate variants by swapping final u-ending with other u-endings (for kamus)
   - Convert those dict-variants to target form (te/nai) when needed
   - Ensure uniqueness, include random extras from DB if needed
   ========================== */
function generateDecoyOptions(entry, formType) {
  // entry: original kotoba entry
  const gol = entry.golongan;
  const dict = masuToDict(entry.verba_masu, gol);
  let correct;
  if (formType === "kamus") correct = dict;
  else if (formType === "te") correct = dictToTe(dict, gol);
  else if (formType === "nai") correct = dictToNai(dict, gol);
  else correct = dict;

  // If dict length < 1, fallback to raw strings from DB
  if (!dict) {
    // fallback: sample random forms from DB
    const extras = shuffleArray(kotobaData).map(k => {
      const f = konjugasiFromEntry(k);
      return f[formType] || f.kamus;
    }).filter(x => x && x !== correct);
    const opts = [correct, ...extras.slice(0, 3)];
    return shuffleArray(opts).slice(0, 4);
  }

  // Build dict variants (change last kana to different u-endings)
  const last = dict.charAt(dict.length - 1);
  const base = dict.slice(0, -1);
  // exclude the same last
  const candidatesDict = uEndings.filter(e => e !== last).map(e => base + e);

  // convert dict candidates into requested formType
  const decoys = candidatesDict.map(cd => {
    if (formType === "kamus") return cd;
    if (formType === "te") return dictToTe(cd, gol);
    if (formType === "nai") return dictToNai(cd, gol);
    return cd;
  }).filter(d => d !== correct && d); // filter out duplicates and empty

  // take up to 3 decoys
  let chosen = shuffleArray(decoys).slice(0,3);

  // if not enough chosen (rare), add random forms from database (same formType)
  if (chosen.length < 3) {
    const extras = shuffleArray(kotobaData).map(k => {
      const f = konjugasiFromEntry(k);
      return f[formType] || f.kamus;
    }).filter(x => x && x !== correct && !chosen.includes(x));
    while (chosen.length < 3 && extras.length) chosen.push(extras.shift());
  }

  // Final options array (correct + chosen), then shuffle and return up to 4
  const options = shuffleArray([correct, ...chosen]).slice(0, 4);
  return options;
}

/* ==========================
   UI: START / SEARCH
   ========================== */
function onStart(e) {
  // read UI selections
  selectedGolongan = (golonganSelect && golonganSelect.value) ? golonganSelect.value : "all";
  currentMode = (modeSelect && modeSelect.value) ? modeSelect.value : currentMode;
  numberOfQuestions = (jumlahSoalInput && parseInt(jumlahSoalInput.value,10)) ? parseInt(jumlahSoalInput.value,10) : numberOfQuestions;
  selectedForms = qSelForms();

  // filter dataset
  filteredData = kotobaData.filter(k => {
    const gnorm = normalizeGolongan(k.golongan) || undefined;
    if (selectedGolongan === "all" || selectedGolongan === "Semua") return true;
    // Accept user strings "I","II","III" or UI "I"/"II"/"III" or "Semua"
    const wanted = (selectedGolongan === "I" || selectedGolongan === "II" || selectedGolongan === "III") ? selectedGolongan : selectedGolongan;
    // if DB has normalized golongan, compare; else allow all
    if (gnorm) return gnorm === wanted;
    // if no golongan in db, include and rely on heuristic later
    return true;
  });

  // Prepare quiz pool if needed
  quizPool = shuffleArray(filteredData);
  if (quizPool.length > numberOfQuestions) quizPool = quizPool.slice(0, numberOfQuestions);

  // Reset indices
  quizIndex = 0;
  score = 0;

  // Show/hide nav only for flashcard
  if (flashcardNav) {
    if (currentMode === "flashcard") flashcardNav.style.display = "flex";
    else flashcardNav.style.display = "none";
  }

  // Render initial view based on mode
  if (currentMode === "belajar" || currentMode === "Belajar") renderListMode();
  else if (currentMode === "flashcard" || currentMode === "Flashcard") renderFlashcardMode();
  else if (currentMode === "quiz-pg" || currentMode === "QuizPG" || currentMode === "QuizPG".toLowerCase()) renderQuizPG();
  else if (currentMode === "quiz-ketik" || currentMode === "QuizKetik" || currentMode === "QuizKetik".toLowerCase()) renderQuizKetik();
  else {
    // some UI uses different names, try common ones
    const cm = currentMode.toString().toLowerCase();
    if (cm.includes("flash")) renderFlashcardMode();
    else if (cm.includes("pg")) renderQuizPG();
    else if (cm.includes("ketik") || cm.includes("type")) renderQuizKetik();
    else renderListMode();
  }
}

function onSearchInput(e) {
  const q = (searchInput && searchInput.value) ? searchInput.value.trim().toLowerCase() : "";
  if (!q) {
    // If no search, just show current mode top (do nothing or re-render minimal)
    return;
  }
  // search across several fields and konjugations
  const results = kotobaData.filter(k => {
    const f = konjugasiFromEntry(k);
    return (k.verba_masu && k.verba_masu.includes(q))
      || (k.hiragana && k.hiragana.includes(q))
      || (k.arti && k.arti.toLowerCase().includes(q))
      || (f.kamus && f.kamus.includes(q))
      || (f.te && f.te.includes(q))
      || (f.nai && f.nai.includes(q));
  });
  renderSearchResults(results);
}

/* ==========================
   RENDER: LIST / FLASHCARD / QUIZ (PG & KETIK)
   ========================== */

/* renderListMode: show filteredData as table */
function renderListMode() {
  const list = filteredData.length ? filteredData : kotobaData;
  const arr = list; // optionally filtered by search, etc.
  const forms = selectedForms;
  let html = `<div class="list-grid">`;
  // Render as cards grid for more modern look
  if (!arr.length) {
    html += `<div class="empty">Tidak ada data sesuai filter.</div>`;
    contentArea.innerHTML = html + "</div>";
    return;
  }
  arr.forEach(entry => {
    const k = entry;
    const c = konjugasiFromEntry(k);
    html += `<div class="kotoba-card">
        <div class="kotoba-word">${k.verba_masu}</div>
        <div class="kotoba-hiragana">${k.hiragana || ""}</div>
        <div class="kotoba-meaning">${k.arti || ""}</div>`;
    forms.forEach(f => {
      html += `<div class="kotoba-form"><b>${f}</b>: ${c[f] || ""}</div>`;
    });
    html += `</div>`;
  });
  html += `</div>`;
  // hide flashcard nav when listing
  if (flashcardNav) flashcardNav.style.display = "none";
  contentArea.innerHTML = html;
}

/* Flashcard Mode */
let flashIdx = 0;
function renderFlashcardMode(resetIndex = true) {
  if (!quizPool || !quizPool.length) {
    contentArea.innerHTML = `<div class="empty">Tidak ada kata (cek filter/pilih 'Semua')</div>`;
    if (flashcardNav) flashcardNav.style.display = "none";
    return;
  }
  if (resetIndex) flashIdx = 0;
  const entry = quizPool[flashIdx];
  const c = konjugasiFromEntry(entry);

  const html = `
    <div class="flashcard-scene">
      <div class="flashcard" id="flashcard-card" tabindex="0">
        <div class="flashcard__face flashcard__face--front">
          <div class="kotoba-word">${entry.verba_masu}</div>
          <div class="kotoba-hiragana">${entry.hiragana || ""}</div>
          <div class="kotoba-meaning">${entry.arti || ""}</div>
        </div>
        <div class="flashcard__face flashcard__face--back">
          ${selectedForms.includes("kamus") ? `<div class="kotoba-form"><b>Kamus:</b> ${c.kamus}</div>` : ""}
          ${selectedForms.includes("te") ? `<div class="kotoba-form"><b>て:</b> ${c.te}</div>` : ""}
          ${selectedForms.includes("nai") ? `<div class="kotoba-form"><b>ない:</b> ${c.nai}</div>` : ""}
        </div>
      </div>
    </div>
  `;
  contentArea.innerHTML = html;
  
  // show nav
  if (flashcardNav) flashcardNav.style.display = "flex";

  // flip action
  const card = document.getElementById("flashcard-card");
  if (card) {
    card.addEventListener("click", () => card.classList.toggle("is-flipped"));
    card.addEventListener("keydown", (ev) => { 
      if (ev.key === " " || ev.key === "Enter") {
        ev.preventDefault();
        card.classList.toggle("is-flipped");
      }
    });
  }
}

/* flashcard nav handlers */
function flashPrev() {
  if (!quizPool || !quizPool.length) return;
  flashIdx = (flashIdx - 1 + quizPool.length) % quizPool.length;
  renderFlashcardMode(false);
}
function flashNext() {
  if (!quizPool || !quizPool.length) return;
  flashIdx = (flashIdx + 1) % quizPool.length;
  renderFlashcardMode(false);
}

/* Render search results */
function renderSearchResults(results) {
  if (!results.length) {
    contentArea.innerHTML = `<div class="empty">Tidak ada hasil pencarian.</div>`;
    return;
  }
  let html = "<div class='search-grid'>";
  results.forEach(k => {
    const c = konjugasiFromEntry(k);
    html += `<div class="kotoba-card">
      <div class="kotoba-word">${k.verba_masu}</div>
      <div class="kotoba-hiragana">${k.hiragana || ""}</div>
      <div class="kotoba-meaning">${k.arti || ""}</div>
      <div class="kotoba-form"><b>Kamus</b>: ${c.kamus}</div>
      <div class="kotoba-form"><b>て</b>: ${c.te}</div>
      <div class="kotoba-form"><b>ない</b>: ${c.nai}</div>
    </div>`;
  });
  html += "</div>";
  contentArea.innerHTML = html;
}

/* ==========================
   QUIZ: Pilihan Ganda
   - show question with highlighted Japanese word and Indonesian meaning
   - options produced by generateDecoyOptions
   - after choose, show correct/wrong colors and show "Lanjutkan" button (not auto-advance)
   ========================== */
function renderQuizPG() {
  if (!quizPool || !quizPool.length) {
    contentArea.innerHTML = `<div class="empty">Tidak ada soal (cek filter/jumlah)</div>`;
    return;
  }
  const entry = quizPool[quizIndex];
  const c = konjugasiFromEntry(entry);
  // choose one selected form randomly (or if only one selected, use it)
  const formType = (selectedForms && selectedForms.length) ? randomChoice(selectedForms) : "kamus";
  const correct = c[formType];
  const options = generateDecoyOptions(entry, formType);

  // Build HTML
  let html = `<div class="quiz-header">(${quizIndex+1}/${quizPool.length}) Bentuk <b>${formType}</b> dari <span class="highlight-word">${entry.verba_masu}</span> <span class="arti-muted">(${entry.arti || ""})</span></div>`;
  html += `<div class="quiz-options">`;
  options.forEach(opt => {
    html += `<button class="quiz-option" data-value="${escapeHtml(opt)}">${opt}</button>`;
  });
  html += `</div>`;
  html += `<div class="quiz-footer"><button id="nextBtn" class="next-btn" style="display:none">Lanjutkan</button></div>`;

  // Add progress bar on top
  contentArea.innerHTML = document.getElementById("progress-wrapper") ? document.getElementById("progress-wrapper").outerHTML + html : html;
  // If progress wrapper was moved, recreate it
  createOrUpdateProgress(quizIndex, quizPool.length);

  // Bind option clicks
  document.querySelectorAll(".quiz-option").forEach(btn => {
    btn.addEventListener("click", () => {
      // disable all
      document.querySelectorAll(".quiz-option").forEach(b => b.disabled = true);
      const val = btn.getAttribute("data-value");
      if (val === correct) {
        btn.classList.add("correct");
        try { soundCorrect.play(); } catch(e) {}
        score++;
      } else {
        btn.classList.add("wrong");
        // highlight correct one
        document.querySelectorAll(".quiz-option").forEach(b => {
          if (b.getAttribute("data-value") === correct) b.classList.add("correct");
        });
        try { soundWrong.play(); } catch(e) {}
      }
      // show next button
      const nextBtn = document.getElementById("nextBtn");
      if (nextBtn) nextBtn.style.display = "inline-block";
    });
  });

  // next button handler
  const nextBtnElem = document.getElementById("nextBtn");
  if (nextBtnElem) {
    nextBtnElem.onclick = () => {
      quizIndex++;
      updateProgress(quizIndex, quizPool.length);
      if (quizIndex >= quizPool.length) {
        renderQuizSummary();
      } else {
        renderQuizPG();
      }
    };
  }
}

/* Render quiz summary */
function renderQuizSummary() {
  // remove progress bar
  removeProgressBar();
  contentArea.innerHTML = `<div class="quiz-summary">
    <h2>Quiz selesai</h2>
    <p>Skor: <strong>${score}/${quizPool.length}</strong></p>
    <button class="futuristic-btn" id="retryBtn">Ulangi</button>
  </div>`;
  const retry = document.getElementById("retryBtn");
  if (retry) retry.onclick = () => {
    quizIndex = 0; score = 0; renderQuizPG();
  };
}

/* ==========================
   QUIZ: Mengetik
   - shows input large, sends, shows feedback and Lanjutkan button
   ========================== */
function renderQuizKetik() {
  if (!quizPool || !quizPool.length) {
    contentArea.innerHTML = `<div class="empty">Tidak ada soal (cek filter/jumlah)</div>`;
    return;
  }
  const entry = quizPool[quizIndex];
  const c = konjugasiFromEntry(entry);
  const formType = (selectedForms && selectedForms.length) ? randomChoice(selectedForms) : "kamus";
  const correct = c[formType];

  let html = `<div class="quiz-header">(${quizIndex+1}/${quizPool.length}) Ketik bentuk <b>${formType}</b> dari <span class="highlight-word">${entry.verba_masu}</span> <span class="arti-muted">(${entry.arti || ""})</span></div>`;
  html += `<input id="ketik-input" class="futuristic-input" placeholder="Ketik jawaban (hiragana) lalu tekan Kirim">`;
  html += `<div class="quiz-actions"><button id="kirimBtn" class="futuristic-btn">Kirim</button> <button id="lanjutKetikBtn" class="next-btn" style="display:none">Lanjutkan</button></div>`;
  html += `<div id="feedback" class="feedback-area"></div>`;

  // progress bar on top
  contentArea.innerHTML = document.getElementById("progress-wrapper") ? document.getElementById("progress-wrapper").outerHTML + html : html;
  createOrUpdateProgress(quizIndex, quizPool.length);

  const input = document.getElementById("ketik-input");
  const kirim = document.getElementById("kirimBtn");
  const lanjutK = document.getElementById("lanjutKetikBtn");
  const feedback = document.getElementById("feedback");

  function checkAnswer() {
    const answer = (input.value || "").trim();
    if (answer === correct) {
      feedback.innerHTML = `<div class="correct-text">✅ Benar!</div>`;
      try { soundCorrect.play(); } catch(e) {}
      score++;
    } else {
      feedback.innerHTML = `<div class="wrong-text">❌ Salah — jawaban benar: <strong>${correct}</strong></div>`;
      try { soundWrong.play(); } catch(e) {}
    }
    kirim.style.display = "none";
    lanjutK.style.display = "inline-block";
    input.disabled = true;
  }

  kirim.onclick = checkAnswer;
  input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") checkAnswer(); });

  lanjutK.onclick = () => {
    quizIndex++;
    updateProgress(quizIndex, quizPool.length);
    if (quizIndex >= quizPool.length) {
      renderQuizSummary();
    } else {
      renderQuizKetik();
    }
  };
}

/* ==========================
   Progress bar helpers
   ========================== */
function createOrUpdateProgress(current, total) {
  // remove existing wrapper if any in content area to avoid duplicates
  removeProgressBar();
  const wrapper = document.createElement("div");
  wrapper.id = "progress-wrapper";
  wrapper.style.width = "100%";
  wrapper.style.height = "10px";
  wrapper.style.background = "#1e293b";
  wrapper.style.borderRadius = "6px";
  wrapper.style.overflow = "hidden";
  wrapper.style.marginBottom = "12px";
  wrapper.style.boxShadow = "0 0 10px rgba(0,245,212,0.2)";
  const bar = document.createElement("div");
  bar.id = "progress-bar";
  bar.style.height = "100%";
  bar.style.width = `${(total === 0) ? 0 : (current/total*100)}%`;
  bar.style.background = "linear-gradient(90deg,#00f5d4,#f15bb5,#00bbf9)";
  bar.style.backgroundSize = "300% 100%";
  bar.style.animation = "neonFlow 3s linear infinite";
  bar.style.transition = "width 0.4s ease-in-out";
  wrapper.appendChild(bar);
  // insert at the top of contentArea
  if (contentArea) contentArea.prepend(wrapper);
}
function updateProgress(i, total) {
  const bar = document.getElementById("progress-bar");
  if (bar) bar.style.width = `${(total===0)?0:(i/total*100)}%`;
}
function removeProgressBar() {
  const pw = document.getElementById("progress-wrapper");
  if (pw && pw.parentNode) pw.parentNode.removeChild(pw);
}

/* ==========================
   SANITY CHECK HELPER (optional)
   ========================== */
function consoleSanityCheck() {
  if (!kotobaData || !kotobaData.length) { console.log("DB kosong"); return; }
  console.group("Konjugasi sanity check - sample 30 entries");
  const sample = kotobaData.slice(0,30);
  sample.forEach(e => {
    const r = konjugasiFromEntry(e);
    console.log(e.verba_masu, "->", r);
  });
  console.groupEnd();
}

/* ==========================
   UTIL: small helpers
   ========================== */
function escapeHtml(s) {
  if (s === null || s === undefined) return "";
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

/* ==========================
   PUBLIC: helpers for older HTML (navigation)
   user may have prev/next buttons with these names
   ========================== */
window.flashPrev = flashPrev;
window.flashNext = flashNext;
window.prev = function() { // general prev: for flashcard or quiz (if we want to support)
  if (currentMode && currentMode.toLowerCase().includes("flash")) flashPrev();
};
window.next = function() {
  if (currentMode && currentMode.toLowerCase().includes("flash")) flashNext();
};

/* Expose onStart for older html with button onclick="mulai()" etc. */
window.onStart = onStart;
window.onSearchInput = onSearchInput;
window.startApp = onStart;

/* ==========================
   CSS Anim Keyframes injection for neon effect (if not present)
   ========================== */
(function injectKeyframes(){
  const style = document.createElement("style");
  style.innerHTML = `@keyframes neonFlow { 0% { background-position: 0% 50%; } 100% { background-position: 300% 50%; } }
  .quiz-option { display:block; margin:8px 0; padding:10px 12px; border-radius:8px; border:2px solid rgba(255,255,255,0.06); background:transparent; color:inherit; cursor:pointer; text-align:left;}
  .quiz-option.correct { box-shadow:0 0 12px rgba(0,245,212,0.3); background:linear-gradient(90deg,#00f5d4,#aaffff); color:#000; }
  .quiz-option.wrong { box-shadow:0 0 12px rgba(241,91,181,0.25); background:linear-gradient(90deg,#f15bb5,#ff9ac7); color:#000;}
  .futuristic-input { width:100%; padding:12px; border-radius:10px; border:2px solid rgba(255,255,255,0.08); background:rgba(255,255,255,0.02); color:inherit; font-size:1rem; }
  .next-btn , .futuristic-btn { padding:10px 18px; border-radius:10px; border:none; cursor:pointer; background:linear-gradient(90deg,#00f5d4,#f15bb5); color:#000; font-weight:700; }
  .highlight-word { color:#f15bb5; font-weight:800; }
  .arti-muted { color:#94a3b8; font-size:0.95rem; margin-left:8px; }

  /* Flashcard styling */
  .flashcard-scene {
    width: min(560px, 95%);
    margin: 2rem auto;
    perspective: 1200px;
  }
  
  .flashcard {
    width: 100%;
    height: 320px;
    position: relative;
    transform-style: preserve-3d;
    transition: transform 0.6s cubic-bezier(0.4, 0, 0.2, 1);
    border-radius: 20px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
    cursor: pointer;
    background: linear-gradient(135deg, #1e293b, #0f172a);
  }
  
  .flashcard.is-flipped {
    transform: rotateY(180deg);
  }
  
  .flashcard__face {
    position: absolute;
    width: 100%;
    height: 100%;
    backface-visibility: hidden;
    border-radius: 20px;
    padding: 2rem;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    text-align: center;
  }
  
  .flashcard__face--front {
    background: linear-gradient(135deg, #1e293b, #0f172a);
    color: white;
  }
  
  .flashcard__face--front .kotoba-word {
    font-size: 2.5rem;
    font-weight: 800;
    color: var(--primary);
    margin-bottom: 1rem;
    text-shadow: 0 2px 10px rgba(0, 245, 212, 0.3);
  }
  
  .flashcard__face--front .kotoba-hiragana {
    font-size: 1.5rem;
    color: var(--accent);
    margin-bottom: 0.5rem;
  }
  
  .flashcard__face--front .kotoba-meaning {
    font-size: 1.2rem;
    color: var(--text-muted);
    margin-top: 1rem;
    padding: 0.5rem 1rem;
    background: rgba(255, 255, 255, 0.1);
    border-radius: 999px;
  }
  
  .flashcard__face--back {
    background: linear-gradient(135deg, #0f172a, #1e293b);
    transform: rotateY(180deg);
    color: white;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1.5rem;
  }
  
  .flashcard__face--back .kotoba-form {
    font-size: 1.4rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  
  .flashcard__face--back .kotoba-form b {
    color: var(--primary);
    font-weight: 700;
    min-width: 80px;
    text-align: right;
  }
  
  /* Animasi tambahan */
  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
  }
  
  .flashcard__face > * {
    animation: fadeIn 0.4s ease-out forwards;
  }
  
  .flashcard__face--back .kotoba-form:nth-child(1) { animation-delay: 0.1s; }
  .flashcard__face--back .kotoba-form:nth-child(2) { animation-delay: 0.2s; }
  .flashcard__face--back .kotoba-form:nth-child(3) { animation-delay: 0.3s; }
  `;
  document.head.appendChild(style);
})();