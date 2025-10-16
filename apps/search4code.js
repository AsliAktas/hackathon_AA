import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GUI} from "https://cdn.skypack.dev/lil-gui@0.17.0";
import {COUNTRY_TURKISH_DISPLAY_NAMES} from "./country-names-tr.js";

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
let mediumImportanceCountries = new Set(); // 4.0-6.9 arası önem değeri olan haberler içeren ülkeler
let lowImportanceCountries = new Set(); // 0-3.9 arası önem değeri olan haberler içeren ülkeler

const countryFillOverrides = new Map();
const svgCountryIndexByName = new Map();
const canonicalToSvgNameMap = new Map();
const canonicalToVectorMap = new Map();

let countryLinksCache = null;
// connectionsGroup artık 3D globe için kullanılmıyor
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

// LocalStorage'dan ayarları yükle
const GLOBE_SETTINGS_KEY = 'globe_settings';
const savedSettings = localStorage.getItem(GLOBE_SETTINGS_KEY);
const defaultSettings = {
    strokeColor: "#111111",
    defaultColor: "#9a9591",
    hoverColor: "#00C9A2",
    fogColor: "#e4e5e6",
    fogDistance: 2.65,
    autoRotateSpeed: 0.5,
    strokeWidth: 0.75,
    hiResScalingFactor: 2,
    lowResScalingFactor: .7
};

// Kaydedilmiş ayarları kullan veya varsayılanları kullan
const params = savedSettings ? { ...defaultSettings, ...JSON.parse(savedSettings) } : defaultSettings;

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
let isDragging = false;
let dragStartTime = 0;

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

// Alias for compatibility
function canonicalToSvgName(canonicalName) {
    return getSvgNameForCanonical(canonicalName);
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
    quizBtn.addEventListener('click', () => {
        openQuiz();
    });
}

if (quizNextBtn) {
    quizNextBtn.addEventListener('click', () => {
        if (!quizNextBtn.disabled) {
            handleNextQuestion();
        }
    });
}

// Quiz X (close) button
if (quizCloseBtn) {
    quizCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation(); // Modal'a ulaşmasın
        closeQuiz();
    });
}

