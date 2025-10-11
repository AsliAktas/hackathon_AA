import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GUI} from "https://cdn.skypack.dev/lil-gui@0.17.0";
import {COUNTRY_TURKISH_DISPLAY_NAMES} from "./country-names-tr.js";

// --- YENİ KONTROL KODUNU BURAYA EKLE ---
console.log("Script çalışmaya başladı. #map elementi:", document.querySelector("#map"));
// '?.' operatörü, #map null ise hata vermesini engeller
console.log("#map içindeki path sayısı:", document.querySelector("#map")?.querySelectorAll("path").length); 
// --- KONTROL KODU SONU ---

const API_BASE_URL = (() => {
    try {
        const metaValue = document.querySelector('meta[name="api-base-url"]')?.getAttribute('content');
        const globalValue = typeof window !== 'undefined' ? window.__API_BASE_URL__ : undefined;
        const queryValue = (typeof location !== 'undefined') ? new URLSearchParams(location.search).get('api') : null;
        const pick = (v) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\/$/, '') : null);
        const chosen = pick(globalValue) || pick(queryValue) || pick(metaValue);
        if (chosen) return chosen;

        const host = (typeof location !== 'undefined' ? location.hostname : '') || '';
        if (host === 'localhost' || host === '127.0.0.1') {
            return 'http://127.0.0.1:8000';
        }
        // Fallback to same origin (useful if API is reverse-proxied under same domain)
        if (typeof location !== 'undefined' && location.origin) {
            return location.origin.replace(/\/$/, '');
        }
    } catch (_) {}
    // Last resort
    return 'http://127.0.0.1:8000';
})();
const containerEl = document.querySelector(".globe-wrapper");
const canvasEl = containerEl ? containerEl.querySelector("#globe-3d") : null;
const svgMapDomEl = document.querySelector("#map");
const svgCountries = svgMapDomEl ? Array.from(svgMapDomEl.querySelectorAll("path")) : [];
const svgCountryDomEl = document.querySelector("#country");
const countryNameEl = document.querySelector(".info span");
const countryPanelEl = document.querySelector(".country-panel");
const countryTitleEl = document.querySelector(".country-title");
const newsListEl = document.querySelector(".news-list");
const backButtonEl = document.querySelector(".back-button");
const profileEl = document.querySelector(".user-profile");
const displayNameEl = profileEl.querySelector("#displayName");
const userLevelEl = profileEl.querySelector("#userLevel");
const xpProgressBarEl = profileEl.querySelector("#xpProgressBar");
const xpTextEl = profileEl.querySelector("#xpText");
const leaderboardBtn = document.querySelector("#leaderboardBtn");
const leaderboardOverlay = document.querySelector(".leaderboard-overlay");
const leaderboardModal = document.querySelector(".leaderboard-modal");
const leaderboardListEl = document.querySelector("#leaderboard-list");
const leaderboardCloseBtn = document.querySelector(".leaderboard-close-btn");
const logoutBtn = document.querySelector("#logoutBtn");

// Quiz elements
const quizBtn = document.querySelector("#quizBtn");
const quizOverlay = document.querySelector(".quiz-overlay");
const quizModal = document.querySelector(".quiz-modal");
const quizCloseBtn = document.querySelector(".quiz-close-btn");
const quizLoading = document.querySelector(".quiz-loading");
const quizContent = document.querySelector("#quizContent");
const quizCompleted = document.querySelector("#quizCompleted");
const quizResults = document.querySelector("#quizResults");
const quizQuestionText = document.querySelector("#quizQuestionText");
const quizOptions = document.querySelector("#quizOptions");
const quizNextBtn = document.querySelector("#quizNextBtn");
const quizProgressText = document.querySelector("#quizProgressText");
const quizProgressFill = document.querySelector("#quizProgressFill");

const AUTH_TOKEN_KEY = "ykAuthToken";
const AUTH_USER_KEY = "ykAuthUser";

// Top search elements
const pickerDropdown = document.getElementById("pickerDropdown");
const modeCountryBtn = document.getElementById("modeCountry");
const modeCategoryBtn = document.getElementById("modeCategory");
let topSearchMode = "country"; // country | category
let selectedCategoryFilter = null; // active category filter for the open country panel

// News category search elements
const categorySearchBtn = document.getElementById("categorySearchBtn");
const categorySearchDropdown = document.getElementById("categorySearchDropdown");
const categorySearchInput = document.getElementById("categorySearchInput");
const categorySearchList = document.getElementById("categorySearchList");
let selectedNewsCategoryFilter = null; // active news category filter

const authOverlayEl = document.querySelector(".auth-overlay");
const authTabs = authOverlayEl ? Array.from(authOverlayEl.querySelectorAll("[data-auth-tab]")) : [];
const loginForm = authOverlayEl ? authOverlayEl.querySelector("#authLoginForm") : null;
const registerForm = authOverlayEl ? authOverlayEl.querySelector("#authRegisterForm") : null;
const authErrorEl = authOverlayEl ? authOverlayEl.querySelector(".auth-error") : null;
const authTitleEl = authOverlayEl ? authOverlayEl.querySelector(".auth-title") : null;

const COUNTRY_EXTRA_ALIASES = {
    "Turkiye": "Türkiye",
    "Republic of Türkiye": "Türkiye",
    "Republic of Turkey": "Türkiye",
    "Cote d'Ivoire": "Fildişi Sahili",
    "Côte d’Ivoire": "Fildişi Sahili",
    "Ivory Coast": "Fildişi Sahili",
    "State of Palestine": "Filistin",
    "Palestinian Territories": "Filistin",
    "United States of America": "Amerika Birleşik Devletleri",
    "USA": "Amerika Birleşik Devletleri",
    "US": "Amerika Birleşik Devletleri",
    "United Kingdom of Great Britain and Northern Ireland": "Birleşik Krallık",
    "ABD": "Amerika Birleşik Devletleri",
    "İngiltere": "İngiltere",
    "United Kingdom": "Birleşik Krallık",
    "Great Britain": "Birleşik Krallık",
    "Italia": "İtalya",
    "Çekya": "Çek Cumhuriyeti",
    "Bulgari stan": "Bulgaristan",
    "Güney Kıbrıs": "Kıbrıs"
};

const COUNTRY_CANONICAL_NAME_OVERRIDES = Object.freeze({
    "Amerika Birleşik Devletleri": "ABD",
    "Güney Kıbrıs Rum Kesimi": "Kıbrıs",
    "Birleşik Krallık": "İngiltere",
    // Backend API'den gelen İngiltere adını Birleşik Krallık olarak eşle
    "İngiltere": "İngiltere"
});

const COUNTRY_LOOKUP_ALIASES = (() => {
    const map = {};
    const assign = (alias, canonical) => {
        if (!alias || !canonical) return;
        const resolvedCanonical = COUNTRY_CANONICAL_NAME_OVERRIDES[canonical] || canonical;
        map[alias] = resolvedCanonical;
    };

    Object.entries(COUNTRY_TURKISH_DISPLAY_NAMES).forEach(([englishName, displayName]) => {
        const resolvedCanonical = COUNTRY_CANONICAL_NAME_OVERRIDES[displayName] || displayName;
        assign(englishName, resolvedCanonical);
        assign(displayName, resolvedCanonical);
    });

    Object.entries(COUNTRY_EXTRA_ALIASES).forEach(([alias, canonical]) => {
        assign(alias, canonical);
    });

    const canonicalValues = new Set(Object.values(map));
    canonicalValues.forEach((canonical) => {
        if (canonical && !map[canonical]) {
            map[canonical] = canonical;
        }
    });

    return Object.freeze(map);
})();

const COUNTRY_LOOKUP_NORMALIZED_ALIASES = (() => {
    const normalized = {};
    Object.entries(COUNTRY_LOOKUP_ALIASES).forEach(([alias, canonical]) => {
        const key = normalizeCountryName(alias);
        if (key && !normalized[key]) {
            normalized[key] = canonical;
        }
    });
    return Object.freeze(normalized);
})();

let newsDataCache = null;
let countryScoresCache = null;
let countryScoresMeta = null;
let highImportanceCountries = new Set(); // 7.0'dan büyük önem değeri olan haberler içeren ülkeler

const countryFillOverrides = new Map();
const svgCountryIndexByName = new Map();
const canonicalToSvgNameMap = new Map();
const canonicalToVectorMap = new Map();

let countryLinksCache = null;
let connectionsGroup = null;
let authState = { token: null, user: null };

const importanceScoreEl = document.querySelector("#importanceScore");
const importanceAvgEl = document.querySelector("#importanceAvg");
const importanceCountEl = document.querySelector("#importanceCount");
const importanceLatestEl = document.querySelector("#importanceLatest");
const importanceNormalizedEl = document.querySelector("#importanceNormalized");
const importanceRankEl = document.querySelector("#importanceRank");
const importanceProgressEl = document.querySelector(".importance-progress");
const importanceProgressFillEl = document.querySelector(".importance-progress-fill");
const legendGradientEl = document.querySelector(".legend-gradient");

let renderer, scene, camera, rayCaster, pointer, controls;
let globeGroup, globeColorMesh, globeStrokesMesh, globeSelectionOuterMesh;

const svgViewBox = [2000, 1000];
const offsetY = -.1;

const params = {
    strokeColor: "#111111",
    defaultColor: "#9a9591",
    hoverColor: "#00C9A2",
    fogColor: "#e4e5e6",
    fogDistance: 2.65,
    strokeWidth: 0.75,  // Optimal sınır kalınlığı
    hiResScalingFactor: 2,
    lowResScalingFactor: .7
}

const importanceColorStops = [
    { stop: 0.0, color: [16, 185, 129] },    // Yeşil - çok az önemli (1-2)
    { stop: 0.3, color: [245, 158, 11] },   // Sarı - az önemli (3-4) 
    { stop: 0.6, color: [251, 191, 36] },   // Turuncu - orta önemli (5-7)
    { stop: 1.0, color: [220, 38, 38] }     // Kırmızı - çok önemli (8-10)
];

const numberFormatter = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
const percentFormatter = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });
const integerFormatter = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });


let hoveredCountryIdx = 6;
let isTouchScreen = false;
let isHoverable = true;
let selectedCountryIdx = null;
let lastIntersectionPoint = null;
let storedCameraState = null;
let cameraZoomTween = null;
let globeRotationTween = null;

const baseMaterialOpacity = {
    color: 1,
    stroke: 1,
    selection: 1
};

const textureLoader = new THREE.TextureLoader();
let staticMapUri;
const bBoxes = [];
const dataUris = [];

