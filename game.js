const SHEETS_API_URL =
  "https://script.google.com/macros/s/AKfycbx7crbKdilmnopyBYnJGyfi1DvKvJNgM8UxLU88okMJ-fXJnD1QO0vy-LAX_FOw7e6w/exec";

/* === STAV TRENAŽÉRU === */
const state = {
  accessCode: "",
  studentName: "Detektiv",
  startTime: null,
  currentRoom: 0,
  stars: 0,
  starsByStation: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  mistakes: 0,
  mistakesByStation: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  mistakeDetails: [],
  resultsSent: false,
};

/* === SPRÁVA 10 PEVNÝCH SAD === */
const TOTAL_SETS = 10;
const currentSet = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
let completedSets = JSON.parse(
  localStorage.getItem("trenazer_rodice_completed_sets") ||
    '{"1":[],"2":[],"3":[],"4":[],"5":[]}',
);

function markSetCompleted(roomNum, setIndex) {
  if (setIndex === 10) return; // Náhodný režim je nekonečný
  if (!completedSets[roomNum].includes(setIndex)) {
    completedSets[roomNum].push(setIndex);
    localStorage.setItem(
      "trenazer_rodice_completed_sets",
      JSON.stringify(completedSets),
    );
  }
  renderSetSelector(roomNum);
}

function renderSetSelector(roomNum) {
  const container = document.getElementById(`r${roomNum}-set-selector`);
  if (!container) return;

  let html = Array.from({ length: TOTAL_SETS }, (_, i) => {
    const isActive = currentSet[roomNum] === i;
    const isDone = completedSets[roomNum].includes(i);
    return `<button class="set-btn ${isActive ? "active" : ""} ${isDone ? "completed" : ""}" onclick="selectRoomSet(${roomNum}, ${i})">Sada ${i + 1}</button>`;
  }).join("");

  // 11. sada: Nekonečný náhodný výběr
  const isRandomActive = currentSet[roomNum] === 10;
  html += `<button class="set-btn ${isRandomActive ? "active" : ""}" onclick="selectRoomSet(${roomNum}, 10)" style="border-color: #38bdf8;">🎲 Náhodný výběr</button>`;

  container.innerHTML = html;
}

function selectRoomSet(roomNum, setIndex) {
  currentSet[roomNum] = setIndex;
  renderSetSelector(roomNum);
  if (roomNum === 1) startR1Round(setIndex);
  if (roomNum === 2) initR2Chests(setIndex);
  if (roomNum === 3) renderR3(setIndex);
  if (roomNum === 4) initR4(setIndex);
  if (roomNum === 5) loadR5(setIndex);
}

function addStar(stationNum) {
  state.stars++;
  if (stationNum) {
    state.starsByStation[stationNum] =
      (state.starsByStation[stationNum] || 0) + 1;
    const badge = document.getElementById("badge-" + stationNum);
    if (badge) badge.innerText = "⭐ " + state.starsByStation[stationNum];
  }
  const counter = document.getElementById("star-counter");
  if (counter) counter.innerText = state.stars;
}

function recordMistake(detail) {
  state.mistakes++;
  if (state.currentRoom) {
    state.mistakesByStation[state.currentRoom] =
      (state.mistakesByStation[state.currentRoom] || 0) + 1;
  }
  if (detail) {
    state.mistakeDetails.push(`[${state.currentRoom || "Trénink"}] ${detail}`);
  }
}

/* === OPRAVA OBRÁZKŮ === */
function fixImage(imgElement, baseName, fallbackEmoji) {
  if (!imgElement.dataset.step) {
    imgElement.dataset.step = "1";
    imgElement.src = baseName + ".jpg";
  } else if (imgElement.dataset.step === "1") {
    imgElement.dataset.step = "2";
    imgElement.src = baseName + ".jpeg";
  } else if (imgElement.dataset.step === "2") {
    imgElement.dataset.step = "3";
    imgElement.src = baseName + ".png";
  } else {
    imgElement.onerror = null;
    const span = document.createElement("span");
    span.innerText = fallbackEmoji || "✨";
    span.style.fontSize = imgElement.classList.contains("pin-img")
      ? "3.2rem"
      : "1.4rem";
    imgElement.replaceWith(span);
  }
}

/* === ZVUKY (v základu vypnuto) === */
let soundEnabled = false;
function toggleSound() {
  soundEnabled = !soundEnabled;
  const btn = document.getElementById("sound-btn");
  if (btn) btn.innerText = soundEnabled ? "🔊 Zvuk" : "🔇 Ztlumeno";
}

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSound(type) {
  if (!soundEnabled) return;
  try {
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    if (type === "success") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, audioCtx.currentTime);
      osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.25);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(150, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.2);
    }
  } catch (e) {}
}

/* === POMOCNÁ FUNKCE PRO ID ZAŘÍZENÍ === */
function getDeviceId() {
  let id = localStorage.getItem("trenazer_rodice_device_id");
  if (!id) {
    id = "DEV-" + Math.random().toString(36).substring(2, 11).toUpperCase();
    localStorage.setItem("trenazer_rodice_device_id", id);
  }
  return id;
}