if (quizOverlay) {
    quizOverlay.addEventListener('click', (e) => {
        if (e.target === quizOverlay) closeQuiz();
    });
}
if (quizModal) {
    // Quiz modal içindeki tıklamaların overlay'e ulaşmasını engelle
    quizModal.addEventListener('click', (event) => {
        // Modal içindeki tüm tıklamaların overlay'e ulaşmasını engelle
        event.stopPropagation();
    });
    
    // Quiz action butonlarına (Tamam, Kapat) event listener ekle
    const actionButtons = quizModal.querySelectorAll('.quiz-close-action-btn');
    actionButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            closeQuiz();
        });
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
            const key = String(cat || '').trim().toLowerCase();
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
        // "/" ile ayrılmış kategorilerde sadece ilk kısmı al
        const cleanCat = cat.includes('/') ? cat.split('/')[0].trim() : cat;
        const displayName = categoryDisplayNames[cleanCat.toLowerCase()] || cleanCat.charAt(0).toUpperCase() + cleanCat.slice(1);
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
                    const categoryName = String(cat || '').trim().toLowerCase();
                    if (categoryName) categorySet.add(categoryName);
                });
            }
        }
        
        // If no country is selected or no categories found, get all categories
        if (categorySet.size === 0) {
            Object.values(data || {}).forEach((perCountry) => {
                Object.keys(perCountry || {}).forEach((cat) => {
                    const key = String(cat || '').trim().toLowerCase();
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
            // "/" ile ayrılmış kategorilerde sadece ilk kısmı al
            const cleanCategory = category.includes('/') ? category.split('/')[0].trim() : category;
            const displayName = categoryDisplayNames[cleanCategory.toLowerCase()] || cleanCategory.charAt(0).toUpperCase() + cleanCategory.slice(1);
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
        
        // Tüm eski bağlantı çizgilerini temizle
        clearAllConnections();
        
        initUserProfile();
        initScene();
        // createControls(); // Kalıcı ayarlar localStorage'da olduğu için GUI kaldırıldı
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
        
        // Orta önem değerine sahip ülkeleri yükle ve işaretle
        loadMediumImportanceCountries()
            .then(() => {
                addMediumImportanceMarkers();
            })
            .catch((error) => {
                console.warn("Orta önem değerli ülkeler yüklenemedi.", error);
            });
        
        // Düşük önem değerine sahip ülkeleri yükle ve işaretle
        loadLowImportanceCountries()
            .then(() => {
                addLowImportanceMarkers();
            })
            .catch((error) => {
                console.warn("Düşük önem değerli ülkeler yüklenemedi.", error);
            });
        
        // Kategori bazlı bağlantı çizgileri
        renderFlatMapConnections().catch((error) => {
            console.warn("Düz harita bağlantıları görselleştirilemedi.", error);
        });
        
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
        console.log("Tıklama engellendi (isHoverable = false). Küre dönüyor olabilir."); 
        return;
    }
    
    rayCaster.setFromCamera(pointer, camera);
    
    // 3D bağlantı çizgileri kaldırıldı - sadece ülke tıklaması kontrol ediliyor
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

    // Kamera boyutları küçültülerek globe %30 büyütüldü (1.5 / 1.3 ≈ 1.15)
    camera = new THREE.OrthographicCamera(-1.15, 1.15, 1.15, -1.15, 0, 3.5);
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

    // Globe üzerine gelindiğinde dönmeyi durdur, çıkıldığında başlat
    if (canvasEl) {
        canvasEl.addEventListener('mouseenter', () => {
            if (controls && controls.autoRotate) {
                controls.autoRotate = false;
            }
        });
        
        canvasEl.addEventListener('mouseleave', () => {
            if (controls && !storedCameraState) {
                controls.autoRotate = true;
            }
        });
    }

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
        // Ticker gibi 200 limit kullan
        const resp = await fetch(`${API_BASE_URL}/articles?limit=200`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        if (!resp.ok) throw new Error(`Makaleler alınamadı (${resp.status})`);
        
        const payload = await resp.json();
        const articles = payload?.items || [];
        
        console.log(`📊 Toplam ${articles.length} haber yüklendi`);
        
        highImportanceCountries.clear();
        let highImportanceCount = 0;
        
        // 7.0'dan büyük önem puanına sahip haberler için ülkeleri bul
        articles.forEach(article => {
            const importance = article?.importance_score || 0;
            if (importance > 7.0) {
                const country = article?.country;
                if (country) {
                    highImportanceCountries.add(country);
                    highImportanceCount++;
                    console.log(`Yüksek önem bulundu: ${country} (${importance})`);
                }
            }
        });
        
        console.log(`🔴 Yüksek önem değerine sahip ülkeler (${highImportanceCountries.size}):`, Array.from(highImportanceCountries));
        console.log(`📰 Toplam ${highImportanceCount} adet yüksek önem haberi`);
        return highImportanceCountries;
    } catch (error) {
        console.warn("Yüksek önem değerli ülkeler alınamadı.", error);
        return highImportanceCountries;
    }
}

async function loadMediumImportanceCountries() {
    try {
        // Ticker gibi 200 limit kullan
        const resp = await fetch(`${API_BASE_URL}/articles?limit=200`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        if (!resp.ok) throw new Error(`Makaleler alınamadı (${resp.status})`);
        
        const payload = await resp.json();
        const articles = payload?.items || [];
        
        console.log(`📊 Toplam ${articles.length} haber yüklendi (orta önem için)`);
        
        mediumImportanceCountries.clear();
        let mediumImportanceCount = 0;
        
        // 4.0-6.9 arası önem puanına sahip haberler için ülkeleri bul
        articles.forEach(article => {
            const importance = article?.importance_score || 0;
            if (importance >= 4.0 && importance <= 6.9) {
                const country = article?.country;
                if (country) {
                    mediumImportanceCountries.add(country);
                    mediumImportanceCount++;
                    console.log(`Orta önem bulundu: ${country} (${importance})`);
                }
            }
        });
        
        console.log(`🟠 Orta önem değerine sahip ülkeler (${mediumImportanceCountries.size}):`, Array.from(mediumImportanceCountries));
        console.log(`📰 Toplam ${mediumImportanceCount} adet orta önem haberi`);
        return mediumImportanceCountries;
    } catch (error) {
        console.warn("Orta önem değerli ülkeler alınamadı.", error);
        return mediumImportanceCountries;
    }
}

async function loadLowImportanceCountries() {
    try {
        // 200 limit kullan
        const resp = await fetch(`${API_BASE_URL}/articles?limit=200`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        if (!resp.ok) throw new Error(`Makaleler alınamadı (${resp.status})`);
        
        const payload = await resp.json();
        const articles = payload?.items || [];
        
        console.log(`📊 Toplam ${articles.length} haber yüklendi (düşük önem için)`);
        
        lowImportanceCountries.clear();
        let lowImportanceCount = 0;
        
        // 0-3.9 arası önem puanına sahip haberler için ülkeleri bul
        articles.forEach(article => {
            const importance = article?.importance_score || 0;
            if (importance >= 0 && importance < 4.0) {
                const country = article?.country;
                if (country) {
                    lowImportanceCountries.add(country);
                    lowImportanceCount++;
                    console.log(`Düşük önem bulundu: ${country} (${importance})`);
                }
            }
        });
        
        console.log(`🟢 Düşük önem değerine sahip ülkeler (${lowImportanceCountries.size}):`, Array.from(lowImportanceCountries));
        console.log(`📰 Toplam ${lowImportanceCount} adet düşük önem haberi`);
        return lowImportanceCountries;
    } catch (error) {
        console.warn("Düşük önem değerli ülkeler alınamadı.", error);
        return lowImportanceCountries;
    }
}

// Kategori renk paletleri - düz renkler, efektsiz
const CATEGORY_COLORS = {
    'guncel': '#10B981',  // Yeşil - Güncel
    'dunya': '#3B82F6',   // Mavi - Dünya
    'ekonomi': '#F59E0B', // Turuncu - Ekonomi
    'spor': '#EF4444'     // Kırmızı - Spor
};

async function loadCountryLinks(forceRefresh = false) {
    console.log(`📡 [loadCountryLinks] Başlatıldı (forceRefresh: ${forceRefresh})`);
    
    if (countryLinksCache && !forceRefresh) {
        console.log(`✅ [loadCountryLinks] Cache'den döndürülüyor (${countryLinksCache.links?.length || 0} bağlantı)`);
        return countryLinksCache;
    }

    try {
        console.log('🔄 [loadCountryLinks] Kategoriler yükleniyor...');
        // Tüm kategori dosyalarını paralel olarak yükle
        const categories = ['guncel', 'dunya', 'ekonomi', 'spor'];
        const promises = categories.map(async (category) => {
            try {
                const url = `../data/harita_eklentisi_verileri/baglanti_cizgi_haberler/baglanti_cizgi_veriler/harita_baglanti_${category}.json`;
                console.log(`  📥 Yükleniyor: ${url}`);
                const response = await fetch(url);
                if (!response.ok) {
                    console.error(`  ❌ ${category} kategorisi yüklenemedi: HTTP ${response.status}`);
                    return [];
                }
                const data = await response.json();
                console.log(`  ✅ ${category}: ${data.length} öğe yüklendi`);
                // Her bağlantıya kategori bilgisi ekle
                return Array.isArray(data) ? data.map(item => ({...item, category})) : [];
            } catch (err) {
                console.error(`  ❌ ${category} kategorisi yüklenemedi:`, err);
                return [];
            }
        });

        const results = await Promise.all(promises);
        const allLinks = results.flat();
        
        countryLinksCache = { 
            links: allLinks, 
            generated_at: new Date().toISOString() 
        };
        
        console.log(`✅ [loadCountryLinks] Toplam ${allLinks.length} bağlantı yüklendi:`);
        console.log(`   - Güncel: ${results[0].length}`);
        console.log(`   - Dünya: ${results[1].length}`);
        console.log(`   - Ekonomi: ${results[2].length}`);
        console.log(`   - Spor: ${results[3].length}`);
    } catch (error) {
        console.error("❌ [loadCountryLinks] Kritik hata:", error);
        countryLinksCache = { links: [], generated_at: null };
    }

    return countryLinksCache;
}

function createConnectionArc(startVec, endVec, options = {}) {
    // 3D globe bağlantı çizgileri tamamen devre dışı
    // Bu fonksiyon artık kullanılmıyor
    console.log('⚠️ createConnectionArc çağrıldı ama devre dışı');
    return null;
}

async function renderCountryConnections() {
    // 3D globe bağlantı çizgileri tamamen kaldırıldı
    // Bu fonksiyon artık hiçbir şey yapmıyor
    console.log('ℹ️ 3D globe bağlantı çizgileri tamamen devre dışı');
}

// SVG haritada ülkenin merkez koordinatlarını al
function getCountrySvgCenter(countryName) {
    if (!svgMapDomEl) return null;
    
    const canonical = canonicalizeCountryName(countryName);
    if (!canonical) return null;
    
    const svgName = canonicalToSvgName(canonical);
    if (!svgName) return null;
    
    const pathEl = Array.from(svgMapDomEl.querySelectorAll('path')).find(
        p => p.getAttribute('data-name') === svgName || p.getAttribute('id') === svgName
    );
    
    if (!pathEl) return null;
    
    try {
        const bbox = pathEl.getBBox();
        return {
            x: bbox.x + bbox.width / 2,
            y: bbox.y + bbox.height / 2
        };
    } catch (e) {
        return null;
    }
}

// SVG üzerinde kavisli bağlantı çizgisi oluştur
function createSvgConnectionPath(start, end, color, linkData) {
    if (!start || !end) return null;
    
    // Kavis merkezi - ortanın biraz üstü
    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2;
    const distance = Math.sqrt(Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2));
    const curvature = distance * 0.15; // Kavis yüksekliği
    
    // Quadratic bezier curve için path
    const pathD = `M ${start.x} ${start.y} Q ${midX} ${midY - curvature} ${end.x} ${end.y}`;
    
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathD);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', color);
    path.setAttribute('stroke-width', '2.5'); // Kalın çizgi
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('class', 'connection-line');
    path.style.cursor = 'pointer';
    path.style.transition = 'stroke 0.2s ease';
    
    // Hover efekti için data attributeları
    path.dataset.originalColor = color;
    path.dataset.newsUrl = linkData.newsUrl || '';
    path.dataset.newsTitle = linkData.newsTitle || '';
    path.dataset.category = linkData.category || 'guncel';
    
    // Hover event listeners
    path.addEventListener('mouseenter', function() {
        this.setAttribute('stroke-width', '3.5'); // Hover'da daha kalın
        // Rengi parlaklaştır
        const brightColor = adjustColorBrightness(color, 50);
        this.setAttribute('stroke', brightColor);
    });
    
    path.addEventListener('mouseleave', function() {
        this.setAttribute('stroke-width', '2.5');
        this.setAttribute('stroke', this.dataset.originalColor);
    });
    
    // Click event
    path.addEventListener('click', function(e) {
        e.stopPropagation();
        const url = this.dataset.newsUrl;
        if (url) {
            window.open(url, '_blank');
        }
    });
    
    return path;
}

// Renk parlaklığını ayarla
function adjustColorBrightness(hex, percent) {
    const num = parseInt(hex.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = Math.min(255, (num >> 16) + amt);
    const G = Math.min(255, (num >> 8 & 0x00FF) + amt);
    const B = Math.min(255, (num & 0x0000FF) + amt);
    return '#' + (0x1000000 + (R << 16) + (G << 8) + B).toString(16).slice(1);
}

// Düz haritada bağlantı çizgilerini render et
// Tüm bağlantı çizgilerini temizle
function clearAllConnections() {
    console.log('🧹 Eski bağlantı çizgileri temizleniyor...');
    
    // SVG haritadan bağlantıları temizle
    if (svgMapDomEl) {
        const flatConnections = svgMapDomEl.querySelector('#flat-connections-group');
        if (flatConnections) {
            flatConnections.remove();
            console.log('✅ SVG harita bağlantıları temizlendi');
        }
    }
    
    // Haber kartları container'ını temizle
    const newsContainer = document.getElementById('connection-news-container');
    if (newsContainer) {
        newsContainer.innerHTML = '';
        console.log('✅ Haber kartları temizlendi');
    }
    
    // 3D globe bağlantıları artık yok - bu bölüm kaldırıldı
    console.log('ℹ️ 3D globe bağlantıları zaten devre dışı');
}

async function renderFlatMapConnections() {
    console.log('🗺️ Düz harita bağlantı çizgileri oluşturuluyor...');
    
    if (!svgMapDomEl) {
        console.error('❌ SVG harita bulunamadı!');
        return;
    }
    
    // Önceki bağlantı grubu varsa temizle
    let connectionsGroup = svgMapDomEl.querySelector('#flat-connections-group');
    if (connectionsGroup) {
        connectionsGroup.remove();
    }
    
    // Yeni grup oluştur
    connectionsGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    connectionsGroup.setAttribute('id', 'flat-connections-group');
    svgMapDomEl.appendChild(connectionsGroup);
    console.log('✅ Bağlantı grubu oluşturuldu');
    
    // Haber kartları için container oluştur veya temizle
    let newsContainer = document.getElementById('connection-news-container');
    if (!newsContainer) {
        newsContainer = document.createElement('div');
        newsContainer.id = 'connection-news-container';
        newsContainer.className = 'connection-news-container';
        document.body.appendChild(newsContainer);
    } else {
        newsContainer.innerHTML = '';
    }
    console.log('✅ Haber kartları container\'ı hazır');
    
    const payload = await loadCountryLinks();
    const links = Array.isArray(payload?.links) ? payload.links : [];
    
    if (!links.length) {
        console.warn('⚠️ Bağlantı verisi bulunamadı');
        return;
    }
    
    console.log(`✅ ${links.length} bağlantı yüklendi`);
    
    let processedCount = 0;
    let skippedCount = 0;
    const MAX_CONNECTIONS = 150;
    
    const limitedLinks = links.slice(0, MAX_CONNECTIONS);
    
    limitedLinks.forEach((linkData) => {
        const places = linkData.yerler || [];
        if (places.length < 2) {
            skippedCount++;
            return;
        }
        
        const source = places[0];
        const target = places[1];
        
        const sourceName = source?.ad || source?.ulke;
        const targetName = target?.ad || target?.ulke;
        
        if (!sourceName || !targetName) {
            skippedCount++;
            return;
        }
        
        // SVG koordinatlarını al
        const sourceCenter = getCountrySvgCenter(sourceName);
        const targetCenter = getCountrySvgCenter(targetName);
        
        if (!sourceCenter || !targetCenter) {
            skippedCount++;
            return;
        }
        
        // Kategori rengini belirle
        const category = linkData.category || 'guncel';
        const color = CATEGORY_COLORS[category] || CATEGORY_COLORS.guncel;
        
        // Düz çizgi path oluştur
        const pathD = `M ${sourceCenter.x} ${sourceCenter.y} L ${targetCenter.x} ${targetCenter.y}`;
        
        // Benzersiz ID oluştur
        const connectionId = `connection-${processedCount}`;
        
        // Düz haritada ince çizgi oluştur
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', pathD);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', color);
        path.setAttribute('stroke-width', '3'); // İnce çizgi
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('class', 'connection-line');
        path.setAttribute('id', connectionId);
        path.style.cursor = 'pointer';
        path.style.transition = 'all 0.3s ease';
        
        // Slug oluştur (AA.com.tr URL formatı için)
        const createSlug = (text) => {
            if (!text) return 'haber';
            return text
                .toLowerCase()
                .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
                .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')
                .substring(0, 100);
        };
        const newsSlug = createSlug(linkData.aciklama);
        
        // Data attributes - Haber bilgileri
        path.dataset.category = category;
        path.dataset.newsUrl = linkData.guid ? `https://www.aa.com.tr/tr/${category}/${newsSlug}/${linkData.guid}` : '';
        path.dataset.newsTitle = linkData.aciklama || '';
        path.dataset.connectionId = connectionId;
        
        // DEBUG: Çizgi URL'sini kontrol et
        console.log(`🔍 DEBUG - Çizgi URL (${processedCount}):`, {
            url: path.dataset.newsUrl,
            slug: newsSlug,
            guid: linkData.guid
        });
        
        // Hover efekti
        path.addEventListener('mouseenter', function() {
            this.setAttribute('stroke-width', '5'); // Hover'da biraz kalınlaşır
        });
        
        path.addEventListener('mouseleave', function() {
            this.setAttribute('stroke-width', '3');
        });
        
        // Click event - Habere git
        path.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            
            const url = this.dataset.newsUrl;
            const title = this.dataset.newsTitle;
            const cat = this.dataset.category;
            
            console.log('🎯 DEBUG - Çizgi Tıklandı:', {
                url: url,
                category: cat,
                title: title?.substring(0, 50) + '...',
                hasURL: !!url
            });
            
            if (url) {
                console.log(`✅ Çizgi URL açılıyor: ${url}`);
                window.open(url, '_blank', 'noopener,noreferrer');
            } else {
                console.error('❌ Çizgi için URL bulunamadı!');
            }
        });
        
        connectionsGroup.appendChild(path);
        
        // Haber kartı oluştur
        const newsCard = document.createElement('div');
        newsCard.className = 'connection-news-card';
        newsCard.dataset.connectionId = connectionId;
        
        // DEBUG: Haber verisini kontrol et
        console.log('🔍 DEBUG - Haber Kartı Oluşturuluyor:', {
            index: processedCount,
            guid: linkData.guid,
            category: category,
            aciklama: linkData.aciklama?.substring(0, 50) + '...',
            sourceName: sourceName,
            targetName: targetName
        });
        
        const categoryBadge = document.createElement('span');
        categoryBadge.className = 'news-card-category';
        categoryBadge.style.backgroundColor = color;
        categoryBadge.textContent = category.charAt(0).toUpperCase() + category.slice(1);
        
        const newsRoute = document.createElement('div');
        newsRoute.className = 'news-card-route';
        newsRoute.innerHTML = `<span>${sourceName}</span> ↔ <span>${targetName}</span>`;
        
        const headerRow = document.createElement('div');
        headerRow.className = 'news-card-header';
        headerRow.appendChild(categoryBadge);
        headerRow.appendChild(newsRoute);
        
        const newsTitle = document.createElement('h4');
        newsTitle.className = 'news-card-title';
        newsTitle.textContent = linkData.aciklama || 'Haber başlığı bulunamadı';
        
        newsCard.appendChild(headerRow);
        newsCard.appendChild(newsTitle);
        
        // Haber kartına tıklayınca habere git
        newsCard.addEventListener('click', function() {
            // AA.com.tr için slug oluştur (Türkçe karakterleri düzelt)
            const createSlug = (text) => {
                if (!text) return 'haber';
                return text
                    .toLowerCase()
                    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
                    .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '')
                    .substring(0, 100);
            };
            
            const slug = createSlug(linkData.aciklama);
            // AA.com.tr doğru URL formatı: kategori/slug/guid
            const url = linkData.guid ? `https://www.aa.com.tr/tr/${category}/${slug}/${linkData.guid}` : '';
            
            console.log('🎯 DEBUG - Haber Kartı Tıklandı:', {
                guid: linkData.guid,
                category: category,
                slug: slug,
                fullURL: url,
                hasGuid: !!linkData.guid,
                originalTitle: linkData.aciklama?.substring(0, 50) + '...'
            });
            
            if (url) {
                console.log(`✅ URL açılıyor: ${url}`);
                window.open(url, '_blank', 'noopener,noreferrer');
            } else {
                console.error('❌ URL oluşturulamadı! linkData:', linkData);
            }
        });
        
        newsContainer.appendChild(newsCard);
        processedCount++;
    });
    
    console.log(`✅ ${processedCount} bağlantı çizgisi oluşturuldu (sadece düz haritada) (${skippedCount} atlandı)`);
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
    // Kaydedilmiş ayardan yükle veya varsayılan değeri kullan
    controls.autoRotateSpeed = params.autoRotateSpeed || 0.4;

    controls.addEventListener("start", () => {
        isDragging = true;
        dragStartTime = Date.now();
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
        const dragDuration = Date.now() - dragStartTime;
        isDragging = false;
        
        // Eğer sürükleme 150ms'den uzun sürdüyse, bu bir döndürme işlemidir
        // Kısa sürükleme veya tıklama durumunda seçime izin ver
        if (dragDuration > 150) {
            console.log("Küre döndürme algılandı, seçim devre dışı");
            // Kısa bir gecikme ile isHoverable'ı aktif et
            setTimeout(() => {
                isHoverable = true;
            }, 100);
        } else {
            console.log("Tıklama algılandı, seçim aktif");
            isHoverable = true;
        }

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

    // 3D globe bağlantı çizgileri tamamen kaldırıldı
    // connectionsGroup artık kullanılmıyor
    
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
        
        // Ülke ismi çevirileri ve varyasyonları
        const countryNameMap = {
            "Türkiye": "Turkey",
            "Filistin": "Palestine",
            "Macaristan": "Hungary",
            "İsrail": "Israel",
            "ABD": "United States",
            "Güney Kore": "Republic of Korea",
            "Filipinler": "Philippines",
            "Somali": "Somalia",
            "Kıbrıs": "Cyprus",
            "Arnavutluk": "Albania",
            "Hindistan": "India",
            "İspanya": "Spain",
            "Fransa": "France",
            "Suriye": "Syria",
            "Almanya": "Germany"
        };
        
        // Farklı varyasyonları dene
        const variations = [
            countryName,
            countryNameMap[countryName],
            countryName === "Filistin" ? "West Bank" : null
        ].filter((v, i, a) => v && a.indexOf(v) === i);
        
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

function addMediumImportanceMarkers() {
    // 2D SVG haritası üzerinde orta önem işaretleyiciler ekle
    if (!svgMapDomEl) {
        console.warn("SVG harita elementi bulunamadı");
        return;
    }
    
    // Map container'ı bul
    let mapContainer = document.getElementById('map-container');
    if (!mapContainer) {
        mapContainer = svgMapDomEl.parentElement;
        if (mapContainer && mapContainer !== document.body) {
            mapContainer.style.position = 'relative';
        }
    }
    
    // Önceki orta önem işaretleyicilerini temizle
    const existingMarkers = document.querySelectorAll('.medium-importance-marker');
    existingMarkers.forEach(marker => marker.remove());
    
    if (mediumImportanceCountries.size === 0) {
        console.warn("Orta önem değerine sahip ülke yok");
        return;
    }
    
    console.log("2D haritada orta önem işaretleyicileri ekleniyor:", Array.from(mediumImportanceCountries));
    
    let successCount = 0;
    mediumImportanceCountries.forEach(countryName => {
        console.log(`İşleniyor: ${countryName}`);
        
        // Ülke ismi çevirileri ve varyasyonları
        const countryNameMap = {
            "Türkiye": "Turkey",
            "Filistin": "Palestine",
            "Macaristan": "Hungary",
            "İsrail": "Israel",
            "ABD": "United States",
            "Güney Kore": "Republic of Korea",
            "Filipinler": "Philippines",
            "Somali": "Somalia",
            "Kıbrıs": "Cyprus",
            "Arnavutluk": "Albania",
            "Hindistan": "India",
            "İspanya": "Spain",
            "Fransa": "France",
            "Suriye": "Syria",
            "Almanya": "Germany"
        };
        
        // Farklı varyasyonları dene
        const variations = [
            countryName,
            countryNameMap[countryName],
            countryName === "Filistin" ? "West Bank" : null
        ].filter((v, i, a) => v && a.indexOf(v) === i);
        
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
        marker.className = 'medium-importance-marker';
        marker.style.position = 'absolute';
        marker.style.left = `${percentX}%`;
        marker.style.top = `${percentY}%`;
        marker.dataset.country = countryName;
        marker.title = `${countryName} - Orta önem değerli haberler (tıklayın)`;
        
        // Tıklama eventi ekle
        marker.addEventListener('click', (e) => {
            e.stopPropagation();
            showMediumImportanceNews(countryName);
        });
        
        // Container'a ekle
        mapContainer.appendChild(marker);
        successCount++;
        console.log(`✨ Orta önem marker eklendi: ${countryName} pozisyonda (${percentX.toFixed(1)}%, ${percentY.toFixed(1)}%)`);
    });
    
    console.log(`🟠 Toplam ${successCount} adet orta önem işaretleyici eklendi (SVG container'da sabitlendi)`);
}

function addLowImportanceMarkers() {
    // 2D SVG haritası üzerinde düşük önem işaretleyiciler ekle
    if (!svgMapDomEl) {
        console.warn("SVG harita elementi bulunamadı");
        return;
    }
    
    // Map container'ı bul
    let mapContainer = document.getElementById('map-container');
    if (!mapContainer) {
        mapContainer = svgMapDomEl.parentElement;
        if (mapContainer && mapContainer !== document.body) {
            mapContainer.style.position = 'relative';
        }
    }
    
    // Önceki düşük önem işaretleyicilerini temizle
    const existingMarkers = document.querySelectorAll('.low-importance-marker');
    existingMarkers.forEach(marker => marker.remove());
    
    if (lowImportanceCountries.size === 0) {
        console.warn("Düşük önem değerine sahip ülke yok");
        return;
    }
    
    console.log("2D haritada düşük önem işaretleyicileri ekleniyor:", Array.from(lowImportanceCountries));
    
    let successCount = 0;
    lowImportanceCountries.forEach(countryName => {
        console.log(`İşleniyor: ${countryName}`);
        
        // Ülke ismi çevirileri ve varyasyonları
        const countryNameMap = {
            "Türkiye": "Turkey",
            "Filistin": "Palestine",
            "Macaristan": "Hungary",
            "İsrail": "Israel",
            "ABD": "United States",
            "Güney Kore": "Republic of Korea",
            "Filipinler": "Philippines",
            "Somali": "Somalia",
            "Kıbrıs": "Cyprus",
            "Arnavutluk": "Albania",
            "Hindistan": "India",
            "İspanya": "Spain",
            "Fransa": "France",
            "Suriye": "Syria",
            "Almanya": "Germany"
        };
        
        // Farklı varyasyonları dene
        const variations = [
            countryName,
            countryNameMap[countryName],
            countryName === "Filistin" ? "West Bank" : null
        ].filter((v, i, a) => v && a.indexOf(v) === i);
        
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
        marker.className = 'low-importance-marker';
        marker.style.position = 'absolute';
        marker.style.left = `${percentX}%`;
        marker.style.top = `${percentY}%`;
        marker.dataset.country = countryName;
        marker.title = `${countryName} - Düşük önem değerli haberler (tıklayın)`;
        
        // Tıklama eventi ekle
        marker.addEventListener('click', (e) => {
            e.stopPropagation();
            showLowImportanceNews(countryName);
        });
        
        // Container'a ekle
        mapContainer.appendChild(marker);
        successCount++;
        console.log(`✨ Düşük önem marker eklendi: ${countryName} pozisyonda (${percentX.toFixed(1)}%, ${percentY.toFixed(1)}%)`);
    });
    
    console.log(`🟢 Toplam ${successCount} adet düşük önem işaretleyici eklendi (SVG container'da sabitlendi)`);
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
                ${article.url ? `<a href="${article.url}" target="_blank" class="news-link" data-article-url="${article.url}">Haberi Oku →</a>` : ''}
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
    
    // Haber linklerine click event ekle
    setTimeout(() => {
        const newsLinks = modal.querySelectorAll('.news-link[data-article-url]');
        newsLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                const articleUrl = e.currentTarget.getAttribute('data-article-url');
                if (articleUrl) {
                    // Haberi okundu olarak işaretle
                    const isNewRead = markArticleAsRead(articleUrl);
                    
                    if (isNewRead) {
                        console.log('✅ Yeni haber okundu (high importance modal):', articleUrl);
                        
                        // XP ver
                        if (typeof grantXp === 'function' && typeof grantedXpRefs !== 'undefined') {
                            const refId = `read:${articleUrl}`;
                            if (!grantedXpRefs.has(refId)) {
                                grantXp('read', refId, 10).then(res => {
                                    if (res && !res.dedup) {
                                        grantedXpRefs.add(refId);
                                        localStorage.setItem('grantedXpRefs', JSON.stringify([...grantedXpRefs]));
                                    }
                                }).catch(err => console.error('XP grant failed:', err));
                            }
                        }
                    }
                }
            });
        });
    }, 100);
    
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