function rgbToHex([r, g, b]) {
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function interpolateColor(stops, value) {
    const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
    for (let i = 1; i < stops.length; i++) {
        const prev = stops[i - 1];
        const next = stops[i];
        if (v <= next.stop) {
            const localSpan = next.stop - prev.stop || 1;
            const t = (v - prev.stop) / localSpan;
            return [
                prev.color[0] + (next.color[0] - prev.color[0]) * t,
                prev.color[1] + (next.color[1] - prev.color[1]) * t,
                prev.color[2] + (next.color[2] - prev.color[2]) * t,
            ];
        }
    }
    return stops[stops.length - 1].color;
}

function colorForImportance(value) {
    return rgbToHex(interpolateColor(importanceColorStops, value));
}

function normalizeCountryName(value) {
    return (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function resolveAliasName(name, data) {
    if (!name || !data) return null;
    const hasKey = (key) => {
        if (!key) return false;
        if (typeof data.has === "function") return data.has(key);
        return Object.prototype.hasOwnProperty.call(data, key);
    };
    const getKeys = () => {
        if (typeof data.keys === "function") return Array.from(data.keys());
        return Object.keys(data);
    };

    if (hasKey(name)) return name;
    const alias = COUNTRY_LOOKUP_ALIASES[name];
    if (alias && hasKey(alias)) return alias;
    const normalizedTarget = normalizeCountryName(name);
    if (normalizedTarget) {
        const normalizedAlias = COUNTRY_LOOKUP_NORMALIZED_ALIASES[normalizedTarget];
        if (normalizedAlias) {
            if (hasKey(normalizedAlias)) return normalizedAlias;
            const directAlias = COUNTRY_LOOKUP_ALIASES[normalizedAlias];
            if (directAlias && hasKey(directAlias)) return directAlias;
        }
        const normalizedMatch = getKeys().find((key) => normalizeCountryName(key) === normalizedTarget);
        if (normalizedMatch) return normalizedMatch;
    }
    const keys = getKeys();
    const match = keys.find((key) => normalizeCountryName(key) === normalizedTarget);
    return match || null;
}

function canonicalizeCountryName(name) {
    if (!name) return null;
    const text = String(name).trim();
    if (!text) return null;
    const direct = COUNTRY_LOOKUP_ALIASES[text];
    if (direct) return direct;
    const normalized = normalizeCountryName(text);
    if (normalized) {
        const normalizedCanonical = COUNTRY_LOOKUP_NORMALIZED_ALIASES[normalized];
        if (normalizedCanonical) return normalizedCanonical;
    }
    return text;
}

function buildCountryIndexMaps() {
    if (!svgCountries.length) return;

    svgCountryIndexByName.clear();
    canonicalToSvgNameMap.clear();
    svgCountries.forEach((path, idx) => {
        const svgName = path.getAttribute("data-name");
        if (svgName) {
            svgCountryIndexByName.set(svgName, idx);
        }
    });

    const svgNameSet = new Set(svgCountryIndexByName.keys());
    Object.entries(COUNTRY_LOOKUP_ALIASES).forEach(([alias, canonical]) => {
        if (!canonical || !svgNameSet.has(alias) || canonicalToSvgNameMap.has(canonical)) return;
        canonicalToSvgNameMap.set(canonical, alias);
    });

    svgNameSet.forEach((svgName) => {
        const canonical = canonicalizeCountryName(svgName);
        if (canonical && !canonicalToSvgNameMap.has(canonical)) {
            canonicalToSvgNameMap.set(canonical, svgName);
        }
    });

    canonicalToVectorMap.clear();
    canonicalToSvgNameMap.forEach((svgName, canonical) => {
        const idx = svgCountryIndexByName.get(svgName);
        if (typeof idx === "number") {
            const vec = computeFocusVectorFromIdx(idx);
            if (vec) {
                canonicalToVectorMap.set(canonical, vec);
            }
        }
    });
}

function getSvgNameForCanonical(canonicalName) {
    if (!canonicalName) return null;
    if (!canonicalToSvgNameMap.size) buildCountryIndexMaps();
    return canonicalToSvgNameMap.get(canonicalName) || null;
}

function getCountryVectorByName(name) {
    const canonical = canonicalizeCountryName(name);
    if (!canonical) return null;
    if (!canonicalToVectorMap.size) buildCountryIndexMaps();
    let baseVector = canonicalToVectorMap.get(canonical);
    if (!baseVector) {
        const normalized = normalizeCountryName(canonical);
        if (normalized) {
            const fallbackCanonical = COUNTRY_LOOKUP_NORMALIZED_ALIASES[normalized];
            if (fallbackCanonical && canonicalToVectorMap.has(fallbackCanonical)) {
                baseVector = canonicalToVectorMap.get(fallbackCanonical);
            }
            if (!baseVector) {
                const matchKey = Array.from(canonicalToVectorMap.keys()).find((key) => normalizeCountryName(key) === normalized);
                if (matchKey) {
                    baseVector = canonicalToVectorMap.get(matchKey);
                }
            }
        }
    }
    return baseVector ? baseVector.clone() : null;
}

function disposeMaterial(material) {
    if (!material) return;
    if (Array.isArray(material)) {
        material.forEach((m) => disposeMaterial(m));
    } else if (typeof material.dispose === "function") {
        material.dispose();
    }
}

function clearGroup(group) {
    if (!group) return;
    for (let i = group.children.length - 1; i >= 0; i--) {
        const child = group.children[i];
        group.remove(child);
        if (child.geometry && typeof child.geometry.dispose === "function") {
            child.geometry.dispose();
        }
        disposeMaterial(child.material);
    }
}

function updateLegendGradient() {
    if (!legendGradientEl) return;
    const gradientStops = importanceColorStops
        .map((stop) => `${rgbToHex(stop.color)} ${Math.round(stop.stop * 100)}%`)
        .join(", ");
    legendGradientEl.style.background = `linear-gradient(90deg, ${gradientStops})`;
}

authTabs.forEach((tab) => {
    tab.addEventListener('click', () => setAuthMode(tab.dataset.authTab));
});
if (loginForm) loginForm.addEventListener('submit', handleLoginSubmit);
if (registerForm) registerForm.addEventListener('submit', handleRegisterSubmit);
if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);

bootstrap();
updateLegendGradient();

// Leaderboard event listeners
leaderboardBtn.addEventListener('click', showLeaderboard);
leaderboardOverlay.addEventListener('click', hideLeaderboard);
leaderboardCloseBtn.addEventListener('click', hideLeaderboard);
leaderboardModal.addEventListener('click', (event) => event.stopPropagation());

// Quiz event listeners
if (quizBtn) {
    console.log('Quiz butonu bulundu, event listener ekleniyor');
    quizBtn.addEventListener('click', () => {
        console.log('Quiz butonuna tıklandı!');
        openQuiz();
    });
} else {
    console.error('Quiz butonu bulunamadı!');
}

if (quizNextBtn) {
    console.log('Quiz Next butonu bulundu, event listener ekleniyor');
    quizNextBtn.addEventListener('click', () => {
        console.log('Quiz Next butonuna tıklandı!');
        if (!quizNextBtn.disabled) {
            handleNextQuestion();
        }
    });
} else {
    console.error('Quiz Next butonu bulunamadı!');
}

// Quiz X (close) button
if (quizCloseBtn) {
    console.log('Quiz X butonu bulundu, event listener ekleniyor');
    quizCloseBtn.addEventListener('click', (e) => {
        console.log('Quiz X butonuna tıklandı!');
        e.stopPropagation(); // Modal'a ulaşmasın
        closeQuiz();
    });
} else {
    console.error('Quiz X butonu bulunamadı!');
}

if (quizOverlay) {
    quizOverlay.addEventListener('click', (e) => {
        if (e.target === quizOverlay) closeQuiz();
    });
}
if (quizModal) {
    // Quiz modal içindeki tıklamaların overlay'e ulaşmasını engelle
    // AMA close butonlar için exception bırak
    quizModal.addEventListener('click', (event) => {
        // Eğer close button değilse, propagation'ı durdur
        if (!event.target.classList.contains('quiz-close-action-btn') && 
            !event.target.classList.contains('quiz-close-btn')) {
            event.stopPropagation();
        }
    });
}

// Search mode toggle behavior
if (modeCountryBtn && modeCategoryBtn) {
    const toggleMode = (mode) => {
        const isSame = topSearchMode === mode;
        const isOpen = pickerDropdown && !pickerDropdown.hidden;
        topSearchMode = mode;
        modeCountryBtn.classList.toggle('active', mode === 'country');
        modeCountryBtn.setAttribute('aria-selected', String(mode === 'country'));
        modeCategoryBtn.classList.toggle('active', mode === 'category');
        modeCategoryBtn.setAttribute('aria-selected', String(mode === 'category'));
        if (isSame && isOpen) {
            closePicker();
        } else {
            openPicker();
        }
    };
    modeCountryBtn.addEventListener('click', () => toggleMode('country'));
    modeCategoryBtn.addEventListener('click', () => toggleMode('category'));
}

// Picker open/close and population
function closePicker() {
    if (!pickerDropdown) return;
    pickerDropdown.hidden = true;
    pickerDropdown.innerHTML = '';
}

function openPicker() {
    if (!pickerDropdown) return;
    pickerDropdown.hidden = false;
    if (topSearchMode === 'country') {
        renderAllCountries();
    } else {
        renderAllCategories();
    }
}

// Quiz Analysis event listeners
const quizAnalysisBtn = document.getElementById('quizAnalysisBtn');
const quizAnalysisOverlay = document.querySelector('.quiz-analysis-overlay');
const quizAnalysisCloseBtn = document.querySelector('.quiz-analysis-close-btn');
const quizAnalysisModal = document.querySelector('.quiz-analysis-modal');

console.log('Quiz Analysis Btn bulundu mu?', quizAnalysisBtn);
console.log('Quiz Analysis Overlay bulundu mu?', quizAnalysisOverlay);

if (quizAnalysisBtn) {
    quizAnalysisBtn.addEventListener('click', (e) => {
        console.log('Quiz Analysis butonuna tıklandı!', e);
        showQuizAnalysis();
    });
    console.log('Quiz Analysis butonu event listener eklendi');
} else {
    console.error('Quiz Analysis butonu bulunamadı!');
}
if (quizAnalysisOverlay) {
    quizAnalysisOverlay.addEventListener('click', hideQuizAnalysis);
}
if (quizAnalysisCloseBtn) {
    quizAnalysisCloseBtn.addEventListener('click', hideQuizAnalysis);
}
if (quizAnalysisModal) {
    quizAnalysisModal.addEventListener('click', (event) => event.stopPropagation());
}

// Quiz close action buttons (with double-click protection)
let isQuizClosing = false;
document.addEventListener('click', (e) => {
    if (e.target.classList.contains('quiz-close-action-btn')) {
        console.log('Quiz close action butonuna tıklandı!');
        if (isQuizClosing) {
            console.log('Double-click koruması aktif, işlem iptal');
            return; // Prevent double-click
        }
        isQuizClosing = true;
        closeQuiz();
        setTimeout(() => { isQuizClosing = false; }, 500);
    }
});

document.addEventListener('click', (e) => {
    if (!pickerDropdown || pickerDropdown.hidden) return;
    const within = e.target === pickerDropdown || pickerDropdown.contains(e.target) || e.target === modeCountryBtn || e.target === modeCategoryBtn;
    if (!within) closePicker();
});

// News category search event listeners
if (categorySearchBtn) {
    categorySearchBtn.addEventListener('click', toggleCategorySearch);
}

if (categorySearchInput) {
    categorySearchInput.addEventListener('input', filterCategories);
}

// Close category search when clicking outside
document.addEventListener('click', (e) => {
    if (categorySearchDropdown && !categorySearchDropdown.hidden) {
        const within = e.target === categorySearchBtn || 
                      categorySearchDropdown.contains(e.target) || 
                      e.target === categorySearchBtn;
        if (!within) closeCategorySearch();
    }
});

function renderAllCountries() {
    if (!pickerDropdown) return;
    const container = document.createElement('div');
    const searchRow = document.createElement('div');
    searchRow.className = 'picker-search';
    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Ülke ara...';
    searchInput.setAttribute('aria-label', 'Ülke ara');
    searchRow.appendChild(searchInput);
    const list = document.createElement('div');
    list.className = 'picker-list';
    // Ensure index is ready
    if (!svgCountryIndexByName.size) buildCountryIndexMaps();
    const names = Array.from(svgCountryIndexByName.keys()).sort((a,b)=>a.localeCompare(b,'tr'));
    const addItems = (filterText = '') => {
        list.innerHTML = '';
        const ft = (filterText || '').toLocaleLowerCase('tr');
        names.forEach((svgName) => {
            const display = COUNTRY_TURKISH_DISPLAY_NAMES[svgName] || svgName;
            const hay = display.toLocaleLowerCase('tr');
            if (ft && !hay.includes(ft)) return;
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'picker-item';
            item.textContent = display;
            item.addEventListener('click', () => {
                selectedCategoryFilter = null;
                const idx = svgCountryIndexByName.get(svgName);
                if (typeof idx === 'number') enterCountry(idx);
                closePicker();
            });
            list.appendChild(item);
        });
    };
    addItems('');

    searchInput.addEventListener('input', () => addItems(searchInput.value));
    const title = document.createElement('div');
    title.className = 'picker-section-title';
    title.textContent = 'Tüm Ülkeler';
    pickerDropdown.innerHTML = '';
    pickerDropdown.appendChild(title);
    container.appendChild(searchRow);
    container.appendChild(list);
    pickerDropdown.appendChild(container);
}

async function renderAllCategories() {
    if (!pickerDropdown) return;
    const data = await loadNewsData();
    const categorySet = new Set();
    Object.values(data || {}).forEach((perCountry) => {
        Object.keys(perCountry || {}).forEach((cat) => {
            const key = String(cat || '').trim();
            if (key) categorySet.add(key);
        });
    });
    const categories = Array.from(categorySet).sort((a,b)=>a.localeCompare(b,'tr'));
    const list = document.createElement('div');
    list.className = 'picker-list';
    const categoryDisplayNames = {
        'guncel': 'Güncel',
        'dunya': 'Dünya',
        'ekonomi': 'Ekonomi',
        'spor': 'Spor'
    };
    
    categories.forEach((cat) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'picker-item';
        const displayName = categoryDisplayNames[cat.toLowerCase()] || cat;
        item.textContent = displayName;
        item.addEventListener('click', async () => {
            selectedCategoryFilter = cat;
            if (typeof selectedCountryIdx === 'number') {
                // Stay on current country and filter
                populateCountryDetail(selectedCountryIdx);
            } else {
                // find first country that has this category
                for (const [countryKey, perCountry] of Object.entries(data || {})) {
                    if (perCountry && Object.prototype.hasOwnProperty.call(perCountry, cat)) {
                        const canonical = canonicalizeCountryName(countryKey);
                        const svgName = getSvgNameForCanonical(canonical) || countryKey;
                        const idx = svgCountryIndexByName.get(svgName);
                        if (typeof idx === 'number') enterCountry(idx);
                        break;
                    }
                }
            }
            closePicker();
        });
        list.appendChild(item);
    });
    const title = document.createElement('div');
    title.className = 'picker-section-title';
    title.textContent = 'Tüm Kategoriler';
    pickerDropdown.innerHTML = '';
    pickerDropdown.appendChild(title);
    pickerDropdown.appendChild(list);
}

// News category search functions
function toggleCategorySearch() {
    if (!categorySearchDropdown) return;
    
    if (categorySearchDropdown.hidden) {
        openCategorySearch();
    } else {
        closeCategorySearch();
    }
}

function openCategorySearch() {
    if (!categorySearchDropdown) return;
    
    categorySearchDropdown.hidden = false;
    categorySearchInput.value = '';
    renderNewsCategories();
    categorySearchInput.focus();
}

function closeCategorySearch() {
    if (!categorySearchDropdown) return;
    
    categorySearchDropdown.hidden = true;
    categorySearchList.innerHTML = '';
}

async function renderNewsCategories() {
    if (!categorySearchList) return;
    
    try {
        const data = await loadNewsData();
        const categorySet = new Set();
        
        // Get all categories from the current country's data
        if (typeof selectedCountryIdx === 'number') {
            const countryName = getCountryNameByIdx(selectedCountryIdx);
            const key = resolveCountryKey(countryName, data);
            const perCountry = key ? data[key] : undefined;
            
            if (perCountry) {
                Object.keys(perCountry).forEach((cat) => {
                    const categoryName = String(cat || '').trim();
                    if (categoryName) categorySet.add(categoryName);
                });
            }
        }
        
        // If no country is selected or no categories found, get all categories
        if (categorySet.size === 0) {
            Object.values(data || {}).forEach((perCountry) => {
                Object.keys(perCountry || {}).forEach((cat) => {
                    const key = String(cat || '').trim();
                    if (key) categorySet.add(key);
                });
            });
        }
        
        const categories = Array.from(categorySet).sort((a, b) => a.localeCompare(b, 'tr'));
        
        categorySearchList.innerHTML = '';
        
        // Add "Tüm Kategoriler" option
        const allCategoriesItem = document.createElement('div');
        allCategoriesItem.className = 'category-search-item';
        allCategoriesItem.textContent = 'Tüm Kategoriler';
        allCategoriesItem.addEventListener('click', () => {
            selectedNewsCategoryFilter = null;
            closeCategorySearch();
            if (typeof selectedCountryIdx === 'number') {
                populateCountryDetail(selectedCountryIdx);
            }
        });
        if (!selectedNewsCategoryFilter) {
            allCategoriesItem.classList.add('active');
        }
        categorySearchList.appendChild(allCategoriesItem);
        
        // Add individual categories
        const categoryDisplayNames = {
            'guncel': 'Güncel',
            'dunya': 'Dünya',
            'ekonomi': 'Ekonomi',
            'spor': 'Spor'
        };
        
        categories.forEach((category) => {
            const item = document.createElement('div');
            item.className = 'category-search-item';
            const displayName = categoryDisplayNames[category.toLowerCase()] || category;
            item.textContent = displayName;
            if (selectedNewsCategoryFilter === category) {
                item.classList.add('active');
            }
            
            item.addEventListener('click', () => {
                selectedNewsCategoryFilter = category;
                closeCategorySearch();
                if (typeof selectedCountryIdx === 'number') {
                    populateCountryDetail(selectedCountryIdx);
                }
            });
            
            categorySearchList.appendChild(item);
        });
        
    } catch (error) {
        console.error('Kategoriler yüklenirken hata oluştu:', error);
        categorySearchList.innerHTML = '<div class="category-search-item">Kategoriler yüklenemedi</div>';
    }
}

function filterCategories() {
    if (!categorySearchInput || !categorySearchList) return;
    
    const searchTerm = categorySearchInput.value.toLowerCase();
    const items = categorySearchList.querySelectorAll('.category-search-item');
    
    items.forEach((item) => {
        const text = item.textContent.toLowerCase();
        if (text.includes(searchTerm)) {
            item.style.display = 'block';
        } else {
            item.style.display = 'none';
        }
    });
}

function bootstrap() {
    try {
        // YENİ EKLENEN KONTROL
        // Scriptin en başında svgCountries zaten tanımlı, onu burada tekrar kontrol ediyoruz.
        if (svgCountries.length === 0) {
            // Bu hatayı konsolda büyük ve kırmızı olarak göreceksin.
            console.error("KRİTİK HATA: Harita verisi bulunamadı! Lütfen index.html dosyasındaki <svg id='map'> etiketinin içini ülke <path> verileriyle doldurun.");
            return; // Harita yüklenemeyeceği için fonksiyonu burada durdur.
        }

        // Eski kontrol (bu kalabilir)
        if (!containerEl || !canvasEl || !svgMapDomEl) {
            console.error("Gerekli DOM elemanları bulunamadı", { containerEl, canvasEl, svgMapDomEl });
            return;
        }
        
        initUserProfile();
        initScene();
        createControls();
        
        // 3D Globe marker'larını yükle (globe hazır olduktan sonra)
        setTimeout(() => {
            display3DHighImportanceMarkers();
        }, 3000); // 3 saniye bekle, globe texture'ları yüklensin
        
        // 3D Marker'ları 30 saniyede bir güncelle
        setInterval(() => {
            display3DHighImportanceMarkers();
        }, 30000);
        
        loadCountryScores()
            .then(() => {
                applyCountryImportanceColors();
            })
            .catch((error) => {
                console.warn("Önem skoru verisi ilk yüklemede alınamadı.", error);
            });
        
        // Yüksek önem değerine sahip ülkeleri yükle ve işaretle
        loadHighImportanceCountries()
            .then(() => {
                addHighImportanceMarkers();
            })
            .catch((error) => {
                console.warn("Yüksek önem değerli ülkeler yüklenemedi.", error);
            });
        
        // Bağlantı çizgileri kaldırıldı
        // renderCountryConnections().catch((error) => {
        //     console.warn("Ülke bağlantıları görselleştirilemedi.", error);
        // });
        // make the country panel inert by default to avoid focus being trapped
        try { if (countryPanelEl) countryPanelEl.inert = true; } catch (e) { /* ignore */ }
        window.addEventListener("resize", updateSize);
    } catch (err) {
        console.error("Uygulama başlatma hatası:", err);
    }
}


containerEl && containerEl.addEventListener("touchstart", (e) => {
    isTouchScreen = true;
});
containerEl && containerEl.addEventListener("mousemove", (e) => {
    updateMousePosition(e.clientX, e.clientY);
});
containerEl && containerEl.addEventListener("click", (e) => {
    console.log("Küreye tıklandı!"); 

    updateMousePosition(e.clientX, e.clientY);
    if (!isHoverable) {
        console.log("Tıklama engellendi (isHoverable = false). Küre dönüyor olabilir."); // 
        return;
    }
    
    rayCaster.setFromCamera(pointer, camera);
    
    const intersects = rayCaster.intersectObject(globeColorMesh); 

    console.log("Kesişen obje sayısı:", intersects.length);

    if (intersects.length > 0) {
        console.log("Panel açılıyor, ülke indeksi:", hoveredCountryIdx); 
        const intersectionPoint = intersects[0].point.clone();
        lastIntersectionPoint = intersectionPoint;
        enterCountry(hoveredCountryIdx, intersectionPoint);
    } else {
        console.log("Tıklama küre ile kesişmedi."); 
    }
});

if (backButtonEl) {
    backButtonEl.addEventListener("click", () => {
        exitCountry();
    });
}

function updateMousePosition(eX, eY) {
    const rect = containerEl.getBoundingClientRect();
    pointer.x = ((eX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -(((eY - rect.top) / rect.height) * 2 - 1);
}


function initScene() {
    renderer = new THREE.WebGLRenderer({canvas: canvasEl, alpha: true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(params.fogColor, 0, params.fogDistance);

    // Kamera boyutları ve pozisyonu küre büyümesine göre ayarlandı
    camera = new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0, 3.5);
    camera.position.z = 1.6;  // 1.3'ten 1.6'ya artırıldı

    globeGroup = new THREE.Group();
    scene.add(globeGroup);

    rayCaster = new THREE.Raycaster();
    rayCaster.far = 1.44;  // Küre büyüdüğü için 1.15'ten 1.44'e artırıldı (1.15 * 1.25)
    pointer = new THREE.Vector2(-1, -1);

    createOrbitControls();
    createGlobe();
    prepareHiResTextures();
    prepareLowResTextures();


    updateSize();

    gsap.ticker.add(render);
}
function cloneGroupedNews(obj) {
    try {
        return obj ? JSON.parse(JSON.stringify(obj)) : {};
    } catch (_) {
        return obj || {};
    }
}

function mergeGroupedNews(base = {}, extra = {}) {
    const result = cloneGroupedNews(base);
    Object.entries(extra || {}).forEach(([country, categories]) => {
        if (!country) return;
        if (!result[country]) result[country] = {};
        Object.entries(categories || {}).forEach(([categoryName, items]) => {
            if (!categoryName) return;
            if (!result[country][categoryName]) result[country][categoryName] = [];
            result[country][categoryName] = result[country][categoryName].concat(items || []);
        });
    });
    return result;
}

function resolveMediaUrl(url) {
    if (!url) return null;
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith("/")) return `${API_BASE_URL}${url}`;
    return url;
}

async function loadNewsData() {
    if (newsDataCache) return newsDataCache;

    const legacyData = window.NEWS_DATA && Object.keys(window.NEWS_DATA).length
        ? cloneGroupedNews(window.NEWS_DATA)
        : {};

    newsDataCache = legacyData;

    try {
        const resp = await fetch(`${API_BASE_URL}/articles?limit=200`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        if (!resp.ok) throw new Error(`Makale API hatası: ${resp.status}`);
        const payload = await resp.json();
        const items = Array.isArray(payload?.items) ? payload.items : [];
        if (items.length) {
            const grouped = groupArticlesByCountry(items);
            newsDataCache = mergeGroupedNews(newsDataCache, grouped);
        }
    } catch (error) {
        if (!newsDataCache) newsDataCache = {};
        console.warn("Makale API erişilemedi, yerel verilere dönülüyor.", error);
    }

    return newsDataCache || {};
}

// Yüksek önem puanlı haberleri yükle (onem_puani > 7.0)
async function loadHighImportanceNews() {
    const categories = ['dunya', 'ekonomi', 'guncel', 'spor'];
    const highImportanceItems = [];
    
    for (const category of categories) {
        try {
            // apps/ klasöründen data/ klasörüne erişim için bir üst klasöre çık
            const response = await fetch(`../data/harita_eklentisi_verileri/onem_skorlariyla_siniflandirilmis_haberler/onem_derecelendirilmis_veriler/derecelendirilmis_${category}.json`);
            if (response.ok) {
                const data = await response.json();
                console.log(`${category} kategorisi: ${data.length} haber yüklendi`);
                // onem_puani > 7.0 olan haberleri filtrele
                const filtered = data.filter(item => item.onem_puani && item.onem_puani > 7.0);
                console.log(`${category} kategorisi: ${filtered.length} yüksek önemli haber bulundu`);
                highImportanceItems.push(...filtered);
            } else {
                console.warn(`${category} kategorisi yanıt hatası: ${response.status}`);
            }
        } catch (error) {
            console.warn(`${category} kategorisi için yüksek önem puanlı haberler yüklenemedi:`, error);
        }
    }
    
    console.log(`Toplam yüksek önemli haber sayısı: ${highImportanceItems.length}`);
    return highImportanceItems;
}

// Haritada yüksek önem puanlı haberleri göster
async function displayHighImportanceMarkers() {
    // Önce mevcut işaretçileri temizle
    const existingMarkers = svgMapDomEl.querySelectorAll('.high-importance-marker');
    existingMarkers.forEach(marker => marker.remove());
    
    const highImportanceNews = await loadHighImportanceNews();
    console.log(`Yüklenen yüksek önem puanlı haber sayısı: ${highImportanceNews.length}`);
    
    // Her haber için haritada nokta oluştur
    highImportanceNews.forEach(newsItem => {
        console.log('Haber aciklama:', newsItem.aciklama?.substring(0, 100));
        
        // Haberin içeriğinden ülke bilgisini çıkar
        const countryName = extractCountryFromNews(newsItem);
        if (!countryName) {
            console.log('Ülke bulunamadı:', newsItem.aciklama?.substring(0, 50));
            return;
        }
        
        console.log(`İşaretleniyor - Ülke: ${countryName}, Önem: ${newsItem.onem_puani}`);
        
        // Ülkenin SVG path elementini bul
        const countryPath = svgCountries.find(path => {
            const pathName = path.getAttribute('data-name');
            const normalized1 = normalizeCountryName(pathName);
            const normalized2 = normalizeCountryName(countryName);
            return normalized1 === normalized2;
        });
        
        if (countryPath) {
            // Path'in merkez noktasını hesapla
            const bbox = countryPath.getBBox();
            const centerX = bbox.x + bbox.width / 2;
            const centerY = bbox.y + bbox.height / 2;
            
            // Kırmızı nokta grubu oluştur
            const markerGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            markerGroup.setAttribute('class', 'high-importance-marker');
            markerGroup.setAttribute('data-news-guid', newsItem.guid);
            markerGroup.setAttribute('data-importance', newsItem.onem_puani);
            markerGroup.setAttribute('data-country', countryName);
            markerGroup.style.pointerEvents = 'all'; // Tıklanabilir yap
            
            // Dış halka - yanıp sönen (JavaScript animasyonlu)
            const pulseCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            pulseCircle.setAttribute('class', 'marker-pulse');
            pulseCircle.setAttribute('cx', centerX);
            pulseCircle.setAttribute('cy', centerY);
            pulseCircle.setAttribute('r', '8');
            pulseCircle.setAttribute('fill', 'none');
            pulseCircle.setAttribute('stroke', '#ff0000');
            pulseCircle.setAttribute('stroke-width', '3');
            pulseCircle.setAttribute('opacity', '0.8');
            
            // Ana kırmızı nokta (JavaScript animasyonlu)
            const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            circle.setAttribute('class', 'marker-dot');
            circle.setAttribute('cx', centerX);
            circle.setAttribute('cy', centerY);
            circle.setAttribute('r', '8');
            circle.setAttribute('fill', '#ff0000');
            circle.setAttribute('stroke', '#ffffff');
            circle.setAttribute('stroke-width', '3');
            circle.setAttribute('opacity', '1');
            
            // JavaScript ile yanıp sönme animasyonu
            let phase = 0;
            const animateMarker = () => {
                phase += 0.08; // Daha hızlı animasyon
                
                // Ana nokta - opacity yanıp sönmesi (0.4 ile 1.0 arası)
                const dotOpacity = 0.7 + 0.3 * Math.sin(phase);
                circle.setAttribute('opacity', dotOpacity);
                
                // Dış halka - genişleyip solan efekt
                const sinValue = Math.abs(Math.sin(phase * 0.5)); // 0 ile 1 arası
                const pulseRadius = 8 + 12 * sinValue; // 8 ile 20 arası
                const pulseOpacity = 0.9 * (1 - sinValue); // 0.9 ile 0 arası
                pulseCircle.setAttribute('r', pulseRadius);
                pulseCircle.setAttribute('opacity', pulseOpacity);
            };
            
            // 60 FPS animasyon
            setInterval(animateMarker, 1000 / 60);
            
            // Önce halka sonra nokta ekle (z-index sırası için)
            markerGroup.appendChild(pulseCircle);
            markerGroup.appendChild(circle);
            
            // Tıklama olayı ekle
            markerGroup.style.cursor = 'pointer';
            markerGroup.addEventListener('click', (e) => {
                e.stopPropagation();
                alert(`🔴 Yüksek Öneme Sahip Haber\n\nÜlke: ${countryName}\nÖnem Puanı: ${newsItem.onem_puani}\n\n${newsItem.aciklama}`);
            });
            
            // Hover efekti
            markerGroup.addEventListener('mouseenter', () => {
                circle.setAttribute('r', '12');
                circle.setAttribute('fill', '#ff3333');
            });
            
            markerGroup.addEventListener('mouseleave', () => {
                circle.setAttribute('r', '8');
                circle.setAttribute('fill', '#ff0000');
            });
            
            // Haritaya ekle
            svgMapDomEl.appendChild(markerGroup);
        } else {
            console.log(`SVG path bulunamadı: ${countryName}`);
        }
    });
    
    console.log(`Haritada ${document.querySelectorAll('.high-importance-marker').length} işaretçi gösteriliyor`);
}


// Haberden ülke adını çıkar (geliştirilmiş versiyon)
function extractCountryFromNews(newsItem) {
    const description = (newsItem.aciklama || '').toLowerCase();
    
    // Türkçe -> İngilizce ülke ismi haritası (SVG data-name ile eşleşmesi için)
    const turkishToEnglish = {
        'türkiye': 'Turkey',
        'türkiyenin': 'Turkey',
        'türkiyede': 'Turkey',
        'israil': 'Israel',
        'israilin': 'Israel',
        'israilde': 'Israel',
        'filistin': 'Palestine',
        'filistinin': 'Palestine',
        'filistinde': 'Palestine',
        'gazze': 'Palestine',
        'gazzenin': 'Palestine',
        'gazzede': 'Palestine',
        'abd': 'United States of America',
        'usa': 'United States of America',
        'amerika': 'United States of America',
        'ingiltere': 'United Kingdom',
        'ingilterenin': 'United Kingdom',
        'vietnam': 'Vietnam',
        'vietnamda': 'Vietnam',
        'çekya': 'Czech Republic',
        'moldova': 'Moldova',
        'isviçre': 'Switzerland',
        'isvicre': 'Switzerland'
    };
    
    // En uzun eşleşmeyi bul (daha spesifik ülke adları öncelikli)
    let bestMatch = null;
    let bestMatchLength = 0;
    
    for (const [turkishName, englishName] of Object.entries(turkishToEnglish)) {
        const regex = new RegExp(`\\b${turkishName.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}`, 'i');
        if (regex.test(description)) {
            if (turkishName.length > bestMatchLength) {
                bestMatch = englishName;
                bestMatchLength = turkishName.length;
            }
        }
    }
    
    return bestMatch;
}

// Resolve a country key in data using case/diacritic-insensitive compare and aliases
function resolveCountryKey(countryName, dataObj) {
    if (!dataObj) return null;
    return resolveAliasName(countryName, dataObj);
}


async function loadCountryScores(forceRefresh = false) {
    if (countryScoresCache && !forceRefresh) {
        return countryScoresCache;
    }

    const emptyPayload = {
        byName: new Map(),
        byNormalized: new Map(),
        list: []
    };

    try {
        const resp = await fetch(`${API_BASE_URL}/country-scores`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        if (!resp.ok) throw new Error(`Önem skorları alınamadı (${resp.status})`);

        const payload = await resp.json();
        const countries = payload?.countries || {};
        const entries = Object.entries(countries).map(([name, stats]) => {
            const normalized = Math.max(0, Math.min(1, Number(stats?.normalized ?? 0)));
            return {
                name,
                normalized,
                score: Number(stats?.score ?? 0),
                articleCount: Number(stats?.article_count ?? 0),
                avgImportance: typeof stats?.avg_importance === "number" ? stats.avg_importance : null,
                latestImportance: typeof stats?.latest_importance === "number" ? stats.latest_importance : null,
                latestPublishedAt: stats?.latest_published_at || null
            };
        });

        entries.sort((a, b) => b.normalized - a.normalized);

        const byName = new Map();
        const byNormalized = new Map();

        entries.forEach((entry, idx) => {
            entry.rank = idx + 1;
            byName.set(entry.name, entry);
            byNormalized.set(normalizeCountryName(entry.name), entry);
        });

        Object.entries(COUNTRY_LOOKUP_ALIASES).forEach(([alias, canonical]) => {
            const canonicalEntry = byName.get(canonical) || byName.get(alias) || byNormalized.get(normalizeCountryName(canonical));
            if (canonicalEntry) {
                byName.set(alias, canonicalEntry);
                byNormalized.set(normalizeCountryName(alias), canonicalEntry);
            }
        });

        countryScoresCache = { byName, byNormalized, list: entries };
        countryScoresMeta = {
            generatedAt: payload?.generated_at || null,
            decayDays: payload?.decay_days || null,
            totalCountries: entries.length
        };
        return countryScoresCache;
    } catch (error) {
        console.warn("Önem skorları alınamadı, varsayılan renklere geri dönülüyor.", error);
        countryScoresCache = emptyPayload;
        countryScoresMeta = { generatedAt: null, decayDays: null, totalCountries: 0 };
        return countryScoresCache;
    }
}

async function loadHighImportanceCountries() {
    try {
        const resp = await fetch(`${API_BASE_URL}/articles?limit=200`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        if (!resp.ok) throw new Error(`Makaleler alınamadı (${resp.status})`);
        
        const payload = await resp.json();
        const articles = payload?.items || [];
        
        highImportanceCountries.clear();
        
        // 7.0'dan büyük önem puanına sahip haberler için ülkeleri bul
        articles.forEach(article => {
            const importance = article?.importance_score || 0;
            if (importance > 7.0) {
                const country = article?.country;
                if (country) {
                    highImportanceCountries.add(country);
                    console.log(`Yüksek önem bulundu: ${country} (${importance})`);
                }
            }
        });
        
        console.log("Yüksek önem değerine sahip ülkeler:", Array.from(highImportanceCountries));
        return highImportanceCountries;
    } catch (error) {
        console.warn("Yüksek önem değerli ülkeler alınamadı.", error);
        return highImportanceCountries;
    }
}

async function loadCountryLinks(forceRefresh = false) {
    if (countryLinksCache && !forceRefresh) {
        return countryLinksCache;
    }

    try {
        const resp = await fetch(`${API_BASE_URL}/country-links?limit=200`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        if (!resp.ok) throw new Error(`Bağlantı verisi alınamadı (${resp.status})`);
        const payload = await resp.json();
        const links = Array.isArray(payload?.links) ? payload.links : [];
        countryLinksCache = { links, generated_at: payload?.generated_at || null };
    } catch (error) {
        console.warn("Ülke bağlantıları yüklenemedi.", error);
        countryLinksCache = { links: [], generated_at: null };
    }

    return countryLinksCache;
}

function createConnectionArc(startVec, endVec, weight = 1, options = {}) {
    if (!startVec || !endVec) return null;
    // Küre 1.25 kat büyük olduğu için vektörleri de ölçeklendiriyoruz
    const start = startVec.clone().normalize().multiplyScalar(1.26);  // 1.01 * 1.25
    const end = endVec.clone().normalize().multiplyScalar(1.26);
    const mid = start.clone().add(end).normalize().multiplyScalar(1.5);  // 1.2 * 1.25
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const segments = 64;
    const radius = 0.003 + Math.min(Number.isFinite(weight) ? weight : 1, 12) * 0.0012;
    const geometry = new THREE.TubeGeometry(curve, segments, radius, 12, false);
    const color = options.color || "#ffe6a0";
    const opacity = Math.max(0, Math.min(1, options.opacity ?? 0.7));
    const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(color),
        transparent: true,
        opacity,
        blending: options.blending || THREE.AdditiveBlending,
        depthWrite: false
    });
    return new THREE.Mesh(geometry, material);
}

async function renderCountryConnections() {
    if (!connectionsGroup) return;
    const payload = await loadCountryLinks();
    clearGroup(connectionsGroup);

    const links = Array.isArray(payload?.links) ? payload.links : [];
    if (!links.length) return;

    // Çoklu bağlantıları grupla - aynı kaynak ülkeden çıkan bağlantıları say
    const connectionCounts = new Map();
    const importantLinks = links.filter((link) => {
        const sourceCanonical = canonicalizeCountryName(link?.source);
        const targetCanonical = canonicalizeCountryName(link?.target);
        const sourceImportance = findCountryImportanceEntry(link?.source) || findCountryImportanceEntry(sourceCanonical);
        const targetImportance = findCountryImportanceEntry(link?.target) || findCountryImportanceEntry(targetCanonical);
        
        const importanceValues = [];
        if (sourceImportance && Number.isFinite(sourceImportance.normalized)) {
            importanceValues.push(sourceImportance.normalized);
        }
        if (targetImportance && Number.isFinite(targetImportance.normalized)) {
            importanceValues.push(targetImportance.normalized);
        }
        
        const avgImportance = importanceValues.length
            ? importanceValues.reduce((sum, value) => sum + value, 0) / importanceValues.length
            : 0;
            
        // Bağlantı sayısını takip et
        const sourceKey = sourceCanonical || link?.source;
        if (sourceKey) {
            connectionCounts.set(sourceKey, (connectionCounts.get(sourceKey) || 0) + 1);
        }
            
        return avgImportance > 0.3; // Sadece önemli bağlantıları göster
    });

    // En önemli 50 bağlantıyı göster
    importantLinks.slice(0, 50).forEach((link) => {
        const sourceCanonical = canonicalizeCountryName(link?.source);
        const targetCanonical = canonicalizeCountryName(link?.target);
        const sourceVec = getCountryVectorByName(sourceCanonical || link?.source);
        const targetVec = getCountryVectorByName(targetCanonical || link?.target);
        if (!sourceVec || !targetVec) return;
        
        const weight = Number(link?.weight) || 1;
        const sourceImportance = findCountryImportanceEntry(link?.source) || findCountryImportanceEntry(sourceCanonical);
        const targetImportance = findCountryImportanceEntry(link?.target) || findCountryImportanceEntry(targetCanonical);
        const importanceValues = [];
        if (sourceImportance && Number.isFinite(sourceImportance.normalized)) {
            importanceValues.push(sourceImportance.normalized);
        }
        if (targetImportance && Number.isFinite(targetImportance.normalized)) {
            importanceValues.push(targetImportance.normalized);
        }
        const avgImportance = importanceValues.length
            ? importanceValues.reduce((sum, value) => sum + value, 0) / importanceValues.length
            : null;
            
        // Önem skoruna göre dinamik renk ve kalınlık
        const arcColor = avgImportance !== null ? colorForImportance(avgImportance) : "#ffe6a0";
        const arcOpacity = avgImportance !== null
            ? Math.max(0.4, Math.min(0.9, 0.4 + avgImportance * 0.5))
            : 0.6;
            
        // Çoklu bağlantı desteği - aynı ülkeden çıkan bağlantı sayısına göre kalınlık
        const sourceKey = sourceCanonical || link?.source;
        const connectionCount = connectionCounts.get(sourceKey) || 1;
        const multiConnectionWeight = weight * (avgImportance !== null ? (0.5 + avgImportance * 1.5) : 1) * Math.min(connectionCount, 3);
        
        const mesh = createConnectionArc(sourceVec, targetVec, multiConnectionWeight, { 
            color: arcColor, 
            opacity: arcOpacity 
        });
        if (mesh) {
            // Bağlantı animasyonu ekle
            mesh.userData.originalOpacity = arcOpacity;
            mesh.userData.animationTime = 0;
            connectionsGroup.add(mesh);
        }
    });
    
    // Çoklu bağlantı istatistiklerini konsola yazdır
    console.log("Çoklu bağlantı istatistikleri:");
    Array.from(connectionCounts.entries())
        .filter(([country, count]) => count > 1)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .forEach(([country, count]) => {
            console.log(`${country}: ${count} bağlantı`);
        });
}

function findCountryImportanceEntry(countryName) {
    if (!countryScoresCache) return null;
    if (!countryName) return null;
    const direct = countryScoresCache.byName.get(countryName);
    if (direct) return direct;
    const normalizedKey = normalizeCountryName(countryName);
    return countryScoresCache.byNormalized.get(normalizedKey) || null;
}

function rebuildGlobeColorTexture() {
    if (!svgMapDomEl || !globeColorMesh) return;
    svgMapDomEl.setAttribute("fill", params.defaultColor);
    const svgData = new XMLSerializer().serializeToString(svgMapDomEl);
    const uri = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgData);
    setMapTexture(globeColorMesh.material, uri);
}

function applyCountryImportanceColors() {
    if (!countryScoresCache || !svgCountries.length) return;
    svgCountries.forEach((path) => {
        const countryName = path.getAttribute("data-name");
        const entry = findCountryImportanceEntry(countryName);
        const color = entry ? colorForImportance(entry.normalized) : params.defaultColor;
        
        // Smooth geçiş için CSS transition ekle
        path.style.transition = "fill 0.8s cubic-bezier(0.4, 0, 0.2, 1), stroke 0.8s cubic-bezier(0.4, 0, 0.2, 1)";
        
        // Renk değişimini animasyonlu olarak uygula
        requestAnimationFrame(() => {
            path.setAttribute("fill", color);
        });
        
        if (entry) {
            countryFillOverrides.set(countryName, color);
        } else {
            countryFillOverrides.delete(countryName);
        }
    });
    
    // Globe texture'ını da smooth olarak güncelle
    setTimeout(() => {
        rebuildGlobeColorTexture();
    }, 100);
}

async function updateCountryImportanceUI(countryName) {
    const needsUi = [
        importanceScoreEl,
        importanceAvgEl,
        importanceCountEl,
        importanceLatestEl,
        importanceNormalizedEl,
        importanceRankEl,
        importanceProgressEl,
        importanceProgressFillEl
    ].some(Boolean);
    if (!needsUi) return;

    await loadCountryScores();
    const entry = findCountryImportanceEntry(countryName);

    const setText = (el, value) => {
        if (!el) return;
        el.textContent = value;
    };

    if (!entry) {
        setText(importanceScoreEl, "—");
        setText(importanceAvgEl, "—");
        setText(importanceCountEl, "0");
        setText(importanceLatestEl, "—");
        setText(importanceNormalizedEl, "—");
        setText(importanceRankEl, "Veri yok");
        if (importanceProgressFillEl) importanceProgressFillEl.style.width = "0%";
        if (importanceProgressEl) {
            importanceProgressEl.setAttribute("aria-valuenow", "0");
            importanceProgressEl.setAttribute("aria-valuemin", "0");
            importanceProgressEl.setAttribute("aria-valuemax", "100");
        }
        return;
    }

    const normalizedPct = Math.round(entry.normalized * 100);
    const totalCountries = countryScoresMeta?.totalCountries || entry.rank;

    setText(importanceScoreEl, numberFormatter.format(entry.score));
    setText(importanceAvgEl, entry.avgImportance != null ? numberFormatter.format(entry.avgImportance) : "—");
    setText(importanceCountEl, integerFormatter.format(entry.articleCount));
    setText(importanceLatestEl, entry.latestPublishedAt ? formatPublishedDate(entry.latestPublishedAt) : "—");
    setText(importanceNormalizedEl, percentFormatter.format(normalizedPct) + "%");
    setText(importanceRankEl, `#${integerFormatter.format(entry.rank)} / ${integerFormatter.format(totalCountries)}`);

    if (importanceProgressFillEl) {
        importanceProgressFillEl.style.width = `${normalizedPct}%`;
        importanceProgressFillEl.setAttribute("aria-hidden", "true");
    }
    if (importanceProgressEl) {
        importanceProgressEl.setAttribute("aria-valuenow", String(normalizedPct));
        importanceProgressEl.setAttribute("aria-valuemin", "0");
        importanceProgressEl.setAttribute("aria-valuemax", "100");
    }
}


function createOrbitControls() {
    controls = new OrbitControls(camera, canvasEl);
    controls.enablePan = false;
    // controls.enableZoom = false;
    controls.enableDamping = true;
    controls.minPolarAngle = .46 * Math.PI;
    controls.maxPolarAngle = .46 * Math.PI;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.4;

    controls.addEventListener("start", () => {
        isHoverable = false;
        pointer = new THREE.Vector2(-1, -1);
        gsap.to(globeGroup.scale, {
            duration: .3,
            x: .9,
            y: .9,
            z: .9,
            ease: "power1.inOut"
        })
    });
    controls.addEventListener("end", () => {
        console.log("Küre çevirme bitti. Tıklama anında aktif edildi!");
        isHoverable = true;

        gsap.to(globeGroup.scale, {
            duration: .6,
            x: 1,
            y: 1,
            z: 1,
            ease: "back(1.7).out"
        });
    });
}

function createGlobe() {
    // Küre boyutu %25 artırıldı: 1.0'dan 1.25'e
    const globeGeometry = new THREE.IcosahedronGeometry(1.25, 20);

    const globeColorMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        alphaTest: true,
        side: THREE.DoubleSide
    });
    const globeStrokeMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        depthTest: false,
    });
    const outerSelectionColorMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        side: THREE.DoubleSide
    });

    globeColorMesh = new THREE.Mesh(globeGeometry, globeColorMaterial);
    globeStrokesMesh = new THREE.Mesh(globeGeometry, globeStrokeMaterial);
    globeSelectionOuterMesh = new THREE.Mesh(globeGeometry, outerSelectionColorMaterial);

    baseMaterialOpacity.color = globeColorMesh.material.opacity ?? 1;
    baseMaterialOpacity.stroke = globeStrokesMesh.material.opacity ?? 1;
    baseMaterialOpacity.selection = globeSelectionOuterMesh.material.opacity ?? 1;

    globeStrokesMesh.renderOrder = 2;

    globeGroup.add(globeStrokesMesh, globeSelectionOuterMesh, globeColorMesh);

    connectionsGroup = new THREE.Group();
    connectionsGroup.renderOrder = 3;
    globeGroup.add(connectionsGroup);
    
    // 3D işaretleyiciler artık kullanılmıyor - 2D haritada gösteriliyor
}