/* === OVĚŘENÍ KÓDU PŘES GOOGLE TABULKU S PODPOROU OFFLINE === */
async function verifyAndStartGame() {
  const codeInput = document.getElementById("class-code");
  const nameInput = document.getElementById("player-name");
  const errBox = document.getElementById("login-error");
  const code = codeInput.value.trim().toUpperCase();

  const soundBtn = document.getElementById("sound-btn");
  if (soundBtn) soundBtn.innerText = soundEnabled ? "🔊 Zvuk" : "🔇 Ztlumeno";

  const savedCode = localStorage.getItem("trenazer_rodice_activated_code");
  if (savedCode && (code === "" || code === savedCode)) {
    state.accessCode = savedCode;
    state.studentName =
      nameInput.value.trim() ||
      localStorage.getItem("trenazer_rodice_player_name") ||
      "Detektiv";
    localStorage.setItem("trenazer_rodice_player_name", state.studentName);
    state.startTime = Date.now();

    document.getElementById("player-badge").textContent =
      `${state.studentName} (Offline ✓)`;
    document.getElementById("top-bar").classList.remove("hidden");
    document.getElementById("owl-widget").classList.remove("hidden");
    showScreen("screen-map");
    return;
  }

  if (!code) {
    errBox.textContent = "Zadej prosím přístupový kód.";
    errBox.classList.remove("hidden");
    return;
  }

  errBox.classList.add("hidden");
  const btn = document.getElementById("btn-start");
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "⏳ Ověřuji kód...";

  try {
    const deviceId = getDeviceId();
    const res = await fetch(
      `${SHEETS_API_URL}?action=check&code=${encodeURIComponent(code)}&device=${encodeURIComponent(deviceId)}`,
    );
    const data = await res.json();

    if (data.valid) {
      localStorage.setItem("trenazer_rodice_activated_code", code);
      state.accessCode = code;
      if (!nameInput.value.trim() && data.name) {
        nameInput.value = data.name;
      }
      state.studentName = nameInput.value.trim() || "Detektiv";
      localStorage.setItem("trenazer_rodice_player_name", state.studentName);
      state.startTime = Date.now();

      document.getElementById("player-badge").textContent =
        `${state.studentName} (${state.accessCode})`;
      document.getElementById("top-bar").classList.remove("hidden");
      document.getElementById("owl-widget").classList.remove("hidden");
      showScreen("screen-map");
    } else {
      errBox.textContent =
        data.message || "Neplatný kód nebo byl dosažen limit 3 zařízení.";
      errBox.classList.remove("hidden");
    }
  } catch (e) {
    errBox.textContent =
      "Pro první aktivaci kódu je potřeba připojení k internetu.";
    errBox.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

async function sendResultsToSheets() {
  return;
}

/* === NAVIGACE === */
function showScreen(screenId) {
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document.getElementById(screenId).classList.add("active");
  document.getElementById("owl-bubble").style.display = "none";

  if (screenId === "screen-map") {
    state.currentRoom = 0;
    document.getElementById("owl-text").innerText =
      "Vyber si libovolnou minihru! V každé tě čeká 10 pevných sad, které si můžeš postupně splnit.";
  }
}

function openRoom(num) {
  state.currentRoom = num;
  showScreen("screen-room" + num);
  renderSetSelector(num);
  if (num === 1) startR1Round(currentSet[1]);
  if (num === 2) initR2Chests(currentSet[2]);
  if (num === 3) renderR3(currentSet[3]);
  if (num === 4) initR4(currentSet[4]);
  if (num === 5) loadR5(currentSet[5]);
}

function finishSession() {
  state.currentRoom = 0;
  sendResultsToSheets();
  playSound("success");
  launchConfetti();
  showScreen("screen-chest");

  document.getElementById("diploma-player-name").textContent =
    state.studentName;
  document.getElementById("diploma-stats").textContent =
    `Nasbíráno celkem ⭐ ${state.stars} hvězdiček • Opravených chyb: ${state.mistakes}`;

  document.getElementById("diploma-breakdown").innerHTML = `
    <strong>Přehled splněných úkolů podle komnat:</strong><br/>
    🪞 Komnata zrcadel: <strong>${state.starsByStation[1]}</strong> (splněno ${completedSets[1].length}/10 sad) •
    🧰 Truhličky slov: <strong>${state.starsByStation[2]}</strong> (splněno ${completedSets[2].length}/10 sad)<br/>
    📚 Bludiště: <strong>${state.starsByStation[3]}</strong> (splněno ${completedSets[3].length}/10 sad) •
    🔍 Detektivní lupa: <strong>${state.starsByStation[4]}</strong> (splněno ${completedSets[4].length}/10 sad)<br/>
    ⚖️ Kouzelná váha: <strong>${state.starsByStation[5]}</strong> (splněno ${completedSets[5].length}/10 sad)
  `;
  document.getElementById("owl-text").innerText =
    "Skvělá práce! Výsledky jsou uložené a diplom si můžeš rovnou vytisknout.";
}

function toggleOwl() {
  const b = document.getElementById("owl-bubble");
  b.style.display = b.style.display === "block" ? "none" : "block";
}

function launchConfetti() {
  const colors = ["#fbbf24", "#38bdf8", "#34d399", "#f87171", "#a78bfa"];
  for (let i = 0; i < 65; i++) {
    const c = document.createElement("div");
    c.className = "confetti";
    c.style.left = Math.random() * 100 + "vw";
    c.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
    c.style.borderRadius = Math.random() > 0.5 ? "50%" : "2px";
    c.style.animationDuration = Math.random() * 2 + 2 + "s";
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 4000);
  }
}

/* ================= 1. KOMNATA ZRCADEL (10 PEVNÝCH SAD PO 10 VĚTÁCH) ================= */
const r1MasterPool = [
  {
    s: "V neděli chceme všichni _______ doma a hrát stolní hry.",
    l: ["BÝT", "(existovat)"],
    r: ["BÍT", "(tlouct)"],
    c: "left",
    h: "Chceme se doma nacházet – vyjmenované slovo BÝT.",
  },
  {
    s: "Musím si _______ vybitý mobil, abych mohl zavolat domů.",
    l: ["DOBÝT", "(získat hrad)"],
    r: ["DOBÍT", "(doplnit energii)"],
    c: "right",
    h: "Doplňujeme energii do baterky – měkké I (dobít).",
  },
  {
    s: "Kuba se snažil _______ úkol co nejrychleji a udělal chyby.",
    l: ["ODBÍT", "(zazvonit – hodiny)"],
    r: ["ODBÝT", "(udělat nedbale)"],
    c: "right",
    h: "Odfláknout práci je příbuzné ke slovu BÝT (odbýt).",
  },
  {
    s: "Na opuštěné zahradě rostlo jen vysoké _______ a bodláčí.",
    l: ["BÝLÍ", "(plevel, rostliny)"],
    r: ["BÍLÝ", "(barva jako sníh)"],
    c: "left",
    h: "Býlí je plevel (od bylina) – tvrdé Y.",
  },
  {
    s: "Starý hradní orloj v poledne hlasitě _______ dvanáctkrát.",
    l: ["BYL", "(existoval)"],
    r: ["BIL", "(tloukl, odbíjel)"],
    c: "right",
    h: "Hodiny tloukly/odbíjely – měkké I (bil).",
  },
  {
    s: "Kde jsi _______ celé dopoledne, když jsme tě hledali?",
    l: ["BYL", "(nacházel se)"],
    r: ["BIL", "(tloukl)"],
    c: "left",
    h: "Tvar vyjmenovaného slova BÝT – tvrdé Y.",
  },
  {
    s: "Zámecký pán dokázal poctivou prací _______ velké bohatství.",
    l: ["NABÍT", "(doplnit zbraň)"],
    r: ["NABÝT", "(získat majetek)"],
    c: "right",
    h: "Získat majetek souvisí s BÝT – tvrdé Y (nabýt).",
  },
  {
    s: "Slepice v kurníku si na noc sedly na dřevěné _______.",
    l: ["BYDLO", "(příbytek, domov)"],
    r: ["BIDLO", "(tyč pro drůbež)"],
    c: "right",
    h: "Tyč v kurníku se píše s měkkým I (bidlo).",
  },
  {
    s: "Tesař musel hřebíky pevně _______ uvolněné prkno na mostě.",
    l: ["PŘIBÍT", "(upevnit hřebíkem)"],
    r: ["PŘIBÝT", "(zvětšit množství)"],
    c: "left",
    h: "Upevnit tlučením kladiva – měkké I (přibít).",
  },
  {
    s: "Po jarních deštích může v potoce _______ hodně vody.",
    l: ["PŘIBÍT", "(připevnit)"],
    r: ["PŘIBÝT", "(zvětšit se)"],
    c: "right",
    h: "Zvětšit množství (bude jí víc) – tvrdé Y (přibýt).",
  },
  {
    s: "Zimní krajinu přikryl čerstvý _______ sníh.",
    l: ["BÝLÝ", "(plevel)"],
    r: ["BÍLÝ", "(barva sněhu)"],
    c: "right",
    h: "Barva sněhu = bílý (měkké Í).",
  },
  {
    s: "Rytíři se podařilo _______ nedobytnou kamennou pevnost.",
    l: ["DOBÝT", "(obsadit, získat)"],
    r: ["DOBÍT", "(doplnit baterii)"],
    c: "left",
    h: "Získat pevnost = dobýt (tvrdé Ý).",
  },
  {
    s: "Na dno ptačí klece jsme upevnili nové dřevěné _______.",
    l: ["BYDLO", "(domov)"],
    r: ["BIDLO", "(bidýlko pro ptáky)"],
    c: "right",
    h: "Bidlo pro ptáčky má měkké I.",
  },
  {
    s: "Včera _______ v lese velký klid a zpívali ptáci.",
    l: ["BYL", "(nacházel se)"],
    r: ["BIL", "(tloukl)"],
    c: "left",
    h: "Od slovesa BÝT – tvrdé Y.",
  },
  {
    s: "Myslivec musel před lovem opatrně _______ svou pušku.",
    l: ["NABÍT", "(vložit náboj)"],
    r: ["NABÝT", "(získat)"],
    c: "left",
    h: "Vložit náboj do zbraně = nabít (měkké Í).",
  },
  {
    s: "Čtením knížek můžeš _______ spoustu nových vědomostí.",
    l: ["NABÍT", "(doplnit energii)"],
    r: ["NABÝT", "(získat znalosti)"],
    c: "right",
    h: "Získat vědomosti = nabýt (tvrdé Ý).",
  },
  {
    s: "Na věži kostela právě začal zvon _______ poledne.",
    l: ["BÝT", "(existovat)"],
    r: ["BÍT", "(tlouct, zvonit)"],
    c: "right",
    h: "Zvon tluče (odbíjí) – měkké Í (bít).",
  },
  {
    s: "V našem akváriu brzy _______ nové barevné rybičky.",
    l: ["PŘIBIJÍ", "(připevní hřebíkem)"],
    r: ["PŘIBYJÍ", "(objeví se nové)"],
    c: "right",
    h: "Bude jich víc (od BÝT) – tvrdé Y (přibyjí).",
  },
  {
    s: "Maminka umyla všechna okna, aby byla zářivě _______.",
    l: ["BÝLÁ", "(plevel)"],
    r: ["BÍLÁ", "(barva)"],
    c: "right",
    h: "Barva = bílá (měkké Í).",
  },
  {
    s: "Dědeček chtěl _______ obraz na zeď v obývacím pokoji.",
    l: ["PŘIBÍT", "(připevnit hřebíkem)"],
    r: ["PŘIBÝT", "(zvětšit počet)"],
    c: "left",
    h: "Připevnit hřebíkem – měkké Í (přibít).",
  },
  {
    s: "Naši předkové dokázali _______ úrodnou půdu z lesa.",
    l: ["DOBÝT", "(získat)"],
    r: ["DOBÍT", "(ubít, utlouct)"],
    c: "left",
    h: "Získat něco úsilím – tvrdé Ý (dobýt).",
  },
  {
    s: "Školní zvonek právě začal _______ konec přestávky.",
    l: ["ODBÝVAT", "(flákat)"],
    r: ["ODBÍJET", "(oznamovat čas)"],
    c: "right",
    h: "Zvonit/tlouct čas – měkké Í (odbíjet).",
  },
  {
    s: "Už nechci _______ na tomto místě, pojďme se projít.",
    l: ["BÝT", "(zůstat, nacházet se)"],
    r: ["BÍT", "(tlouct)"],
    c: "left",
    h: "Nacházet se = být (tvrdé Ý).",
  },
  {
    s: "V knihovně nám každý měsíc _______ nové dobrodružné knihy.",
    l: ["PŘIBÝVAJÍ", "(zvětšuje se počet)"],
    r: ["PŘIBÍJEJÍ", "(tloukou se hřebíkem)"],
    c: "left",
    h: "Je jich víc = přibývají (tvrdé Y).",
  },
  {
    s: "Včelař potřeboval _______ novou laťku na rámek úlu.",
    l: ["PŘIBÍT", "(hřebíkem)"],
    r: ["PŘIBÝT", "(rozmnožit se)"],
    c: "left",
    h: "Připevnit hřebíkem – měkké Í.",
  },
  {
    s: "Nesmíš _______ domácí úkoly jen tak narychlo!",
    l: ["ODBÝT", "(udělat nedbale)"],
    r: ["ODBÍT", "(odzvonit)"],
    c: "left",
    h: "Odfláknout = odbýt (tvrdé Ý).",
  },
  {
    s: "Začalo nám v srdci _______ nadšení z velkého výletu.",
    l: ["BÝT", "(existovat)"],
    r: ["BÍT", "(tlouct)"],
    c: "right",
    h: "Srdce bije/tluče – měkké Í (bít).",
  },
  {
    s: "Kolem hradních příkopů bujelo husté _______.",
    l: ["BÝLÍ", "(plevel)"],
    r: ["BÍLÍ", "(barva)"],
    c: "left",
    h: "Plevel = býlí (tvrdé Ý).",
  },
  {
    s: "Zámecký kovář _______ do rozžhaveného železa.",
    l: ["BYL", "(existoval)"],
    r: ["BIL", "(tloukl)"],
    c: "right",
    h: "Tloukl kladivem = bil (měkké I).",
  },
  {
    s: "Do tábora nám včera _______ tři noví táborníci.",
    l: ["PŘIBILI", "(hřebíkem)"],
    r: ["PŘIBYLI", "(přišli navíc)"],
    c: "right",
    h: "Je jich víc = přibyli (tvrdé Y).",
  },
];

// Vytvoří 10 pevných, neměnných sad po 10 větách
const r1Sets = Array.from({ length: 10 }, (_, setIdx) => {
  const arr = [];
  for (let i = 0; i < 10; i++) {
    arr.push(r1MasterPool[(setIdx * 3 + i) % r1MasterPool.length]);
  }
  return arr;
});

let r1Session = [];
let r1Idx = 0;
let r1Locked = false;

function startR1Round(setIdx = currentSet[1]) {
  currentSet[1] = setIdx;
  renderSetSelector(1);

  if (setIdx === 10) {
    r1Session = [...r1MasterPool].sort(() => Math.random() - 0.5).slice(0, 10);
  } else {
    r1Session = r1Sets[setIdx];
  }

  r1Idx = 0;
  r1Locked = false;

  const lbl = document.getElementById("r1-set-label");
  if (lbl) {
    lbl.innerText = setIdx === 10 ? "🎲 Náhodný výběr" : `Sada ${setIdx + 1}`;
  }

  const nextBtn = document.getElementById("btn-next-r1");
  if (nextBtn) {
    nextBtn.style.display = "none";
    if (setIdx === 10) {
      nextBtn.onclick = () => selectRoomSet(1, 10);
      nextBtn.innerText = "🔄 Další náhodný mix";
    } else {
      const nextSet = (setIdx + 1) % TOTAL_SETS;
      nextBtn.onclick = () => selectRoomSet(1, nextSet);
      nextBtn.innerText = `➔ Další sada (Sada ${nextSet + 1})`;
    }
  }

  document.getElementById("r1-feedback").innerHTML = "Vyber správné zrcadlo!";
  loadR1();
}

function loadR1() {
  const q = r1Session[r1Idx];
  document.getElementById("r1-progress").innerText = r1Idx + 1;
  document.getElementById("r1-sentence").innerText = q.s;
  document.getElementById("word-left").innerText = q.l[0];
  document.getElementById("sub-left").innerText = "";
  document.getElementById("word-right").innerText = q.r[0];
  document.getElementById("sub-right").innerText = "";
  document.getElementById("owl-text").innerText = q.h;
  document.getElementById("mirror-left").className = "mirror";
  document.getElementById("mirror-right").className = "mirror";
}

function checkMirror(side) {
  if (r1Locked) return;
  const q = r1Session[r1Idx];
  const fb = document.getElementById("r1-feedback");
  const m = document.getElementById("mirror-" + side);

  if (side === q.c) {
    r1Locked = true;
    addStar(1);
    playSound("success");
    m.classList.add("correct");
    fb.innerHTML = "<span style='color:#34d399'>✨ Správně! +1 ⭐</span>";
    setTimeout(() => {
      r1Idx++;
      r1Locked = false;
      if (r1Idx < r1Session.length) {
        loadR1();
      } else {
        markSetCompleted(1, currentSet[1]);
        const doneText =
          currentSet[1] === 10
            ? "🎲 Náhodná sada hotová (10/10)!"
            : `Sada ${currentSet[1] + 1} hotová (10/10)!`;
        fb.innerHTML = `<span style='color:#fde047'>🎉 ${doneText}</span>`;
        const nextBtn = document.getElementById("btn-next-r1");
        if (nextBtn) nextBtn.style.display = "inline-block";
      }
    }, 650);
  } else {
    const picked = side === "left" ? q.l[0] : q.r[0];
    const pickedMeaning = side === "left" ? q.l[1] : q.r[1];
    recordMistake(
      `zrcadlo (${currentSet[1] === 10 ? "Náhodný" : "Sada " + (currentSet[1] + 1)}): zvolil „${picked}“`,
    );
    playSound("error");
    m.classList.add("shake");
    fb.innerHTML = `<span style='color:#f87171'>❌ Zvolil jsi <strong>${picked}</strong> ${pickedMeaning}. ${q.h}</span>`;
    setTimeout(() => m.classList.remove("shake"), 400);
  }
}

/* ================= 2. TRUHLIČKY POKLADŮ (10 PEVNÝCH SAD: 4 TRUHLIČKY × 3 SLOVA + 3 CHYTÁKY) ================= */
const r2Groups = {
  BYT: {
    title: "BÝT",
    words: ["bývalý", "živobytí", "dobývat"],
    hint: "souvisí se slovesem BÝT.",
  },
  BYDLIT: {
    title: "BYDLIT",
    words: ["bydliště", "zabydlet se", "bydlící"],
    hint: "souvisí se slovem BYDLIT.",
  },
  OBYVATEL: {
    title: "OBYVATEL",
    words: ["obyvatelstvo", "neobyvatelný", "obydlí"],
    hint: "patří k OBYVATEL.",
  },
  BYT_DUM: {
    title: "BYT",
    words: ["bytový", "podnájemní byt", "bytovka"],
    hint: "patří k BYT.",
  },
  NABYTEK: {
    title: "NÁBYTEK",
    words: ["nábytkář", "nábytkový", "nábytkárna"],
    hint: "patří k NÁBYTEK.",
  },
  DOBYTEK: {
    title: "DOBYTEK",
    words: ["dobytče", "dobytkářství", "dobytčí"],
    hint: "patří k DOBYTEK.",
  },
  OBYCEJ: {
    title: "OBYČEJ",
    words: ["obyčejný", "neobyčejně", "obyčejně"],
    hint: "souvisí se slovem OBYČEJ.",
  },
  BYSTRY: {
    title: "BYSTRÝ",
    words: ["bystřina", "bystrozraký", "bystře"],
    hint: "patří k BYSTRÝ.",
  },
  BYLINA: {
    title: "BYLINA",
    words: ["bylinkový", "býložravec", "býlí"],
    hint: "patří k BYLINA.",
  },
  KOBYLA: {
    title: "KOBYLA",
    words: ["kobylka", "kobylí", "kobyláček"],
    hint: "souvisí se slovem KOBYLA.",
  },
  BYK: {
    title: "BÝK",
    words: ["býček", "býkovec", "býčí"],
    hint: "souvisí se slovem BÝK.",
  },
  PRIBYTEK: {
    title: "PŘÍBYTEK",
    words: ["přibývat", "přebytek", "úbytek"],
    hint: "patří k PŘÍBYTEK.",
  },
};

const r2TrapsPool = [
  {
    text: "bít (bubnovat)",
    hint: "Chyták! Sloveso „bít“ má měkké I → patří do koše!",
  },
  {
    text: "bidlo (pro slepice)",
    hint: "Chyták! Dřevěné „bidlo“ má měkké I → do koše!",
  },
  { text: "bílý (sníh)", hint: "Chyták! Barva „bílý“ má měkké Í → do koše!" },
  { text: "bizon", hint: "Chyták! Zvíře „bizon“ má měkké I → do koše!" },
  {
    text: "nabít (mobil)",
    hint: "Chyták! „nabít“ baterii má měkké Í → do koše!",
  },
  { text: "bič", hint: "Chyták! „bič“ má měkké I → do koše!" },
  { text: "bílkovina", hint: "Chyták! „bílkovina“ má měkké Í → do koše!" },
  {
    text: "billiard",
    hint: "Chyták! Cizí slovo „billiard“ má měkké I → do koše!",
  },
  { text: "bída", hint: "Chyták! „bída“ má měkké Í → do koše!" },
  { text: "bílina", hint: "Chyták! „bílina“ má měkké Í → do koše!" },
];

// 10 pevných sad (každá má 3 skupiny po 3 slovech = 9 slov + 3 chytáky)
const r2Sets = [
  { groups: ["BYT", "BYDLIT", "OBYVATEL"], traps: [0, 1, 2] },
  { groups: ["NABYTEK", "DOBYTEK", "OBYCEJ"], traps: [3, 4, 5] },
  { groups: ["BYLINA", "KOBYLA", "BYK"], traps: [6, 7, 8] },
  { groups: ["BYT", "PRIBYTEK", "BYSTRY"], traps: [1, 4, 9] },
  { groups: ["BYDLIT", "BYT_DUM", "NABYTEK"], traps: [0, 3, 6] },
  { groups: ["OBYVATEL", "DOBYTEK", "KOBYLA"], traps: [2, 5, 8] },
  { groups: ["BYT", "OBYVATEL", "DOBYTEK"], traps: [0, 4, 7] },
  { groups: ["BYDLIT", "NABYTEK", "BYLINA"], traps: [1, 5, 9] },
  { groups: ["BYT_DUM", "OBYCEJ", "BYK"], traps: [2, 6, 3] },
  { groups: ["BYT", "BYLINA", "PRIBYTEK"], traps: [0, 1, 8] },
];

function initR2Chests(setIdx = currentSet[2]) {
  currentSet[2] = setIdx;
  renderSetSelector(2);
  const container = document.getElementById("r2-chests-container");
  const fb = document.getElementById("r2-feedback");
  const nextBtn = document.getElementById("btn-next-r2");
  if (!container) return;
  if (nextBtn) {
    nextBtn.style.display = "none";
    nextBtn.onclick = () => selectRoomSet(2, (setIdx + 1) % TOTAL_SETS);
    nextBtn.innerText = `➔ Další sada (Sada ${((setIdx + 1) % TOTAL_SETS) + 1})`;
  }

  let def;
  if (setIdx === 10) {
    const allGroupIds = Object.keys(r2Groups)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    const allTrapIdxs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    def = { groups: allGroupIds, traps: allTrapIdxs };
  } else {
    def = r2Sets[setIdx];
  }
  const chosenChests = def.groups.map((gid, idx) => ({
    id: gid,
    title: `${idx + 1}. ${r2Groups[gid].title}`,
    items: [],
  }));

  const words = [];
  def.groups.forEach((gid) => {
    r2Groups[gid].words.forEach((wText) => {
      words.push({
        text: wText,
        target: gid,
        hint: `„${wText}“ ${r2Groups[gid].hint}`,
        done: false,
      });
    });
  });
  def.traps.forEach((tIdx) => {
    const tr = r2TrapsPool[tIdx];
    words.push({ text: tr.text, target: "TRAP", hint: tr.hint, done: false });
  });

  // Pevné promíchání podle indexu sady (pokaždé stejné pro danou sadu)
  words.sort((a, b) => a.text.localeCompare(b.text, "cs"));

  let trapItems = [];
  let selectedWordIdx = null;
  let roundDone = false;

  if (fb)
    fb.innerHTML = `Sada ${setIdx + 1}: Roztřiď 12 příbuzných slov (po 3 do každé truhličky) a 3 chytáky do koše!`;

  function handlePlace(wordIdx, targetId) {
    if (roundDone) return;
    const word = words[wordIdx];
    if (!word || word.done) return;

    if (word.target === targetId) {
      word.done = true;
      selectedWordIdx = null;
      addStar(2);
      if (targetId === "TRAP") {
        trapItems.push(word.text);
      } else {
        const chest = chosenChests.find((c) => c.id === targetId);
        if (chest) chest.items.push(word.text);
      }
      playSound("success");
      if (fb)
        fb.innerHTML = `<span style='color:#34d399'>✨ Správně! (+1 ⭐) ${word.hint}</span>`;

      if (words.every((w) => w.done)) {
        roundDone = true;
        markSetCompleted(2, setIdx);
        container.innerHTML = `
          <div class="r2-done-box">
            <div style="font-weight:800; color:#fde047; margin-bottom:6px;">Sada ${setIdx + 1} dokončena! (+15 ⭐)</div>
            <div>Skvěle! Všech 12 příbuzných slov i 3 chytáky jsou na správném místě.</div>
          </div>
        `;
        if (fb)
          fb.innerHTML = `<span style='color:#fde047'>🎉 Sada ${setIdx + 1} hotová!</span>`;
        if (nextBtn) nextBtn.style.display = "inline-block";
      } else {
        draw();
      }
    } else {
      recordMistake(`truhličky (Sada ${setIdx + 1}): „${word.text}“`);
      playSound("error");
      if (fb) {
        fb.innerHTML =
          word.target === "TRAP"
            ? `<span style='color:#f87171'>❌ Pozor! „${word.text}“ je chyták s měkkým I. Hoď ho do koše!</span>`
            : `<span style='color:#f87171'>❌ Slovo „${word.text}“ do této truhličky nepatří. Zkus jinou!</span>`;
      }
    }
  }

  function draw() {
    const remaining = words.filter((w) => !w.done).length;
    container.innerHTML = `
      <div class="r2-status">
        Sada ${setIdx + 1} • Zbývá kartiček: <strong>${remaining} / 12</strong> (3 slova do každé truhličky + 3 chytáky)
      </div>

      <div class="drag-words-pool">
        ${words
          .map((w, i) =>
            w.done
              ? ""
              : `<div class="drag-card ${selectedWordIdx === i ? "selected-card" : ""}" draggable="true" data-i="${i}">🪵 ${w.text}</div>`,
          )
          .join("")}
      </div>

      <div class="five-chests-row" style="grid-template-columns: repeat(3, 1fr);">
        ${chosenChests
          .map(
            (c) => `
          <div class="chest-dropzone chest-mini" data-target="${c.id}">
            <img src="truhla_y.jpg" alt="${c.title}" class="chest-img-mini" onerror="this.style.display='none'" />
            <h4>${c.title} (${c.items.length}/3)</h4>
            <div class="chest-items">
              ${c.items.map((t) => `<span class="sorted-badge">${t}</span>`).join("")}
            </div>
          </div>
        `,
          )
          .join("")}
      </div>

      <div class="chest-dropzone trap-zone" data-target="TRAP">
        <div class="trap-header">🗑️ <strong>Koš na chytáky (${trapItems.length}/3)</strong> – slova s měkkým I</div>
        <div class="chest-items">
          ${trapItems.map((t) => `<span class="trap-badge">${t}</span>`).join("")}
        </div>
      </div>
    `;

    container.querySelectorAll(".drag-card").forEach((card) => {
      const idx = Number(card.dataset.i);
      card.addEventListener("click", () => {
        selectedWordIdx = selectedWordIdx === idx ? null : idx;
        draw();
      });
      card.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", String(idx));
        card.classList.add("dragging");
      });
      card.addEventListener("dragend", () => card.classList.remove("dragging"));
    });

    container.querySelectorAll(".chest-dropzone").forEach((zone) => {
      zone.addEventListener("click", () => {
        if (selectedWordIdx !== null)
          handlePlace(selectedWordIdx, zone.dataset.target);
      });
      zone.addEventListener("dragover", (e) => {
        e.preventDefault();
        zone.classList.add("drag-over");
      });
      zone.addEventListener("dragleave", () =>
        zone.classList.remove("drag-over"),
      );
      zone.addEventListener("drop", (e) => {
        e.preventDefault();
        zone.classList.remove("drag-over");
        const idx = Number(e.dataTransfer.getData("text/plain"));
        handlePlace(idx, zone.dataset.target);
      });
    });
  }

  draw();
}

