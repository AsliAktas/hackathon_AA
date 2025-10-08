/* ================== Aslı'nın soru destesi ================== */
const EXTERNAL_DECK = [
  {q: "Anadolu Ajansı, Gazi Mustafa Kemal Atatürk’ün talimatıyla hangi tarihte kurulmuştur?", choices: ["6 Nisan 1920","23 Nisan 1920","12 Nisan 1920","30 Ekim 1923"], correct: 0, exp: "", source: "https://x.com/anadoluajansi/status/1908830209664491649"},
  {q: "Her yıl Demokrasi ve Millî Birlik Günü hangi tarihte anılır?", choices: ["29 Ekim","15 Temmuz","23 Nisan","19 Mayıs"], correct: 1, exp: "", source: "https://x.com/anadoluajansi/status/1944434160413618224"},
  {q: "Türkiye A Milli Erkek Basketbol Takımı, FIBA 2025 Avrupa Şampiyonası’nda hangi madalyayı kazanmıştır?", choices: ["Gümüş","Altın","Bronz","Madalya kazanamadı"], correct: 0, exp: "", source: "https://x.com/anadoluajansi/status/1967983064203637132"},
  {q: "“17 Ağustos 1999 Marmara Depremi” hangi saatte meydana gelmiştir?", choices: ["23:05","06:45","03:02","12:00"], correct: 2, exp: "", source: "https://x.com/anadoluajansi/status/1692181990005473547"},
  {q: "Paris 2024 Olimpiyatları’nda Türkiye’yi temsil eden sporcuların mücadele ettiği organizasyon hangisidir?", choices: ["Dünya Kupası","Avrupa Şampiyonası","Akdeniz Oyunları","Olimpiyat Oyunları"], correct: 3, exp: "", source: "https://x.com/anadoluajansi/status/1822946073469440319"},
  {q: "İstiklal Marşı'mızı kim kaleme almıştır??", choices: ["Ziya Gökalp","Mehmet Akif Ersoy","Namık Kemal","Tevfik Fikret"], correct: 1, exp: "", source: "https://x.com/anadoluajansi/status/972913809223503872"},
  {q: "Cumhurbaşkanı Erdoğan, Kraliçe II. Elizabeth’in vefatı nedeniyle hangi İngiltere hükümdarına taziye iletmiştir?", choices: ["III. Charles","II. Charles","V. George","VIII. Edward"], correct: 0, exp: "", source: "https://x.com/anadoluajansi/status/1584967655781433344"},
  {q: "Anadolu Ajansı’nın 30 Ekim 1923’teki bülteniyle tüm dünyaya duyurduğu gelişme nedir?", choices: ["Cumhuriyet’in ilanı","Lozan Antlaşması","İzmir’in kurtuluşu","Atatürk’ün Samsun’a çıkışı"], correct: 0, exp: "", source: "https://x.com/anadoluajansi/status/1454025221816479751"},
  {q: "“19 Mayıs Atatürk’ü Anma, Gençlik ve Spor Bayramı” hangi olaya dayanır?", choices: ["TBMM’nin açılışı","Cumhuriyet’in ilanı","Atatürk’ün Samsun’a çıkışı","Atatürk’ün Ankara’ya gelişi"], correct: 2, exp: "", source: "https://x.com/anadoluajansi/status/1924344272284983479"},
  {q: "Türkiye Cumhuriyeti’nin 3. Cumhurbaşkanı kimdir?", choices: ["İsmet İnönü","Cemal Gürsel","Cevdet Sunay","Celal Bayar"], correct: 3, exp: "", source: "https://x.com/anadoluajansi/status/1850857735337746927"}
];

/* ============= HABER RSS (sade: 20 başlık + TTS, YENİLE YOK) ============= */
const NEWS_FEED_URL = "https://www.aa.com.tr/tr/rss/default?cat=guncel";
const NEWS_LIMIT = 20;
let lastNewsItems = [];