function addHighImportanceMarkers() {
    // 2D SVG haritası üzerinde işaretleyiciler ekle
    if (!svgMapDomEl) {
        console.warn("SVG harita elementi bulunamadı");
        return;
    }
    
    // Map container'ı bul veya oluştur
    let mapContainer = document.getElementById('map-container');
    if (!mapContainer) {
        // Eğer container yoksa SVG'nin parent'ını kullan
        mapContainer = svgMapDomEl.parentElement;
        if (mapContainer && mapContainer !== document.body) {
            mapContainer.style.position = 'relative';
        }
    }
    
    // Önceki işaretleyicileri temizle
    const existingMarkers = document.querySelectorAll('.high-importance-marker');
    existingMarkers.forEach(marker => marker.remove());
    
    if (highImportanceCountries.size === 0) {
        console.warn("Yüksek önem değerine sahip ülke yok");
        return;
    }
    
    console.log("2D haritada yüksek önem işaretleyicileri ekleniyor:", Array.from(highImportanceCountries));
    
    let successCount = 0;
    highImportanceCountries.forEach(countryName => {
        console.log(`İşleniyor: ${countryName}`);
        
        // Farklı varyasyonları dene
        const variations = [
            countryName,
            countryName === "Türkiye" ? "Turkey" : countryName,
            countryName === "Filistin" ? "Palestine" : countryName,
            countryName === "Filistin" ? "West Bank" : countryName
        ].filter((v, i, a) => v && a.indexOf(v) === i); // Unique values only
        
        let pathElement = null;
        let usedName = null;
        
        // SVG path elementini bul
        for (const variant of variations) {
            const paths = svgMapDomEl.querySelectorAll('path');
            for (const path of paths) {
                const dataName = path.getAttribute('data-name');
                if (dataName && dataName.toLowerCase() === variant.toLowerCase()) {
                    pathElement = path;
                    usedName = variant;
                    break;
                }
            }
            if (pathElement) break;
        }
        
        if (!pathElement) {
            console.warn(`❌ SVG path bulunamadı: ${countryName} (denenen: ${variations.join(', ')})`);
            return;
        }
        
        console.log(`✅ SVG path bulundu: ${countryName} (${usedName} olarak)`);
        
        // Path'in merkez noktasını bul (SVG koordinat sisteminde)
        const bbox = pathElement.getBBox();
        const centerX = bbox.x + bbox.width / 2;
        const centerY = bbox.y + bbox.height / 2;
        
        // SVG viewBox değerlerini al
        const viewBox = svgMapDomEl.viewBox.baseVal;
        
        // SVG içindeki koordinatları yüzde olarak hesapla
        const percentX = ((centerX - viewBox.x) / viewBox.width) * 100;
        const percentY = ((centerY - viewBox.y) / viewBox.height) * 100;
        
        // Marker HTML elementi oluştur
        const marker = document.createElement('div');
        marker.className = 'high-importance-marker';
        marker.style.position = 'absolute';
        marker.style.left = `${percentX}%`;
        marker.style.top = `${percentY}%`;
        marker.dataset.country = countryName;
        marker.title = `${countryName} - Yüksek önem değerli haberler (tıklayın)`;
        
        // Tıklama eventi ekle
        marker.addEventListener('click', (e) => {
            e.stopPropagation();
            showHighImportanceNews(countryName);
        });
        
        // Container'a ekle
        mapContainer.appendChild(marker);
        successCount++;
        console.log(`✨ Marker eklendi: ${countryName} pozisyonda (${percentX.toFixed(1)}%, ${percentY.toFixed(1)}%)`);
    });
    
    console.log(`🎯 Toplam ${successCount} adet 2D işaretleyici eklendi (SVG container'da sabitlendi)`);
}