/* ================= 3. HRADNÍ BLUDIŠTĚ (10 PEVNÝCH SAD PO 6 KROCÍCH) ================= */
const r3MasterPool = [
  {
    good: {
      label: "Naši bývalí sousedé se odstěhovali do nového bytu.",
      hint: "„bývalí“ (BÝT) i „bytu“ (BYT) mají tvrdé Y.",
    },
    bad: {
      label: "Naši bívalí sousedé se odstěhovali do nového bitu.",
      hint: "Chyba! „bývalí“ a „bytu“ jsou vyjmenovaná slova.",
    },
  },
  {
    good: {
      label: "Na louce se páslo stádo strakatého dobytka.",
      hint: "„dobytka“ je vyjmenované slovo DOBYTEK → tvrdé Y.",
    },
    bad: {
      label: "Hospodář zahnal do chlívku zatoulané dobitče.",
      hint: "Chyba! „dobytče“ má tvrdé Y.",
    },
  },
  {
    good: {
      label: "Dědeček vytesal pro slepice nové dřevěné bidlo.",
      hint: "Tyč pro drůbež „bidlo“ → měkké I.",
    },
    bad: {
      label: "Slepice v kurníku vyletěly na vysoké bydlo.",
      hint: "Chyba! Tyč v kurníku se píše s měkkým I (bidlo).",
    },
  },
  {
    good: {
      label: "Bystrá veverka bleskově vyšplhala až do koruny stromu.",
      hint: "„Bystrá“ (BYSTRÝ) → tvrdé Y.",
    },
    bad: {
      label: "Horská bistrá říčka se klikatila hlubokým údolím.",
      hint: "Chyba! „bystrá“ se píše s tvrdým Y.",
    },
  },
  {
    good: {
      label: "Babička nasušila na zimu voňavé léčivé byliny.",
      hint: "„byliny“ (BYLINA) → tvrdé Y.",
    },
    bad: {
      label: "U starého plotu rostlo jen vysoké bílí a bodláčí.",
      hint: "Chyba! Plevel „býlí“ má tvrdé Ý.",
    },
  },
  {
    good: {
      label: "Na zimní obloze se vznášely bílé sněhové vločky.",
      hint: "Barva „bílé“ → měkké Í.",
    },
    bad: {
      label: "Kolem hradu projel rytíř na ušlechtilém býlém koni.",
      hint: "Chyba! Barva „bílém“ má měkké Í.",
    },
  },
  {
    good: {
      label: "Truhlář vyrobil do zámeckého sálu dubový nábytek.",
      hint: "„nábytek“ (NÁBYTEK) → tvrdé Y.",
    },
    bad: {
      label: "Před odjezdem si nezapomeň nabýt mobilní telefon.",
      hint: "Chyba! Doplnit energii („nabít“) → měkké Í.",
    },
  },
  {
    good: {
      label: "Na zelené louce cvrlikala malá luční kobylka.",
      hint: "„kobylka“ (KOBYLA) → tvrdé Y.",
    },
    bad: {
      label: "U cesty stál kamenný kobilí pomník z dávných dob.",
      hint: "Chyba! „kobylí“ má tvrdé Y.",
    },
  },
  {
    good: {
      label: "Obyvatelé hradu dodržovali staré podzimní obyčeje.",
      hint: "„Obyvatelé“ i „obyčeje“ → tvrdé Y.",
    },
    bad: {
      label: "Zámecký pán dokázal dobít nedobytnou pevnost.",
      hint: "Chyba! Získat hrad („dobýt“) → tvrdé Ý.",
    },
  },
  {
    good: {
      label: "V zoologické zahradě jsme pozorovali mohutného bizona.",
      hint: "„bizona“ je cizí slovo s měkkým I.",
    },
    bad: {
      label: "Kočí práskl koženým byčem a koně se rozjeli.",
      hint: "Chyba! „bičem“ má měkké I.",
    },
  },
  {
    good: {
      label: "Na pastvině se klidně pásl silný hnědý býk.",
      hint: "„býk“ je vyjmenované slovo → tvrdé Ý.",
    },
    bad: {
      label: "V ohradě hlasitě zabučel mladý bíček.",
      hint: "Chyba! „býček“ (od BÝK) → tvrdé Ý.",
    },
  },
  {
    good: {
      label: "Vlaštovky si pod střechou postavily nový příbytek.",
      hint: "„příbytek“ → tvrdé Y.",
    },
    bad: {
      label: "Veverka si v dutině stromu vystlala teplý příbitek.",
      hint: "Chyba! „příbytek“ má tvrdé Y.",
    },
  },
  {
    good: {
      label: "Na hradě byl vyhlášen starodávný vánoční obyčej.",
      hint: "„obyčej“ je vyjmenované slovo → tvrdé Y.",
    },
    bad: {
      label: "V naší vesnici se slaví jeden hezký običej.",
      hint: "Chyba! „obyčej“ má tvrdé Y.",
    },
  },
  {
    good: {
      label: "Bystřina hlasitě šuměla přes hladké kameny.",
      hint: "„Bystřina“ (od BYSTRÝ) → tvrdé Y.",
    },
    bad: {
      label: "Přes údolí protéká dravá bistřina.",
      hint: "Chyba! „bystřina“ má tvrdé Y.",
    },
  },
  {
    good: {
      label: "Rodina si koupila prostorný světlý byt.",
      hint: "„byt“ je vyjmenované slovo → tvrdé Y.",
    },
    bad: {
      label: "Hledáme nový velký bit v centru města.",
      hint: "Chyba! „byt“ má tvrdé Y.",
    },
  },
  {
    good: {
      label: "Chlapec nabyl při studiu mnoho užitečných vědomostí.",
      hint: "Získat vědomosti = „nabyl“ → tvrdé Y.",
    },
    bad: {
      label: "Student chtěl nabít nové znalosti z dějepisu.",
      hint: "Chyba! Získat znalosti = „nabýt“ (tvrdé Ý).",
    },
  },
  {
    good: {
      label: "Bílý papír ležel na dubovém stole.",
      hint: "Barva „bílý“ → měkké Í.",
    },
    bad: {
      label: "Na posteli ležel nový býlý polštář.",
      hint: "Chyba! Barva „bílý“ → měkké Í.",
    },
  },
  {
    good: {
      label: "Místní obyvatelé nás mile přivítali.",
      hint: "„obyvatelé“ → tvrdé Y.",
    },
    bad: {
      label: "Starousedlíci a obivatelé města slavili.",
      hint: "Chyba! „obyvatelé“ → tvrdé Y.",
    },
  },
  {
    good: {
      label: "Musíš být trpělivý a nevzdávat se.",
      hint: "„být“ (existovat) → tvrdé Ý.",
    },
    bad: {
      label: "Zvon na věži přestal být přesně v poledne.",
      hint: "Chyba! Zvon tluče/odbíjí („bít“) → měkké Í.",
    },
  },
  {
    good: {
      label: "Na louce se pásly dvě strakaté kobyly.",
      hint: "„kobyly“ (KOBYLA) → tvrdé Y.",
    },
    bad: {
      label: "Jezdec si osedlal rychlou hnědou kobilu.",
      hint: "Chyba! „kobylu“ → tvrdé Y.",
    },
  },
];