async function showMediumImportanceNews(countryName) {
    try {
        console.log(`📰 ${countryName} için orta önem değerli haberler yükleniyor...`);
        
        // API'den o ülkenin haberlerini al
        const resp = await fetch(`${API_BASE_URL}/articles?country=${encodeURIComponent(countryName)}&limit=200`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        
        if (!resp.ok) throw new Error(`Haberler alınamadı (${resp.status})`);
        
        const payload = await resp.json();
        const articles = payload?.items || [];
        
        // Sadece 4.0-6.9 arası önem değerine sahip olanları filtrele
        const mediumImportanceArticles = articles.filter(a => {
            const score = a.importance_score || 0;
            return score >= 4.0 && score <= 6.9;
        });
        
        if (mediumImportanceArticles.length === 0) {
            alert(`${countryName} için orta önem değerli haber bulunamadı.`);
            return;
        }
        
        console.log(`✅ ${mediumImportanceArticles.length} orta önem değerli haber bulundu`);
        
        // Modal ile haberleri göster
        displayMediumImportanceNewsModal(countryName, mediumImportanceArticles);
        
    } catch (error) {
        console.error('Haberler yüklenirken hata:', error);
        alert(`Haberler yüklenirken bir hata oluştu: ${error.message}`);
    }
}

function displayMediumImportanceNewsModal(countryName, articles) {
    // Modal overlay oluştur
    let modal = document.getElementById('medium-importance-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'medium-importance-modal';
        modal.className = 'medium-importance-modal';
        document.body.appendChild(modal);
    }
    
    // Modal içeriği
    const newsHtml = articles.map((article, index) => `
        <div class="medium-importance-news-item" style="animation-delay: ${index * 0.1}s">
            <div class="news-importance-badge medium">📋 ${article.importance_score?.toFixed(1) || 'N/A'}</div>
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
                ${article.url ? `<a href="${article.url}" target="_blank" class="news-link" data-article-url="${article.url}">Haberi Oku →</a>` : ''}
            </div>
        </div>
    `).join('');
    
    modal.innerHTML = `
        <div class="medium-importance-modal-content">
            <div class="modal-header">
                <h2>🟠 ${countryName} - Orta Öncelikli Haberler</h2>
                <button class="modal-close-btn" onclick="document.getElementById('medium-importance-modal').remove()">✕</button>
            </div>
            <div class="modal-body">
                <p class="modal-intro">4.0-6.9 arası önem değerine sahip ${articles.length} haber bulundu:</p>
                <div class="medium-importance-news-list">
                    ${newsHtml}
                </div>
            </div>
        </div>
    `;
    
    // Modal'ı göster
    modal.style.display = 'flex';
    
    // Haber linklerine click event ekle
    setTimeout(() => {
        const newsLinks = modal.querySelectorAll('.news-link[data-article-url]');
        newsLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                const articleUrl = e.currentTarget.getAttribute('data-article-url');
                if (articleUrl) {
                    const isNewRead = markArticleAsRead(articleUrl);
                    if (isNewRead) {
                        console.log('✅ Yeni haber okundu (medium importance modal):', articleUrl);
                        if (typeof grantXp === 'function' && typeof grantedXpRefs !== 'undefined') {
                            const refId = `read:${articleUrl}`;
                            if (!grantedXpRefs.has(refId)) {
                                grantXp('read', refId, 10).then(res => {
                                    if (res && !res.dedup) {
                                        grantedXpRefs.add(refId);
                                        localStorage.setItem('grantedXpRefs', JSON.stringify([...grantedXpRefs]));
                                    }
                                }).catch(err => console.error('XP grant failed:', err));
                            }
                        }
                    }
                }
            });
        });
    }, 100);
    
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

async function showLowImportanceNews(countryName) {
    try {
        console.log(`📰 ${countryName} için düşük önem değerli haberler yükleniyor...`);
        
        // API'den o ülkenin haberlerini al
        const resp = await fetch(`${API_BASE_URL}/articles?country=${encodeURIComponent(countryName)}&limit=200`, {
            cache: "no-store",
            headers: { "Accept": "application/json" }
        });
        
        if (!resp.ok) throw new Error(`Haberler alınamadı (${resp.status})`);
        
        const payload = await resp.json();
        const articles = payload?.items || [];
        
        // Sadece 0-3.9 arası önem değerine sahip olanları filtrele
        const lowImportanceArticles = articles.filter(a => {
            const score = a.importance_score || 0;
            return score >= 0 && score < 4.0;
        });
        
        if (lowImportanceArticles.length === 0) {
            alert(`${countryName} için düşük önem değerli haber bulunamadı.`);
            return;
        }
        
        console.log(`✅ ${lowImportanceArticles.length} düşük önem değerli haber bulundu`);
        
        // Modal ile haberleri göster
        displayLowImportanceNewsModal(countryName, lowImportanceArticles);
        
    } catch (error) {
        console.error('Haberler yüklenirken hata:', error);
        alert(`Haberler yüklenirken bir hata oluştu: ${error.message}`);
    }
}

