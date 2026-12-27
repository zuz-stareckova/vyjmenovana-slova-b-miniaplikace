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

/* ================= 1. KOMNATA ZRCADEL (10 UNIKÁTNÍCH SAD PO 10 VĚTÁCH) ================= */
const r1Sets = [
  // SADA 1
  [
    {
      s: "V neděli chceme _______ všichni doma a hrát stolní hry.",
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
      s: "Tesař musel pevně _______ uvolněné prkno na mostě.",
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
  ],
  // SADA 2
  [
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
      s: "Včera _______ v lese klid a jen tichounce zpívali ptáci.",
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
      l: ["ODBÝJET", "(není vyjmenované slovo)"],
      r: ["ODBÍJET", "(tlouct, zvonit)"],
      c: "right",
      h: "Zvon tluče (odbíjí) – měkké Í (bít).",
    },
    {
      s: "V našem akváriu brzy _______ nové barevné rybičky.",
      l: ["PŘIBIDOU", "(příbuzné ke slovu BÝT)"],
      r: ["PŘIBYDOU", "(příbuzné ke slovu BÝT)"],
      c: "right",
      h: "Bude jich víc (od BÝT) – tvrdé Y (přibydou).",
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
  ],
  // SADA 3
  [
    {
      s: "Panovníci v minulosti dokázali _______ mnoho nových zemí.",
      l: ["DOBÝT", "(získat)"],
      r: ["DOBÍT", "(ubít, utlouct)"],
      c: "left",
      h: "Získat něco úsilím – tvrdé Ý (dobýt).",
    },
    {
      s: "Hodiny právě začaly _______ půlnoc.",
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
      s: "Začíná to _______ velká nuda.",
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
  ],
  // SADA 4
  [
    {
      s: "Nechci se _______ s mladším bratrem o poslední kousek dortu.",
      l: ["BÝT", "(existovat)"],
      r: ["BÍT", "(tlouct se, prát se)"],
      c: "right",
      h: "Prát se/tlouct se = bít (měkké Í).",
    },
    {
      s: "Na půdě jsme našli staré dřevěné _______ pro holuby.",
      l: ["BYDLO", "(obydlí)"],
      r: ["BIDLO", "(tyč pro ptáky)"],
      c: "right",
      h: "Tyč pro ptáky = bidlo (měkké I).",
    },
    {
      s: "Malíř natřel plot zářivou _______ barvou.",
      l: ["BÝLOU", "(plevel)"],
      r: ["BÍLOU", "(barva sněhu)"],
      c: "right",
      h: "Barva = bílá (měkké Í).",
    },
    {
      s: "Horníci museli hluboko pod zemí _______ vzácnou rudu.",
      l: ["DOBÝVAT", "(těžit, získávat)"],
      r: ["DOBÍJET", "(doplňovat energii)"],
      c: "left",
      h: "Získávat/těžit = dobývat (tvrdé Ý).",
    },
    {
      s: "Nezapomeň si na výlet _______ čelovku i powerbanku.",
      l: ["NABÝT", "(získat)"],
      r: ["NABÍT", "(doplnit energii)"],
      c: "right",
      h: "Doplnit energii = nabít (měkké Í).",
    },
    {
      s: "Zítra by mělo _______ hezky a svítit sluníčko.",
      l: ["BÝT", "(nastat, existovat)"],
      r: ["BÍT", "(tlouct)"],
      c: "left",
      h: "Vyjmenované slovo BÝT – tvrdé Ý.",
    },
    {
      s: "V záhonu musíme vytrhat všechno zelené _______.",
      l: ["BÝLÍ", "(plevel)"],
      r: ["BÍLÍ", "(barva)"],
      c: "left",
      h: "Plevel = býlí (tvrdé Ý).",
    },
    {
      s: "Dělník začal _______ ceduli na dřevěný kůl.",
      l: ["PŘIBÍJET", "(tlouct hřebíkem)"],
      r: ["PŘIBÝVAT", "(zvětšovat se)"],
      c: "left",
      h: "Připevňovat hřebíkem = přibíjet (měkké Í).",
    },
    {
      s: "Když si _______ jistý, mohl ses zeptata paní učitelky.",
      l: ["NEBYL", "(existovat)"],
      r: ["NEBIL", "(tlouct)"],
      c: "left",
      h: "Vyjmenované slovo BÝT – tvrdé Ý.",
    },
    {
      s: "Po dešti nám na zahradě začaly _______ žížaly.",
      l: ["PŘIBÍVAT", "(tlouct)"],
      r: ["PŘIBÝVAT", "(je jich víc)"],
      c: "right",
      h: "Zvětšuje se množství = přibývat (tvrdé Ý).",
    },
  ],
  // SADA 5
  [
    {
      s: "Stará babička vzpomínala na své skromné _______.",
      l: ["BYDLO", "(živobytí, domov)"],
      r: ["BIDLO", "(tyč)"],
      c: "left",
      h: "Domov/živobytí = bydlo (tvrdé Y).",
    },
    {
      s: "Slyšel jsi, jak věžní hodiny _______ půlnoc?",
      l: ["ODBILY", "(oznamovaly čas)"],
      r: ["ODBYLY", "(odflákly)"],
      c: "left",
      h: "Hodiny odbíjejí/tloukou = odbily (měkké I).",
    },
    {
      s: "Kluk si _______ ošklivě koleno, když spadl z kola.",
      l: ["ROZBIL", "(poranil, poničil)"],
      r: ["ROZBYL", "(existoval)"],
      c: "left",
      h: "Poničil/tloukl = rozbil (měkké I).",
    },
    {
      s: "Po dlouhém pátrání _______ Petr odvahu a zeptal se na cestu.",
      l: ["NABYL", "(získal)"],
      r: ["NABIL", "(doplnil)"],
      c: "left",
      h: "Získat něco = nabýt (tvrdé Y).",
    },
    {
      s: "Na louce se pásla stáda a kolem kvetly _______ kopretiny.",
      l: ["BÍLÉ", "(barva)"],
      r: ["BÝLÉ", "(plevel)"],
      c: "left",
      h: "Barva = bílé (měkké Í).",
    },
    {
      s: "Aby buben vydával zvuk, musíš do něj _______ paličkami.",
      l: ["BÝT", "(existovat)"],
      r: ["BÍT", "(tlouct)"],
      c: "right",
      h: "Tlouct do bubnu = bít (měkké Í).",
    },
    {
      s: "Včera u nás na návštěvě _______ strýc z Brna.",
      l: ["BYL", "(nacházel se)"],
      r: ["BIL", "(tloukl)"],
      c: "left",
      h: "Nacházel se = byl (tvrdé Y).",
    },
    {
      s: "Truhlář musel _______ spodní lištu u staré skříně.",
      l: ["PŘIBÍT", "(hřebíkem)"],
      r: ["PŘIBÝT", "(přidat množství)"],
      c: "left",
      h: "Upevnit hřebíkem = přibít (měkké Í).",
    },
    {
      s: "Dva kocouři se začali _______ o místo na sluníčku.",
      l: ["BÝT", "(existovat)"],
      r: ["BÍT", "(prát se)"],
      c: "right",
      h: "Prát se = bít (měkké Í).",
    },
    {
      s: "V obchodě nám přes vánoce _______ noví zákazníci.",
      l: ["PŘIBYLI", "(přišli navíc)"],
      r: ["PŘIBILI", "(hřebíkem)"],
      c: "left",
      h: "Zvětšil se počet = přibyli (tvrdé Y).",
    },
  ],
  // SADA 6
  [
    {
      s: "Když sluníčko zapadlo, začal na horách _______ mráz.",
      l: ["BÝT", "(nastat)"],
      r: ["BÍT", "(tlouct)"],
      c: "left",
      h: "Vyjmenované slovo BÝT – tvrdé Ý.",
    },
    {
      s: "Vojáci se snažili _______ nepřátelský tábor před úsvitem.",
      l: ["DOBÝT", "(získat)"],
      r: ["DOBÍT", "(nabít baterii)"],
      c: "left",
      h: "Získat bojem = dobýt (tvrdé Ý).",
    },
    {
      s: "Tatínek musel nejdříve _______ baterii do svítilny.",
      l: ["NABÝT", "(získat)"],
      r: ["NABÍT", "(doplnit energii)"],
      c: "right",
      h: "Doplnit energii = nabít (měkké Í).",
    },
    {
      s: "Královský sál byl vyzdoben zářivě _______ závěsy.",
      l: ["BÍLÝMI", "(barva)"],
      r: ["BÝLÝMI", "(plevel)"],
      c: "left",
      h: "Barva = bílými (měkké Í).",
    },
    {
      s: "U plotu rostlo vysoké _______ až do pasu.",
      l: ["BÝLÍ", "(plevel)"],
      r: ["BÍLÍ", "(barva)"],
      c: "left",
      h: "Plevel = býlí (tvrdé Ý).",
    },
    {
      s: "Papoušek si sedl na dřevěné _______ a začal si čistit peří.",
      l: ["BYDLO", "(domov)"],
      r: ["BIDLO", "(tyč pro ptáky)"],
      c: "right",
      h: "Tyč, na které ptáci sedí = bidlo (měkké I).",
    },
    {
      s: "Nikdy bys neměl _______ svého kamaráda v nouzi.",
      l: ["ODBÝT", "(odfláknout, odbýt ho)"],
      r: ["ODBÍT", "(odzvonit)"],
      c: "left",
      h: "Odbýt někoho nedbale = tvrdé Ý.",
    },
    {
      s: "Na hodině tělocviku nám začalo srdce rychleji _______.",
      l: ["BÝT", "(existovat)"],
      r: ["BÍT", "(tlouct)"],
      c: "right",
      h: "Srdce bije = měkké Í.",
    },
    {
      s: "V našem domě _______ vždycky veselo, když přijede babička.",
      l: ["BÝVÁ", "(často je)"],
      r: ["BÍVÁ", "(nesprávný tvar)"],
      c: "left",
      h: "Bývat = být opakovaně, píšeme tvrdé Ý.",
    },
    {
      s: "Chci _______ na prázdniny do hor s celou rodinou.",
      l: ["BÝT", "(pobývat)"],
      r: ["BÍT", "(tlouct)"],
      c: "left",
      h: "Pobývat = být (tvrdé Ý).",
    },
  ],
  // SADA 7
  [
    {
      s: "Dědeček musel na zahradě _______ rozbitý plot.",
      l: ["PŘIBÍT", "(hřebíkem)"],
      r: ["PŘIBÝT", "(zvětšit počet)"],
      c: "left",
      h: "Připevnit hřebíkem = přibít (měkké Í).",
    },
    {
      s: "Každý měsíc nám v prasátku _______ nějaké koruny.",
      l: ["PŘIBÝVAJÍ", "(zvětšuje se počet)"],
      r: ["PŘIBÍJEJÍ", "(hřebíkem)"],
      c: "left",
      h: "Je jich víc = přibývají (tvrdé Y).",
    },
    {
      s: "Včera jsem _______ u babičky a pomáhal s úklidem.",
      l: ["BYL", "(nacházel se)"],
      r: ["BIL", "(tloukl)"],
      c: "left",
      h: "Nacházel se = byl (tvrdé Y).",
    },
    {
      s: "Malý chlapec byl velmi _______ a všiml si každého detailu.",
      l: ["BYSTRÝ", "(chytrý, vnímavý)"],
      r: ["BISTRÝ", "(nesprávný tvar)"],
      c: "left",
      h: "Bystrý = chytrý, pohotový. Píšeme tvrdé Ý.",
    },
    {
      s: "Zámecký pán nechtěl _______ svou práci nedbale.",
      l: ["ODBÝT", "(odfláknout)"],
      r: ["ODBÍT", "(odzvonit)"],
      c: "left",
      h: "Odfláknout = odbýt (tvrdé Ý).",
    },
    {
      s: "Na pastvině se klidně pásla hnědá _______.",
      l: ["KOBYLA", "(samice koně)"],
      r: ["KOBILA", "(nesprávný tvar)"],
      c: "left",
      h: "Kobyla = samice koně. Píšeme tvrdé Y.",
    },
    {
      s: "U cesty se leskl _______ kámen jako sníh.",
      l: ["BÝLÝ", "(plevel)"],
      r: ["BÍLÝ", "(barva)"],
      c: "right",
      h: "Barva = bílý (měkké Í).",
    },
    {
      s: "Královské vojsko se vydalo _______ ztracenou zemi.",
      l: ["DOBÝT", "(získat)"],
      r: ["DOBÍT", "(doplnit baterii)"],
      c: "left",
      h: "Získat bojem = dobýt (tvrdé Ý).",
    },
    {
      s: "Před odjezdem si ještě musím _______ baterii v tabletu.",
      l: ["DOBÝT", "(získat)"],
      r: ["DOBÍT", "(doplnit energii)"],
      c: "right",
      h: "Doplnit energii = dobít (měkké Í).",
    },
    {
      s: "Na jaře nám v parku _______ spoustu nových laviček.",
      l: ["PŘIBYLO", "(je jich víc)"],
      r: ["PŘIBILO", "(hřebíkem)"],
      c: "left",
      h: "Zvětšil se počet = přibylo (tvrdé Y).",
    },
  ],
  // SADA 8
  [
    {
      s: "Na pastvině se pásl mohutný _______.",
      l: ["BÝK", "(samec skotu)"],
      r: ["BÍK", "(nesprávný tvar)"],
      c: "left",
      h: "Býk = samec skotu. Píšeme tvrdé Ý.",
    },
    {
      s: "Na poli jsme viděli růst jen husté zelené _______.",
      l: ["BÝLÍ", "(plevel)"],
      r: ["BÍLÍ", "(barva)"],
      c: "left",
      h: "Plevel = býlí (tvrdé Ý).",
    },
    {
      s: "Chlapec dokázal tvrdým tréninkem _______ velkou sílu.",
      l: ["NABÝT", "(získat)"],
      r: ["NABÍT", "(doplnit)"],
      c: "left",
      h: "Získat = nabýt (tvrdé Ý).",
    },
    {
      s: "Lukáš si musel _______ novou baterku do foťáku.",
      l: ["NABÝT", "(získat)"],
      r: ["NABÍT", "(doplnit energii)"],
      c: "right",
      h: "Doplnit energii = nabít (měkké Í).",
    },
    {
      s: "U cesty rostl starý javor _______.",
      l: ["BABYKA", "(druh javoru)"],
      r: ["BABIKA", "(nesprávný tvar)"],
      c: "left",
      h: "Babyka = druh javoru. Píšeme tvrdé Y.",
    },
    {
      s: "Když si chceš _______ jistý, zkontroluj si výsledek.",
      l: ["BÝT", "(existovat)"],
      r: ["BÍT", "(tlouct)"],
      c: "left",
      h: "Vyjmenované slovo BÝT – tvrdé Ý.",
    },
    {
      s: "Kovář celý den silně _______ kladivem do podkovy.",
      l: ["BYL", "(existoval)"],
      r: ["BIL", "(tloukl)"],
      c: "right",
      h: "Tloukl = bil (měkké I).",
    },
    {
      s: "Všichni žáci musí _______ v osm hodin ve třídě.",
      l: ["BÝT", "(nacházet se)"],
      r: ["BÍT", "(tlouct)"],
      c: "left",
      h: "Nacházet se = být (tvrdé Ý).",
    },
    {
      s: "Poustevník si postavil skromný _______ v lese.",
      l: ["PŘÍBYTEK", "(obydlí)"],
      r: ["PŘÍBITEK", "(nesprávný tvar)"],
      c: "left",
      h: "Příbytek = obydlí, místo k bydlení. Píšeme tvrdé Y.",
    },
    {
      s: "Tatínek šel _______ novou jmenovku na dveře.",
      l: ["PŘIBÍT", "(hřebíkem)"],
      r: ["PŘIBÝT", "(přidat počet)"],
      c: "left",
      h: "Hřebíkem = přibít (měkké Í).",
    },
  ],
  // SADA 9
  [
    {
      s: "Po nemoci mu konečně začalo _______ nové energie.",
      l: ["PŘIBÝVAT", "(zvětšovat se)"],
      r: ["PŘIBÍJET", "(hřebíkem)"],
      c: "left",
      h: "Je jí víc = přibývat (tvrdé Y).",
    },
    {
      s: "Naše babička nikdy nechtěla _______ pečení vánočky.",
      l: ["ODBÝT", "(odfláknout)"],
      r: ["ODBÍT", "(odzvonit)"],
      c: "left",
      h: "Odfláknout = odbýt (tvrdé Ý).",
    },
    {
      s: "Každý _______ vesnice se zapojil do společného úklidu.",
      l: ["OBYVATEL", "(člověk, který někde žije)"],
      r: ["OBIVATEL", "(nesprávný tvar)"],
      c: "left",
      h: "Obyvatel = člověk, který někde bydlí. Píšeme tvrdé Y.",
    },
    {
      s: "Když jsem _______ malý, rád jsem si hrál na hřišti.",
      l: ["BYL", "(existoval)"],
      r: ["BIL", "(tloukl)"],
      c: "left",
      h: "Existoval = byl (tvrdé Y).",
    },
    {
      s: "Prudký déšť _______ do okenních tabulí celou noc.",
      l: ["BYL", "(existoval)"],
      r: ["BIL", "(tloukl)"],
      c: "right",
      h: "Tloukl = bil (měkké I).",
    },
    {
      s: "Rytíři se snažili _______ nedobytnou věž z kamene.",
      l: ["DOBÝT", "(získat)"],
      r: ["DOBÍT", "(nabít)"],
      c: "left",
      h: "Získat = dobýt (tvrdé Ý).",
    },
    {
      s: "Děda si v dílně dal _______ akumulátor do vrtačky.",
      l: ["DOBÝT", "(získat)"],
      r: ["DOBÍT", "(doplnit energii)"],
      c: "right",
      h: "Doplnit energii = dobít (měkké Í).",
    },
    {
      s: "Na louce se pásla stáda a kolem kvetlo _______.",
      l: ["BÝLÍ", "(plevel, rostliny)"],
      r: ["BÍLÍ", "(barva)"],
      c: "left",
      h: "Plevel/byliny = býlí (tvrdé Ý).",
    },
    {
      s: "Chtěl jsem si obléknout čistý _______ svetr.",
      l: ["BÝLÝ", "(plevel)"],
      r: ["BÍLÝ", "(barva)"],
      c: "right",
      h: "Barva = bílý (měkké Í).",
    },
    {
      s: "Ve volném čase chceme _______ hodně venku na vzduchu.",
      l: ["BÝT", "(pobývat)"],
      r: ["BÍT", "(tlouct)"],
      c: "left",
      h: "Pobývat = být (tvrdé Ý).",
    },
  ],
  // SADA 10
  [
    {
      s: "Papoušek vesele poskakoval po svém novém _______.",
      l: ["BYDLE", "(obydlí)"],
      r: ["BIDLE", "(tyč)"],
      c: "right",
      h: "Tyč pro ptáky = bidlo (měkké I).",
    },
    {
      s: "Při čtení encyklopedie můžeš _______ spoustu vědomostí.",
      l: ["NABÝT", "(získat)"],
      r: ["NABÍT", "(doplnit)"],
      c: "left",
      h: "Získat = nabýt (tvrdé Ý).",
    },
    {
      s: "Malá liška _______ se tiše plížila lesem a hledala potravu.",
      l: ["BYSTROUŠKA", "(liška) - vyjmenované slovo)"],
      r: ["BISTROUŠKA", "(nesprávný tvar)"],
      c: "left",
      h: "Bystrouška = vyjmenované slovo. Píšeme tvrdé Y po B.",
    },
    {
      s: "Dělníci museli _______ další desky na dřevěný plot.",
      l: ["PŘIBÍT", "(hřebíkem)"],
      r: ["PŘIBÝT", "(zvětšit počet)"],
      c: "left",
      h: "Hřebíkem = přibít (měkké Í).",
    },
    {
      s: "Počet účastníků na závodě začíná rychle _______.",
      l: ["PŘIBÍVAT", "(hřebíkem)"],
      r: ["PŘIBÝVAT", "(je jich víc)"],
      c: "right",
      h: "Je jich víc = přibývat (tvrdé Y).",
    },
    {
      s: "Při stavbě hradu se snažili _______ nic neopomenout.",
      l: ["ODBÝT", "(odfláknout)"],
      r: ["ODBÍT", "(odzvonit)"],
      c: "left",
      h: "Odfláknout = odbýt (tvrdé Ý).",
    },
    {
      s: "Zvon na kapličce přestal _______ přesně v šest hodin.",
      l: ["ODBÝVAT", "(flákat)"],
      r: ["ODBÍJET", "(oznamovat čas)"],
      c: "right",
      h: "Oznamovat čas = odbíjet (měkké Í).",
    },
    {
      s: "V zámeckém parku bylo celé odpoledne _______.",
      l: ["BÝT", "(existovat)"],
      r: ["BÍT", "(tlouct)"],
      c: "left",
      h: "Vyjmenované slovo BÝT – tvrdé Ý.",
    },
    {
      s: "Závodník cítil, jak mu srdce začíná silně _______.",
      l: ["BÝT", "(existovat)"],
      r: ["BÍT", "(tlouct)"],
      c: "right",
      h: "Srdce bije = měkké Í.",
    },
    {
      s: "Kolem cesty rostlo jen samé suché _______.",
      l: ["BÝLÍ", "(plevel)"],
      r: ["BÍLÍ", "(barva)"],
      c: "left",
      h: "Plevel = býlí (tvrdé Ý).",
    },
  ],
];

// Master pool pro 11. sadu (🎲 Náhodný výběr) – automaticky spojí všech 100 vět
const r1MasterPool = r1Sets.flat();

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

/* ================= 3. HRADNÍ BLUDIŠTĚ (10 UNIKÁTNÍCH SAD PO 6 KROCÍCH = 60 DVOJIC) ================= */
const r3Sets = [
  // SADA 1
  [
    {
      good: {
        label: "Naši bývalí sousedé se odstěhovali do nového bytu.",
        hint: "„bývalí“ (BÝT) i „bytu“ (BYT) mají tvrdé Y.",
      },
      bad: {
        label: "Babička se včera přestěhovala ze svého starého bitu.",
        hint: "Chyba! Slovo „bytu“ je vyjmenované slovo.",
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
  ],
  // SADA 2
  [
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
  ],
  // SADA 3
  [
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
  ],
  // SADA 4
  [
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
    {
      good: {
        label: "Včera jsme v obchodě vybírali novou postel a nábytek.",
        hint: "„nábytek“ → tvrdé Y.",
      },
      bad: {
        label: "Do nového pokoje jsme nastěhovali bílý nábitek.",
        hint: "Chyba! „nábytek“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Naše kočka má bystré oči a vidí i ve tmě.",
        hint: "„bystré“ (BYSTRÝ) → tvrdé Y.",
      },
      bad: {
        label: "Sova je známá jako velmi bistrý noční lovec.",
        hint: "Chyba! „bystrý“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Myslivec opatrně nabil svou starou pušku.",
        hint: "Vložit náboj = „nabil“ → měkké I.",
      },
      bad: {
        label: "Lovec musel před výpravou nabýt zbraň.",
        hint: "Chyba! Vložit náboj = „nabít“ (měkké Í).",
      },
    },
    {
      good: {
        label: "Včelí úl byl plný pilného hmyzu.",
        hint: "„byl“ (existoval) → tvrdé Y.",
      },
      bad: {
        label: "Na zahradě včera bil velký klid.",
        hint: "Chyba! Nacházel se = „byl“ (tvrdé Y).",
      },
    },
  ],
  // SADA 5
  [
    {
      good: {
        label: "Býložravci se živí výhradně trávou a listím.",
        hint: "Souvisí s BYLINA / BÝLÍ → tvrdé Ý.",
      },
      bad: {
        label: "Jelen i srnec patří mezi známé bíložravce.",
        hint: "Chyba! „býložravce“ má tvrdé Ý.",
      },
    },
    {
      good: {
        label: "Nesmíš odbýt svůj domácí úkol jen tak narychlo.",
        hint: "Odfláknout = „odbýt“ → tvrdé Ý.",
      },
      bad: {
        label: "Žák chtěl úkol rychle odbít a utéct ven.",
        hint: "Chyba! Udělat nedbale = „odbýt“ (tvrdé Ý).",
      },
    },
    {
      good: {
        label: "Na věži odbily hodiny přesně pátou.",
        hint: "Oznamovat čas = „odbily“ → měkké I.",
      },
      bad: {
        label: "Orloj v poledne hlasitě od byl dvanáctkrát.",
        hint: "Chyba! Hodiny odbíjejí = „odbily“ (měkké I).",
      },
    },
    {
      good: {
        label: "Tesař přibil na plot novou dřevěnou laťku.",
        hint: "Připevnit hřebíkem = „přibil“ → měkké I.",
      },
      bad: {
        label: "Děda chtěl na zeď přibýt rodinný obraz.",
        hint: "Chyba! Připevnit hřebíkem = „přibít“ (měkké Í).",
      },
    },
    {
      good: {
        label: "V knihovně nám přibyly nové pohádkové knihy.",
        hint: "Zvětšit množství = „přibyly“ → tvrdé Y.",
      },
      bad: {
        label: "Do třídy nám včera přibili dva noví žáci.",
        hint: "Chyba! Je jich víc = „přibyli“ (tvrdé Y).",
      },
    },
    {
      good: {
        label: "Včelař si postavil dřevěný příbytek na kraji lesa.",
        hint: "„příbytek“ → tvrdé Y.",
      },
      bad: {
        label: "Králík měl na zahradě nový příbitek.",
        hint: "Chyba! „příbytek“ má tvrdé Y.",
      },
    },
  ],
  // SADA 6
  [
    {
      good: {
        label: "Zámecké sklepení bylo plné starého harampádí.",
        hint: "„bylo“ (existovalo) → tvrdé Y.",
      },
      bad: {
        label: "V noci v parku bilo úplné ticho.",
        hint: "Chyba! Existovalo = „bylo“ (tvrdé Y).",
      },
    },
    {
      good: {
        label: "Ptačí budka i bidýlko byly připraveny na jaro.",
        hint: "Tyč pro ptáky = „bidýlko“ → měkké I.",
      },
      bad: {
        label: "Kanárek seděl spokojeně na dřevěném bydýlku.",
        hint: "Chyba! „bidýlko“ má měkké I.",
      },
    },
    {
      good: {
        label: "Srdce mi bilo radostí z vyhrané soutěže.",
        hint: "Srdce tluče = „bilo“ → měkké I.",
      },
      bad: {
        label: "Po běhu mi srdce bylo jako zvon.",
        hint: "Chyba! Srdce tluče = „bilo“ (měkké I).",
      },
    },
    {
      good: {
        label: "V našem bytě máme nové bydliště od ledna.",
        hint: "„bytě“ i „bydliště“ → tvrdé Y.",
      },
      bad: {
        label: "Na úřadě jsme nahlásili změnu bidliště.",
        hint: "Chyba! „bydliště“ (od BYDLIT) → tvrdé Y.",
      },
    },
    {
      good: {
        label: "Bylinný čaj s medem krásně voněl po celém domě.",
        hint: "„Bylinný“ (od BYLINA) → tvrdé Y.",
      },
      bad: {
        label: "Babička nám uvařila horký bilinný čaj.",
        hint: "Chyba! „bylinný“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Na obloze se objevila bílá holubice.",
        hint: "Barva „bílá“ → měkké Í.",
      },
      bad: {
        label: "Z komína stoupal hustý býlý kouř.",
        hint: "Chyba! Barva „bílý“ → měkké Í.",
      },
    },
  ],
  // SADA 7
  [
    {
      good: {
        label: "Nezapomeň si dobít baterii do fotoaparátu.",
        hint: "Doplnit energii = „dobít“ → měkké Í.",
      },
      bad: {
        label: "Musel jsem si před cestou dobýt vybitý mobil.",
        hint: "Chyba! Doplnit energii = „dobít“ (měkké Í).",
      },
    },
    {
      good: {
        label: "Rytíři se podařilo dobýt nepřátelskou tvrz.",
        hint: "Získat bojem = „dobýt“ → tvrdé Ý.",
      },
      bad: {
        label: "Vojsko dokázalo dobít vysokou věž.",
        hint: "Chyba! Získat bojem = „dobýt“ (tvrdé Ý).",
      },
    },
    {
      good: {
        label: "Dobytek se vracel navečer z pastvy domů.",
        hint: "„Dobytek“ → tvrdé Y.",
      },
      bad: {
        label: "Sedlák ráno vyhnal dobitek na louku.",
        hint: "Chyba! „dobytek“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Na hřišti byl vyhlášen neobyčejný závod.",
        hint: "„neobyčejný“ (od OBYČEJ) → tvrdé Y.",
      },
      bad: {
        label: "Zažili jsme včera neobyčajný a neobi-čejný den.",
        hint: "Chyba! „neobyčejný“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Na okně stál bílý porcelánový hrnek.",
        hint: "Barva „bílý“ → měkké Í.",
      },
      bad: {
        label: "Na stole ležel býlý ubrus s krajkou.",
        hint: "Chyba! Barva „bílý“ → měkké Í.",
      },
    },
    {
      good: {
        label: "U cesty se třpytila prudká horská bystřina.",
        hint: "„bystřina“ (od BYSTRÝ) → tvrdé Y.",
      },
      bad: {
        label: "Kolem chaty protékala čistá bistřina.",
        hint: "Chyba! „bystřina“ má tvrdé Y.",
      },
    },
  ],
  // SADA 8
  [
    {
      good: {
        label: "Všichni obyvatelé města se sešli na náměstí.",
        hint: "„obyvatelé“ → tvrdé Y.",
      },
      bad: {
        label: "Obivatelé naší ulice uspořádali slavnost.",
        hint: "Chyba! „obyvatelé“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Kovář bil silným kladivem do rozžhavené podkovy.",
        hint: "Tloukl = „bil“ → měkké I.",
      },
      bad: {
        label: "Dělník byl kladivem do velkého hřebíku.",
        hint: "Chyba! Tloukl = „bil“ (měkké I).",
      },
    },
    {
      good: {
        label: "Nábytkář nám vyrobil krásnou novou knihovnu.",
        hint: "„Nábytkář“ (od NÁBYTEK) → tvrdé Y.",
      },
      bad: {
        label: "Nábitek do dětského pokoje je ze dřeva.",
        hint: "Chyba! „nábytek“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "V ZOO jsme sledovali obrovského býka a krávu.",
        hint: "„býka“ (BÝK) → tvrdé Ý.",
      },
      bad: {
        label: "Na louce se pásl silný hnědý bík.",
        hint: "Chyba! „býk“ má tvrdé Ý.",
      },
    },
    {
      good: {
        label: "Naše babička má krásné a útulné bydlení.",
        hint: "„bydlení“ (od BYDLIT) → tvrdé Y.",
      },
      bad: {
        label: "Hledáme nové bidlení blízko lesa.",
        hint: "Chyba! „bydlení“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "U plotu jsme vytrhali všechno vysoké býlí.",
        hint: "Plevel = „býlí“ → tvrdé Ý.",
      },
      bad: {
        label: "Na zahradě po dešti rychle vyrostlo bílí.",
        hint: "Chyba! Plevel = „býlí“ (tvrdé Ý).",
      },
    },
  ],
  // SADA 9
  [
    {
      good: {
        label: "Na pastvině vesele poskakovalo malé hříbě kobyly.",
        hint: "„kobyly“ (KOBYLA) → tvrdé Y.",
      },
      bad: {
        label: "Majitel stáje čistil srst své kobile.",
        hint: "Chyba! „kobyle“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Bizon je mohutný severoamerický savec.",
        hint: "„Bizon“ je cizí slovo s měkkým I.",
      },
      bad: {
        label: "Ve filmu jsme viděli stádo divokých býzonů.",
        hint: "Chyba! „bizon“ má měkké I.",
      },
    },
    {
      good: {
        label: "Chlapec se snažil nabýt větší sebevědomí.",
        hint: "Získat = „nabýt“ → tvrdé Ý.",
      },
      bad: {
        label: "Cvičením můžeš nabít lepší kondici.",
        hint: "Chyba! Získat = „nabýt“ (tvrdé Ý).",
      },
    },
    {
      good: {
        label: "Myslivec musel před výstřelem rychle nabít.",
        hint: "Vložit náboj = „nabít“ → měkké Í.",
      },
      bad: {
        label: "Služba šla nabýt prázdnou baterku.",
        hint: "Chyba! Doplnit = „nabít“ (měkké Í).",
      },
    },
    {
      good: {
        label: "Bystré lišce se podařilo uniknout psům.",
        hint: "„Bystré“ (BYSTRÝ) → tvrdé Y.",
      },
      bad: {
        label: "Bistrý zajíc přeskočil hluboký příkop.",
        hint: "Chyba! „bystrý“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Obyvatelstvo naší vesnice je velmi přátelské.",
        hint: "„Obyvatelstvo“ → tvrdé Y.",
      },
      bad: {
        label: "Obivatelstvo města oslavovalo nový rok.",
        hint: "Chyba! „obyvatelstvo“ má tvrdé Y.",
      },
    },
  ],
  // SADA 10
  [
    {
      good: {
        label: "V novém domě si musíme ještě zařídit byt.",
        hint: "„byt“ → tvrdé Y.",
      },
      bad: {
        label: "Teta prodává svůj starý bit v centru.",
        hint: "Chyba! „byt“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Byl to opravdu neobyčejně krásný zážitek.",
        hint: "„Byl“ i „neobyčejně“ → tvrdé Y.",
      },
      bad: {
        label: "Měli jsme neobi-čejný a krásný výlet.",
        hint: "Chyba! „neobyčejně“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "Kočí měl v ruce dlouhý kožený bič.",
        hint: "„bič“ → měkké I.",
      },
      bad: {
        label: "Na vozíku ležel starý pletený byč.",
        hint: "Chyba! „bič“ má měkké I.",
      },
    },
    {
      good: {
        label: "Na bidle v kurníku spalo pět slepic.",
        hint: "Tyč pro slepice = „bidlo“ → měkké I.",
      },
      bad: {
        label: "Kohout ráno zakokrhal ze svého bydla.",
        hint: "Chyba! „bidlo“ má měkké I.",
      },
    },
    {
      good: {
        label: "Babička si z procházky přinesla léčivé bylinky.",
        hint: "„bylinky“ (BYLINA) → tvrdé Y.",
      },
      bad: {
        label: "Sušíme doma mátu a jiné bilinky.",
        hint: "Chyba! „bylinky“ má tvrdé Y.",
      },
    },
    {
      good: {
        label: "V zimě nám na zahradě přibylo hodně sněhu.",
        hint: "Zvětšit množství = „přibylo“ → tvrdé Y.",
      },
      bad: {
        label: "Po nočním dešti v sudu přibilo vody.",
        hint: "Chyba! Je jí víc = „přibylo“ (tvrdé Y).",
      },
    },
  ],
];

// Master pool pro 11. sadu (🎲 Náhodný výběr) – automaticky spojí všech 60 unikátních dvojic
const r3MasterPool = r3Sets.flat();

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

//* ================= 4. DETEKTIVNÍ LUPA (10 UNIKÁTNÍCH SAD PO 4 DOPISECH = 40 DOPISŮ) ================= */
function mkLetter(title, text) {
  return {
    title,
    tokens: text
      .trim()
      .split(/\s+/)
      .map((w) => {
        if (w.includes("|")) {
          const [bad, fix] = w.split("|");
          return { t: bad, err: true, fix };
        }
        return { t: w, err: false };
      }),
  };
}

const r4Sets = [
  // SADA 1 (4 unikátní dopisy)
  [
    mkLetter(
      "Zpráva z nového bytu",
      "Milí detektivové, bydlím teď v novém bitě.|bytě. Na louce mám bílého bíka|býka a na zahradě sbírám léčivé biliny.|byliny.",
    ),
    mkLetter(
      "Hlášení ze statku",
      "Dnes ráno jsme opravili dubový nábytek. Slepice seděly na bydle,|bidle, zatímco bistrý|bystrý pes hlídal statek. U cesty stála stará kobila.|kobyla.",
    ),
    mkLetter(
      "Tajná zpráva z výpravy",
      "Včera jsme šli kolem bistřiny|bystřiny a pozorovali luční kobilku.|kobylku. V lese rostlo husté bílí|býlí a hodiny odbily poledne.",
    ),
    mkLetter(
      "Dopis z hradní věže",
      "Rytíř chtěl dobít|dobýt kamennou pevnost, ale obivatelé|obyvatelé hradu zavřeli bránu. Strážný si musel nabýt|nabít svou lucernu.",
    ),
  ],
  // SADA 2 (4 unikátní dopisy)
  [
    mkLetter(
      "Pozdrav z prázdnin",
      "Naši bívalí|bývalí spolužáci přijeli na návštěvu. Uvařili jsme voňavý bilinkový|bylinkový čaj a ukázali jim náš útulný příbitek.|příbytek.",
    ),
    mkLetter(
      "Záhada starého truhláře",
      "Truhlář vyrobil krásný nábitek|nábytek pro nové obivatele|obyvatele domu. Pomohl mu s tím i jeho bistrý|bystrý učeň.",
    ),
    mkLetter(
      "Zápis ze ZOO",
      "V ZOO jsme viděli bílého papouška sedět na bydle.|bidle. Vedle v ohradě byl obrovský býzon|bizon a mladý bíček.|býček.",
    ),
    mkLetter(
      "Dobrodružství na louce",
      "Na pastvině se klidně pásl domácí dobitek.|dobytek. Děti slyšely bystrou říčku a dodržovaly starý običej.|obyčej. Chtěly tam bít|být celý den.",
    ),
  ],
  // SADA 3 (4 unikátní dopisy)
  [
    mkLetter(
      "Dopis od babičky",
      "Milé děti, v našem starém bidlišti|bydlišti je krásné jaro. Nasbírala jsem bílý květ a vytrhala bílí.|býlí. Přijeďte si nabít|nabýt nové síly.",
    ),
    mkLetter(
      "Královské poselství",
      "Král nařídil, že každý rytíř musí přibýt|přibít novou podkovu ke dveřím hradní stáje. Nesmíte práci odbít|odbýt ledabyle a na slavnost přiveďte i svou kobilu.|kobylu.",
    ),
    mkLetter(
      "Zpráva z myslivny",
      "Myslivec si musel nabýt|nabít pušku a vyrazil do lesa. U potoka viděl býložravce, kteří spásali mladé bílí.|býlí. V dálce hlasitě bila|byla sova.",
    ),
    mkLetter(
      "Vzkaz z tábora",
      "Včera večer v táboře bil|byl velký táborák. Zpívali jsme u ohně a náš bistrý|bystrý vedoucí nám vyprávěl o tom, jak chtěl rytíř dobít|dobýt hrad.",
    ),
  ],
  // SADA 4 (4 unikátní dopisy)
  [
    mkLetter(
      "Dopis z koňské stáje",
      "Naše hnědá kobila|kobyla má malé hříbě. Ráno jsme vyčistili její příbitek|příbytek a doplnili čerstvou vodu. V kurníku pak slepice seskočily z bydla.|bidla.",
    ),
    mkLetter(
      "Záhada na půdě",
      "Na půdě jsme našli starý dřevěný nábitek.|nábytek. Byl tam i starý kožený byč|bič a zaprášená kniha o tom, jak žili obivatelé|obyvatelé hradu.",
    ),
    mkLetter(
      "Hlášení z knihovny",
      "Do knihovny nám včera přibili|přibyli nové knihy. Čtením můžeš nabít|nabýt spoustu znalostí. Jeden příběh vyprávěl o bílém bíkovi.|býkovi.",
    ),
    mkLetter(
      "Zápis ze školního výletu",
      "Když jsme šli kolem horské bistřiny,|bystřiny, viděli jsme bílý kámen. Naši spolužáci tam chtěli bít|být až do večera a pozorovat luční kobilku.|kobylku.",
    ),
  ],
  // SADA 5 (4 unikátní dopisy)
  [
    mkLetter(
      "Dopis z města",
      "Koupili jsme si nový bit|byt v centru města. Naši noví obivatelé|obyvatelé v domě jsou moc milí. Dodržujeme starý običej|obyčej a zdravíme se na schodech.",
    ),
    mkLetter(
      "Zpráva od kováře",
      "Starý kovář celý den byl|bil kladivem do podkovy. Jeho bistrý|bystrý pomocník mu přinášel uhlí. Kůň pak vypadal jako bílý a silný býk.",
    ),
    mkLetter(
      "Zápis z botanické zahrady",
      "V zahradě kvetly léčivé biliny|byliny a voněla máta. Na záhonu ale rostlo i ošklivé bílí.|býlí. Zahradník musel vzít motyku a práci nechtěl odbít.|odbýt.",
    ),
    mkLetter(
      "Tajný list z hradu",
      "Zámecký orloj v poledne odbyl|odbil dvanáctkrát. V podhradí se pásl dobitek|dobytek a královští vojáci se chystali dobít|dobýt nepřátelskou věž.",
    ),
  ],
  // SADA 6 (4 unikátní dopisy)
  [
    mkLetter(
      "Pozdrav z hor",
      "V horách teče ledová bistřina.|bystřina. V noci tam bilo|bylo velké ticho a nad chatou svítily hvězdy. Ráno jsme si museli nabýt|nabít čelovky na další cestu.",
    ),
    mkLetter(
      "Hlášení z farmy",
      "Na farmě jsme ráno krmili dobitek.|dobytek. Mladý bíček|býček v ohradě hlasitě bučel. Slepice se vyhřívaly na sluníčku a pak si sedly na bydlo.|bidlo.",
    ),
    mkLetter(
      "Dopis ze školy",
      "Paní učitelka říkala, že nesmíme odbít|odbýt domácí úkoly. Když budeme pilní, můžeme nabít|nabýt nových vědomostí. Musíme prostě bít|být pozorní.",
    ),
    mkLetter(
      "Příběh o rytíři",
      "Odvážný rytíř chtěl dobít|dobýt kamennou pevnost. Jel na silném koni, kterého poháněl koženým byčem.|bičem. Nakonec se stal váženým obivatelem|obyvatelem království.",
    ),
  ],
  // SADA 7 (4 unikátní dopisy)
  [
    mkLetter(
      "Vzkaz z dílny",
      "Tatínek musel na zahradě přibít|přibýt uvolněné prkno na plotě. V domě pak opravil starý nábitek.|nábytek. Byl to opravdu neobyčajný|neobyčejný kus práce.",
    ),
    mkLetter(
      "Zpráva od včelaře",
      "Kolem včelích úlů rostly léčivé biliny.|byliny. Včelařův bistrý|bystrý pes hlídal celý sad. Na podzim včelař uklidil dřevěný příbitek|příbytek pro včely.",
    ),
    mkLetter(
      "Zápis z procházky",
      "V lese jsme našli staré bidliště|bydliště lesních skřítků. Kolem cesty bujelo husté bílí|býlí a v trávě poskakovala zelená kobilka.|kobylka.",
    ),
    mkLetter(
      "Dopis od tety",
      "V našem novém bitě|bytě je krásně teplo. Naši bívalí|bývalí sousedé nás pozvali na čaj. Připravili voňavý bilinkový|bylinkový nápoj.",
    ),
  ],
  // SADA 8 (4 unikátní dopisy)
  [
    mkLetter(
      "Zpráva z prérie",
      "Po nekonečné prérii se proháněl obrovský býzon.|bizon. Indiáni ho lovili s velkou odvahou, protože museli bít|být velmi rychlí. Jejich obidli|obydlí byla postavená z kůží.",
    ),
    mkLetter(
      "Hlášení z kurníku",
      "V noci se v kurníku zlomilo dřevěné bydlo.|bidlo. Ráno to musel dědeček hned přibít|přibýt hřebíkem. Kohout pak vesele zakokrhal na celý dobitek.|dobytek.",
    ),
    mkLetter(
      "Zápis z výletu",
      "Když jsme jeli na výlet, museli jsme si dobýt|dobít baterii v mobilu. Na obloze bily|byly bílé mraky a v údolí šuměla horská bistřina.|bystřina.",
    ),
    mkLetter(
      "Královský dekret",
      "Všichni obivatelé|obyvatelé města musí dodržovat starý običej.|obyčej. Na náměstí se nesmí nikdo bít|být s ostatními bez důvodu.",
    ),
  ],
  // SADA 9 (4 unikátní dopisy)
  [
    mkLetter(
      "Dopis ze statku",
      "Na louce se pásly dvě strakaté kobili.|kobyly. Vedle nich stál silný bík|býk a v dálce bylo vidět jejich dřevěné obidli.|obydlí.",
    ),
    mkLetter(
      "Vzkaz od kamaráda",
      "Včera u nás bil|byl můj nejlepší kamarád. Hráli jsme stolní hry a nesměli jsme odbít|odbýt pravidla. Nakonec mi srdce bilo radostí, když jsem vyhrál.",
    ),
    mkLetter(
      "Zápis z knihkupectví",
      "V našem obchodě nám každý měsíc přibili|přibyli nové knížky. Jedna je o tom, jak si děti zařídily tajný příbitek.|příbytek. Další vypráví o bistrém|bystrém detektivovi.",
    ),
    mkLetter(
      "Pozdrav z louky",
      "Sbírali jsme na louce léčivé bilinky.|bylinky. Museli jsme dávat pozor, abychom nevytrhli chráněné květiny místo bílí.|býlí. Domů jsme si přinesli krásnou bílý|bílý květ.",
    ),
  ],
  // SADA 10 (4 unikátní dopisy)
  [
    mkLetter(
      "Zpráva z věže",
      "Na hradní věži odbyli|odbily hodiny půlnoc. Strážný slyšel, jak dole v podhradí bučí dobitek.|dobytek. Pak si šel odpočinout do svého bitu.|bytu.",
    ),
    mkLetter(
      "Dopis od stolaře",
      "Vyrobil jsem krásný dubový nábitek.|nábytek. Zákazníci si ho odvezli na své nové bidliště.|bydliště. Doufám, že jim bude dobře sloužit a budou tam bít|být spokojení.",
    ),
    mkLetter(
      "Záhada v lese",
      "Myslivec šel po stopě, kterou zanechal divoký bík.|býk. Najednou uslyšel prudkou bistřinu.|bystřinu. Musel si ale nejdříve nabýt|nabít baterku do světla.",
    ),
    mkLetter(
      "Závěrečný list",
      "Všichni detektivové dokázali nabít|nabýt nové znalosti. Žádný úkol nechtěli odbít|odbýt a společně oslavili starý običej.|obyčej. Gratulujeme!",
    ),
  ],
];

// Master pool pro 11. sadu (🎲 Náhodný výběr) – automaticky spojí všech 40 unikátních dopisů
const r4LettersPool = r4Sets.flat();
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

/* ================= 5. HRADNÍ VÁHA MOUDROSTI (10 UNIKÁTNÍCH SAD PO 5 HÁDANKÁCH = 50 HÁDANEK) ================= */
const r5Sets = [
  // SADA 1
  [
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
  ],
  // SADA 2
  [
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
  ],
  // SADA 3
  [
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
    {
      question: "Které sloveso znamená „získat hrad nebo město bojem“?",
      options: [
        {
          text: "dobýt",
          ok: true,
          explain: "Získat bojem = „dobýt“ → tvrdé Ý.",
        },
        {
          text: "dobít",
          ok: false,
          hint: "„dobít“ znamená doplnit baterii nebo tlouct.",
        },
        {
          text: "odbýt",
          ok: false,
          hint: "„odbýt“ znamená udělat něco nedbale.",
        },
      ],
    },
    {
      question:
        "Které sloveso použiješ, když potřebuješ doplnit energii do mobilu?",
      options: [
        {
          text: "nabít",
          ok: true,
          explain: "Doplnit energii = „nabít“ → měkké Í.",
        },
        {
          text: "nabýt",
          ok: false,
          hint: "„nabýt“ znamená získat majetek nebo znalosti.",
        },
        {
          text: "přibýt",
          ok: false,
          hint: "„přibýt“ znamená zvětšit množství.",
        },
      ],
    },
    {
      question:
        "Jak se jmenuje drobný zelený skákající hmyz na louce (samička)?",
      options: [
        {
          text: "kobylka",
          ok: true,
          explain: "„kobylka“ souvisí s KOBYLA → tvrdé Y.",
        },
        { text: "kobilka", ok: false, hint: "„kobylka“ má tvrdé Y." },
        { text: "bizon", ok: false, hint: "„bizon“ je velký savec." },
      ],
    },
  ],
  // SADA 4
  [
    {
      question: "Které slovo znamená „udělat domácí úkol narychlo a nedbale“?",
      options: [
        {
          text: "odbýt",
          ok: true,
          explain: "Odfláknout práci = „odbýt“ → tvrdé Ý.",
        },
        {
          text: "odbít",
          ok: false,
          hint: "„odbít“ dělají hodiny, když oznamují čas.",
        },
        { text: "nabýt", ok: false, hint: "„nabýt“ znamená získat." },
      ],
    },
    {
      question: "Jak říkáme samci domácího tura (krávy)?",
      options: [
        {
          text: "býk",
          ok: true,
          explain: "„býk“ je vyjmenované slovo po B → tvrdé Ý.",
        },
        { text: "bík", ok: false, hint: "„býk“ má tvrdé Ý." },
        { text: "kobyla", ok: false, hint: "„kobyla“ je samice koně." },
      ],
    },
    {
      question:
        "Jaký přívlastek použiješ pro velmi chytrého a pohotového detektiva?",
      options: [
        {
          text: "bystrý",
          ok: true,
          explain: "„bystrý“ je vyjmenované slovo po B → tvrdé Y.",
        },
        { text: "bistrý", ok: false, hint: "„bystrý“ má tvrdé Y." },
        { text: "bílý", ok: false, hint: "„bílý“ označuje barvu." },
      ],
    },
    {
      question: "Jak nazýváme barvu čerstvého sněhu nebo mléka?",
      options: [
        { text: "bílá", ok: true, explain: "Barva „bílá“ má měkké Í." },
        {
          text: "býlá",
          ok: false,
          hint: "Chyták! Barva není vyjmenované slovo → měkké Í.",
        },
        { text: "býlí", ok: false, hint: "„býlí“ je plevel." },
      ],
    },
    {
      question:
        "Které sloveso znamená „upevnit prkno pomocí kladiva a hřebíku“?",
      options: [
        {
          text: "přibít",
          ok: true,
          explain: "Připevnit tlučením = „přibít“ → měkké Í.",
        },
        {
          text: "přibýt",
          ok: false,
          hint: "„přibýt“ znamená, že něčeho je víc.",
        },
        { text: "dobýt", ok: false, hint: "„dobýt“ znamená získat pevnost." },
      ],
    },
  ],
  // SADA 5
  [
    {
      question: "Jak říkáme mohutnému severoamerickému savci podobnému turovi?",
      options: [
        { text: "bizon", ok: true, explain: "Cizí slovo „bizon“ má měkké I." },
        {
          text: "býzon",
          ok: false,
          hint: "„bizon“ není vyjmenované slovo → měkké I.",
        },
        { text: "býček", ok: false, hint: "„býček“ je mládě býka." },
      ],
    },
    {
      question: "Které slovo označuje peníze, jídlo a věci potřebné k životu?",
      options: [
        {
          text: "živobytí",
          ok: true,
          explain: "Souvisí se slovem BÝT → tvrdé Y.",
        },
        { text: "živobití", ok: false, hint: "„živobytí“ má tvrdé Y." },
        { text: "bidlo", ok: false, hint: "„bidlo“ je tyč pro drůbež." },
      ],
    },
    {
      question:
        "Jak se jmenuje řemeslník, který vyrábí skříně, stoly a postele?",
      options: [
        { text: "nábytkář", ok: true, explain: "Od NÁBYTEK → tvrdé Y." },
        { text: "nábitkář", ok: false, hint: "„nábytek“ má tvrdé Y." },
        { text: "býložravec", ok: false, hint: "„býložravec“ je zvíře." },
      ],
    },
    {
      question: "Které sloveso použiješ, když je v potoce po dešti víc vody?",
      options: [
        {
          text: "přibýt",
          ok: true,
          explain: "Zvětšit množství = „přibýt“ → tvrdé Ý.",
        },
        {
          text: "přibít",
          ok: false,
          hint: "„přibít“ znamená připevnit hřebíkem.",
        },
        { text: "bít", ok: false, hint: "„bít“ znamená tlouct." },
      ],
    },
    {
      question: "Jak říkáme předmětu, kterým kočí poháněl koně?",
      options: [
        { text: "bič", ok: true, explain: "„bič“ má měkké I." },
        {
          text: "byč",
          ok: false,
          hint: "„bič“ není vyjmenované slovo → měkké I.",
        },
        { text: "býk", ok: false, hint: "„býk“ je zvíře." },
      ],
    },
  ],
  // SADA 6
  [
    {
      question: "Jak říkáme člověku, který už dříve na určitém místě pracoval?",
      options: [
        { text: "bývalý", ok: true, explain: "Od BÝT → tvrdé Ý." },
        { text: "bívalý", ok: false, hint: "„bývalý“ má tvrdé Ý." },
        { text: "bílý", ok: false, hint: "„bílý“ je barva." },
      ],
    },
    {
      question: "Jak nazýváme dům s mnoha byty, ve kterém bydlí více rodin?",
      options: [
        { text: "bytovka", ok: true, explain: "Od BYT → tvrdé Y." },
        { text: "bitovka", ok: false, hint: "„byt“ má tvrdé Y." },
        { text: "bidlo", ok: false, hint: "„bidlo“ je tyč pro slepice." },
      ],
    },
    {
      question: "Jak říkáme něčemu, co je vzácné, zvláštní a není běžné?",
      options: [
        { text: "neobyčejné", ok: true, explain: "Od OBYČEJ → tvrdé Y." },
        { text: "neobičejné", ok: false, hint: "„obyčej“ má tvrdé Y." },
        {
          text: "bílina",
          ok: false,
          hint: "„bílina“ není synonymum pro vzácné.",
        },
      ],
    },
    {
      question: "Které sloveso použiješ pro hodiny, když oznamují poledne?",
      options: [
        {
          text: "odbít",
          ok: true,
          explain: "Hodiny tlučou/oznamují čas = „odbít“ → měkké Í.",
        },
        {
          text: "odbýt",
          ok: false,
          hint: "„odbýt“ znamená udělat něco nedbale.",
        },
        { text: "být", ok: false, hint: "„být“ znamená existovat." },
      ],
    },
    {
      question: "Jak nazýváme část vajíčka, která po uvaření ztuhne a je bílá?",
      options: [
        { text: "bílek", ok: true, explain: "Od barvy BÍLÝ → měkké Í." },
        {
          text: "býlek",
          ok: false,
          hint: "Souvisí s barvou „bílý“ → měkké Í.",
        },
        { text: "bylina", ok: false, hint: "„bylina“ je rostlina." },
      ],
    },
  ],
  // SADA 7
  [
    {
      question: "Jak říkáme mláděti nebo malému býkovi?",
      options: [
        { text: "býček", ok: true, explain: "Od BÝK → tvrdé Ý." },
        { text: "bíček", ok: false, hint: "„býček“ má tvrdé Ý." },
        { text: "bizon", ok: false, hint: "„bizon“ je jiný živočich." },
      ],
    },
    {
      question: "Které sloveso znamená „získat nové vědomosti nebo majetek“?",
      options: [
        { text: "nabýt", ok: true, explain: "Získat = „nabýt“ → tvrdé Ý." },
        {
          text: "nabít",
          ok: false,
          hint: "„nabít“ znamená vložit náboj nebo doplnit baterii.",
        },
        {
          text: "přibít",
          ok: false,
          hint: "„přibít“ znamená upevnit hřebíkem.",
        },
      ],
    },
    {
      question: "Jak říkáme ostrovu nebo hradu, na kterém nikdo nemůže žít?",
      options: [
        { text: "neobyvatelný", ok: true, explain: "Od OBYVATEL → tvrdé Y." },
        { text: "neobivatelný", ok: false, hint: "„obyvatel“ má tvrdé Y." },
        { text: "bystrý", ok: false, hint: "„bystrý“ znamená chytrý." },
      ],
    },
    {
      question: "Jak se jmenuje horký nápoj ze sušených léčivých rostlin?",
      options: [
        { text: "bylinkový čaj", ok: true, explain: "Od BYLINA → tvrdé Y." },
        { text: "bilinkový čaj", ok: false, hint: "„bylina“ má tvrdé Y." },
        {
          text: "bílý čaj",
          ok: false,
          hint: "Hledáme výraz přímo od léčivých rostlin.",
        },
      ],
    },
    {
      question: "Jak říkáme člověku, který má velmi dobrý a ostrý zrak?",
      options: [
        { text: "bystrozraký", ok: true, explain: "Od BYSTRÝ → tvrdé Y." },
        { text: "bistrozraký", ok: false, hint: "„bystrý“ má tvrdé Y." },
        { text: "bílý", ok: false, hint: "„bílý“ je barva." },
      ],
    },
  ],
  // SADA 8
  [
    {
      question:
        "Jak jedním slovem nazveme všechny lidi, kteří žijí v jednom státě?",
      options: [
        { text: "obyvatelstvo", ok: true, explain: "Od OBYVATEL → tvrdé Y." },
        { text: "obivatelstvo", ok: false, hint: "„obyvatelstvo“ má tvrdé Y." },
        {
          text: "dobytek",
          ok: false,
          hint: "„dobytek“ jsou hospodářská zvířata.",
        },
      ],
    },
    {
      question:
        "Jak říkáme kousku dřeva v ptačí kleci, na kterém sedává kanárek?",
      options: [
        { text: "bidýlko", ok: true, explain: "Od BIDLO (tyč) → měkké I." },
        {
          text: "bydýlko",
          ok: false,
          hint: "Tyč pro ptáky má měkké I (bidýlko).",
        },
        { text: "bydliště", ok: false, hint: "„bydliště“ je adresa člověka." },
      ],
    },
    {
      question: "Které slovo znamená „být někde, zůstat na místě“?",
      options: [
        { text: "pobývat", ok: true, explain: "Od BÝT → tvrdé Ý." },
        { text: "pobívat", ok: false, hint: "„pobývat“ má tvrdé Ý." },
        { text: "odbít", ok: false, hint: "„odbít“ dělají hodiny." },
      ],
    },
    {
      question: "Jak říkáme chovu krav, ovcí a jiných hospodářských zvířat?",
      options: [
        { text: "dobytkářství", ok: true, explain: "Od DOBYTEK → tvrdé Y." },
        { text: "dobitkářství", ok: false, hint: "„dobytek“ má tvrdé Y." },
        {
          text: "nábytkářství",
          ok: false,
          hint: "„nábytkářství“ vyrábí nábytek.",
        },
      ],
    },
    {
      question:
        "Jaký je opak slova „velmi chudý a bohatý“ pro velký nedostatek?",
      options: [
        { text: "bída", ok: true, explain: "„bída“ má měkké Í." },
        {
          text: "býda",
          ok: false,
          hint: "„bída“ není vyjmenované slovo → měkké Í.",
        },
        { text: "býlí", ok: false, hint: "„býlí“ je plevel." },
      ],
    },
  ],
  // SADA 9
  [
    {
      question:
        "Jak říkáme místu, kde někdo bydlí nebo přespává (např. zvíře v noře)?",
      options: [
        { text: "obydlí", ok: true, explain: "Od BYDLIT → tvrdé Y." },
        { text: "obidlí", ok: false, hint: "„obydlí“ má tvrdé Y." },
        { text: "bidlo", ok: false, hint: "„bidlo“ je tyč v kurníku." },
      ],
    },
    {
      question: "Které sloveso použiješ, když si chceš zvyknout na nový dům?",
      options: [
        { text: "zabydlet se", ok: true, explain: "Od BYDLIT → tvrdé Y." },
        { text: "zabidlet se", ok: false, hint: "„zabydlet se“ má tvrdé Y." },
        {
          text: "dobít se",
          ok: false,
          hint: "„dobít“ znamená doplnit energii.",
        },
      ],
    },
    {
      question:
        "Jak říkáme něčemu, čeho je víc, než jsme potřebovali (např. peněz)?",
      options: [
        { text: "přebytek", ok: true, explain: "Od BÝT → tvrdé Y." },
        { text: "přebitek", ok: false, hint: "„přebytek“ má tvrdé Y." },
        { text: "nábytek", ok: false, hint: "„nábytek“ je zařízení bytu." },
      ],
    },
    {
      question: "Které slovo označuje, že něčeho ubývá a je toho stále méně?",
      options: [
        { text: "úbytek", ok: true, explain: "Od BÝT → tvrdé Y." },
        { text: "úbitek", ok: false, hint: "„úbytek“ má tvrdé Y." },
        { text: "příbytek", ok: false, hint: "„příbytek“ je obydlí." },
      ],
    },
    {
      question: "Jak říkáme jednomu kusu hospodářského dobytka?",
      options: [
        { text: "dobytče", ok: true, explain: "Od DOBYTEK → tvrdé Y." },
        { text: "dobitče", ok: false, hint: "„dobytče“ má tvrdé Y." },
        { text: "býk", ok: false, hint: "„býk“ je konkrétní samec tura." },
      ],
    },
  ],
  // SADA 10
  [
    {
      question: "Které slovo znamená „téměř vždy, ve většině případů“?",
      options: [
        { text: "obyčejně", ok: true, explain: "Od OBYČEJ → tvrdé Y." },
        { text: "običejně", ok: false, hint: "„obyčejně“ má tvrdé Y." },
        { text: "bystře", ok: false, hint: "„bystře“ znamená chytře." },
      ],
    },
    {
      question:
        "Jak říkáme člověku, který v bytě bydlí za peníze jako nájemník?",
      options: [
        { text: "podnájemník bytu", ok: true, explain: "Od BYT → tvrdé Y." },
        { text: "podnájemník bitu", ok: false, hint: "„byt“ má tvrdé Y." },
        { text: "obyčej", ok: false, hint: "„obyčej“ je zvyk." },
      ],
    },
    {
      question:
        "Které sloveso znamená „tlouct do bubnu nebo do něčeho udeřit“?",
      options: [
        { text: "bít", ok: true, explain: "Tlouct = „bít“ → měkké Í." },
        { text: "být", ok: false, hint: "„být“ znamená existovat." },
        { text: "dobýt", ok: false, hint: "„dobýt“ znamená získat bojem." },
      ],
    },
    {
      question: "Jak říkáme velmi rychlé a pohotové reakci?",
      options: [
        { text: "bystře", ok: true, explain: "Od BYSTRÝ → tvrdé Y." },
        { text: "bistře", ok: false, hint: "„bystře“ má tvrdé Y." },
        { text: "bíle", ok: false, hint: "„bíle“ označuje barvu." },
      ],
    },
    {
      question:
        "Které slovo označuje místo, kde žijí lidé, kteří se starají o hospodářství?",
      options: [
        { text: "obydlí", ok: true, explain: "Od BYDLIT → tvrdé Y." },
        { text: "obidlí", ok: false, hint: "„obydlí“ má tvrdé Y." },
        { text: "bidlo", ok: false, hint: "„bidlo“ je tyč pro slepice." },
      ],
    },
  ],
];

// Master pool pro 11. sadu (🎲 Náhodný výběr) – automaticky spojí všech 50 unikátních hádanek
const r5MasterPool = r5Sets.flat();

function loadR5(setIdx = currentSet[5]) {
  currentSet[5] = setIdx;
  renderSetSelector(5);
  const container = document.getElementById("r5-scale-container");
  const fb = document.getElementById("r5-feedback");
  const nextBtn = document.getElementById("btn-next-r5");
  if (!container) return;
  if (nextBtn) {
    nextBtn.style.display = "none";
    if (setIdx === 10) {
      nextBtn.onclick = () => selectRoomSet(5, 10);
      nextBtn.innerText = "🔄 Další náhodný mix";
    } else {
      nextBtn.onclick = () => selectRoomSet(5, (setIdx + 1) % TOTAL_SETS);
      nextBtn.innerText = `➔ Další sada (Sada ${((setIdx + 1) % TOTAL_SETS) + 1})`;
    }
  }
  if (fb) {
    fb.innerHTML =
      setIdx === 10
        ? "🎲 Náhodný výběr: Vyber správnou odpověď a vyvaž misky vah!"
        : `Sada ${setIdx + 1}: Vyber správnou odpověď a vyvaž misky vah!`;
  }

  const riddles =
    setIdx === 10
      ? [...r5MasterPool].sort(() => Math.random() - 0.5).slice(0, 5)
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
        if (fb) {
          fb.innerHTML =
            setIdx === 10
              ? "<span style='color:#fde047'>🎉 Náhodná sada (5/5) vyvážena!</span>"
              : `<span style='color:#fde047'>🎉 Celá Sada ${setIdx + 1} (5/5) vyvážena!</span>`;
        }
        if (nextBtn) nextBtn.style.display = "inline-block";
      } else if (fb) {
        fb.innerHTML =
          "<span style='color:#34d399'>⚖️ Váha je v rovnováze! (+1 ⭐)</span>";
      }
    } else {
      tiltAngle = 11;
      recordMistake(
        `váha (${setIdx === 10 ? "Náhodný" : "Sada " + (setIdx + 1)}): zvolil „${opt.text}“`,
      );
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
    const setLabel = setIdx === 10 ? "🎲 Náhodný výběr" : `Sada ${setIdx + 1}`;
    container.innerHTML = `
      <div class="scale-arena">
        <div class="scale-riddle-card">
          <div class="step-counter">${setLabel} • Hádanka ${idx + 1} z ${riddles.length} ${balanced ? "• ⚖️ VYVÁŽENO!" : ""}</div>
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