const r3Sets = Array.from({ length: 10 }, (_, setIdx) => {
  const arr = [];
  for (let i = 0; i < 6; i++) {
    arr.push(r3MasterPool[(setIdx * 2 + i) % r3MasterPool.length]);
  }
  return arr;
});

function renderR3(setIdx = currentSet[3]) {
  currentSet[3] = setIdx;
  renderSetSelector(3);
  const container = document.getElementById("r3-maze-container");
  const fb = document.getElementById("r3-feedback");
  const nextBtn = document.getElementById("btn-next-r3");
  if (!container) return;
  if (nextBtn) {
    nextBtn.style.display = "none";
    nextBtn.onclick = () => selectRoomSet(3, (setIdx + 1) % TOTAL_SETS);
    nextBtn.innerText = `➔ Další sada (Sada ${((setIdx + 1) % TOTAL_SETS) + 1})`;
  }
  if (fb)
    fb.innerHTML = `Sada ${setIdx + 1}: Pozor – chybný krok tě vrátí o jedno políčko zpět!`;

  const pathCoords = [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
    [2, 2],
    [3, 2],
    [3, 3],
  ];
  const steps =
    setIdx === 10
      ? [...r3MasterPool].sort(() => Math.random() - 0.5).slice(0, 6)
      : r3Sets[setIdx];

  let stepIdx = 0;
  let hasLock = false;
  let swapOrder = setIdx % 2 === 1;
  let mazeFinished = false;

  function renderSvgMaze(currentStep, showLock) {
    const cols = 4;
    const rows = 4;
    const cell = 64;
    const pad = 14;
    const w = cols * cell + pad * 2;
    const h = rows * cell + pad * 2;
    const isPath = (c, r) =>
      pathCoords.some(([pc, pr]) => pc === c && pr === r);
    const isVisited = (c, r) =>
      pathCoords
        .slice(0, currentStep + 1)
        .some(([pc, pr]) => pc === c && pr === r);

    let cellsSvg = "";
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = pad + c * cell;
        const y = pad + r * cell;
        if (!isPath(c, r)) {
          cellsSvg += `<rect x="${x + 2}" y="${y + 2}" width="${cell - 4}" height="${cell - 4}" rx="12" fill="url(#stoneWall)" stroke="#451a03" stroke-width="2.5" />`;
        } else {
          const visited = isVisited(c, r);
          cellsSvg += `<rect x="${x + 2}" y="${y + 2}" width="${cell - 4}" height="${cell - 4}" rx="12" fill="${visited ? "rgba(254, 243, 199, 0.96)" : "rgba(255, 251, 235, 0.78)"}" stroke="${visited ? "#f59e0b" : "rgba(180, 130, 70, 0.45)"}" stroke-width="${visited ? "2.5" : "1.5"}" />`;
        }
      }
    }

    const goalCoord = pathCoords[pathCoords.length - 1];
    const curCoord = pathCoords[currentStep];
    return `
      <svg viewBox="0 0 ${w} ${h}" class="maze-svg-board" aria-label="Hradní bludiště">
        <defs>
          <linearGradient id="stoneWall" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#92400e" /><stop offset="100%" stop-color="#451a03" /></linearGradient>
          <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#000" flood-opacity="0.35"/></filter>
        </defs>
        <rect x="3" y="3" width="${w - 6}" height="${h - 6}" rx="20" fill="rgba(24, 16, 10, 0.85)" stroke="#fbbf24" stroke-width="3.5" />
        ${cellsSvg}
        <text x="${pad + cell / 2}" y="${pad + 13}" text-anchor="middle" font-size="9" font-weight="800" fill="#92400e">START</text>
        <g transform="translate(${pad + goalCoord[0] * cell + cell / 2}, ${pad + goalCoord[1] * cell + cell / 2})">
          <circle r="20" fill="#bae6fd" opacity="0.95" /><text y="8" text-anchor="middle" font-size="24">💎</text>
        </g>
        <g transform="translate(${pad + curCoord[0] * cell + cell / 2}, ${pad + curCoord[1] * cell + cell / 2})" filter="url(#softShadow)">
          <circle r="21" fill="${showLock ? "#fee2e2" : "#fffbeb"}" stroke="${showLock ? "#dc2626" : "#d97706"}" stroke-width="3" />
          <text y="8" text-anchor="middle" font-size="23">${showLock ? "🔒" : "👑"}</text>
        </g>
      </svg>
    `;
  }

  function choose(isGood) {
    if (mazeFinished) return;
    const s = steps[stepIdx];
    if (isGood) {
      hasLock = false;
      addStar(3);
      playSound("success");
      if (fb)
        fb.innerHTML = `<span style='color:#34d399'>✨ Správně! (+1 ⭐) ${s.good.hint}</span>`;
      stepIdx++;
      swapOrder = !swapOrder;

      if (stepIdx >= steps.length) {
        mazeFinished = true;
        markSetCompleted(3, setIdx);
        container.innerHTML = `
          <div class="maze-layout">
            ${renderSvgMaze(steps.length, false)}
            <div class="maze-controls-card">
              <div class="step-counter">Sada ${setIdx + 1} splněna! 6 / 6 kroků</div>
              <p class="maze-prompt">👑 Královská koruna prošla celým bludištěm až ke krystalu!</p>
            </div>
          </div>
        `;
        if (fb)
          fb.innerHTML = `<span style='color:#fde047'>🎉 Sada ${setIdx + 1} pokořena!</span>`;
        if (nextBtn) nextBtn.style.display = "inline-block";
      } else {
        draw();
      }
    } else {
      recordMistake(`bludiště (Sada ${setIdx + 1}): „${s.bad.label}“`);
      playSound("error");
      hasLock = true;
      if (stepIdx > 0) stepIdx--;
      swapOrder = !swapOrder;
      draw();
      if (fb)
        fb.innerHTML = `<span style='color:#f87171'>❌ ${s.bad.hint} Vracíš se o políčko zpět!</span>`;
    }
  }

  function draw() {
    const s = steps[stepIdx];
    const btnGood = `<button class="maze-sign-btn" onclick="window._mazePick(true)">🪧 ${s.good.label}</button>`;
    const btnBad = `<button class="maze-sign-btn" onclick="window._mazePick(false)">🪧 ${s.bad.label}</button>`;
    container.innerHTML = `
      <div class="maze-layout">
        ${renderSvgMaze(stepIdx, hasLock)}
        <div class="maze-controls-card">
          <div class="step-counter">Sada ${setIdx + 1} • Krok ${stepIdx + 1} z ${steps.length}</div>
          <p class="maze-prompt">${stepIdx + 1}. Vyber pravopisně správnou větu:</p>
          <div class="maze-signs-col">${swapOrder ? btnBad + btnGood : btnGood + btnBad}</div>
        </div>
      </div>
    `;
  }

  window._mazePick = choose;
  draw();
}