/* Önce AllOrigins RAW (XML), olmazsa rss2json – basit ve stabil */
async function loadNews(){
  // 1) AllOrigins RAW (XML)
  try{
    const rawUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(NEWS_FEED_URL)}`;
    const res = await fetch(rawUrl, {cache:"no-store"});
    if (res.ok){
      const xml = await res.text();
      const items = parseRSS(xml).slice(0, NEWS_LIMIT);
      lastNewsItems = items;
      return items;
    }
  }catch(_){}

  // 2) rss2json (JSON)
  try{
    const api = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(NEWS_FEED_URL)}&count=50`;
    const res = await fetch(api, {cache:"no-store"});
    if (!res.ok) throw 0;
    const j = await res.json();
    const items = (j.items||[]).map(it=>({
      title: it.title||"",
      link:  it.link||"",
      desc:  stripHTML(it.description||""),
      pub:   it.pubDate||""
    })).slice(0, NEWS_LIMIT);
    lastNewsItems = items;
    return items;
  }catch(_){}

  return [];
}

function parseRSS(xmlText){
  const doc = new DOMParser().parseFromString(xmlText, "text/xml");
  return [...doc.querySelectorAll("item")].map(item=>{
    const title = (item.querySelector("title")?.textContent||"").trim();
    const link  = (item.querySelector("link")?.textContent||"").trim();
    const rawDesc = (item.querySelector("description")?.textContent||"").trim();
    const desc = stripHTML(rawDesc);
    const pub   = item.querySelector("pubDate")?.textContent || "";
    return { title, link, desc, pub };
  });
}
function stripHTML(html){
  const d = document.createElement("div");
  d.innerHTML = html;
  return (d.textContent || d.innerText || "").replace(/\s+/g, " ").trim();
}

/* ================== Quiz ve XP ayarları ================== */
const QUIZ_SESSION_SIZE = Math.min(10, EXTERNAL_DECK.length);
const XP_PER_CORRECT = 10;
const XP_SET_BONUS   = 10;

// Level hedefi: 1→100, her seviyede +%10
const BASE_XP   = 100;
const XP_GROWTH = 0.10;
function xpGoalFor(level){ return Math.round(BASE_XP * (1 + (level - 1) * XP_GROWTH)); }

/* ================== State (kalıcı) ================== */
const store = {
  get(){
    const raw = localStorage.getItem("mvp_state");
    const def = { level:1, xp:0, badges:[], streak:0, lastQuizDay:null, quizzes:0 };
    const st  = raw ? { ...def, ...JSON.parse(raw) } : def;
    if (st.level == null) st.level = 1;
    if (st.xp == null)    st.xp    = 0;
    return st;
  },
  set(s){ localStorage.setItem("mvp_state", JSON.stringify(s)); }
};
let state = store.get();
let currentUser = null;

/* ================== UI yardımcıları ================== */
const ui = {
  el: (id)=>document.getElementById(id),
  toast(msg, ms=1400){ const t=document.createElement("div"); t.className="toast"; t.textContent=msg; document.body.appendChild(t); setTimeout(()=>t.remove(), ms); },
  setXP(){
    const goal = xpGoalFor(state.level);
    const pct  = Math.min(100, (state.xp / goal) * 100);
    ui.el("xp-fill").style.width = pct + "%";
    ui.el("xp-num").textContent  = `${state.xp} / ${goal}`;
    const lvl = ui.el("lvl-num"); if (lvl) lvl.textContent = state.level;
  },
  setStreakLabel(){ const el=document.getElementById("streakLabel"); if(el) el.textContent=`Streak: ${state.streak||0}`; },
  shareScore(){ const text=`Bugün mini-quiz çözdüm, ${state.xp} XP oldum! 🔥`; if(navigator.share){navigator.share({text}).catch(()=>{});} else {navigator.clipboard?.writeText(text); ui.toast("Kopyalandı: Skorunu paylaşırsın!");} },
  badgePopOnce(){ requestAnimationFrame(()=>{document.querySelectorAll(".badge:not(.locked)").forEach(b=>b.classList.add("pop")); setTimeout(()=>document.querySelectorAll(".badge.pop").forEach(b=>b.classList.remove("pop")),600);}); }
};