async function showHighImportanceNews(countryName) {
    try {
        console.log(`📰 ${countryName} için yüksek önem değerli haberler yükleniyor...`);
        
        // API'den o ülkenin haberlerini al
        const resp = await fetch(`${API_BASE_URL}/articles?country=${encodeURIComponent(countryName)}&limit=200`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        
        if (!resp.ok) throw new Error(`Haberler alınamadı (${resp.status})`);
        
        const payload = await resp.json();
        const articles = payload?.items || [];
        
        // Sadece 7.0'dan büyük önem değerine sahip olanları filtrele
        const highImportanceArticles = articles.filter(a => (a.importance_score || 0) > 7.0);
        
        if (highImportanceArticles.length === 0) {
            alert(`${countryName} için yüksek önem değerli haber bulunamadı.`);
            return;
        }
        
        console.log(`✅ ${highImportanceArticles.length} yüksek önem değerli haber bulundu`);
        
        // Modal veya panel ile haberleri göster
        displayHighImportanceNewsModal(countryName, highImportanceArticles);
        
    } catch (error) {
        console.error('Haberler yüklenirken hata:', error);
        alert(`Haberler yüklenirken bir hata oluştu: ${error.message}`);
    }
}

function displayHighImportanceNewsModal(countryName, articles) {
    // Modal overlay oluştur
    let modal = document.getElementById('high-importance-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'high-importance-modal';
        modal.className = 'high-importance-modal';
        document.body.appendChild(modal);
    }
    
    // Modal içeriği
    const newsHtml = articles.map((article, index) => `
        <div class="high-importance-news-item" style="animation-delay: ${index * 0.1}s">
            <div class="news-importance-badge">⚠️ ${article.importance_score?.toFixed(1) || 'N/A'}</div>
            <h3 class="news-title">${article.title || 'Başlık yok'}</h3>
            <p class="news-summary">${article.summary || article.description || 'Özet yok'}</p>
            <div class="news-meta">
                <span class="news-date">${article.published_at ? new Date(article.published_at).toLocaleDateString('tr-TR', { 
                    day: 'numeric', 
                    month: 'long', 
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                }) : 'Tarih yok'}</span>
                ${article.url ? `<a href="${article.url}" target="_blank" class="news-link">Haberi Oku →</a>` : ''}
            </div>
        </div>
    `).join('');
    
    modal.innerHTML = `
        <div class="high-importance-modal-content">
            <div class="modal-header">
                <h2>🔴 ${countryName} - Yüksek Öncelikli Haberler</h2>
                <button class="modal-close-btn" onclick="document.getElementById('high-importance-modal').remove()">✕</button>
            </div>
            <div class="modal-body">
                <p class="modal-intro">7.0 ve üzeri önem değerine sahip ${articles.length} haber bulundu:</p>
                <div class="high-importance-news-list">
                    ${newsHtml}
                </div>
            </div>
        </div>
    `;
    
    // Modal'ı göster
    modal.style.display = 'flex';
    
    // Overlay'e tıklandığında kapat
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.remove();
        }
    });
    
    // ESC tuşu ile kapat
    const escHandler = (e) => {
        if (e.key === 'Escape') {
            modal.remove();
            document.removeEventListener('keydown', escHandler);
        }
    };
    document.addEventListener('keydown', escHandler);
}

function updateMarkerPositions() {
    const markers = document.querySelectorAll('.high-importance-marker');
    if (!svgMapDomEl || markers.length === 0) return;
    
    const svgRect = svgMapDomEl.getBoundingClientRect();
    const viewBox = svgMapDomEl.viewBox.baseVal;
    const scaleX = svgRect.width / viewBox.width;
    const scaleY = svgRect.height / viewBox.height;
    
    markers.forEach(marker => {
        // Sadece fixed pozisyonlu marker'ları güncelle
        if (getComputedStyle(marker).position !== 'fixed') return;
        
        const countryName = marker.dataset.country;
        
        // Aynı mantıkla path'i bul
        const variations = [
            countryName,
            countryName === "Türkiye" ? "Turkey" : countryName,
            countryName === "Filistin" ? "Palestine" : countryName,
            countryName === "Filistin" ? "West Bank" : countryName
        ].filter((v, i, a) => v && a.indexOf(v) === i);
        
        let pathElement = null;
        for (const variant of variations) {
            const paths = svgMapDomEl.querySelectorAll('path');
            for (const path of paths) {
                const dataName = path.getAttribute('data-name');
                if (dataName && dataName.toLowerCase() === variant.toLowerCase()) {
                    pathElement = path;
                    break;
                }
            }
            if (pathElement) break;
        }
        
        if (!pathElement) return;
        
        const bbox = pathElement.getBBox();
        const centerX = bbox.x + bbox.width / 2;
        const centerY = bbox.y + bbox.height / 2;
        
        const screenX = svgRect.left + (centerX - viewBox.x) * scaleX;
        const screenY = svgRect.top + (centerY - viewBox.y) * scaleY;
        
        marker.style.left = `${screenX}px`;
        marker.style.top = `${screenY}px`;
    });
}

function setMapTexture(material, URI) {
    textureLoader.load(
        URI,
        (t) => {
            t.repeat.set(1, 1);
            material.map = t;
            material.needsUpdate = true;
        });
}

function prepareHiResTextures() {
    let svgData;
    gsap.set(svgMapDomEl, {
        attr: {
            "viewBox": "0 " + (offsetY * svgViewBox[1]) + " " + svgViewBox[0] + " " + svgViewBox[1],
            "stroke-width": params.strokeWidth,
            "stroke": params.strokeColor,
            "fill": params.defaultColor,
            "width": svgViewBox[0] * params.hiResScalingFactor,
            "height": svgViewBox[1] * params.hiResScalingFactor,
        }
    })
    svgData = new XMLSerializer().serializeToString(svgMapDomEl);
    staticMapUri = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgData);
    setMapTexture(globeColorMesh.material, staticMapUri);

    gsap.set(svgMapDomEl, {
        attr: {
            "fill": "none",
            "stroke": params.strokeColor,
        }
    })
    svgData = new XMLSerializer().serializeToString(svgMapDomEl);
    staticMapUri = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgData);
    setMapTexture(globeStrokesMesh.material, staticMapUri);
    svgMapDomEl.setAttribute("fill", params.defaultColor);
    svgMapDomEl.setAttribute("stroke", params.strokeColor);
    if (countryNameEl) {
        countryNameEl.textContent = getCountryNameByIdx(hoveredCountryIdx);
    }

    if (countryScoresCache) {
        applyCountryImportanceColors();
    }

}

function prepareLowResTextures() {
    gsap.set(svgCountryDomEl, {
        attr: {
            "viewBox": "0 " + (offsetY * svgViewBox[1]) + " " + svgViewBox[0] + " " + svgViewBox[1],
            "stroke-width": params.strokeWidth,
            "stroke": params.strokeColor,
            "fill": params.hoverColor,
            "width": svgViewBox[0] * params.lowResScalingFactor,
            "height": svgViewBox[1] * params.lowResScalingFactor,
        }
    })
    svgCountries.forEach((path, idx) => {
        bBoxes[idx] = path.getBBox();
    })
    svgCountries.forEach((path, idx) => {
        svgCountryDomEl.innerHTML = "";
        svgCountryDomEl.appendChild(svgCountries[idx].cloneNode(true));
        const svgData = new XMLSerializer().serializeToString(svgCountryDomEl);
        dataUris[idx] = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgData);
    })
    setMapTexture(globeSelectionOuterMesh.material, dataUris[hoveredCountryIdx]);

    buildCountryIndexMaps();
    // Bağlantı çizgileri kaldırıldı
    // renderCountryConnections().catch(() => {});
}

// Simple placeholder news store keyed by country name
const countryNews = {};

function groupArticlesByCountry(items) {
    const grouped = {};
    items.forEach((article) => {
        if (!article || typeof article !== "object") return;
        const countryKey = article.country || "Diğer";
        const categoryKey = article.category || "Genel";
        if (!grouped[countryKey]) grouped[countryKey] = {};
        if (!grouped[countryKey][categoryKey]) grouped[countryKey][categoryKey] = [];

        grouped[countryKey][categoryKey].push({
            title: article.title || "Başlıksız haber",
            summary: article.summary || "",
            city: article.city || "",
            date: article.published_at || "",
            url: article.url || "",
            image_url: article.image_url || "",
            audio_url: article.audio_url || "",
            importance_score: article.importance_score || 0
        });
    });
    return grouped;
}

function formatPublishedDate(value) {
    if (!value) return "";
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
        try {
            return parsed.toLocaleDateString("tr-TR", {
                year: "numeric",
                month: "short",
                day: "numeric"
            });
        } catch (_) {
            // fallback to ISO string if locale fails
        }
    }
    return value;
}

// Önem skoruna göre renk hesaplama (1-10 arası, kırmızıdan yeşile)
function getImportanceColor(importanceScore) {
    if (!importanceScore || importanceScore <= 0) {
        return "#6b7280"; // Gri - önem skoru yok
    }
    
    // Yüksek skor (10'a yakın) kırmızı, düşük skor (1'e yakın) yeşil
    if (importanceScore >= 10) {
        return "#dc2626"; // Kırmızı - kritik önem (10)
    } else if (importanceScore >= 7) {
        return "#f59e0b"; // Turuncu - yüksek önem (7-9)
    } else if (importanceScore >= 4) {
        return "#3b82f6"; // Mavi - orta önem (4-6)
    } else {
        return "#10b981"; // Yeşil - düşük önem (1-3)
    }
}

// Önem skoruna göre CSS sınıfı döndür
function getImportanceClass(importanceScore) {
    if (!importanceScore || importanceScore <= 0) {
        return "importance-none";
    } else if (importanceScore >= 10) {
        return "importance-critical";
    } else if (importanceScore >= 7) {
        return "importance-high";
    } else if (importanceScore >= 4) {
        return "importance-medium";
    } else {
        return "importance-low";
    }
}

function getCountryNameByIdx(idx, options = {}) {
    const el = svgCountries[idx];
    if (!el) return "Bilinmeyen Ülke";
    const englishName = el.getAttribute("data-name") || "Bilinmeyen Ülke";
    if (options.localized === false) {
        return englishName;
    }
    return COUNTRY_TURKISH_DISPLAY_NAMES[englishName] || COUNTRY_LOOKUP_ALIASES[englishName] || englishName;
}

function ensureCountryNews(name) {
    if (!countryNews[name]) {
        countryNews[name] = [
            { title: name + " hakkında örnek haber 1", date: "2024-01-02" },
            { title: name + " örnek haber 2", date: "2024-06-14" },
            { title: name + " gelişmeleri", date: "2025-02-20" }
        ];
    }
    return countryNews[name];
}