/* ================= 4. DETEKTIVNÍ LUPA (10 PEVNÝCH SAD PO 4 DOPISECH, KAŽDÝ 3 CHYBY) ================= */
const r4LettersPool = [
  {
    title: "Zpráva z nového bytu",
    tokens: [
      { t: "Milí", err: false },
      { t: "detektivové,", err: false },
      { t: "bydlím", err: false },
      { t: "teď", err: false },
      { t: "v", err: false },
      { t: "novém", err: false },
      { t: "bitě.", err: true, fix: "bytě." },
      { t: "Na", err: false },
      { t: "louce", err: false },
      { t: "mám", err: false },
      { t: "bílého", err: false },
      { t: "bíka", err: true, fix: "býka" },
      { t: "a", err: false },
      { t: "na", err: false },
      { t: "zahradě", err: false },
      { t: "sbírám", err: false },
      { t: "léčivé", err: false },
      { t: "biliny.", err: true, fix: "byliny." },
    ],
  },
  {
    title: "Hlášení ze statku",
    tokens: [
      { t: "Dnes", err: false },
      { t: "ráno", err: false },
      { t: "jsme", err: false },
      { t: "opravili", err: false },
      { t: "dubový", err: false },
      { t: "nábytek.", err: false },
      { t: "Slepice", err: false },
      { t: "seděly", err: false },
      { t: "na", err: false },
      { t: "bydle,", err: true, fix: "bidle," },
      { t: "zatímco", err: false },
      { t: "bistrý", err: true, fix: "bystrý" },
      { t: "pes", err: false },
      { t: "hlídal", err: false },
      { t: "statek.", err: false },
      { t: "U", err: false },
      { t: "cesty", err: false },
      { t: "stála", err: false },
      { t: "stará", err: false },
      { t: "kobila.", err: true, fix: "kobyla." },
    ],
  },
  {
    title: "Tajná zpráva z výpravy",
    tokens: [
      { t: "Včera", err: false },
      { t: "jsme", err: false },
      { t: "šli", err: false },
      { t: "kolem", err: false },
      { t: "bistřiny", err: true, fix: "bystřiny" },
      { t: "a", err: false },
      { t: "pozorovali", err: false },
      { t: "luční", err: false },
      { t: "kobilku.", err: true, fix: "kobylku." },
      { t: "V", err: false },
      { t: "lese", err: false },
      { t: "rostlo", err: false },
      { t: "husté", err: false },
      { t: "bílí", err: true, fix: "býlí" },
      { t: "a", err: false },
      { t: "hodiny", err: false },
      { t: "odbily", err: false },
      { t: "poledne.", err: false },
    ],
  },
  {
    title: "Dopis z hradní věže",
    tokens: [
      { t: "Rytíř", err: false },
      { t: "chtěl", err: false },
      { t: "dobít", err: true, fix: "dobýt" },
      { t: "kamennou", err: false },
      { t: "pevnost,", err: false },
      { t: "ale", err: false },
      { t: "obivatelé", err: true, fix: "obyvatelé" },
      { t: "hradu", err: false },
      { t: "zavřeli", err: false },
      { t: "bránu.", err: false },
      { t: "Strážný", err: false },
      { t: "si", err: false },
      { t: "musel", err: false },
      { t: "nabýt", err: true, fix: "nabít" },
      { t: "svou", err: false },
      { t: "lucernu.", err: false },
    ],
  },
  {
    title: "Pozdrav z prázdnin",
    tokens: [
      { t: "Naši", err: false },
      { t: "bívalí", err: true, fix: "bývalí" },
      { t: "spolužáci", err: false },
      { t: "přijeli", err: false },
      { t: "na", err: false },
      { t: "návštěvu.", err: false },
      { t: "Uvařili", err: false },
      { t: "jsme", err: false },
      { t: "voňavý", err: false },
      { t: "bilinkový", err: true, fix: "bylinkový" },
      { t: "čaj", err: false },
      { t: "a", err: false },
      { t: "ukázali", err: false },
      { t: "jim", err: false },
      { t: "náš", err: false },
      { t: "útulný", err: false },
      { t: "příbitek.", err: true, fix: "příbytek." },
    ],
  },
  {
    title: "Záhada starého truhláře",
    tokens: [
      { t: "Truhlář", err: false },
      { t: "vyrobil", err: false },
      { t: "krásný", err: false },
      { t: "nábitek", err: true, fix: "nábytek" },
      { t: "pro", err: false },
      { t: "nové", err: false },
      { t: "obivatele", err: true, fix: "obyvatele" },
      { t: "domu.", err: false },
      { t: "Pomohl", err: false },
      { t: "mu", err: false },
      { t: "s", err: false },
      { t: "tím", err: false },
      { t: "i", err: false },
      { t: "jeho", err: false },
      { t: "bistrý", err: true, fix: "bystrý" },
      { t: "učeň.", err: false },
    ],
  },
  {
    title: "Zápis ze ZOO",
    tokens: [
      { t: "V", err: false },
      { t: "ZOO", err: false },
      { t: "jsme", err: false },
      { t: "viděli", err: false },
      { t: "bílého", err: false },
      { t: "papouška", err: false },
      { t: "sedět", err: false },
      { t: "na", err: false },
      { t: "bydle.", err: true, fix: "bidle." },
      { t: "Vedle", err: false },
      { t: "v", err: false },
      { t: "ohradě", err: false },
      { t: "byl", err: false },
      { t: "obrovský", err: false },
      { t: "býzon", err: true, fix: "bizon" },
      { t: "a", err: false },
      { t: "mladý", err: false },
      { t: "bíček.", err: true, fix: "býček." },
    ],
  },
  {
    title: "Dobrodružství na louce",
    tokens: [
      { t: "Na", err: false },
      { t: "pastvině", err: false },
      { t: "se", err: false },
      { t: "klidně", err: false },
      { t: "pásl", err: false },
      { t: "domácí", err: false },
      { t: "dobitek.", err: true, fix: "dobytek." },
      { t: "Děti", err: false },
      { t: "slyšely", err: false },
      { t: "bystrou", err: false },
      { t: "říčku", err: false },
      { t: "a", err: false },
      { t: "dodržovaly", err: false },
      { t: "starý", err: false },
      { t: "običej.", err: true, fix: "obyčej." },
      { t: "Chtěly", err: false },
      { t: "tam", err: false },
      { t: "bít", err: true, fix: "být" },
      { t: "celý", err: false },
      { t: "den.", err: false },
    ],
  },
  {
    title: "Dopis od babičky",
    tokens: [
      { t: "Milé", err: false },
      { t: "děti,", err: false },
      { t: "v", err: false },
      { t: "našem", err: false },
      { t: "starém", err: false },
      { t: "bidlišti", err: true, fix: "bydlišti" },
      { t: "je", err: false },
      { t: "krásné", err: false },
      { t: "jaro.", err: false },
      { t: "Nasbírala", err: false },
      { t: "jsem", err: false },
      { t: "bílý", err: false },
      { t: "květ", err: false },
      { t: "a", err: false },
      { t: "vytrhala", err: false },
      { t: "bílí.", err: true, fix: "býlí." },
      { t: "Přijeďte", err: false },
      { t: "si", err: false },
      { t: "nabít", err: true, fix: "nabýt" },
      { t: "nové", err: false },
      { t: "síly.", err: false },
    ],
  },
  {
    title: "Královské poselství",
    tokens: [
      { t: "Král", err: false },
      { t: "nařídil,", err: false },
      { t: "že", err: false },
      { t: "každý", err: false },
      { t: "rytíř", err: false },
      { t: "musí", err: false },
      { t: "přibít", err: true, fix: "přibýt" },
      { t: "na", err: false },
      { t: "slavnost", err: false },
      { t: "včas.", err: false },
      { t: "Nesmíte", err: false },
      { t: "úkol", err: false },
      { t: "odbít", err: true, fix: "odbýt" },
      { t: "a", err: false },
      { t: "na", err: false },
      { t: "nádvoří", err: false },
      { t: "přiveďte", err: false },
      { t: "i", err: false },
      { t: "svou", err: false },
      { t: "kobilu.", err: true, fix: "kobylu." },
    ],
  },
];