/* ================== Router ================== */
const router = {
  go: (page)=> window.location.hash = page,
  async render(){
    const hash = window.location.hash.replace("#","") || "news";
    if (hash === "news")      await renderNews();
    else if (hash === "quiz") startQuizSession();
    else if (hash === "profile") renderProfile();
    else if (hash === "about")   renderAbout();
    else renderHome();
    document.getElementById("content")?.focus();
  }
};
window.addEventListener("hashchange", router.render);

/* ================== TTS / Metinden Sese ================== */
const tts = {
  supported: typeof window !== "undefined" && "speechSynthesis" in window,
  voices: [], voice: null, rate: 1, pitch: 1,
  auto: JSON.parse(localStorage.getItem("tts_auto") || "true"),
  utter: null
};
function loadVoices(){
  if (!tts.supported) return;
  tts.voices = window.speechSynthesis.getVoices() || [];
  tts.voice = tts.voices.find(v => (v.lang||"").toLowerCase().startsWith("tr"))
          || tts.voices.find(v => (v.lang||"").toLowerCase().startsWith("tr-tr"))
          || tts.voices[0] || null;
}
if (tts.supported){
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}
function ttsStop(){ try{ window.speechSynthesis.cancel(); tts.utter=null; }catch(e){} }
function ttsSpeak(text){
  if (!tts.supported){ ui.toast("Tarayıcı seslendirmeyi desteklemiyor."); return; }
  if (!text) return;
  ttsStop();
  const u = new SpeechSynthesisUtterance(text);
  if (tts.voice) u.voice = tts.voice;
  u.rate = tts.rate; u.pitch = tts.pitch;
  tts.utter = u;
  window.speechSynthesis.speak(u);
}
function speakFeedbackLine(correct, explanation){
  const msg = correct
    ? `Doğru. ${explanation ? "Not: " + explanation : ""}`
    : `Yanlış. ${explanation ? "Doğrusu için not: " + explanation : ""}`;
  ttsSpeak(msg);
}

/* ================== Sayfalar ================== */
function renderHome(){
  const el = ui.el("content");
  el.className="card";
  el.innerHTML = `
    <h2>Hoş geldin!</h2>
    <p>📰 Haberleri oku/dinle; 🧩 Quiz ile XP/level/rozet topla.</p>
    <div class="hint">Üstteki menüden sayfa seç.</div>
  `;
}

function renderProfile(){
  const el = ui.el("content");
  el.className="card";
  const badges = [
    { id:"first",   name:"İlk Adım",        desc:"İlk quiz setini bitir.",               have: state.badges?.includes("first") },
    { id:"streak3", name:"Seri Başlatıcı",  desc:"3 gün üst üste quiz bitir.",           have: state.badges?.includes("streak3") },
    { id:"ten",     name:"Mini Haberci",    desc:"Toplam 10 soru barajını geç.",         have: state.badges?.includes("ten") },
    { id:"lv5",     name:"Seviye 5",        desc:"Lv 5 veya üzeri.",                     have: state.badges?.includes("lv5")  || state.level >= 5  },
    { id:"lv10",    name:"Seviye 10",       desc:"Lv 10 veya üzeri.",                    have: state.badges?.includes("lv10") || state.level >= 10 }
  ];
  el.innerHTML = `
    <h2>👤 Profil</h2>
    <p>Seviye <b>${state.level}</b> · XP <b>${state.xp}</b></p>
    <div class="badge-grid">
      ${badges.map(b=>`
        <div class="badge ${b.have ? "" : "locked"}">
          <div style="font-weight:800; margin-bottom:6px;">${b.name}</div>
          <div style="font-size:12px; opacity:.9;">${b.desc}</div>
          <div style="margin-top:8px; font-size:12px;">Durum: ${b.have ? "Açık ✅" : "Kilitli 🔒"}</div>
        </div>
      `).join("")}
    </div>
    <div style="margin-top:12px;">
      <button class="btn btn-ghost" onclick="resetDemo()">🔄 Demo Reset</button>
    </div>
  `;
  ui.badgePopOnce();
}