function populateCountryDetail(idx) {
    const name = getCountryNameByIdx(idx);
    // Title
    if (countryTitleEl) countryTitleEl.textContent = name;
    // Detail SVG: show only selected country path
    if (svgCountryDomEl) {
        svgCountryDomEl.innerHTML = "";
        const cloned = svgCountries[idx].cloneNode(true);
        svgCountryDomEl.appendChild(cloned);
    }
    // News list (categorized)
    if (newsListEl) {
        newsListEl.innerHTML = "";
        loadNewsData().then((data) => {
            const key = resolveCountryKey(name, data);
            const perCountry = key ? data[key] : undefined;
            const countryArticles = perCountry && Object.keys(perCountry).length ? perCountry : null;

            if (!countryArticles) {
                const fallbackItems = ensureCountryNews(name);
                if (!fallbackItems || !fallbackItems.length) {
                    const empty = document.createElement("div");
                    empty.className = "news-empty";
                    empty.textContent = "Bu ülke için haber bulunamadı.";
                    newsListEl.appendChild(empty);
                } else {
                    fallbackItems.forEach((item) => {
                        const li = document.createElement("li");
                        li.className = "news-item";
                        const a = document.createElement("a");
                        a.className = "news-title";
                        a.href = item.url || "#";
                        a.textContent = item.title + (item.date ? " (" + item.date + ")" : "");
                        if (!item.url) a.addEventListener("click", (ev) => ev.preventDefault());
                        li.appendChild(a);
                        newsListEl.appendChild(li);
                    });
                }
                return;
            }

            newsListEl.innerHTML = "";
            const visibleCategories = selectedCategoryFilter
                ? Object.keys(countryArticles).filter((c) => String(c).toLowerCase() === String(selectedCategoryFilter).toLowerCase())
                : selectedNewsCategoryFilter
                ? Object.keys(countryArticles).filter((c) => String(c).toLowerCase() === String(selectedNewsCategoryFilter).toLowerCase())
                : Object.keys(countryArticles);

            // Kategorileri de önem skoruna göre sırala (yüksekten düşüğe)
            const sortedCategories = visibleCategories.sort((a, b) => {
                const itemsA = countryArticles[a] || [];
                const itemsB = countryArticles[b] || [];
                
                // Her kategorinin ortalama önem skorunu hesapla
                const avgScoreA = itemsA.length > 0 
                    ? itemsA.reduce((sum, item) => sum + (item.importance_score || 0), 0) / itemsA.length 
                    : 0;
                const avgScoreB = itemsB.length > 0 
                    ? itemsB.reduce((sum, item) => sum + (item.importance_score || 0), 0) / itemsB.length 
                    : 0;
                
                return avgScoreB - avgScoreA; // Yüksek ortalama skorlu kategoriler önce
            });

            sortedCategories.forEach((categoryName) => {
                const catItems = countryArticles[categoryName] || [];
                
                // Kategori ortalama önem skorunu hesapla
                const avgScore = catItems.length > 0 
                    ? catItems.reduce((sum, item) => sum + (item.importance_score || 0), 0) / catItems.length 
                    : 0;
                
                // Kategori isimlerini Türkçe karakterlerle düzgün göster
                const categoryDisplayNames = {
                    'guncel': 'Güncel',
                    'dunya': 'Dünya',
                    'ekonomi': 'Ekonomi',
                    'spor': 'Spor'
                };
                const displayName = categoryDisplayNames[categoryName.toLowerCase()] || categoryName;
                
                const header = document.createElement("h4");
                header.className = "news-category";
                header.innerHTML = `${displayName} <span class="category-avg-score">(Ort. ${avgScore.toFixed(1)})</span>`;
                newsListEl.appendChild(header);

                const ul = document.createElement("ul");
                ul.className = "category-items";

                if (!catItems.length) {
                    const li = document.createElement("li");
                    li.className = "news-item empty";
                    li.textContent = "Bu kategoride haber yok.";
                    ul.appendChild(li);
                } else {
                    // Haberleri önem skoruna göre sırala (düşükten yükseğe: kırmızıdan yeşile)
                    const sortedItems = [...catItems].sort((a, b) => {
                        const scoreA = a.importance_score || 0;
                        const scoreB = b.importance_score || 0;
                        return scoreA - scoreB; // Düşük skorlar önce (kırmızı), yüksek skorlar sonra (yeşil)
                    });
                    
                    sortedItems.forEach((item) => {
                        const li = document.createElement("li");
                        li.className = "news-item";
                        
                        // Önem skoruna göre renklendirme ekle
                        const importanceScore = item.importance_score || 0;
                        const importanceColor = getImportanceColor(importanceScore);
                        const importanceClass = getImportanceClass(importanceScore);
                        
                        // Önem skoruna göre border rengi ve sınıf ekle
                        li.style.borderLeftColor = importanceColor;
                        li.style.borderLeftWidth = '4px';
                        li.classList.add(importanceClass);
                        
                        const titleLink = document.createElement("a");
                        titleLink.className = "news-title";
                        titleLink.textContent = item.title || "Haber";
                        if (item.url) {
                            titleLink.href = item.url;
                            titleLink.target = "_blank";
                            titleLink.rel = "noopener noreferrer";
                                            titleLink.addEventListener("click", async (event) => {
                                                event.preventDefault();

                                                // Haberin okunup okunmadığını kontrol et
                                                const isNewRead = markArticleAsRead(item.url);

                                                // Hazırda daha önce XP verildi mi diye kontrol et (client-side guard)
                                                const refId = `read:${item.url}`;
                                                if (!grantedXpRefs.has(refId)) {
                                                    if (isNewRead) {
                                                        try {
                                                            const res = await grantXp('read', refId, 10);
                                                            // Eğer sunucu tarafından dedup edilmediyse, kaydet
                                                            if (res && !res.dedup) {
                                                                grantedXpRefs.add(refId);
                                                                localStorage.setItem('grantedXpRefs', JSON.stringify([...grantedXpRefs]));
                                                            }
                                                        } catch (err) {
                                                            console.error('XP kazandırma isteği başarısız:', err);
                                                        }
                                                    }
                                                } else {
                                                    console.log('Bu haber için zaten client-side XP verildi:', refId);
                                                }

                                                window.open(item.url, '_blank');
                                            });
                        } else {
                            titleLink.href = "#";
                            titleLink.setAttribute("aria-disabled", "true");
                            titleLink.addEventListener("click", (ev) => ev.preventDefault());
                        }
                        li.appendChild(titleLink);

                        const metaParts = [];
                        if (item.city) metaParts.push(item.city);
                        if (item.date) metaParts.push(formatPublishedDate(item.date));
                        if (metaParts.length) {
                            const meta = document.createElement("div");
                            meta.className = "news-meta";
                            meta.textContent = metaParts.join(" • ");
                            li.appendChild(meta);
                        }

                        if (item.summary) {
                            const summary = document.createElement("p");
                            summary.className = "news-summary";
                            summary.textContent = item.summary;
                            li.appendChild(summary);
                        }

                        if (item.audio_url) {
                            const resolvedAudio = resolveMediaUrl(item.audio_url);
                            if (resolvedAudio) {
                                const audio = document.createElement("audio");
                                audio.controls = true;
                                audio.preload = "none";
                                audio.src = resolvedAudio;
                                audio.className = "news-audio";
                                audio.onerror = () => {
                                    console.warn("Ses kaynağı yüklenemedi, varsayılan uyarı gösteriliyor.", item.audio_url);
                                    audio.pause();
                                    audio.replaceWith(createAudioFallbackBadge());
                                };
                                li.appendChild(audio);
                            } else {
                                li.appendChild(createAudioFallbackBadge());
                            }
                        }

                        // Önem skoru badge'i ekle
                        const scoreBadge = document.createElement("div");
                        scoreBadge.className = "news-importance-badge";
                        
                        // Skor göster, 7 ve üstü ise kırmızı yanıp sönen ünlem işareti ekle
                        if (importanceScore >= 7) {
                            scoreBadge.innerHTML = `${importanceScore} <span class="badge-exclamation">!</span>`;
                        } else {
                            scoreBadge.textContent = importanceScore;
                        }
                        
                        // Skora göre renk sınıfı ekle
                        if (importanceScore >= 10) {
                            scoreBadge.classList.add("badge-critical");
                        } else if (importanceScore >= 7) {
                            scoreBadge.classList.add("badge-high");
                        } else if (importanceScore >= 4) {
                            scoreBadge.classList.add("badge-medium");
                        } else {
                            scoreBadge.classList.add("badge-low");
                        }
                        
                        li.appendChild(scoreBadge);

                        ul.appendChild(li);
                    });
                }

                newsListEl.appendChild(ul);
            });
        });
    }
}

function createAudioFallbackBadge() {
    const badge = document.createElement("div");
    badge.className = "audio-fallback";
    badge.textContent = "Ses kaynağı şu anda kullanılamıyor";
    return badge;
}

function enterCountry(idx, focusPoint = null) {
    selectedCountryIdx = idx;
    const countryName = getCountryNameByIdx(idx);
    if (Number.isInteger(idx) && dataUris[idx]) {
        setMapTexture(globeSelectionOuterMesh.material, dataUris[idx]);
    }
    if (countryNameEl) {
        countryNameEl.textContent = countryName;
    }
    populateCountryDetail(idx);
    updateCountryImportanceUI(countryName).catch((error) => {
        console.warn("Önem skoru paneli güncellenemedi.", error);
    });
    // show panel and make main app inert for accessibility
    document.body.classList.add("country-open");
    if (countryPanelEl) {
        countryPanelEl.setAttribute("aria-hidden", "false");
        // remove inert from panel so it can be focused
        countryPanelEl.inert = false;
    }
    // move focus to back button for keyboard users
    try { backButtonEl && backButtonEl.focus(); } catch(_) {}
    focusGlobeOnCountry(focusPoint);
}

function exitCountry() {
    // hide panel and restore main content
    document.body.classList.remove("country-open");
    if (countryPanelEl) {
        countryPanelEl.setAttribute("aria-hidden", "true");
        countryPanelEl.inert = true;
    }
    // remove focus from back button to avoid aria-hidden warnings
    try { document.activeElement && document.activeElement.blur(); } catch(_) {}
    resetGlobeFocus();
    selectedCountryIdx = null;
    lastIntersectionPoint = null;
    selectedCategoryFilter = null;
    selectedNewsCategoryFilter = null;
    updateCountryImportanceUI(null).catch(() => {});
}

function computeFocusVectorFromIdx(idx) {
    const bbox = bBoxes[idx];
    if (!bbox) return null;
    const centerX = bbox.x + bbox.width / 2;
    const centerY = bbox.y + bbox.height / 2;
    const u = centerX / svgViewBox[0];
    const v = centerY / svgViewBox[1];
    const longitude = (u - 0.5) * Math.PI * 2;
    const latitude = (0.5 - v) * Math.PI;
    const x = Math.cos(latitude) * Math.sin(longitude);
    const y = Math.sin(latitude);
    const z = Math.cos(latitude) * Math.cos(longitude);
    return new THREE.Vector3(x, y, z).normalize();
}

function focusGlobeOnCountry(point = null) {
    if (!globeGroup || !camera) return;

    let focusVector = null;
    if (point instanceof THREE.Vector3) {
        globeGroup.updateMatrixWorld();
        const localPoint = globeGroup.worldToLocal(point.clone());
        focusVector = localPoint.normalize();
    }

    if (!focusVector && typeof selectedCountryIdx === "number") {
        focusVector = computeFocusVectorFromIdx(selectedCountryIdx);
    }

    if (!focusVector && lastIntersectionPoint) {
        globeGroup.updateMatrixWorld();
        focusVector = globeGroup.worldToLocal(lastIntersectionPoint.clone()).normalize();
    }

    if (!focusVector) {
        focusVector = new THREE.Vector3(0, 0, 1);
    }

    if (!storedCameraState) {
        storedCameraState = {
            rotation: globeGroup.rotation.clone(),
            zoom: camera.zoom,
            autoRotate: controls ? controls.autoRotate : false,
            autoRotateSpeed: controls ? controls.autoRotateSpeed : 0.4
        };
    }

    const targetQuaternion = new THREE.Quaternion().setFromUnitVectors(focusVector, new THREE.Vector3(0, 0, 1));
    const targetEuler = new THREE.Euler().setFromQuaternion(targetQuaternion, "XYZ");

    if (globeRotationTween) globeRotationTween.kill();
    globeRotationTween = gsap.to(globeGroup.rotation, {
        duration: 1.1,
        x: targetEuler.x,
        y: targetEuler.y,
        z: targetEuler.z,
        ease: "power2.inOut"
    });

    if (controls) {
        controls.autoRotate = false;
    }

    const targetZoom = storedCameraState.zoom * 1.25;
    if (cameraZoomTween) cameraZoomTween.kill();
    cameraZoomTween = gsap.to(camera, {
        duration: 1.0,
        zoom: Math.min(targetZoom, 2.0),
        onUpdate: () => camera.updateProjectionMatrix(),
        ease: "power2.inOut"
    });

    gsap.to(globeColorMesh.material, { duration: 0.5, opacity: 0.25, ease: "power2.out" });
    gsap.to(globeStrokesMesh.material, { duration: 0.5, opacity: 0.15, ease: "power2.out" });
    gsap.to(globeSelectionOuterMesh.material, { duration: 0.5, opacity: 0.9, ease: "power2.out" });
}

function resetGlobeFocus() {
    if (!globeGroup || !camera) return;

    if (globeRotationTween) {
        globeRotationTween.kill();
        globeRotationTween = null;
    }
    if (cameraZoomTween) {
        cameraZoomTween.kill();
        cameraZoomTween = null;
    }

    if (storedCameraState) {
        const {rotation, zoom, autoRotate, autoRotateSpeed} = storedCameraState;
        globeRotationTween = gsap.to(globeGroup.rotation, {
            duration: 1.0,
            x: rotation.x,
            y: rotation.y,
            z: rotation.z,
            ease: "power2.inOut"
        });
        cameraZoomTween = gsap.to(camera, {
            duration: 1.0,
            zoom: zoom,
            onUpdate: () => camera.updateProjectionMatrix(),
            ease: "power2.inOut"
        });
        if (controls) {
            controls.autoRotate = autoRotate;
            controls.autoRotateSpeed = autoRotateSpeed;
        }
        storedCameraState = null;
    }

    gsap.to(globeColorMesh.material, { duration: 0.5, opacity: baseMaterialOpacity.color, ease: "power2.out" });
    gsap.to(globeStrokesMesh.material, { duration: 0.5, opacity: baseMaterialOpacity.stroke, ease: "power2.out" });
    gsap.to(globeSelectionOuterMesh.material, { duration: 0.5, opacity: baseMaterialOpacity.selection, ease: "power2.out" });
}

function updateMap(uv = {x: 0, y: 0}) {
    const pointObj = svgMapDomEl.createSVGPoint();
    pointObj.x = uv.x * svgViewBox[0];
    pointObj.y = (1 + offsetY - uv.y) * svgViewBox[1];

    for (let i = 0; i < svgCountries.length; i++) {
        const boundingBox = bBoxes[i];
        if (
            pointObj.x > boundingBox.x &&
            pointObj.x < (boundingBox.x + boundingBox.width) &&
            pointObj.y > boundingBox.y &&
            pointObj.y < (boundingBox.y + boundingBox.height)
        ) {
            const isHovering = svgCountries[i].isPointInFill(pointObj);
            if (isHovering) {
                if (i !== hoveredCountryIdx) {
                    hoveredCountryIdx = i;
                    if (selectedCountryIdx === null) {
                        setMapTexture(globeSelectionOuterMesh.material, dataUris[hoveredCountryIdx]);
                        if (countryNameEl) {
                            countryNameEl.textContent = getCountryNameByIdx(hoveredCountryIdx);
                        }
                    }
                    break;
                }
            }
        }
    }
}

function render() {
    controls.update();

    if (isHoverable) {
        rayCaster.setFromCamera(pointer, camera);
        const intersects = rayCaster.intersectObject(globeStrokesMesh);
        if (intersects.length) {
            updateMap(intersects[0].uv);
        }
    }
    
    // 2D işaretleyiciler CSS animasyonu ile yanıp sönüyor, burada işlem yapmaya gerek yok

    // 3D marker animasyonları
    animate3DMarkers();

    // Bağlantı animasyonları kaldırıldı
    // if (connectionsGroup) {
    //     connectionsGroup.children.forEach((mesh) => {
    //         if (mesh.userData.originalOpacity !== undefined) {
    //             mesh.userData.animationTime += 0.02;
    //             const pulse = Math.sin(mesh.userData.animationTime) * 0.3 + 0.7;
    //             mesh.material.opacity = mesh.userData.originalOpacity * pulse;
    //         }
    //     });
    // }

    //if (isTouchScreen && isHoverable) {
      //  isHoverable = false;
    //}

    renderer.render(scene, camera);
}

function updateSize() {
    // Canvas boyutu artırıldı: 500'den 700'e, padding 50'den 20'ye
    // Böylece harita ekranda daha fazla yer kaplıyor
    const side = Math.min(700, Math.min(window.innerWidth, window.innerHeight) - 20);
    containerEl.style.width = side + "px";
    containerEl.style.height = side + "px";
    renderer.setSize(side, side);
}


function createControls() {
    const gui = new GUI();
	
	 gui.close();
	
    // rotation speed control
    try {
        gui.add(controls, "autoRotateSpeed", 0, 3).name("rotate speed");
    } catch (e) {
        // ignore if controls not ready
    }

    gui.addColor(params, "strokeColor")
        .onChange(prepareHiResTextures)
        .name("stroke")
    gui.addColor(params, "defaultColor")
        .onChange(prepareHiResTextures)
        .name("color")
    gui.addColor(params, "hoverColor")
        .onChange(prepareLowResTextures)
        .name("highlight")
    gui.addColor(params, "fogColor")
        .onChange(() => {
            scene.fog = new THREE.Fog(params.fogColor, 0, params.fogDistance);
        })
        .name("fog");
    gui.add(params, "fogDistance", 1, 4)
        .onChange(() => {
            scene.fog = new THREE.Fog(params.fogColor, 0, params.fogDistance);
        })
        .name("fog distance");
}

function restoreAuthState() {
    const storedToken = localStorage.getItem(AUTH_TOKEN_KEY);
    const storedUser = localStorage.getItem(AUTH_USER_KEY);
    let parsedUser = null;
    if (storedUser) {
        try {
            parsedUser = JSON.parse(storedUser);
        } catch (_) {
            parsedUser = null;
        }
    }
    authState = {
        token: storedToken || null,
        user: parsedUser,
    };
}

function persistAuthState() {
    if (authState.token) {
        localStorage.setItem(AUTH_TOKEN_KEY, authState.token);
    } else {
        localStorage.removeItem(AUTH_TOKEN_KEY);
    }

    if (authState.user) {
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(authState.user));
    } else {
        localStorage.removeItem(AUTH_USER_KEY);
    }
}