// Každá z 10 sad má přesně 4 dopisy po 3 chybách
const r4Sets = Array.from({ length: 10 }, (_, setIdx) => [
  r4LettersPool[(setIdx + 0) % r4LettersPool.length],
  r4LettersPool[(setIdx + 1) % r4LettersPool.length],
  r4LettersPool[(setIdx + 2) % r4LettersPool.length],
  r4LettersPool[(setIdx + 3) % r4LettersPool.length],
]);

let r4LetterIdx = 0;

function initR4(setIdx = currentSet[4], letterIdx = 0) {
  currentSet[4] = setIdx;
  r4LetterIdx = letterIdx;
  renderSetSelector(4);

  const container = document.getElementById("r4-book-container");
  const fb = document.getElementById("r4-feedback");
  const nextBtn = document.getElementById("btn-next-r4");
  if (!container) return;
  if (nextBtn) nextBtn.style.display = "none";

  const setLetters =
    setIdx === 10
      ? [...r4LettersPool].sort(() => Math.random() - 0.5).slice(0, 4)
      : r4Sets[setIdx];
  const cur = setLetters[r4LetterIdx];
  let selected = new Set();
  let evaluated = false;

  if (fb)
    fb.innerHTML = `Sada ${setIdx + 1} • Dopis ${r4LetterIdx + 1}/4: Klikni na 3 chybná slova!`;

  function toggleWord(idx) {
    if (evaluated) return;
    if (selected.has(idx)) {
      selected.delete(idx);
    } else {
      if (selected.size >= 3) {
        if (fb)
          fb.innerHTML =
            "<span style='color:#f87171'>⚠️ Už máš označená 3 slova!</span>";
        return;
      }
      selected.add(idx);
    }
    draw();
  }

  function submitLetter() {
    if (evaluated) return;
    if (selected.size < 3) {
      if (fb)
        fb.innerHTML = `<span style='color:#f87171'>⚠️ Označil jsi jen ${selected.size} ze 3 slov!</span>`;
      return;
    }

    let correctCount = 0;
    selected.forEach((idx) => {
      if (cur.tokens[idx].err) correctCount++;
    });

    if (correctCount === 3) {
      evaluated = true;
      addStar(4);
      addStar(4);
      addStar(4);
      playSound("success");
      draw();

      if (r4LetterIdx < 3) {
        if (fb)
          fb.innerHTML = `<span style='color:#34d399'>🎉 Dopis ${r4LetterIdx + 1}/4 opraven! (+3 ⭐)</span>`;
      } else {
        markSetCompleted(4, setIdx);
        if (fb)
          fb.innerHTML = `<span style='color:#fde047'>🎉 Celá Sada ${setIdx + 1} (všechny 4 dopisy) splněna!</span>`;
        if (nextBtn) {
          nextBtn.style.display = "inline-block";
          nextBtn.onclick = () => selectRoomSet(4, (setIdx + 1) % TOTAL_SETS);
          nextBtn.innerText = `➔ Další sada (Sada ${((setIdx + 1) % TOTAL_SETS) + 1})`;
        }
      }
    } else {
      recordMistake(`dopis (Sada ${setIdx + 1}, ${r4LetterIdx + 1}/4)`);
      playSound("error");
      evaluated = true;
      draw();
      if (fb)
        fb.innerHTML = `<span style='color:#f87171'>❌ Správně jsi našel ${correctCount} ze 3 chyb (červeně jsou omyly). Zkus to znovu!</span>`;
    }
  }

  function retryLetter() {
    selected.clear();
    evaluated = false;
    draw();
  }

  function draw() {
    const allCorrect =
      evaluated &&
      [...selected].every((idx) => cur.tokens[idx].err) &&
      selected.size === 3;

    const wordsHtml = cur.tokens
      .map((tok, idx) => {
        const isSel = selected.has(idx);
        let cls = "book-word";
        let displayText = tok.t;
        if (!evaluated) {
          if (isSel) cls += " book-word-selected";
        } else {
          if (isSel && tok.err) {
            cls += " found-error";
            displayText = tok.fix;
          } else if (isSel && !tok.err) {
            cls += " book-word-wrong";
          }
        }
        return `<span class="${cls}" onclick="window._r4Toggle(${idx})">${displayText}</span>`;
      })
      .join(" ");

    let actionBtnHtml = "";
    if (!evaluated) {
      actionBtnHtml = `<button class="btn" style="padding: 10px 26px; font-size: 1rem;" onclick="window._r4Submit()">✉️ Zkontrolovat dopis (${selected.size} / 3)</button>`;
    } else if (!allCorrect) {
      actionBtnHtml = `<button class="btn" style="padding: 10px 26px; font-size: 1rem;" onclick="window._r4Retry()">🔄 Opravit výběr</button>`;
    } else if (r4LetterIdx < 3) {
      actionBtnHtml = `<button class="btn" style="padding: 10px 26px; font-size: 1rem;" onclick="initR4(${setIdx}, ${r4LetterIdx + 1})">Další dopis (${r4LetterIdx + 2} / 4) ➔</button>`;
    }

    container.innerHTML = `
      <div class="r4-status">
        Sada ${setIdx + 1} • Dopis <strong>${r4LetterIdx + 1} / 4</strong>: <strong>${cur.title}</strong> • Označeno: <strong>${selected.size} / 3</strong>
      </div>
      <div class="book-page">${wordsHtml}</div>
      <div style="text-align: center; margin-top: 10px;">${actionBtnHtml}</div>
    `;
  }

  window._r4Toggle = toggleWord;
  window._r4Submit = submitLetter;
  window._r4Retry = retryLetter;
  draw();
}