function renderAbout(){
  const el = ui.el("content");
  el.className="card";
  el.innerHTML = `
    <h2>ℹ️ Hakkında</h2>
    <p>Teknoloji: Saf HTML + CSS + Vanilla JS.</p>
  `;
}

/* ================== HABERLER SAYFASI (Yenile yok) ================== */
async function renderNews(){
  const el = ui.el("content");
  el.className = "card";
  el.innerHTML = `
    <h2>📰 Haberler (AA · Güncel)</h2>
    <div class="small" style="opacity:.85;">Kaynak: Anadolu Ajansı RSS · Son 20 başlık</div>
    <div id="newsList" style="margin-top:10px; display:grid; gap:12px;"></div>
  `;

  const list = el.querySelector("#newsList");
  list.innerHTML = `<div class="small">Yükleniyor...</div>`;

  const items = await loadNews();

  if (!items.length){
    list.innerHTML = `<div class="small">Haberler getirilemedi.</div>`;
    return;
  }

  list.innerHTML = items.map((it, i)=> `
    <article class="card" style="padding:14px;">
      <div style="display:flex; align-items:start; justify-content:space-between; gap:8px;">
        <a href="${it.link}" target="_blank" rel="noopener" style="text-decoration:none; color:inherit;">
          <h3 style="margin:0 0 6px 0;">${it.title}</h3>
        </a>
        <span class="small" style="opacity:.7;">#${i+1}</span>
      </div>
      <p style="margin:6px 0 0 0;">${it.desc || "Özet bulunamadı."}</p>

      <div class="tts-row">
        <button class="btn btn-xp" data-play="${i}">🔊 Dinle</button>
        <button class="btn btn-ghost" data-stop>⏹️ Durdur</button>
        <a class="btn btn-ghost" href="${it.link}" target="_blank" rel="noopener">🔗 Kaynağa Git</a>
      </div>
    </article>
  `).join("");

  // tek handler ile TTS
  list.onclick = (e)=>{
    const playBtn = e.target.closest("[data-play]");
    const stopBtn = e.target.closest("[data-stop]");
    if (playBtn){
      const i = +playBtn.dataset.play;
      const it = lastNewsItems[i];
      ttsSpeak(`${it.title}. ${it.desc || ""}`);
    }
    if (stopBtn){ ttsStop(); }
  };
}

/* ================== Quiz Modu ================== */
let deckOrder = [];      // seçilen soru indeksleri
let deckPtr = 0;         // sıradaki soru
let sessionDone = false; // set bitti mi?
let sessionCorrect  = 0;
let sessionAnswered = {};   // cevaplandı mı
let sessionAwarded  = {};   // XP verildi mi
let jokerUsed = false;      // 50/50

function speakCurrentQuestion(){
  const idx = deckOrder[deckPtr];
  const q = EXTERNAL_DECK[idx];
  if (!q) return;
  const labels = "A,B,C,D,E,F,G".split(",");
  const choiceText = q.choices.map((c,i)=> `${labels[i]}: ${c}`).join(". ");
  const msg = `Soru ${deckPtr+1} / ${QUIZ_SESSION_SIZE}. ${q.q}. Şıklar: ${choiceText}.`;
  ttsSpeak(msg);
}
function toggleAutoTts(val){
  tts.auto = !!val;
  localStorage.setItem("tts_auto", JSON.stringify(tts.auto));
}