function setAuthState(token, user) {
    authState.token = token || null;
    authState.user = user || null;
    persistAuthState();
}

function setLoggedOutUI() {
    if (displayNameEl) displayNameEl.textContent = "Lütfen giriş yapın";
    if (userLevelEl) userLevelEl.textContent = "-";
    if (xpTextEl) xpTextEl.textContent = "0 / 100 XP";
    if (xpProgressBarEl) xpProgressBarEl.style.width = "0%";
}

function renderAuthError(message = "") {
    if (!authErrorEl) return;
    authErrorEl.textContent = message;
    authErrorEl.classList.toggle("visible", Boolean(message));
}

function setAuthMode(mode = "login") {
    if (authOverlayEl) {
        authOverlayEl.setAttribute("data-mode", mode);
    }
    if (authTitleEl) {
        authTitleEl.textContent = mode === "login" ? "Giriş Yap" : "Kayıt Ol";
    }
    authTabs.forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.authTab === mode);
    });
    if (loginForm) loginForm.classList.toggle("hidden", mode !== "login");
    if (registerForm) registerForm.classList.toggle("hidden", mode !== "register");
    renderAuthError("");
}

function openAuthModal(mode = "login") {
    if (!authOverlayEl) return;
    setAuthMode(mode);
    authOverlayEl.classList.remove("hidden");
    authOverlayEl.classList.add("visible");
    try {
        const focusTarget = mode === "login" ? loginForm?.querySelector("input") : registerForm?.querySelector("input");
        focusTarget && focusTarget.focus();
    } catch (_) {
        // ignore focus issues
    }
}

function closeAuthModal() {
    if (!authOverlayEl) return;
    authOverlayEl.classList.remove("visible");
    authOverlayEl.classList.add("hidden");
    renderAuthError("");
}

async function onAuthSuccess(payload) {
    if (!payload || !payload.access_token || !payload.user) {
        throw new Error("Eksik kimlik doğrulama yanıtı");
    }
    setAuthState(payload.access_token, payload.user);
    closeAuthModal();
    await updateUserProfileUI();
}

async function handleLoginSubmit(event) {
    event.preventDefault();
    if (!loginForm) return;

    const formData = new FormData(loginForm);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");

    if (!email || !password) {
        renderAuthError("E-posta ve şifre zorunlu.");
        return;
    }

    try {
        const response = await fetch(`${API_BASE_URL}/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password })
        });

        if (!response.ok) {
            if (response.status === 401) {
                renderAuthError("E-posta veya şifre hatalı.");
                return;
            }
            throw new Error(`Giriş başarısız (${response.status})`);
        }

        const payload = await response.json();
        await onAuthSuccess(payload);
        loginForm.reset();
    } catch (error) {
        console.error("Giriş yapılamadı:", error);
        renderAuthError("Giriş sırasında bir hata oluştu. Lütfen tekrar deneyin.");
    }
}

async function handleRegisterSubmit(event) {
    event.preventDefault();
    if (!registerForm) return;

    const formData = new FormData(registerForm);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    const displayName = String(formData.get("display_name") || "").trim();

    if (!email || !password) {
        renderAuthError("E-posta ve şifre zorunlu.");
        return;
    }

    try {
        const response = await fetch(`${API_BASE_URL}/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password, display_name: displayName || null })
        });

        if (!response.ok) {
            if (response.status === 400) {
                renderAuthError("Bu e-posta ile kayıtlı bir kullanıcı zaten var.");
                return;
            }
            throw new Error(`Kayıt başarısız (${response.status})`);
        }

        const payload = await response.json();
        await onAuthSuccess(payload);
        registerForm.reset();
    } catch (error) {
        console.error("Kayıt başarısız:", error);
        renderAuthError("Kayıt sırasında bir hata oluştu. Lütfen tekrar deneyin.");
    }
}

function handleLogout() {
    setAuthState(null, null);
    setLoggedOutUI();
    openAuthModal("login");
}

async function updateUserProfileUI() {
    const prettyNames = { demir: 'Demir', bakir: 'Bakır', gumus: 'Gümüş', altin: 'Altın' };

    if (!authState.token) {
        // Keep the logged-out UI but still show placeholder (locked) badges so users see what's available
        setLoggedOutUI();
        try {
            const badgeContainer = document.getElementById('badgeContainer');
            if (badgeContainer) {
                badgeContainer.innerHTML = '';
                const all = ['demir', 'bakir', 'gumus', 'altin'];
                const req = { demir: 5, bakir: 15, gumus: 25, altin: 50 };
                const badgeEmojis = { demir: '⚙️', bakir: '🥉', gumus: '🥈', altin: '🥇' };
                all.forEach((b) => {
                    const el = document.createElement('span');
                    el.className = `badge ${b} locked`;
                    
                    // Emoji sembolü ekle
                    const symbol = document.createElement('span');
                    symbol.className = 'badge-symbol';
                    symbol.textContent = badgeEmojis[b];
                    el.appendChild(symbol);
                    
                    const title = `${prettyNames[b]} — Seviye ${req[b]} (Giriş yapınca açılır)`;
                    el.setAttribute('aria-label', title);
                    el.setAttribute('title', title);
                    badgeContainer.appendChild(el);
                });
            }
        } catch (err) {
            console.error('Rozet placeholder renderlenirken hata:', err);
        }
        return;
    }

    try {
        const response = await fetch(`${API_BASE_URL}/auth/me`, {
            headers: {
                "Accept": "application/json",
                "Authorization": `Bearer ${authState.token}`
            }
        });

        if (response.status === 401) {
            handleLogout();
            return;
        }

        if (!response.ok) throw new Error(`Kullanıcı verisi alınamadı (${response.status})`);

        const data = await response.json();
        if (data?.user) {
            setAuthState(authState.token, data.user);
        }

        displayNameEl.textContent = data.user.display_name;
        userLevelEl.textContent = data.level;
        xpTextEl.textContent = `${data.level_progress_xp} / ${data.level_total_xp} XP`;
        const progressPercentage = (data.level_progress_xp / data.level_total_xp) * 100;
        xpProgressBarEl.style.width = `${progressPercentage}%`;

        // Render badges based on level thresholds
        try {
            const badgeContainer = document.getElementById('badgeContainer');
            if (badgeContainer) {
                badgeContainer.innerHTML = '';
                const level = Number(data.level) || 0;
                const all = ['demir', 'bakir', 'gumus', 'altin'];
                const req = { demir: 5, bakir: 15, gumus: 25, altin: 50 };
                const prettyNames = { demir: 'Demir', bakir: 'Bakır', gumus: 'Gümüş', altin: 'Altın' };
                const badgeEmojis = { demir: '⚙️', bakir: '🥉', gumus: '🥈', altin: '🥇' };
                console.log('Rozet render - Kullanıcı seviyesi:', level);
                all.forEach((b) => {
                    const el = document.createElement('span');
                    const earned = level >= (req[b] || 999);
                    el.className = `badge ${b} ${earned ? 'earned' : 'locked'}`;
                    console.log(`Rozet ${b}: Seviye ${level} >= ${req[b]} ? ${earned ? 'EARNED ✓' : 'LOCKED ✗'}`);
                    
                    // Emoji sembolü ekle
                    const symbol = document.createElement('span');
                    symbol.className = 'badge-symbol';
                    symbol.textContent = badgeEmojis[b];
                    el.appendChild(symbol);
                    
                    const title = earned ? `${prettyNames[b]} rozeti` : `${prettyNames[b]} — Seviye ${req[b]} gerekir`;
                    el.setAttribute('aria-label', title);
                    el.setAttribute('title', title);
                    badgeContainer.appendChild(el);
                });
            }
        } catch (err) {
            console.error('Rozetler renderlenirken hata:', err);
        }
            // Render "İlk Kez.." achievements and play unlock for newly earned ones
            try {
                const achContainer = document.getElementById('achievementContainer');
                if (achContainer) {
                    // track which achievements we've already animated this session to avoid replay
                    const prevRendered = new Set(JSON.parse(sessionStorage.getItem('renderedAchievements') || '[]'));
                    const newRendered = new Set(prevRendered);

                    achContainer.innerHTML = '';

                    // server may return achievements array like [{id,earned_at}, ...] or ['ilk_quiz']
                    const serverAchRaw = data.achievements;
                    console.log('Server achievements raw:', serverAchRaw);
                    const serverAch = Array.isArray(serverAchRaw) ? serverAchRaw.map(a => (typeof a === 'string' ? a : (a && a.id ? a.id : null))).filter(Boolean) : null;
                    console.log('Parsed server achievements:', serverAch);

                    const achievements = [
                        { id: 'ilk_quiz', name: 'İlk quizini çözdün', emoji: '🎯' },
                        { id: 'ilk_haber', name: 'İlk haberini okudun', emoji: '📰' }
                    ];

                    achievements.forEach((ach) => {
                        const localStorageValue = localStorage.getItem(ach.id);
                        // Check both server and localStorage
                        const earnedFromServer = serverAch ? serverAch.includes(ach.id) : false;
                        const earnedFromLocal = localStorageValue === '1';
                        const earned = earnedFromServer || earnedFromLocal;
                        
                        console.log(`Achievement ${ach.id}:`, {
                            serverAch,
                            earnedFromServer,
                            localStorageValue,
                            earnedFromLocal,
                            finalEarned: earned
                        });
                        const el = document.createElement('span');
                        el.className = `badge ${ach.id} ${earned ? 'earned' : 'locked'}`;
                        
                        // Emoji sembolü ekle
                        const symbol = document.createElement('span');
                        symbol.className = 'badge-symbol';
                        symbol.textContent = ach.emoji;
                        el.appendChild(symbol);
                        
                        const title = earned ? ach.name : `${ach.name} — Kilitli`;
                        el.setAttribute('title', title);
                        el.setAttribute('aria-label', title);
                        achContainer.appendChild(el);

                        // If newly earned in this session, play unlock
                        if (earned && !prevRendered.has(ach.id)) {
                            try { playAchievementUnlock(ach.id); } catch (e) {}
                            newRendered.add(ach.id);
                        }
                    });

                    // persist rendered achievements for this session
                    try { sessionStorage.setItem('renderedAchievements', JSON.stringify([...newRendered])); } catch (e) {}
                }
            } catch (err) {
                console.error('İlk kez rozetleri renderlenirken hata:', err);
            }
    } catch (error) {
        console.error("Profil güncellenemedi:", error);
        renderAuthError("Profil bilgileri alınamadı. Lütfen tekrar giriş yapın.");
        handleLogout();
    }
}

async function initUserProfile() {
    restoreAuthState();
    if (authState.token && authState.user) {
        await updateUserProfileUI();
    } else {
        setLoggedOutUI();
        openAuthModal("login");
    }
}


function showXpGainAnimation(amount) {
    if (!profileEl) return;

    const amountEl = document.createElement('div');
    amountEl.textContent = `+${amount} XP`;
    amountEl.style.position = 'absolute';
    amountEl.style.top = '-20px';
    amountEl.style.left = '50%';
    amountEl.style.transform = 'translateX(-50%)';
    amountEl.style.color = '#00C9A2';
    amountEl.style.fontWeight = 'bold';
    amountEl.style.fontSize = '18px';
    amountEl.style.transition = 'top 1s ease-out, opacity 1s ease-out';
    amountEl.style.opacity = '1';

    profileEl.appendChild(amountEl);


    setTimeout(() => {
        amountEl.style.top = '-60px';
        amountEl.style.opacity = '0';
    }, 100);

    setTimeout(() => {
        profileEl.removeChild(amountEl);
    }, 1100);
}

async function grantXp(verb, ref_id, amount) {
    const userId = authState.user?.user_id;
    const token = authState.token;
    if (!userId || !token) {
        openAuthModal("login");
        return;
    }

    try {
        const response = await fetch(`${API_BASE_URL}/xp`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                user_id: userId,
                verb: verb,
                ref_id: ref_id,
                amount: amount
            })
        });

        if (!response.ok) throw new Error('XP grant failed');
        
        const result = await response.json();
        
        if (result.dedup) {
            console.log("Bu eylem için zaten XP kazanılmış:", ref_id);
            return result;
        }

        await updateUserProfileUI();
        showXpGainAnimation(amount);
        return result;

    } catch (error) {
        console.error("XP kazandırılamadı:", error);
    }
}

function hideLeaderboard() {
    document.body.classList.remove('leaderboard-open');
}

async function showLeaderboard() {
    leaderboardListEl.innerHTML = "<li>Yükleniyor...</li>";
    document.body.classList.add('leaderboard-open');

    try {
        const response = await fetch(`${API_BASE_URL}/leaderboard`);
        if (!response.ok) throw new Error('Leaderboard verisi çekilemedi.');
        
        const data = await response.json();
        
        leaderboardListEl.innerHTML = "";

        if (data.items.length === 0) {
            leaderboardListEl.innerHTML = "<li>Henüz sıralama yok.</li>";
            return;
        }

        data.items.forEach((user, index) => {
            const li = document.createElement('li');
            
            const nameSpan = document.createElement('span');
            nameSpan.textContent = `${index + 1}. ${user.display_name || 'Bilinmeyen'}`;
            
            const scoreSpan = document.createElement('span');
            scoreSpan.textContent = `${user.score} XP`;
            scoreSpan.style.fontWeight = 'bold';

            li.appendChild(nameSpan);
            li.appendChild(scoreSpan);
            leaderboardListEl.appendChild(li);
        });

    } catch (error) {
        console.error("Leaderboard yüklenemedi:", error);
        leaderboardListEl.innerHTML = "<li>Sıralama yüklenirken bir hata oluştu.</li>";
    }
}
// ============================================================================
// QUIZ FUNCTIONS
// ============================================================================

let currentQuizData = null;
let currentQuestionIndex = 0;
let userAnswers = [];
let quizDate = null;

async function checkQuizStatus() {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) return;

    try {
        const response = await fetch(`${API_BASE_URL}/quiz/status`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        // Token geçersiz ise logout
        if (response.status === 401) {
            console.warn("Quiz status: Token geçersiz, logout yapılıyor");
            return;
        }
        
        if (response.ok) {
            const data = await response.json();
            if (data.completed) {
                quizBtn.classList.add('completed');
                quizBtn.innerHTML = '✅';
            } else {
                quizBtn.classList.remove('completed');
                quizBtn.innerHTML = '🎯';
            }
        }
    } catch (error) {
        console.error("Quiz status kontrol hatası:", error);
    }
}