/* ================= 5. HRADNÍ VÁHA MOUDROSTI (10 PEVNÝCH SAD PO 4 HÁDANKÁCH) ================= */
const r5MasterPool = [
  {
    question: "Jak se říká rychlému horskému potoku nebo prudké říčce?",
    options: [
      {
        text: "bystřina",
        ok: true,
        explain: "„bystřina“ souvisí s BYSTRÝ → tvrdé Y.",
      },
      {
        text: "bistřina",
        ok: false,
        hint: "Slovo „bystřina“ je od BYSTRÝ → tvrdé Y.",
      },
      {
        text: "bílina",
        ok: false,
        hint: "„bílina“ není název prudkého potoka.",
      },
    ],
  },
  {
    question: "Jak se nazývá starý lidový zvyk nebo tradice?",
    options: [
      {
        text: "obyčej",
        ok: true,
        explain: "„obyčej“ je vyjmenované slovo po B → tvrdé Y.",
      },
      { text: "običej", ok: false, hint: "„obyčej“ má tvrdé Y." },
      { text: "bizon", ok: false, hint: "„bizon“ je velké zvíře." },
    ],
  },
  {
    question:
      "Jak říkáme dřevěné tyči v kurníku, na které v noci sedávají slepice?",
    options: [
      {
        text: "bidlo",
        ok: true,
        explain: "Tyč pro slepice „bidlo“ → měkké I.",
      },
      {
        text: "bydlo",
        ok: false,
        hint: "Chyták! Tyč v kurníku má měkké I (bidlo).",
      },
      { text: "nábytek", ok: false, hint: "„nábytek“ máme v pokoji." },
    ],
  },
  {
    question:
      "Jak se jmenuje rostlina s léčivými účinky, ze které se suší čaj?",
    options: [
      {
        text: "bylina",
        ok: true,
        explain: "„bylina“ je vyjmenované slovo po B → tvrdé Y.",
      },
      { text: "bilina", ok: false, hint: "„bylina“ má tvrdé Y." },
      { text: "bílý květ", ok: false, hint: "Hledáme jednoslovný název." },
    ],
  },
  {
    question:
      "Jak jedním slovem nazveme hospodářská zvířata na statku (krávy, ovce, kozy)?",
    options: [
      {
        text: "dobytek",
        ok: true,
        explain: "„dobytek“ je vyjmenované slovo po B → tvrdé Y.",
      },
      { text: "dobitek", ok: false, hint: "„dobytek“ má tvrdé Y." },
      { text: "kobyla", ok: false, hint: "„kobyla“ je jen samice koně." },
    ],
  },
  {
    question: "Jak se nazývá zvíře, které se živí pouze rostlinami?",
    options: [
      {
        text: "býložravec",
        ok: true,
        explain: "Žere býlí a byliny → tvrdé Y.",
      },
      {
        text: "bíložravec",
        ok: false,
        hint: "Souvisí se slovem BYLINA / BÝLÍ → tvrdé Y.",
      },
      { text: "bizon", ok: false, hint: "Hledáme obecný název." },
    ],
  },
  {
    question: "Jak říkáme obci a ulici, kde člověk trvale žije?",
    options: [
      {
        text: "bydliště",
        ok: true,
        explain: "Souvisí se slovem BYDLIT → tvrdé Y.",
      },
      { text: "bidliště", ok: false, hint: "Od BYDLIT píšeme tvrdé Y." },
      { text: "bidlo", ok: false, hint: "„bidlo“ je tyč pro drůbež." },
    ],
  },
  {
    question: "Jak jedním slovem nazveme nepotřebný plevel na zahradě?",
    options: [
      {
        text: "býlí",
        ok: true,
        explain: "Souvisí se slovem BYLINA → tvrdé Ý.",
      },
      { text: "bílí", ok: false, hint: "Plevel „býlí“ má tvrdé Ý." },
      { text: "bílý", ok: false, hint: "„bílý“ je barva." },
    ],
  },
  {
    question: "Jak říkáme samici koně?",
    options: [
      {
        text: "kobyla",
        ok: true,
        explain: "„kobyla“ je vyjmenované slovo po B → tvrdé Y.",
      },
      { text: "kobila", ok: false, hint: "„kobyla“ má tvrdé Y." },
      { text: "býk", ok: false, hint: "„býk“ je samec tura." },
    ],
  },
  {
    question: "Jak nazýváme stůl, židle, skříně a postel v bytě dohromady?",
    options: [
      {
        text: "nábytek",
        ok: true,
        explain: "„nábytek“ je vyjmenované slovo po B → tvrdé Y.",
      },
      { text: "nábitek", ok: false, hint: "„nábytek“ má tvrdé Y." },
      { text: "příbytek", ok: false, hint: "„příbytek“ je celé obydlí." },
    ],
  },
  {
    question:
      "Jak říkáme člověku, který v nějakém domě nebo městě trvale žije?",
    options: [
      {
        text: "obyvatel",
        ok: true,
        explain: "„obyvatel“ je vyjmenované slovo po B → tvrdé Y.",
      },
      { text: "obivatel", ok: false, hint: "„obyvatel“ má tvrdé Y." },
      { text: "býk", ok: false, hint: "„býk“ je zvíře." },
    ],
  },
  {
    question: "Jak nazýváme dům nebo byt, ve kterém někdo bydlí?",
    options: [
      {
        text: "příbytek",
        ok: true,
        explain: "„příbytek“ souvisí s BYDLIT → tvrdé Y.",
      },
      { text: "příbitek", ok: false, hint: "„příbytek“ má tvrdé Y." },
      { text: "bidlo", ok: false, hint: "„bidlo“ je tyč pro slepice." },
    ],
  },
];