function startQuizSession(){
  sessionCorrect  = 0;
  sessionAnswered = {};
  sessionAwarded  = {};
  jokerUsed       = false;

  deckOrder = [...EXTERNAL_DECK.keys()].sort(()=>Math.random()-0.5).slice(0, QUIZ_SESSION_SIZE);
  deckPtr = 0;
  sessionDone = false;
  renderQuiz();
}

function renderQuiz(){
  const el = ui.el("content");
  el.className="card";

  if (sessionDone){
    const earnedFromCorrect = sessionCorrect * XP_PER_CORRECT;
    const totalEarned = earnedFromCorrect + XP_SET_BONUS;
    el.innerHTML = `
      <h2>🎉 Quiz bitti</h2>
      <p>${QUIZ_SESSION_SIZE} sorudan <b>${sessionCorrect}</b> doğru.</p>
      <p>XP: Doğrulardan <b>+${earnedFromCorrect}</b> • Tamamlama bonusu <b>+${XP_SET_BONUS}</b> → <b>Toplam +${totalEarned} XP</b></p>
      <div style="display:flex; gap:8px; margin-top:8px;">
        <button class="btn btn-success" onclick="startQuizSession()">Tekrar Oyna</button>
        <button class="btn btn-ghost" onclick="ui.shareScore()">📣 Skoru Paylaş</button>
        <button class="btn btn-ghost" onclick="router.go('profile')">Profili Gör</button>
      </div>
    `;
    if (tts.auto) ttsSpeak(`Quiz bitti. ${QUIZ_SESSION_SIZE} sorudan ${sessionCorrect} doğru. Tebrikler!`);
    return;
  }

  const idx = deckOrder[deckPtr];
  const q = EXTERNAL_DECK[idx];

  el.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between;">
      <h2>🧩 Soru ${deckPtr+1}/${QUIZ_SESSION_SIZE}</h2>
      <div class="small">İlerleme: ${(deckPtr/QUIZ_SESSION_SIZE*100)|0}%</div>
    </div>

    <div class="card" style="margin-top:10px; text-align:left;">
      <div style="font-weight:700; margin-bottom:8px;">${q.q}</div>

      ${q.choices.map((c,i)=>`
        <label class="opt" id="opt-${deckPtr}-${i}">
          <input aria-label="Seçenek ${i+1}" type="radio" name="dq${deckPtr}" value="${i}">
          <span class="answer">${c}</span>
        </label>
      `).join("")}

      <div class="tts-row">
        <button class="btn btn-xp" onclick="speakCurrentQuestion()">🔊 Soruyu Dinle</button>
        <button class="btn btn-ghost" onclick="ttsStop()">⏹️ Durdur</button>
        <label class="small"><input type="checkbox" id="autoTts" ${tts.auto ? "checked":""} onchange="toggleAutoTts(this.checked)"> Otomatik oku</label>
      </div>

      <div style="display:flex; gap:8px; margin-top:8px;">
        <button class="btn btn-ghost" onclick="checkDeckQ(${deckPtr}, ${q.correct}, '${(q.exp||'').replace(/'/g,"\\'")}')">Cevabı Onayla</button>
        <button class="btn btn-xp" onclick="fiftyFifty()" id="ffBtn" ${jokerUsed ? "disabled" : ""}>
          ${jokerUsed ? "50/50 (kullanıldı)" : "50/50"}
        </button>
        <button class="btn btn-primary" onclick="nextDeckQ()" id="nextBtn" disabled>Sonraki</button>
      </div>

      ${q.source ? `<div class="small" style="opacity:.7; margin-top:6px;">Kaynak: <a href="${q.source}" target="_blank" rel="noopener">Bağlantı</a></div>` : ""}
      <div id="dfb${deckPtr}" class="feedback" aria-live="polite"></div>
    </div>
  `;

  if (tts.auto) speakCurrentQuestion();
}

function checkDeckQ(i, correctIdx, explanation){
  const sel = document.querySelector(`input[name="dq${i}"]:checked`);
  const fb  = document.getElementById(`dfb${i}`);
  document.querySelectorAll(`label.opt`).forEach(l=>l.classList.remove('correct','wrong'));

  if(!sel){ fb.innerHTML = warn("Bir şık seç."); if (tts.auto) ttsSpeak("Lütfen bir şık seçin."); return; }

  if (sessionAnswered[i]) { document.getElementById("nextBtn").disabled = false; return; }
  sessionAnswered[i] = true;

  const val = parseInt(sel.value,10);
  const correctLabel = document.getElementById(`opt-${i}-${correctIdx}`);
  correctLabel?.classList.add('correct');

  if(val === correctIdx){
    document.getElementById(`opt-${i}-${val}`)?.classList.add('correct');
    fb.innerHTML = ok("✔️ Doğru! " + (explanation||""));
    ping(880, 0.06);

    if (!sessionAwarded[i]){
      sessionAwarded[i] = true;
      sessionCorrect++;
      gainXP(XP_PER_CORRECT, false);
    }
    if (tts.auto) speakFeedbackLine(true, explanation);
  }else{
    document.getElementById(`opt-${i}-${val}`)?.classList.add('wrong');
    fb.innerHTML = warn("✖️ Yaklaştın. Not et: " + (explanation||""));
    ping(220, 0.06);
    if (tts.auto) speakFeedbackLine(false, explanation);
  }

  document.getElementById("nextBtn").disabled = false;
}

function nextDeckQ(){
  deckPtr++;
  if (deckPtr >= QUIZ_SESSION_SIZE){
    gainXP(XP_SET_BONUS, true);      // set tamamlama bonusu
    updateStreak();
    state.quizzes = (state.quizzes||0) + QUIZ_SESSION_SIZE;
    if (!state.badges?.includes("first")) state.badges.push("first");
    if (state.quizzes >= 10 && !state.badges?.includes("ten")) state.badges.push("ten");
    store.set(state);
    ui.setStreakLabel();
    confetti.burst();
    sessionDone = true;
  }
  renderQuiz();
}

/* 50/50 Joker: SETTE 1 KEZ, onaylı */
function fiftyFifty(){
  if (jokerUsed){ ui.toast("Joker zaten kullanıldı."); return; }
  const ok = confirm("50/50 jokerini bu set boyunca yalnızca 1 kez kullanabilirsin. Emin misin?");
  if (!ok) return;

  const qIdx = deckPtr;
  const q = EXTERNAL_DECK[ deckOrder[qIdx] ];
  const wrongs = q.choices.map((_, i) => i).filter(i => i !== q.correct);
  const toHide = wrongs.sort(() => Math.random() - 0.5).slice(0, Math.min(2, wrongs.length));
  toHide.forEach(hide => {
    const label = document.getElementById(`opt-${qIdx}-${hide}`);
    label?.classList.add('disabled');
    const input = label?.querySelector('input');
    if (input) input.disabled = true;
  });

  jokerUsed = true;
  const btn = document.getElementById("ffBtn");
  if (btn){ btn.disabled = true; btn.textContent = "50/50 (kullanıldı)"; }
}

/* ===== Level-up neon popup & rozet ===== */
function showLevelUp(level){
  const overlay = document.getElementById("lvl-overlay");
  if (!overlay) return;
  overlay.innerHTML = `
    <div class="level-popup">
      <div class="lp-title">LEVEL UP!</div>
      <div class="lp-level">Lv ${level}</div>
    </div>
  `;
  overlay.classList.add("show");
  setTimeout(()=>{ overlay.classList.remove("show"); overlay.innerHTML = ""; }, 1500);
}
function unlockLevelBadges(lvl){
  let opened = false;
  if (lvl >= 5  && !state.badges.includes("lv5"))  { state.badges.push("lv5");  opened = true; }
  if (lvl >= 10 && !state.badges.includes("lv10")) { state.badges.push("lv10"); opened = true; }
  if (opened){ store.set(state); ui.toast("🏅 Yeni rozet açıldı!"); confetti.burst(); }
}

/* ================== XP & Streak ================== */
function gainXP(amount=10, showToast=false){
  let left = amount;
  while (left > 0) {
    const goal   = xpGoalFor(state.level);
    const toGoal = goal - state.xp;
    if (left >= toGoal) {
      state.xp = goal; left -= toGoal;
      const oldLevel = state.level; state.level += 1; state.xp = 0;
      showLevelUp(state.level); unlockLevelBadges(state.level);
      store.set(state); ui.setXP(); ui.toast(`⬆️ Level ${oldLevel} → ${state.level}!`); confetti.burst();
    } else {
      state.xp += left; left = 0; store.set(state); ui.setXP();
    }
  }
  if (showToast) ui.toast(`+${amount} XP`);
}
function todayKey(){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function updateStreak(){
  const today = todayKey(); if (state.lastQuizDay === today) return;
  const prev = new Date(state.lastQuizDay || today), cur = new Date(today);
  const diff = Math.round((cur - prev)/(1000*60*60*24));
  if (!state.lastQuizDay || diff === 1){ state.streak = (state.streak||0)+1; }
  else if (diff > 1){ state.streak = 1; }
  state.lastQuizDay = today;
  if (state.streak >= 3 && !state.badges?.includes("streak3")){
    state.badges.push("streak3"); store.set(state); ui.toast("🏅 Yeni rozet: Seri Başlatıcı"); confetti.burst();
  }
}
function ok(msg){ return `<div class="tag ok">${msg}</div>`; }
function warn(msg){ return `<div class="tag warn">${msg}</div>`; }

/* ================== Ses efekti (klik) ================== */
function ping(freq=440, dur=0.08){
  try{
    const ctx = new (window.AudioContext||window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type="triangle"; o.frequency.value=freq; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.12, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime+dur);
    o.start(); o.stop(ctx.currentTime+dur);
  }catch(e){}
}

/* ================== Arkaplan & Konfeti ================== */
const bg = document.getElementById('bg'), bctx = bg.getContext('2d');
const fx = document.getElementById('fx'), fctx = fx.getContext('2d');
let W,H,stars=[], FXW=0,FXH=0,bits=[];
function resize(){ W=bg.width=window.innerWidth; H=bg.height=window.innerHeight; fxResize(); }
function fxResize(){ FXW=fx.width=window.innerWidth; FXH=fx.height=window.innerHeight; }
window.addEventListener('resize', resize); resize();
function makeStars(n=160){ stars = Array.from({length:n},()=>({x:Math.random()*W,y:Math.random()*H,z:Math.random()*1+0.2,r:Math.random()*1.6+0.2})); }
makeStars();
(function starsTick(){ bctx.clearRect(0,0,W,H); for(const s of stars){ bctx.beginPath(); bctx.arc(s.x,s.y,s.r,0,Math.PI*2); bctx.fillStyle=`rgba(124,58,237, ${0.25 + s.z*0.6})`; bctx.fill(); s.x+=0.2*s.z; s.y+=0.05*s.z; if(s.x>W+10) s.x=-10; if(s.y>H+10) s.y=-10; } requestAnimationFrame(starsTick); })();
function rand(a,b){ return Math.random()*(b-a)+a; }
const confetti = { burst(count=120){ for(let i=0;i<count;i++){ bits.push({x:FXW/2,y:FXH*0.35,vx:rand(-4,4),vy:rand(-6,-2),g:rand(0.08,0.16),s:rand(2,4),a:rand(0,Math.PI*2),sp:rand(0.1,0.3),c:Math.random()<0.5?'rgba(124,58,237,1)':'rgba(34,211,238,1)'});} } };
(function fxTick(){ fctx.clearRect(0,0,FXW,FXH); bits.forEach(b=>{ b.vy+=b.g; b.x+=b.vx; b.y+=b.vy; b.a+=b.sp; fctx.save(); fctx.translate(b.x,b.y); fctx.rotate(b.a); fctx.fillStyle=b.c; fctx.fillRect(-b.s,-b.s,b.s*2,b.s*2); fctx.restore(); }); bits=bits.filter(b=>b.y<FXH+20); requestAnimationFrame(fxTick); })();

/* ================== Demo Reset ================== */
function resetDemo(){
  localStorage.removeItem("mvp_state");
  ttsStop();
  location.reload();
}

/* ================== İlk yükleme ================== */
(async function init(){
  ui.setXP();
  ui.setStreakLabel();
  if (!location.hash) location.hash = "news"; // haberlerden başlat
  await router.render();
})();

window.onload = function() {
    fetchLeaderboard(); 
    document.getElementById('signup-button').addEventListener('click', signupUser);

    // BU SATIRI EKLE:
    document.getElementById('xp-button').addEventListener('click', addXpForCurrentUser);
};

async function fetchLeaderboard() {
    try {
        const response = await fetch('http://127.0.0.1:8000/leaderboard');
        const data = await response.json();

        const leaderboardList = document.getElementById('leaderboard-list');
        leaderboardList.innerHTML = ''; 

        data.items.forEach((user, index) => {
            const listItem = document.createElement('li');
            listItem.textContent = `${index + 1}. ${user.display_name} - ${user.score} XP`;
            leaderboardList.appendChild(listItem);
        });

    } catch (error) {
        console.error('Lider tablosu yüklenirken bir hata oluştu:', error);
        const leaderboardList = document.getElementById('leaderboard-list');
        leaderboardList.innerHTML = '<li>Lider tablosu yüklenemedi.</li>';
    }
}

// Bu fonksiyon, kullanıcıyı API'ye kaydeder
async function signupUser() {
    const nicknameInput = document.getElementById('nickname-input');
    const messageElement = document.getElementById('signup-message');
    const nickname = nicknameInput.value;

    if (!nickname) {
        messageElement.textContent = 'Lütfen bir kullanıcı adı girin.';
        return;
    }

    try {
        const response = await fetch('http://127.0.0.1:8000/auth/signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: nickname, display_name: nickname }),
        });
        const data = await response.json();

        if (data.ok) {
            // YENİ EKLENEN KISIM BAŞLANGICI
            currentUser = data.user; // Kullanıcıyı global değişkene ata

            // Arayüzü güncelle
            document.getElementById('signup-section').style.display = 'none';
            document.getElementById('welcome-message').textContent = `Hoş geldin, ${currentUser.display_name}!`;
            document.getElementById('game-section').style.display = 'block';
            // YENİ EKLENEN KISIM SONU
        } else {
            messageElement.textContent = 'Kayıt sırasında bir hata oluştu.';
        }
    } catch (error) {
        console.error('Kayıt olurken hata:', error);
        messageElement.textContent = 'Sunucuya bağlanılamadı.';
    }
}

// Giriş yapmış olan kullanıcıya XP ekler
async function addXpForCurrentUser() {
    if (!currentUser) {
        alert("XP kazanmak için önce kayıt olmalısınız.");
        return;
    }

    try {
        const response = await fetch('http://127.0.0.1:8000/xp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: currentUser.user_id,
                verb: "quiz_correct", // Şimdilik hep aynı sebeple XP veriyoruz
                amount: 50
            }),
        });
        const data = await response.json();

        if (data.ok) {
            console.log(`Yeni skor: ${data.new_score}`);
            fetchLeaderboard(); // Lider tablosunu anında güncelle
        }
    } catch (error) {
        console.error('XP eklenirken hata:', error);
    }
}