async function openQuiz() {
    console.log('openQuiz çağrıldı - readArticles.size:', readArticles.size);
    
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) {
        console.log('Token yok, giriş gerekli');
        alert('Quiz\'e katılmak için giriş yapmalısınız!');
        return;
    }
    
    // En az 5 haber okunmuş mu kontrol et
    console.log('readArticles kontrol:', readArticles.size, 'adet haber okunmuş');
    if (readArticles.size < 5) {
        alert(`Quiz için en az 5 haber okumalısınız. Şu an ${readArticles.size}/5 haber okudunuz.`);
        return;
    }
    
    console.log('Quiz açılıyor...');

    // Reset state
    currentQuizData = null;
    currentQuestionIndex = 0;
    userAnswers = [];
    quizDate = null;

    // Show modal
    document.body.classList.add('quiz-open');
    
    // Show loading state
    quizLoading.classList.remove('hidden');
    quizContent.classList.add('hidden');
    quizCompleted.classList.add('hidden');
    quizResults.classList.add('hidden');

    try {
        // Quiz durumunu kontrol et
        const statusResponse = await fetch(`${API_BASE_URL}/quiz/status`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!statusResponse.ok) {
            throw new Error('Quiz durumu kontrol edilemedi');
        }

        const statusData = await statusResponse.json();
        
        // Okunan haber sayısı kadar soru al (maksimum 10)
        const questionCount = Math.min(readArticles.size, 10);
        const questionsResponse = await fetch(`${API_BASE_URL}/quiz/questions?difficulty=kolay&limit=${questionCount}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!questionsResponse.ok) {
            throw new Error('Quiz soruları çekilemedi');
        }

        const questions = await questionsResponse.json();
        
        currentQuizData = {
            questions: questions,
            date: new Date().toISOString().split('T')[0],
            completed: false,
            readArticlesCount: readArticles.size // Quiz başlangıcındaki okunan haber sayısı
        };
        quizDate = currentQuizData.date;

        // Start quiz
        startQuiz();
    } catch (error) {
        console.error("Quiz yükleme hatası:", error);
        alert('Quiz yüklenirken bir hata oluştu. Lütfen tekrar deneyin.');
        closeQuiz();
    }
}

function showQuizCompleted(score) {
    quizLoading.classList.add('hidden');
    quizContent.classList.add('hidden');
    quizCompleted.classList.remove('hidden');
    quizResults.classList.add('hidden');

    document.querySelector('#completedScore').textContent = score;
}

function startQuiz() {
    console.log('startQuiz çağrıldı');
    
    if (!quizLoading || !quizContent || !quizCompleted || !quizResults) {
        console.error('Quiz elementleri bulunamadı!', {
            quizLoading: !!quizLoading,
            quizContent: !!quizContent,
            quizCompleted: !!quizCompleted,
            quizResults: !!quizResults
        });
        return;
    }
    
    quizLoading.classList.add('hidden');
    quizContent.classList.remove('hidden');
    quizCompleted.classList.add('hidden');
    quizResults.classList.add('hidden');

    userAnswers = [];
    currentQuestionIndex = 0;
    
    console.log('İlk soru gösteriliyor...');
    showQuestion(0);
}

function showQuestion(index) {
    console.log('showQuestion çağrıldı - index:', index);
    
    const question = currentQuizData.questions[index];
    console.log('Gösterilecek soru:', question.question_text);
    
    // Update progress
    quizProgressText.textContent = `Soru ${index + 1} / ${currentQuizData.questions.length}`;
    const progress = ((index + 1) / currentQuizData.questions.length) * 100;
    quizProgressFill.style.width = `${progress}%`;
    
    // Show question text
    quizQuestionText.textContent = question.question_text;
    
    // Clear and create options
    quizOptions.innerHTML = '';
    console.log('Seçenekler oluşturuluyor:', question.options.length, 'adet');
    
    question.options.forEach((option, optionIndex) => {
        const button = document.createElement('button');
        button.className = 'quiz-option';
        button.textContent = option.text;
        button.dataset.questionId = question.question_id;
        button.dataset.optionIndex = optionIndex;
        
        button.addEventListener('click', () => {
            console.log('Quiz option tıklandı:', option.text);
            selectOption(button, optionIndex);
        });
        
        quizOptions.appendChild(button);
    });
    
    console.log('Seçenekler eklendi, Next butonu devre dışı bırakılıyor');
    // Disable next button
    if (quizNextBtn) {
        quizNextBtn.disabled = true;
        quizNextBtn.textContent = 'Sonraki';
    }
}

async function selectOption(selectedButton, optionIndex) {
    console.log('selectOption çağrıldı - optionIndex:', optionIndex);
    
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) {
        console.error('Token yok, selectOption işlemi durduruluyor');
        return;
    }
    
    // Disable all options during check
    console.log('Tüm seçenekler devre dışı bırakılıyor...');
    quizOptions.querySelectorAll('.quiz-option').forEach(btn => {
        btn.classList.add('disabled');
        btn.style.pointerEvents = 'none';
    });
    
    // Remove previous selection styles
    quizOptions.querySelectorAll('.quiz-option').forEach(btn => {
        btn.classList.remove('selected', 'correct', 'wrong');
    });
    
    // Mark as selected
    selectedButton.classList.add('selected');
    
    // Store answer
    const questionId = selectedButton.dataset.questionId;
    const existingAnswerIndex = userAnswers.findIndex(a => a.question_id === questionId);
    
    const answerData = {
        question_id: questionId,
        selected_option_index: optionIndex,
        is_correct: false, // Sonra API'den güncellenecek
        xp_earned: 0
    };
    
    if (existingAnswerIndex >= 0) {
        userAnswers[existingAnswerIndex] = answerData;
    } else {
        userAnswers.push(answerData);
    }
    
    // Check answer with API
    try {
        const question = currentQuizData.questions[currentQuestionIndex];
        const selectedOptionText = question.options[optionIndex].text;
        
        const response = await fetch(`${API_BASE_URL}/quiz/answer`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                question_id: questionId,
                selected_option: selectedOptionText
            })
        });
        
        if (response.ok) {
            const result = await response.json();
            
            // Update answer data with result
            const answerIndex = userAnswers.findIndex(a => a.question_id === questionId);
            if (answerIndex >= 0) {
                userAnswers[answerIndex].is_correct = result.correct;
                userAnswers[answerIndex].xp_earned = result.xp_earned || 0;
            }
            
            // Show correct/wrong feedback
            if (result.correct) {
                selectedButton.classList.add('correct');
                selectedButton.classList.remove('wrong');
            } else {
                selectedButton.classList.add('wrong');
                // Also show the correct answer
                if (result.correct_answer) {
                    const allOptions = quizOptions.querySelectorAll('.quiz-option');
                    allOptions.forEach(btn => {
                        if (btn.textContent === result.correct_answer) {
                            btn.classList.add('correct');
                        }
                    });
                }
            }
            
            // Enable next button after a short delay
            console.log('Cevap işlendi, Next butonu aktif ediliyor...');
            setTimeout(() => {
                quizNextBtn.disabled = false;
                console.log('Next butonu aktif edildi');
            }, 800);
        } else {
            console.error('API cevap hatası:', response.status, response.statusText);
            // Fallback: just enable next button
            quizNextBtn.disabled = false;
        }
    } catch (error) {
        console.error('Cevap kontrol hatası:', error);
        // Fallback: just enable next button
        quizNextBtn.disabled = false;
    }
}

function handleNextQuestion() {
    console.log('handleNextQuestion çağrıldı - currentQuestionIndex:', currentQuestionIndex);
    
    // Disable the next button immediately to prevent double-clicks
    quizNextBtn.disabled = true;
    
    currentQuestionIndex++;
    console.log('Yeni questionIndex:', currentQuestionIndex, 'Toplam soru:', currentQuizData.questions.length);
    
    if (currentQuestionIndex < currentQuizData.questions.length) {
        // Show next question
        console.log('Sonraki soru gösteriliyor...');
        showQuestion(currentQuestionIndex);
    } else {
        // Quiz completed, show results after a delay to let user see the last answer feedback
        console.log('Quiz tamamlandı, sonuçlar hazırlanıyor...');
        quizNextBtn.textContent = 'Sonuçlar hazırlanıyor...';
        setTimeout(() => {
            console.log('submitQuiz çağrılıyor...');
            submitQuiz();
        }, 2000); // 2 saniye bekle
    }
}

// Alias for updateUserProfileUI (used in quiz)
async function refreshUserProfile() {
    return await updateUserProfileUI();
}

async function submitQuiz() {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) return;

    // Show loading
    quizContent.classList.add('hidden');
    quizLoading.classList.remove('hidden');

    try {
        // Cevaplar zaten her soruda gönderildi ve API'den sonuçlar alındı
        let correctCount = 0;
        let totalXP = 0;
        
        // Her cevabın doğruluğunu ve XP'sini topla
        userAnswers.forEach(answer => {
            if (answer.is_correct) {
                correctCount++;
            }
            totalXP += answer.xp_earned || 0;
        });
        
        // Sonuç detaylarını hazırla
        const results = userAnswers.map(answer => ({
            question_id: answer.question_id,
            is_correct: answer.is_correct,
            xp_earned: answer.xp_earned || 0
        }));
        
        // Sonuçları göster
        const result = {
            correct_count: correctCount,
            total_questions: currentQuizData.questions.length,
            xp_earned: totalXP,
            results: results
        };
        
        showQuizResults(result);
        
        // Then update other things in the background (don't await)
            try {
                // mark first-quiz achievement locally if not already set
                if (!localStorage.getItem('ilk_quiz')) {
                    localStorage.setItem('ilk_quiz', '1');
                    // play local unlock animation
                    try { playAchievementUnlock('ilk_quiz'); } catch(e) {}
                    // if authenticated, persist to server and trigger unlock if server returns non-dedup
                    if (authState && authState.token) {
                        (async () => {
                            try {
                                const r = await fetch(`${API_BASE_URL}/achievements`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authState.token}` },
                                    body: JSON.stringify({ achievement_id: 'ilk_quiz' })
                                });
                                if (r.ok) {
                                    const j = await r.json();
                                    // if server saved a new achievement (not dedup), play unlock (may already have played locally)
                                    if (j && !j.dedup) {
                                        try { playAchievementUnlock('ilk_quiz'); } catch(e){}
                                    }
                                }
                            } catch (e) {
                                console.warn('Could not persist ilk_quiz to server', e);
                            }
                        })();
                    }
                }
            } catch (e) {
                console.warn('Could not set ilk_quiz flag', e);
            }

            checkQuizStatus();
            refreshUserProfile().catch(err => console.error('Profile refresh error:', err));
        
    } catch (error) {
        console.error("Quiz gönderme hatası:", error);
        alert(error.message || 'Quiz gönderilirken bir hata oluştu.');
        closeQuiz();
    }
}

function showQuizResults(result) {
    console.log('showQuizResults çağrıldı');
    quizLoading.classList.add('hidden');
    quizContent.classList.add('hidden');
    quizCompleted.classList.add('hidden');
    quizResults.classList.remove('hidden');

    // Update score
    document.querySelector('#finalScore').textContent = result.correct_count;
    document.querySelector('#xpEarned').textContent = `${result.xp_earned} XP`;

    // Show results list
    const resultsList = document.querySelector('#quizResultsList');
    resultsList.innerHTML = '';

    if (result.results && Array.isArray(result.results)) {
        result.results.forEach((res, index) => {
            const question = currentQuizData.questions.find(q => q.question_id === res.question_id);
            if (!question) return;

            const div = document.createElement('div');
            div.className = `quiz-result-item ${res.is_correct ? 'correct' : 'wrong'}`;
            
            const icon = res.is_correct ? '✅' : '❌';
            const status = res.is_correct ? 'Doğru' : 'Yanlış';
            
            div.innerHTML = `
                <div style="font-weight: 600; margin-bottom: 4px;">
                    ${icon} Soru ${index + 1}: ${status}
                </div>
                <div style="font-size: 12px; color: #cbd5e0;">
                    ${question.question_text}
                </div>
            `;
            
            resultsList.appendChild(div);
        });
    }
    
    // Quiz sonucunu kaydet
    saveQuizResult(result);
    
    // Okunan haberleri sıfırla
    resetReadArticles();
    
    console.log('Sonuçlar ekranı gösterildi, okunan haberler sıfırlandı');
}

// Small confetti implementation (vanilla, lightweight)
function runConfetti() {
    try {
        const canvas = document.getElementById('confettiCanvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const DPR = window.devicePixelRatio || 1;
        canvas.width = window.innerWidth * DPR;
        canvas.height = window.innerHeight * DPR;
        ctx.scale(DPR, DPR);

        const particles = [];
        const colors = ['#ffc107','#ff5252','#4caf50','#2196f3','#9c27b0'];
        for (let i=0;i<80;i++) {
            particles.push({
                x: Math.random()*window.innerWidth,
                y: -10 - Math.random()*200,
                vx: (Math.random()-0.5)*6,
                vy: 2+Math.random()*6,
                size: 6+Math.random()*8,
                color: colors[Math.floor(Math.random()*colors.length)],
                rot: Math.random()*360,
            });
        }

        let t = 0;
        const id = setInterval(()=>{
            t+=1;
            ctx.clearRect(0,0,canvas.width,canvas.height);
            particles.forEach(p=>{
                p.x += p.vx; p.y += p.vy; p.vy += 0.08;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot*Math.PI/180);
                ctx.fillStyle = p.color;
                ctx.fillRect(-p.size/2, -p.size/2, p.size, p.size);
                ctx.restore();
            });
            if (t>120) { clearInterval(id); ctx.clearRect(0,0,canvas.width,canvas.height); }
        }, 16);
    } catch (e) { console.warn('Confetti failed', e); }
}

function playAchievementUnlock(achievementId) {
    // find the badge element in DOM and add unlock class
    try {
        const el = document.querySelector(`#achievementContainer .badge.${achievementId}`) || document.querySelector(`#badgeContainer .badge.${achievementId}`);
        if (el) {
            el.classList.remove('locked');
            el.classList.add('earned','unlock');
            // remove unlock class after animation so it can replay next time
            setTimeout(()=>el.classList.remove('unlock'), 1200);
        }
    } catch (e) { /* ignore */ }
    // play confetti
    runConfetti();
}

function closeQuiz() {
    console.log('closeQuiz çağrıldı - Stack trace:', new Error().stack);
    document.body.classList.remove('quiz-open');
    
    // Reset to loading state after a delay
    setTimeout(() => {
        if (quizLoading) quizLoading.classList.remove('hidden');
        if (quizContent) quizContent.classList.add('hidden');
        if (quizCompleted) quizCompleted.classList.add('hidden');
        if (quizResults) quizResults.classList.add('hidden');
    }, 300);
}

// ============ OKUNAN HABERLER VE QUIZ SİSTEMİ ============

// Okunan haberleri takip et
let readArticles = new Set(JSON.parse(localStorage.getItem('readArticles') || '[]'));

// Client-side record of granted XP refs to avoid duplicate grant attempts
let grantedXpRefs = new Set(JSON.parse(localStorage.getItem('grantedXpRefs') || '[]'));

// Okunan haber sayısını güncelle
function updateReadArticlesCount() {
    const count = readArticles.size;
    const quizBadge = document.querySelector('#quizBadge');
    if (quizBadge) {
        quizBadge.textContent = `${count}/5`;
        
        // 5'e ulaştıysa animasyon ekle
        if (count >= 5) {
            quizBadge.classList.add('quiz-ready');
        } else {
            quizBadge.classList.remove('quiz-ready');
        }
    }
    
    // Daire progress'i güncelle
    updateCircularProgress(count);
}

// 5 parçalı daireyi güncelle
function updateCircularProgress(count) {
    const segments = document.querySelectorAll('.quiz-progress-segment');
    segments.forEach((segment, index) => {
        if (index < count) {
            segment.classList.add('filled');
        } else {
            segment.classList.remove('filled');
        }
    });
    
    // 5 ve üstünde yanıp sönsün
    const progressCircle = document.querySelector('.quiz-progress-circle');
    if (progressCircle) {
        if (count >= 5) {
            progressCircle.classList.add('pulse');
        } else {
            progressCircle.classList.remove('pulse');
        }
    }
}