const r5Sets = Array.from({ length: 10 }, (_, setIdx) => [
  r5MasterPool[(setIdx + 0) % r5MasterPool.length],
  r5MasterPool[(setIdx + 1) % r5MasterPool.length],
  r5MasterPool[(setIdx + 2) % r5MasterPool.length],
  r5MasterPool[(setIdx + 3) % r5MasterPool.length],
]);

function loadR5(setIdx = currentSet[5]) {
  currentSet[5] = setIdx;
  renderSetSelector(5);
  const container = document.getElementById("r5-scale-container");
  const fb = document.getElementById("r5-feedback");
  const nextBtn = document.getElementById("btn-next-r5");
  if (!container) return;
  if (nextBtn) {
    nextBtn.style.display = "none";
    nextBtn.onclick = () => selectRoomSet(5, (setIdx + 1) % TOTAL_SETS);
    nextBtn.innerText = `➔ Další sada (Sada ${((setIdx + 1) % TOTAL_SETS) + 1})`;
  }
  if (fb)
    fb.innerHTML = `Sada ${setIdx + 1}: Vyber správnou odpověď a vyvaž misky vah!`;

  const riddles =
    setIdx === 10
      ? [...r5MasterPool].sort(() => Math.random() - 0.5).slice(0, 4)
      : r5Sets[setIdx];
  let idx = 0;
  let balanced = false;
  let tiltAngle = -11;
  let pickedWord = "???";
  let lastExplanation = "";

  function renderSvgScale(angle, isBalanced, leftWord, rightWord) {
    return `
      <svg viewBox="0 0 560 225" class="modern-scale-svg" aria-label="Rovnoramenná hradní váha">
        <defs>
          <linearGradient id="brassGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde68a" /><stop offset="45%" stop-color="#d97706" /><stop offset="100%" stop-color="#78350f" /></linearGradient>
          <linearGradient id="woodBase" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#854d27" /><stop offset="100%" stop-color="#451a03" /></linearGradient>
          <radialGradient id="weightBag" cx="40%" cy="35%" r="65%"><stop offset="0%" stop-color="#ffffff" /><stop offset="70%" stop-color="#fef3c7" /><stop offset="100%" stop-color="#e7d3a8" /></radialGradient>
          <filter id="scaleShadow" x="-15%" y="-15%" width="130%" height="130%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#000" flood-opacity="0.35"/></filter>
        </defs>
        <rect x="165" y="192" width="230" height="20" rx="10" fill="url(#woodBase)" stroke="#fbbf24" stroke-width="2" filter="url(#scaleShadow)" />
        <rect x="200" y="180" width="160" height="14" rx="7" fill="url(#brassGrad)" />
        <rect x="271" y="48" width="18" height="134" rx="8" fill="url(#brassGrad)" stroke="#78350f" stroke-width="1.5" />
        <circle cx="280" cy="40" r="13" fill="url(#brassGrad)" stroke="#fef3c7" stroke-width="2" />
        <polygon points="280,16 273,28 287,28" fill="${isBalanced ? "#22c55e" : "#f59e0b"}" />
        <g transform="translate(280, 60) rotate(${angle})" style="transition: transform 0.55s cubic-bezier(0.34, 1.56, 0.64, 1);">
          <rect x="-185" y="-6" width="370" height="12" rx="6" fill="url(#brassGrad)" stroke="#78350f" stroke-width="1.5" />
          <circle cx="0" cy="0" r="11" fill="#fef3c7" stroke="#b45309" stroke-width="3" />
          <g transform="translate(-165, 0) rotate(${-angle})" style="transition: transform 0.55s cubic-bezier(0.34, 1.56, 0.64, 1);">
            <line x1="0" y1="0" x2="-48" y2="72" stroke="#d97706" stroke-width="2.5" /><line x1="0" y1="0" x2="48" y2="72" stroke="#d97706" stroke-width="2.5" />
            <path d="M-36,70 C-44,40 -26,20 -12,20 L12,20 C26,20 44,40 36,70 Z" fill="url(#weightBag)" stroke="#b45309" stroke-width="2" filter="url(#scaleShadow)" />
            <text y="49" text-anchor="middle" font-size="13" font-weight="900" fill="#78350f">${leftWord}</text>
            <path d="M-56,72 Q0,88 56,72 Z" fill="url(#brassGrad)" stroke="#78350f" stroke-width="1.5" />
          </g>
          <g transform="translate(165, 0) rotate(${-angle})" style="transition: transform 0.55s cubic-bezier(0.34, 1.56, 0.64, 1);">
            <line x1="0" y1="0" x2="-48" y2="72" stroke="#d97706" stroke-width="2.5" /><line x1="0" y1="0" x2="48" y2="72" stroke="#d97706" stroke-width="2.5" />
            ${
              rightWord !== "???"
                ? `<path d="M-42,70 C-50,40 -30,20 -14,20 L14,20 C30,20 50,40 42,70 Z" fill="url(#weightBag)" stroke="${isBalanced ? "#16a34a" : "#dc2626"}" stroke-width="2.5" filter="url(#scaleShadow)" />
                   <text y="49" text-anchor="middle" font-size="12.5" font-weight="900" fill="${isBalanced ? "#14532d" : "#7f1d1d"}">${rightWord}</text>`
                : `<text y="58" text-anchor="middle" font-size="13.5" font-weight="800" fill="rgba(254,243,199,0.8)">Prázdná miska</text>`
            }
            <path d="M-56,72 Q0,88 56,72 Z" fill="url(#brassGrad)" stroke="#78350f" stroke-width="1.5" />
          </g>
        </g>
      </svg>
    `;
  }

  function pickSack(optIdx) {
    if (balanced) return;
    const r = riddles[idx];
    const opt = r.options[optIdx];
    pickedWord = opt.text;

    if (opt.ok) {
      tiltAngle = 0;
      balanced = true;
      lastExplanation = opt.explain;
      addStar(5);
      playSound("success");
      draw();
      if (idx === riddles.length - 1) {
        markSetCompleted(5, setIdx);
        if (fb)
          fb.innerHTML = `<span style='color:#fde047'>🎉 Celá Sada ${setIdx + 1} vyvážena!</span>`;
        if (nextBtn) nextBtn.style.display = "inline-block";
      } else if (fb) {
        fb.innerHTML =
          "<span style='color:#34d399'>⚖️ Váha je v rovnováze! (+1 ⭐)</span>";
      }
    } else {
      tiltAngle = 11;
      recordMistake(`váha (Sada ${setIdx + 1}): zvolil „${opt.text}“`);
      playSound("error");
      draw();
      if (fb)
        fb.innerHTML = `<span style='color:#f87171'>❌ ${opt.hint}</span>`;
    }
  }

  function nextRiddle() {
    idx++;
    balanced = false;
    tiltAngle = -11;
    pickedWord = "???";
    lastExplanation = "";
    draw();
  }

  function draw() {
    const r = riddles[idx];
    container.innerHTML = `
      <div class="scale-arena">
        <div class="scale-riddle-card">
          <div class="step-counter">Sada ${setIdx + 1} • Hádanka ${idx + 1} z ${riddles.length} ${balanced ? "• ⚖️ VYVÁŽENO!" : ""}</div>
          <p class="scale-riddle-text">${r.question}</p>
        </div>
        ${renderSvgScale(tiltAngle, balanced, `Hádanka ${idx + 1}`, pickedWord)}
        ${
          balanced
            ? `<div class="scale-answer-panel">
                 <div class="scale-answer-msg">✅ ${lastExplanation}</div>
                 ${idx < riddles.length - 1 ? `<button class="btn" style="padding: 9px 22px; font-size: 1rem;" onclick="window._scaleNext()">Další hádanka (${idx + 2} / ${riddles.length}) ➔</button>` : ""}
               </div>`
            : `<div class="scale-sacks-row">
                 ${r.options.map((o, i) => `<button class="flour-sack-btn" onclick="window._scalePick(${i})"><span class="sack-icon">⚖️</span><span class="sack-label">${o.text}</span></button>`).join("")}
               </div>`
        }
      </div>
    `;
  }

  window._scalePick = pickSack;
  window._scaleNext = nextRiddle;
  draw();
}