function displayLowImportanceNewsModal(countryName, articles) {
    // Modal overlay oluştur
    let modal = document.getElementById('low-importance-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'low-importance-modal';
        modal.className = 'low-importance-modal';
        document.body.appendChild(modal);
    }
    
    // Modal içeriği
    const newsHtml = articles.map((article, index) => `
        <div class="low-importance-news-item" style="animation-delay: ${index * 0.1}s">
            <div class="news-importance-badge low">📄 ${article.importance_score?.toFixed(1) || 'N/A'}</div>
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
                ${article.url ? `<a href="${article.url}" target="_blank" class="news-link" data-article-url="${article.url}">Haberi Oku →</a>` : ''}
            </div>
        </div>
    `).join('');
    
    modal.innerHTML = `
        <div class="low-importance-modal-content">
            <div class="modal-header">
                <h2>🟢 ${countryName} - Düşük Öncelikli Haberler</h2>
                <button class="modal-close-btn" onclick="document.getElementById('low-importance-modal').remove()">✕</button>
            </div>
            <div class="modal-body">
                <p class="modal-intro">0-3.9 arası önem değerine sahip ${articles.length} haber bulundu:</p>
                <div class="low-importance-news-list">
                    ${newsHtml}
                </div>
            </div>
        </div>
    `;
    
    // Modal'ı göster
    modal.style.display = 'flex';
    
    // Haber linklerine click event ekle
    setTimeout(() => {
        const newsLinks = modal.querySelectorAll('.news-link[data-article-url]');
        newsLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                const articleUrl = e.currentTarget.getAttribute('data-article-url');
                if (articleUrl) {
                    const isNewRead = markArticleAsRead(articleUrl);
                    if (isNewRead) {
                        console.log('✅ Yeni haber okundu (low importance modal):', articleUrl);
                        if (typeof grantXp === 'function' && typeof grantedXpRefs !== 'undefined') {
                            const refId = `read:${articleUrl}`;
                            if (!grantedXpRefs.has(refId)) {
                                grantXp('read', refId, 10).then(res => {
                                    if (res && !res.dedup) {
                                        grantedXpRefs.add(refId);
                                        localStorage.setItem('grantedXpRefs', JSON.stringify([...grantedXpRefs]));
                                    }
                                }).catch(err => console.error('XP grant failed:', err));
                            }
                        }
                    }
                }
            });
        });
    }, 100);
    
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
                    // Haberleri önem skoruna göre sırala (yüksekten düşüğe: yeşilden kırmızıya)
                    const sortedItems = [...catItems].sort((a, b) => {
                        const scoreA = a.importance_score || 0;
                        const scoreB = b.importance_score || 0;
                        return scoreB - scoreA; // Yüksek skorlar önce (yeşil), düşük skorlar sonra (kırmızı)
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
                                                
                                                // 🎯 KİŞİSELLEŞTİRME: Haber okunduğunda öğren
                                                if (isNewRead) {
                                                    learnFromArticle({
                                                        guid: item.guid || item.url,
                                                        category: categoryName,
                                                        title: item.title,
                                                        description: item.description || '',
                                                        url: item.url
                                                    });
                                                }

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
    // offsetY'yi ekle - updateMap fonksiyonuyla aynı formül
    const v = (centerY / svgViewBox[1] - offsetY);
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
    
    // Öncelikle ülke indeksinden merkez noktasını al (daha doğru)
    if (!focusVector && typeof selectedCountryIdx === "number") {
        focusVector = computeFocusVectorFromIdx(selectedCountryIdx);
    }

    // Eğer tıklama noktası varsa onu kullan
    if (!focusVector && point instanceof THREE.Vector3) {
        globeGroup.updateMatrixWorld();
        const localPoint = globeGroup.worldToLocal(point.clone());
        focusVector = localPoint.normalize();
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

    // Daha az zoom yap - 1.35x daha dengeli
    const targetZoom = storedCameraState.zoom * 1.35;
    if (cameraZoomTween) cameraZoomTween.kill();
    cameraZoomTween = gsap.to(camera, {
        duration: 1.0,
        zoom: Math.min(targetZoom, 1.8),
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
        
        // 3D bağlantı çizgileri kaldırıldı - düz haritada gösteriliyor
    }
    
    // 2D işaretleyiciler CSS animasyonu ile yanıp sönüyor, burada işlem yapmaya gerek yok

    renderer.render(scene, camera);
}

function updateSize() {
    // Globe tam ekran yüksekliğinde - üstten alta kadar
    // Header (48px) ve biraz padding (20px) çıkarılıyor
    const side = Math.min(window.innerWidth - 40, window.innerHeight - 68);
    containerEl.style.width = side + "px";
    containerEl.style.height = side + "px";
    renderer.setSize(side, side);
}


function createControls() {
    const gui = new GUI();
	
	 gui.close();
	
    // Ayarları kaydetme fonksiyonu
    const saveSettings = () => {
        const settingsToSave = {
            strokeColor: params.strokeColor,
            defaultColor: params.defaultColor,
            hoverColor: params.hoverColor,
            fogColor: params.fogColor,
            fogDistance: params.fogDistance,
            autoRotateSpeed: controls.autoRotateSpeed
        };
        localStorage.setItem(GLOBE_SETTINGS_KEY, JSON.stringify(settingsToSave));
        console.log('⚙️ Globe settings saved:', settingsToSave);
    };
	
    // rotation speed control
    try {
        gui.add(controls, "autoRotateSpeed", 0, 3)
            .name("rotate speed")
            .onChange(saveSettings);
    } catch (e) {
        // ignore if controls not ready
    }

    gui.addColor(params, "strokeColor")
        .onChange(() => {
            prepareHiResTextures();
            saveSettings();
        })
        .name("stroke")
    gui.addColor(params, "defaultColor")
        .onChange(() => {
            prepareHiResTextures();
            saveSettings();
        })
        .name("color")
    gui.addColor(params, "hoverColor")
        .onChange(() => {
            prepareLowResTextures();
            saveSettings();
        })
        .name("highlight")
    gui.addColor(params, "fogColor")
        .onChange(() => {
            scene.fog = new THREE.Fog(params.fogColor, 0, params.fogDistance);
            saveSettings();
        })
        .name("fog");
    gui.add(params, "fogDistance", 1, 4)
        .onChange(() => {
            scene.fog = new THREE.Fog(params.fogColor, 0, params.fogDistance);
            saveSettings();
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
                const all = ['bakir', 'gumus', 'altin'];
                const req = { bakir: 3, gumus: 5, altin: 10 };
                const prettyNames = { bakir: 'Bakır', gumus: 'Gümüş', altin: 'Altın' };
                const badgeEmojis = { bakir: '🥉', gumus: '🥈', altin: '🥇' };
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
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) {
        alert('Quiz\'e katılmak için giriş yapmalısınız!');
        return;
    }
    
    // En az 5 haber okunmuş mu kontrol et
    if (readArticles.size < 5) {
        alert(`Quiz için en az 5 haber okumalısınız. Şu an ${readArticles.size}/5 haber okudunuz.`);
        return;
    }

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
        // Okunan haber sayısını kontrol et (minimum 5 olmalı)
        const readCount = readArticles.size;
        if (readCount < 5) {
            alert(`Quiz'e başlamak için en az 5 haber okumalısınız. Şu an ${readCount} haber okudunuz.`);
            closeQuiz();
            return;
        }
        
        // Quiz sorularını local dosyadan al
        console.log('🔍 DEBUG: window.quizSorulari kontrolü:');
        console.log('   typeof window.quizSorulari:', typeof window.quizSorulari);
        console.log('   window.quizSorulari:', window.quizSorulari);
        console.log('   Array.isArray:', Array.isArray(window.quizSorulari));
        
        if (!window.quizSorulari || !Array.isArray(window.quizSorulari)) {
            console.error('❌ Quiz soruları yüklenemedi!');
            console.error('   Tüm window özellikleri:', Object.keys(window).filter(k => k.includes('quiz') || k.includes('soru')));
            throw new Error('Quiz soruları yüklenmemiş! quiz_sorulari.js dosyasını kontrol edin.');
        }
        
        console.log(`📚 Quiz soruları yüklendi: ${window.quizSorulari.length} toplam soru`);
        
        // Okunan haber sayısı kadar soru al (maksimum 10)
        const questionCount = Math.min(readCount, 10);
        
        // Tüm kategorilerden geçerli sorular al
        const allQuestions = window.quizSorulari.filter(q => {
            // Hatalı soruları ve eksik field'ları filtrele
            if (q.hata) return false;
            if (!q.bosluk_doldurma_4sik) return false;
            if (!q.bosluk_doldurma_4sik.secenekler) return false;
            if (!q.bosluk_doldurma_4sik.soru) return false;
            if (!q.bosluk_doldurma_4sik.dogru_cevap) return false;
            
            const opts = q.bosluk_doldurma_4sik.secenekler;
            if (!opts.A || !opts.B || !opts.C || !opts.D) return false;
            
            return true;
        });
        
        console.log(`✅ ${allQuestions.length} geçerli soru bulundu`);
        
        if (allQuestions.length === 0) {
            throw new Error('Kullanılabilir quiz sorusu bulunamadı!');
        }
        
        // Random sorular seç
        const shuffled = [...allQuestions].sort(() => Math.random() - 0.5);
        const selectedQuestions = shuffled.slice(0, questionCount);
        
        console.log(`✅ ${selectedQuestions.length} soru seçildi (${questionCount} istendi)`);
        
        // Soruları API formatına dönüştür
        const questions = selectedQuestions.map(q => ({
            id: q.id,
            category: q.kategori,
            baslik: q.baslik,
            metin: q.metin,
            question: q.bosluk_doldurma_4sik.soru,
            options: [
                q.bosluk_doldurma_4sik.secenekler.A,
                q.bosluk_doldurma_4sik.secenekler.B,
                q.bosluk_doldurma_4sik.secenekler.C,
                q.bosluk_doldurma_4sik.secenekler.D
            ],
            correct_answer: q.bosluk_doldurma_4sik.secenekler[q.bosluk_doldurma_4sik.dogru_cevap]
        }));
        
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
        alert('Quiz yüklenirken bir hata oluştu: ' + error.message);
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
    console.log('Gösterilecek soru:', question.question);
    
    // Update progress
    quizProgressText.textContent = `Soru ${index + 1} / ${currentQuizData.questions.length}`;
    const progress = ((index + 1) / currentQuizData.questions.length) * 100;
    quizProgressFill.style.width = `${progress}%`;
    
    // Show question text
    quizQuestionText.textContent = question.question;
    
    // Clear and create options
    quizOptions.innerHTML = '';
    console.log('Seçenekler oluşturuluyor:', question.options.length, 'adet');
    
    question.options.forEach((option, optionIndex) => {
        const button = document.createElement('button');
        button.className = 'quiz-option';
        button.textContent = option; // option direkt string
        button.dataset.questionId = question.id; // question_id yerine id
        button.dataset.optionIndex = optionIndex;
        
        button.addEventListener('click', () => {
            console.log('Quiz option tıklandı:', option);
            selectOption(button, optionIndex);
        });
        
        quizOptions.appendChild(button);
    });
    
    // Haber detayı butonu ekle (başta gizli, cevap sonrası gösterilecek)
    if (question.baslik && question.metin) {
        const newsDetailBtn = document.createElement('button');
        newsDetailBtn.className = 'quiz-news-detail-btn';
        newsDetailBtn.innerHTML = '📰 Haberin Detayını Gör';
        newsDetailBtn.dataset.baslik = question.baslik;
        newsDetailBtn.dataset.metin = question.metin;
        
        newsDetailBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            console.log('📰 Haber detay butonuna tıklandı!');
            console.log('Baslik:', question.baslik);
            console.log('Metin:', question.metin.substring(0, 50) + '...');
            showNewsPopup(question.baslik, question.metin);
        });
        
        quizOptions.appendChild(newsDetailBtn);
        console.log('✅ Haber detay butonu eklendi (başta gizli)');
    } else {
        console.warn('⚠️ Haber bilgisi eksik - baslik veya metin yok');
    }
    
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
    
    // Check answer locally (no API call)
    try {
        const question = currentQuizData.questions[currentQuestionIndex];
        const selectedOptionText = question.options[optionIndex];
        const correctAnswer = question.correct_answer;
        
        // Local kontrolü yap
        const isCorrect = selectedOptionText === correctAnswer;
        const xpEarned = isCorrect ? 10 : 0; // Doğru cevap = 10 XP
        
        // Update answer data with result
        const answerIndex = userAnswers.findIndex(a => a.question_id === questionId);
        if (answerIndex >= 0) {
            userAnswers[answerIndex].is_correct = isCorrect;
            userAnswers[answerIndex].xp_earned = xpEarned;
            userAnswers[answerIndex].selected_answer = selectedOptionText; // Kullanıcının seçtiği cevap metni
            userAnswers[answerIndex].correct_answer = correctAnswer; // Doğru cevap metni
        }
        
        console.log(`📝 Cevap kontrol edildi: ${isCorrect ? '✅ Doğru' : '❌ Yanlış'} (${xpEarned} XP)`);
        
        // Show correct/wrong feedback
        if (isCorrect) {
            selectedButton.classList.add('correct');
            selectedButton.classList.remove('wrong');
        } else {
            selectedButton.classList.add('wrong');
            // Also show the correct answer
            const allOptions = quizOptions.querySelectorAll('.quiz-option');
            allOptions.forEach(btn => {
                if (btn.textContent === correctAnswer) {
                    btn.classList.add('correct');
                }
            });
        }
        
        // XP'yi backend'e kaydet (opsiyonel, auth varsa)
        if (authState?.token && isCorrect) {
            try {
                await grantXp('quiz_correct', `quiz:${questionId}`, xpEarned);
            } catch (err) {
                console.warn('XP kaydedilemedi:', err);
            }
        }
        
        // Enable next button and show news detail button after a short delay
        console.log('Cevap işlendi, Next butonu aktif ediliyor ve haber detay butonu gösteriliyor...');
        setTimeout(() => {
            quizNextBtn.disabled = false;
            console.log('Next butonu aktif edildi');
            
            // Haber detay butonunu göster
            const newsDetailBtn = quizOptions.querySelector('.quiz-news-detail-btn');
            if (newsDetailBtn) {
                newsDetailBtn.style.display = 'block';
                console.log('📰 Haber detay butonu gösterildi - display:', newsDetailBtn.style.display);
                console.log('Buton text:', newsDetailBtn.innerHTML);
                console.log('Buton dataset:', newsDetailBtn.dataset.baslik);
            } else {
                console.error('❌ Haber detay butonu bulunamadı!');
            }
        }, 800);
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
        
        // DEBUG: Soru sayılarını kontrol et
        console.log('🔍 DEBUG - Quiz Tamamlandı:', {
            userAnswersLength: userAnswers.length,
            currentQuizQuestionsLength: currentQuizData.questions.length,
            correctCount: correctCount,
            totalXP: totalXP
        });
        
        // Gerçekte cevaplanmış soru sayısını kullan
        const actualTotalQuestions = Math.max(userAnswers.length, currentQuizData.questions.length);
        
        // Sonuçları göster
        const result = {
            correct_count: correctCount,
            total_questions: actualTotalQuestions,
            xp_earned: totalXP,
            results: results
        };
        
        console.log('📊 Sonuç objesi:', result);
        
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
    console.log('========================================');
    console.log('🎯 showQuizResults çağrıldı');
    console.log('Result objesi:', result);
    console.log('Current Quiz Data:', currentQuizData);
    console.log('User Answers:', userAnswers);
    console.log('========================================');
    
    quizLoading.classList.add('hidden');
    quizContent.classList.add('hidden');
    quizCompleted.classList.add('hidden');
    quizResults.classList.remove('hidden');

    // Update score - doğru soru sayısı ve toplam soru sayısı
    const finalScoreEl = document.querySelector('#finalScore');
    const scoreTotalElements = document.querySelectorAll('.quiz-score-total'); // TÜM elementleri al
    const xpEarnedEl = document.querySelector('#xpEarned');
    const quizTrophyEl = document.querySelector('#quizResults .quiz-trophy');
    const quizResultTitleEl = document.querySelector('#quizResults h2');
    
    console.log('🔍 DOM Elementleri:', {
        finalScoreEl: !!finalScoreEl,
        scoreTotalElementsCount: scoreTotalElements.length,
        xpEarnedEl: !!xpEarnedEl
    });
    
    // Güvenli güncelleme - kesinlikle bir değer olsun
    const correctCount = result.correct_count || 0;
    const totalQuestions = result.total_questions || userAnswers.length || currentQuizData?.questions?.length || 0;
    const xpEarned = result.xp_earned || 0;
    
    // Yüzdelik hesaplama
    const percentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    
    // Yüzdelik dilime göre mesaj ve emoji belirleme
    let resultMessage = '';
    let resultEmoji = '';
    
    if (percentage === 0) {
        resultMessage = 'Başlangıç Seviyesi';
        resultEmoji = '📚';
    } else if (percentage <= 10) {
        resultMessage = 'Daha Çok Çalışmalısın';
        resultEmoji = '💪';
    } else if (percentage <= 20) {
        resultMessage = 'Başlangıç İyi';
        resultEmoji = '🌱';
    } else if (percentage <= 30) {
        resultMessage = 'Gelişme Var';
        resultEmoji = '📈';
    } else if (percentage <= 40) {
        resultMessage = 'İyi Gidiyorsun';
        resultEmoji = '👍';
    } else if (percentage <= 50) {
        resultMessage = 'Orta Seviye';
        resultEmoji = '⭐';
    } else if (percentage <= 60) {
        resultMessage = 'İyi Performans';
        resultEmoji = '🎯';
    } else if (percentage <= 70) {
        resultMessage = 'Çok İyi';
        resultEmoji = '✨';
    } else if (percentage <= 80) {
        resultMessage = 'Harika Gidiyorsun';
        resultEmoji = '🌟';
    } else if (percentage <= 90) {
        resultMessage = 'Mükemmel';
        resultEmoji = '🏆';
    } else if (percentage < 100) {
        resultMessage = 'Neredeyse Kusursuz';
        resultEmoji = '💎';
    } else {
        resultMessage = 'Kusursuz!';
        resultEmoji = '👑';
    }
    
    console.log('🔢 Kullanılacak Değerler:', {
        correctCount: correctCount,
        totalQuestions: totalQuestions,
        percentage: percentage,
        xpEarned: xpEarned,
        resultMessage: resultMessage,
        resultEmoji: resultEmoji
    });
    
    // DOM'un tamamen render edilmesini bekle
    requestAnimationFrame(() => {
        // Emoji ve mesajı güncelle
        if (quizTrophyEl) {
            quizTrophyEl.textContent = resultEmoji;
            console.log('✅ Trophy emoji güncellendi:', resultEmoji);
        }
        if (quizResultTitleEl) {
            quizResultTitleEl.textContent = resultMessage;
            console.log('✅ Başlık güncellendi:', resultMessage);
        }
        
        if (finalScoreEl) {
            finalScoreEl.textContent = `%${percentage}`;
            console.log('✅ finalScore güncellendi:', `%${percentage}`, 'Görünen değer:', finalScoreEl.textContent);
        }
        
        // TÜM quiz-score-total elementlerini güncelle - Alt bilgi olarak doğru/toplam göster
        if (scoreTotalElements && scoreTotalElements.length > 0) {
            scoreTotalElements.forEach((el, index) => {
                el.textContent = `(${correctCount}/${totalQuestions})`;
                console.log(`✅ scoreTotalEl[${index}] güncellendi:`, `(${correctCount}/${totalQuestions})`, 'Görünen değer:', el.textContent);
                // Ek güvenlik - inline style ile zorla göster
                el.style.display = 'inline';
                el.style.visibility = 'visible';
                el.style.opacity = '1';
            });
        }
        
        if (xpEarnedEl) {
            xpEarnedEl.textContent = `${xpEarned} XP`;
            console.log('✅ xpEarned güncellendi:', `${xpEarned} XP`, 'Görünen değer:', xpEarnedEl.textContent);
        }
        
        console.log(`✅ FINAL: ${correctCount}/${totalQuestions} doğru (%${percentage}), ${xpEarned} XP - ${resultMessage}`);
        console.log('========================================');
    });

    // Show results list - Her sorunun detaylarını göster
    const resultsList = document.querySelector('#quizResultsList');
    
    console.log('📋 Results List Debug:', {
        resultsListElement: !!resultsList,
        resultResults: result.results,
        resultResultsLength: result.results?.length,
        userAnswersLength: userAnswers.length,
        currentQuizDataQuestionsLength: currentQuizData?.questions?.length
    });
    
    if (!resultsList) {
        console.error('❌ quizResultsList elementi bulunamadı!');
        return;
    }
    
    resultsList.innerHTML = '';

    if (result.results && Array.isArray(result.results)) {
        console.log(`🔄 ${result.results.length} sonuç işlenecek...`);
        
        result.results.forEach((res, index) => {
            console.log(`  📌 Soru ${index + 1} işleniyor:`, res);
            
            // userAnswers'dan detaylı bilgi al
            const userAnswer = userAnswers[index];
            if (!userAnswer) {
                console.warn(`  ⚠️ userAnswer[${index}] bulunamadı`);
                return;
            }
            
            console.log(`  ✓ userAnswer bulundu:`, userAnswer);
            
            // question_id string veya number olabilir, ikisini de dene
            const questionId = userAnswer.question_id;
            const question = currentQuizData.questions.find(q => {
                return String(q.id) === String(questionId);
            });
            
            if (!question) {
                console.warn(`  ⚠️ Question bulunamadı (ID: ${questionId})`);
                console.warn(`  Available question IDs:`, currentQuizData.questions.map(q => q.id));
                return;
            }
            
            console.log(`  ✓ Question bulundu:`, question);

            const div = document.createElement('div');
            div.className = `quiz-result-item ${res.is_correct ? 'correct' : 'wrong'}`;
            
            const icon = res.is_correct ? '✅' : '❌';
            const status = res.is_correct ? 'Doğru' : 'Yanlış';
            const xpText = res.is_correct ? '<span style="color: #fbbf24;">+10 XP</span>' : '<span style="color: #9ca3af;">0 XP</span>';
            
            // Kullanıcının seçtiği ve doğru cevabı bul
            let selectedAnswer = userAnswer.selected_answer;
            let correctAnswer = userAnswer.correct_answer || question.correct_answer;
            
            // Eğer selected_answer yoksa, selected_option_index'den al
            if (!selectedAnswer && userAnswer.selected_option_index !== undefined) {
                selectedAnswer = question.options[userAnswer.selected_option_index];
            }
            
            selectedAnswer = selectedAnswer || 'Yanıtlanmadı';
            
            console.log(`  🔍 Cevap bilgileri:`, {
                selectedAnswer,
                correctAnswer,
                isCorrect: res.is_correct
            });
            
            div.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <div style="font-weight: 600;">
                        ${icon} Soru ${index + 1}: ${status}
                    </div>
                    <div style="font-size: 14px;">
                        ${xpText}
                    </div>
                </div>
                <div style="font-size: 13px; color: #cbd5e0; margin-bottom: 8px; line-height: 1.4;">
                    ${question.question}
                </div>
                <div style="font-size: 12px; margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.1);">
                    <div style="color: ${res.is_correct ? '#10b981' : '#ef4444'}; margin-bottom: 3px;">
                        <strong>Sizin Cevabınız:</strong> ${selectedAnswer}
                    </div>
                    ${!res.is_correct ? `<div style="color: #10b981;"><strong>Doğru Cevap:</strong> ${correctAnswer}</div>` : ''}
                </div>
            `;
            
            resultsList.appendChild(div);
            console.log(`  ✅ Soru ${index + 1} eklendi`);
        });
        
        console.log(`✅ Toplam ${resultsList.children.length} soru kartı oluşturuldu`);
    } else {
        console.warn('⚠️ result.results yok veya array değil');
    }
    
    // Quiz sonucunu kaydet
    saveQuizResult(result);
    
    // Okunan haberleri sıfırla
    resetReadArticles();
    
    console.log('Sonuçlar ekranı gösterildi, okunan haberler sıfırlandı');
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
}

function closeQuiz() {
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

// ============================================================================
// KİŞİSELLEŞTİRME SİSTEMİ - User Profile & Personalization Engine
// ============================================================================

// Kullanıcı profili - localStorage'da saklanır
let userPersonalizationProfile = JSON.parse(localStorage.getItem('userPersonalizationProfile') || JSON.stringify({
    version: '1.0',
    categoryPreferences: {
        'guncel': { readCount: 0, totalReadTime: 0, quizCorrect: 0, quizTotal: 0 },
        'ekonomi': { readCount: 0, totalReadTime: 0, quizCorrect: 0, quizTotal: 0 },
        'spor': { readCount: 0, totalReadTime: 0, quizCorrect: 0, quizTotal: 0 },
        'dunya': { readCount: 0, totalReadTime: 0, quizCorrect: 0, quizTotal: 0 }
    },
    keywordInterests: {}, // { "keyword": count }
    readArticleDetails: [], // Son okunan haberlerin detayları (max 100)
    totalArticlesRead: 0,
    lastUpdated: new Date().toISOString(),
    learningComplete: false // 5+ haber okunduğunda true olur
}));

// Profili kaydet
function savePersonalizationProfile() {
    userPersonalizationProfile.lastUpdated = new Date().toISOString();
    localStorage.setItem('userPersonalizationProfile', JSON.stringify(userPersonalizationProfile));
    console.log('📊 Personalization profile saved:', userPersonalizationProfile);
}

// Anahtar kelimeleri çıkar (Türkçe stopwords filtreli)
function extractKeywords(text) {
    if (!text) return [];
    
    const stopwords = ['bir', 'bu', 'şu', 've', 'veya', 'ile', 'için', 'de', 'da', 'den', 
                       'dan', 'ki', 'mi', 'mu', 'mı', 'mü', 'ise', 'gibi', 'kadar', 
                       'daha', 'en', 'çok', 'az', 'var', 'yok', 'olan', 'olarak'];
    
    // Türkçe karakterleri koru, noktalama işaretlerini kaldır
    const words = text.toLowerCase()
        .replace(/[.,!?;:()"""'']/g, ' ')
        .split(/\s+/)
        .filter(word => word.length > 3 && !stopwords.includes(word));
    
    // Frekans sayımı
    const wordCount = {};
    words.forEach(word => {
        wordCount[word] = (wordCount[word] || 0) + 1;
    });
    
    // En çok geçen 5 kelimeyi döndür
    return Object.entries(wordCount)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([word]) => word);
}

// Haberi öğren ve profile kaydet
function learnFromArticle(articleData) {
    const profile = userPersonalizationProfile;
    
    // Kategori tercihini güncelle
    const category = articleData.category || 'guncel';
    if (!profile.categoryPreferences[category]) {
        profile.categoryPreferences[category] = { readCount: 0, totalReadTime: 0, quizCorrect: 0, quizTotal: 0 };
    }
    profile.categoryPreferences[category].readCount++;
    
    // Anahtar kelimeleri çıkar ve kaydet
    const keywords = extractKeywords(articleData.title + ' ' + (articleData.description || ''));
    keywords.forEach(keyword => {
        profile.keywordInterests[keyword] = (profile.keywordInterests[keyword] || 0) + 1;
    });
    
    // Haber detayını kaydet (son 100 ile sınırlı)
    profile.readArticleDetails.unshift({
        guid: articleData.guid,
        category: category,
        title: articleData.title,
        keywords: keywords,
        timestamp: new Date().toISOString()
    });
    if (profile.readArticleDetails.length > 100) {
        profile.readArticleDetails = profile.readArticleDetails.slice(0, 100);
    }
    
    // Toplam okuma sayısını artır
    profile.totalArticlesRead++;
    
    // Learning complete kontrolü (5+ haber)
    if (profile.totalArticlesRead >= 5 && !profile.learningComplete) {
        profile.learningComplete = true;
        console.log('🎓 Learning mode complete! Personalization activated.');
        showLearningCompleteAnimation();
    }
    
    savePersonalizationProfile();
    
    // UI'ı güncelle
    updatePersonalizationUI();
    
    console.log(`📚 Learned from article: ${category} - "${articleData.title.substring(0, 50)}..."`);
    console.log(`   Keywords: ${keywords.join(', ')}`);
}

// Learning complete animasyonu
function showLearningCompleteAnimation() {
    // Sonraki fazda implement edilecek
    console.log('✨ Learning complete animation triggered');
}

// ============================================================================
// SKORLAMA ALGORİTMASI - Personalized News Scoring
// ============================================================================

/**
 * Habere kişiselleştirilmiş skor ver
 * @param {Object} article - Haber objesi (verilerin_tamami.js formatında)
 * @returns {number} - 0-100 arası skor
 */
function calculatePersonalizationScore(article) {
    const profile = userPersonalizationProfile;
    
    // Eğer henüz learning complete olmadıysa, varsayılan skor döndür
    if (!profile.learningComplete) {
        return 50; // Nötr skor
    }
    
    let score = 0;
    let maxScore = 100;
    
    // 1. KATEGORİ TERCİHİ (40 puan)
    const category = article.category || 'guncel';
    const categoryPref = profile.categoryPreferences[category];
    if (categoryPref && categoryPref.readCount > 0) {
        // Toplam okuma içindeki kategori oranı
        const totalCategoryReads = Object.values(profile.categoryPreferences)
            .reduce((sum, cat) => sum + cat.readCount, 0);
        const categoryRatio = categoryPref.readCount / totalCategoryReads;
        score += categoryRatio * 40;
    }
    
    // 2. ANAHTAR KELİME EŞLEŞME (30 puan)
    const articleText = (article.title || '') + ' ' + (article.description || '');
    const articleKeywords = extractKeywords(articleText);
    
    let keywordMatchScore = 0;
    let totalKeywordWeight = 0;
    
    articleKeywords.forEach(keyword => {
        if (profile.keywordInterests[keyword]) {
            const weight = profile.keywordInterests[keyword];
            keywordMatchScore += weight;
            totalKeywordWeight += weight;
        }
    });
    
    if (totalKeywordWeight > 0) {
        // Normalize: max keyword weight'e göre ölçeklendir
        const maxKeywordWeight = Math.max(...Object.values(profile.keywordInterests));
        score += (keywordMatchScore / (maxKeywordWeight * articleKeywords.length)) * 30;
    }
    
    // 3. GÜNCELLİK (20 puan) - Yeni haberler bonus
    if (article.pubDate) {
        try {
            const pubDate = new Date(article.pubDate);
            const now = new Date();
            const hoursSincePub = (now - pubDate) / (1000 * 60 * 60);
            
            // 24 saat içinde yayınlanmış: tam puan
            // 24-72 saat: kademeli azalma
            // 72+ saat: minimum puan
            if (hoursSincePub <= 24) {
                score += 20;
            } else if (hoursSincePub <= 72) {
                score += 20 * (1 - (hoursSincePub - 24) / 48);
            } else {
                score += 5; // Minimum güncellik puanı
            }
        } catch (e) {
            score += 10; // Hata durumunda orta puan
        }
    } else {
        score += 10;
    }
    
    // 4. ÖNEM SKORU (10 puan) - Mevcut importance_score kullan
    const importanceScore = article.score || article.importance_score || 0;
    score += (importanceScore / 10) * 10; // 0-10 arası normalize
    
    // Skoru 0-100 arasında tut
    score = Math.max(0, Math.min(100, score));
    
    return Math.round(score);
}

/**
 * Tüm haberleri kişiselleştirilmiş skorlarıyla birlikte getir
 * @param {number} limit - Maksimum haber sayısı (default: 20)
 * @returns {Array} - Skorlanmış ve sıralanmış haberler
 */
function getPersonalizedNews(limit = 20) {
    if (!window.haberVerisi || !Array.isArray(haberVerisi)) {
        console.error('❌ haberVerisi bulunamadı!');
        console.error('   window.haberVerisi:', typeof window.haberVerisi);
        console.error('   Lütfen verilerin_tamami.js dosyasının yüklendiğinden emin olun');
        return [];
    }
    
    console.log(`📊 haberVerisi yüklendi: ${haberVerisi.length} haber var`);
    
    const profile = userPersonalizationProfile;
    
    // Eğer learning complete olmadıysa, boş array döndür
    if (!profile.learningComplete) {
        console.log('⏳ Personalization not ready yet. Need to read 5+ articles.');
        return [];
    }
    
    // Zaten okunan haberleri filtrele
    const readArticleGuids = new Set(profile.readArticleDetails.map(a => a.guid));
    console.log(`   Already read: ${readArticleGuids.size} articles`);
    
    // Tüm haberleri skorla
    const scoredNews = haberVerisi
        .filter(article => !readArticleGuids.has(article.guid)) // Okunmamış haberler
        .map(article => ({
            ...article,
            personalizationScore: calculatePersonalizationScore(article),
            // Recommendation reason'ları hesapla
            recommendationReasons: getRecommendationReasons(article)
        }))
        .sort((a, b) => b.personalizationScore - a.personalizationScore) // Yüksek skordan düşüğe
        .slice(0, limit);
    
    console.log(`🎯 Generated ${scoredNews.length} personalized recommendations`);
    if (scoredNews.length > 0) {
        console.log(`   Top recommendation: "${scoredNews[0].title.substring(0, 50)}..." (Score: ${scoredNews[0].personalizationScore})`);
    }
    
    return scoredNews;
}

/**
 * Haberin neden önerildiğini açıkla
 * @param {Object} article - Haber objesi
 * @returns {Array<string>} - Önerilme sebepleri
 */
function getRecommendationReasons(article) {
    const reasons = [];
    const profile = userPersonalizationProfile;
    
    if (!profile.learningComplete) return reasons;
    
    // Kategori tercihi
    const category = article.category || 'guncel';
    const categoryPref = profile.categoryPreferences[category];
    if (categoryPref && categoryPref.readCount > 0) {
        const totalReads = Object.values(profile.categoryPreferences)
            .reduce((sum, cat) => sum + cat.readCount, 0);
        const categoryRatio = categoryPref.readCount / totalReads;
        
        if (categoryRatio > 0.3) { // 30%+ okuma bu kategoride
            const categoryNames = { 'guncel': 'Güncel', 'ekonomi': 'Ekonomi', 'spor': 'Spor', 'dunya': 'Dünya' };
            const percentage = Math.round(categoryRatio * 100);
            reasons.push(`${categoryNames[category]} haberlerine %${percentage} ilgi gösteriyorsunuz`);
        }
    }
    
    // Anahtar kelime eşleşmesi
    const articleText = (article.title || '') + ' ' + (article.description || '');
    const articleKeywords = extractKeywords(articleText);
    const matchedKeywords = articleKeywords.filter(kw => profile.keywordInterests[kw]);
    
    if (matchedKeywords.length > 0) {
        const topKeyword = matchedKeywords.sort((a, b) => 
            profile.keywordInterests[b] - profile.keywordInterests[a]
        )[0];
        reasons.push(`"${topKeyword}" konusuna ilginiz var`);
    }
    
    // Güncellik
    if (article.pubDate) {
        try {
            const pubDate = new Date(article.pubDate);
            const now = new Date();
            const hoursSincePub = (now - pubDate) / (1000 * 60 * 60);
            
            if (hoursSincePub <= 6) {
                reasons.push('🔥 Son 6 saatte yayınlandı');
            } else if (hoursSincePub <= 24) {
                reasons.push('✨ Bugün yayınlandı');
            }
        } catch (e) {}
    }
    
    // Yüksek önem skoru
    const importanceScore = article.score || article.importance_score || 0;
    if (importanceScore >= 7) {
        reasons.push('⚡ Yüksek öneme sahip haber');
    }
    
    return reasons;
}

// Okunan haber sayısını güncelle
function updateReadArticlesCount() {
    const count = readArticles.size;
    
    // Buton tooltip'ini güncelle
    const quizBtn = document.querySelector('#quizBtn');
    if (quizBtn) {
        if (count >= 5) {
            // Quiz aktif - kaç soru geleceğini göster
            const questionCount = Math.min(count, 10);
            quizBtn.title = `Quiz Hazır! ${questionCount} Soru (${count} haber okundu)`;
            quizBtn.style.opacity = '1';
            quizBtn.style.cursor = 'pointer';
        } else {
            // Quiz henüz aktif değil
            quizBtn.title = `Quiz - ${count}/5 Haber Okundu (En az 5 haber gerekli)`;
            quizBtn.style.opacity = '0.7';
            quizBtn.style.cursor = 'not-allowed';
        }
    }
    
    // Daire progress'i güncelle (5 parça için)
    updateCircularProgress(count);
}

// 5 parçalı daireyi güncelle (her okunan haber için 1 parça)
function updateCircularProgress(count) {
    const segments = document.querySelectorAll('.quiz-progress-segment');
    segments.forEach((segment, index) => {
        if (index < count) {
            segment.classList.add('read');
        } else {
            segment.classList.remove('read');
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
        
        // Haber okuma takibi ekle
        if (article.url) {
            title.addEventListener('click', (e) => {
                const isNewRead = markArticleAsRead(article.url);
                if (isNewRead) {
                    console.log('✅ Yeni haber okundu (filtered news list):', article.url);
                    if (typeof grantXp === 'function' && typeof grantedXpRefs !== 'undefined') {
                        const refId = `read:${article.url}`;
                        if (!grantedXpRefs.has(refId)) {
                            grantXp('read', refId, 10).then(res => {
                                if (res && !res.dedup) {
                                    grantedXpRefs.add(refId);
                                    localStorage.setItem('grantedXpRefs', JSON.stringify([...grantedXpRefs]));
                                }
                            }).catch(err => console.error('XP grant failed:', err));
                        }
                    }
                }
            });
        }
        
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

// Sayfa yüklendiğinde quiz progress'i güncelle
window.addEventListener('load', () => {
    updateReadArticlesCount();
    initPersonalizationSystem();
});

// Personalization sistemini başlat
function initPersonalizationSystem() {
    console.log('🎯 Initializing Personalization System...');
    
    // haberVerisi kontrol et - retry mekanizması
    if (window.haberVerisi) {
        console.log(`   ✅ haberVerisi loaded: ${haberVerisi.length} articles`);
    } else {
        console.warn('   ⚠️ haberVerisi NOT loaded yet! Retrying in 500ms...');
        setTimeout(() => {
            if (window.haberVerisi) {
                console.log(`   ✅ haberVerisi loaded on retry: ${haberVerisi.length} articles`);
                updatePersonalizationUI();
            } else {
                console.error('   ❌ haberVerisi STILL not loaded! Personalization will not work.');
                console.error('   Check if verilerin_tamami.js is properly loaded.');
            }
        }, 500);
        // İlk yüklemede devam et, retry'da düzelir
    }
    
    console.log('   Total articles read:', userPersonalizationProfile.totalArticlesRead);
    console.log('   Learning complete:', userPersonalizationProfile.learningComplete);
    console.log('   Category preferences:', userPersonalizationProfile.categoryPreferences);
    
    // Top 5 keyword'leri göster
    const topKeywords = Object.entries(userPersonalizationProfile.keywordInterests)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([word, count]) => `${word}(${count})`)
        .join(', ');
    console.log('   Top keywords:', topKeywords || 'None yet');
    
    // Eğer learning complete ise, test amaçlı personalized news getir
    if (userPersonalizationProfile.learningComplete) {
        const personalizedNews = getPersonalizedNews(5);
        console.log('   📰 Top 5 Personalized News:');
        personalizedNews.forEach((news, index) => {
            console.log(`      ${index + 1}. [${news.personalizationScore}] ${news.title.substring(0, 60)}...`);
            if (news.recommendationReasons.length > 0) {
                console.log(`         Reasons: ${news.recommendationReasons.join(' | ')}`);
            }
        });
    } else {
        console.log('   ⏳ Personalization not ready. Read 5+ articles to activate.');
    }
    
    // UI'ı güncelle
    updatePersonalizationUI();
    setupPersonalizationEventListeners();
}

// ============================================================================
// KİŞİSELLEŞTİRME UI FONKSİYONLARI
// ============================================================================

// UI'ı güncelle (banner, progress bar, vs.)
function updatePersonalizationUI() {
    const profile = userPersonalizationProfile;
    const totalRead = profile.totalArticlesRead;
    const learningComplete = profile.learningComplete;
    
    // Learning progress bar güncelle
    const progressFill = document.getElementById('learningProgressFill');
    const progressText = document.getElementById('learningProgressText');
    
    if (progressFill && progressText) {
        const percentage = Math.min((totalRead / 5) * 100, 100);
        progressFill.style.width = `${percentage}%`;
        
        if (learningComplete) {
            progressText.innerHTML = `🎓 Kişiselleştirme Aktif! <strong>${totalRead}</strong> haber okundu`;
        } else {
            progressText.innerHTML = `🧠 Sizi tanıyoruz... <strong>${totalRead}/5</strong> haber okundu`;
        }
    }
    
    // Banner'ı göster/gizle
    const banner = document.getElementById('personalizedBanner');
    if (banner) {
        if (learningComplete && !localStorage.getItem('personalizedBannerClosed')) {
            banner.style.display = 'block';
        } else {
            banner.style.display = 'none';
        }
    }
    
    // Personalized mode butonunu aktif/pasif yap
    const personalizedModeBtn = document.getElementById('modePersonalized');
    if (personalizedModeBtn) {
        if (!learningComplete) {
            personalizedModeBtn.style.opacity = '0.5';
            personalizedModeBtn.title = `Kişiselleştirme (${totalRead}/5 haber gerekli)`;
        } else {
            personalizedModeBtn.style.opacity = '1';
            personalizedModeBtn.title = 'Kişiselleştirilmiş Haberler';
        }
    }
}

// Personalized panel'i aç
function openPersonalizedPanel() {
    console.log('🚪 openPersonalizedPanel called');
    
    const profile = userPersonalizationProfile;
    console.log('   Profile:', {
        totalRead: profile.totalArticlesRead,
        learningComplete: profile.learningComplete
    });
    
    // Eğer learning complete değilse, uyarı göster
    if (!profile.learningComplete) {
        console.log('   ⚠️ Learning not complete, showing alert');
        alert(`Kişiselleştirilmiş haberler için en az 5 haber okumalısınız.\nŞu an ${profile.totalArticlesRead}/5 haber okudunuz.`);
        return;
    }
    
    console.log('   ✅ Learning complete, opening panel');
    
    // Panel'i aç
    document.body.classList.add('personalized-open');
    const panel = document.getElementById('personalizedPanel');
    if (panel) {
        panel.setAttribute('aria-hidden', 'false');
        console.log('   ✅ Panel açıldı');
    } else {
        console.error('   ❌ personalizedPanel element not found!');
    }
    
    // Haberleri render et
    renderPersonalizedNews();
    
    console.log('✨ Personalized panel opened');
}

// Personalized panel'i kapat
function closePersonalizedPanel() {
    document.body.classList.remove('personalized-open');
    document.getElementById('personalizedPanel').setAttribute('aria-hidden', 'true');
    console.log('✨ Personalized panel closed');
}

// Personalized haberleri render et
function renderPersonalizedNews() {
    console.log('🎨 renderPersonalizedNews called');
    
    const newsList = document.getElementById('personalizedNewsList');
    const emptyState = document.getElementById('personalizedEmpty');
    const newsContainer = document.getElementById('personalizedNewsContainer');
    
    if (!newsList) {
        console.error('❌ personalizedNewsList element not found');
        return;
    }
    
    console.log('   Elements found:', {
        newsList: !!newsList,
        emptyState: !!emptyState,
        newsContainer: !!newsContainer
    });
    
    const personalizedNews = getPersonalizedNews(20); // Top 20
    
    console.log(`   Retrieved ${personalizedNews.length} personalized news items`);
    
    if (personalizedNews.length === 0) {
        console.log('   Showing empty state');
        if (newsContainer) newsContainer.style.display = 'none';
        if (emptyState) emptyState.style.display = 'flex';
        return;
    }
    
    newsContainer.style.display = 'block';
    emptyState.style.display = 'none';
    
    // Haberleri render et
    newsList.innerHTML = '';
    
    personalizedNews.forEach((news, index) => {
        const card = document.createElement('div');
        card.className = 'personalized-news-card';
        
        const categoryNames = { 'guncel': 'Güncel', 'ekonomi': 'Ekonomi', 'spor': 'Spor', 'dunya': 'Dünya' };
        const categoryDisplay = categoryNames[news.category] || news.category;
        
        card.innerHTML = `
            <div class="personalized-card-header">
                <span class="personalized-category ${news.category}">${categoryDisplay}</span>
                <span class="personalized-score">${news.personalizationScore}</span>
            </div>
            <h3 class="personalized-card-title">${news.title}</h3>
            <p class="personalized-card-description">${news.description || ''}</p>
            <div class="recommendation-reasons">
                ${news.recommendationReasons.map(reason => `
                    <div class="reason-item">
                        <span class="reason-icon">💡</span>
                        <span>${reason}</span>
                    </div>
                `).join('')}
            </div>
        `;
        
        // Tıklama event'i
        card.addEventListener('click', async (e) => {
            e.preventDefault();
            
            const newsUrl = news.link || news.url;
            
            if (newsUrl) {
                // Haberi okundu olarak işaretle
                const isNewRead = markArticleAsRead(newsUrl);
                
                if (isNewRead) {
                    learnFromArticle({
                        guid: news.guid,
                        category: news.category,
                        title: news.title,
                        description: news.description || '',
                        url: newsUrl
                    });
                    
                    // XP ver
                    const refId = `read:${newsUrl}`;
                    if (!grantedXpRefs.has(refId)) {
                        try {
                            const res = await grantXp('read', refId, 10);
                            if (res && !res.dedup) {
                                grantedXpRefs.add(refId);
                                localStorage.setItem('grantedXpRefs', JSON.stringify([...grantedXpRefs]));
                            }
                        } catch (err) {
                            console.error('XP grant failed:', err);
                        }
                    }
                }
                
                // Haberi aç
                window.location.href = newsUrl;
            } else {
                console.error('❌ Haber linki bulunamadı:', news);
            }
        });
        
        newsList.appendChild(card);
    });
    
    console.log(`✅ Rendered ${personalizedNews.length} personalized news items`);
}

// Event listener'ları kur
function setupPersonalizationEventListeners() {
    // Banner "Keşfet" butonu
    const openBtn = document.getElementById('openPersonalizedBtn');
    if (openBtn) {
        openBtn.addEventListener('click', openPersonalizedPanel);
    }
    
    // Banner kapat butonu
    const closeBannerBtn = document.getElementById('closeBannerBtn');
    if (closeBannerBtn) {
        closeBannerBtn.addEventListener('click', () => {
            document.getElementById('personalizedBanner').style.display = 'none';
            localStorage.setItem('personalizedBannerClosed', 'true');
        });
    }
    
    // Panel geri butonu
    const backBtn = document.getElementById('personalizedBackBtn');
    if (backBtn) {
        backBtn.addEventListener('click', closePersonalizedPanel);
    }
    
    // Personalized mode butonu
    const modeBtn = document.getElementById('modePersonalized');
    if (modeBtn) {
        modeBtn.addEventListener('click', () => {
            openPersonalizedPanel();
        });
    }
    
    console.log('✅ Personalization event listeners setup complete');
}

// ============================================================================
// NEWS TICKER - Scrolling Breaking News System
// ============================================================================

let tickerNewsData = [];

/**
 * Load high-importance news (score >= 7) from API
 * Türkiye öncelikli olacak şekilde sırala
 */
async function loadTickerNews() {
    console.log('📡 [TICKER] loadTickerNews started');
    
    try {
        // API'den tüm haberleri çek
        console.log('📡 [TICKER] Fetching from:', `${API_BASE_URL}/articles?limit=200`);
        const response = await fetch(`${API_BASE_URL}/articles?limit=200`);
        console.log('📡 [TICKER] Response status:', response.status, response.statusText);
        
        if (!response.ok) {
            console.warn('⚠️ [TICKER] API error:', response.status, '- Using fallback data');
            console.log('🔄 [TICKER] Checking window.newsData...');
            console.log('🔄 [TICKER] window.newsData exists:', !!window.newsData);
            console.log('🔄 [TICKER] window.newsData is array:', Array.isArray(window.newsData));
            
            // Fallback: Mevcut newsData'yı kullan
            if (window.newsData && Array.isArray(window.newsData)) {
                const fallbackArticles = window.newsData.filter(article => {
                    const score = article.importance_score || 0;
                    return score >= 7;
                }).sort((a, b) => {
                    const aCountry = (a.location?.country || '').toLowerCase();
                    const bCountry = (b.location?.country || '').toLowerCase();
                    
                    const aIsTurkey = aCountry === 'türkiye' || aCountry === 'turkey' || aCountry === 'turkiye';
                    const bIsTurkey = bCountry === 'türkiye' || bCountry === 'turkey' || bCountry === 'turkiye';
                    
                    if (aIsTurkey && !bIsTurkey) return -1;
                    if (!aIsTurkey && bIsTurkey) return 1;
                    
                    return (b.importance_score || 0) - (a.importance_score || 0);
                });
                
                tickerNewsData = fallbackArticles;
                console.log('Ticker: Using fallback newsData:', tickerNewsData.length);
                return tickerNewsData;
            }
            return [];
        }

        const articlesResponse = await response.json();
        
        // API response'u array veya {articles: [...]} formatında olabilir
        let articles = Array.isArray(articlesResponse) 
            ? articlesResponse 
            : (articlesResponse.articles || []);
        
        console.log('📊 [TICKER] API response type:', typeof articlesResponse);
        console.log('📊 [TICKER] API response is array:', Array.isArray(articlesResponse));
        console.log('📊 [TICKER] API response keys:', Object.keys(articlesResponse).join(', '));
        console.log('Ticker: Total articles fetched:', articles.length);
        
        // Eğer API'den veri gelmediyse, JSON dosyasından yükle
        if (articles.length === 0) {
            console.log('⚠️ [TICKER] API returned 0 articles, loading from JSON file...');
            try {
                const jsonResponse = await fetch('../data/processed/articles/articles.json');
                if (jsonResponse.ok) {
                    const jsonData = await jsonResponse.json();
                    articles = Array.isArray(jsonData) ? jsonData : (jsonData.articles || []);
                    console.log('✅ [TICKER] Loaded', articles.length, 'articles from JSON file');
                }
            } catch (jsonError) {
                console.warn('⚠️ [TICKER] Could not load JSON file:', jsonError);
            }
        }

        // Önem skoru 7 ve üstü olan haberleri filtrele
        const highImportanceArticles = articles.filter(article => {
            const score = article.importance_score || 0;
            return score >= 7;
        });

        console.log('Ticker: High importance articles (7+):', highImportanceArticles.length);

        // Türkiye haberlerini önce, diğerlerini sonra sırala
        const sortedArticles = highImportanceArticles.sort((a, b) => {
            const aCountry = (a.location?.country || '').toLowerCase();
            const bCountry = (b.location?.country || '').toLowerCase();
            
            const aIsTurkey = aCountry === 'türkiye' || aCountry === 'turkey' || aCountry === 'turkiye';
            const bIsTurkey = bCountry === 'türkiye' || bCountry === 'turkey' || bCountry === 'turkiye';
            
            // Türkiye haberleri önce gelsin
            if (aIsTurkey && !bIsTurkey) return -1;
            if (!aIsTurkey && bIsTurkey) return 1;
            
            // Eğer ikisi de Türkiye veya ikisi de değilse, önem skoruna göre sırala
            return (b.importance_score || 0) - (a.importance_score || 0);
        });

        tickerNewsData = sortedArticles;
        console.log('Ticker: Sorted articles (Turkey first):', tickerNewsData.length);
        
        return tickerNewsData;
    } catch (error) {
        console.error('❌ [TICKER] Error loading ticker news:', error);
        
        // Fallback 1: JSON dosyasından yükle
        try {
            console.log('🔄 [TICKER] Trying JSON file fallback...');
            const jsonResponse = await fetch('../data/processed/articles/articles.json');
            if (jsonResponse.ok) {
                const jsonData = await jsonResponse.json();
                const articles = Array.isArray(jsonData) ? jsonData : (jsonData.articles || []);
                
                const fallbackArticles = articles.filter(article => {
                    const score = article.importance_score || 0;
                    return score >= 7;
                }).sort((a, b) => {
                    const aCountry = (a.location?.country || '').toLowerCase();
                    const bCountry = (b.location?.country || '').toLowerCase();
                    
                    const aIsTurkey = aCountry === 'türkiye' || aCountry === 'turkey' || aCountry === 'turkiye';
                    const bIsTurkey = bCountry === 'türkiye' || bCountry === 'turkey' || bCountry === 'turkiye';
                    
                    if (aIsTurkey && !bIsTurkey) return -1;
                    if (!aIsTurkey && bIsTurkey) return 1;
                    
                    return (b.importance_score || 0) - (a.importance_score || 0);
                });
                
                tickerNewsData = fallbackArticles;
                console.log('✅ [TICKER] Using JSON file fallback:', tickerNewsData.length, 'articles');
                return tickerNewsData;
            }
        } catch (jsonError) {
            console.warn('⚠️ [TICKER] JSON file fallback failed:', jsonError);
        }
        
        // Fallback 2: Mevcut newsData'yı kullan
        if (window.newsData && Array.isArray(window.newsData)) {
            const fallbackArticles = window.newsData.filter(article => {
                const score = article.importance_score || 0;
                return score >= 7;
            }).sort((a, b) => {
                const aCountry = (a.location?.country || '').toLowerCase();
                const bCountry = (b.location?.country || '').toLowerCase();
                
                const aIsTurkey = aCountry === 'türkiye' || aCountry === 'turkey' || aCountry === 'turkiye';
                const bIsTurkey = bCountry === 'türkiye' || bCountry === 'turkey' || bCountry === 'turkiye';
                
                if (aIsTurkey && !bIsTurkey) return -1;
                if (!aIsTurkey && bIsTurkey) return 1;
                
                return (b.importance_score || 0) - (a.importance_score || 0);
            });
            
            tickerNewsData = fallbackArticles;
            console.log('✅ [TICKER] Using window.newsData fallback:', tickerNewsData.length);
            return tickerNewsData;
        }
        
        console.error('❌ [TICKER] All fallbacks failed!');
        return [];
    }
}

/**
 * Render ticker news items into the DOM
 */
function renderTickerNews() {
    console.log('🎨 [TICKER] renderTickerNews started');
    console.log('🎨 [TICKER] tickerNewsData.length:', tickerNewsData.length);
    
    const track = document.getElementById('newsTickerTrack');
    if (!track) {
        console.error('❌ [TICKER] Ticker track element not found in DOM!');
        console.log('❌ [TICKER] Available elements with id:', 
            Array.from(document.querySelectorAll('[id]')).map(el => el.id));
        return;
    }
    
    console.log('✅ [TICKER] Ticker track element found:', track);

    // Eğer haber yoksa default mesaj göster
    if (tickerNewsData.length === 0) {
        console.log('⚠️ [TICKER] No news data, showing default message');

        track.innerHTML = `
            <span class="ticker-news-item">
                <span class="ticker-news-content">Yüksek öneme sahip haber şu anda bulunmuyor</span>
            </span>
        `;
        return;
    }

    // Haberleri render et
    console.log('🎨 [TICKER] Rendering', tickerNewsData.length, 'news items');
    
    const newsItems = tickerNewsData.map((article, index) => {
        // Haber başlığı - modern separator ile
        const title = article.title || 'Başlıksız Haber';
        const url = article.url || '#';
        
        if (index < 3) {
            console.log(`🎨 [TICKER] Article ${index}:`, title.substring(0, 50), '...', 'score:', article.importance_score);
        }
        
        return `
            <a href="${url}" 
               target="_blank" 
               rel="noopener noreferrer" 
               class="ticker-news-item"
               data-article-url="${url}">
                <span class="ticker-news-content">${title}</span>
                <span class="ticker-separator">•</span>
            </a>
        `;
    }).join('');

    console.log('🎨 [TICKER] Generated HTML length:', newsItems.length, 'chars');

    // İçeriği iki kez tekrarla (infinite scroll için)
    track.innerHTML = newsItems + newsItems;
    console.log('🎨 [TICKER] Set track innerHTML (doubled for infinite scroll)');

    // Calculate animation duration based on content width and desired speed (50px/s)
    const trackWidth = track.scrollWidth / 2; // Half because we duplicated content
    const speed = 50; // pixels per second
    const duration = trackWidth / speed;
    
    // Update animation duration
    track.style.animationDuration = `${duration}s`;
    
    // Ticker haber linklerine click event ekle
    setTimeout(() => {
        const tickerLinks = track.querySelectorAll('.ticker-news-item[data-article-url]');
        tickerLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                const articleUrl = e.currentTarget.getAttribute('data-article-url');
                if (articleUrl && articleUrl !== '#') {
                    const isNewRead = markArticleAsRead(articleUrl);
                    if (isNewRead) {
                        console.log('✅ Yeni haber okundu (news ticker):', articleUrl);
                        if (typeof grantXp === 'function' && typeof grantedXpRefs !== 'undefined') {
                            const refId = `read:${articleUrl}`;
                            if (!grantedXpRefs.has(refId)) {
                                grantXp('read', refId, 10).then(res => {
                                    if (res && !res.dedup) {
                                        grantedXpRefs.add(refId);
                                        localStorage.setItem('grantedXpRefs', JSON.stringify([...grantedXpRefs]));
                                    }
                                }).catch(err => console.error('XP grant failed:', err));
                            }
                        }
                    }
                }
            });
        });
    }, 100);
    
    console.log(`✅ [TICKER] Animation configured: ${trackWidth}px in ${duration}s at ${speed}px/s`);
    console.log('🎉 [TICKER] Render complete!');
}

/**
 * Initialize ticker news system
 */
async function initTickerNews() {
    console.log('🎬 [TICKER] Initializing news ticker...');
    console.log('🎬 [TICKER] API_BASE_URL:', API_BASE_URL);
    console.log('🎬 [TICKER] window.newsData available:', !!window.newsData);
    
    try {
        await loadTickerNews();
        console.log('✅ [TICKER] loadTickerNews completed, tickerNewsData.length:', tickerNewsData.length);
        
        renderTickerNews();
        console.log('✅ [TICKER] renderTickerNews completed');
        
        // DOM'da ticker'ı kontrol et
        const tickerTrack = document.getElementById('newsTickerTrack');
        if (tickerTrack) {
            console.log('✅ [TICKER] Ticker track found in DOM');
            console.log('✅ [TICKER] Ticker track innerHTML length:', tickerTrack.innerHTML.length);
            console.log('✅ [TICKER] Ticker track scrollWidth:', tickerTrack.scrollWidth);
        } else {
            console.error('❌ [TICKER] Ticker track NOT found in DOM!');
        }
        
        console.log('🎉 [TICKER] News ticker initialized successfully');
    } catch (error) {
        console.error('❌ [TICKER] Failed to initialize news ticker:', error);
        console.error('❌ [TICKER] Error stack:', error.stack);
    }
}

// Initialize ticker on page load
console.log('📄 [TICKER] Script loaded, document.readyState:', document.readyState);

if (document.readyState === 'loading') {
    console.log('⏳ [TICKER] Waiting for DOMContentLoaded...');
    document.addEventListener('DOMContentLoaded', () => {
        console.log('✅ [TICKER] DOMContentLoaded fired');
        initTickerNews();
    });
} else {
    console.log('✅ [TICKER] DOM already loaded, initializing immediately');
    initTickerNews();
}

// ================================
// Country Connections Visualization System
// ================================

// Country coordinates mapping (Turkish country names to SVG x, y positions)
const COUNTRY_COORDINATES = {
    'Türkiye': { x: 1220, y: 300 },
    'Almanya': { x: 1050, y: 210 },
    'İngiltere': { x: 980, y: 195 },
    'Fransa': { x: 1010, y: 250 },
    'İtalya': { x: 1090, y: 280 },
    'İspanya': { x: 970, y: 290 },
    'Hollanda': { x: 1040, y: 195 },
    'Belçika': { x: 1030, y: 210 },
    'İsviçre': { x: 1050, y: 245 },
    'Avusturya': { x: 1085, y: 245 },
    'Yunanistan': { x: 1140, y: 310 },
    'Bulgaristan': { x: 1155, y: 280 },
    'Romanya': { x: 1160, y: 260 },
    'Polonya': { x: 1120, y: 210 },
    'Ukrayna': { x: 1190, y: 235 },
    'Rusya': { x: 1320, y: 180 },
    'İsveç': { x: 1095, y: 145 },
    'Norveç': { x: 1065, y: 125 },
    'Finlandiya': { x: 1155, y: 130 },
    'Danimarka': { x: 1060, y: 175 },
    'Portekiz': { x: 945, y: 295 },
    'İrlanda': { x: 955, y: 175 },
    'ABD': { x: 450, y: 280 },
    'Kanada': { x: 450, y: 200 },
    'Meksika': { x: 420, y: 360 },
    'Brezilya': { x: 660, y: 580 },
    'Arjantin': { x: 630, y: 700 },
    'Şili': { x: 580, y: 700 },
    'Kolombiya': { x: 580, y: 470 },
    'Venezuela': { x: 620, y: 460 },
    'Peru': { x: 570, y: 560 },
    'Çin': { x: 1540, y: 300 },
    'Japonya': { x: 1740, y: 305 },
    'Güney Kore': { x: 1680, y: 310 },
    'Hindistan': { x: 1420, y: 370 },
    'Pakistan': { x: 1350, y: 335 },
    'İran': { x: 1280, y: 310 },
    'Irak': { x: 1240, y: 315 },
    'Suriye': { x: 1215, y: 310 },
    'Lübnan': { x: 1200, y: 315 },
    'İsrail': { x: 1200, y: 330 },
    'Filistin': { x: 1198, y: 335 },
    'Mısır': { x: 1180, y: 365 },
    'Suudi Arabistan': { x: 1250, y: 375 },
    'BAE': { x: 1290, y: 380 },
    'Katar': { x: 1275, y: 380 },
    'Kuveyt': { x: 1260, y: 340 },
    'Ürdün': { x: 1210, y: 330 },
    'Cezayir': { x: 1035, y: 355 },
    'Fas': { x: 980, y: 340 },
    'Libya': { x: 1105, y: 355 },
    'Tunus': { x: 1055, y: 325 },
    'Güney Afrika': { x: 1140, y: 710 },
    'Nijerya': { x: 1050, y: 470 },
    'Kenya': { x: 1210, y: 505 },
    'Etiyopya': { x: 1215, y: 470 },
    'Avustralya': { x: 1750, y: 670 },
    'Yeni Zelanda': { x: 1870, y: 775 },
    'Endonezya': { x: 1625, y: 545 },
    'Malezya': { x: 1555, y: 495 },
    'Singapur': { x: 1560, y: 510 },
    'Tayland': { x: 1535, y: 455 },
    'Vietnam': { x: 1560, y: 445 },
    'Filipinler': { x: 1655, y: 455 },
    'Azerbaycan': { x: 1240, y: 285 },
    'Gürcistan': { x: 1228, y: 280 },
    'Ermenistan': { x: 1235, y: 290 },
    'Kazakistan': { x: 1350, y: 250 },
    'Özbekistan': { x: 1355, y: 285 },
    'Afganistan': { x: 1360, y: 315 },
    'KKTC': { x: 1195, y: 315 }
};

// Global state
let connectionsData = [];
let activeFilters = new Set(['guncel', 'dunya', 'ekonomi', 'spor']);
let connectionsVisible = false;

// Load connections from articles.json
async function loadConnectionsData() {
    try {
        console.log('🔗 [CONNECTIONS] Loading connections data...');
        const response = await fetch('../data/processed/articles/articles.json');
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const articles = await response.json();
        console.log(`📊 [CONNECTIONS] Loaded ${articles.length} articles from JSON`);
        
        connectionsData = [];
        
        articles.forEach((article, index) => {
            if (article.connections && Array.isArray(article.connections) && article.connections.length > 0) {
                console.log(`📍 [CONNECTIONS] Article ${index}: "${article.title}" has ${article.connections.length} connections`);
                
                article.connections.forEach(conn => {
                    // Ülkeler arası bağlantı varsa
                    if (conn.kaynak && conn.hedef) {
                        const kaynakUlke = conn.kaynak.ulke;
                        const hedefUlke = conn.hedef.ulke;
                        
                        // En az biri ülke bazında olmalı
                        if (kaynakUlke && hedefUlke) {
                            connectionsData.push({
                                kaynak: kaynakUlke,
                                hedef: hedefUlke,
                                kategori: article.category || 'guncel',
                                baslik: article.title || article.summary || 'Başlık yok',
                                link: article.url || '#',
                                tarih: article.published_at || ''
                            });
                            console.log(`  ✅ Connection: ${kaynakUlke} → ${hedefUlke} [${article.category}]`);
                        }
                    }
                });
            }
        });
        
        console.log(`✅ [CONNECTIONS] Loaded ${connectionsData.length} total connections`);
        return connectionsData;
    } catch (error) {
        console.error('❌ [CONNECTIONS] Error loading connections:', error);
        console.error('❌ [CONNECTIONS] Error details:', error.message);
        return [];
    }
}

// Render connection lines on the SVG map
function renderConnectionLines() {
    const connectionsLayer = document.getElementById('connectionsLayer');
    if (!connectionsLayer) return;
    
    connectionsLayer.innerHTML = '';
    
    const filteredConnections = connectionsData.filter(conn => 
        activeFilters.has(conn.kategori)
    );
    
    console.log(`🎨 [CONNECTIONS] Rendering ${filteredConnections.length} connections`);
    
    filteredConnections.forEach((conn, index) => {
        const kaynakCoords = COUNTRY_COORDINATES[conn.kaynak];
        const hedefCoords = COUNTRY_COORDINATES[conn.hedef];
        
        if (!kaynakCoords || !hedefCoords) {
            console.warn(`⚠️ Missing coordinates for: ${conn.kaynak} -> ${conn.hedef}`);
            return;
        }
        
        // Kavisli çizgi için kontrol noktası hesapla (orta noktanın üstünde)
        const midX = (kaynakCoords.x + hedefCoords.x) / 2;
        const midY = (kaynakCoords.y + hedefCoords.y) / 2;
        
        // Mesafeye göre kavis yüksekliği
        const distance = Math.sqrt(
            Math.pow(hedefCoords.x - kaynakCoords.x, 2) + 
            Math.pow(hedefCoords.y - kaynakCoords.y, 2)
        );
        const curveHeight = distance * 0.15; // Mesafenin %15'i kadar kavis
        
        // Kontrol noktası (orta noktanın yukarısında)
        const controlX = midX;
        const controlY = midY - curveHeight;
        
        // TEK PATH - Hem görsel hem tıklanabilir (SADE)
        const pathData = `M ${kaynakCoords.x} ${kaynakCoords.y} Q ${controlX} ${controlY} ${hedefCoords.x} ${hedefCoords.y}`;
        
        // Kategori rengini belirle
        const categoryColors = {
            'guncel': '#3b82f6',
            'dunya': '#8b5cf6',
            'ekonomi': '#10b981',
            'spor': '#f59e0b'
        };
        const strokeColor = categoryColors[conn.kategori] || '#3b82f6';
        
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', pathData);
        path.setAttribute('id', `path-${index}`);
        path.setAttribute('stroke', strokeColor); // Direkt inline style
        path.setAttribute('stroke-width', '8'); // 3px + 5px = 8px
        path.setAttribute('fill', 'none');
        path.classList.add('connection-line', conn.kategori);
        path.dataset.kaynak = conn.kaynak;
        path.dataset.hedef = conn.hedef;
        path.dataset.link = conn.link;
        
        // Tooltip
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = `${conn.kaynak} → ${conn.hedef}\n${conn.baslik}\n\n✨ Tıklayarak habere git`;
        path.appendChild(title);
        
        // Click handler
        path.addEventListener('click', (e) => {
            e.stopPropagation();
            console.log(`🖱️ Clicked: ${conn.kaynak} → ${conn.hedef}`);
            window.open(conn.link, '_blank');
        });
        
        connectionsLayer.appendChild(path);
        
        console.log(`  ➕ Line added: ${conn.kaynak} → ${conn.hedef}`);
    });
}

// Render connections list below map
function renderConnectionsList() {
    const connectionsList = document.getElementById('connectionsList');
    if (!connectionsList) return;
    
    const filteredConnections = connectionsData.filter(conn => 
        activeFilters.has(conn.kategori)
    );
    
    if (filteredConnections.length === 0) {
        connectionsList.innerHTML = '<p style="text-align: center; color: #666;">Seçili kategoride bağlantı bulunamadı.</p>';
        return;
    }
    
    connectionsList.innerHTML = filteredConnections.map(conn => {
        const categoryName = {
            'guncel': 'Güncel',
            'dunya': 'Dünya',
            'ekonomi': 'Ekonomi',
            'spor': 'Spor'
        }[conn.kategori] || conn.kategori;
        
        return `
            <div class="connection-item ${conn.kategori}" data-link="${conn.link}">
                <div class="connection-route">
                    <span class="country-name">${conn.kaynak}</span>
                    <span class="arrow">→</span>
                    <span class="country-name">${conn.hedef}</span>
                </div>
                <div class="connection-title">${conn.baslik}</div>
                <div class="connection-meta">
                    <span class="category-badge ${conn.kategori}">${categoryName}</span>
                    ${conn.tarih ? `<span class="date">${conn.tarih}</span>` : ''}
                </div>
            </div>
        `;
    }).join('');
    
    // Add click handlers to list items
    document.querySelectorAll('.connection-item').forEach(item => {
        item.addEventListener('click', () => {
            const link = item.dataset.link;
            if (link && link !== '#') {
                window.open(link, '_blank');
            }
        });
    });
}

// Toggle connections visibility
function toggleConnections() {
    connectionsVisible = !connectionsVisible;
    
    const connectionsLayer = document.getElementById('connectionsLayer');
    const connectionsFilters = document.getElementById('connectionsFilters');
    const connectionsListContainer = document.getElementById('connectionsListContainer');
    const toggleBtn = document.getElementById('connectionsToggleBtn');
    
    if (connectionsVisible) {
        connectionsLayer.style.display = 'block';
        connectionsFilters.style.display = 'flex';
        connectionsListContainer.style.display = 'block';
        toggleBtn.classList.add('active');
        renderConnectionLines();
        renderConnectionsList();
    } else {
        connectionsLayer.style.display = 'none';
        connectionsFilters.style.display = 'none';
        connectionsListContainer.style.display = 'none';
        toggleBtn.classList.remove('active');
    }
}

// Initialize connections system
async function initConnectionsSystem() {
    console.log('🚀 [CONNECTIONS] Initializing connections system...');
    
    await loadConnectionsData();
    
    // Toggle button event listener
    const toggleBtn = document.getElementById('connectionsToggleBtn');
    if (toggleBtn) {
        toggleBtn.addEventListener('click', toggleConnections);
    }
    
    // Filter chips event listeners
    const filterChips = document.querySelectorAll('.filter-chip');
    filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
            const category = chip.dataset.category;
            
            if (activeFilters.has(category)) {
                activeFilters.delete(category);
                chip.classList.remove('active');
            } else {
                activeFilters.add(category);
                chip.classList.add('active');
            }
            
            if (connectionsVisible) {
                renderConnectionLines();
                renderConnectionsList();
            }
        });
    });
    
    console.log('✅ [CONNECTIONS] Connections system initialized');
}

// Initialize connections on page load
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initConnectionsSystem);
} else {
    initConnectionsSystem();
}

// ============================================================================
// Quiz News Popup Functions
// ============================================================================

function showNewsPopup(baslik, metin) {
    console.log('========================================');
    console.log('📰 showNewsPopup çağrıldı!');
    console.log('Baslik:', baslik);
    console.log('Metin uzunluğu:', metin?.length || 0);
    console.log('========================================');
    
    // Popup overlay oluştur veya mevcut olanı bul
    let popupOverlay = document.querySelector('.quiz-news-popup-overlay');
    console.log('Mevcut popup overlay:', popupOverlay ? 'VAR' : 'YOK - yeni oluşturulacak');
    
    if (!popupOverlay) {
        console.log('Yeni popup overlay oluşturuluyor...');
        popupOverlay = document.createElement('div');
        popupOverlay.className = 'quiz-news-popup-overlay';
        
        popupOverlay.innerHTML = `
            <div class="quiz-news-popup">
                <button class="quiz-news-popup-close">✕</button>
                <div class="quiz-news-popup-header">
                    <span class="quiz-news-popup-icon">📰</span>
                    <h3>Haber Detayı</h3>
                </div>
                <div class="quiz-news-popup-title"></div>
                <div class="quiz-news-popup-text"></div>
            </div>
        `;
        
        document.body.appendChild(popupOverlay);
        console.log('✅ Popup overlay body\'e eklendi');
        
        // Close button event
        const closeBtn = popupOverlay.querySelector('.quiz-news-popup-close');
        closeBtn.addEventListener('click', () => {
            console.log('Close butonu tıklandı');
            closeNewsPopup();
        });
        
        // Click outside to close
        popupOverlay.addEventListener('click', (e) => {
            if (e.target === popupOverlay) {
                closeNewsPopup();
            }
        });
        
        // ESC tuşu ile kapat
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && popupOverlay.classList.contains('active')) {
                closeNewsPopup();
            }
        });
    }
    
    // İçeriği güncelle
    const titleEl = popupOverlay.querySelector('.quiz-news-popup-title');
    const textEl = popupOverlay.querySelector('.quiz-news-popup-text');
    
    console.log('İçerik elementleri:', {
        titleEl: !!titleEl,
        textEl: !!textEl
    });
    
    if (titleEl) {
        titleEl.textContent = baslik;
        console.log('✅ Başlık set edildi');
    }
    if (textEl) {
        textEl.textContent = metin;
        console.log('✅ Metin set edildi');
    }
    
    // Popup'ı göster
    console.log('Popup active class ekleniyor...');
    popupOverlay.classList.add('active');
    console.log('Popup classes:', popupOverlay.className);
    console.log('Popup display style:', window.getComputedStyle(popupOverlay).display);
    
    console.log('✅✅✅ Haber popup açıldı! ✅✅✅');
}

function closeNewsPopup() {
    const popupOverlay = document.querySelector('.quiz-news-popup-overlay');
    if (popupOverlay) {
        popupOverlay.classList.remove('active');
        console.log('✅ Haber popup kapatıldı');
    }
}

// ============================================================================
// TÜRKİYE HARİTA SİSTEMİ
// ============================================================================

// Türkiye illeri - Gerçek SVG koordinatları
const TURKEY_CITIES = {
    "Adana": { x: 540, y: 380 },
    "Adıyaman": { x: 580, y: 370 },
    "Afyonkarahisar": { x: 400, y: 320 },
    "Ağrı": { x: 740, y: 310 },
    "Amasya": { x: 520, y: 240 },
    "Ankara": { x: 450, y: 310 },
    "Antalya": { x: 410, y: 380 },
    "Artvin": { x: 680, y: 200 },
    "Aydın": { x: 340, y: 360 },
    "Balıkesir": { x: 350, y: 300 },
    "Bilecik": { x: 390, y: 280 },
    "Bingöl": { x: 660, y: 310 },
    "Bitlis": { x: 710, y: 330 },
    "Bolu": { x: 430, y: 260 },
    "Burdur": { x: 390, y: 360 },
    "Bursa": { x: 370, y: 280 },
    "Çanakkale": { x: 310, y: 280 },
    "Çankırı": { x: 450, y: 260 },
    "Çorum": { x: 500, y: 260 },
    "Denizli": { x: 370, y: 360 },
    "Diyarbakır": { x: 640, y: 350 },
    "Edirne": { x: 310, y: 230 },
    "Elazığ": { x: 610, y: 330 },
    "Erzincan": { x: 620, y: 300 },
    "Erzurum": { x: 680, y: 290 },
    "Eskişehir": { x: 410, y: 300 },
    "Gaziantep": { x: 580, y: 380 },
    "Giresun": { x: 590, y: 240 },
    "Gümüşhane": { x: 620, y: 260 },
    "Hakkari": { x: 750, y: 370 },
    "Hatay": { x: 560, y: 410 },
    "Isparta": { x: 400, y: 350 },
    "Mersin": { x: 500, y: 390 },
    "İstanbul": { x: 360, y: 250 },
    "İzmir": { x: 330, y: 340 },
    "Kars": { x: 730, y: 260 },
    "Kastamonu": { x: 470, y: 240 },
    "Kayseri": { x: 520, y: 330 },
    "Kırklareli": { x: 330, y: 230 },
    "Kırşehir": { x: 480, y: 310 },
    "Kocaeli": { x: 390, y: 260 },
    "Konya": { x: 450, y: 350 },
    "Kütahya": { x: 390, y: 310 },
    "Malatya": { x: 600, y: 330 },
    "Manisa": { x: 350, y: 330 },
    "Kahramanmaraş": { x: 570, y: 360 },
    "Mardin": { x: 660, y: 370 },
    "Muğla": { x: 350, y: 380 },
    "Muş": { x: 690, y: 320 },
    "Nevşehir": { x: 490, y: 330 },
    "Niğde": { x: 490, y: 350 },
    "Ordu": { x: 560, y: 240 },
    "Rize": { x: 650, y: 230 },
    "Sakarya": { x: 410, y: 260 },
    "Samsun": { x: 540, y: 240 },
    "Siirt": { x: 690, y: 360 },
    "Sinop": { x: 510, y: 220 },
    "Sivas": { x: 560, y: 300 },
    "Tekirdağ": { x: 330, y: 240 },
    "Tokat": { x: 540, y: 270 },
    "Trabzon": { x: 620, y: 230 },
    "Tunceli": { x: 620, y: 320 },
    "Şanlıurfa": { x: 610, y: 370 },
    "Uşak": { x: 370, y: 330 },
    "Van": { x: 730, y: 340 },
    "Yozgat": { x: 510, y: 300 },
    "Zonguldak": { x: 440, y: 230 },
    "Aksaray": { x: 490, y: 340 },
    "Bayburt": { x: 650, y: 260 },
    "Karaman": { x: 470, y: 360 },
    "Kırıkkale": { x: 470, y: 290 },
    "Batman": { x: 680, y: 360 },
    "Şırnak": { x: 710, y: 380 },
    "Bartın": { x: 450, y: 230 },
    "Ardahan": { x: 720, y: 250 },
    "Iğdır": { x: 760, y: 290 },
    "Yalova": { x: 380, y: 260 },
    "Karabük": { x: 450, y: 240 },
    "Kilis": { x: 580, y: 390 },
    "Osmaniye": { x: 560, y: 380 },
    "Düzce": { x: 430, y: 250 }
};

let turkeyNewsData = {};
let currentSelectedCity = null;
let currentCategoryFilter = 'all'; // Kategori filtresi

// Türkiye harita modalını başlat
function initTurkeyMapModal() {
    console.log('🗺️ Türkiye harita sistemi başlatılıyor...');
    
    // Düz haritadaki Türkiye path'ini bul ve click eventi ekle
    const worldMapSvg = document.querySelector('#map');
    if (worldMapSvg) {
        const turkeyPath = worldMapSvg.querySelector('[data-name="Turkey"]');
        if (turkeyPath) {
            // Tıklanabilir görünüm
            turkeyPath.style.cursor = 'pointer';
            turkeyPath.style.transition = 'all 0.3s ease';
            
            // Hover efektleri
            turkeyPath.addEventListener('mouseenter', () => {
                turkeyPath.style.fill = '#3b82f6'; // Mavi
                turkeyPath.style.filter = 'drop-shadow(0 0 15px rgba(59, 130, 246, 0.8)) brightness(1.3)';
                turkeyPath.style.transform = 'scale(1.05)';
                turkeyPath.style.transformOrigin = 'center';
            });
            
            turkeyPath.addEventListener('mouseleave', () => {
                turkeyPath.style.fill = ''; // Orijinal renge dön
                turkeyPath.style.filter = '';
                turkeyPath.style.transform = 'scale(1)';
            });
            
            // Click eventi
            turkeyPath.addEventListener('click', () => {
                console.log('🇹🇷 Türkiye haritası tıklandı');
                // Tıklama animasyonu
                turkeyPath.style.transform = 'scale(0.95)';
                setTimeout(() => {
                    turkeyPath.style.transform = 'scale(1.05)';
                    setTimeout(() => {
                        turkeyPath.style.transform = 'scale(1)';
                    }, 100);
                }, 100);
                openTurkeyMapModal();
            });
            
            console.log('✅ Türkiye path\'ine click eventi ve hover efektleri eklendi');
        } else {
            console.warn('⚠️ Türkiye path bulunamadı');
        }
    }
    
    // Modal kontrolleri
    const modal = document.getElementById('turkeyMapModal');
    const closeBtn = document.getElementById('turkeyMapCloseBtn');
    const generalBtn = document.getElementById('turkeyGeneralBtn');
    
    if (closeBtn) {
        closeBtn.addEventListener('click', closeTurkeyMapModal);
    }
    
    if (generalBtn) {
        generalBtn.addEventListener('click', showTurkeyGeneralNews);
    }
    
    // Kategori filtre butonları
    const categoryFilterBtns = document.querySelectorAll('.category-filter-btn');
    categoryFilterBtns.forEach(btn => {
        btn.addEventListener('click', function() {
            // Aktif durumu güncelle
            categoryFilterBtns.forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            
            // Kategori filtresini güncelle
            currentCategoryFilter = this.getAttribute('data-category');
            console.log('📂 Kategori filtresi değişti:', currentCategoryFilter);
            
            // Haritayı yeniden render et
            renderTurkeySVGMap();
            
            // Eğer bir şehir seçiliyse, o şehrin haberlerini güncelle
            if (currentSelectedCity) {
                showCityNews(currentSelectedCity);
            }
        });
    });
    
    // ESC tuşu ile kapatma
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal && modal.style.display !== 'none') {
            closeTurkeyMapModal();
        }
    });
    
    console.log('✅ Türkiye harita sistemi başlatıldı');
}

// Türkiye harita modalını aç
async function openTurkeyMapModal() {
    console.log('📂 Türkiye harita modalı açılıyor...');
    
    // Türkiye haberlerini işle (async - test verilerini yükler)
    await processTurkeyNews();
    
    // SVG haritasını render et
    await renderTurkeySVGMap();
    
    // Modalı göster
    const modal = document.getElementById('turkeyMapModal');
    if (modal) {
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
        console.log('✅ Modal açıldı');
    }
}

// Türkiye harita modalını kapat
function closeTurkeyMapModal() {
    const modal = document.getElementById('turkeyMapModal');
    if (modal) {
        modal.style.display = 'none';
        document.body.style.overflow = '';
        currentSelectedCity = null;
        console.log('✅ Modal kapatıldı');
    }
}

// Türkiye haberlerini işle ve şehirlere göre grupla
async function processTurkeyNews() {
    console.log('📊 Türkiye haberleri işleniyor...');
    
    turkeyNewsData = {};
    
    // 1️⃣ ÖNEMLİ: Test verilerini yükle (yüksek önem skorlu 20 haber)
    try {
        const testResponse = await fetch('data/test-high-importance-news.json');
        const testNews = await testResponse.json();
        console.log('🎯 YÜKSEK ÖNEM test haberleri yüklendi:', testNews.length);
        
        // Test haberlerini ekle
        testNews.forEach(haber => {
            const location = haber.location || 'Türkiye Geneli';
            if (!turkeyNewsData[location]) {
                turkeyNewsData[location] = [];
            }
            turkeyNewsData[location].push(haber);
        });
    } catch (error) {
        console.warn('⚠️ Test haberleri yüklenemedi:', error);
    }
    
    // 2️⃣ Gerçek haberler varsa onları da ekle
    if (window.haberVerisi && Array.isArray(window.haberVerisi)) {
        window.haberVerisi.forEach(haber => {
            // Sadece Türkiye haberlerini al (type === "şehir" veya type === "genel")
            if (haber.type === 'şehir' || haber.type === 'genel') {
                const location = haber.location || 'Türkiye Geneli';
                
                if (!turkeyNewsData[location]) {
                    turkeyNewsData[location] = [];
                }
                
                turkeyNewsData[location].push(haber);
            }
        });
    }
    
    // Her şehir için haberleri önem skoruna göre sırala
    Object.keys(turkeyNewsData).forEach(city => {
        turkeyNewsData[city].sort((a, b) => (b.score || 0) - (a.score || 0));
    });
    
    console.log('✅ Türkiye haberleri işlendi:', Object.keys(turkeyNewsData).length, 'lokasyon');
    console.log('Şehirler:', Object.keys(turkeyNewsData));
}

// Türkiye GeoJSON haritasını render et - Gerçek il sınırlarıyla
async function renderTurkeySVGMap() {
    const svg = document.getElementById('turkeyMap');
    if (!svg) {
        console.error('❌ turkeyMap SVG elementi bulunamadı');
        return;
    }
    
    svg.innerHTML = ''; // Temizle
    
    try {
        // GeoJSON dosyasını yükle
        const response = await fetch('data/turkey-map.json');
        const geoData = await response.json();
        
        console.log('📥 GeoJSON yüklendi:', geoData.features.length, 'il');
        
        // SVG boyutlarını hesapla
        const width = 1000;
        const height = 600;
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        
        // D3 projection ve path generator
        const projection = d3.geoMercator()
            .center([35, 39])
            .scale(2800)
            .translate([width / 2, height / 2]);
        
        const pathGenerator = d3.geoPath().projection(projection);
        
        // Her il için path oluştur
        geoData.features.forEach(feature => {
            const cityName = feature.properties.name;
            const allCityNews = turkeyNewsData[cityName] || [];
            
            // Kategori filtresine göre haberleri filtrele
            const cityNews = currentCategoryFilter === 'all' 
                ? allCityNews 
                : allCityNews.filter(news => news.category === currentCategoryFilter);
            
            const newsCount = cityNews.length;
            
            // Ortalama önem skorunu hesapla (filtrelenmiş haberlerden)
            let avgScore = 0;
            if (newsCount > 0) {
                avgScore = cityNews.reduce((sum, n) => sum + (n.score || 0), 0) / newsCount;
            }
            
            // Renge göre sınıflandır
            let fillColor = 'rgba(100,100,120,0.2)'; // Varsayılan gri
            let strokeColor = '#9b59b6';
            let strokeWidth = '1';
            let cssClass = '';
            
            if (newsCount > 0) {
                if (avgScore >= 8) {
                    fillColor = 'rgba(239,68,68,0.7)';
                    strokeColor = '#dc2626';
                    strokeWidth = '2';
                    cssClass = 'city-high-importance';
                } else if (avgScore >= 6) {
                    fillColor = 'rgba(249,115,22,0.7)';
                    strokeColor = '#ea580c';
                    strokeWidth = '2';
                    cssClass = 'city-medium-high-importance';
                } else if (avgScore >= 4) {
                    fillColor = 'rgba(251,191,36,0.6)';
                    strokeColor = '#d97706';
                    strokeWidth = '1.5';
                } else {
                    fillColor = 'rgba(16,185,129,0.5)';
                    strokeColor = '#059669';
                    strokeWidth = '1.5';
                }
            }
            
            // Path elementi oluştur
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            path.setAttribute('d', pathGenerator(feature));
            path.setAttribute('fill', fillColor);
            path.setAttribute('stroke', strokeColor);
            path.setAttribute('stroke-width', strokeWidth);
            path.setAttribute('data-city', cityName);
            path.classList.add('province');
            if (cssClass) path.classList.add(cssClass);
            
            path.style.cursor = 'pointer';
            path.style.transition = 'all 0.3s ease';
            
            // Hover effects
            const originalFill = fillColor;
            const originalWidth = strokeWidth;
            
            path.addEventListener('mouseenter', function() {
                this.style.filter = 'brightness(1.4)';
                this.setAttribute('stroke-width', (parseFloat(originalWidth) + 1).toString());
            });
            
            path.addEventListener('mouseleave', function() {
                this.style.filter = 'brightness(1)';
                this.setAttribute('stroke-width', originalWidth);
            });
            
            // Click event
            path.addEventListener('click', function() {
                showCityNews(cityName);
            });
            
            svg.appendChild(path);
            
            // Şehir label ve badge ekle
            if (newsCount > 0) {
                // İl merkezini hesapla (centroid)
                const bounds = path.getBBox();
                const centerX = bounds.x + bounds.width / 2;
                const centerY = bounds.y + bounds.height / 2;
                
                // Şehir ismi
                const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
                label.setAttribute('x', centerX);
                label.setAttribute('y', centerY);
                label.setAttribute('text-anchor', 'middle');
                label.setAttribute('font-size', '12');
                label.setAttribute('font-weight', '700');
                label.setAttribute('fill', '#ffffff');
                label.style.pointerEvents = 'none';
                label.style.textShadow = '2px 2px 4px rgba(0,0,0,0.9)';
                label.textContent = cityName;
                svg.appendChild(label);
                
                // ⚠️ KRİTİK HABER İKONU (avgScore >= 8.0)
                if (avgScore >= 8.0) {
                    const warningIcon = document.createElementNS('http://www.w3.org/2000/svg', 'text');
                    warningIcon.setAttribute('x', centerX - 30);
                    warningIcon.setAttribute('y', centerY - 8);
                    warningIcon.setAttribute('text-anchor', 'middle');
                    warningIcon.setAttribute('font-size', '20');
                    warningIcon.setAttribute('fill', avgScore >= 9.0 ? '#ff0000' : '#ff6b00');
                    warningIcon.style.pointerEvents = 'none';
                    warningIcon.style.filter = 'drop-shadow(0 0 6px rgba(255,0,0,0.8))';
                    warningIcon.textContent = '⚠️';
                    warningIcon.classList.add('warning-pulse');
                    svg.appendChild(warningIcon);
                }
                
                // Haber sayısı badge
                const badgeCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                badgeCircle.setAttribute('cx', centerX + 35);
                badgeCircle.setAttribute('cy', centerY - 12);
                badgeCircle.setAttribute('r', '12');
                badgeCircle.setAttribute('fill', avgScore >= 8.0 ? '#dc2626' : '#9b59b6');
                badgeCircle.setAttribute('stroke', '#ffffff');
                badgeCircle.setAttribute('stroke-width', '2');
                badgeCircle.style.pointerEvents = 'none';
                svg.appendChild(badgeCircle);
                
                const badgeText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
                badgeText.setAttribute('x', centerX + 35);
                badgeText.setAttribute('y', centerY - 7);
                badgeText.setAttribute('text-anchor', 'middle');
                badgeText.setAttribute('font-size', '11');
                badgeText.setAttribute('font-weight', 'bold');
                badgeText.setAttribute('fill', '#ffffff');
                badgeText.style.pointerEvents = 'none';
                badgeText.textContent = newsCount;
                svg.appendChild(badgeText);
            }
        });
        
        console.log('✅ Türkiye haritası render edildi - 81 il ile!');
        
    } catch (error) {
        console.error('❌ Harita yüklenemedi:', error);
        svg.innerHTML = '<text x="500" y="300" text-anchor="middle" fill="white">Harita yüklenemedi. Lütfen sayfayı yenileyin.</text>';
    }
}

// Şehir haberlerini göster
function showCityNews(cityName) {
    console.log('📰 Şehir haberleri gösteriliyor:', cityName);
    
    currentSelectedCity = cityName;
    const allNews = turkeyNewsData[cityName] || [];
    
    // Kategori filtresini uygula
    const filteredNews = currentCategoryFilter === 'all' 
        ? allNews 
        : allNews.filter(news => news.category === currentCategoryFilter);
    
    // Başlığı güncelle
    const title = document.getElementById('turkeyMapTitle');
    if (title) {
        const categoryText = currentCategoryFilter === 'all' ? '' : ` (${currentCategoryFilter})`;
        title.textContent = `${cityName.toUpperCase()} HABERLERİ${categoryText} - ${filteredNews.length} Haber`;
    }
    
    // Haritayı normal renkli duruma geri getir (tek şehir seçildiğinde)
    renderTurkeySVGMap();
    
    // Haber listesini render et
    renderTurkeyNewsList(filteredNews);
}

// Türkiye geneli haberlerini göster
function showTurkeyGeneralNews() {
    console.log('🇹🇷 Türkiye geneli haberleri gösteriliyor');
    
    currentSelectedCity = 'Türkiye Geneli';
    
    // Tüm şehirlerdeki haberleri topla
    const allNews = [];
    Object.keys(turkeyNewsData).forEach(city => {
        allNews.push(...turkeyNewsData[city]);
    });
    
    // Kategori filtresini uygula
    const filteredNews = currentCategoryFilter === 'all' 
        ? allNews 
        : allNews.filter(news => news.category === currentCategoryFilter);
    
    // Başlığı güncelle
    const title = document.getElementById('turkeyMapTitle');
    if (title) {
        const categoryText = currentCategoryFilter === 'all' ? '' : ` (${currentCategoryFilter})`;
        title.textContent = `TÜRKİYE GENELİ HABERLERİ${categoryText} - ${filteredNews.length} Haber`;
    }
    
    // Tüm Türkiye'nin ortalama skorunu hesapla ve haritayı tek renk yap
    applyTurkeyGeneralColor(filteredNews);
    
    // Haber listesini render et
    renderTurkeyNewsList(filteredNews);
}

// Türkiye Geneli için haritayı tek renk yap
function applyTurkeyGeneralColor(newsList) {
    const svg = document.getElementById('turkeyMap');
    if (!svg) return;
    
    // Tüm haberlerin ortalama skorunu hesapla
    let avgScore = 0;
    if (newsList.length > 0) {
        avgScore = newsList.reduce((sum, n) => sum + (n.score || 0), 0) / newsList.length;
    }
    
    // Renge göre sınıflandır
    let fillColor = 'rgba(100,100,120,0.3)';
    let strokeColor = '#9b59b6';
    
    if (newsList.length > 0) {
        if (avgScore >= 8) {
            fillColor = 'rgba(239,68,68,0.7)';
            strokeColor = '#dc2626';
        } else if (avgScore >= 6) {
            fillColor = 'rgba(249,115,22,0.7)';
            strokeColor = '#ea580c';
        } else if (avgScore >= 4) {
            fillColor = 'rgba(251,191,36,0.6)';
            strokeColor = '#d97706';
        } else {
            fillColor = 'rgba(16,185,129,0.5)';
            strokeColor = '#059669';
        }
    }
    
    // Animasyon sınıfını belirle
    let animationClass = '';
    if (newsList.length > 0) {
        if (avgScore >= 8) {
            animationClass = 'turkey-general-high';
        } else if (avgScore >= 6) {
            animationClass = 'turkey-general-medium-high';
        } else if (avgScore >= 4) {
            animationClass = 'turkey-general-medium';
        } else {
            animationClass = 'turkey-general-low';
        }
    }
    
    // Tüm illeri aynı renge boya ve animasyon ekle
    const provinces = svg.querySelectorAll('.province');
    provinces.forEach(province => {
        province.setAttribute('fill', fillColor);
        province.setAttribute('stroke', strokeColor);
        province.setAttribute('stroke-width', '1.5');
        
        // Önceki animasyon sınıflarını temizle
        province.classList.remove('city-high-importance', 'city-medium-high-importance', 
                                  'turkey-general-high', 'turkey-general-medium-high', 
                                  'turkey-general-medium', 'turkey-general-low');
        
        // Yeni animasyon sınıfını ekle
        if (animationClass) {
            province.classList.add(animationClass);
        }
    });
    
    // Uyarı ikonlarını, badge'leri ve tüm text elementlerini gizle
    const warnings = svg.querySelectorAll('.warning-icon');
    warnings.forEach(w => w.remove());
    
    const badges = svg.querySelectorAll('.news-badge, .news-badge-circle');
    badges.forEach(b => b.remove());
    
    // Şehir isimlerini ve tüm text elementlerini gizle
    const labels = svg.querySelectorAll('text');
    labels.forEach(l => l.remove());
    
    // Circle elementlerini gizle (badge circles)
    const circles = svg.querySelectorAll('circle');
    circles.forEach(c => c.remove());
    
    console.log(`🎨 Türkiye Geneli: avgScore=${avgScore.toFixed(2)}, color=${fillColor}, animation=${animationClass}`);
}

// Haber listesini render et
function renderTurkeyNewsList(newsList) {
    const container = document.getElementById('turkeyNewsList');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (newsList.length === 0) {
        container.innerHTML = `
            <div class="turkey-news-empty">
                <p>🔍 Bu lokasyonda haber bulunamadı.</p>
            </div>
        `;
        return;
    }
    
    newsList.forEach(news => {
        const score = news.score || 0;
        
        let scoreClass = 'low';
        let scoreLabel = 'Düşük';
        let itemClass = 'score-low';
        
        if (score >= 8) {
            scoreClass = 'high';
            scoreLabel = 'Yüksek';
            itemClass = 'score-high';
        } else if (score >= 6) {
            scoreClass = 'medium-high';
            scoreLabel = 'Orta-Yüksek';
            itemClass = 'score-medium-high';
        } else if (score >= 4) {
            scoreClass = 'medium';
            scoreLabel = 'Orta';
            itemClass = 'score-medium';
        }
        
        const newsItem = document.createElement('div');
        newsItem.className = `turkey-news-item ${itemClass}`;
        newsItem.innerHTML = `
            <div class="turkey-news-item-title">${news.title || 'Başlık Yok'}</div>
            <div class="turkey-news-item-meta">
                <span class="turkey-news-score ${scoreClass}">
                    📊 ${scoreLabel} (${score})
                </span>
                <span class="turkey-news-category">${news.category || 'genel'}</span>
            </div>
            <div class="turkey-news-item-desc">${news.description || ''}</div>
        `;
        
        newsItem.addEventListener('click', () => {
            if (news.link) {
                // Haberi okundu olarak işaretle
                const isNewRead = markArticleAsRead(news.link);
                
                if (isNewRead) {
                    console.log('✅ Yeni haber okundu:', news.title);
                    
                    // XP ver (eğer sistem varsa)
                    if (typeof grantXp === 'function') {
                        const refId = `read:${news.link}`;
                        if (!grantedXpRefs.has(refId)) {
                            grantXp('read', refId, 10).then(res => {
                                if (res && !res.dedup) {
                                    grantedXpRefs.add(refId);
                                    localStorage.setItem('grantedXpRefs', JSON.stringify([...grantedXpRefs]));
                                }
                            }).catch(err => console.error('XP grant failed:', err));
                        }
                    }
                }
                
                // Haberi aç
                window.open(news.link, '_blank');
            }
        });
        
        container.appendChild(newsItem);
    });
    
    console.log('✅ Haber listesi render edildi:', newsList.length, 'haber');
}

// Türkiye harita sistemini başlat
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTurkeyMapModal);
} else {
    initTurkeyMapModal();
}