// Haber okuma kaydı
function markArticleAsRead(articleUrl) {
    if (!articleUrl) return false;
    
    // Daha önce okunmuş mu kontrol et
    if (readArticles.has(articleUrl)) {
        return false; // Zaten okunmuş
    }
    
    // Okunan haberlere ekle
    readArticles.add(articleUrl);
    localStorage.setItem('readArticles', JSON.stringify([...readArticles]));
    
    // UI'ı güncelle
    updateReadArticlesCount();
    
    // If this is the user's very first article read, set the 'ilk_haber' achievement
    try {
        if (!localStorage.getItem('ilk_haber')) {
            // If after adding, size is at least 1 -> first read
            if (readArticles.size >= 1) {
                localStorage.setItem('ilk_haber', '1');
                // play local unlock animation
                try { playAchievementUnlock('ilk_haber'); } catch(e) {}
                // try to persist to server if authenticated and trigger unlock if server returns non-dedup
                if (authState && authState.token) {
                    (async () => {
                        try {
                            const r = await fetch(`${API_BASE_URL}/achievements`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authState.token}` },
                                body: JSON.stringify({ achievement_id: 'ilk_haber' })
                            });
                            if (r.ok) {
                                const j = await r.json();
                                if (j && !j.dedup) { try { playAchievementUnlock('ilk_haber'); } catch(e){} }
                            }
                        } catch (e) { console.warn('Could not persist ilk_haber', e); }
                    })();
                }
                // refresh profile UI so achievement appears immediately
                (async () => { try { await refreshUserProfile(); } catch(e){/*ignore*/} })();
            }
        }
    } catch (e) {
        console.warn('Could not set ilk_haber flag', e);
    }
    
    return true; // Yeni okuma
}

// Quiz tamamlandığında okunan haberleri sıfırla
function resetReadArticles() {
    readArticles.clear();
    localStorage.setItem('readArticles', JSON.stringify([]));
    updateReadArticlesCount();
}

// Quiz analiz verilerini sakla
function saveQuizResult(result) {
    const quizHistory = JSON.parse(localStorage.getItem('quizHistory') || '[]');
    
    const quizRecord = {
        date: new Date().toISOString(),
        correct: result.correct_count || 0,
        total: result.total_questions || 5,
        xp: result.xp_earned || 0,
        questions: result.results || []
    };
    
    quizHistory.push(quizRecord);
    
    // Son 50 quiz'i sakla
    if (quizHistory.length > 50) {
        quizHistory.shift();
    }
    
    localStorage.setItem('quizHistory', JSON.stringify(quizHistory));
}

// Quiz analiz modal fonksiyonları
function showQuizAnalysis() {
    console.log('showQuizAnalysis fonksiyonu çağrıldı!');
    const quizHistory = JSON.parse(localStorage.getItem('quizHistory') || '[]');
    const quizAnalysisOverlay = document.querySelector('.quiz-analysis-overlay');
    
    console.log('Quiz History:', quizHistory);
    console.log('Quiz Analysis Overlay:', quizAnalysisOverlay);
    
    if (!quizAnalysisOverlay) {
        console.error('Quiz Analysis Overlay bulunamadı!');
        return;
    }
    
    // İstatistikleri hesapla
    let totalQuizzes = quizHistory.length;
    let totalCorrect = 0;
    let totalQuestions = 0;
    let totalXP = 0;
    
    quizHistory.forEach(quiz => {
        totalCorrect += quiz.correct || 0;
        totalQuestions += quiz.total || 0;
        totalXP += quiz.xp || 0;
    });
    
    const avgScore = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
    
    // İstatistikleri güncelle
    document.getElementById('totalQuizzes').textContent = totalQuizzes;
    document.getElementById('totalCorrect').textContent = totalCorrect;
    document.getElementById('totalXP').textContent = totalXP;
    document.getElementById('avgScore').textContent = `${avgScore}%`;
    
    // Quiz geçmişini listele
    const historyList = document.getElementById('quizHistoryList');
    
    if (quizHistory.length === 0) {
        historyList.innerHTML = '<p class="empty-state">Henüz quiz çözmediniz.</p>';
    } else {
        historyList.innerHTML = '';
        
        // En son quiz'ler önce gösterilsin
        quizHistory.slice().reverse().forEach((quiz, index) => {
            const date = new Date(quiz.date);
            const dateStr = date.toLocaleDateString('tr-TR', { 
                day: 'numeric', 
                month: 'long', 
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
            
            const successRate = quiz.total > 0 ? Math.round((quiz.correct / quiz.total) * 100) : 0;
            
            const historyItem = document.createElement('div');
            historyItem.className = 'quiz-history-item';
            historyItem.innerHTML = `
                <div class="quiz-history-header">
                    <span class="quiz-history-date">${dateStr}</span>
                    <span class="quiz-history-xp">+${quiz.xp} XP</span>
                </div>
                <div class="quiz-history-stats">
                    <div class="quiz-history-score">
                        <span class="score-badge ${successRate >= 80 ? 'success' : successRate >= 50 ? 'warning' : 'danger'}">
                            ${quiz.correct}/${quiz.total}
                        </span>
                        <span class="score-percentage">${successRate}% Başarı</span>
                    </div>
                </div>
            `;
            
            historyList.appendChild(historyItem);
        });
    }
    
    quizAnalysisOverlay.classList.add('active');
}

function hideQuizAnalysis() {
    const quizAnalysisOverlay = document.querySelector('.quiz-analysis-overlay');
    if (!quizAnalysisOverlay) return;
    
    quizAnalysisOverlay.classList.remove('active');
}

// Check quiz status on load
checkQuizStatus();
updateReadArticlesCount();

// ============================================================================
// SCROLL TO TOP FUNCTIONALITY
// ============================================================================

const scrollToTopBtn = document.getElementById('scrollToTop');

// Show/hide scroll to top button based on scroll position
function toggleScrollButton() {
    if (window.scrollY > 300) {
        scrollToTopBtn?.classList.add('visible');
    } else {
        scrollToTopBtn?.classList.remove('visible');
    }
}

// Smooth scroll to top
function scrollToTop() {
    window.scrollTo({
        top: 0,
        behavior: 'smooth'
    });
}

// Event listeners
window.addEventListener('scroll', toggleScrollButton);
if (scrollToTopBtn) {
    scrollToTopBtn.addEventListener('click', scrollToTop);
}

// Initial check
toggleScrollButton();

// ============================================================================
// NEWS SCORING INFO MODAL
// ============================================================================

const newsInfoBtn = document.getElementById('newsInfoBtn');
const newsInfoOverlay = document.getElementById('newsInfoOverlay');
const newsInfoCloseBtn = document.getElementById('newsInfoCloseBtn');

// Show news info modal
function showNewsInfo() {
    if (newsInfoOverlay) {
        newsInfoOverlay.classList.add('active');
    }
}

// Hide news info modal
function hideNewsInfo() {
    if (newsInfoOverlay) {
        newsInfoOverlay.classList.remove('active');
    }
}

// Event listeners
if (newsInfoBtn) {
    newsInfoBtn.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent event bubbling
        showNewsInfo();
    });
}

if (newsInfoCloseBtn) {
    newsInfoCloseBtn.addEventListener('click', hideNewsInfo);
}

// Close when clicking overlay background
if (newsInfoOverlay) {
    newsInfoOverlay.addEventListener('click', (e) => {
        if (e.target === newsInfoOverlay) {
            hideNewsInfo();
        }
    });
}

// Prevent modal content clicks from closing
const newsInfoModal = document.querySelector('.news-info-modal');
if (newsInfoModal) {
    newsInfoModal.addEventListener('click', (e) => {
        e.stopPropagation();
    });
}

// ====================================
// FILTERED NEWS PANEL SYSTEM
// ====================================

let allArticles = [];
let currentFilter = 'all';

// DOM Elements
const filteredNewsOverlay = document.getElementById('filteredNewsOverlay');
const filteredNewsCloseBtn = document.getElementById('filteredNewsCloseBtn');
const filteredNewsList = document.getElementById('filteredNewsList');
const filteredNewsTitle = document.getElementById('filteredNewsTitle');
const filterStatusText = document.getElementById('filterStatusText');
const filterButtons = document.querySelectorAll('.filter-btn');

// Load articles from articles.json
async function loadAllArticles() {
    try {
        // HTML is in apps/, need to go up one level to reach data/
        const response = await fetch('../data/processed/articles/articles.json');
        if (!response.ok) {
            throw new Error(`Articles yüklenemedi - HTTP ${response.status}`);
        }
        const data = await response.json();
        // JSON is directly an array, not {articles: [...]}
        allArticles = Array.isArray(data) ? data : [];
        console.log(`✅ ${allArticles.length} haber başarıyla yüklendi`);
        console.log('İlk 3 haber:', allArticles.slice(0, 3));
        return allArticles;
    } catch (error) {
        console.error('❌ Articles.json yükleme hatası:', error);
        allArticles = [];
        return [];
    }
}

// Open filtered news panel with specific filter
async function openFilteredNews(filter = 'all') {
    console.log('Opening filtered news with filter:', filter);
    
    // Close news info modal if open
    hideNewsInfo();
    
    // Load articles if not loaded yet
    if (allArticles.length === 0) {
        await loadAllArticles();
    }
    
    // Set current filter
    currentFilter = filter;
    
    // Update UI
    updateFilterUI();
    renderFilteredNews();
    
    // Open overlay
    if (filteredNewsOverlay) {
        filteredNewsOverlay.classList.add('active');
    }
}

// Close filtered news panel
function closeFilteredNews() {
    if (filteredNewsOverlay) {
        filteredNewsOverlay.classList.remove('active');
    }
}

// Update filter UI (active button, title, banner)
function updateFilterUI() {
    const filterNames = {
        all: { title: '📰 Tüm Haberler', status: 'Tüm haberler gösteriliyor' },
        critical: { title: '🔴 Kritik Haberler', status: 'Kritik (10 puan) haberler gösteriliyor' },
        high: { title: '🟠 Yüksek Önemli Haberler', status: 'Yüksek önemli (7-9 puan) haberler gösteriliyor' },
        medium: { title: '🔵 Orta Önemli Haberler', status: 'Orta önemli (4-6 puan) haberler gösteriliyor' },
        low: { title: '🟢 Düşük Önemli Haberler', status: 'Düşük önemli (1-3 puan) haberler gösteriliyor' }
    };
    
    const filterInfo = filterNames[currentFilter] || filterNames.all;
    
    // Update title
    if (filteredNewsTitle) {
        filteredNewsTitle.textContent = filterInfo.title;
    }
    
    // Update banner
    if (filterStatusText) {
        filterStatusText.textContent = filterInfo.status;
    }
    
    // Update active button
    filterButtons.forEach(btn => {
        if (btn.dataset.filter === currentFilter) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
}

// Filter articles based on importance score
function filterArticlesByImportance(articles, filter) {
    console.log(`🔍 Filtreleme yapılıyor: filter="${filter}", toplam=${articles.length} haber`);
    
    if (filter === 'all') {
        console.log('✅ Tüm haberler döndürülüyor');
        return articles;
    }
    
    const filtered = articles.filter(article => {
        const score = article.importance_score || 0;
        
        let match = false;
        switch (filter) {
            case 'critical':
                match = score === 10;
                break;
            case 'high':
                match = score >= 7 && score <= 9;
                break;
            case 'medium':
                match = score >= 4 && score <= 6;
                break;
            case 'low':
                match = score >= 1 && score <= 3;
                break;
            default:
                match = true;
        }
        
        return match;
    });
    
    console.log(`✅ Filtreleme sonucu: ${filtered.length} haber eşleşti`);
    return filtered;
}

// Get importance class from score
function getImportanceClassFromScore(score) {
    if (score >= 10) return 'importance-critical';
    if (score >= 7) return 'importance-high';
    if (score >= 4) return 'importance-medium';
    return 'importance-low';
}

// Render filtered news
function renderFilteredNews() {
    if (!filteredNewsList) {
        console.error('❌ filteredNewsList element bulunamadı!');
        return;
    }
    
    console.log(`📊 Filtreleme başlıyor:`, {
        totalArticles: allArticles.length,
        currentFilter: currentFilter,
        sampleScores: allArticles.slice(0, 5).map(a => a.importance_score)
    });
    
    const filteredArticles = filterArticlesByImportance(allArticles, currentFilter);
    
    console.log(`✅ Filtreleme tamamlandı: ${filteredArticles.length} haber bulundu`);
    
    // Clear list
    filteredNewsList.innerHTML = '';
    
    // Empty state
    if (filteredArticles.length === 0) {
        console.warn('⚠️ Filtrelenmiş haber bulunamadı');
        filteredNewsList.innerHTML = `
            <div class="empty-state-message">
                <h4>Haber Bulunamadı</h4>
                <p>Bu kriterlere uygun haber bulunmamaktadır.</p>
            </div>
        `;
        return;
    }
    
    // Render articles
    filteredArticles.forEach(article => {
        const newsItem = document.createElement('div');
        newsItem.className = `filtered-news-item ${getImportanceClassFromScore(article.importance_score || 0)}`;
        
        const title = document.createElement('a');
        title.className = 'news-title';
        title.href = article.url || '#';
        title.target = '_blank';
        title.rel = 'noopener noreferrer';
        title.textContent = article.title || 'Başlıksız Haber';
        
        const meta = document.createElement('div');
        meta.className = 'news-meta';
        
        // JSON structure: location.country
        if (article.location && article.location.country) {
            const countrySpan = document.createElement('span');
            countrySpan.textContent = `📍 ${article.location.country}`;
            meta.appendChild(countrySpan);
        }
        
        // Category mapping
        if (article.category) {
            const categorySpan = document.createElement('span');
            const categoryNames = {
                'guncel': 'Güncel',
                'dunya': 'Dünya',
                'ekonomi': 'Ekonomi',
                'spor': 'Spor'
            };
            const categoryName = categoryNames[article.category] || article.category;
            categorySpan.textContent = `🏷️ ${categoryName}`;
            meta.appendChild(categorySpan);
        }
        
        // JSON structure: published_at (not pub_date)
        if (article.published_at) {
            const dateSpan = document.createElement('span');
            const date = new Date(article.published_at);
            dateSpan.textContent = `📅 ${date.toLocaleDateString('tr-TR')}`;
            meta.appendChild(dateSpan);
        }
        
        const summary = document.createElement('div');
        summary.className = 'news-summary';
        summary.textContent = article.summary || '';
        
        // Importance badge
        const badge = document.createElement('div');
        badge.className = 'news-importance-badge';
        const score = article.importance_score || 0;
        
        if (score >= 7) {
            badge.innerHTML = `${score} <span class="badge-exclamation">!</span>`;
        } else {
            badge.textContent = score;
        }
        
        if (score >= 10) {
            badge.classList.add('badge-critical');
        } else if (score >= 7) {
            badge.classList.add('badge-high');
        } else if (score >= 4) {
            badge.classList.add('badge-medium');
        } else {
            badge.classList.add('badge-low');
        }
        
        newsItem.appendChild(title);
        newsItem.appendChild(meta);
        if (article.summary) newsItem.appendChild(summary);
        newsItem.appendChild(badge);
        
        filteredNewsList.appendChild(newsItem);
    });
}

// Event Listeners

// Close button
if (filteredNewsCloseBtn) {
    filteredNewsCloseBtn.addEventListener('click', closeFilteredNews);
}

// Close when clicking overlay
if (filteredNewsOverlay) {
    filteredNewsOverlay.addEventListener('click', (e) => {
        if (e.target === filteredNewsOverlay) {
            closeFilteredNews();
        }
    });
}

// Filter buttons
filterButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        const filter = btn.dataset.filter;
        currentFilter = filter;
        updateFilterUI();
        renderFilteredNews();
    });
});

// Show all button
// Add click handlers to score category cards in news info modal
document.addEventListener('DOMContentLoaded', () => {
    const scoreCategories = document.querySelectorAll('.score-category');
    scoreCategories.forEach(category => {
        category.style.cursor = 'pointer';
        
        category.addEventListener('click', () => {
            let filter = 'all';
            
            if (category.classList.contains('critical')) {
                filter = 'critical';
            } else if (category.classList.contains('high')) {
                filter = 'high';
            } else if (category.classList.contains('medium')) {
                filter = 'medium';
            } else if (category.classList.contains('low')) {
                filter = 'low';
            }
            
            openFilteredNews(filter);
        });
    });
});

// Close with Escape key
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && newsInfoOverlay?.classList.contains('active')) {
        hideNewsInfo();
    }
});

// ============================================================================
// HIGH IMPORTANCE NEWS MARKERS ON 3D GLOBE
// ============================================================================

let highImportanceMarkers3D = []; // Marker'ları sakla

// 3D Globe'da yüksek önem puanlı haberleri göster - DEVRE DIŞI
async function display3DHighImportanceMarkers() {
    // 3D marker sistemi kaldırıldı - sadece alttaki SVG haritada marker'lar gösteriliyor
    console.log('3D marker sistemi devre dışı bırakıldı');
    return;
    
    /* KALDIRILAN 3D MARKER KODU
    if (!globeGroup || !scene) {
        console.log('Globe henüz hazır değil');
        return;
    }
    
    // Eski marker'ları temizle
    highImportanceMarkers3D.forEach(marker => {
        globeGroup.remove(marker.group);
    });
    highImportanceMarkers3D = [];
    
    const highImportanceNews = await loadHighImportanceNews();
    console.log(`3D Globe için ${highImportanceNews.length} yüksek önemli haber yüklendi`);
    */
    
    // Her haber için 3D marker oluştur
    highImportanceNews.forEach(newsItem => {
        const countryName = extractCountryFromNews(newsItem);
        if (!countryName) {
            console.log('3D - Ülke bulunamadı:', newsItem.aciklama?.substring(0, 50));
            return;
        }
        
        console.log(`3D Marker ekleniyor - Ülke: ${countryName}, Önem: ${newsItem.onem_puani}`);
        
        // SVG'deki ülke elementini bul
        const countryPath = svgCountries.find(path => {
            const pathName = path.getAttribute('data-name');
            const normalized1 = normalizeCountryName(pathName);
            const normalized2 = normalizeCountryName(countryName);
            return normalized1 === normalized2;
        });
        
        if (!countryPath) {
            console.log(`3D - SVG path bulunamadı: ${countryName}`);
            return;
        }
        
        // SVG path'in indeksini bul
        const countryIdx = svgCountries.indexOf(countryPath);
        if (countryIdx === -1) return;
        
        console.log(`${countryName} - SVG path bulundu, index=${countryIdx}, data-name="${countryPath.getAttribute('data-name')}"`);
        
        // Ülkenin merkez koordinatlarını hesapla (mevcut globe koduyla aynı formül)
        const bbox = bBoxes[countryIdx];
        if (!bbox) {
            console.log(`3D - BBox bulunamadı: ${countryName}`);
            return;
        }
        
        console.log(`${countryName} - BBox: x=${bbox.x.toFixed(0)}, y=${bbox.y.toFixed(0)}, w=${bbox.width.toFixed(0)}, h=${bbox.height.toFixed(0)}`);
        
        // Gerçek coğrafi koordinatları kullan (Latitude, Longitude)
        const realCoordinates = {
            'Turkey': { lat: 39, lon: 35 },
            'Palestine': { lat: 31.5, lon: 35.2 },
            'Israel': { lat: 31.5, lon: 35.2 },
            'United States of America': { lat: 37, lon: -95 },
            'Switzerland': { lat: 47, lon: 8 },
            'Vietnam': { lat: 16, lon: 106 },
            'Czech Republic': { lat: 49.8, lon: 15.5 },
            'Moldova': { lat: 47, lon: 29 }
        };
        
        let x, y, z; // Değişkenleri burada tanımla
        
        // MANUEL COĞRAFİ KOORDINAT - gerçek lat/lon kullan
        const realCoords = {
            'Turkey': { lat: 39, lon: 35 },
            'Palestine': { lat: 31.5, lon: 35.2 }
        };
        
        if (realCoords[countryName]) {
            const coords = realCoords[countryName];
            
            // Equirectangular projection için standard formül
            // Texture mapping: u = (lon + 180) / 360, v = (90 - lat) / 180
            // Sonra spherical → cartesian
            
            const latRad = coords.lat * Math.PI / 180;
            const lonRad = coords.lon * Math.PI / 180;
            
            const radius = 1.35;
            
            // Three.js standard spherical koordinat → cartesian
            // Equirectangular texture için doğru mapping
            x = radius * Math.cos(latRad) * Math.sin(lonRad);
            y = radius * Math.sin(latRad);
            z = radius * Math.cos(latRad) * Math.cos(lonRad);
            
            console.log(`${countryName} - MANUEL gerçek koordinat: lat=${coords.lat}°, lon=${coords.lon}° → x=${x.toFixed(2)}, y=${y.toFixed(2)}, z=${z.toFixed(2)}`);
        } else {
            // computeFocusVectorFromIdx kullan (fallback)
            const focusVector = computeFocusVectorFromIdx(countryIdx);
            if (!focusVector) {
                console.log(`${countryName} - Focus vector hesaplanamadı`);
                return;
            }
            
            const radius = 1.35;
            x = focusVector.x * radius;
            y = focusVector.y * radius;
            z = focusVector.z * radius;
            
            console.log(`${countryName} - computeFocusVectorFromIdx kullanıldı → x=${x.toFixed(2)}, y=${y.toFixed(2)}, z=${z.toFixed(2)}`);
        }
        
        // Marker grubu oluştur
        const markerGroup = new THREE.Group();
        markerGroup.position.set(x, y, z);
        
        // Kırmızı nokta (Sphere) - TEST: ÇOK BÜYÜK YAP
        const dotGeometry = new THREE.SphereGeometry(0.1, 16, 16); // 0.02 → 0.1 (5x büyük)
        const dotMaterial = new THREE.MeshBasicMaterial({
            color: 0xff0000,
            transparent: true,
            opacity: 1
        });
        const dot = new THREE.Mesh(dotGeometry, dotMaterial);
        markerGroup.add(dot);
        
        // Dış halka (Ring) - TEST: ÇOK BÜYÜK YAP
        const ringGeometry = new THREE.RingGeometry(0.1, 0.15, 32); // 0.02/0.035 → 0.1/0.15
        const ringMaterial = new THREE.MeshBasicMaterial({
            color: 0xff0000,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide
        });
        const ring = new THREE.Mesh(ringGeometry, ringMaterial);
        
        // Ring'i küre merkezine baktır (yüzeye paralel olması için)
        ring.lookAt(new THREE.Vector3(0, 0, 0));
        markerGroup.add(ring);
        
        // Animasyon için marker bilgilerini sakla
        const markerData = {
            group: markerGroup,
            dot: dot,
            ring: ring,
            dotMaterial: dotMaterial,
            ringMaterial: ringMaterial,
            ringGeometry: ringGeometry,
            phase: Math.random() * Math.PI * 2, // Random başlangıç fazı
            newsItem: newsItem,
            countryName: countryName
        };
        
        highImportanceMarkers3D.push(markerData);
        
        // TEST: Scene'e ekle, globeGroup'a değil - böylece globe dönerken marker sabit kalır
        scene.add(markerGroup);
        console.log(`${countryName} marker SCENE'e eklendi (globeGroup'a değil)`);
    });
    
    console.log(`3D Globe'da ${highImportanceMarkers3D.length} marker eklendi`);
}

// Animasyon döngüsünde marker'ları güncelle - DEVRE DIŞI
function animate3DMarkers() {
    // 3D marker animasyonu kaldırıldı
    return;
    
    /* KALDIRILAN ANIMASYON KODU
    highImportanceMarkers3D.forEach(marker => {
        marker.phase += 0.08;
        
        // Nokta yanıp sönme
        const dotOpacity = 0.7 + 0.3 * Math.sin(marker.phase);
        marker.dotMaterial.opacity = dotOpacity;
        
        // Halka genişleme ve solma
        const sinValue = Math.abs(Math.sin(marker.phase * 0.5));
        const scale = 1 + 1.5 * sinValue;
        marker.ring.scale.set(scale, scale, 1);
        
        const ringOpacity = 0.9 * (1 - sinValue);
        marker.ringMaterial.opacity = ringOpacity;
    });
    */
}

// ============================================================================
// HIGH IMPORTANCE NEWS MARKERS ON SVG MAP (ESKİ)
// ============================================================================

// Harita yüklendiğinde yüksek önem puanlı haberleri göster
if (svgMapDomEl) {
    // Harita elementinin tamamen yüklenmesini bekle
    setTimeout(() => {
        displayHighImportanceMarkers();
    }, 1000);
}

// Her 30 saniyede bir güncelle
setInterval(() => {
    if (svgMapDomEl) {
        displayHighImportanceMarkers();
    }
}, 30000);
